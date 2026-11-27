import { receiveCollab } from "./collab-bus.js";
import { BOARD_TYPE, MODULE_ID, SOCKET } from "./constants.js";
import { RELAY_MAX, uploadImage } from "./files.js";

/**
 * Gestion des schémas : un schéma = un journal qui contient une page de type « trame.board ».
 *
 * Droits (ceux de Foundry, posés sur le journal ; la page en hérite) :
 * - aucun accès (NONE) ;
 * - lecture (OBSERVER) ;
 * - écriture (OWNER).
 * Le créateur (drapeau flags.trame.creator) a toujours l'écriture. Seuls le créateur et le MJ
 * peuvent partager, renommer et supprimer le schéma.
 *
 * Un joueur n'a en général pas le droit de créer des journaux, ni de régler les droits : ces
 * demandes passent par le MJ actif, par le socket du module.
 */

const LEVELS = CONST.DOCUMENT_OWNERSHIP_LEVELS;
export const SHARE_LEVELS = { none: LEVELS.NONE, read: LEVELS.OBSERVER, write: LEVELS.OWNER };

const REQUEST_TIMEOUT = 10000;

/* -------------------------------------------- */
/*  Lecture                                     */
/* -------------------------------------------- */

/** Ce journal est-il un schéma Trame ? */
export function isBoard(entry) {
  return entry?.documentName === "JournalEntry" && entry.pages.some((p) => p.type === BOARD_TYPE);
}

/** La page « schéma » d'un journal. */
export function boardPage(entry) {
  return entry.pages.find((p) => p.type === BOARD_TYPE);
}

/** Tous les schémas que l'utilisateur courant peut voir. */
export function visibleBoards() {
  return game.journal.filter((e) => isBoard(e) && e.visible);
}

/** Identifiant du créateur, ou null pour un schéma du MJ. */
export function creatorId(entry) {
  return entry.getFlag(MODULE_ID, "creator") ?? null;
}

/** L'utilisateur peut-il partager, renommer et supprimer ce schéma ? */
export function canManage(entry, user = game.user) {
  if (user.isGM) return true;
  return creatorId(entry) === user.id;
}

/** L'utilisateur est-il le créateur de ce schéma (le MJ l'est des schémas sans créateur) ? */
export function isMine(entry, user = game.user) {
  const creator = creatorId(entry);
  return creator ? creator === user.id : user.isGM;
}

/**
 * Résumé du partage : « private », « read » ou « write » (le plus large accordé à quelqu'un
 * d'autre que le créateur), utilisé pour l'icône de la liste.
 */
export function shareSummary(entry) {
  const creator = creatorId(entry);
  let max = entry.ownership.default ?? LEVELS.NONE;
  for (const [id, level] of Object.entries(entry.ownership)) {
    if (id === "default" || id === creator) continue;
    if (game.users.get(id)?.isGM) continue;
    max = Math.max(max, level);
  }
  if (max >= LEVELS.OWNER) return "write";
  if (max >= LEVELS.OBSERVER) return "read";
  return "private";
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

/**
 * Crée un schéma au nom de l'utilisateur courant et renvoie le journal créé.
 * Le MJ le crée lui-même ; un joueur le demande au MJ actif.
 */
export async function createBoard(name) {
  name ||= game.i18n.localize("TRAME.NewBoardName");
  if (game.user.isGM) return doCreateBoard(name, game.user.id);
  const result = await requestGM("create", { name });
  return result?.uuid ? fromUuid(result.uuid) : null;
}

/**
 * Applique un partage.
 * @param {JournalEntry} entry
 * @param {{default: number, users: Record<string, number|null>}} share  Niveau pour tout le
 *   monde, et niveau propre à certains joueurs (null = comme tout le monde).
 */
export async function shareBoard(entry, share) {
  if (game.user.isGM) return doShareBoard(entry, share);
  return requestGM("share", { entryId: entry.id, share });
}

/** Renomme le schéma (journal et page). */
export async function renameBoard(entry, name) {
  if (!name || !canManage(entry)) return;
  await entry.update({ name });
  await boardPage(entry)?.update({ name });
}

/** Supprime le schéma après confirmation. */
export async function deleteBoard(entry) {
  if (!canManage(entry)) return;
  if (game.user.isGM || entry.canUserModify(game.user, "delete")) {
    return entry.deleteDialog();
  }
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: game.i18n.localize("TRAME.DeleteTitle") },
    content: `<p>${game.i18n.format("TRAME.DeleteConfirm", { name: foundry.utils.escapeHTML(entry.name) })}</p>`,
  });
  if (ok) return requestGM("delete", { entryId: entry.id });
}

/* -------------------------------------------- */
/*  Côté MJ                                     */
/* -------------------------------------------- */

/** Dossier « Schémas (Trame) » des journaux, créé au besoin. */
async function boardsFolder() {
  const folder = game.folders.find((f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "boards"));
  if (folder) return folder;
  return Folder.implementation.create({
    name: game.i18n.localize("TRAME.FolderName"),
    type: "JournalEntry",
    color: "#7a4fd6",
    flags: { [MODULE_ID]: { boards: true } },
  });
}

