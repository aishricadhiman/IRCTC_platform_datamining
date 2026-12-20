import { useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

// Destructive actions always state their consequence first: how many
// passengers, how much money, which train date. `children` carries that detail.
export default function ConfirmDialog({
  open,
  title,
  intro,
  confirmLabel = 'Confirm',
  cancelLabel = 'Back',
  tone = 'danger',
  busy = false,
  disabled = false,
  onConfirm,
  onCancel,
  children,
}) {
  const ref = useRef(null);
  useFocusTrap(ref, open, onCancel);
  if (!open) return null;
  return (
    <div className="cx-modal-root">
      <div className="cx-modal-scrim" onClick={onCancel} aria-hidden="true" />
      <div className="cx-modal" role="dialog" aria-modal="true" aria-labelledby="cx-modal-title" ref={ref}>
        <div className="cx-modal-head">
          <span className={`cx-modal-icon cx-modal-icon-${tone}`} aria-hidden="true">
            <TriangleAlert size={18} />
          </span>
          <div>
            <h2 id="cx-modal-title">{title}</h2>
            {intro && <p className="cx-modal-intro">{intro}</p>}
          </div>
        </div>
        <div className="cx-modal-body">{children}</div>
        <div className="cx-modal-foot">
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy || disabled}
            data-autofocus
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
