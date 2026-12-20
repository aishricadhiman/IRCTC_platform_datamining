import { useId } from 'react';
import { DataTable } from './chartUtils';

// Horizontal bars for ranked lists (top routes, revenue by class, occupancy).
// Rendered as a list rather than one SVG so each row can be a link or carry a
// second metric, with the bar itself a tiny inline SVG.
export default function HBarChart({
  data,
  title,
  valueFormat = (v) => String(v),
  secondaryFormat,
  color = 'var(--brand-500)',
  max: maxOverride,
  onRowClick,
  emptyLabel = 'No data for this filter',
}) {
  const id = useId();
  const max = maxOverride ?? Math.max(...data.map((d) => d.value ?? 0), 1);

  if (!data.length) return <p className="cx-chart-empty">{emptyLabel}</p>;

  return (
    <figure className="cx-chart cx-hbar" role="group" aria-labelledby={`${id}-title`}>
      <span className="visually-hidden" id={`${id}-title`}>
        {title}
      </span>
      <ul className="cx-hbar-list">
        {data.map((row) => {
          const pct = Math.max(1.5, ((row.value ?? 0) / max) * 100);
          const content = (
            <>
              <span className="cx-hbar-label">{row.label}</span>
              <span className="cx-hbar-track" aria-hidden="true">
                <span className="cx-hbar-fill" style={{ width: `${pct}%`, background: row.color ?? color }} />
              </span>
              <span className="cx-hbar-value mono">{valueFormat(row.value ?? 0)}</span>
              {secondaryFormat && <span className="cx-hbar-secondary mono muted">{secondaryFormat(row)}</span>}
            </>
          );
          return (
            <li key={row.key ?? row.label} className="cx-hbar-row">
              {onRowClick ? (
                <button type="button" className="cx-hbar-button" onClick={() => onRowClick(row)}>
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
      <DataTable
        id={`${id}-table`}
        caption={title}
        columns={['Row', 'Value', ...(secondaryFormat ? ['Secondary'] : [])]}
        rows={data.map((d) => [d.label, valueFormat(d.value ?? 0), ...(secondaryFormat ? [secondaryFormat(d)] : [])])}
      />
    </figure>
  );
}
