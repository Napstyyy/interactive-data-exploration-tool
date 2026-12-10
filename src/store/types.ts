/** A named group of map cells (e.g. "Africa + South America"). */
export interface Group {
  id: string;
  name: string;
  color: string;
  cells: number[];
  visible: boolean;
}

/** A draggable horizontal line on the map, snapped to the centre of a grid row. */
export interface LatLine {
  id: string;
  lat: number;
  color: string;
}

/**
 * The "document" edited by the user. Everything in here is undoable: every change goes
 * through `commit(label, nextDoc)`, which pushes an immutable snapshot on the history stack.
 */
export interface Doc {
  selection: number[];
  groups: Group[];
  latLines: LatLine[];
  /** Ids of the groups shown in the comparison tile, in display order. */
  comparison: string[];
}

export interface HistoryEntry {
  id: number;
  label: string;
  doc: Doc;
  time: number;
}

export type Tool = 'select' | 'lasso' | 'pan';

export type TileId = 'timeseries' | 'longitude' | 'heatmap' | 'compare';

export interface TileLayout {
  id: TileId;
  visible: boolean;
  /** Width in columns of the 12-column tile grid. */
  span: number;
  /** Height in pixels (snapped to 20 px). */
  height: number;
}

/** Map camera: zoom factor and the lon/lat shown at the centre of the canvas. */
export interface Viewport {
  zoom: number;
  cLon: number;
  cLat: number;
}
