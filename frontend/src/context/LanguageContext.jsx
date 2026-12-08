import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DICTIONARIES, LANGUAGES, LOCALES } from '../i18n/translations';

const STORAGE_KEY = 'uptime-monitor-language';
const DEFAULT_LANG = 'id';

export const LanguageContext = createContext({
  lang: DEFAULT_LANG,
  locale: LOCALES[DEFAULT_LANG],
  languages: LANGUAGES,
  setLang: () => {},
  toggleLang: () => {},
  t: (value) => value,
});

function readStoredLang() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && DICTIONARIES[stored] !== undefined) return stored;
  } catch {
    // localStorage bisa diblokir (mode privat) — abaikan dan pakai default.
  }
  return DEFAULT_LANG;
}

/** Interpolasi `{nama}` dan pemilihan bentuk jamak sederhana. */
function interpolate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    if (vars && Object.prototype.hasOwnProperty.call(vars, key)) {
      const value = vars[key];
      return value == null ? '' : String(value);
    }
    return match;
  });
}

function pluralValue(entry, vars) {
  if (!entry || typeof entry !== 'object') return entry;
  const firstNumber = Object.values(vars || {}).find((v) => typeof v === 'number');
  return firstNumber === 1 ? entry.one : entry.other;
}

/**
 * `t(source, vars?)`:
 *  - menerjemahkan teks Bahasa Indonesia (dipakai sebagai key) ke bahasa aktif;
 *  - mendukung interpolasi `{nama}`;
 *  - mendukung bentuk jamak bila nilainya objek `{ one, other }`;
 *  - jatuh kembali ke teks sumber bila key belum ada di kamus, sehingga tidak
 *    pernah ada key mentah yang bocor ke UI.
 */
function translate(lang, source, vars) {
  if (source == null) return '';
  if (typeof source !== 'string') return source;

  const dict = DICTIONARIES[lang];
  let entry = dict ? dict[source] : source;
  if (entry == null) entry = source;

  const resolved = pluralValue(entry, vars);
  return vars ? interpolate(String(resolved), vars) : String(resolved);
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readStoredLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // abaikan bila localStorage tidak tersedia
    }
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState((prev) => (next && DICTIONARIES[next] !== undefined ? next : prev));
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'id' ? 'en' : 'id'));
  }, []);

  const t = useCallback((source, vars) => translate(lang, source, vars), [lang]);

  const value = useMemo(
    () => ({ lang, locale: LOCALES[lang] || LOCALES[DEFAULT_LANG], languages: LANGUAGES, setLang, toggleLang, t }),
    [lang, setLang, toggleLang, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

/** `useT()` — ambil fungsi terjemahan saja, untuk komponen yang hanya butuh itu. */
export function useT() {
  return useContext(LanguageContext).t;
}
