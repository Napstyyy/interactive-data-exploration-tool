import { exportWorkspace, importWorkspace } from '../../lib/workspaceIO';
import { useAppStore } from '../../store/appStore';
import { EMPTY_DOC } from '../../store/docSlice';
import { useUiStore } from '../../store/uiStore';

export function Header() {
  const canUndo = useAppStore((s) => s.history.index > 0);
  const canRedo = useAppStore((s) => s.history.index < s.history.entries.length - 1);
  const undoLabel = useAppStore((s) => s.history.entries[s.history.index]?.label);
  const redoLabel = useAppStore((s) => s.history.entries[s.history.index + 1]?.label);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);

  const resetWorkspace = () => {
    useAppStore.getState().loadDoc(EMPTY_DOC, 'Reset workspace');
    useUiStore.getState().showToast('Workspace cleared (Ctrl+Z to undo)');
  };

  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-logo" aria-hidden>🌡</span>
        <div>
          <h1>Global Temperature Viewer</h1>
          <p>NASA GISTEMP · 4°×4° anomalies vs 1951-1980 · 1880-2025</p>
        </div>
      </div>
      <div className="header-actions">
        <div className="segmented">
          <button onClick={undo} disabled={!canUndo} title={canUndo ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'}>
            ↶ Undo
          </button>
          <button onClick={redo} disabled={!canRedo} title={canRedo ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'}>
            ↷ Redo
          </button>
        </div>
        <div className="segmented">
          <button onClick={exportWorkspace} title="Save the workspace as a JSON file (Ctrl+S)">⤓ Export</button>
          <button onClick={importWorkspace} title="Load a workspace JSON file (Ctrl+O)">⤒ Import</button>
          <button onClick={resetWorkspace} title="Clear selection, groups, lines and comparison (undoable)">⟲ New</button>
        </div>
        <button className="btn" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts (?)">
          ⌨ Shortcuts <kbd>?</kbd>
        </button>
      </div>
    </header>
  );
}
