import { openBoard } from "./open-board.js";
import { MODULE_ID } from "./constants.js";

const { JournalEntryPageSheet } = foundry.applications.sheets.journal;

/**
 * Fiche d'une page « schéma » dans un journal : un aperçu du nombre d'éléments et un bouton qui
 * ouvre le schéma dans sa propre fenêtre (l'éditeur a besoin de place).
 */
export class BoardPageSheet extends JournalEntryPageSheet {
  static DEFAULT_OPTIONS = {
    classes: [MODULE_ID, "trame-page"],
    actions: {
      openBoard: BoardPageSheet.#onOpenBoard,
    },
  };

  /** @override */
  async _renderHTML(context) {
    const page = this.page;
    const count = page.system.elements.filter((e) => !e.isDeleted).length;
    const div = document.createElement("div");
    div.className = "trame-page-content";
    const heading = this.isView ? `<h1 class="trame-page-title">${foundry.utils.escapeHTML(page.name)}</h1>` : "";
    div.innerHTML = `
      ${heading}
      <p class="trame-page-count">${game.i18n.format("TRAME.ElementCount", { count })}</p>
      <button type="button" data-action="openBoard">
        <i class="fa-solid fa-diagram-project" inert></i>
        <span>${game.i18n.localize("TRAME.OpenBoard")}</span>
      </button>`;
    return div;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  static async #onOpenBoard() {
    await openBoard(this.page);
    // En mode édition, la fiche seule n'a pas d'intérêt : on la ferme.
    if (!this.isView) this.close();
  }
}
