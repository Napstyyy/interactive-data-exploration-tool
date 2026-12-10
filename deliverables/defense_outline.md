# Defense — 8 minutes (≈5 min design process + 3 min demo) + questions

## Slides (design process, ~5 min, split between both students)
1. **Project & data** (30 s): P2, NASA GISTEMP 4°×4°, 4,050 cells × 146 years, local JSON snapshot.
2. **Paper prototype** (1 min): photo; how we applied visibility (tools and modes always visible), alignment
   (map on top, tiles under it), feedback (live preview, status bar, drop zones) and discoverability
   (`?` dialog, kbd hints, context menu).
3. **Architecture** (1.5 min): `architecture.pdf`. One store with 3 slices + a transient UI store + gesture
   refs; a gesture writes once, on pointerup; snapshot history.
4. **From design to code / tools** (1 min): Vite, React, TS, Zustand, AI assistance. Every line can be justified.
5. **Difficulties** (1 min): StrictMode + requestAnimationFrame bug, Zustand selectors returning new objects,
   pointer capture vs cross-view drop detection (`elementFromPoint`), performance of 590k values.

## Demo scenario (~3 min)
1. Press Play to animate 1880 → 2025, then click on the curve to go back to 1998.
2. Rubber-band Africa → `G` (Group 1), rename it "Africa" (double-click).
3. Lasso South America with **Shift** (live preview in green) → `G`, rename it.
4. Drag "Africa" from the sidebar into the comparison tile, then drag the South America selection off the map into it.
5. Drag the latitude-line chip onto the map at 60°N, drag it to the equator: curve and histogram update.
6. Brush the longitude histogram with **Alt** → cells removed from the map selection.
7. Vertical brush in the heatmap → selects a latitude band.
8. Zoom on Europe (wheel): graticule, then cell values (semantic zoom), minimap; `0` resets.
9. `Ctrl+Z` ×3, click an old step in the history panel, `Ctrl+Shift+Z`.
10. Rearrange and resize the tiles, Export JSON, reload the page (workspace restored).

## Likely code questions — where to look
- *Where is a drag committed to the store?* `WorldMap.tsx → onPointerUp` (selectCells / moveSelection /
  moveLatLine), `useSortable.ts → up` (reorder), `dnd.ts → performDrop`.
- *What re-renders when a cell is selected?* Only the components that select `doc.selection` (or `doc`).
  The map redraws its canvas in rAF. Hover goes through `useUiStore` and primitive selectors.
- *How does undo work?* `docSlice.ts → commit / jumpTo`.
- *How does Escape cancel?* `gestureRegistry.ts` + `shortcuts.ts` (Escape → `cancelActiveGesture`).
- *Lasso?* `WorldMap.cellsInLasso` + `pointInPolygon` (`lib/scale.ts`).
