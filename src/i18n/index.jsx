import { createContext, useContext, useState, useCallback } from 'react';
import tr from './tr';
import en from './en';

const translations = { tr, en };
const SUPPORTED_LOCALES = [
  { code: 'tr', label: 'Türkçe', flagCode: 'tr' },
  { code: 'en', label: 'English', flagCode: 'gb' },
];

const I18nContext = createContext();

export function I18nProvider({ children }) {
  const [locale, setLocale] = useState(() => localStorage.getItem('ui_locale') || 'tr');

  const changeLocale = useCallback((code) => {
    setLocale(code);
    localStorage.setItem('ui_locale', code);
  }, []);

  const t = useCallback((key, params) => {
    let str = translations[locale]?.[key] || translations.tr[key] || key;
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
      });
    }
    return str;
  }, [locale]);

  return (
    <I18nContext.Provider value={{ locale, changeLocale, t, locales: SUPPORTED_LOCALES }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
