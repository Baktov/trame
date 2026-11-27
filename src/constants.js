export const MODULE_ID = "trame";

/** Type de page de journal ajouté par le module (déclaré dans module.json). */
export const BOARD_TYPE = `${MODULE_ID}.board`;

/** Canal du socket du module. */
export const SOCKET = `module.${MODULE_ID}`;

/** Délai entre la dernière modification et l'enregistrement en base (ms). */
export const SAVE_DELAY = 1000;

/** Intervalle minimal entre deux envois des modifications aux autres (ms). */
export const SEND_DELAY = 50;

/** Intervalle minimal entre deux envois de la position du curseur (ms). */
export const POINTER_DELAY = 60;

/** Durée de conservation des éléments supprimés (pour la fusion entre clients), en ms. */
export const DELETED_TTL = 24 * 60 * 60 * 1000;
