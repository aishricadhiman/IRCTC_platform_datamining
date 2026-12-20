import { useId } from 'react';
import { DataTable, niceScale } from './chartUtils';

// Vertical bars — used for bookings by hour. `data`: [{ label, value, sublabel }]
export default function BarChart({
  data,
  title,
  valueFormat = (v) => String(v),
  height = 220,
  labelEvery = 1,
  color = 'var(--brand-500)',
  highlightColor = 'var(--accent-500)',
  highlightIndex = -1,
  unit = '',
}) {
  const id = useId();
  const width = 860;
  const padding = { top: 16, right: 8, bottom: 26, left: 44 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const max = Math.max(...data.map((d) => d.value), 0);
  const scale = niceScale(max);
  const slot = plotW / Math.max(data.length, 1);
  const barW = Math.max(4, Math.min(slot - 6, 26));

  return (
    <figure className="cx-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${id}-title`} aria-describedby={`${id}-table`} className="cx-chart-svg">
        <title id={`${id}-title`}>{title}</title>
        {scale.ticks.map((tick) => {
          const y = padding.top + plotH - (tick / scale.max) * plotH;
          return (
            <g key={tick}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="cx-chart-grid" />
              <text x={padding.left - 8} y={y + 4} className="cx-axis-label" textAnchor="end">
                {valueFormat(tick)}
              </text>
            </g>
          );
        })}
        {data.map((point, index) => {
          const barH = scale.max ? (point.value / scale.max) * plotH : 0;
          const x = padding.left + index * slot + (slot - barW) / 2;
          const y = padding.top + plotH - barH;
          return (
            <g key={point.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(point.value > 0 ? 2 : 0, barH)}
                rx={3}
                fill={index === highlightIndex ? highlightColor : color}
              >
                <title>{`${point.label}: ${valueFormat(point.value)}${unit}`}</title>
              </rect>
              {index % labelEvery === 0 && (
                <text x={x + barW / 2} y={height - 8} className="cx-axis-label" textAnchor="middle">
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
        <line x1={padding.left} x2={width - padding.right} y1={padding.top + plotH} y2={padding.top + plotH} className="cx-chart-axis" />
      </svg>
      <DataTable
        id={`${id}-table`}
        caption={title}
        columns={['Bucket', 'Value']}
        rows={data.map((d) => [d.label, valueFormat(d.value)])}
      />
    </figure>
  );
}
