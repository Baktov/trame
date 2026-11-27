// Point d'entrée du module Trame.
import "./trame.css";
import { BoardData } from "./board-data.js";
import { BoardPageSheet } from "./board-page-sheet.js";
import { BoardsApp, registerBoardsAppHooks } from "./boards-app.js";
import { createBoard, registerGuards, registerSocket, shareBoard } from "./boards.js";
import { registerCollabHooks } from "./collab-bus.js";
import { BOARD_TYPE, MODULE_ID } from "./constants.js";
import { openBoard } from "./open-board.js";

// Les polices d'Excalidraw sont servies par le module (dossier fonts/), pas par un CDN.
window.EXCALIDRAW_ASSET_PATH = new URL(foundry.utils.getRoute(`modules/${MODULE_ID}/`), window.location.origin).href;

Hooks.once("init", () => {
  CONFIG.JournalEntryPage.dataModels[BOARD_TYPE] = BoardData;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(JournalEntryPage, MODULE_ID, BoardPageSheet, {
    types: [BOARD_TYPE],
    makeDefault: true,
    label: "TRAME.SheetLabel",
  });
  registerGuards();
  registerBoardsAppHooks();
  registerCollabHooks();
  game.modules.get(MODULE_ID).api = { openBoard, createBoard, shareBoard, openList: () => BoardsApp.open() };
});

// Bouton « Schémas » en haut de l'onglet Journaux, pour tout le monde.
Hooks.on("renderJournalDirectory", (app, html) => {
  const actions = html.querySelector(".directory-header .header-actions");
  if (!actions || actions.querySelector(".trame-open-list")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "trame-open-list";
  button.innerHTML = `<i class="fa-solid fa-diagram-project" inert></i><span>${game.i18n.localize("TRAME.BoardsTitle")}</span>`;
  button.addEventListener("click", () => BoardsApp.open());
  actions.append(button);
});

Hooks.once("ready", () => {
  registerSocket();
  console.log(`${MODULE_ID} | ${game.i18n.localize("TRAME.Ready")}`);
});
