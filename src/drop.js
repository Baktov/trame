import { CaptureUpdateAction, convertToExcalidrawElements, hashString, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import { BOARD_TYPE, MODULE_ID } from "./constants.js";

/**
 * Glisser-déposer d'éléments de Foundry (acteurs, objets, journaux, scènes...) dans un schéma.
 *
 * Un élément déposé devient une « carte » : un rectangle aux couleurs du type de document, son
 * image (portrait, icône, vignette de scène) et son nom. Les trois éléments sont groupés ; le
 * rectangle porte le lien `@UUID[...]{nom}` (même syntaxe que les liens de Foundry) : un clic sur
 * l'icône de lien ouvre le document. Un lien `@UUID[...]` tapé à la main fonctionne aussi.
 *
 * L'image n'est pas copiée dans le schéma : Excalidraw la charge depuis son adresse dans Foundry.
 */

/** Couleurs de la carte selon le type de document (trait, fond) : palette d'Excalidraw. */
const COLORS = {
  Actor: ["#e03131", "#ffc9c9"],
  Item: ["#f08c00", "#ffec99"],
  JournalEntry: ["#1971c2", "#a5d8ff"],
  JournalEntryPage: ["#1971c2", "#a5d8ff"],
  Scene: ["#2f9e44", "#b2f2bb"],
  RollTable: ["#9c36b5", "#eebefa"],
  Macro: ["#0c8599", "#99e9f2"],
  Cards: ["#e8590c", "#ffd8a8"],
  Playlist: ["#6741d9", "#d0bfff"],
  PlaylistSound: ["#6741d9", "#d0bfff"],
};
const DEFAULT_COLORS = ["#495057", "#e9ecef"];

const PAD = 12;
const IMAGE_SIZE = 56;
const MAX_NAME = 40;

/** Lien Foundry vers un document, reconnu au clic. */
const UUID_LINK = /^@UUID\[([^\]]+)\]/;

/* -------------------------------------------- */
/*  Dépôt                                       */
/* -------------------------------------------- */

/**
 * Données de glisser-déposer de Foundry, ou null si ce n'est pas un document de Foundry
 * (fichier, image, texte : laissés à Excalidraw).
 */
export function foundryDragData(event) {
  const types = event.dataTransfer?.types ?? [];
  if (types.includes("Files") || !types.includes("text/plain")) return null;
  const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return data?.uuid && data?.type ? data : null;
}

/** Dépose le document décrit par data au point du dépôt. */
export async function dropDocument(api, data, event) {
  const doc = await fromUuid(data.uuid);
  if (!doc) {
    ui.notifications.warn("TRAME.DropNotFound", { localize: true });
    return;
  }
  if (!doc.name) {
    ui.notifications.warn("TRAME.DropUnsupported", { localize: true });
    return;
  }
  const appState = api.getAppState();
  const center = viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, appState);
  const image = documentImage(doc);
  if (image) {
    api.addFiles([{ id: image.id, dataURL: image.url, mimeType: image.mimeType, created: Date.now() }]);
  }
  const elements = buildCard(doc, image, center, appState);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...elements],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

/** Image à afficher sur la carte, ou null (pas d'image, ou icône générique de Foundry). */
function documentImage(doc) {
  let src = null;
  if (doc.documentName === "Scene") src = doc.thumb;
  else if (doc.documentName === "JournalEntryPage") src = doc.type === "image" ? doc.src : null;
  else src = doc.img;
  if (!src || src.startsWith("icons/svg/")) return null;
  const ext = src.split("?")[0].split(".").pop().toLowerCase();
  const mimeType = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
    svg: "image/svg+xml", avif: "image/avif" }[ext] ?? "image/png";
  // Identifiant stable par image : la même image déposée deux fois n'est stockée qu'une fois.
  return { id: `${MODULE_ID}-${Math.abs(hashString(src)).toString(36)}`, url: src, mimeType };
}

/** Libellé du type : sous-type du système s'il existe (« Personnage »), sinon type de document. */
function typeLabel(doc) {
  const sub = doc.type && CONFIG[doc.documentName]?.typeLabels?.[doc.type];
  // Certains systèmes ne traduisent pas leurs sous-types : on se rabat alors sur le type.
  if (sub && doc.documentName !== "JournalEntryPage" && game.i18n.has(sub)) return game.i18n.localize(sub);
  return game.i18n.localize(doc.constructor.metadata.label);
}

