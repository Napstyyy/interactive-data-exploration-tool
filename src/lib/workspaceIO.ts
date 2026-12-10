import { sanitizeDoc, sanitizeTiles, useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';

const APP_ID = 'global-temperature-viewer';

/** Downloads the workspace (document + view) as a JSON file. */
export function exportWorkspace() {
  const s = useAppStore.getState();
  const data = {
    app: APP_ID,
    version: 1,
    savedAt: new Date().toISOString(),
    year: s.year,
    viewport: s.viewport,
    tiles: s.tiles,
    doc: s.doc,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `temperature-workspace-${s.year}.json`;
  a.click();
  URL.revokeObjectURL(url);
  useUiStore.getState().showToast('Workspace exported as JSON');
}

/** Opens a file picker and restores a workspace. The restore itself is undoable. */
export function importWorkspace() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (raw?.app !== APP_ID) throw new Error('This file is not a Global Temperature Viewer workspace.');
      const s = useAppStore.getState();
      s.loadDoc(sanitizeDoc(raw.doc), `Import "${file.name}"`);
      if (typeof raw.year === 'number') s.setYear(raw.year);
      if (raw.viewport) s.setViewport(raw.viewport);
      useAppStore.setState({ tiles: sanitizeTiles(raw.tiles) });
      useUiStore.getState().showToast(`Workspace "${file.name}" imported (Ctrl+Z to undo)`);
    } catch (e) {
      useUiStore.getState().showToast(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  input.click();
}
