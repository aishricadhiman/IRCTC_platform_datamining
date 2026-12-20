import { useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { TIME_SLOTS, TRAIN_TYPE_COLORS } from '../../shared/utils/constants';

const SLOT_NAMES = { night: 'Early Morning', morning: 'Morning', afternoon: 'Mid Day', evening: 'Night' };

// One collapsible block of the "Refine Results" panel: a grey title bar with
// Select All and a caret, then its options.
function Section({ title, onSelectAll, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="filter-section">
      <div className="filter-section-head">
        <h3>{title}</h3>
        {onSelectAll && (
          <button type="button" className="filter-select-all" onClick={onSelectAll}>
            Select All
          </button>
        )}
        <button
          type="button"
          className={`filter-collapse ${open ? '' : 'closed'}`}
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${title.toLowerCase()}`}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronUp size={15} />
        </button>
      </div>
      {open && <div className="filter-section-body">{children}</div>}
    </section>
  );
}

function CheckList({ options, selected, onToggle, columns = 1, swatches }) {
  return (
    <div className={`filter-checks ${columns === 2 ? 'two-col' : ''}`}>
      {options.map((option) => (
        <label key={option.value} className="check">
          <input type="checkbox" checked={selected.includes(option.value)} onChange={() => onToggle(option.value)} />
          {swatches && <span className="type-swatch" style={{ background: swatches[option.value] ?? 'transparent' }} aria-hidden="true" />}
          <span className="filter-option-label">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

function SlotGrid({ selected, onToggle }) {
  return (
    <div className="slot-grid">
      {TIME_SLOTS.map((slot) => (
        <button key={slot.id} type="button" className="slot-button" aria-pressed={selected.includes(slot.id)} onClick={() => onToggle(slot.id)}>
          <span>{slot.label}</span>
          <span>{SLOT_NAMES[slot.id]}</span>
        </button>
      ))}
    </div>
  );
}

export default function FilterPanel({ options, filters, onChange, onReset }) {
  const toggle = (key) => (value) => {
    const current = filters[key];
    onChange({ ...filters, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] });
  };
  // Select All ticks every option; pressing it again clears them (both show every train).
  const selectAll = (key, values) => () => onChange({ ...filters, [key]: filters[key].length === values.length ? [] : values });

  return (
    <aside className="filter-panel" aria-label="Refine results">
      <div className="filter-header">
        <h2>Refine Results</h2>
        <button type="button" className="filter-remove" onClick={onReset}>
          Remove Filter
        </button>
      </div>

      <label className="check available-toggle">
        <input type="checkbox" checked={filters.availableOnly} onChange={(e) => onChange({ ...filters, availableOnly: e.target.checked })} />
        Show Available Trains
      </label>

      {options.classes.length > 0 && (
        <Section title="JOURNEY CLASS" onSelectAll={selectAll('classes', options.classes.map((o) => o.value))}>
          <CheckList options={options.classes} selected={filters.classes} onToggle={toggle('classes')} columns={2} />
        </Section>
      )}
      {options.types.length > 0 && (
        <Section title="TRAIN TYPE" onSelectAll={selectAll('types', options.types.map((o) => o.value))}>
          <CheckList
            options={options.types.map((o) => ({ ...o, label: o.label.toUpperCase() }))}
            selected={filters.types}
            onToggle={toggle('types')}
            swatches={TRAIN_TYPE_COLORS}
          />
        </Section>
      )}
      <Section title="DEPARTURE TIME" onSelectAll={selectAll('departure', TIME_SLOTS.map((s) => s.id))}>
        <SlotGrid selected={filters.departure} onToggle={toggle('departure')} />
      </Section>
      <Section title="ARRIVAL TIME" onSelectAll={selectAll('arrival', TIME_SLOTS.map((s) => s.id))}>
        <SlotGrid selected={filters.arrival} onToggle={toggle('arrival')} />
      </Section>
    </aside>
  );
}
