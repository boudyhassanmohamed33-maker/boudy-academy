'use client';
import { createContext, useContext } from 'react';
import { pick } from '@/lib/i18n';

// The page language for browser-side parts (forms, buttons). Set once in the root layout.
const Ctx = createContext('en');
export function LangProvider({ lang, children }) {
  return <Ctx.Provider value={lang === 'ar' ? 'ar' : 'en'}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
export const useT = () => pick(useContext(Ctx));
