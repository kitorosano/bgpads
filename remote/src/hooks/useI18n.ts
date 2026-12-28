import { useCallback } from 'react';
import { translations, type TranslationKey } from '../i18n';

const resolveLocale = (): keyof typeof translations => {
  if (typeof navigator === 'undefined') return 'en';
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
};

const activeLocale = resolveLocale();

export const useI18n = () => {
  const t = useCallback((key: TranslationKey): string => {
    return translations[activeLocale][key];
  }, []);

  return { t };
};
