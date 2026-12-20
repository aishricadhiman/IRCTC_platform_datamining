import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page = 1, pageSize = 20, total = 0, totalPages = 1, onPage, onPageSize }) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <div className="cx-pagination">
      <p className="small muted" aria-live="polite">
        Showing <strong className="num">{first}</strong>–<strong className="num">{last}</strong> of{' '}
        <strong className="num">{total}</strong>
      </p>
      <div className="spacer" />
      {onPageSize && (
        <label className="cx-pagesize small muted">
          Rows
          <select className="select cx-select-sm" value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
            {[20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="cx-page-buttons">
        <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={15} aria-hidden="true" /> Prev
        </button>
        <span className="small mono cx-page-count">
          {page} / {totalPages || 1}
        </span>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={page >= (totalPages || 1)}
          onClick={() => onPage(page + 1)}
        >
          Next <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
