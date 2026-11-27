import { useCallback, useEffect, useMemo, useRef } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { SAVE_DELAY } from "./constants.js";

/** Somme des versions des éléments : change à chaque modification réelle de la scène. */
function sceneSignature(elements) {
  let sum = elements.length;
  for (const el of elements) sum += el.version;
  return sum;
}

/**
 * Éditeur Excalidraw d'une page « schéma ».
 * @param {object} props
 * @param {JournalEntryPage} props.page   La page de journal qui stocke le schéma.
 * @param {boolean} props.canEdit         L'utilisateur peut-il modifier le schéma ?
 * @param {string} props.langCode         Langue d'Excalidraw (ex. « fr-FR »).
 * @param {"light"|"dark"} props.theme    Thème d'Excalidraw.
 * @param {(flush: () => Promise<void>) => void} props.registerFlush  Donne à la fenêtre de quoi
 *   enregistrer tout de suite (à la fermeture).
 * @param {(api: object) => void} props.registerApi  Donne à la fenêtre l'API d'Excalidraw.
 */
export function BoardEditor({ page, canEdit, langCode, theme, registerFlush, registerApi }) {
  const apiRef = useRef(null);
  const timerRef = useRef(null);
  const savedSignatureRef = useRef(null);
  const pendingRef = useRef(null);

  // Données de départ lues une seule fois : ensuite Excalidraw est la référence.
  const initialData = useMemo(() => {
    const { elements, files, viewBackgroundColor } = page.system;
    savedSignatureRef.current = sceneSignature(elements);
    return {
      elements: foundry.utils.deepClone(elements),
      files: foundry.utils.deepClone(files),
      appState: { viewBackgroundColor },
      scrollToContent: true,
    };
  }, [page]);

  const save = useCallback(async () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    const pending = pendingRef.current;
    if (!pending) return;
    // Plus le droit d'écrire (partage retiré) ou schéma supprimé : rien à enregistrer.
    if (!page.parent?.collection?.has(page.parent.id) || !page.canUserModify(game.user, "update")) {
      pendingRef.current = null;
      return;
    }
    pendingRef.current = null;
    const { elements, files, viewBackgroundColor, signature } = pending;
    // Seules les images encore utilisées par un élément sont gardées.
    const used = new Set(elements.filter((e) => e.fileId && !e.isDeleted).map((e) => e.fileId));
    const keptFiles = Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id)));
    try {
      await page.update({
        "system.elements": elements,
        "system.files": keptFiles,
        "system.viewBackgroundColor": viewBackgroundColor,
      }, { diff: false, trameEditor: true });
      savedSignatureRef.current = signature;
    } catch (err) {
      console.error("trame | échec de l'enregistrement du schéma", err);
      ui.notifications.error("TRAME.SaveFailed", { localize: true });
    }
  }, [page]);

  useEffect(() => {
    registerFlush(save);
    return () => clearTimeout(timerRef.current);
  }, [registerFlush, save]);

  const onChange = useCallback((elements, appState, files) => {
    if (!canEdit) return;
    const signature = sceneSignature(elements);
    const bgChanged = appState.viewBackgroundColor !== (pendingRef.current?.viewBackgroundColor
      ?? page.system.viewBackgroundColor);
    if (signature === savedSignatureRef.current && !bgChanged && !pendingRef.current) return;
    pendingRef.current = {
      elements: elements.map((e) => ({ ...e })),
      files,
      viewBackgroundColor: appState.viewBackgroundColor,
      signature,
    };
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, SAVE_DELAY);
  }, [canEdit, page, save]);

  // Les touches tapées dans le schéma ne doivent pas déclencher les raccourcis de Foundry
  // (Échap fermerait la fenêtre, Espace mettrait la partie en pause...). Deux protections :
  // - le conteneur d'Excalidraw porte data-keyboard-focus : Foundry ignore le clavier quand il a
  //   le focus ;
  // - l'appui d'une touche ne remonte pas plus haut que l'éditeur (cas d'un bouton d'Excalidraw
  //   qui a le focus). Le relâchement, lui, doit remonter : Excalidraw l'écoute sur la page
  //   (sinon il croit la barre d'espace toujours enfoncée).
  const rootRef = useRef(null);
  useEffect(() => {
    const container = rootRef.current?.querySelector(".excalidraw");
    if (container) container.dataset.keyboardFocus = "true";
  });
  const stopKeys = useCallback((event) => event.stopPropagation(), []);

  // Excalidraw ne reçoit le clavier que si son conteneur a le focus : on le lui donne à chaque clic.
  const focusEditor = useCallback((event) => {
    const container = event.currentTarget.querySelector(".excalidraw");
    if (container && !container.contains(document.activeElement)) container.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={rootRef} className="trame-board" onKeyDown={stopKeys} onPointerDownCapture={focusEditor}>
      <Excalidraw
        excalidrawAPI={(api) => { apiRef.current = api; registerApi(api); }}
        initialData={initialData}
        onChange={onChange}
        autoFocus
        viewModeEnabled={!canEdit}
        langCode={langCode}
        theme={theme}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
      />
    </div>
  );
}
