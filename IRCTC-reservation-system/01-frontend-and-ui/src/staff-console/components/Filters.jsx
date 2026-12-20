import { useEffect, useRef, useState } from 'react';
import { Funnel, Search, X } from 'lucide-react';

export function FilterBar({ children, onReset, activeCount = 0, trailing }) {
  return (
    <div className="cx-filterbar">
      <span className="cx-filterbar-icon" aria-hidden="true">
        <Funnel size={15} />
      </span>
      {children}
      <div className="spacer" />
      {trailing}
      {activeCount > 0 && (
        <button type="button" className="btn btn-link small cx-clear" onClick={onReset}>
          <X size={14} aria-hidden="true" /> Clear {activeCount} filter{activeCount > 1 ? 's' : ''}
        </button>
      )}
    </div>
  );
}

// Local-state search box that only pushes to the URL after a pause, so typing
// does not create a history entry per keystroke.
export function SearchFilter({ value, onChange, placeholder = 'Search', label = 'Search', width = 260, inputRef }) {
  const [term, setTerm] = useState(value ?? '');
  const mounted = useRef(false);

  useEffect(() => {
    setTerm(value ?? '');
  }, [value]);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return undefined;
    }
    const timer = setTimeout(() => {
      if ((term ?? '') !== (value ?? '')) onChange(term);
    }, 300);
    return () => clearTimeout(timer);
  }, [term]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cx-search-field" style={{ width }}>
      <Search size={15} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        className="cx-input"
        value={term}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event) => setTerm(event.target.value)}
      />
    </div>
  );
}

export function SelectFilter({ label, value, onChange, options, allLabel = 'All', width }) {
  return (
    <label className="cx-inline-field" style={width ? { width } : undefined}>
      <span className="cx-inline-label">{label}</span>
      <select className="select cx-select-sm" value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((option) => {
          const opt = typeof option === 'string' ? { value: option, label: option } : option;
          return (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export function SegmentedControl({ label, value, onChange, options }) {
  return (
    <div className="cx-segmented" role="group" aria-label={label}>
      {options.map((option) => {
        const opt = typeof option === 'string' ? { value: option, label: option } : option;
        return (
          <button
            key={opt.value}
            type="button"
            className={`cx-segment${value === opt.value ? ' is-active' : ''}`}
            aria-pressed={value === opt.value}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SummaryStrip({ items }) {
  return (
    <dl className="cx-summary-strip">
      {items.map((item) => (
        <div className="cx-summary-item" key={item.label}>
          <dt className="eyebrow">{item.label}</dt>
          <dd className={`mono${item.tone ? ` cx-summary-${item.tone}` : ''}`}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
