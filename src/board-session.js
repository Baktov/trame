import { CaptureUpdateAction, reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { emitCollab, sessions } from "./collab-bus.js";
import { DELETED_TTL, POINTER_DELAY, SAVE_DELAY, SEND_DELAY } from "./constants.js";
import { LOCK_FILE, LOCK_FILE_ID, PERMISSION_HOOKS, hiddenGroups, isHidden, maskElement } from "./mask.js";

/** Somme des versions des éléments : change à chaque modification réelle de la scène. */
function sceneSignature(elements) {
  let sum = elements.length;
  for (const el of elements) sum += el.version;
  return sum;
}

/** L'utilisateur peut-il modifier cette page ? */
function canEdit(page, user) {
  return !!user && page.canUserModify(user, "update");
}

/**
 * Session de collaboration sur un schéma ouvert : une par fenêtre.
 *
 * - Chaque modification locale est envoyée aux autres clients qui ont le schéma ouvert (socket du
 *   module), seulement les éléments dont la version a changé.
 * - Les modifications reçues sont fusionnées élément par élément (version d'Excalidraw) : deux
 *   personnes peuvent modifier des éléments différents en même temps sans s'écraser.
 * - Un seul client enregistre en base : le « meneur », celui des présents qui peut modifier et dont
 *   l'identifiant est le plus petit. S'il part, le suivant prend le relais.
 * - Les curseurs, sélections et pointeurs laser des autres sont affichés.
 *
 * Messages (action) : hello (j'ouvre le schéma), here (réponse : je suis là, voici ma scène),
 * elements (modifications), pointer (curseur), bye (je ferme).
 */
export class BoardSession {
  /** @param {JournalEntryPage} page */
  constructor(page) {
    this.page = page;
    this.uuid = page.uuid;
    /** API d'Excalidraw. */
    this.api = null;
    /** Autres utilisateurs qui ont le schéma ouvert : id → curseur. */
    this.peers = new Map();
    /** Dernière version envoyée ou reçue de chaque élément (pour n'envoyer que les changements). */
    this.knownVersions = new Map();
    /** Images déjà envoyées ou reçues. */
    this.knownFiles = new Set();
    this.background = null;
    this.savedSignature = null;
    this.dirty = false;
    this.started = false;
    this.closed = false;
    this.saveTimer = null;
    this.sendTimer = null;
    this.lastSend = 0;
    this.pointerTimer = null;
    this.lastPointerSend = 0;
    this.pendingPointer = null;
    this.hookId = null;
    /** Crochets des changements de droits sur les documents des cartes : [nom, id]. */
    this.permissionHooks = [];
    /** Éléments masqués chez cet utilisateur : id → élément d'origine (celui qu'on partage). */
    this.originals = new Map();
  }

  /* -------------------------------------------- */
  /*  Cartes masquées                             */
  /* -------------------------------------------- */

  /**
   * Prépare des éléments pour l'affichage chez cet utilisateur : les cartes de documents qu'il ne
   * peut pas voir sont masquées (l'élément d'origine est gardé de côté).
   * @param {object[]} elements  Éléments à préparer (versions partagées).
   * @param {object[]} context   Scène complète (versions partagées), pour retrouver les cartes.
   */
  #toLocal(elements, context = elements) {
    const hidden = hiddenGroups(context);
    const withImage = new Set();
    for (const el of context) if (el.type === "image" && !el.isDeleted && el.groupIds?.[0]) withImage.add(el.groupIds[0]);
    return elements.map((el) => {
      if (isHidden(el, hidden)) {
        this.originals.set(el.id, el);
        return maskElement(el, withImage.has(el.groupIds[0]));
      }
      this.originals.delete(el.id);
      return el;
    });
  }

  /** Version partagée d'un élément (l'élément d'origine s'il est masqué chez cet utilisateur). */
  #toShared(el) {
    const original = this.originals.get(el.id);
    if (!original) return el;
    // Carte masquée déplacée ici (réorganisation automatique) : on partage la nouvelle position,
    // jamais le contenu masqué.
    if (el.version > original.version) {
      const moved = { ...original, x: el.x, y: el.y, version: el.version, versionNonce: el.versionNonce, updated: el.updated };
      this.originals.set(el.id, moved);
      return moved;
    }
    return original;
  }

  /** Les droits sur un document ont changé : masque ou démasque les cartes concernées. */
  #refreshMasks = () => {
    if (!this.api || this.closed) return;
    const before = new Set(this.originals.keys());
    const shared = this.api.getSceneElementsIncludingDeleted().map((el) => this.#toShared(el));
    const local = this.#toLocal(shared);
    const changed = before.size !== this.originals.size || [...before].some((id) => !this.originals.has(id));
    if (changed) this.api.updateScene({ elements: local, captureUpdate: CaptureUpdateAction.NEVER });
  };

  /* -------------------------------------------- */
  /*  Branchement sur Excalidraw                  */
  /* -------------------------------------------- */

  /** Données de départ d'Excalidraw, lues dans la base. */
  initialData() {
    const { elements, files, viewBackgroundColor } = this.page.system;
    this.savedSignature = sceneSignature(elements);
    for (const el of elements) this.knownVersions.set(el.id, el.version);
    for (const id of Object.keys(files)) this.knownFiles.add(id);
    this.background = viewBackgroundColor;
    return {
      elements: this.#toLocal(foundry.utils.deepClone(elements)),
      files: { ...foundry.utils.deepClone(files), [LOCK_FILE_ID]: LOCK_FILE },
      appState: { viewBackgroundColor },
      scrollToContent: true,
    };
  }

  attach = (api) => {
    this.api = api;
  };

  /** Toute modification de l'état d'Excalidraw (scène, sélection, vue...). */
  onChange = (elements, appState) => {
    if (this.closed || !this.api) return;
    // Premier appel : la scène de départ est chargée, on annonce sa présence.
    if (!this.started) this.#start();

    const bgChanged = appState.viewBackgroundColor !== this.background;
    const signature = sceneSignature(elements);
    if (canEdit(this.page, game.user)) {
      const changed = bgChanged || elements.some((el) => (this.knownVersions.get(el.id) ?? -1) < el.version);
      if (changed) this.#scheduleSend();
    }
    if (signature !== this.savedSignature || bgChanged) {
      this.dirty = true;
      this.#scheduleSave();
    }
  };

  /** Le curseur a bougé dans le schéma. */
  onPointerUpdate = ({ pointer, button }) => {
    if (this.closed || !this.peers.size) return;
    this.pendingPointer = { pointer, button };
    if (this.pointerTimer) return;
    const wait = Math.max(0, this.lastPointerSend + POINTER_DELAY - Date.now());
    this.pointerTimer = setTimeout(() => {
      this.pointerTimer = null;
      this.lastPointerSend = Date.now();
      if (!this.pendingPointer || !this.api) return;
      emitCollab({
        pageUuid: this.uuid,
        action: "pointer",
        ...this.pendingPointer,
        selectedElementIds: this.api.getAppState().selectedElementIds,
      });
      this.pendingPointer = null;
    }, wait);
  };

  #start() {
    this.started = true;
    sessions.set(this.uuid, this);
    this.hookId = Hooks.on("updateJournalEntryPage", this.#onPageUpdate);
    for (const hook of PERMISSION_HOOKS) {
      this.permissionHooks.push([hook, Hooks.on(hook, (doc, changes) => {
        if ("ownership" in changes) this.#refreshMasks();
      })]);
    }
    emitCollab({ pageUuid: this.uuid, action: "hello" });
  }

  /* -------------------------------------------- */
  /*  Envoi                                       */
  /* -------------------------------------------- */

  #scheduleSend() {
    if (this.sendTimer) return;
    const wait = Math.max(0, this.lastSend + SEND_DELAY - Date.now());
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null;
      this.lastSend = Date.now();
      this.#sendChanges();
    }, wait);
  }

  /** Envoie aux autres les éléments modifiés depuis le dernier envoi. */
  #sendChanges() {
    if (!this.api || !canEdit(this.page, game.user)) return;
    const changed = this.api.getSceneElementsIncludingDeleted()
      .filter((el) => (this.knownVersions.get(el.id) ?? -1) < el.version);
    const background = this.api.getAppState().viewBackgroundColor;
    const bgChanged = background !== this.background;
    for (const el of changed) this.knownVersions.set(el.id, el.version);
    // Une carte masquée est renvoyée avec son contenu d'origine (seule sa position peut changer).
    const elements = changed.map((el) => this.#toShared(el));
    this.background = background;
    if (!this.peers.size || (!elements.length && !bgChanged)) return;
    const files = this.#filesFor(elements, true);
    emitCollab({ pageUuid: this.uuid, action: "elements", elements, files, background: bgChanged ? background : undefined });
  }

  /** Images utilisées par ces éléments (seulement celles pas encore envoyées si onlyNew). */
  #filesFor(elements, onlyNew) {
    const all = this.api.getFiles();
    const files = {};
    for (const el of elements) {
      if (!el.fileId || !all[el.fileId] || (onlyNew && this.knownFiles.has(el.fileId))) continue;
      files[el.fileId] = all[el.fileId];
      this.knownFiles.add(el.fileId);
    }
    return Object.keys(files).length ? files : undefined;
  }

  /* -------------------------------------------- */
  /*  Réception                                   */
  /* -------------------------------------------- */

  /** Message de collaboration reçu pour ce schéma. */
  receive(message) {
    if (this.closed) return;
    const { action, userId } = message;
    const user = game.users.get(userId);
    switch (action) {
      case "hello":
        this.#addPeer(userId);
        emitCollab({ pageUuid: this.uuid, action: "here", to: userId, ...this.#fullScene() });
        break;
      case "here":
        this.#addPeer(userId);
        if (message.elements && canEdit(this.page, user)) this.#applyRemote(message);
        break;
      case "elements":
        this.#addPeer(userId);
        if (canEdit(this.page, user)) this.#applyRemote(message);
        break;
      case "pointer": {
        const peer = this.#addPeer(userId, false);
        peer.pointer = message.pointer;
        peer.button = message.button;
        peer.selectedElementIds = message.selectedElementIds;
        this.#refreshCollaborators();
        break;
      }
      case "bye":
        this.userLeft(userId);
        break;
    }
  }

  /** Scène complète (pour un nouvel arrivant), seulement si on peut modifier le schéma. */
  #fullScene() {
    if (!this.api || !canEdit(this.page, game.user)) return {};
    const elements = this.api.getSceneElementsIncludingDeleted().map((el) => this.#toShared(el));
    return { elements, files: this.#filesFor(elements, false), background: this.api.getAppState().viewBackgroundColor };
  }

  /** Fusionne des éléments venus d'un autre client (ou de la base) dans la scène. */
  #applyRemote({ elements, files, background }) {
    if (!this.api) return;
    if (files) {
      const known = this.api.getFiles();
      const added = Object.values(files).filter((f) => !known[f.id]);
      for (const f of Object.values(files)) this.knownFiles.add(f.id);
      if (added.length) this.api.addFiles(added);
    }
    const scene = {};
    if (elements?.length) {
      const remote = restoreElements(elements, null);
      // Ce qu'on a reçu n'a pas à être renvoyé (on garde la version la plus haute connue).
      for (const el of remote) {
        this.knownVersions.set(el.id, Math.max(this.knownVersions.get(el.id) ?? -1, el.version));
      }
      const local = this.api.getSceneElementsIncludingDeleted();
      const shared = new Map(local.map((el) => [el.id, this.#toShared(el)]));
      for (const el of remote) shared.set(el.id, el);
      const prepared = this.#toLocal(remote, [...shared.values()]);
      scene.elements = reconcileElements(local, prepared, this.api.getAppState());
    }
    if (background && background !== this.api.getAppState().viewBackgroundColor) {
      this.background = background;
      scene.appState = { viewBackgroundColor: background };
    }
    if (scene.elements || scene.appState) {
      this.api.updateScene({ ...scene, captureUpdate: CaptureUpdateAction.NEVER });
    }
  }

  /** Enregistrement fait par un autre client : on fusionne (au cas où un message se serait perdu). */
  #onPageUpdate = (page, changes, options, userId) => {
    if (page !== this.page || userId === game.user.id || !this.api) return;
    const system = changes.system;
    if (!system) return;
    this.#applyRemote({ elements: system.elements, files: system.files, background: system.viewBackgroundColor });
    if (options.trameSignature !== undefined) {
      this.savedSignature = options.trameSignature;
      this.dirty = sceneSignature(this.api.getSceneElementsIncludingDeleted()) !== this.savedSignature;
    }
  };

  /* -------------------------------------------- */
  /*  Présence                                    */
  /* -------------------------------------------- */

  #addPeer(userId, refresh = true) {
    let peer = this.peers.get(userId);
    if (!peer) {
      peer = {};
      this.peers.set(userId, peer);
      if (refresh) this.#refreshCollaborators();
    }
    return peer;
  }

  /** Un utilisateur a fermé le schéma ou s'est déconnecté. */
  userLeft(userId) {
    if (!this.peers.delete(userId)) return;
    this.#refreshCollaborators();
    // Si on devient le meneur, on enregistre ce qui ne l'a pas encore été.
    if (this.dirty) this.#scheduleSave();
  }

  /** Les autres présents, pour Excalidraw (liste en haut à droite, curseurs, sélections). */
  #refreshCollaborators() {
    if (!this.api) return;
    const collaborators = new Map();
    for (const [id, peer] of this.peers) {
      const user = game.users.get(id);
      if (!user) continue;
      const color = user.color?.css ?? "#888888";
      collaborators.set(id, {
        id,
        socketId: id,
        username: user.name,
        color: { background: color, stroke: color },
        pointer: peer.pointer,
        button: peer.button,
        selectedElementIds: peer.selectedElementIds,
      });
    }
    this.api.updateScene({ collaborators });
  }

  /* -------------------------------------------- */
  /*  Enregistrement                              */
  /* -------------------------------------------- */

  /** Ce client est-il celui qui enregistre ? */
  isLeader() {
    if (!canEdit(this.page, game.user)) return false;
    for (const id of this.peers.keys()) {
      if (id < game.user.id && canEdit(this.page, game.users.get(id))) return false;
    }
    return true;
  }

  #scheduleSave() {
    if (!this.isLeader()) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY);
  }

  /** Enregistre la scène en base (seulement le meneur, sauf si force). */
  async save({ force = false } = {}) {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.dirty || !this.api || (!force && !this.isLeader())) return;
    const page = this.page;
    // Plus le droit d'écrire (partage retiré) ou schéma supprimé : rien à enregistrer.
    if (!page.parent?.collection?.has(page.parent.id) || !canEdit(page, game.user)) {
      this.dirty = false;
      return;
    }
    const all = this.api.getSceneElementsIncludingDeleted().map((el) => this.#toShared(el));
    const signature = sceneSignature(all);
    // Les éléments supprimés sont gardés un temps (pour la fusion entre clients), puis oubliés.
    const limit = Date.now() - DELETED_TTL;
    const elements = all.filter((el) => !el.isDeleted || el.updated > limit);
    // Seules les images encore utilisées par un élément sont gardées.
    const used = new Set(all.filter((el) => el.fileId && !el.isDeleted).map((el) => el.fileId));
    const files = Object.fromEntries(Object.entries(this.api.getFiles()).filter(([id]) => used.has(id)));
    const background = this.api.getAppState().viewBackgroundColor;
    this.dirty = false;
    try {
      await page.update({
        "system.elements": elements,
        "system.files": files,
        "system.viewBackgroundColor": background,
      }, { diff: false, trameEditor: true, trameSignature: signature });
      this.savedSignature = signature;
    } catch (err) {
      this.dirty = true;
      console.error("trame | échec de l'enregistrement du schéma", err);
      ui.notifications.error("TRAME.SaveFailed", { localize: true });
    }
  }

  /* -------------------------------------------- */
  /*  Fermeture                                   */
  /* -------------------------------------------- */

  /**
   * Fermeture de la fenêtre : envoie les dernières modifications, enregistre si on est le meneur
   * (ou si personne d'autre ne peut le faire), puis prévient les autres.
   * @param {{save?: boolean}} options  save: false quand l'accès a été retiré.
   */
  async close({ save = true } = {}) {
    if (this.closed) return;
    clearTimeout(this.sendTimer);
    clearTimeout(this.pointerTimer);
    if (save && this.started) this.#sendChanges();
    if (save) await this.save();
    this.closed = true;
    clearTimeout(this.saveTimer);
    if (this.started) emitCollab({ pageUuid: this.uuid, action: "bye" });
    if (sessions.get(this.uuid) === this) sessions.delete(this.uuid);
    if (this.hookId !== null) Hooks.off("updateJournalEntryPage", this.hookId);
    for (const [hook, id] of this.permissionHooks) Hooks.off(hook, id);
    this.permissionHooks = [];
    this.api = null;
  }
}
