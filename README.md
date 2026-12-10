# Global Temperature Viewer: Interactive Data Exploration Tool (P2)

Final project of UE ISI 2026-2027 (IMT Atlantique). A web application for exploring the NASA GISTEMP
temperature anomalies (1880-2025) by **direct manipulation**. You select areas and latitudes on a world map
and compare them in linked views.

Stack: **React 19 + TypeScript + Zustand 5** (built with Vite). The only libraries are React and Zustand.
Every interaction (selection, drag and drop, reordering, resizing, brushing, pan/zoom) is written with our own
pointer-event logic.

## How to run

Requires Node.js 20 or later.

```bash
npm install      # once (node_modules is not shipped)
npm run dev      # development server on http://localhost:5173
# or
npm run build && npm run preview   # production build on http://localhost:4173
```

Other scripts: `npm run lint` (ESLint) and `npx tsc -b` (type-check).

## Where is the data snapshot?

`DATA/tempanomaly_4x4grid_v2.json` is the frozen snapshot provided by the teaching team (NASA GISS GISTEMP v4,
4x4 degree grid, 4,050 cells x 146 years, 29.6 MB). It is imported with Vite's `?url` suffix
(`src/data/loadData.ts`), so it is served as a static file by the local server and copied to `dist/assets`
on build. **No internet connection is needed.** The coastline image is `src/assets/earth.png`.

## Using the application

| Gesture | Effect |
|---|---|
| Click / drag on the map | Select a cell / rubber-band (tool V) or lasso (tool L) |
| Shift / Alt / Ctrl (Cmd) during a gesture | Add / subtract / invert, with a live preview |
| Drag a selected cell | Move the whole selection. Drop it on **Group comparison** to compare it |
| Drag the "Drag me onto the map" chip | Create a latitude line where you drop it. Drag a line to move it (4° snapping), drag it off the map to delete it |
| `G`, `C` | Create a named group / compare the selection |
| Drag a group out of the sidebar | Onto the map: select it. Onto the comparison tile: compare it |
| Wheel, Space+drag, `0`, minimap | Zoom, pan, reset, overview navigation |
| Timeline, charts | Click or drag to set the year. `P` plays the animation |
| Longitude histogram, heatmap | Click / brush to select longitudes or latitudes on the map |
| Tile header / corner | Move / resize the view (snaps to the grid) |
| `Ctrl+Z`, `Ctrl+Shift+Z`, History panel | Undo / redo / jump to any step |
| `Ctrl+S`, `Ctrl+O` | Export / import the workspace as JSON (also auto-saved in localStorage) |
| Right-click, `?` | Context menu, list of all shortcuts |

## Code organisation

```
src/
  data/         grid model, JSON loader, aggregations (weighted means, memoised), colour scale
  store/        appStore.ts (ONE Zustand store = data + doc/history + view slices, persist middleware)
                uiStore.ts  (transient store: hover/linking, drag in progress, menus, toasts)
  lib/          selection algebra, drag-and-drop manager, useSortable, gesture registry, shortcuts, JSON I/O
  components/
    map/        WorldMap (canvas + gestures), mapRender, viewport (projection), Minimap, Timeline, StatusBar
    tiles/      TileGrid (move/resize), LineChart, TimeSeries, Longitude, Heatmap, Compare tiles
    sidebar/    Selection, Groups, Latitude lines, Views, History panels
    ui/         Header, context menu, drag ghost, shortcuts dialog, toast
deliverables/   architecture diagram, functionality table, screenshot, paper prototype, individual reports
```

Key points (details in `deliverables/architecture.pdf`):

- **Store / local state split.** The document (selection, groups, latitude lines, comparison) lives in the doc
  slice and every change goes through `commit(label, nextDoc)`, so it can be undone. Navigation (year, camera,
  tiles) is in the view slice, outside the history. Hover and drag-in-progress go in `useUiStore`. The geometry
  of a gesture in progress (rectangle, lasso points, brush) is kept in refs or local state, and the store is
  written **once, on pointerup**.
- **Undo/redo.** A custom command stack of immutable snapshots, with labels for the history panel. Escape
  cancels any gesture without touching the store.
- **Performance.** The 590,000 values sit in one `Float32Array`. The map and the heatmap are canvases redrawn
  in `requestAnimationFrame`. Components use fine-grained selectors, aggregations are memoised by cell-array
  identity, and localStorage writes are debounced.
