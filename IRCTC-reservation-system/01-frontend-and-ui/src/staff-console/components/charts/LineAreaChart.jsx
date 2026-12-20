import { useId } from 'react';
import { DataTable, areaPath, linePath, niceScale } from './chartUtils';

// Line + area, one or two series. `data`: [{ label, value, value2? }]
export default function LineAreaChart({
  data,
  title,
  valueFormat = (v) => String(v),
  height = 260,
  labelEvery = 2,
  seriesLabel = 'Series',
  series2Label,
  color = 'var(--brand-600)',
  color2 = 'var(--accent-500)',
}) {
  const id = useId();
  const width = 860;
  const padding = { top: 18, right: 14, bottom: 28, left: 56 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const hasSecond = data.some((d) => d.value2 != null);
  const max = Math.max(...data.map((d) => Math.max(d.value ?? 0, hasSecond ? d.value2 ?? 0 : 0)), 0);
  const scale = niceScale(max);
  const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;
  const toPoint = (value, index) => ({
    x: padding.left + index * stepX + (data.length === 1 ? plotW / 2 : 0),
    y: padding.top + plotH - (scale.max ? ((value ?? 0) / scale.max) * plotH : 0),
  });
  const points = data.map((d, i) => toPoint(d.value, i));
  const points2 = hasSecond ? data.map((d, i) => toPoint(d.value2, i)) : [];

  return (
    <figure className="cx-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${id}-title`} aria-describedby={`${id}-table`} className="cx-chart-svg">
        <title id={`${id}-title`}>{title}</title>
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {scale.ticks.map((tick) => {
          const y = padding.top + plotH - (tick / scale.max) * plotH;
          return (
            <g key={tick}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="cx-chart-grid" />
              <text x={padding.left - 10} y={y + 4} className="cx-axis-label" textAnchor="end">
                {valueFormat(tick)}
              </text>
            </g>
          );
        })}
        <path d={areaPath(points, padding.top + plotH)} fill={`url(#${id}-fill)`} />
        <path d={linePath(points)} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {hasSecond && (
          <path d={linePath(points2)} fill="none" stroke={color2} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
        )}
        {points.map((point, index) => (
          <g key={data[index].label}>
            <circle cx={point.x} cy={point.y} r={data.length > 40 ? 0 : 3.2} fill="var(--surface)" stroke={color} strokeWidth="2" />
            <circle cx={point.x} cy={point.y} r={9} fill="transparent">
              <title>{`${data[index].label}: ${valueFormat(data[index].value)}${
                hasSecond ? ` · ${series2Label}: ${valueFormat(data[index].value2)}` : ''
              }`}</title>
            </circle>
          </g>
        ))}
        {data.map((point, index) =>
          index % labelEvery === 0 || index === data.length - 1 ? (
            <text key={point.label} x={toPoint(0, index).x} y={height - 9} className="cx-axis-label" textAnchor="middle">
              {point.label}
            </text>
          ) : null,
        )}
        <line x1={padding.left} x2={width - padding.right} y1={padding.top + plotH} y2={padding.top + plotH} className="cx-chart-axis" />
      </svg>
      <figcaption className="cx-chart-legend">
        <span className="cx-legend-item">
          <span className="cx-legend-swatch" style={{ background: color }} aria-hidden="true" /> {seriesLabel}
        </span>
        {hasSecond && (
          <span className="cx-legend-item">
            <span className="cx-legend-swatch cx-legend-dashed" style={{ background: color2 }} aria-hidden="true" /> {series2Label}
          </span>
        )}
      </figcaption>
      <DataTable
        id={`${id}-table`}
        caption={title}
        columns={['Bucket', seriesLabel, ...(hasSecond ? [series2Label] : [])]}
        rows={data.map((d) => [d.label, valueFormat(d.value), ...(hasSecond ? [valueFormat(d.value2)] : [])])}
      />
    </figure>
  );
}
