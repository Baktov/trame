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
  enregistrement en base par un seul client : le « meneur », celui des présents qui peut modifier
  et dont l'identifiant est le plus petit (et non le MJ, qui n'a pas forcément le schéma ouvert).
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

## État
- Version 0.1.0 publiée sur GitHub le 2026-11-28 (étapes 0 à 6).
- Version 0.1.1 publiée le 2026-11-29 : double-clic sur une carte pour ouvrir l'élément.
- Publication sur foundryvtt.com reportée (décision du 2026-11-28) : seulement après de nombreux
  essais en vrai ; d'ici là, corrections en 0.1.x sur GitHub.
- Étape 0 faite (2026-11-27).
- Étape 1 faite (2026-11-27) : type de page `trame.board` (`src/board-data.js`), fiche de page
  avec bouton « Ouvrir le schéma » (`src/board-page-sheet.js`), fenêtre Excalidraw
  (`src/board-app.js` + `src/BoardEditor.jsx`), bouton « Nouveau schéma » dans l'onglet Journaux,
  enregistrement 1 s après la dernière modification et à la fermeture, lecture seule sans droit
  de modification. Excalidraw chargé seulement à l'ouverture d'un schéma (`src/open-board.js`).
- Étape 2 faite (2026-11-27) : `src/boards.js` (création, partage, renommage, suppression,
  relais du MJ par socket, garde-fous), `src/boards-app.js` (liste « Mes schémas / Partagés avec
  moi », pour le MJ « Schémas des joueurs »), `src/share-app.js` (partage : tous les joueurs +
  exceptions par joueur). Bouton « Schémas » dans l'onglet Journaux pour tout le monde. Créateur
  dans `flags.trame.creator` (absent = schéma du MJ) ; schémas rangés dans le dossier
  « Schémas (Trame) » (drapeau `flags.trame.boards`). La fenêtre d'un schéma suit les changements
  de droits en direct (lecture seule, fermeture si accès retiré ou schéma supprimé).
- Étape 3 faite (2026-11-27) : `src/board-session.js` (une session par fenêtre ouverte : envoi des
  éléments modifiés, fusion avec `reconcileElements`, présence, curseurs, sélections, pointeur
  laser, enregistrement par le meneur), `src/collab-bus.js` (aiguillage des messages, dans le
  paquet principal). Messages `type: "collab"` : hello, here (réponse avec la scène complète),
  elements, pointer, bye. Déconnexion détectée par le crochet `userConnected`.
- Étape 4 faite (2026-11-27) : `src/drop.js`. Un document de Foundry glissé dans le schéma
  devient une carte groupée (rectangle aux couleurs du type, image, nom, type) ; le rectangle porte
  le lien `@UUID[uuid]{nom}` et `customData.trame.uuid`. Clic sur l'icône de lien (`onLinkOpen`) :
  fiche, journal à la bonne page, vue de la scène, ou autre schéma. Sans droit : message.
- Étape 5 faite (2026-11-27) : `src/layout.js` + `src/LayoutMenu.jsx`. Bouton « Réorganiser » en
  haut à droite (si on peut modifier) : arbre vertical, arbre horizontal (dagre 3.1.3, chargé à la
  demande), carte mentale (calcul maison : branches à droite et à gauche de la racine). Nœud =
  groupe (carte) ou forme avec son texte ; arête = flèche accrochée des deux côtés. Portée : un
  élément sélectionné → tout ce qui lui est relié, lui restant en place ; plusieurs → eux seuls ;
  aucun → tout le schéma. La racine de chaque ensemble reste en place ; flèches redessinées en
  ligne droite ; une seule modification (Ctrl+Z l'annule) ; vue recadrée sans zoomer plus.
- Étape 6 faite (2026-11-28) : `src/files.js`, `src/transfer.js`. Image collée ou déposée →
  fichier `worlds/<monde>/trame/<id Excalidraw>.<ext>` (FilePicker.upload), le schéma ne garde
  que le chemin. Joueur sans `FILES_UPLOAD` : image réduite (webp, 1600 px) si plus de 700 Ko,
  envoyée au MJ (demande « upload », 4 Mo au plus). Anciennes images intégrées : rangées par le MJ
  actif à l'ouverture. Liste des schémas : « Importer » (fichier .excalidraw → nouveau schéma) et
  « Exporter » (fichier .excalidraw autonome, images intégrées, cartes masquées pour un joueur).

## Points d'attention (Excalidraw dans Foundry)
- Clavier : le conteneur `.excalidraw` porte `data-keyboard-focus` (Foundry ignore alors le
  clavier) et l'appui des touches ne remonte pas au-delà de l'éditeur. Ne jamais bloquer le
  relâchement (`keyup`) : Excalidraw l'écoute sur la page (sinon barre d'espace « collée »).
