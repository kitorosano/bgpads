import { useEffect, useState } from 'react';
import type { TonalPadBankValidation } from '../../../types';
import { useAppConfig } from './useAppConfig';

let activeWatchPath: string | null = null;
let activeWatchCount = 0;

const acquireBankWatch = (directoryPath: string): void => {
  if (activeWatchPath === directoryPath) {
    activeWatchCount += 1;
    return;
  }

  activeWatchPath = directoryPath;
  activeWatchCount = 1;
  void window.api.watchTonalPadBank(directoryPath);
};

const releaseBankWatch = (directoryPath: string): void => {
  if (activeWatchPath !== directoryPath) return;

  activeWatchCount -= 1;
  if (activeWatchCount <= 0) {
    activeWatchPath = null;
    activeWatchCount = 0;
    void window.api.unwatchTonalPadBank();
  }
};

const isSameValidation = (
  previous: TonalPadBankValidation | null,
  next: TonalPadBankValidation
): boolean => {
  if (!previous) return false;
  if (previous.path !== next.path) return false;
  if (previous.availableKeys.length !== next.availableKeys.length) return false;
  if (previous.missingKeys.length !== next.missingKeys.length) return false;

  for (let i = 0; i < previous.availableKeys.length; i += 1) {
    if (previous.availableKeys[i] !== next.availableKeys[i]) return false;
  }

  for (let i = 0; i < previous.missingKeys.length; i += 1) {
    if (previous.missingKeys[i] !== next.missingKeys[i]) return false;
  }

  return true;
};

export const useTonalPadBank = () => {
  const { tonalPadBankPath, setTonalPadBankPath } = useAppConfig();

  const [validation, setValidation] = useState<TonalPadBankValidation | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  useEffect(() => {
    if (!tonalPadBankPath) {
      setValidation(null);
      setIsValidating(false);
      return;
    }

    let cancelled = false;
    let validating = false;

    // Avoid showing results from a previous bank while validating the new one.
    setValidation(null);
    setIsValidating(true);

    const applyValidation = (result: TonalPadBankValidation) => {
      if (cancelled || result.path !== tonalPadBankPath) return;

      setValidation((previous) => (isSameValidation(previous, result) ? previous : result));
      setIsValidating(false);
    };

    const validate = async () => {
      if (validating || cancelled) return;

      validating = true;

      try {
        const result = await window.api.validateTonalPadBank(tonalPadBankPath);
        applyValidation(result);
      } catch (error) {
        if (!cancelled) {
          console.error('[TonalPadBank] Validation failed:', error);
          setValidation(null);
        }
      } finally {
        validating = false;
        if (!cancelled) {
          setIsValidating(false);
        }
      }
    };

    void validate();

    acquireBankWatch(tonalPadBankPath);
    const unsubscribeChanged = window.api.onTonalPadBankChanged(applyValidation);

    const handleFocus = () => {
      void validate();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
      unsubscribeChanged();
      releaseBankWatch(tonalPadBankPath);
    };
  }, [tonalPadBankPath]);

  const selectBank = async () => {
    const result = await window.api.selectTonalPadBank();
    if (!result) return;

    setTonalPadBankPath(result.path);
  };

  return {
    tonalPadBankPath,
    validation,
    isConfigured: Boolean(tonalPadBankPath),
    isValidating,
    selectBank
  };
};
