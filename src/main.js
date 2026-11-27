// Point d'entrée du module Trame.
import "./trame.css";
import { BoardData } from "./board-data.js";
import { BoardPageSheet } from "./board-page-sheet.js";
import { BOARD_TYPE, MODULE_ID } from "./constants.js";
import { openBoard } from "./open-board.js";

// Les polices d'Excalidraw sont servies par le module (dossier fonts/), pas par un CDN.
window.EXCALIDRAW_ASSET_PATH = new URL(foundry.utils.getRoute(`modules/${MODULE_ID}/`), window.location.origin).href;

/** Crée un journal contenant une page « schéma » et ouvre le schéma. */
async function createBoard() {
  const name = game.i18n.localize("TRAME.NewBoardName");
  const entry = await JournalEntry.implementation.create({
    name,
    pages: [{ name, type: BOARD_TYPE }],
  });
  if (entry) await openBoard(entry.pages.contents[0]);
}

Hooks.once("init", () => {
  CONFIG.JournalEntryPage.dataModels[BOARD_TYPE] = BoardData;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(JournalEntryPage, MODULE_ID, BoardPageSheet, {
    types: [BOARD_TYPE],
    makeDefault: true,
    label: "TRAME.SheetLabel",
  });
  game.modules.get(MODULE_ID).api = { openBoard, createBoard };
});

// Bouton « Nouveau schéma » en haut de l'onglet Journaux.
Hooks.on("renderJournalDirectory", (app, html) => {
  if (!JournalEntry.implementation.canUserCreate(game.user)) return;
  const actions = html.querySelector(".directory-header .header-actions");
  if (!actions || actions.querySelector(".trame-create")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "trame-create";
  button.innerHTML = `<i class="fa-solid fa-diagram-project" inert></i><span>${game.i18n.localize("TRAME.NewBoard")}</span>`;
  button.addEventListener("click", createBoard);
  actions.append(button);
});

Hooks.once("ready", () => {
  console.log(`${MODULE_ID} | ${game.i18n.localize("TRAME.Ready")}`);
});
