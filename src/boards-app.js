import { MODULE_ID } from "./constants.js";
import {
  boardPage, canManage, createBoard, creatorId, deleteBoard, isBoard, isMine, renameBoard, shareSummary,
  visibleBoards,
} from "./boards.js";
import { openBoard } from "./open-board.js";
import { ShareApp } from "./share-app.js";
import { exportBoard, importBoard } from "./transfer.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;

const SHARE_ICONS = {
  private: "fa-solid fa-lock",
  read: "fa-solid fa-eye",
  write: "fa-solid fa-pen",
};

/**
 * Liste des schémas : « Mes schémas » et « Partagés avec moi » (pour le MJ : « Schémas des
 * joueurs »), avec les boutons Nouveau, Ouvrir, Partager, Renommer, Supprimer.
 */
export class BoardsApp extends ApplicationV2 {
  static #instance = null;

  /** Ouvre la liste (une seule à la fois). */
  static open() {
    BoardsApp.#instance ??= new BoardsApp();
    BoardsApp.#instance.render({ force: true });
    return BoardsApp.#instance;
  }

  /** Rafraîchit la liste si elle est ouverte. */
  static refresh() {
    if (BoardsApp.#instance?.rendered) BoardsApp.#instance.render();
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-boards`,
    classes: [MODULE_ID, "trame-boards"],
    window: { title: "TRAME.BoardsTitle", icon: "fa-solid fa-diagram-project", resizable: true },
    position: { width: 460, height: 520 },
    actions: {
      create: BoardsApp.#onCreate,
      open: BoardsApp.#onOpen,
      share: BoardsApp.#onShare,
      rename: BoardsApp.#onRename,
      delete: BoardsApp.#onDelete,
      export: BoardsApp.#onExport,
      import: BoardsApp.#onImport,
    },
  };

  #row(entry) {
    const esc = foundry.utils.escapeHTML;
    const summary = shareSummary(entry);
    const manage = canManage(entry);
    const canEdit = boardPage(entry)?.canUserModify(game.user, "update");
    const creator = creatorId(entry);
    const owner = isMine(entry) ? "" : (creator ? game.users.get(creator)?.name : game.i18n.localize("TRAME.GM"));
    const button = (action, icon, label) =>
      `<button type="button" class="icon" data-action="${action}" data-tooltip="${label}" aria-label="${label}"><i class="${icon}" inert></i></button>`;
    return `<li class="trame-board-row" data-entry-id="${entry.id}">
      <i class="trame-share-icon ${SHARE_ICONS[summary]}" data-tooltip="${game.i18n.localize(`TRAME.Summary.${summary}`)}"></i>
      <a class="trame-board-name" data-action="open">${esc(entry.name)}</a>
      ${owner ? `<span class="trame-board-owner">${esc(owner ?? "?")}</span>` : ""}
      ${!manage && !canEdit ? `<span class="trame-board-ro" data-tooltip="${game.i18n.localize("TRAME.ReadOnly")}"><i class="fa-solid fa-eye" inert></i></span>` : ""}
      <span class="trame-board-actions">
        ${manage ? button("share", "fa-solid fa-share-nodes", game.i18n.localize("TRAME.Share")) : ""}
        ${manage ? button("rename", "fa-solid fa-i-cursor", game.i18n.localize("TRAME.Rename")) : ""}
        ${button("export", "fa-solid fa-file-export", game.i18n.localize("TRAME.Export"))}
        ${manage ? button("delete", "fa-solid fa-trash", game.i18n.localize("TRAME.Delete")) : ""}
      </span>
    </li>`;
  }

  #section(title, entries, empty) {
    const sorted = entries.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    const body = sorted.length ? `<ul class="trame-board-list">${sorted.map((e) => this.#row(e)).join("")}</ul>`
      : `<p class="trame-empty">${game.i18n.localize(empty)}</p>`;
    return `<section><h3>${game.i18n.localize(title)}</h3>${body}</section>`;
  }

  /** @override */
  async _renderHTML() {
    const boards = visibleBoards();
    const mine = boards.filter((e) => isMine(e));
    const others = boards.filter((e) => !isMine(e));
    const div = document.createElement("div");
    div.className = "trame-boards-content";
    div.innerHTML = `
      <div class="trame-boards-buttons">
        <button type="button" class="trame-new" data-action="create">
          <i class="fa-solid fa-plus" inert></i><span>${game.i18n.localize("TRAME.NewBoard")}</span>
        </button>
        <button type="button" class="trame-import" data-action="import" data-tooltip="${game.i18n.localize("TRAME.ImportHint")}">
          <i class="fa-solid fa-file-import" inert></i><span>${game.i18n.localize("TRAME.Import")}</span>
        </button>
      </div>
      ${this.#section("TRAME.MyBoards", mine, "TRAME.NoBoards")}
      ${this.#section(game.user.isGM ? "TRAME.PlayerBoards" : "TRAME.SharedWithMe", others, "TRAME.NoBoards")}`;
    return div;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    BoardsApp.#instance = null;
  }

  static #entry(target) {
    return game.journal.get(target.closest("[data-entry-id]")?.dataset.entryId);
  }

  static async #onCreate() {
    const name = await DialogV2.input({
      window: { title: game.i18n.localize("TRAME.NewBoard") },
      content: `<div class="form-group"><label>${game.i18n.localize("TRAME.BoardName")}</label>
        <div class="form-fields"><input type="text" name="name" value="${game.i18n.localize("TRAME.NewBoardName")}" autofocus></div></div>`,
      ok: { label: game.i18n.localize("TRAME.Create"), icon: "fa-solid fa-plus" },
      rejectClose: false,
    });
    if (!name) return;
    const entry = await createBoard(name.name?.trim());
    const page = entry && boardPage(entry);
    if (page) await openBoard(page);
  }

  static async #onOpen(event, target) {
    const page = boardPage(BoardsApp.#entry(target));
    if (page) await openBoard(page);
  }

  static #onShare(event, target) {
    const entry = BoardsApp.#entry(target);
    if (entry) new ShareApp(entry).render({ force: true });
  }

  static async #onRename(event, target) {
    const entry = BoardsApp.#entry(target);
    if (!entry) return;
    const result = await DialogV2.input({
      window: { title: game.i18n.localize("TRAME.Rename") },
      content: `<div class="form-group"><label>${game.i18n.localize("TRAME.BoardName")}</label>
        <div class="form-fields"><input type="text" name="name" value="${foundry.utils.escapeHTML(entry.name)}" autofocus></div></div>`,
      rejectClose: false,
    });
    if (result?.name?.trim()) await renameBoard(entry, result.name.trim());
  }

  static async #onExport(event, target) {
    const entry = BoardsApp.#entry(target);
    if (entry) await exportBoard(entry);
  }

  static async #onImport() {
    await importBoard();
  }

  static async #onDelete(event, target) {
    const entry = BoardsApp.#entry(target);
    if (entry) await deleteBoard(entry);
  }
}

/** La liste se met à jour quand un schéma est créé, modifié ou supprimé. */
export function registerBoardsAppHooks() {
  const refresh = (entry) => { if (isBoard(entry) || entry?.documentName === "JournalEntryPage") BoardsApp.refresh(); };
  for (const hook of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) {
    Hooks.on(hook, refresh);
  }
}
