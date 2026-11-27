import { MODULE_ID } from "./constants.js";

/**
 * Images des schémas en fichiers dans les données de Foundry.
 *
 * Excalidraw garde chaque image collée ou déposée sous forme de « data URL » (l'image entière,
 * encodée en texte). Trame l'envoie dans les données de Foundry (dossier `worlds/<monde>/trame`)
 * et ne garde dans le schéma que son chemin : la base et les messages entre joueurs restent
 * légers.
 *
 * Un joueur sans le droit d'envoyer des fichiers passe par le MJ connecté (image réduite avant
 * l'envoi). Les SVG restent intégrés : Excalidraw les relit comme du texte.
 */

const EXTENSIONS = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
};

/** Taille au-delà de laquelle une image envoyée par le MJ est d'abord réduite (caractères). */
const RELAY_LIMIT = 700_000;
/** Plus grand côté d'une image réduite (pixels). */
const RELAY_MAX_SIDE = 1600;
/** Taille maximale acceptée par le MJ pour une image relayée (caractères). */
export const RELAY_MAX = 4_000_000;

const FilePicker = () => foundry.applications.apps.FilePicker.implementation;

/** Type d'image d'après l'extension d'un chemin (ou null). */
export function mimeFromPath(path) {
  const ext = String(path).split("?")[0].split(".").pop().toLowerCase();
  if (ext === "jpeg") return "image/jpeg";
  return Object.keys(EXTENSIONS).find((mime) => EXTENSIONS[mime] === ext) ?? null;
}

/** Type d'une data URL (ou null). */
export function mimeFromDataURL(dataURL) {
  return String(dataURL).match(/^data:([^;,]+)/)?.[1] ?? null;
}

/** Dossier des images des schémas. */
export function imageFolder() {
  return `worlds/${game.world.id}/${MODULE_ID}`;
}

export function isDataURL(url) {
  return typeof url === "string" && url.startsWith("data:");
}

/** Cette image peut-elle devenir un fichier ? */
export function canStore(file) {
  return isDataURL(file?.dataURL) && file.mimeType in EXTENSIONS;
}

/** Data URL → fichier. */
function dataURLToFile(dataURL, name) {
  const [head, body] = dataURL.split(",");
  const mime = head.match(/data:([^;]+)/)?.[1] ?? "application/octet-stream";
  const bytes = head.includes(";base64") ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(body));
  return new File([bytes], name, { type: mime });
}

/** Crée le dossier des images s'il n'existe pas. */
async function ensureFolder() {
  const folder = imageFolder();
  try {
    await FilePicker().browse("data", folder);
  } catch {
    await FilePicker().createDirectory("data", folder, { notify: false });
  }
  return folder;
}

/**
 * Envoie une image dans les données de Foundry et renvoie son chemin.
 * Le nom du fichier vient de l'identifiant d'Excalidraw (empreinte du contenu) : la même image
 * collée deux fois ne donne qu'un fichier.
 */
export async function uploadImage(id, mimeType, dataURL) {
  const ext = EXTENSIONS[mimeType];
  if (!ext || !isDataURL(dataURL)) throw new Error(`unsupported image ${mimeType}`);
  const folder = await ensureFolder();
  const name = `${String(id).replace(/[^\w-]/g, "_").slice(0, 80)}.${ext}`;
  const result = await FilePicker().upload("data", folder, dataURLToFile(dataURL, name), {}, { notify: false });
  if (!result?.path) throw new Error("upload failed");
  return result.path;
}

/** Réduit une image trop lourde pour passer par le MJ (webp, plus grand côté limité). */
async function shrink(dataURL, mimeType) {
  if (dataURL.length <= RELAY_LIMIT || mimeType === "image/gif") return { dataURL, mimeType };
  const image = new Image();
  image.src = dataURL;
  await image.decode();
  const scale = Math.min(1, RELAY_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return { dataURL: canvas.toDataURL("image/webp", 0.85), mimeType: "image/webp" };
}

/**
 * Range une image d'un schéma en fichier : directement si l'utilisateur peut envoyer des
 * fichiers, sinon par le MJ. Renvoie le chemin, ou null (l'image reste alors intégrée).
 * @param {object} file          Fichier Excalidraw (id, mimeType, dataURL).
 * @param {JournalEntry} entry   Le schéma (vérifié par le MJ).
 * @param {(action: string, data: object, timeout?: number) => Promise<object|null>} requestGM
 */
export async function storeImage(file, entry, requestGM) {
  if (!canStore(file)) return null;
  if (game.user.can("FILES_UPLOAD")) return uploadImage(file.id, file.mimeType, file.dataURL);
  const { dataURL, mimeType } = await shrink(file.dataURL, file.mimeType);
  if (dataURL.length > RELAY_MAX) return null;
  const result = await requestGM("upload", { entryId: entry.id, id: file.id, mimeType, dataURL }, 60000);
  return result?.path ?? null;
}

/** Chemin (ou adresse) → data URL, pour un export autonome. */
export async function toDataURL(url) {
  if (isDataURL(url)) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