async function doCreateBoard(name, userId) {
  const user = game.users.get(userId);
  const ownership = { default: LEVELS.NONE };
  if (user && !user.isGM) ownership[userId] = LEVELS.OWNER;
  const folder = await boardsFolder();
  return JournalEntry.implementation.create({
    name,
    folder: folder?.id ?? null,
    ownership,
    flags: { [MODULE_ID]: { creator: user?.isGM ? null : userId } },
    pages: [{ name, type: BOARD_TYPE }],
  });
}

async function doShareBoard(entry, share) {
  const creator = creatorId(entry);
  const allowed = new Set(Object.values(SHARE_LEVELS));
  // L'objet des droits est remplacé en entier (comme la fenêtre de droits de Foundry) : un joueur
  // absent de la liste suit le niveau « tous les joueurs ». Les entrées des MJ sont gardées.
  const ownership = { default: allowed.has(share.default) ? share.default : LEVELS.NONE };
  for (const [id, level] of Object.entries(entry.ownership)) {
    if (game.users.get(id)?.isGM) ownership[id] = level;
  }
  for (const user of game.users) {
    if (user.isGM || user.id === creator) continue;
    const level = share.users?.[user.id];
    if (allowed.has(level)) ownership[user.id] = level;
  }
  if (creator) ownership[creator] = LEVELS.OWNER;
  return entry.update({ ownership: _replace(ownership) }, { trameShare: true });
}

/** Traite une demande d'un joueur (seulement sur le client du MJ actif). */
async function handleRequest({ action, requestId, userId, data }) {
  if (!game.user.isActiveGM) return;
  const user = game.users.get(userId);
  let result = {};
  try {
    if (!user) throw new Error("unknown user");
    switch (action) {
      case "create": {
        const entry = await doCreateBoard(String(data.name).slice(0, 200), userId);
        result = { uuid: entry?.uuid };
        break;
      }
      case "share": {
        const entry = game.journal.get(data.entryId);
        if (!isBoard(entry) || !canManage(entry, user)) throw new Error("not allowed");
        await doShareBoard(entry, data.share);
        break;
      }
      case "upload": {
        // Image d'un schéma envoyée par un joueur qui n'a pas le droit d'envoyer des fichiers.
        const entry = game.journal.get(data.entryId);
        if (!isBoard(entry) || !entry.canUserModify(user, "update")) throw new Error("not allowed");
        if (typeof data.dataURL !== "string" || data.dataURL.length > RELAY_MAX) throw new Error("image too large");
        result = { path: await uploadImage(data.id, data.mimeType, data.dataURL) };
        break;
      }
      case "delete": {
        const entry = game.journal.get(data.entryId);
        if (!isBoard(entry) || !canManage(entry, user)) throw new Error("not allowed");
        await entry.delete();
        break;
      }
      default: throw new Error(`unknown action ${action}`);
    }
  } catch (err) {
    console.error(`${MODULE_ID} | demande « ${action} » de ${user?.name} refusée`, err);
    result = { error: err.message };
  }
  game.socket.emit(SOCKET, { type: "response", requestId, userId, result });
}

/* -------------------------------------------- */
/*  Socket                                      */
/* -------------------------------------------- */

const pending = new Map();

/** Envoie une demande au MJ actif et attend sa réponse. */
export function requestGM(action, data, timeout = REQUEST_TIMEOUT) {
  if (!game.users.activeGM) {
    ui.notifications.warn("TRAME.NeedGM", { localize: true });
    return Promise.resolve(null);
  }
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      ui.notifications.error("TRAME.GMNoAnswer", { localize: true });
      resolve(null);
    }, timeout);
    pending.set(requestId, (result) => {
      clearTimeout(timer);
      if (result?.error) ui.notifications.error("TRAME.RequestRefused", { localize: true });
      resolve(result?.error ? null : result);
    });
    game.socket.emit(SOCKET, { type: "request", action, requestId, userId: game.user.id, data });
  });
}

export function registerSocket() {
  game.socket.on(SOCKET, (message) => {
    if (message.type === "collab") receiveCollab(message);
    else if (message.type === "request") handleRequest(message);
    else if (message.type === "response" && message.userId === game.user.id) {
      pending.get(message.requestId)?.(message.result);
      pending.delete(message.requestId);
    }
  });
}

/* -------------------------------------------- */
/*  Garde-fous                                  */
/* -------------------------------------------- */

/**
 * Un joueur qui a l'écriture sur un schéma est « propriétaire » au sens de Foundry : il pourrait le
 * supprimer ou en changer les droits depuis l'interface de Foundry. On l'en empêche : seuls le
 * créateur et le MJ le peuvent.
 */
export function registerGuards() {
  Hooks.on("preDeleteJournalEntry", (entry) => {
    if (!isBoard(entry) || canManage(entry)) return;
    ui.notifications.warn("TRAME.OnlyCreator", { localize: true });
    return false;
  });
  Hooks.on("preUpdateJournalEntry", (entry, changes) => {
    if (!isBoard(entry) || game.user.isGM) return;
    if (("ownership" in changes) || (("name" in changes) && !canManage(entry))) {
      ui.notifications.warn("TRAME.OnlyCreator", { localize: true });
      return false;
    }
  });
}
