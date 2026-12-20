// Shared maths and accessibility helpers for the hand-rolled SVG charts.
// No chart library: every chart here is ~100 lines of SVG built from the same
// primitives, coloured only with the design tokens.

export const SERIES_COLORS = [
  'var(--brand-500)',
  'var(--accent-500)',
  'var(--violet-600)',
  'var(--brand-300)',
  'var(--green-500)',
  'var(--amber-500)',
  'var(--brand-700)',
  'var(--ink-400)',
];

export const STATUS_COLORS = {
  CNF: 'var(--green-500)',
  RAC: 'var(--amber-500)',
  WL: 'var(--red-500)',
  CAN: 'var(--ink-400)',
};

// Rounds an axis maximum up to a friendly 1 / 2 / 5 x 10^n step.
export function niceScale(max, ticks = 4) {
  if (!Number.isFinite(max) || max <= 0) return { max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
  const rough = max / ticks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalised = rough / magnitude;
  const step = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10) * magnitude;
  const top = Math.ceil(max / step) * step;
  return { max: top, step, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

export function linePath(points) {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
}

export function areaPath(points, baseline) {
  if (!points.length) return '';
  return `${linePath(points)} L${points[points.length - 1].x.toFixed(2)} ${baseline} L${points[0].x.toFixed(2)} ${baseline} Z`;
}

export function arcPath(cx, cy, radius, innerRadius, startAngle, endAngle) {
  const polar = (r, angle) => [cx + r * Math.cos(angle - Math.PI / 2), cy + r * Math.sin(angle - Math.PI / 2)];
  const [sx, sy] = polar(radius, startAngle);
  const [ex, ey] = polar(radius, endAngle);
  const [isx, isy] = polar(innerRadius, endAngle);
  const [iex, iey] = polar(innerRadius, startAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M${sx.toFixed(2)} ${sy.toFixed(2)}`,
    `A${radius} ${radius} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`,
    `L${isx.toFixed(2)} ${isy.toFixed(2)}`,
    `A${innerRadius} ${innerRadius} 0 ${large} 0 ${iex.toFixed(2)} ${iey.toFixed(2)}`,
    'Z',
  ].join(' ');
}

// Charts are images to assistive tech; the same numbers are also exposed as a
// real table so they can be read row by row.
export function DataTable({ id, caption, columns, rows }) {
  return (
    <table className="visually-hidden" id={id}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
