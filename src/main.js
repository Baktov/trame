// Point d'entrée du module Trame.
import "./trame.css";
export const MODULE_ID = "trame";

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | init (Foundry ${game.release.generation})`);
});

Hooks.once("ready", () => {
  console.log(`${MODULE_ID} | ${game.i18n.localize("TRAME.Ready")}`);
});
