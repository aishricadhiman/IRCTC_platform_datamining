import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, BriefcaseBusiness, CalendarDays, LayoutGrid, MapPin, Navigation } from 'lucide-react';
import { useBooking } from '../04-booking/BookingContext';
import { useLanguage } from '../../shared/context/LanguageContext';
import { useMeta } from '../../shared/context/MetaContext';
import { addDays, todayIst } from '../../shared/utils/format';
import StationInput from './StationInput';

const DEFAULT_FROM = { code: 'NDLS', name: 'NEW DELHI' };
const DEFAULT_TO = { code: 'MMCT', name: 'MUMBAI CENTRAL' };

export function buildSearchQuery({ from, to, date, classCode, quota, flexible }) {
  const params = new URLSearchParams({ from: from.code, fromName: from.name, to: to.code, toName: to.name, date, classCode, quota });
  if (flexible) params.set('flexible', 'true');
  return `/train-list?${params}`;
}

// Train search form. variant="hero" is the BOOK TICKET card on the home page,
// variant="bar" is the "Modify Search" band across the top of the train list.
export default function SearchForm({ variant = 'hero', initial }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { classes, quotas, rules } = useMeta();
  const { lastSearch, setLastSearch } = useBooking();
  const seed = initial ?? lastSearch ?? {};
  const today = todayIst();
  const maxDate = addDays(today, rules.advanceReservationDays);
  const bar = variant === 'bar';

  const [from, setFrom] = useState(seed.from ?? DEFAULT_FROM);
  const [to, setTo] = useState(seed.to ?? DEFAULT_TO);
  const [date, setDate] = useState(seed.date && seed.date >= today && seed.date <= maxDate ? seed.date : addDays(today, 1));
  const [classCode, setClassCode] = useState(seed.classCode ?? 'ALL');
  const [quota, setQuota] = useState(seed.quota ?? 'GN');
  const [flexible, setFlexible] = useState(Boolean(seed.flexible));
  const [disability, setDisability] = useState(false);
  const [railwayPass, setRailwayPass] = useState(false);
  const [errors, setErrors] = useState({});

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!from) next.from = t('Please select source station');
    if (!to) next.to = t('Please select destination station');
    if (from && to && from.code === to.code) next.to = t('Source and destination cannot be the same');
    if (!date) next.date = t('Please select journey date');
    else if (date < today) next.date = t('Journey date cannot be in the past');
    else if (date > maxDate) next.date = `Booking is open only for the next ${rules.advanceReservationDays} days`;
    setErrors(next);
    if (Object.keys(next).length) return;

    // "Show available trains only" lives in the result filters; keep it across a modified search.
    const availableOnly = Boolean(seed.availableOnly);
    const search = { from, to, date, classCode, quota, flexible, availableOnly };
    setLastSearch(search);
    navigate(`${buildSearchQuery(search)}${availableOnly ? '&availableOnly=true' : ''}`);
  };

  const stations = (
    <>
      <div className="search-from">
        <StationInput id={`${variant}-from`} label={t('From')} value={from} onChange={setFrom} error={errors.from} hideLabel={bar} placeholder={t('From')} icon={Navigation} />
      </div>
      <button type="button" className="swap-button" onClick={swap} aria-label="Swap source and destination">
        <ArrowRightLeft size={bar ? 15 : 16} />
      </button>
      <div className="search-to">
        <StationInput id={`${variant}-to`} label={t('To')} value={to} onChange={setTo} error={errors.to} hideLabel={bar} placeholder={t('To')} icon={MapPin} />
      </div>
    </>
  );

  const dateInput = (
    <div className="field search-date">
      <label className={bar ? 'visually-hidden' : 'field-label'} htmlFor={`${variant}-date`}>
        {t('DD/MM/YYYY')} *
      </label>
      <div className="input-group">
        <CalendarDays size={17} className="input-icon" aria-hidden="true" />
        <input
          id={`${variant}-date`}
          type="date"
          className="input"
          value={date}
          min={today}
          max={maxDate}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={Boolean(errors.date)}
        />
      </div>
      {errors.date && <span className="field-error">{errors.date}</span>}
    </div>
  );

  const classSelect = (
    <div className="field search-class">
      <label className="visually-hidden" htmlFor={`${variant}-class`}>
        {t('Class')}
      </label>
      <div className="input-group">
        <BriefcaseBusiness size={17} className="input-icon" aria-hidden="true" />
        <select id={`${variant}-class`} className="select" value={classCode} onChange={(e) => setClassCode(e.target.value)}>
          <option value="ALL">{t('All Classes')}</option>
          {classes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const quotaSelect = (
    <div className="field search-quota">
      <label className="visually-hidden" htmlFor={`${variant}-quota`}>
        {t('Quota')}
      </label>
      <div className="input-group">
        <LayoutGrid size={17} className="input-icon" aria-hidden="true" />
        <select id={`${variant}-quota`} className="select" value={quota} onChange={(e) => setQuota(e.target.value)}>
          {quotas.map((q) => (
            <option key={q.code} value={q.code}>
              {q.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const checks = (
    <div className={bar ? 'modify-search-checks' : 'book-ticket-checks'}>
      {bar ? null : (
        <label className="check">
          <input type="checkbox" checked={disability} onChange={(e) => setDisability(e.target.checked)} />
          {t('Person With Disability Concession')}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={flexible} onChange={(e) => setFlexible(e.target.checked)} />
        {t('Flexible With Date')}
      </label>
      {bar && (
        <label className="check">
          <input type="checkbox" checked={disability} onChange={(e) => setDisability(e.target.checked)} />
          {t('Person With Disability Concession')}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={railwayPass} onChange={(e) => setRailwayPass(e.target.checked)} />
        {t('Railway Pass Concession')}
      </label>
    </div>
  );

  const concessionNote = (disability || railwayPass) && (
    <p className="book-ticket-note">{t('Concession bookings need verification at the counter and are not part of this demo; fares shown are regular fares.')}</p>
  );

  if (bar) {
    return (
      <form className="modify-search" onSubmit={submit} noValidate aria-label={t('Modify Search')}>
        <div className="modify-search-row">
          {stations}
          {dateInput}
          {classSelect}
          {quotaSelect}
          <button type="submit" className="btn btn-primary modify-search-submit">
            {t('Modify Search')}
          </button>
        </div>
        {checks}
        {concessionNote}
      </form>
    );
  }

  return (
    <form className="book-ticket" onSubmit={submit} noValidate aria-labelledby="book-ticket-title">
      <div className="book-ticket-grid">
        {stations}
        {dateInput}
        {classSelect}
        {quotaSelect}
      </div>
      {checks}
      {concessionNote}
      <button type="submit" className="btn btn-primary book-ticket-submit">
        {t('Search Trains')}
      </button>
    </form>
  );
}
