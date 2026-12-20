import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { hi } from '../i18n/hi';

// Site language. English is the source text; Hindi strings live in src/i18n/hi.js and
// t('English text') returns the translation when one exists. The choice is kept in
// localStorage so it survives visits; the welcome alert asks again once per session.

const STORAGE_KEY = 'irctc.language';
const LanguageContext = createContext(null);

export const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिंदी' },
];

function readStored() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.some((l) => l.code === value) ? value : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => readStored() ?? 'en');

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((code) => {
    setLanguageState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const t = useCallback((text) => (language === 'hi' ? hi[text] ?? text : text), [language]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
