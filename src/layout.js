import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";

/**
 * Réorganisation automatique des éléments reliés par des flèches.
 *
 * - Un « nœud » est un élément relié par une flèche, avec ce qui lui est attaché : une carte
 *   (groupe cadre + image + textes) ou une forme avec son texte compte pour un seul nœud.
 * - Une « arête » est une flèche accrochée à ses deux bouts.
 * - Portée : un seul nœud sélectionné → tout ce qui lui est relié, réorganisé autour de lui ;
 *   plusieurs nœuds sélectionnés → seulement eux ; rien de sélectionné → tout le schéma.
 * - La racine de chaque ensemble reste en place ; le reste se range autour d'elle.
 * - Les flèches concernées sont redessinées en ligne droite d'un nœud à l'autre.
 *
 * Modes : « tree-down » (arbre vertical), « tree-right » (arbre horizontal) — calculés par
 * dagre ; « mindmap » (carte mentale, branches à gauche et à droite de la racine).
 *
 * Le tout est une seule modification d'Excalidraw : Ctrl+Z l'annule.
 */

export const LAYOUT_MODES = ["tree-down", "tree-right", "mindmap"];

/** Espacements (unités de la scène). */
const SPACING = { node: 40, rank: 90, mindH: 90, mindV: 24, arrowGap: 8 };

/**
 * Réorganise le schéma.
 * @returns {Promise<boolean>} false s'il n'y avait rien à réorganiser.
 */
