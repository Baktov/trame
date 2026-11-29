import { useCallback, useEffect, useMemo, useRef } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { cardAt, dropDocument, foundryDragData, onLinkOpen, openDocument } from "./drop.js";
import { LayoutMenu } from "./LayoutMenu.jsx";

/**
 * Éditeur Excalidraw d'une page « schéma ».
 * @param {object} props
 * @param {import("./board-session.js").BoardSession} props.session  Session de collaboration
 *   (enregistrement, temps réel).
 * @param {boolean} props.canEdit         L'utilisateur peut-il modifier le schéma ?
 * @param {string} props.langCode         Langue d'Excalidraw (ex. « fr-FR »).
 * @param {"light"|"dark"} props.theme    Thème d'Excalidraw.
 * @param {(api: object) => void} props.registerApi  Donne à la fenêtre l'API d'Excalidraw.
 */
export function BoardEditor({ session, canEdit, langCode, theme, registerApi }) {
  // Données de départ lues une seule fois : ensuite Excalidraw est la référence.
  const initialData = useMemo(() => session.initialData(), [session]);

  const apiRef = useRef(null);
  const onApi = useCallback((api) => {
    apiRef.current = api;
    session.attach(api);
    registerApi(api);
  }, [session, registerApi]);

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
    onPointerDown(event);
    const container = event.currentTarget.querySelector(".excalidraw");
    if (container && !container.contains(document.activeElement)) container.focus({ preventScroll: true });
  }, []);

  // Glisser-déposer d'un document de Foundry (barre latérale, compendium) : intercepté avant
  // Excalidraw, qui sinon collerait le texte JSON du glisser. Fichiers et images : laissés à
  // Excalidraw.
  // Ouvrir l'élément d'une carte : double-clic (Alt + double-clic garde le comportement
  // d'Excalidraw : entrer dans le groupe, modifier le texte). En lecture seule, un simple clic
  // suffit (on ne peut rien faire d'autre sur une carte).
  const openCardAt = useCallback((event) => {
    const api = apiRef.current;
    const uuid = api && cardAt(api, event.clientX, event.clientY);
    if (!uuid) return false;
    event.preventDefault();
    event.stopPropagation();
    openDocument(uuid);
    return true;
  }, []);
  const onDoubleClick = useCallback((event) => {
    if (event.altKey || !canEdit) return;
    // Déjà entré dans une carte (Alt + double-clic) : le double-clic sert à modifier le texte.
    if (apiRef.current?.getAppState().editingGroupId) return;
    openCardAt(event);
  }, [canEdit, openCardAt]);
  // Un glissé (déplacer la vue) se termine aussi par un « clic » : ignoré si la souris a bougé.
  const downRef = useRef(null);
  const onPointerDown = useCallback((event) => { downRef.current = { x: event.clientX, y: event.clientY }; }, []);
  const onClick = useCallback((event) => {
    if (canEdit || event.button !== 0) return;
    if (!event.target.closest?.("canvas")) return;
    const down = downRef.current;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    openCardAt(event);
  }, [canEdit, openCardAt]);

  const onDragOver = useCallback((event) => {
    if (!event.dataTransfer?.types.includes("text/plain") || event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = canEdit ? "copy" : "none";
  }, [canEdit]);
  const onDrop = useCallback((event) => {
    // Un fichier .excalidraw déposé remplacerait tout le schéma : on renvoie vers l'import.
    const dropped = [...(event.dataTransfer?.files ?? [])];
    if (dropped.some((f) => /\.excalidraw$/i.test(f.name))) {
      event.preventDefault();
      event.stopPropagation();
      ui.notifications.info("TRAME.UseImport", { localize: true });
      return;
    }
    const data = foundryDragData(event);
    if (!data) return;
    event.preventDefault();
    event.stopPropagation();
    if (canEdit && apiRef.current) dropDocument(apiRef.current, data, event);
  }, [canEdit]);

  // Bouton « Réorganiser » en haut à droite, pour qui peut modifier.
  const getApi = useCallback(() => apiRef.current, []);
  const renderTopRightUI = useCallback(
    (isMobile, appState) => (canEdit && !appState.viewModeEnabled ? <LayoutMenu getApi={getApi} /> : null),
    [canEdit, getApi]);

  return (
    <div ref={rootRef} className="trame-board" onKeyDown={stopKeys} onPointerDownCapture={focusEditor}
      onDragOverCapture={onDragOver} onDropCapture={onDrop}
      onDoubleClickCapture={onDoubleClick} onClickCapture={onClick}>
      <Excalidraw
        excalidrawAPI={onApi}
        initialData={initialData}
        onChange={session.onChange}
        onPointerUpdate={session.onPointerUpdate}
        onLinkOpen={onLinkOpen}
        renderTopRightUI={renderTopRightUI}
        isCollaborating
        autoFocus
        viewModeEnabled={!canEdit}
        langCode={langCode}
        theme={theme}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false } }}
      />
    </div>
  );
}
