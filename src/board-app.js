import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { BoardEditor } from "./BoardEditor.jsx";
import { MODULE_ID } from "./constants.js";

const { ApplicationV2 } = foundry.applications.api;

/** Langues de Foundry → codes de langue d'Excalidraw. */
const LANG_CODES = { fr: "fr-FR", en: "en", de: "de-DE", es: "es-ES", it: "it-IT", pt: "pt-PT", "pt-BR": "pt-BR",
  ja: "ja-JP", ko: "ko-KR", "zh-TW": "zh-TW", cn: "zh-CN", pl: "pl-PL", ru: "ru-RU", nl: "nl-NL", cs: "cs-CZ" };

/** Thème clair ou sombre, d'après le réglage d'interface de Foundry. */
function currentTheme() {
  const scheme = game.settings.get("core", "uiConfig")?.colorScheme?.applications;
  if (scheme === "dark" || scheme === "light") return scheme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Fenêtre qui affiche l'éditeur Excalidraw d'une page « schéma ».
 * Une seule fenêtre par page : BoardApp.open(page) réutilise celle déjà ouverte.
 */
export class BoardApp extends ApplicationV2 {
  /** @type {Map<string, BoardApp>} */
  static #instances = new Map();

  /** Ouvre (ou ramène au premier plan) la fenêtre d'un schéma. */
  static open(page) {
    let app = BoardApp.#instances.get(page.uuid);
    if (!app) {
      app = new BoardApp({ page });
      BoardApp.#instances.set(page.uuid, app);
    }
    app.render({ force: true });
    if (app.rendered) app.bringToFront();
    return app;
  }

  static DEFAULT_OPTIONS = {
    classes: [MODULE_ID, "trame-board-app"],
    window: { resizable: true, icon: "fa-solid fa-diagram-project" },
    position: { width: 1100, height: 750 },
  };

  /** @type {import("react-dom/client").Root|null} */
  #root = null;

  /** @type {(() => Promise<void>)|null} */
  #flush = null;

  /** API d'Excalidraw, une fois l'éditeur monté. */
  #api = null;

  constructor(options) {
    super({ ...options, id: `${MODULE_ID}-board-${options.page.id}` });
    this.page = options.page;
  }

  get title() {
    return this.page.name;
  }

  /** @override */
  async _renderHTML() {
    return null;
  }

  /** @override */
  _replaceHTML(result, content) {
    if (this.#root) return;
    const mount = document.createElement("div");
    mount.className = "trame-board-mount";
    content.replaceChildren(mount);
    this.#root = createRoot(mount);
    this.#root.render(createElement(BoardEditor, {
      page: this.page,
      canEdit: this.page.canUserModify(game.user, "update"),
      langCode: LANG_CODES[game.i18n.lang] ?? "en",
      theme: currentTheme(),
      registerFlush: (flush) => { this.#flush = flush; },
      registerApi: (api) => { this.#api = api; },
    }));
  }

  /**
   * Excalidraw mémorise la position de son conteneur dans la page : il faut la lui faire
   * recalculer quand la fenêtre est déplacée, sinon les tracés sont décalés.
   * @override
   */
  _onPosition(position) {
    super._onPosition(position);
    this.#api?.refresh();
  }

  /** @override */
  async close(options) {
    await this.#flush?.();
    return super.close(options);
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    this.#root?.unmount();
    this.#root = null;
    this.#flush = null;
    this.#api = null;
    BoardApp.#instances.delete(this.page.uuid);
  }
}