export async function autoLayout(api, mode) {
  const all = api.getSceneElementsIncludingDeleted();
  const live = all.filter((el) => !el.isDeleted);
  const byId = new Map(live.map((el) => [el.id, el]));
  const isLinear = (el) => el.type === "arrow" || el.type === "line";

  /** Nœud auquel appartient un élément : son groupe, sinon son conteneur, sinon lui-même. */
  const keyOf = (el, depth = 0) => {
    if (!el || depth > 3) return null;
    if (el.containerId) {
      const container = byId.get(el.containerId);
      if (container) return isLinear(container) ? null : keyOf(container, depth + 1);
    }
    return el.groupIds?.[0] ?? el.id;
  };

  // Arêtes : flèches accrochées des deux côtés à deux nœuds différents.
  let edges = [];
  for (const arrow of live) {
    if (arrow.type !== "arrow" || !arrow.startBinding?.elementId || !arrow.endBinding?.elementId) continue;
    const s = keyOf(byId.get(arrow.startBinding.elementId));
    const t = keyOf(byId.get(arrow.endBinding.elementId));
    if (s && t && s !== t) edges.push({ arrow, s, t });
  }
  if (!edges.length) return false;

  // Nœuds : éléments (non linéaires) de chaque clé, et leur boîte englobante.
  const keys = new Set(edges.flatMap((e) => [e.s, e.t]));
  const nodes = new Map([...keys].map((k) => [k, { key: k, elements: [] }]));
  for (const el of live) {
    if (isLinear(el)) continue;
    const k = keyOf(el);
    if (nodes.has(k)) nodes.get(k).elements.push(el);
  }
  for (const node of nodes.values()) Object.assign(node, bounds(node.elements));

  // Portée selon la sélection.
  const selected = [...new Set(Object.keys(api.getAppState().selectedElementIds ?? {})
    .map((id) => keyOf(byId.get(id))).filter((k) => nodes.has(k)))];
  let fixedRoot = null;
  if (selected.length === 1) {
    fixedRoot = selected[0];
    const component = components(keys, edges).find((c) => c.has(fixedRoot));
    edges = edges.filter((e) => component.has(e.s));
  } else if (selected.length > 1) {
    const scope = new Set(selected);
    edges = edges.filter((e) => scope.has(e.s) && scope.has(e.t));
    if (!edges.length) return false;
  }
  const scopeKeys = new Set(edges.flatMap((e) => [e.s, e.t]));

  // Nouveaux centres, ensemble par ensemble, la racine restant en place.
  const centers = new Map();
  for (const component of components(scopeKeys, edges)) {
    const compEdges = edges.filter((e) => component.has(e.s));
    const root = fixedRoot && component.has(fixedRoot) ? fixedRoot : pickRoot(component, compEdges);
    const layout = mode === "mindmap"
      ? mindMap(root, component, compEdges, nodes)
      : await layered(component, compEdges, nodes, mode === "tree-right" ? "LR" : "TB");
    const r = nodes.get(root);
    const at = layout.get(root);
    const dx = r.cx - at.x;
    const dy = r.cy - at.y;
    for (const [k, p] of layout) centers.set(k, { x: p.x + dx, y: p.y + dy });
  }

  // Déplacement des éléments des nœuds.
  const updated = new Map();
  const moved = new Map();
  for (const [k, c] of centers) {
    const node = nodes.get(k);
    const dx = c.x - node.cx;
    const dy = c.y - node.cy;
    moved.set(k, { ...node, x: node.x + dx, y: node.y + dy, cx: c.x, cy: c.y });
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    for (const el of node.elements) updated.set(el.id, newElementWith(el, { x: el.x + dx, y: el.y + dy }));
  }

  // Flèches redessinées en ligne droite, et leur texte éventuel recentré.
  for (const { arrow, s, t } of edges) {
    const a = moved.get(s);
    const b = moved.get(t);
    if (!a || !b) continue;
    const start = clip(a, b, SPACING.arrowGap);
    const end = clip(b, a, SPACING.arrowGap);
    const w = end.x - start.x;
    const h = end.y - start.y;
    updated.set(arrow.id, newElementWith(arrow, {
      x: start.x, y: start.y, width: Math.abs(w), height: Math.abs(h),
      points: [[0, 0], [w, h]], elbowed: false, fixedSegments: null,
      startBinding: { ...arrow.startBinding, focus: 0, gap: SPACING.arrowGap, fixedPoint: null },
      endBinding: { ...arrow.endBinding, focus: 0, gap: SPACING.arrowGap, fixedPoint: null },
    }));
    for (const bound of arrow.boundElements ?? []) {
      const label = bound.type === "text" && byId.get(bound.id);
      if (label) {
        updated.set(label.id, newElementWith(label, {
          x: start.x + w / 2 - label.width / 2, y: start.y + h / 2 - label.height / 2,
        }));
      }
    }
  }

  api.updateScene({
    elements: all.map((el) => updated.get(el.id) ?? el),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });

  // Vue recadrée sur le résultat, sans jamais zoomer plus qu'avant.
  const arranged = [...moved.keys()].flatMap((k) => nodes.get(k).elements.map((el) => updated.get(el.id) ?? el))
    .concat(edges.map((e) => updated.get(e.arrow.id) ?? e.arrow));
  api.scrollToContent(arranged, { fitToContent: true, maxZoom: api.getAppState().zoom.value, animate: true, duration: 300 });
  return true;
}

/* -------------------------------------------- */
/*  Graphe                                      */
/* -------------------------------------------- */

