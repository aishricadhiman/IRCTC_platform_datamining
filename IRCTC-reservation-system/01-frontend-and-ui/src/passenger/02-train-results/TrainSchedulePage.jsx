import { useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, MapPinned, Search } from 'lucide-react';
import { trainsApi } from '../../shared/api/services';
import { Alert, LoadingBlock } from '../../shared/ui/Feedback';
import { ScheduleSummary, ScheduleTable } from './ScheduleTable';
import { useDebounce, useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';

export default function TrainSchedulePage() {
  useDocumentTitle('Train Schedule');
  const listId = useId();
  const [params, setParams] = useSearchParams();
  const trainNumber = params.get('train') ?? '';
  const [text, setText] = useState(trainNumber);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const query = useDebounce(text, 200);

  const schedule = useApi((signal) => trainsApi.schedule(trainNumber, signal), [trainNumber], { enabled: /^\d{5}$/.test(trainNumber) });

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setSuggestions([]);
      return undefined;
    }
    const controller = new AbortController();
    trainsApi
      .find(query.trim(), controller.signal)
      .then(({ trains }) => setSuggestions(trains))
      .catch(() => {});
    return () => controller.abort();
  }, [query, open]);

  const choose = (number) => {
    setOpen(false);
    setText(number);
    setParams({ train: number });
  };

  const submit = (event) => {
    event.preventDefault();
    const match = text.match(/\d{5}/);
    if (match) choose(match[0]);
    else if (suggestions[0]) choose(suggestions[0].trainNumber);
  };

  return (
    <div className="container page">
      <div className="page-header">
        <CalendarDays size={32} aria-hidden="true" />
        <div>
          <h1 className="page-title">Train Schedule</h1>
          <p className="page-subtitle">Route, stoppages, halt time and distance for any train.</p>
        </div>
      </div>

      <form className="card card-body schedule-form" onSubmit={submit} noValidate>
        <div className="field combobox">
          <label className="field-label" htmlFor="schedule-train">Train Number / Name</label>
          <div className="input-group">
            <Search size={18} className="input-icon" aria-hidden="true" />
            <input
              id="schedule-train"
              className="input"
              placeholder="e.g. 12951 or RAJDHANI"
              value={text}
              autoComplete="off"
              role="combobox"
              aria-expanded={open && suggestions.length > 0}
              aria-controls={listId}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onChange={(e) => {
                setText(e.target.value);
                setOpen(true);
              }}
            />
          </div>
          {open && suggestions.length > 0 && (
            <ul className="combobox-list" id={listId} role="listbox" onMouseDown={(e) => e.preventDefault()}>
              {suggestions.map((t) => (
                <li key={t.trainNumber} role="option" aria-selected="false" className="combobox-option" onClick={() => choose(t.trainNumber)}>
                  <span className="option-main">
                    {t.trainNumber} - {t.trainName}
                  </span>
                  <span className="option-sub">
                    {t.source.name} → {t.destination.name} · {t.trainTypeLabel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" className="btn btn-primary">
          Get Schedule
        </button>
      </form>

      {schedule.loading && <LoadingBlock label="Loading schedule..." />}
      {schedule.error && <Alert tone="error" onRetry={schedule.reload}>{schedule.error.message}</Alert>}
      {schedule.data && (
        <section className="card card-body stack">
          <Link className="pnr-track-link" to={`/train-running-status?train=${schedule.data.trainNumber}`}>
            <MapPinned size={16} aria-hidden="true" /> Where is this train now? Track it live
          </Link>
          <ScheduleSummary schedule={schedule.data} />
          <ScheduleTable schedule={schedule.data} />
        </section>
      )}
    </div>
  );
}
