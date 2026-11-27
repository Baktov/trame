import { MODULE_ID } from "./constants.js";

/**
 * Cartes masquées : un joueur qui n'a pas accès au document d'une carte (personnage secret, objet
 * caché...) voit une carte grise, un cadenas et « Élément caché » au lieu de l'image et du nom.
 *
 * Le masquage se fait seulement à l'affichage, chez ce joueur : la base garde les vraies données
 * (sinon le MJ perdrait le nom). Le client garde l'élément d'origine de chaque élément masqué et
 * c'est lui qu'il renvoie ou enregistre : un joueur ne peut donc pas écraser une carte masquée.
 * Les éléments masqués sont verrouillés chez lui (ni sélection, ni modification).
 *
 * Limite : les vraies données restent lisibles dans la base par un joueur qui voit le schéma et
 * qui fouillerait la console du navigateur.
 */

/** Identifiant du fichier « cadenas » (jamais enregistré : il ne sert qu'à l'affichage). */
export const LOCK_FILE_ID = `${MODULE_ID}-lock`;

/** Cadenas gris (Excalidraw l'éclaircit tout seul en thème sombre). */
const LOCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
<rect x="14" y="28" width="36" height="28" rx="4" fill="#868e96"/>
<path d="M22 28v-8a10 10 0 0 1 20 0v8" fill="none" stroke="#868e96" stroke-width="6"/>
<circle cx="32" cy="41" r="4" fill="#f1f3f5"/><rect x="30" y="42" width="4" height="8" fill="#f1f3f5"/></svg>`;

export const LOCK_FILE = {
  id: LOCK_FILE_ID,
  dataURL: `data:image/svg+xml;base64,${btoa(LOCK_SVG)}`,
  mimeType: "image/svg+xml",
  created: 0,
};

/** Mises à jour de documents qui peuvent changer les droits d'accès aux cartes. */
export const PERMISSION_HOOKS = ["Actor", "Item", "JournalEntry", "JournalEntryPage", "Scene", "RollTable",
  "Macro", "Cards", "Playlist"].map((name) => `update${name}`);

/** L'utilisateur courant peut-il voir le document de cette carte ? */
export function canSee(uuid) {
  if (game.user.isGM) return true;
  let parsed;
  try {
    parsed = foundry.utils.parseUuid(uuid);
  } catch {
    return true;
  }
  // Document d'un compendium : visible si le compendium l'est.
  if (parsed?.collection instanceof foundry.documents.collections.CompendiumCollection) {
    return parsed.collection.visible;
  }
  const doc = fromUuidSync(uuid, { strict: false });
  // Document introuvable chez ce joueur (supprimé, ou pas transmis faute de droit) : masqué par
  // prudence ; le MJ, lui, voit toujours la carte.
  if (!doc) return false;
  if (!doc.testUserPermission) return true;
  return doc.testUserPermission(game.user, "LIMITED");
}

/** Groupes (cartes) à masquer : ceux dont le cadre pointe vers un document invisible. */
export function hiddenGroups(elements) {
  const hidden = new Set();
  if (game.user.isGM) return hidden;
  const seen = new Map();
  for (const el of elements) {
    const uuid = el.customData?.[MODULE_ID]?.uuid;
    const group = el.groupIds?.[0];
    if (!uuid || !group || el.isDeleted) continue;
    if (!seen.has(uuid)) seen.set(uuid, canSee(uuid));
    if (!seen.get(uuid)) hidden.add(group);
  }
  return hidden;
}

/** L'élément appartient-il à une carte masquée ? */
export function isHidden(el, hidden) {
  return hidden.size > 0 && !!el.groupIds?.some((g) => hidden.has(g));
}

/** Rôle d'un élément dans sa carte. */
function role(el) {
  const r = el.customData?.[MODULE_ID]?.role;
  if (r) return r;
  if (el.customData?.[MODULE_ID]?.uuid) return "frame";
  if (el.type === "image") return "image";
  if (el.type === "text") return el.fontSize >= 20 ? "name" : "type";
  return null;
}

/**
 * Version masquée d'un élément de carte (même version : la fusion n'est pas perturbée).
 * @param {boolean} hasImage  La carte a-t-elle une image (remplacée par le cadenas) ? Sinon le
 *   cadenas est mis devant le texte.
 */
export function maskElement(el, hasImage) {
  const masked = { ...el, locked: true };
  switch (role(el)) {
    case "frame":
      masked.strokeColor = "#868e96";
      masked.backgroundColor = "#e9ecef";
      masked.link = null;
      break;
    case "name": {
      const text = `${hasImage ? "" : "🔒 "}${game.i18n.localize("TRAME.HiddenElement")}`;
      masked.text = masked.originalText = text;
      masked.width = Math.max(el.width * 0.5, text.length * el.fontSize * 0.55);
      break;
    }
    case "type":
      masked.strokeColor = "#868e96";
      break;
    case "image":
      masked.fileId = LOCK_FILE_ID;
      break;
  }
  return masked;
}
