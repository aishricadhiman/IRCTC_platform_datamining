import { useCallback, useRef } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

// Right-hand detail panel. The list underneath is never unmounted, so its
// scroll position (and the row you clicked) is exactly where you left it.
export default function Drawer({ open, onClose, title, subtitle, eyebrow, actions, footer, width = 520, children }) {
  const panelRef = useRef(null);
  const close = useCallback(() => onClose?.(), [onClose]);
  useFocusTrap(panelRef, open, close);

  if (!open) return null;

  return (
    <div className="cx-drawer-root">
      <div className="cx-drawer-scrim" onClick={close} aria-hidden="true" />
      <aside
        className="cx-drawer"
        style={{ '--drawer-width': `${width}px` }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
      >
        <header className="cx-drawer-head">
          <div className="cx-drawer-heading">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2>{title}</h2>
            {subtitle && <p className="cx-drawer-sub">{subtitle}</p>}
          </div>
          <button type="button" className="cx-icon-btn cx-icon-btn-dark" onClick={close} aria-label="Close panel (Esc)">
            <X size={18} />
          </button>
        </header>
        {actions && <div className="cx-drawer-actions">{actions}</div>}
        <div className="cx-drawer-body">{children}</div>
        {footer && <div className="cx-drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
}
