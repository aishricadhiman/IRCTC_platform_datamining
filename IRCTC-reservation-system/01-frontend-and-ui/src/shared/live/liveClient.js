// Live notices from the API: GET /api/live, Server-Sent Events
// (05-redis-and-service-sync/src/live.js). There is one EventSource per stream
// URL, shared by every component listening to it. It closes a moment after the
// last listener leaves, so moving between pages doesn't reconnect.
//
// Notices are { type, ... }: seats, announcements, train, pnr, activity.
// 'resync' is local: it follows a reconnect, when notices may have been missed,
// and means "refetch what you show".

const CLOSE_AFTER_MS = 1500;
const RETRY_AFTER_MS = 5000;
const streams = new Map();

let clockOffset = 0;

// The server's clock, estimated from the last hello. Running status counts down with it.
export const serverNow = () => Date.now() + clockOffset;

function setStatus(stream, status) {
  if (stream.status === status) return;
  stream.status = status;
  stream.statusListeners.forEach((listener) => listener(status));
}

function emit(stream, notice) {
  stream.listeners.forEach((listener) => {
    try {
      listener(notice);
    } catch (err) {
      console.error('[live] listener failed', err);
    }
  });
}

function connect(stream) {
  if (stream.closed) return;
  const source = new EventSource(stream.url);
  stream.source = source;
  setStatus(stream, stream.heard ? 'reconnecting' : 'connecting');

  source.onmessage = (message) => {
    let notice;
    try {
      notice = JSON.parse(message.data);
    } catch {
      return;
    }
    if (notice.type === 'hello') {
      clockOffset = Date.parse(notice.serverTime) - Date.now();
      if (stream.heard) emit(stream, { type: 'resync' });
      stream.heard = true;
      setStatus(stream, 'live');
      return;
    }
    emit(stream, notice);
  };

  source.onerror = () => {
    if (source.readyState !== EventSource.CLOSED) {
      setStatus(stream, 'reconnecting'); // the browser retries by itself
      return;
    }
    // Refused outright (an API without /api/live, a proxy error): try again later.
    setStatus(stream, 'offline');
    clearTimeout(stream.retryTimer);
    stream.retryTimer = setTimeout(() => connect(stream), RETRY_AFTER_MS);
  };
}

function close(stream) {
  stream.closed = true;
  clearTimeout(stream.retryTimer);
  stream.source?.close();
  streams.delete(stream.url);
}

// Starts listening to `url`; returns the function that stops. Either callback may be null.
export function listen(url, onNotice, onStatus) {
  if (typeof EventSource === 'undefined') {
    onStatus?.('offline');
    return () => {};
  }
  let stream = streams.get(url);
  if (!stream) {
    stream = { url, source: null, status: 'connecting', heard: false, closed: false, listeners: new Set(), statusListeners: new Set() };
    streams.set(url, stream);
    connect(stream);
  }
  clearTimeout(stream.closeTimer);
  if (onNotice) stream.listeners.add(onNotice);
  if (onStatus) {
    stream.statusListeners.add(onStatus);
    onStatus(stream.status);
  }
  return () => {
    stream.listeners.delete(onNotice);
    stream.statusListeners.delete(onStatus);
    if (!stream.listeners.size && !stream.statusListeners.size) {
      stream.closeTimer = setTimeout(() => close(stream), CLOSE_AFTER_MS);
    }
  };
}
