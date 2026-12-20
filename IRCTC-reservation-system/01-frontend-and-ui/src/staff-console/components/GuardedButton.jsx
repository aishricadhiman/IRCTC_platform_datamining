import { Lock } from 'lucide-react';
import { useConsole } from '../ConsoleContext';

// Role gate. `staff` still sees the control — disabled, with a tooltip that
// explains why — so the product never hides that the capability exists.
export default function GuardedButton({ capability, children, className = 'btn btn-outline btn-sm', showLock = true, ...props }) {
  const { can, denialReason } = useConsole();
  const allowed = can(capability);
  if (allowed) {
    return (
      <button type="button" className={className} {...props}>
        {children}
      </button>
    );
  }
  return (
    <span className="cx-guard" data-tooltip={denialReason(capability)}>
      <button type="button" className={className} {...props} disabled aria-disabled="true" onClick={undefined}>
        {showLock && <Lock size={14} aria-hidden="true" />}
        {children}
      </button>
    </span>
  );
}

export function GuardNote({ capability }) {
  const { can, denialReason } = useConsole();
  if (can(capability)) return null;
  return (
    <p className="cx-guard-note">
      <Lock size={13} aria-hidden="true" /> {denialReason(capability)}
    </p>
  );
}