- Excalidraw mémorise la position de son conteneur : `api.refresh()` à chaque déplacement de la
  fenêtre (`_onPosition`), sinon les tracés sont décalés.
- Polices servies par le module (`dist/fonts`, `window.EXCALIDRAW_ASSET_PATH`), sauf Xiaolai
  (chinois, 13 Mo) laissée au CDN d'Excalidraw.
- `overrides` dans `package.json` (lodash-es, katex, nanoid) : corrigent les failles des
  dépendances de l'import Mermaid d'Excalidraw. À revoir à chaque mise à jour d'Excalidraw.
- Avis « unload is not allowed » dans la console : vient d'Excalidraw, sans effet.

## Points d'attention (temps réel)
- Seuls les éléments dont la version a changé sont envoyés (`knownVersions`) ; ce qui est reçu y
  est noté aussi, sinon il serait renvoyé en écho. Les mises à jour reçues passent par
  `updateScene` avec `CaptureUpdateAction.NEVER` (hors de l'historique d'annulation local).
- Les éléments supprimés restent en base 24 h (`DELETED_TTL`) pour la fusion, puis sont oubliés.
- Un enregistrement fait par un autre client (`updateJournalEntryPage`) est aussi fusionné, au cas
  où un message du socket se serait perdu ; l'option `trameSignature` indique ce qui a été
  enregistré.
- Les modifications reçues d'un utilisateur sans droit d'écriture sont ignorées (côté client).
- Les images (dataURL) passent par le socket : lourd pour de grosses images, à revoir à l'étape 6.
- Liste des présents : Excalidraw calcule le nombre de pastilles d'après la largeur ; largeur
  minimale forcée dans `trame.css`, sinon réduite à « +N » à côté du bouton Bibliothèque.

## Points d'attention (glisser-déposer)
- Le dépôt est intercepté en phase de capture (`onDropCapture`) avant Excalidraw, qui collerait
  sinon le JSON du glisser ; les fichiers (images du disque) restent à Excalidraw.
- Les images des cartes ne sont pas copiées : le `dataURL` du fichier Excalidraw est le chemin
  relatif de l'image dans Foundry (Excalidraw fait juste `img.src = dataURL`). Identifiant de
  fichier stable par chemin (`trame-<hash>`, sans point : les clés de `system.files` ne doivent
  pas contenir de point). Icônes génériques `icons/svg/` ignorées.
- Libellé du type : sous-type du système s'il est traduit (`game.i18n.has`), sinon type de document
  (le système worldbuilding ne traduit pas ses sous-types).
- Le clic sur le lien remet la fenêtre du schéma au premier plan : la fiche ouverte est remontée
  ensuite (`bringToFront` en v2, `bringToTop` pour les fiches v1 de certains systèmes).
- Cartes masquées (`src/mask.js`) : un joueur sans droit (LIMITED) sur le document d'une carte
  voit une carte grise, un cadenas et « Élément caché ». Masquage à l'affichage seulement, chez
  ce joueur : `BoardSession` garde l'élément d'origine (`originals`) et c'est lui qu'il partage et
  enregistre ; les éléments masqués sont verrouillés et jamais renvoyés. Démasquage / masquage en
  direct sur changement d'`ownership` des documents. Document introuvable chez le joueur : masqué.
  Limite : les vraies données restent lisibles dans la base par un joueur qui fouille la console.
