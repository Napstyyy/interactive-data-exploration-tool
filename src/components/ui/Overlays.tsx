import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SHORTCUTS } from '../../lib/shortcuts';
import { useUiStore } from '../../store/uiStore';

/** Right-click menu. Closes on outside press, scroll, resize or Escape. */
export function ContextMenu() {
  const menu = useUiStore((s) => s.menu);
  const closeMenu = useUiStore((s) => s.closeMenu);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      left: Math.min(menu.x, window.innerWidth - r.width - 8),
      top: Math.min(menu.y, window.innerHeight - r.height - 8),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeMenu();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('wheel', closeMenu, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('wheel', closeMenu);
    };
  }, [menu, closeMenu]);

  if (!menu) return null;
  return (
    <div ref={ref} className="context-menu" style={pos} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {menu.title && <div className="context-title">{menu.title}</div>}
      {menu.items.map((item, i) =>
        item.separator ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={item.disabled}
            className={item.danger ? 'danger' : ''}
            onClick={() => {
              closeMenu();
              item.onSelect?.();
            }}
          >
            {item.swatch && <i className="swatch" style={{ background: item.swatch }} />}
            <span>{item.label}</span>
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

/** Ghost that follows the pointer during a cross-view drag. */
export function DragLayer() {
  const drag = useUiStore((s) => s.drag);
  if (!drag) return null;
  return (
    <div className={`drag-ghost ${drag.over ? 'is-over' : ''}`} style={{ left: drag.x + 14, top: drag.y + 14 }}>
      <i className="swatch" style={{ background: drag.color ?? '#111827' }} />
      <span>{drag.label}</span>
      <small>{drag.over ? `Drop on ${drag.over === 'map' ? 'the map' : 'the comparison'}` : 'Esc to cancel'}</small>
    </div>
  );
}

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onPointerDown={() => setOpen(false)}>
      <div className="modal" role="dialog" aria-label="Keyboard shortcuts" onPointerDown={(e) => e.stopPropagation()}>
        <header>
          <h2>Keyboard shortcuts & gestures</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <div className="shortcut-grid">
          {SHORTCUTS.map((sec) => (
            <section key={sec.section}>
              <h3>{sec.section}</h3>
              <dl>
                {sec.items.map(([k, v]) => (
                  <div key={k}>
                    <dt><kbd>{k}</kbd></dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const toast = useUiStore((s) => s.toast);
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!toast) return;
    const show = window.setTimeout(() => setVisible(toast.id), 0);
    const hide = window.setTimeout(() => setVisible(null), 2600);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [toast]);
  if (!toast || visible !== toast.id) return null;
  return (
    <div className="toast" role="status">
      {toast.text}
    </div>
  );
}
