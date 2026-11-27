import { SOCKET } from "./constants.js";

/**
 * Aiguillage des messages de collaboration (dans le paquet principal, chargé au démarrage) :
 * chaque fenêtre de schéma ouverte s'inscrit ici sous l'UUID de sa page et reçoit les messages
 * qui la concernent. Le code de collaboration lui-même n'est chargé qu'avec Excalidraw.
 */

/** @type {Map<string, {receive: (message: object) => void, userLeft: (userId: string) => void}>} */
export const sessions = new Map();

/** Envoie un message de collaboration à tous les autres clients. */
export function emitCollab(message) {
  game.socket.emit(SOCKET, { ...message, type: "collab", userId: game.user.id });
}

/** Message de collaboration reçu par le socket du module. */
export function receiveCollab(message) {
  if (message.to && message.to !== game.user.id) return;
  if (!game.users.get(message.userId)) return;
  sessions.get(message.pageUuid)?.receive(message);
}

/** Un utilisateur s'est déconnecté : il quitte toutes les sessions. */
export function registerCollabHooks() {
  Hooks.on("userConnected", (user, connected) => {
    if (connected) return;
    for (const session of sessions.values()) session.userLeft(user.id);
  });
}
