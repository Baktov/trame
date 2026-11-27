/**
 * Ouvre la fenêtre d'un schéma. L'éditeur (React + Excalidraw, environ 1 Mo) n'est chargé qu'à la
 * première ouverture, pour ne pas alourdir le démarrage de Foundry.
 * @param {JournalEntryPage} page
 */
export async function openBoard(page) {
  const { BoardApp } = await import("./board-app.js");
  return BoardApp.open(page);
}
