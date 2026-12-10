import { useEffect, useRef } from 'react';
import { useAppStore } from '../../store/appStore';

/** History panel: every committed action, click one to jump back (or forward) to it. */
export function HistoryPanel() {
  const entries = useAppStore((s) => s.history.entries);
  const index = useAppStore((s) => s.history.index);
  const jumpTo = useAppStore((s) => s.jumpTo);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    listRef.current?.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' });
  }, [index, entries.length]);

  return (
    <section className="panel panel--history">
      <h2>
        History <small>{index} / {entries.length - 1}</small>
      </h2>
      <ol className="history" ref={listRef}>
        {entries.map((e, i) => (
          <li key={e.id}>
            <button
              className={`history-item ${i === index ? 'is-current' : ''} ${i > index ? 'is-future' : ''}`}
              onClick={() => jumpTo(i)}
              title={i > index ? 'Redo up to this step' : 'Go back to this step'}
            >
              <span className="history-dot" />
              {e.label}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
