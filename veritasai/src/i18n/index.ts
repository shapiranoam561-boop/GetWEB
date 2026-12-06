import { createContext, useContext } from 'react';
import en from './en';
import he from './he';

export type Lang = 'en' | 'he';
const dicts: Record<Lang, Record<string, string>> = { en, he };

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = dicts[lang][key] ?? en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replace(`{${k}}`, String(v));
  return s;
}

export const LangContext = createContext<{ lang: Lang; t: (k: string, p?: Record<string, string | number>) => string; setLang: (l: Lang) => void }>({
  lang: 'en', t: (k) => k, setLang: () => {},
});
export const useT = () => useContext(LangContext);
