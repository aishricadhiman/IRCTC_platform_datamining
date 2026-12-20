import { useId } from 'react';
import { DataTable, SERIES_COLORS, arcPath } from './chartUtils';

// Donut with a centre total and a legend that carries the numbers, so the
// colours are never the only way to read it. `data`: [{ label, value, color? }]
export default function DonutChart({ data, title, centreLabel, centreValue, valueFormat = (v) => String(v), size = 200 }) {
  const id = useId();
  const total = data.reduce((sum, d) => sum + (d.value ?? 0), 0);
  const radius = size / 2 - 6;
  const inner = radius * 0.62;
  let angle = 0;

  return (
    <figure className="cx-chart cx-donut">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-labelledby={`${id}-title`} aria-describedby={`${id}-table`}>
        <title id={`${id}-title`}>{title}</title>
        {total === 0 && <circle cx={size / 2} cy={size / 2} r={(radius + inner) / 2} fill="none" stroke="var(--ink-100)" strokeWidth={radius - inner} />}
        {data.map((slice, index) => {
          const value = slice.value ?? 0;
          if (!total || value <= 0) return null;
          const sweep = (value / total) * Math.PI * 2;
          const path = arcPath(size / 2, size / 2, radius, inner, angle, angle + sweep - 0.012);
          angle += sweep;
          return (
            <path key={slice.label} d={path} fill={slice.color ?? SERIES_COLORS[index % SERIES_COLORS.length]}>
              <title>{`${slice.label}: ${valueFormat(value)} (${((value / total) * 100).toFixed(1)}%)`}</title>
            </path>
          );
        })}
        <text x={size / 2} y={size / 2 - 2} textAnchor="middle" className="cx-donut-value">
          {centreValue ?? valueFormat(total)}
        </text>
        <text x={size / 2} y={size / 2 + 16} textAnchor="middle" className="cx-donut-label">
          {centreLabel}
        </text>
      </svg>
      <figcaption className="cx-donut-legend">
        {data.map((slice, index) => (
          <span className="cx-legend-row" key={slice.label}>
            <span className="cx-legend-swatch" style={{ background: slice.color ?? SERIES_COLORS[index % SERIES_COLORS.length] }} aria-hidden="true" />
            <span className="cx-legend-name">{slice.label}</span>
            <span className="cx-legend-value mono">{valueFormat(slice.value ?? 0)}</span>
            <span className="cx-legend-pct mono muted">{total ? `${Math.round(((slice.value ?? 0) / total) * 100)}%` : '0%'}</span>
          </span>
        ))}
      </figcaption>
      <DataTable
        id={`${id}-table`}
        caption={title}
        columns={['Segment', 'Value', 'Share']}
        rows={data.map((d) => [d.label, valueFormat(d.value ?? 0), total ? `${(((d.value ?? 0) / total) * 100).toFixed(1)}%` : '0%'])}
      />
    </figure>
  );
}
