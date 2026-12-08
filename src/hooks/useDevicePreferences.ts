import { useEffect, useRef, useState } from 'react';
import { STORAGE_KEY, safeLoadFromStorage, safeSaveToStorage } from '../utils/storage';
import { playIncomingUnitAlarm } from '../utils/alarmAudio';
import { recordAppError } from '../utils/errorLogger';

export const useDevicePreferences = () => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_darkMode`, false)
  );
  const [largeText, setLargeText] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_largeText`, false)
  );
  const [alarmSoundEnabled, setAlarmSoundEnabled] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_alarm_sound`, true)
  );
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState<boolean>(false);

  const alarmSoundEnabledRef = useRef<boolean>(alarmSoundEnabled);

  useEffect(() => {
    alarmSoundEnabledRef.current = alarmSoundEnabled;
  }, [alarmSoundEnabled]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark-campa', darkMode);
      safeSaveToStorage(`${STORAGE_KEY}_darkMode`, darkMode);
    }
  }, [darkMode]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('large-text-ui', largeText);
      safeSaveToStorage(`${STORAGE_KEY}_largeText`, largeText);
    }
  }, [largeText]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleWinError = (ev: ErrorEvent) => {
      recordAppError('WindowError', ev.error || ev.message);
    };
    const handleUnhandled = (ev: PromiseRejectionEvent) => {
      recordAppError('UnhandledRejection', ev.reason);
    };
    const handleSwUpdate = () => setPwaUpdateAvailable(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('error', handleWinError);
    window.addEventListener('unhandledrejection', handleUnhandled);
    window.addEventListener('ambufleet:sw-update', handleSwUpdate);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('error', handleWinError);
      window.removeEventListener('unhandledrejection', handleUnhandled);
      window.removeEventListener('ambufleet:sw-update', handleSwUpdate);
    };
  }, []);

  const toggleAlarmSound = () => {
    setAlarmSoundEnabled((prev) => {
      const next = !prev;
      safeSaveToStorage(`${STORAGE_KEY}_alarm_sound`, next);
      if (next) {
        playIncomingUnitAlarm(false);
      }
      return next;
    });
  };

  const applyPwaUpdate = () => {
    window.dispatchEvent(new CustomEvent('ambufleet:sw-apply-update'));
    setPwaUpdateAvailable(false);
  };

  return {
    isOnline,
    darkMode,
    setDarkMode,
    largeText,
    setLargeText,
    alarmSoundEnabled,
    alarmSoundEnabledRef,
    toggleAlarmSound,
    pwaUpdateAvailable,
    dismissPwaUpdate: () => setPwaUpdateAvailable(false),
    applyPwaUpdate,
  };
};
