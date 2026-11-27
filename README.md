# Trame

Collaborative boards and mind maps for [Foundry VTT](https://foundryvtt.com), based on
[Excalidraw](https://excalidraw.com).

> Work in progress — not usable yet.

## Planned features (first release)

- Several boards per world, each with an owner (GM or player).
- Share a board with everyone or with chosen players, read-only or editable.
- Real-time collaboration: everyone sees the changes and cursors live.
- Drag Foundry documents (actors, items, journals, scenes) onto a board; click to open them.
- Excalidraw is bundled in the module: no external service.

Later: automatic layout of linked elements (tree, radial mind map), image storage in the
Foundry data folder, export.

## Compatibility

Foundry VTT v13 and v14. System agnostic.

## Development

```sh
npm install
npm run dev            # rebuilds dist/ on every change
pwsh scripts/lier-foundry.ps1   # Windows: links dist/ into Foundry's modules folder
```

## License

MIT. Excalidraw is © Excalidraw, MIT License.

---

**FR** — Schémas et cartes mentales collaboratifs pour Foundry VTT, basés sur Excalidraw.
Chaque joueur et le MJ créent leurs propres schémas, les partagent en lecture ou en écriture,
et y déposent des éléments de Foundry.
