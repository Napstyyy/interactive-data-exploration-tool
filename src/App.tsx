import { useEffect } from 'react';
import { MapPanel } from './components/map/MapPanel';
import { GroupsPanel } from './components/sidebar/GroupsPanel';
import { HistoryPanel } from './components/sidebar/HistoryPanel';
import { LatLinesPanel } from './components/sidebar/LatLinesPanel';
import { SelectionPanel } from './components/sidebar/SelectionPanel';
import { ViewsPanel } from './components/sidebar/ViewsPanel';
import { TileGrid } from './components/tiles/TileGrid';
import { Header } from './components/ui/Header';
import { ContextMenu, DragLayer, ShortcutsDialog, Toast } from './components/ui/Overlays';
import { useKeyboardShortcuts, usePlayback } from './lib/shortcuts';
import { useAppStore } from './store/appStore';

export default function App() {
  const status = useAppStore((s) => s.loadStatus);
  const error = useAppStore((s) => s.loadError);
  const loadData = useAppStore((s) => s.loadData);

  useEffect(() => {
    loadData();
  }, [loadData]);
  useKeyboardShortcuts();
  usePlayback();

  if (status !== 'ready') {
    return (
      <div className="loading">
        <div className="loading-card">
          <h1>Global Temperature Viewer</h1>
          {status === 'error' ? (
            <>
              <p className="error">{error}</p>
              <button className="btn primary" onClick={() => {
                  useAppStore.setState({ loadStatus: 'idle' });
                  loadData();
                }}>
                Retry
              </button>
            </>
          ) : (
            <>
              <div className="spinner" aria-hidden />
              <p>Loading the local NASA GISTEMP snapshot (4,050 cells × 146 years)...</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <Header />
      <div className="app-body">
        <aside className="sidebar" aria-label="Controls">
          <SelectionPanel />
          <GroupsPanel />
          <LatLinesPanel />
          <ViewsPanel />
          <HistoryPanel />
        </aside>
        <main className="main">
          <MapPanel />
          <TileGrid />
        </main>
      </div>
      <ContextMenu />
      <DragLayer />
      <ShortcutsDialog />
      <Toast />
    </div>
  );
}
