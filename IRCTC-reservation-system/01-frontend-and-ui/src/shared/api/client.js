// Low-level HTTP client. Every backend call in the app goes through apiRequest,
// which adds the auth token, serialises JSON and normalises errors into ApiError.

export const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const TOKEN_KEY = 'irctc.authToken';

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable (private mode) - token lives only in memory */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details ?? [];
  }

  // Maps backend validation details ({ field, message }) to an object keyed by field path.
  fieldErrors() {
    return Object.fromEntries(this.details.filter((d) => d.field).map((d) => [d.field, d.message]));
  }
}

function buildUrl(path, query) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  });
  return url;
}

export async function apiRequest(path, { method = 'GET', body, query, signal, auth = true } = {}) {
  const token = auth ? tokenStore.get() : null;
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to connect to the server. Please check your internet connection or try again later.',
    });
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new ApiError({
      status: response.status,
      code: data?.error?.code ?? `HTTP_${response.status}`,
      message: data?.error?.message ?? `Request failed with status ${response.status}`,
      details: data?.error?.details,
    });
    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent('irctc:session-expired', { detail: error }));
    }
    throw error;
  }
  return data;
}
