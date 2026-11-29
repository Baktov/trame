# Trame

Collaborative boards and mind maps for [Foundry VTT](https://foundryvtt.com), based on
[Excalidraw](https://excalidraw.com).

> Work in progress — first version being tested.

## Features

- Several boards per world, each with an owner (GM or player).
- Share a board with everyone or with chosen players, read-only or editable.
- Real-time collaboration: everyone sees the changes and cursors live.
- Drag Foundry documents (actors, items, journals, scenes, tables...) onto a board: they become
  cards with their picture and name. Double-click a card to open the document (read-only
  viewers: a single click); Alt + double-click to edit the card's text. Links typed
  by hand as `@UUID[...]` work too, including links to other boards.
- Link cards with arrows: arrows stay attached when cards are moved.
- Cards of documents a player cannot see are shown hidden to that player (grey card, padlock,
  "Hidden element"); they reveal themselves live when the GM grants access.
- Excalidraw is bundled in the module: no external service.

- Arrange button: automatically lays out elements linked by arrows as a vertical tree, a
  horizontal tree or a mind map (whole board, or around the selected element). Ctrl+Z undoes it.

- Images pasted or dropped on a board are stored as files in the world folder
  (`worlds/<world>/trame`), not inside the board. Players without upload permission go through
  the GM.
- Export a board as an `.excalidraw` file (opens on excalidraw.com), import one as a new board.

## Compatibility

Foundry VTT v14. System agnostic.

## Development

```sh
npm install
npm run dev            # rebuilds dist/ on every change
pwsh scripts/lier-foundry.ps1   # Windows: links dist/ into Foundry's modules folder
```

## License

MIT. Excalidraw is © Excalidraw, MIT License. dagre is © Chris Pettitt, MIT License.

---

**FR** — Schémas et cartes mentales collaboratifs pour Foundry VTT, basés sur Excalidraw.
Chaque joueur et le MJ créent leurs propres schémas, les partagent en lecture ou en écriture,
et y déposent des éléments de Foundry.
