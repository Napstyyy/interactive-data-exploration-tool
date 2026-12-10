/**
 * Only one pointer gesture can be in progress at a time (rubber band, lasso, latitude line
 * drag, tile resize, external drag-and-drop...). The gesture registers its cancel function
 * here so that the global Escape handler can abort it, and so that keyboard shortcuts such
 * as undo are ignored while a gesture is in progress.
 */
let activeCancel: (() => void) | null = null;

export function setActiveGesture(cancel: () => void) {
  activeCancel = cancel;
}

export function clearActiveGesture(cancel: () => void) {
  if (activeCancel === cancel) activeCancel = null;
}

export function isGestureActive() {
  return activeCancel !== null;
}

/** Cancels the current gesture; returns true if there was one. */
export function cancelActiveGesture(): boolean {
  const cancel = activeCancel;
  if (!cancel) return false;
  activeCancel = null;
  cancel();
  return true;
}
