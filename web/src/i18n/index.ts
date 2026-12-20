import { createContext, useContext } from 'react';
import type { LanguageCode } from '../types/inspection';
import type { TranslationSchema } from './types';
import { vi } from './locales/vi';
import { en } from './locales/en';
import { ja } from './locales/ja';
import { ko } from './locales/ko';

export const TRANSLATIONS: Record<LanguageCode, TranslationSchema> = {
  vi,
  en,
  ja,
  ko,
};

export type FlagCode = 'VN' | 'US' | 'JP' | 'KR';

export const SUPPORTED_LANGUAGES: Array<{
  code: LanguageCode;
  name: string;
  short: string;
  flagCode: FlagCode;
}> = [
  { code: 'vi', name: vi.langName, short: vi.langShort, flagCode: 'VN' },
  { code: 'en', name: en.langName, short: en.langShort, flagCode: 'US' },
  { code: 'ja', name: ja.langName, short: ja.langShort, flagCode: 'JP' },
  { code: 'ko', name: ko.langName, short: ko.langShort, flagCode: 'KR' },
];

export function getTranslations(lang: LanguageCode): TranslationSchema {
  return TRANSLATIONS[lang] ?? vi;
}

export function formatText(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    return key in vars ? String(vars[key]) : match;
  });
}

export interface I18nContextValue {
  lang: LanguageCode;
  t: TranslationSchema;
  setLang: (lang: LanguageCode) => void;
}

export const I18nContext = createContext<I18nContextValue>({
  lang: 'vi',
  t: vi,
  setLang: () => {},
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