/** Boîte englobante d'éléments (sans tenir compte de la rotation). */
function bounds(elements) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const el of elements) {
    x1 = Math.min(x1, el.x);
    y1 = Math.min(y1, el.y);
    x2 = Math.max(x2, el.x + el.width);
    y2 = Math.max(y2, el.y + el.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
}

/** Ensembles de nœuds reliés entre eux. */
function components(keys, edges) {
  const parent = new Map([...keys].map((k) => [k, k]));
  const find = (k) => (parent.get(k) === k ? k : (parent.set(k, find(parent.get(k))), parent.get(k)));
  for (const { s, t } of edges) if (parent.has(s) && parent.has(t)) parent.set(find(s), find(t));
  const groups = new Map();
  for (const k of keys) {
    const r = find(k);
    if (!groups.has(r)) groups.set(r, new Set());
    groups.get(r).add(k);
  }
  return [...groups.values()];
}

/** Racine : un nœud sans flèche entrante, celui qui en a le plus de sortantes ; sinon le plus relié. */
function pickRoot(component, edges) {
  const out = new Map(), inc = new Map();
  for (const { s, t } of edges) {
    out.set(s, (out.get(s) ?? 0) + 1);
    inc.set(t, (inc.get(t) ?? 0) + 1);
  }
  const score = (k) => (inc.get(k) ? 0 : 1000) + (out.get(k) ?? 0) * 10 + (inc.get(k) ?? 0);
  return [...component].sort((a, b) => score(b) - score(a))[0];
}

/** Arbre (ou graphe en couches) calculé par dagre : centres des nœuds. */
async function layered(component, edges, nodes, rankdir) {
  const { Graph, layout } = await import("@dagrejs/dagre");
  const g = new Graph();
  g.setGraph({ rankdir, nodesep: SPACING.node, ranksep: SPACING.rank });
  g.setDefaultEdgeLabel(() => ({}));
  for (const k of component) {
    const n = nodes.get(k);
    g.setNode(k, { width: n.width, height: n.height });
  }
  for (const { s, t } of edges) g.setEdge(s, t);
  layout(g);
  return new Map([...component].map((k) => [k, { x: g.node(k).x, y: g.node(k).y }]));
}

/**
 * Carte mentale : la racine au centre, ses branches réparties à droite et à gauche, chaque
 * sous-arbre empilé verticalement. Les flèches en trop (cycles, plusieurs parents) ne comptent
 * pas pour la forme de l'arbre.
 */
function mindMap(root, component, edges, nodes) {
  // Arbre couvrant en largeur depuis la racine (sans tenir compte du sens des flèches).
  const neighbours = new Map([...component].map((k) => [k, []]));
  for (const { s, t } of edges) {
    neighbours.get(s).push(t);
    neighbours.get(t).push(s);
  }
  const children = new Map([...component].map((k) => [k, []]));
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const k = queue.shift();
    for (const n of neighbours.get(k)) {
      if (seen.has(n)) continue;
      seen.add(n);
      children.get(k).push(n);
      queue.push(n);
    }
  }

  // Hauteur occupée par chaque sous-arbre.
  const height = new Map();
  const measure = (k) => {
    const kids = children.get(k);
    const own = nodes.get(k).height;
    if (!kids.length) return height.set(k, own).get(k);
    const sum = kids.reduce((acc, c) => acc + measure(c), 0) + SPACING.mindV * (kids.length - 1);
    return height.set(k, Math.max(own, sum)).get(k);
  };
  measure(root);

  // Branches de la racine réparties entre droite et gauche (la plus haute d'abord, du côté le
  // moins chargé), en gardant ensuite l'ordre vertical d'origine.
  const right = [], left = [];
  let hr = 0, hl = 0;
  for (const c of [...children.get(root)].sort((a, b) => height.get(b) - height.get(a))) {
    if (hr <= hl) { right.push(c); hr += height.get(c); }
    else { left.push(c); hl += height.get(c); }
  }
  const byY = (a, b) => nodes.get(a).cy - nodes.get(b).cy;
  right.sort(byY);
  left.sort(byY);

  const pos = new Map([[root, { x: 0, y: 0 }]]);
  const place = (parent, kids, dir) => {
    if (!kids.length) return;
    const p = pos.get(parent);
    const pw = nodes.get(parent).width;
    const total = kids.reduce((acc, c) => acc + height.get(c), 0) + SPACING.mindV * (kids.length - 1);
    let y = p.y - total / 2;
    for (const c of kids) {
      const h = height.get(c);
      const cw = nodes.get(c).width;
      pos.set(c, { x: p.x + dir * (pw / 2 + SPACING.mindH + cw / 2), y: y + h / 2 });
      y += h + SPACING.mindV;
      place(c, [...children.get(c)].sort(byY), dir);
    }
  };
  place(root, right, 1);
  place(root, left, -1);
  return pos;
}

/** Point où le segment entre les centres de a et b sort de la boîte de a (plus un écart). */
function clip(a, b, gap) {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  if (!dx && !dy) return { x: a.cx, y: a.cy };
  const hw = a.width / 2 + gap;
  const hh = a.height / 2 + gap;
  const scale = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: a.cx + dx * scale, y: a.cy + dy * scale };
}