- Rôle des éléments d'une carte dans `customData.trame.role` (frame, name, type, image) ; le cadre
  porte `customData.trame.uuid`.
- Ouvrir une carte (0.1.1) : double-clic sur la carte (`onDoubleClickCapture` sur la racine de
  l'éditeur, avant Excalidraw ; carte trouvée par `cardAt`, boîte du cadre). Alt + double-clic
  garde le comportement d'Excalidraw (entrer dans le groupe) ; une fois dans le groupe
  (`editingGroupId`), double-clic ou Entrée modifient le texte. Le menu du clic droit d'Excalidraw
  n'a pas d'entrée « modifier le texte ». En lecture seule : un clic simple ouvre (ignoré si la
  souris a bougé, pour ne pas ouvrir à la fin d'un glissé de la vue).

## Points d'attention (réorganisation)
- Les éléments déplacés passent par `newElementWith` (nouvelle version) : ils partent aux autres
  et sont enregistrés comme une modification normale.
- Carte masquée déplacée par un joueur qui ne la voit pas : `#toShared` partage la nouvelle
  position (x, y, version) avec le contenu d'origine, jamais le contenu masqué.
- Les flèches coudées (`elbowed`) deviennent droites. La rotation des éléments est ignorée pour
  les boîtes englobantes.
- Dépendances récentes : ne pas prendre une version publiée depuis moins de deux semaines
  (dagre 3.1.4 avait 3 jours : 3.1.3 retenue, version exacte dans `package.json`).

## Points d'attention (images en fichiers)
- `addFiles` d'Excalidraw ignore un identifiant déjà connu : le passage data URL → chemin se fait
  en modifiant l'objet fichier en place (`api.getFiles()[id].dataURL`), l'image chargée reste.
- Une image en cours d'envoi ne part pas aux autres (`uploads`) ; elle part ensuite en chemin par
  un message « files ». À l'enregistrement, on garde pour elle ce que la base a déjà ; la
  fermeture attend la fin des envois.
- SVG laissés intégrés (Excalidraw relit leur contenu comme du texte). GIF jamais réduits.
- L'export JSON d'Excalidraw (menu) est désactivé : il garderait les chemins (fichier non
  autonome). L'export en image (PNG, SVG) d'Excalidraw reste. Un .excalidraw déposé dans le schéma
  est refusé (il remplacerait tout) : message vers « Importer ».
- Les fichiers d'images ne sont pas supprimés quand l'image est retirée du schéma.

## Points d'attention (droits et partage)
- Lecture = OBSERVER, écriture = OWNER, posés sur le journal (la page hérite). Un joueur en
  écriture est « propriétaire » pour Foundry : les crochets `preDeleteJournalEntry` et
  `preUpdateJournalEntry` l'empêchent de supprimer, renommer ou changer les droits (côté client).
- Changer les droits : remplacer l'objet entier avec `_replace(ownership)` (comme la fenêtre de
  droits de Foundry). `_del` sur une clé d'`ownership` est refusé par Foundry v14.
- Les demandes des joueurs (créer, partager, supprimer sans droit) passent par le MJ actif
  (`game.user.isActiveGM`), socket `module.trame`. Sans MJ connecté : message « un MJ doit être
  connecté ».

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
  Avec Playwright : un joueur dans un contexte de navigateur séparé (`browser.newContext`), page
  `/join`, champ `#join-username` (texte en v14, pas une liste).
  Adresse : https://localhost:30000 (certificat `*.fvtt.fr` → avertissement à passer dans le
  navigateur). Le manifeste est lu au démarrage du serveur : le relancer après un changement de
  `module.json`. Les styles des modules sont chargés par `@import ... layer(modules)`.
- Release : pousser une étiquette `vX.Y.Z` → release en brouillon (module.json + module.zip),
  publiée à la main après essais et accord de l'utilisateur.
