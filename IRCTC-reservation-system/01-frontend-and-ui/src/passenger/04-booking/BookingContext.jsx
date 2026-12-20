import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { loadSession, saveSession } from '../../shared/utils/storage';

// Holds the ticket being booked across Passenger Details → Review → Payment.
// Kept in sessionStorage so a page refresh does not lose the passengers entered.
//
// draft = {
//   train:  journey from the search results (number, name, stations, times, ...)
//   classCode, quota, date, availability, farePerAdult,
//   form:   passenger form values (passengers, infants, contact, preferences, ...)
//   quote:  server fare quote for the form values
// }

const DRAFT_KEY = 'irctc.bookingDraft';
const SEARCH_KEY = 'irctc.lastSearch';
const BookingContext = createContext(null);

export function BookingProvider({ children }) {
  const [draft, setDraft] = useState(() => loadSession(DRAFT_KEY, null));
  const [lastSearch, setLastSearch] = useState(() => loadSession(SEARCH_KEY, null));

  useEffect(() => saveSession(DRAFT_KEY, draft), [draft]);
  useEffect(() => saveSession(SEARCH_KEY, lastSearch), [lastSearch]);

  const startBooking = useCallback((selection) => setDraft({ ...selection, form: null, quote: null, startedAt: Date.now() }), []);
  const updateDraft = useCallback((patch) => setDraft((current) => (current ? { ...current, ...patch } : current)), []);
  const clearDraft = useCallback(() => setDraft(null), []);

  const value = useMemo(
    () => ({ draft, startBooking, updateDraft, clearDraft, lastSearch, setLastSearch }),
    [draft, startBooking, updateDraft, clearDraft, lastSearch],
  );
  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}

export const useBooking = () => useContext(BookingContext);
