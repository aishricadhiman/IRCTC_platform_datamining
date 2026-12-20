import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { BASE_URL } from '../api/client';
import { listen } from './liveClient';

const streamUrl = (pnr) => `${BASE_URL}/live${pnr ? `?pnr=${encodeURIComponent(pnr)}` : ''}`;

// Calls onNotice for every live notice (see liveClient.js). With { pnr } the page
// also hears about that PNR, over a stream of its own.
export function useLiveNotices(onNotice, { pnr, enabled = true } = {}) {
  const handle = useEffectEvent((notice) => onNotice(notice));
  useEffect(() => {
    if (!enabled) return undefined;
    return listen(streamUrl(pnr), handle);
  }, [pnr, enabled]);
}

// 'connecting' | 'live' | 'reconnecting' | 'offline', for the main stream or a PNR's.
export function useLiveStatus(pnr) {
  const [status, setStatus] = useState('connecting');
  useEffect(() => listen(streamUrl(pnr), null, setStatus), [pnr]);
  return status;
}

const NOTHING = new Set();

// Keys of the items whose signature changed (or that are new) since the previous
// list, for a short highlight. The first list never highlights. With `armed` (a
// ref), only a list fetched after setting armed.current = true highlights, so
// paging or filtering doesn't light up every row.
export function useChangedKeys(items, keyOf, signatureOf = () => '', { armed, duration = 2600 } = {}) {
  const previous = useRef(null);
  const timer = useRef(null);
  const [changed, setChanged] = useState(NOTHING);

  useEffect(() => {
    if (!items) return;
    const next = new Map(items.map((item) => [keyOf(item), signatureOf(item)]));
    const before = previous.current;
    previous.current = next;
    const fire = !armed || armed.current;
    if (armed) armed.current = false;
    if (!before || !fire) return;
    const keys = [...next].filter(([key, signature]) => before.get(key) !== signature).map(([key]) => key);
    if (!keys.length) return;
    setChanged(new Set(keys));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setChanged(NOTHING), duration);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(timer.current), []);
  return changed;
}

// Runs `fn` once things go quiet for `wait` ms; for refetching after a burst of notices.
export function useDebouncedCallback(fn, wait = 600) {
  const timer = useRef(null);
  const run = useEffectEvent(() => fn());
  useEffect(() => () => clearTimeout(timer.current), []);
  return () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(run, wait);
  };
}
