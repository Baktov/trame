import { boardPage, createBoard, requestGM } from "./boards.js";
import { canStore, mimeFromDataURL, mimeFromPath, storeImage, toDataURL } from "./files.js";
import { LOCK_FILE, LOCK_FILE_ID, hiddenGroups, isHidden, maskElement } from "./mask.js";
import { openBoard } from "./open-board.js";

/**
 * Import et export d'un schéma au format d'Excalidraw (fichier `.excalidraw`), lisible par
 * excalidraw.com et par Trame dans un autre monde.
 *
 * - Export : les images sont intégrées au fichier (il est autonome). Pour un joueur, les cartes
 *   des documents qu'il ne voit pas sont exportées masquées.
 * - Import : crée un nouveau schéma ; les images du fichier sont rangées en fichiers dans les
 *   données de Foundry quand c'est possible.
 */

/** Taille maximale d'un fichier importé (caractères). */
const IMPORT_MAX = 50_000_000;

/** Nom de fichier sans caractères gênants. */
function fileName(name) {
  return (name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "trame") + ".excalidraw";
}

/** Exporte un schéma dans un fichier .excalidraw. */
export async function exportBoard(entry) {
  const page = boardPage(entry);
  if (!page) return;
  const { files, viewBackgroundColor } = page.system;
  let elements = page.system.elements.filter((el) => !el.isDeleted);
  const out = {};

  // Cartes masquées pour qui ne voit pas leur document.
  const hidden = hiddenGroups(elements);
  if (hidden.size) {
    const withImage = new Set(elements.filter((el) => el.type === "image" && el.groupIds?.[0]).map((el) => el.groupIds[0]));
    elements = elements.map((el) => (isHidden(el, hidden) ? maskElement(el, withImage.has(el.groupIds[0])) : el));
    out[LOCK_FILE_ID] = LOCK_FILE;
  }

  const used = new Set(elements.filter((el) => el.fileId).map((el) => el.fileId));
  let missing = 0;
  for (const [id, file] of Object.entries(files)) {
    if (!used.has(id) || out[id]) continue;
    try {
      const dataURL = await toDataURL(file.dataURL);
      out[id] = { ...file, dataURL, mimeType: mimeFromDataURL(dataURL) ?? file.mimeType };
    } catch (err) {
      missing++;
      console.warn(`trame | image ${file.dataURL} non exportée`, err);
    }
  }
  if (missing) ui.notifications.warn(game.i18n.format("TRAME.ExportMissing", { count: missing }));

  const data = {
    type: "excalidraw",
    version: 2,
    source: "https://github.com/Baktov/trame",
    elements,
    appState: { viewBackgroundColor, gridSize: null },
    files: out,
  };
  foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", fileName(entry.name));
}

/** Demande un fichier à l'utilisateur. */
function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".excalidraw,.json,application/json";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

/** Importe un fichier .excalidraw dans un nouveau schéma, puis l'ouvre. */
export async function importBoard() {
  const file = await pickFile();
  if (!file) return;
  let data;
  try {
    if (file.size > IMPORT_MAX) throw new Error("file too large");
    data = JSON.parse(await foundry.utils.readTextFromFile(file));
    if (data?.type !== "excalidraw" || !Array.isArray(data.elements)) throw new Error("not an Excalidraw file");
  } catch (err) {
    console.warn("trame | import refusé", err);
    ui.notifications.error("TRAME.ImportInvalid", { localize: true });
    return;
  }

  const entry = await createBoard(file.name.replace(/\.(excalidraw|json)$/i, ""));
  const page = entry && boardPage(entry);
  if (!page) return;

  // Images : rangées en fichiers quand c'est possible, sinon gardées intégrées.
  const files = {};
  for (const [id, f] of Object.entries(data.files ?? {})) {
    if (id === LOCK_FILE_ID) continue;
    let dataURL = f.dataURL;
    if (canStore(f)) {
      try {
        const path = await storeImage(f, entry, requestGM);
        if (path) files[id] = { ...f, dataURL: path, mimeType: mimeFromPath(path) ?? f.mimeType };
      } catch (err) {
        console.warn(`trame | image ${id} gardée dans le schéma`, err);
      }
    }
    files[id] ??= { ...f, dataURL };
  }

  await page.update({
    "system.elements": data.elements.filter((el) => el && !el.isDeleted),
    "system.files": files,
    "system.viewBackgroundColor": data.appState?.viewBackgroundColor ?? "#ffffff",
  }, { diff: false });
  ui.notifications.info(game.i18n.format("TRAME.Imported", { name: entry.name }));
  await openBoard(page);
}
