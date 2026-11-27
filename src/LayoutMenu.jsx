import { useCallback, useEffect, useRef, useState } from "react";
import { LAYOUT_MODES, autoLayout } from "./layout.js";

/** Icônes Font Awesome (fournies par Foundry) de chaque mode. */
const ICONS = { "tree-down": "fa-sitemap", "tree-right": "fa-sitemap fa-rotate-270", mindmap: "fa-diagram-project" };

/**
 * Bouton « Réorganiser » (en haut à droite du schéma) et son menu : arbre vertical, arbre
 * horizontal, carte mentale.
 * @param {{getApi: () => object|null}} props
 */
export function LayoutMenu({ getApi }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  // Clic ailleurs : le menu se ferme.
  useEffect(() => {
    if (!open) return;
    const onDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  const run = useCallback(async (mode) => {
    setOpen(false);
    const api = getApi();
    if (!api) return;
    try {
      const done = await autoLayout(api, mode);
      if (!done) ui.notifications.info("TRAME.Layout.NothingToDo", { localize: true });
    } catch (err) {
      console.error("trame | échec de la réorganisation", err);
      ui.notifications.error("TRAME.Layout.Failed", { localize: true });
    }
  }, [getApi]);

  const t = (key) => game.i18n.localize(`TRAME.Layout.${key}`);
  return (
    <div className="trame-layout" ref={rootRef}>
      <button type="button" className="trame-layout-button" title={t("Hint")} aria-expanded={open}
        onClick={() => setOpen((o) => !o)}>
        <i className="fa-solid fa-wand-magic-sparkles" inert="" />
        <span>{t("Button")}</span>
      </button>
      {open && (
        <div className="trame-layout-menu" role="menu">
          {LAYOUT_MODES.map((mode) => (
            <button key={mode} type="button" role="menuitem" onClick={() => run(mode)}>
              <i className={`fa-solid ${ICONS[mode]}`} inert="" />
              <span>{t(mode)}</span>
            </button>
          ))}
          <p className="trame-layout-help">{t("Help")}</p>
        </div>
      )}
    </div>
  );
}