/** Éléments Excalidraw de la carte d'un document, centrée sur center. */
function buildCard(doc, image, center, appState) {
  const [stroke, background] = COLORS[doc.documentName] ?? DEFAULT_COLORS;
  const name = doc.name.length > MAX_NAME ? `${doc.name.slice(0, MAX_NAME - 1)}…` : doc.name;
  const fontFamily = appState.currentItemFontFamily;
  const nameSkeleton = { type: "text", text: name, fontSize: 20, fontFamily, strokeColor: "#1e1e1e" };
  const typeSkeleton = { type: "text", text: typeLabel(doc), fontSize: 14, fontFamily, strokeColor: stroke };

  // Mesure des textes (positions provisoires), pour dimensionner la carte.
  const [nameEl, typeEl] = convertToExcalidrawElements([{ ...nameSkeleton, x: 0, y: 0 }, { ...typeSkeleton, x: 0, y: 0 }]);
  const textX = PAD + (image ? IMAGE_SIZE + PAD : 0);
  const textHeight = nameEl.height + 2 + typeEl.height;
  const width = Math.max(160, textX + Math.max(nameEl.width, typeEl.width) + PAD);
  const height = Math.max(image ? IMAGE_SIZE : 0, textHeight) + 2 * PAD;
  const x = center.x - width / 2;
  const y = center.y - height / 2;
  const textY = y + (height - textHeight) / 2;

  const groupIds = [foundry.utils.randomID()];
  const skeletons = [
    {
      type: "rectangle", x, y, width, height, groupIds,
      strokeColor: stroke, backgroundColor: background, fillStyle: "solid", strokeWidth: 2,
      roundness: { type: 3 },
      link: `@UUID[${doc.uuid}]{${doc.name}}`,
      customData: { [MODULE_ID]: { uuid: doc.uuid, documentName: doc.documentName } },
    },
    { ...nameSkeleton, x: x + textX, y: textY, groupIds, customData: { [MODULE_ID]: { role: "name" } } },
    { ...typeSkeleton, x: x + textX, y: textY + nameEl.height + 2, groupIds, customData: { [MODULE_ID]: { role: "type" } } },
  ];
  if (image) {
    skeletons.push({
      type: "image", fileId: image.id, groupIds, customData: { [MODULE_ID]: { role: "image" } },
      x: x + PAD, y: y + (height - IMAGE_SIZE) / 2, width: IMAGE_SIZE, height: IMAGE_SIZE,
    });
  }
  return convertToExcalidrawElements(skeletons);
}

/* -------------------------------------------- */
/*  Ouverture                                   */
/* -------------------------------------------- */

/**
 * Clic sur le lien d'un élément : un lien `@UUID[...]` ouvre le document dans Foundry au lieu
 * d'ouvrir un onglet du navigateur.
 */
/**
 * Carte (document de Foundry) sous le pointeur, ou null : la plus haute dans l'ordre d'affichage.
 * @returns {string|null}  UUID du document de la carte.
 */
export function cardAt(api, clientX, clientY) {
  const { x, y } = viewportCoordsToSceneCoords({ clientX, clientY }, api.getAppState());
  const elements = api.getSceneElements();
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    const uuid = el.customData?.[MODULE_ID]?.uuid;
    if (uuid && x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height) return uuid;
  }
  return null;
}

export function onLinkOpen(element, event) {
  const uuid = element.customData?.[MODULE_ID]?.uuid ?? element.link?.match(UUID_LINK)?.[1];
  if (!uuid) return;
  event.preventDefault();
  openDocument(uuid);
}

/** Ouvre un document de Foundry (fiche, journal à la bonne page, scène, autre schéma). */
export async function openDocument(uuid) {
  const doc = await fromUuid(uuid);
  if (!doc) {
    ui.notifications.warn("TRAME.DropNotFound", { localize: true });
    return;
  }
  if (!game.user.isGM && doc.testUserPermission && !doc.testUserPermission(game.user, "LIMITED")) {
    ui.notifications.warn("TRAME.NoAccess", { localize: true });
    return;
  }
  // Lien vers un autre schéma : on ouvre le schéma lui-même.
  const boardPage = doc.documentName === "JournalEntry" ? doc.pages.find((p) => p.type === BOARD_TYPE)
    : (doc.documentName === "JournalEntryPage" && doc.type === BOARD_TYPE ? doc : null);
  if (boardPage) {
    const { BoardApp } = await import("./board-app.js");
    BoardApp.open(boardPage);
    return;
  }
  switch (doc.documentName) {
    case "JournalEntryPage":
      return raise(await doc.parent.sheet.render(true, { pageId: doc.id }));
    case "Scene":
      return doc.view();
    default:
      return raise(await doc.sheet?.render(true));
  }
}

/**
 * Le clic sur le lien remet aussi la fenêtre du schéma au premier plan, par-dessus la fiche qui
 * vient de s'ouvrir : on fait remonter la fiche ensuite (fenêtres v2 et anciennes fenêtres v1,
 * encore utilisées par certains systèmes).
 */
function raise(app) {
  if (!app) return;
  setTimeout(() => {
    if (typeof app.bringToFront === "function") app.bringToFront();
    else app.bringToTop?.();
  }, 50);
}
