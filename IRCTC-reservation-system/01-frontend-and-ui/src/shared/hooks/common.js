import { useCallback, useEffect, useState } from 'react';
import { authApi } from '../api/services';

export function useDebounce(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | IRCTC Next Generation eTicketing` : 'IRCTC Next Generation eTicketing System';
  }, [title]);
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

// Loads a captcha image from the backend and keeps the user's answer.
export function useCaptcha() {
  const [captcha, setCaptcha] = useState(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setText('');
    setError(null);
    try {
      setCaptcha(await authApi.captcha());
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    image: captcha?.image,
    text,
    setText,
    refresh,
    loading,
    error,
    payload: { captchaId: captcha?.captchaId, captchaText: text.trim() },
  };
}
