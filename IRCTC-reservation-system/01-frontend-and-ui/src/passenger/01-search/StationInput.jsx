import { useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { stationsApi } from '../../shared/api/services';
import { useDebounce } from '../../shared/hooks/common';
import { stationLabel } from '../../shared/utils/format';

// Station autocomplete (combobox). `value` is a station object { code, name } or null.
export default function StationInput({ id, label, value, onChange, placeholder = 'Station name or code', error, hideLabel = false, icon: Icon = MapPin }) {
  const listId = useId();
  const inputRef = useRef(null);
  const [text, setText] = useState(stationLabel(value));
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const query = useDebounce(text, 180);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(stationLabel(value));
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    const q = query.includes(' - ') ? '' : query.trim();
    setLoading(true);
    stationsApi
      .search(q, controller.signal)
      .then(({ stations }) => {
        setOptions(stations);
        setActive(0);
      })
      .catch((err) => err.name !== 'AbortError' && setOptions([]))
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [query, open]);

  const choose = (station) => {
    onChange(station);
    setText(stationLabel(station));
    setOpen(false);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const onBlur = () => {
    setOpen(false);
    // Accept an exact code typed without picking from the list, otherwise restore the selection.
    const typed = text.trim().toUpperCase();
    const exact = options.find((s) => s.code === typed || stationLabel(s) === typed);
    if (exact) choose(exact);
    else setText(stationLabel(value));
  };

  return (
    <div className="field combobox">
      <label className={hideLabel ? 'visually-hidden' : 'field-label'} htmlFor={id}>
        {label}
      </label>
      <div className="input-group">
        <Icon size={17} className="input-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          className="input"
          value={text}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${options[active].code}` : undefined}
          aria-invalid={Boolean(error)}
          onFocus={(e) => {
            e.target.select();
            setOpen(true);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
        />
      </div>
      {open && (
        <ul className="combobox-list" id={listId} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {options.map((station, index) => (
            <li
              key={station.code}
              id={`${listId}-${station.code}`}
              role="option"
              aria-selected={index === active}
              className="combobox-option"
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(station)}
            >
              <span className="option-main">{stationLabel(station)}</span>
              <span className="option-sub">
                {station.city}
                {station.state ? `, ${station.state}` : ''}
              </span>
            </li>
          ))}
          {!loading && options.length === 0 && <li className="combobox-empty">No matching station found</li>}
        </ul>
      )}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
