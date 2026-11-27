import { MODULE_ID } from "./constants.js";
import { creatorId, SHARE_LEVELS, shareBoard } from "./boards.js";

const { ApplicationV2 } = foundry.applications.api;
const LEVELS = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/** Fenêtre de partage d'un schéma : niveau pour tout le monde, et exceptions par joueur. */
export class ShareApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: [MODULE_ID, "trame-share"],
    window: { icon: "fa-solid fa-share-nodes", contentClasses: ["standard-form"] },
    position: { width: 420 },
    form: { handler: ShareApp.#onSubmit, closeOnSubmit: true },
  };

  constructor(entry, options = {}) {
    super({ ...options, id: `${MODULE_ID}-share-${entry.id}` });
    this.entry = entry;
  }

  get title() {
    return game.i18n.format("TRAME.ShareTitle", { name: this.entry.name });
  }

  /** Niveau de partage (« none », « read », « write ») correspondant à un niveau de Foundry. */
  static #key(level) {
    if (level >= LEVELS.OWNER) return "write";
    if (level >= LEVELS.OBSERVER) return "read";
    return "none";
  }

  static #options(selected, withDefault) {
    const opts = withDefault ? [["", game.i18n.localize("TRAME.ShareAsEveryone")]] : [];
    opts.push(["none", game.i18n.localize("TRAME.ShareNone")], ["read", game.i18n.localize("TRAME.ShareRead")],
      ["write", game.i18n.localize("TRAME.ShareWrite")]);
    return opts.map(([v, l]) => `<option value="${v}" ${v === selected ? "selected" : ""}>${l}</option>`).join("");
  }

  /** @override */
  async _renderHTML() {
    const { ownership } = this.entry;
    const creator = creatorId(this.entry);
    const players = game.users.filter((u) => !u.isGM && u.id !== creator);
    const rows = players.map((u) => {
      const own = u.id in ownership ? ShareApp.#key(ownership[u.id]) : "";
      return `<div class="form-group">
        <label>${foundry.utils.escapeHTML(u.name)}</label>
        <div class="form-fields"><select name="user.${u.id}">${ShareApp.#options(own, true)}</select></div>
      </div>`;
    }).join("");
    const creatorName = creator ? game.users.get(creator)?.name : game.i18n.localize("TRAME.GM");
    const html = `
      <p class="hint">${game.i18n.format("TRAME.ShareHint", { name: foundry.utils.escapeHTML(creatorName ?? "?") })}</p>
      <div class="form-group">
        <label>${game.i18n.localize("TRAME.ShareEveryone")}</label>
        <div class="form-fields"><select name="default">${ShareApp.#options(ShareApp.#key(ownership.default ?? 0), false)}</select></div>
      </div>
      ${players.length ? `<fieldset><legend>${game.i18n.localize("TRAME.SharePlayers")}</legend>${rows}</fieldset>` : ""}
      <footer class="form-footer">
        <button type="submit"><i class="fa-solid fa-check" inert></i><span>${game.i18n.localize("TRAME.ShareSave")}</span></button>
      </footer>`;
    const div = document.createElement("div");
    div.innerHTML = html;
    return div;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.replaceChildren(...result.children);
  }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const share = { default: SHARE_LEVELS[data.default] ?? LEVELS.NONE, users: {} };
    for (const [id, value] of Object.entries(data.user ?? {})) {
      share.users[id] = value ? SHARE_LEVELS[value] : null;
    }
    await shareBoard(this.entry, share);
  }
}
