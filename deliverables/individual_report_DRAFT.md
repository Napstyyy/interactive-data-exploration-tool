# Individual report — Global Temperature Viewer (P2)

> **DRAFT TO PERSONALISE.** Each student writes their own report (max 4 pages, PDF).
> Replace every `[…]`. Sections 1 and 2 must describe what YOU did. Keep 2 or 3 of the decisions
> in section 3, rewrite them in your own words, and make sure you can explain the code behind them.

**Student:** […] **Partner:** […] **Group / project:** P2 Global Temperature Viewer

## 1. Project management (organisation of the pair)

- Planning: […dates: data sheet validation, architecture diagram, paper prototype, implementation sprints, tests, defense…]
- Tools: Git/GitHub repository (branches / pull requests / commits), […Discord, Trello, Figma…]
- Split of the work: […e.g. student A: store, history, map gestures · student B: tiles, charts, drag and drop, styling…]
- How we integrated our work and kept the store consistent: […code reviews, a shared types file `store/types.ts`…]
- Difficulties and how we solved them: […]

## 2. My individual contributions

- […component / feature 1 — file names]
- […component / feature 2]
- […design: paper prototype, Figma, user tests…]
- […documentation: README, diagram…]

## 3. Technical decisions and rejected alternatives

### Decision 1 — What goes in the store and what stays local (state management)

We use **one Zustand store with three slices** and a **separate transient UI store**:

- *doc slice*: the user's document (selection, named groups, latitude lines, comparison). It is the only
  state that can be undone, and it is changed only through `commit(label, nextDoc)`.
- *view slice*: year, camera, tool and tile layout. It is shared by many components but not undoable,
  because moving through time or panning is not a manipulation of the data.
- *useUiStore*: hover/linking highlight, drag in progress, context menu. It changes at pointer rate, so it is
  never persisted and never recorded in the history.
- *local state / refs*: the geometry of a gesture in progress (rubber band, lasso points, brush extent,
  dragged latitude, tile resize). Only the component that owns the gesture needs it. The map keeps it in a
  `useRef` and redraws the canvas in `requestAnimationFrame` without re-rendering React. The store is
  written **once, on pointerup** (for example `selectCells(cells, mode, label)` in `WorldMap.onPointerUp`),
  which gives exactly one undo step per gesture.

*Rejected alternatives:*
(a) Putting the gesture in progress in the store. Every pointermove would notify all subscribers, and the
history would record hundreds of intermediate steps.
(b) Keeping the selection as local state of the map. The four linked views and the sidebar need it, and it
must be undoable.
(c) Keeping Redux Toolkit as in the teaching-team example. The assignment requires Zustand, and Zustand's
selector hooks avoid providers and boilerplate.

### Decision 2 — Custom snapshot command stack instead of `zundo`

`history = { entries: {label, doc}[], index }`. Each action builds a new immutable `doc` (structural
sharing: unchanged arrays keep the same reference). Undo/redo/jump only swap the `doc` reference.

*Why:* we needed a **label** for every step (history panel), **jump to any step**, and a precise scope (the
year, the camera and the tile layout must not be undone). With `zundo` we would have had to configure
`partialize`, `equality` and the labels ourselves, and the gesture problem above would remain.
*Rejected:* `zundo` temporal middleware; command objects with `do/undo` methods (more code, and inverse
operations are error-prone for set operations on the selection).

### Decision 3 — Canvas for the map, typed arrays for the data

The map has 4,050 cells (plus outlines, latitude lines, previews) and must redraw at 60 fps during a lasso or
a pan. One React/SVG element per cell would create 4,050 DOM nodes to reconcile on every year change. We
convert the JSON (~590,000 `{year, value}` objects) once into a `Float32Array`, draw the map on a `<canvas>`,
and memoise aggregations in `WeakMap`s keyed by the immutable cell arrays of the store.
*Rejected:* SVG/DOM map, D3 (a heavy dependency for what we need, and we had to write the pointer logic
ourselves anyway), WebGL (not needed at this size).

*(Other possible decisions: own drag-and-drop manager with a drop-target registry instead of dnd-kit;
cos-latitude weighted means; debounced persist storage.)*

## 4. What I learned / what I would improve

[…]
