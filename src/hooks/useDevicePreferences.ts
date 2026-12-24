import { useEffect, useRef, useState } from 'react';
import { STORAGE_KEY, safeLoadFromStorage, safeSaveToStorage } from '../utils/storage';
import { playIncomingUnitAlarm } from '../utils/alarmAudio';
import { recordAppError } from '../utils/errorLogger';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const detectInstalledPwa = (): boolean => {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ||
      window.matchMedia?.('(display-mode: minimal-ui)')?.matches ||
      nav.standalone === true
  );
};

export type VisualTheme = 'pastel' | 'light' | 'dark';

const loadInitialVisualTheme = (): VisualTheme => {
  const savedTheme = safeLoadFromStorage<VisualTheme | null>(
    `${STORAGE_KEY}_visualTheme`,
    null
  );
  if (savedTheme === 'pastel' || savedTheme === 'light' || savedTheme === 'dark') {
    return savedTheme;
  }
  const legacyDark = safeLoadFromStorage<boolean>(`${STORAGE_KEY}_darkMode`, false);
  return legacyDark ? 'dark' : 'pastel';
};

export const useDevicePreferences = () => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [visualTheme, setVisualTheme] = useState<VisualTheme>(() =>
    loadInitialVisualTheme()
  );
  const darkMode = visualTheme === 'dark';
  const [largeText, setLargeText] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_largeText`, false)
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_sidebarCollapsed`, false)
  );
  const [dockedBoardOpen, setDockedBoardOpen] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_dockedBoardOpen`, true)
  );
  const [alarmSoundEnabled, setAlarmSoundEnabled] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_alarm_sound`, true)
  );
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(() =>
    detectInstalledPwa()
  );
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);

  const alarmSoundEnabledRef = useRef<boolean>(alarmSoundEnabled);

  useEffect(() => {
    alarmSoundEnabledRef.current = alarmSoundEnabled;
  }, [alarmSoundEnabled]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark-campa', visualTheme === 'dark');
      document.documentElement.classList.toggle('pastel-campa', visualTheme === 'pastel');
      safeSaveToStorage(`${STORAGE_KEY}_visualTheme`, visualTheme);
      safeSaveToStorage(`${STORAGE_KEY}_darkMode`, visualTheme === 'dark');
    }
  }, [visualTheme]);

  const setDarkMode = (value: boolean | ((prev: boolean) => boolean)) => {
    setVisualTheme((prev) => {
      const prevDark = prev === 'dark';
      const nextDark = typeof value === 'function' ? value(prevDark) : value;
      return nextDark ? 'dark' : 'pastel';
    });
  };

  const cycleVisualTheme = () => {
    setVisualTheme((prev) => {
      if (prev === 'pastel') return 'dark';
      if (prev === 'dark') return 'light';
      return 'pastel';
    });
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('large-text-ui', largeText);
      safeSaveToStorage(`${STORAGE_KEY}_largeText`, largeText);
    }
  }, [largeText]);

  useEffect(() => {
    safeSaveToStorage(`${STORAGE_KEY}_sidebarCollapsed`, sidebarCollapsed);
  }, [sidebarCollapsed]);

  useEffect(() => {
    safeSaveToStorage(`${STORAGE_KEY}_dockedBoardOpen`, dockedBoardOpen);
  }, [dockedBoardOpen]);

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
    const handleBeforeInstallPrompt = (ev: Event) => {
      ev.preventDefault();
      setInstallPromptEvent(ev as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstallPromptEvent(null);
      setIsInstalledPwa(true);
    };
    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      setIsInstalledPwa(detectInstalledPwa());
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('error', handleWinError);
    window.addEventListener('unhandledrejection', handleUnhandled);
    window.addEventListener('ambufleet:sw-update', handleSwUpdate);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('error', handleWinError);
      window.removeEventListener('unhandledrejection', handleUnhandled);
      window.removeEventListener('ambufleet:sw-update', handleSwUpdate);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery?.removeEventListener?.('change', handleDisplayModeChange);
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

  const checkAndApplyAppUpdate = async (): Promise<void> => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);

    try {
      if (pwaUpdateAvailable) {
        applyPwaUpdate();
        window.setTimeout(() => window.location.reload(), 1500);
        return;
      }

      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          try {
            await reg.update();
          } catch {
            // Continuar aunque falle el chequeo de red puntual
          }

          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            window.setTimeout(() => window.location.reload(), 1500);
            return;
          }

          if (reg.installing) {
            const installing = reg.installing;
            await new Promise<void>((resolve) => {
              const timeout = window.setTimeout(resolve, 2500);
              installing.addEventListener('statechange', () => {
                if (installing.state === 'installed' || installing.state === 'redundant') {
                  window.clearTimeout(timeout);
                  resolve();
                }
              });
            });
            const freshWaiting = (
              await navigator.serviceWorker.getRegistration()
            )?.waiting;
            if (freshWaiting) {
              freshWaiting.postMessage({ type: 'SKIP_WAITING' });
              window.setTimeout(() => window.location.reload(), 1500);
              return;
            }
          }
        }
      }

      // Si hay conexión, limpiar únicamente la caché estática del shell PWA (nunca datos locales) y recargar
      if (navigator.onLine && 'caches' in window) {
        try {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith('ambu-lzflota-pwa-'))
              .map((k) => caches.delete(k))
          );
        } catch {
          // Ignorar si caches API no está disponible
        }
      }

      window.location.reload();
    } catch {
      setIsCheckingUpdate(false);
      window.location.reload();
    }
  };

  const installPwa = async (): Promise<boolean> => {
    if (!installPromptEvent) return false;
    try {
      await installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPromptEvent(null);
        setIsInstalledPwa(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isOnline,
    visualTheme,
    setVisualTheme,
    cycleVisualTheme,
    darkMode,
    setDarkMode,
    largeText,
    setLargeText,
    sidebarCollapsed,
    setSidebarCollapsed,
    dockedBoardOpen,
    setDockedBoardOpen,
    isInstalledPwa,
    canInstallPwa: Boolean(installPromptEvent),
    installPwa,
    alarmSoundEnabled,
    alarmSoundEnabledRef,
    toggleAlarmSound,
    pwaUpdateAvailable,
    isCheckingUpdate,
    dismissPwaUpdate: () => setPwaUpdateAvailable(false),
    applyPwaUpdate,
    checkAndApplyAppUpdate,
  };
};
