import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

// A KPI is a number, what it means, and whether it is better or worse than the
// same window yesterday. `goodWhen` flips the colour for metrics where down is good.
export default function KpiTile({ label, value, deltaPct, note, goodWhen = 'up', to, emphasis = false }) {
  const delta = deltaPct == null ? null : Number(deltaPct);
  const direction = delta == null ? 'flat' : delta > 0.05 ? 'up' : delta < -0.05 ? 'down' : 'flat';
  const tone =
    direction === 'flat' ? 'flat' : (direction === 'up') === (goodWhen === 'up') ? 'good' : 'bad';
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  const Wrapper = to ? Link : 'div';

  // A figure that moves while you watch (live updates) pulses once.
  const shown = useRef(value);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (shown.current === value) return undefined;
    shown.current = value;
    setChanged(true);
    const timer = setTimeout(() => setChanged(false), 2600);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <Wrapper className={`cx-kpi${emphasis ? ' cx-kpi-accent' : ''}${to ? ' cx-kpi-link' : ''}${changed ? ' is-updated-ring' : ''}`} {...(to ? { to } : {})}>
      <p className="eyebrow">{label}</p>
      <p className={`cx-kpi-value mono${changed ? ' is-changed' : ''}`}>{value}</p>
      <p className="cx-kpi-foot">
        {delta != null && (
          <span className={`cx-delta cx-delta-${tone}`}>
            <Icon size={13} aria-hidden="true" />
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        <span className="cx-kpi-note">{note ?? (delta != null ? 'vs yesterday' : '')}</span>
      </p>
    </Wrapper>
  );
}
