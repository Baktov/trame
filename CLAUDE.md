# Trame : module Foundry VTT

Schémas et cartes mentales collaboratifs dans Foundry VTT, basés sur Excalidraw (MIT).
Dépôt public : https://github.com/Baktov/trame — licence MIT.

## Décisions
- Foundry v14 seulement (`compatibility.minimum` et `verified` 14 ; v13 abandonnée le 2026-11-27). Foundry v14 installé sur le PC
  (`C:\Program Files\Foundry Virtual Tabletop`, données dans `%LOCALAPPDATA%\FoundryVTT`).
- Excalidraw embarqué via npm (`@excalidraw/excalidraw`), React, assemblé par Vite.
- Un schéma = un journal Foundry avec un type de page propre au module ; droits natifs :
  aucun accès / Observateur = lecture / Propriétaire = écriture.
- Les réglages de droits demandés par un joueur passent par un relais du MJ (socket).
- Temps réel : diffusion par le socket du module, fusion par version d'élément d'Excalidraw,
  enregistrement en base par un seul client (MJ).
- Première version publique = étapes 0 à 4.

## Étapes
0. Mise en place : dépôt, manifeste, Vite + React, release automatique, monde de test.
1. Excalidraw dans une fenêtre Foundry, enregistré dans un journal.
2. Plusieurs schémas, propriétaires, partage lecture / écriture.
3. Collaboration en temps réel.
4. Glisser-déposer des éléments de Foundry.
5. Liens et réorganisation automatique (elkjs ou dagre).
6. Images en fichiers dans les données de Foundry, import / export.
7. Finition et publication sur foundryvtt.com.

## Organisation
- `public/` est copié dans `dist/` (manifeste, traductions) ; `dist/` est le module.
- `npm run dev` reconstruit `dist/` à chaque changement ; `scripts/lier-foundry.ps1` relie
  `dist/` au dossier `modules` de Foundry par une jonction.
- Essais uniquement dans le monde de test `trame-test` (système worldbuilding ; utilisateurs
  Gamemaster, Joueur1, Joueur2, sans mot de passe), jamais dans un vrai monde.
- Lancer Foundry en serveur pour les essais (Foundry v14 demande Node 24, installé sur le PC
  depuis le 2026-11-27), depuis `C:\Program Files\Foundry Virtual Tabletop\resources\app` :
  `node main.mjs --dataPath="C:/Users/baktov/AppData/Local/FoundryVTT" --noupdate`.
  Pour l'arrêter, tuer le processus `node` dont la ligne de commande contient `main.mjs`
  (sinon le dossier de données reste verrouillé).
  Adresse : https://localhost:30000 (certificat `*.fvtt.fr` → avertissement à passer dans le
  navigateur). Le manifeste est lu au démarrage du serveur : le relancer après un changement de
  `module.json`. Les styles des modules sont chargés par `@import ... layer(modules)`.
- Release : pousser une étiquette `vX.Y.Z` → release en brouillon (module.json + module.zip),
  publiée à la main après essais et accord de l'utilisateur.
