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

export type VisualTheme =
  | 'pastel'
  | 'pastel-mint'
  | 'pastel-sand'
  | 'pastel-lavender'
  | 'light'
  | 'dark'
  | 'oled-cyan'
  | 'oled-emerald'
  | 'oled-purple'
  | 'oled-amber';

export interface VisualThemeOption {
  id: VisualTheme;
  label: string;
  shortLabel: string;
  group: 'pastel' | 'classic' | 'oled';
  bgSwatch: string;
  accentSwatch: string;
  themeColor: string;
  isDark: boolean;
}

export const VISUAL_THEME_OPTIONS: VisualThemeOption[] = [
  {
    id: 'pastel',
    label: 'Pastel Azul',
    shortLabel: 'Pastel',
    group: 'pastel',
    bgSwatch: '#e6eff5',
    accentSwatch: '#5584bc',
    themeColor: '#e6eff5',
    isDark: false,
  },
  {
    id: 'pastel-mint',
    label: 'Pastel Menta',
    shortLabel: 'Menta',
    group: 'pastel',
    bgSwatch: '#e1efe9',
    accentSwatch: '#3f8f7a',
    themeColor: '#e1efe9',
    isDark: false,
  },
  {
    id: 'pastel-sand',
    label: 'Pastel Arena',
    shortLabel: 'Arena',
    group: 'pastel',
    bgSwatch: '#eee6db',
    accentSwatch: '#b47b49',
    themeColor: '#eee6db',
    isDark: false,
  },
  {
    id: 'pastel-lavender',
    label: 'Pastel Lavanda',
    shortLabel: 'Lavanda',
    group: 'pastel',
    bgSwatch: '#ede9f7',
    accentSwatch: '#7868b8',
    themeColor: '#ede9f7',
    isDark: false,
  },
  {
    id: 'light',
    label: 'Día Claro',
    shortLabel: 'Día',
    group: 'classic',
    bgSwatch: '#f8fafc',
    accentSwatch: '#2563eb',
    themeColor: '#f8fafc',
    isDark: false,
  },
  {
    id: 'dark',
    label: 'Nocturno',
    shortLabel: 'Noche',
    group: 'classic',
    bgSwatch: '#0f172a',
    accentSwatch: '#3b82f6',
    themeColor: '#0b1120',
    isDark: true,
  },
  {
    id: 'oled-cyan',
    label: 'OLED Cian',
    shortLabel: 'OLED Cian',
    group: 'oled',
    bgSwatch: '#000000',
    accentSwatch: '#06b6d4',
    themeColor: '#000000',
    isDark: true,
  },
  {
    id: 'oled-emerald',
    label: 'OLED Esmeralda',
    shortLabel: 'OLED Verde',
    group: 'oled',
    bgSwatch: '#000000',
    accentSwatch: '#10b981',
    themeColor: '#000000',
    isDark: true,
  },
  {
    id: 'oled-purple',
    label: 'OLED Púrpura',
    shortLabel: 'OLED Violeta',
    group: 'oled',
    bgSwatch: '#000000',
    accentSwatch: '#a855f7',
    themeColor: '#000000',
    isDark: true,
  },
  {
    id: 'oled-amber',
    label: 'OLED Ámbar',
    shortLabel: 'OLED Ámbar',
    group: 'oled',
    bgSwatch: '#000000',
    accentSwatch: '#f59e0b',
    themeColor: '#000000',
    isDark: true,
  },
];

const VALID_THEME_IDS = new Set<VisualTheme>(
  VISUAL_THEME_OPTIONS.map((t) => t.id)
);

const ALL_THEME_CLASSES = [
  'dark-campa',
  'pastel-campa',
  'pastel-mint',
  'pastel-sand',
  'pastel-lavender',
  'oled-campa',
  'oled-cyan',
  'oled-emerald',
  'oled-purple',
  'oled-amber',
] as const;

export const getVisualThemeOption = (id: VisualTheme): VisualThemeOption =>
  VISUAL_THEME_OPTIONS.find((t) => t.id === id) || VISUAL_THEME_OPTIONS[0];

const loadInitialVisualTheme = (): VisualTheme => {
  const savedTheme = safeLoadFromStorage<VisualTheme | null>(
    `${STORAGE_KEY}_visualTheme`,
    null
  );
  if (savedTheme && VALID_THEME_IDS.has(savedTheme)) {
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
  const activeThemeOption = getVisualThemeOption(visualTheme);
  const darkMode = activeThemeOption.isDark;
  const [largeText, setLargeText] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_largeText`, false)
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_sidebarCollapsed`, false)
  );
  const [dockedBoardOpen, setDockedBoardOpen] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_dockedBoardOpen`, true)
  );
  const [desktopWindowsMode, setDesktopWindowsMode] = useState<boolean>(() =>
    safeLoadFromStorage<boolean>(`${STORAGE_KEY}_desktopWindowsMode`, false)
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
      const root = document.documentElement;
      root.classList.remove(...ALL_THEME_CLASSES);

      const option = getVisualThemeOption(visualTheme);
      if (option.group === 'pastel') {
        root.classList.add('pastel-campa');
        if (visualTheme !== 'pastel') {
          root.classList.add(visualTheme);
        }
      } else if (option.group === 'oled') {
        root.classList.add('dark-campa', 'oled-campa', visualTheme);
      } else if (visualTheme === 'dark') {
        root.classList.add('dark-campa');
      }

      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', option.themeColor);
      }

      safeSaveToStorage(`${STORAGE_KEY}_visualTheme`, visualTheme);
      safeSaveToStorage(`${STORAGE_KEY}_darkMode`, option.isDark);
    }
  }, [visualTheme]);

  const setDarkMode = (value: boolean | ((prev: boolean) => boolean)) => {
    setVisualTheme((prev) => {
      const prevDark = getVisualThemeOption(prev).isDark;
      const nextDark = typeof value === 'function' ? value(prevDark) : value;
      return nextDark ? 'oled-cyan' : 'pastel';
    });
  };

  const cycleVisualTheme = () => {
    setVisualTheme((prev) => {
      const idx = VISUAL_THEME_OPTIONS.findIndex((t) => t.id === prev);
      const next = VISUAL_THEME_OPTIONS[(idx + 1) % VISUAL_THEME_OPTIONS.length];
      return next.id;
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
    safeSaveToStorage(`${STORAGE_KEY}_desktopWindowsMode`, desktopWindowsMode);
  }, [desktopWindowsMode]);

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
    desktopWindowsMode,
    setDesktopWindowsMode,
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
