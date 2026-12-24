import React, { Suspense, lazy, useState, useEffect, useMemo, useRef } from 'react';
import {
  Ambulance,
  AmbulanceStatus,
  AuditLogEntry,
  BoardTask,
  ClosedReportRecord,
  DismissedAlertRecord,
  ExternalWorkshop,
  FleetChecklist,
  ManagerProfile,
  PreventiveSchedule,
  SharedBoardCategory,
  SharedBoardNotice,
  SparePart,
  StockMovement,
  StockMovementType,
  TirePosition,
  UserRole,
  VehicleDocument,
  WorkOrder,
  WorkOrderStatus,
} from './types';
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const SharedBoardView = lazy(() =>
  import('./components/SharedBoardView').then((m) => ({
    default: m.SharedBoardView,
  }))
);
const FleetView = lazy(() =>
  import('./components/FleetView').then((m) => ({ default: m.FleetView }))
);
const PreventiveView = lazy(() =>
  import('./components/PreventiveView').then((m) => ({
    default: m.PreventiveView,
  }))
);
const ChecklistView = lazy(() =>
  import('./components/ChecklistView').then((m) => ({
    default: m.ChecklistView,
  }))
);
const WorkOrdersView = lazy(() =>
  import('./components/WorkOrdersView').then((m) => ({
    default: m.WorkOrdersView,
  }))
);
const WorkshopsView = lazy(() =>
  import('./components/WorkshopsView').then((m) => ({
    default: m.WorkshopsView,
  }))
);
const PartsInventoryView = lazy(() =>
  import('./components/PartsInventoryView').then((m) => ({
    default: m.PartsInventoryView,
  }))
);
import {
  STORAGE_KEY,
  safeLoadFromStorage,
  safeSaveToStorage,
  getStorageUsageStats,
  getStorageUsageStatsAsync,
  saveAutoBackupSnapshot,
  loadAutoBackupSnapshotAsync,
  getCloudSyncConfig,
  saveCloudSyncConfig,
  formatBytes,
} from './utils/storage';
import {
  idbGet,
  requestPersistentStorage,
} from './utils/indexedDbStorage';
import {
  DEFAULT_FIREBASE_CONFIG,
  FleetCollectionKey,
  UnitBreakdownReport,
  pushFleetStateToFirebase,
  pullFleetStateFromFirebase,
  subscribeFleetRealtime,
  ensureFirebaseAuthSession,
  getFirebaseAuthDiagnostics,
  isFirebaseStaffAuthenticated,
  onFirebaseAuthChanged,
  signInFirebaseWithEmail,
  signOutFirebase,
  publishPublicPlates,
  subscribePendingUnitReports,
  markUnitReportImported,
  saveClosedReportToFirebase,
  subscribeClosedReports,
  saveVehicleDocFileToFirebase,
  fetchVehicleDocFileFromFirebase,
  uploadVehicleDocToStorage,
  saveSharedGeminiApiKeyToFirebase,
  subscribeSharedGeminiApiKey,
  saveSharedDriveConfigToFirebase,
  subscribeSharedDriveConfig,
  pullSharedManagerProfilesFromFirebase,
  saveSharedManagerProfilesToFirebase,
  subscribeSharedManagerProfiles,
} from './utils/firebaseSync';
import {
  formatActorLabel,
  getOwnerManager,
  identifyManagerByPin,
  loadActiveManagerId,
  loadLocalManagerProfiles,
  saveActiveManagerId,
  saveLocalManagerProfiles,
} from './utils/managerProfiles';
import { saveGeminiFreeKey } from './utils/aiAssistant';
const UnitReportView = lazy(() =>
  import('./components/UnitReportView').then((m) => ({
    default: m.UnitReportView,
  }))
);
import { addMonthsLocal, getLocalDateString } from './utils/dateUtils';
import { verifyLocalAccessPassword } from './utils/security';
import {
  checkAndNotifyCriticalExpiries,
  showLocalNotification,
} from './utils/notifications';
import {
  playIncomingUnitAlarm,
  vibrateMobileAlarm,
} from './utils/alarmAudio';
import { ensureAmbulanceDocuments } from './utils/expiryAlerts';
import {
  getDriveWebhookUrl,
  getDriveSecretToken,
  saveDriveWebhookUrl,
  saveDriveSecretToken,
  uploadToGoogleDrive,
  ensureUnitDriveFolder,
  openGoogleDriveFolder,
  appendClosedReportToGoogleSheet,
  fetchPendingUnitReportsFromDrive,
  markUnitReportImportedInDrive,
} from './utils/driveSync';
import {
  buildDriveMediaRef,
  cacheDriveMediaLocally,
  isDriveHardDriveConfigured,
  isDriveMediaRef,
  resolveDriveMediaSrc,
  uploadDataUrlToDriveHardDrive,
} from './utils/driveMedia';
import {
  loadPendingSyncKeys,
  savePendingSyncKeys,
  mergeCollectionBidirectionalWithStats,
  mergeCollectionById,
  filterActiveItems,
  compactTombstones,
  softDeleteById,
  softDeleteWhere,
  stampEntityUpdate,
} from './utils/syncMerge';
import {
  DeleteWorkOrderOptions,
  computeWorkOrderDeletionEffects,
} from './utils/workOrderDeletion';
import {
  appendWorkOrderTimelineEvent,
  buildReopenedWorkOrder,
} from './utils/workOrderEnhancements';
import { resolveChecklistItemsInPlace } from './utils/pizarraResolution';
import {
  VehicleMissingSummaryItem,
  createSharedBoardNotice,
  partitionAndSortSharedBoard,
  softDeleteSharedBoardNotice,
  toggleSharedBoardNoticeDone,
  toggleSharedBoardNoticePin,
  upsertVehicleMissingSummaryOnSharedBoard,
} from './utils/sharedBoard';
import {
  UnifiedAlert,
  filterActiveUnifiedAlerts,
  restoreAllDismissedAlertRecords,
  restoreDismissedAlertRecord,
  upsertDismissedAlertRecord,
  upsertDismissedAlertRecordsBulk,
} from './utils/alertCenter';
import { recordAppError } from './utils/errorLogger';
import {
  hydrateAmbulancesWithFullFleet,
  mergePreservingLocalDocFiles,
  hydrateWorkOrders,
  hydrateSpareParts,
  getNextWorkOrderCode,
} from './utils/fleetHydration';
import {
  VISUAL_THEME_OPTIONS,
  getVisualThemeOption,
  useDevicePreferences,
} from './hooks/useDevicePreferences';
import {
  LayoutDashboard,
  Truck,
  CalendarClock,
  Wrench,
  Building2,
  Package,
  Activity,
  Download,
  X,
  Wifi,
  WifiOff,
  AlertTriangle,
  UserCheck,
  LogOut,
  Menu,
  Sparkles,
  FileText,
  FolderOpen,
  LayoutGrid,
  Search,
  Bell,
  Type,
  HelpCircle,
  ShieldCheck,
  Volume2,
  VolumeX,
  MoreVertical,
  Crown,
  Users,
  KeyRound,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  RefreshCw,
  Palette,
  AppWindow,
  PictureInPicture2,
} from 'lucide-react';
const AiAssistantModal = lazy(() =>
  import('./components/AiAssistantModal').then((m) => ({
    default: m.AiAssistantModal,
  }))
);
const BreakdownReportModal = lazy(() =>
  import('./components/BreakdownReportModal').then((m) => ({
    default: m.BreakdownReportModal,
  }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({
    default: m.GlobalSearchModal,
  }))
);
import { AlertCenterModal, buildUnifiedAlerts } from './components/AlertCenterModal';
const AuditLogModal = lazy(() =>
  import('./components/AuditLogModal').then((m) => ({
    default: m.AuditLogModal,
  }))
);
const HelpAndOnboardingModal = lazy(() =>
  import('./components/HelpAndOnboardingModal').then((m) => ({
    default: m.HelpAndOnboardingModal,
  }))
);
import { PizarraView, PizarraTodoItem, collectUnitTodos } from './components/PizarraView';
import {
  PizarraPartDraft,
  appendItemsToWorkOrderDescription,
} from './utils/pizarraWorkOrderHelpers';
import { AiProposedAction } from './utils/aiCopilot';
import { LoginScreen } from './components/auth/LoginScreen';
const ManagerPinModal = lazy(() =>
  import('./components/modals/ManagerPinModal').then((m) => ({
    default: m.ManagerPinModal,
  }))
);
const ManagerTeamModal = lazy(() =>
  import('./components/modals/ManagerTeamModal').then((m) => ({
    default: m.ManagerTeamModal,
  }))
);
const BackupAndSyncModal = lazy(() =>
  import('./components/modals/BackupAndSyncModal').then((m) => ({
    default: m.BackupAndSyncModal,
  }))
);
const SyncDiagnosticsModal = lazy(() =>
  import('./components/modals/SyncDiagnosticsModal').then((m) => ({
    default: m.SyncDiagnosticsModal,
  }))
);
import { PwaUpdateBanner } from './components/modals/PwaUpdateBanner';
import {
  IncomingUnitAlertBanner,
  IncomingUnitAlertData,
} from './components/modals/IncomingUnitAlertBanner';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { DockedBoardPanel } from './components/layout/DockedBoardPanel';
import {
  DesktopWorkspace,
  DesktopWindowDefinition,
} from './components/layout/DesktopWorkspace';
import { FloatingBoardPip } from './components/layout/FloatingBoardPip';
import { DesktopWindowId } from './utils/desktopWindows';

type ActiveTab =
  | 'dashboard'
  | 'pizarra'
  | 'board'
  | 'fleet'
  | 'preventive'
  | 'checklist'
  | 'workorders'
  | 'workshops'
  | 'parts';

const AUTH_SESSION_KEY = `${STORAGE_KEY}_authenticated`;
const AUTH_MODE_KEY = `${STORAGE_KEY}_auth_mode`;
const HAD_LOCAL_WORK_KEY = `${STORAGE_KEY}_had_local_mode`;
const ALL_FLEET_COLLECTION_KEYS: FleetCollectionKey[] = [
  'ambulances',
  'workshops',
  'preventiveSchedules',
  'checklists',
  'workOrders',
  'spareParts',
  'stockMovements',
  'auditLogs',
  'sharedBoard',
  'dismissedAlerts',
];

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return (
        sessionStorage.getItem(AUTH_SESSION_KEY) === 'true' ||
        localStorage.getItem(AUTH_SESSION_KEY) === 'true'
      );
    } catch {
      return false;
    }
  });
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('pizarra');
  const [boardSearchFilter, setBoardSearchFilter] = useState<string>('');
  useEffect(() => {
    if (activeTab !== 'board' && boardSearchFilter) {
      setBoardSearchFilter('');
    }
  }, [activeTab, boardSearchFilter]);
  const [fleetSubTab, setFleetSubTab] = useState<'vehicles' | 'preventive'>('vehicles');
  const [ordersSubTab, setOrdersSubTab] = useState<'orders' | 'workshops'>('orders');
  const [currentRole, setCurrentRole] = useState<UserRole>(() =>
    safeLoadFromStorage<UserRole>(`${STORAGE_KEY}_role`, 'Operador')
  );
  const [managerProfiles, setManagerProfiles] = useState<ManagerProfile[]>(() =>
    loadLocalManagerProfiles()
  );
  const [activeManagerId, setActiveManagerId] = useState<string | null>(() =>
    loadActiveManagerId()
  );
  const activeManager = useMemo(() => {
    if (currentRole !== 'Encargado') return null;
    const found = managerProfiles.find(
      (m) => m.id === activeManagerId && m.active
    );
    return found || getOwnerManager(managerProfiles);
  }, [currentRole, managerProfiles, activeManagerId]);
  const activeActorLabel = useMemo(
    () => formatActorLabel(currentRole, activeManager),
    [currentRole, activeManager]
  );
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState(false);
  const [storageStats, setStorageStats] = useState(() => getStorageUsageStats());
  const [quotaAlert, setQuotaAlert] = useState<boolean>(false);
  const [cloudConfig, setCloudConfig] = useState(() => getCloudSyncConfig());
  const [firebaseStatusMsg, setFirebaseStatusMsg] = useState<string>('');
  const [isSyncingFirebase, setIsSyncingFirebase] = useState<boolean>(false);
  const [realtimeLive, setRealtimeLive] = useState<boolean>(false);
  const [qrSelectedAmbId, setQrSelectedAmbId] = useState<string | undefined>(undefined);
  const [focusedWorkOrderId, setFocusedWorkOrderId] = useState<string | undefined>(undefined);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [useFirebaseEmailLogin, setUseFirebaseEmailLogin] = useState<boolean>(true);
  const [firebaseEmail, setFirebaseEmail] = useState<string>('');
  const [firebaseUserEmail, setFirebaseUserEmail] = useState<string | null>(() => {
    const diag = getFirebaseAuthDiagnostics();
    return diag.signedIn && !diag.isAnonymous ? diag.email : null;
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [tabletBoardDrawerOpen, setTabletBoardDrawerOpen] = useState<boolean>(false);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [showBreakdownReportModal, setShowBreakdownReportModal] =
    useState<boolean>(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState<boolean>(false);
  const [showAlertCenter, setShowAlertCenter] = useState<boolean>(false);
  const [showAuditLog, setShowAuditLog] = useState<boolean>(false);
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  const [showToolsMenu, setShowToolsMenu] = useState<boolean>(false);
  const [showThemeMenu, setShowThemeMenu] = useState<boolean>(false);
  const [boardPipOpen, setBoardPipOpen] = useState<boolean>(false);
  const [windowFocusRequest, setWindowFocusRequest] = useState<{
    id: DesktopWindowId;
    seq: number;
  } | null>(null);
  const [isDesktopOrTablet, setIsDesktopOrTablet] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const {
    isOnline,
    visualTheme,
    setVisualTheme,
    largeText,
    setLargeText,
    sidebarCollapsed,
    setSidebarCollapsed,
    dockedBoardOpen,
    setDockedBoardOpen,
    desktopWindowsMode,
    setDesktopWindowsMode,
    isInstalledPwa,
    canInstallPwa,
    installPwa,
    alarmSoundEnabled,
    alarmSoundEnabledRef,
    toggleAlarmSound: handleToggleAlarmSound,
    pwaUpdateAvailable,
    isCheckingUpdate,
    dismissPwaUpdate,
    applyPwaUpdate,
    checkAndApplyAppUpdate,
  } = useDevicePreferences();
  const activeThemeOption = getVisualThemeOption(visualTheme);
  const isWindowsModeActive = desktopWindowsMode && isDesktopOrTablet;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktopOrTablet(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const mapTabToWindowId = (tab: ActiveTab): DesktopWindowId => {
    if (tab === 'preventive' || tab === 'fleet') return 'fleet';
    if (tab === 'workshops' || tab === 'workorders') return 'workorders';
    if (
      tab === 'pizarra' ||
      tab === 'board' ||
      tab === 'parts' ||
      tab === 'dashboard' ||
      tab === 'checklist'
    ) {
      return tab;
    }
    return 'pizarra';
  };

  const navigateOrFocusTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (isWindowsModeActive) {
      const winId = mapTabToWindowId(tab);
      setWindowFocusRequest((prev) => ({
        id: winId,
        seq: (prev?.seq || 0) + 1,
      }));
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [incomingUnitAlert, setIncomingUnitAlert] =
    useState<IncomingUnitAlertData | null>(null);
  const seenUnitReportIdsRef = useRef<Set<string>>(new Set());
  const [driveWebhookUrl, setDriveWebhookUrl] = useState<string>(() =>
    getDriveWebhookUrl()
  );
  const [isUnitReportMode, setIsUnitReportMode] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('modo') === 'parte';
    } catch {
      return false;
    }
  });
  const isApplyingRemoteRef = useRef<boolean>(false);
  const isIdbHydratedRef = useRef<boolean>(false);
  const hasHydratedRef = useRef<boolean>(false);
  const ambulancesRef = useRef<Ambulance[]>([]);
  const checklistsRef = useRef<FleetChecklist[]>([]);
  const [loginPinInput, setLoginPinInput] = useState<string>('');
  const [driveSecretToken, setDriveSecretToken] = useState<string>(() =>
    getDriveSecretToken()
  );
  const dirtyKeysRef = useRef<Set<FleetCollectionKey>>(
    new Set(loadPendingSyncKeys() as FleetCollectionKey[])
  );
  const [pendingSyncKeys, setPendingSyncKeys] = useState<FleetCollectionKey[]>(
    () => loadPendingSyncKeys() as FleetCollectionKey[]
  );
  const prevSyncSnapshotRef = useRef<{
    ambulances: Ambulance[];
    workshops: ExternalWorkshop[];
    preventiveSchedules: PreventiveSchedule[];
    checklists: FleetChecklist[];
    workOrders: WorkOrder[];
    spareParts: SparePart[];
    stockMovements: StockMovement[];
    auditLogs?: AuditLogEntry[];
    sharedBoard?: SharedBoardNotice[];
    dismissedAlerts?: DismissedAlertRecord[];
  } | null>(null);
  const [authFailedAttempts, setAuthFailedAttempts] = useState<number>(0);
  const [authLockUntil, setAuthLockUntil] = useState<number>(0);

  const [ambulances, setAmbulances] = useState<Ambulance[]>(() =>
    hydrateAmbulancesWithFullFleet(
      safeLoadFromStorage(`${STORAGE_KEY}_ambulances`, [])
    )
  );
  const activeAmbulances = useMemo(
    () => filterActiveItems(ambulances),
    [ambulances]
  );

  const [workshops, setWorkshops] = useState<ExternalWorkshop[]>(() =>
    safeLoadFromStorage(`${STORAGE_KEY}_workshops`, [])
  );
  const activeWorkshops = useMemo(
    () => filterActiveItems(workshops),
    [workshops]
  );

  const [preventiveSchedules, setPreventiveSchedules] = useState<
    PreventiveSchedule[]
  >(() => safeLoadFromStorage(`${STORAGE_KEY}_preventive`, []));
  const activePreventiveSchedules = useMemo(
    () => filterActiveItems(preventiveSchedules),
    [preventiveSchedules]
  );

  const [checklists, setChecklists] = useState<FleetChecklist[]>(() =>
    safeLoadFromStorage(`${STORAGE_KEY}_checklists`, [])
  );
  const activeChecklists = useMemo(
    () => filterActiveItems(checklists),
    [checklists]
  );

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>(() =>
    hydrateWorkOrders(safeLoadFromStorage(`${STORAGE_KEY}_workorders`, []))
  );

  const activeWorkOrders = useMemo(
    () => filterActiveItems(workOrders),
    [workOrders]
  );

  const [spareParts, setSpareParts] = useState<SparePart[]>(() =>
    hydrateSpareParts(safeLoadFromStorage(`${STORAGE_KEY}_parts`, []))
  );
  const activeSpareParts = useMemo(
    () => filterActiveItems(spareParts),
    [spareParts]
  );

  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() =>
    safeLoadFromStorage(`${STORAGE_KEY}_movements`, [])
  );

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    safeLoadFromStorage<AuditLogEntry[]>(`${STORAGE_KEY}_audit`, [])
  );

  const [sharedBoard, setSharedBoard] = useState<SharedBoardNotice[]>(() =>
    safeLoadFromStorage<SharedBoardNotice[]>(`${STORAGE_KEY}_shared_board`, [])
  );

  const [dismissedAlerts, setDismissedAlerts] = useState<DismissedAlertRecord[]>(
    () =>
      safeLoadFromStorage<DismissedAlertRecord[]>(
        `${STORAGE_KEY}_dismissed_alerts`,
        []
      )
  );

  const { pending: pendingBoardNotices } = useMemo(
    () => partitionAndSortSharedBoard(sharedBoard),
    [sharedBoard]
  );
  const sharedBoardPendingCount = pendingBoardNotices.length;
  const sharedBoardHasUrgent = useMemo(
    () => pendingBoardNotices.some((n) => n.urgent),
    [pendingBoardNotices]
  );

  const logAudit = (action: string, target: string, details?: string) => {
    const actorTag =
      currentRole === 'Encargado' && activeManager
        ? `[${activeManager.name}]`
        : '';
    const enrichedDetails = actorTag
      ? details
        ? `${actorTag} ${details}`
        : actorTag
      : details || '';
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      role: currentRole,
      action,
      target,
      details: enrichedDetails,
    };
    setAuditLogs((prev) => [entry, ...prev].slice(0, 400));
  };

  const handleSaveManagerProfiles = async (
    nextProfiles: ManagerProfile[],
    auditDetail: string
  ): Promise<{ syncedToCloud: boolean; error?: string }> => {
    setManagerProfiles(nextProfiles);
    saveLocalManagerProfiles(nextProfiles);
    logAudit('Equipo y PINs', activeActorLabel, auditDetail);

    if (cloudConfig.enabled && isOnline) {
      const pid =
        cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
      const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
      const res = await saveSharedManagerProfilesToFirebase(
        nextProfiles,
        activeActorLabel,
        pid,
        key
      );
      if (res.ok) {
        return { syncedToCloud: true };
      }
      return { syncedToCloud: false, error: res.error };
    }
    return { syncedToCloud: false };
  };

  const [closedReports, setClosedReports] = useState<ClosedReportRecord[]>(() =>
    safeLoadFromStorage(`${STORAGE_KEY}_closed_reports`, [])
  );

  // Deep link desde etiquetas QR (?amb=AMB-01)
  useEffect(() => {
    if (!isAuthenticated) return;
    const applyQrParam = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const ambCode = params.get('amb');
        if (ambCode) {
          const found = ambulances.find(
            (a) => a.code.toLowerCase() === ambCode.trim().toLowerCase()
          );
          if (found) {
            setQrSelectedAmbId(found.id);
            setActiveTab('fleet');
          }
        }
      } catch {
        // ignorar
      }
    };
    applyQrParam();
    window.addEventListener('popstate', applyQrParam);
    return () => window.removeEventListener('popstate', applyQrParam);
  }, [isAuthenticated, ambulances]);

  // Notificación diaria PWA si existen vencimientos críticos (<=15d, <=7d o vencidos)
  useEffect(() => {
    if (!isAuthenticated) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      checkAndNotifyCriticalExpiries(activeAmbulances, false);
    }
  }, [isAuthenticated, activeAmbulances]);

  // Suscripción en tiempo real a Firestore (onSnapshot)
  useEffect(() => {
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) {
      setRealtimeLive(false);
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let unsubscribeAiConfig: (() => void) | undefined;
    let unsubscribeDriveConfig: (() => void) | undefined;
    let unsubscribeStaffProfiles: (() => void) | undefined;
    let cancelled = false;

    const startRealtime = async () => {
      const pid =
        cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
      const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
      await ensureFirebaseAuthSession(pid, key);
      if (cancelled) return;

      unsubscribeAiConfig = subscribeSharedGeminiApiKey(
        (remoteGeminiKey) => {
          saveGeminiFreeKey(remoteGeminiKey);
        },
        pid,
        key
      );

      unsubscribeDriveConfig = subscribeSharedDriveConfig(
        (remoteDriveCfg) => {
          if (remoteDriveCfg.webhookUrl) {
            saveDriveWebhookUrl(remoteDriveCfg.webhookUrl);
            setDriveWebhookUrl(remoteDriveCfg.webhookUrl);
          }
          if (remoteDriveCfg.secretToken) {
            saveDriveSecretToken(remoteDriveCfg.secretToken);
            setDriveSecretToken(remoteDriveCfg.secretToken);
          }
        },
        pid,
        key
      );

      unsubscribeStaffProfiles = subscribeSharedManagerProfiles(
        (remoteProfiles) => {
          setManagerProfiles(remoteProfiles);
          saveLocalManagerProfiles(remoteProfiles);
        },
        pid,
        key
      );

      unsubscribe = subscribeFleetRealtime(
        (partial, updatedAt) => {
          isApplyingRemoteRef.current = true;
          if (partial.ambulances) {
            const merged = mergeCollectionById(
              ambulancesRef.current,
              hydrateAmbulancesWithFullFleet(partial.ambulances as Ambulance[]),
              dirtyKeysRef.current.has('ambulances')
            );
            setAmbulances(mergePreservingLocalDocFiles(merged, ambulancesRef.current));
          }
          if (partial.workshops) {
            setWorkshops((prev) =>
              mergeCollectionById(
                prev,
                partial.workshops as ExternalWorkshop[],
                dirtyKeysRef.current.has('workshops')
              )
            );
          }
          if (partial.preventiveSchedules) {
            setPreventiveSchedules((prev) =>
              mergeCollectionById(
                prev,
                partial.preventiveSchedules as PreventiveSchedule[],
                dirtyKeysRef.current.has('preventiveSchedules')
              )
            );
          }
          if (partial.checklists) {
            setChecklists((prev) =>
              mergeCollectionById(
                prev,
                partial.checklists as FleetChecklist[],
                dirtyKeysRef.current.has('checklists')
              )
            );
          }
          if (partial.workOrders) {
            setWorkOrders((prev) =>
              mergeCollectionById(
                prev,
                hydrateWorkOrders(partial.workOrders as WorkOrder[]),
                dirtyKeysRef.current.has('workOrders')
              )
            );
          }
          if (partial.spareParts) {
            setSpareParts((prev) =>
              mergeCollectionById(
                prev,
                hydrateSpareParts(partial.spareParts as SparePart[]),
                dirtyKeysRef.current.has('spareParts')
              )
            );
          }
          if (partial.stockMovements) {
            setStockMovements((prev) =>
              mergeCollectionById(
                prev,
                partial.stockMovements as StockMovement[],
                dirtyKeysRef.current.has('stockMovements')
              )
            );
          }
          if (partial.auditLogs) {
            setAuditLogs((prev) =>
              mergeCollectionById(
                prev,
                partial.auditLogs as AuditLogEntry[],
                dirtyKeysRef.current.has('auditLogs')
              )
            );
          }
          if (partial.sharedBoard) {
            setSharedBoard((prev) =>
              mergeCollectionById(
                prev,
                partial.sharedBoard as SharedBoardNotice[],
                dirtyKeysRef.current.has('sharedBoard')
              )
            );
          }
          if (partial.dismissedAlerts) {
            setDismissedAlerts((prev) =>
              mergeCollectionById(
                prev,
                partial.dismissedAlerts as DismissedAlertRecord[],
                dirtyKeysRef.current.has('dismissedAlerts')
              )
            );
          }
          setRealtimeLive(true);
          setFirebaseStatusMsg(
            `🔄 Cambio remoto sincronizado (${new Date(updatedAt).toLocaleTimeString('es-ES')})`
          );
        },
        (err) => {
          setRealtimeLive(false);
          setFirebaseStatusMsg(`⚠️ Sync en tiempo real: ${err}`);
        },
        pid,
        key
      );
      setRealtimeLive(true);
    };

    startRealtime();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
      if (unsubscribeAiConfig) unsubscribeAiConfig();
      if (unsubscribeDriveConfig) unsubscribeDriveConfig();
      if (unsubscribeStaffProfiles) unsubscribeStaffProfiles();
    };
  }, [
    isAuthenticated,
    cloudConfig.enabled,
    cloudConfig.firebaseProjectId,
    cloudConfig.firebaseApiKey,
    isOnline,
    firebaseUserEmail,
  ]);

  // Escuchar partes rápidos enviados desde los móviles de las unidades (por matrícula)
  useEffect(() => {
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) return;
    const pid =
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;

    const handleIncomingUnitReports = (
      reports: UnitBreakdownReport[],
      fromDrive = false
    ) => {
      const existingIds = new Set(checklistsRef.current.map((c) => c.id));
      const incoming: FleetChecklist[] = [];
      const alreadyImportedIds: string[] = [];
      const mileageUpdates = new Map<string, number>();
      const newlyCreatedAmbs: Ambulance[] = [];

      const findOrCreateAmbulanceForReport = (
        rep: UnitBreakdownReport
      ): Ambulance => {
        const pool = [...ambulancesRef.current, ...newlyCreatedAmbs];
        const normRepPlate = rep.plate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        const normRepCode = (rep.ambulanceCode || '')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toUpperCase();

        const found =
          pool.find((a) => a.id === rep.ambulanceId) ||
          pool.find(
            (a) =>
              a.plate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() ===
              normRepPlate
          ) ||
          (normRepCode
            ? pool.find(
                (a) =>
                  a.code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() ===
                  normRepCode
              )
            : undefined);

        if (found) return found;

        const cleanPlate = rep.plate.trim().toUpperCase() || 'SIN-MATRÍCULA';
        const todayStr = getLocalDateString();
        const nextYearStr = addMonthsLocal(todayStr, 12);
        const autoBase: Ambulance = {
          id: `amb-auto-${normRepPlate || Date.now()}`,
          code: rep.ambulanceCode?.trim().toUpperCase() || cleanPlate,
          plate: cleanPlate,
          brand: 'Unidad',
          model: 'Alta automática desde parte',
          year: new Date().getFullYear(),
          vin: '',
          fuelType: 'Diésel',
          notes: 'Alta automática desde parte rápido.',
          type: 'SVB (Soporte Vital Básico)',
          baseLocation: 'Pendiente de asignar',
          status:
            rep.urgency === 'Inmovilización Inmediata'
              ? 'Fuera de servicio'
              : 'Disponible',
          mileage: rep.mileage || 0,
          lastServiceMileage: rep.mileage || 0,
          lastServiceDate: todayStr,
          itvExpiry: nextYearStr,
          sanitaryCertExpiry: nextYearStr,
          insuranceExpiry: nextYearStr,
          onboardParts: [],
        };
        const autoAmb: Ambulance = {
          ...autoBase,
          documents: ensureAmbulanceDocuments(autoBase),
        };
        newlyCreatedAmbs.push(autoAmb);
        return autoAmb;
      };

      const freshReports = reports.filter(
        (r) => !seenUnitReportIdsRef.current.has(r.id)
      );
      if (freshReports.length > 0) {
        freshReports.forEach((r) => seenUnitReportIdsRef.current.add(r.id));
        const first = freshReports[0];
        const isUrgent =
          first.urgency === 'Inmovilización Inmediata' ||
          first.urgency === 'Prioritaria';
        if (alarmSoundEnabledRef.current) {
          playIncomingUnitAlarm(isUrgent);
        }
        vibrateMobileAlarm(isUrgent);
        const matchedForAlert = findOrCreateAmbulanceForReport(first);
        setIncomingUnitAlert({
          plate: first.plate,
          code: matchedForAlert.code,
          urgency: first.urgency,
          description: first.description,
          reporterName: first.reporterName,
          ambulanceId: matchedForAlert.id,
          count: freshReports.length,
        });
        void showLocalNotification(
          `🚨 Nuevo parte de ${matchedForAlert.code} (${first.urgency})`,
          `${first.reporterName}: ${first.description}`,
          `unit-report-${first.id}`
        );
      }

      for (const rep of reports) {
        if (existingIds.has(rep.id)) {
          alreadyImportedIds.push(rep.id);
          continue;
        }
        const matchedAmb = findOrCreateAmbulanceForReport(rep);

        if (rep.mileage > matchedAmb.mileage) {
          const prevMax = mileageUpdates.get(matchedAmb.id) || matchedAmb.mileage;
          if (rep.mileage > prevMax) {
            mileageUpdates.set(matchedAmb.id, rep.mileage);
          }
        }

        const isDotacion = rep.reportType === 'dotacion';
        incoming.push({
          id: rep.id,
          ambulanceId: matchedAmb.id,
          date: rep.date || getLocalDateString(),
          inspectorName: `${rep.reporterName} (Unidad ${rep.plate})`,
          mileageAtInspection: rep.mileage || matchedAmb.mileage || 0,
          overallUrgency: rep.urgency,
          items: [
            {
              id: `unit-item-${rep.id}`,
              section: isDotacion
                ? 'Célula Sanitaria y Camilla'
                : 'Motor y Niveles',
              label: isDotacion
                ? `Problema de dotación reportado (${rep.plate})`
                : `Avería reportada desde unidad (${rep.plate})`,
              status: 'Avería',
              comment: rep.description,
            },
          ],
          missingParts: isDotacion
            ? [
                {
                  partId: `unit-dot-${rep.id}`,
                  partName: rep.description,
                  missingQty: 1,
                  actionRequired: 'Reponer en vehículo',
                },
              ]
            : [],
          generalObservations: isDotacion
            ? `[DOTACIÓN UNIDAD • ${rep.plate}] ${rep.description}`
            : `[PARTE UNIDAD • ${rep.plate}] ${rep.description}`,
          workshopStatus: 'Pendiente de Asignar Taller',
          photos: rep.photos || [],
        });
      }

      const nowIso = new Date().toISOString();
      const baseAmbs =
        newlyCreatedAmbs.length > 0
          ? [...ambulancesRef.current, ...newlyCreatedAmbs.map((a) => stampEntityUpdate(a, nowIso))]
          : ambulancesRef.current;

      const updatedAmbs =
        mileageUpdates.size > 0
          ? baseAmbs.map((a) => {
              const nextKm = mileageUpdates.get(a.id);
              return nextKm && nextKm > a.mileage
                ? stampEntityUpdate({ ...a, mileage: nextKm }, nowIso)
                : a;
            })
          : baseAmbs;

      if (newlyCreatedAmbs.length > 0 || mileageUpdates.size > 0) {
        ambulancesRef.current = updatedAmbs;
        setAmbulances(updatedAmbs);
      }

      for (const id of alreadyImportedIds) {
        if (fromDrive) void markUnitReportImportedInDrive(id);
        else void markUnitReportImported(id, pid, key);
      }

      if (incoming.length === 0) return;

      const stampedIncoming = incoming.map((inc) => stampEntityUpdate(inc, nowIso));
      const nextChecklists = [
        ...stampedIncoming,
        ...checklistsRef.current.filter(
          (c) => !stampedIncoming.some((inc) => inc.id === c.id)
        ),
      ];
      checklistsRef.current = nextChecklists;
      setChecklists(nextChecklists);

      setAuditLogs((prev) =>
        [
          ...stampedIncoming.map((inc) => ({
            id: `audit-${Date.now()}-${inc.id}`,
            timestamp: nowIso,
            updatedAt: nowIso,
            role: currentRole,
            action: 'Parte rápido recibido',
            target: inc.inspectorName,
            details: inc.generalObservations,
          })),
          ...prev,
        ].slice(0, 400)
      );

      setFirebaseStatusMsg(
        `🚨 Recibido(s) ${stampedIncoming.length} parte(s) de avería desde unidad.`
      );

      // Persistir checklists (y unidades nuevas/km actualizados) en Firebase y marcar imported SOLO tras confirmar res.ok
      const keysToSyncNow: FleetCollectionKey[] =
        newlyCreatedAmbs.length > 0 || mileageUpdates.size > 0
          ? ['ambulances', 'checklists']
          : ['checklists'];
      const latestSnap = prevSyncSnapshotRef.current;
      void pushFleetStateToFirebase(
        {
          updatedAt: nowIso,
          updatedByRole: currentRole,
          ambulances: updatedAmbs,
          workshops: latestSnap?.workshops ?? workshops,
          preventiveSchedules: latestSnap?.preventiveSchedules ?? preventiveSchedules,
          checklists: nextChecklists,
          workOrders: latestSnap?.workOrders ?? workOrders,
          spareParts: latestSnap?.spareParts ?? spareParts,
          stockMovements: latestSnap?.stockMovements ?? stockMovements,
          auditLogs: latestSnap?.auditLogs ?? auditLogs,
        },
        pid,
        key,
        keysToSyncNow
      ).then((res) => {
        if (res.ok) {
          for (const inc of stampedIncoming) {
            if (fromDrive) void markUnitReportImportedInDrive(inc.id);
            else void markUnitReportImported(inc.id, pid, key);
          }
        } else {
          keysToSyncNow.forEach((k) => dirtyKeysRef.current.add(k));
          const pending = Array.from(dirtyKeysRef.current);
          savePendingSyncKeys(pending);
          setPendingSyncKeys(pending);
          recordAppError(
            'IncomingUnitReportSync',
            res.error || 'No se pudo persistir el parte entrante en Firebase'
          );
        }
      });
    };

    let unsubReports: (() => void) | undefined;
    let cancelled = false;
    void ensureFirebaseAuthSession(pid, key).then(() => {
      if (cancelled) return;
      unsubReports = subscribePendingUnitReports(
        (reports: UnitBreakdownReport[]) => handleIncomingUnitReports(reports, false),
        pid,
        key
      );
    });

    const checkDriveReports = () => {
      void fetchPendingUnitReportsFromDrive().then((driveReps) => {
        if (driveReps.length > 0) {
          handleIncomingUnitReports(driveReps, true);
        }
      });
    };
    checkDriveReports();
    const driveInterval = window.setInterval(checkDriveReports, 60000);

    return () => {
      cancelled = true;
      if (unsubReports) unsubReports();
      window.clearInterval(driveInterval);
    };
  }, [isAuthenticated, cloudConfig.enabled, cloudConfig.firebaseProjectId, cloudConfig.firebaseApiKey, isOnline]);

  // Suscripción en tiempo real a la base de datos de partes cerrados (ambufleet_closed_reports)
  useEffect(() => {
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) return;
    const pid =
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;

    const unsubClosed = subscribeClosedReports(
      (remoteRecords) => {
        setClosedReports((prev) => {
          const merged = new Map<string, ClosedReportRecord>();
          prev.forEach((r) => merged.set(r.id, r));
          remoteRecords.forEach((r) => merged.set(r.id, r as ClosedReportRecord));
          const list = Array.from(merged.values()).sort((a, b) =>
            b.closedAtIso > a.closedAtIso ? 1 : -1
          );
          safeSaveToStorage(`${STORAGE_KEY}_closed_reports`, list);
          return list;
        });
      },
      pid,
      key
    );

    return () => unsubClosed();
  }, [isAuthenticated, cloudConfig.enabled, cloudConfig.firebaseProjectId, cloudConfig.firebaseApiKey, isOnline]);

  // Publicar catálogo mínimo de matrículas con debounce para evitar escrituras redundantes
  useEffect(() => {
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) return;
    const pid =
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    const timer = window.setTimeout(() => {
      publishPublicPlates(
        activeAmbulances.map((a) => ({
          id: a.id,
          code: a.code,
          plate: a.plate,
          brand: a.brand,
          model: a.model,
          mileage: a.mileage,
        })),
        pid,
        key
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, cloudConfig.enabled, cloudConfig.firebaseProjectId, cloudConfig.firebaseApiKey, isOnline, activeAmbulances]);

  // Mantener refs sincronizadas para closures de suscripciones en tiempo real
  useEffect(() => {
    ambulancesRef.current = ambulances;
  }, [ambulances]);

  useEffect(() => {
    checklistsRef.current = checklists;
  }, [checklists]);

  // Auto-push offline-first con cola persistente y limpieza solo tras ACK
  useEffect(() => {
    const currentSnap = {
      ambulances,
      workshops,
      preventiveSchedules,
      checklists,
      workOrders,
      spareParts,
      stockMovements,
      auditLogs,
      sharedBoard,
      dismissedAlerts,
    };

    if (!prevSyncSnapshotRef.current) {
      prevSyncSnapshotRef.current = currentSnap;
    }

    const prevSnap = prevSyncSnapshotRef.current;
    if (isApplyingRemoteRef.current) {
      isApplyingRemoteRef.current = false;
      prevSyncSnapshotRef.current = currentSnap;
      return;
    }

    if (!hasHydratedRef.current) {
      hasHydratedRef.current = true;
      prevSyncSnapshotRef.current = currentSnap;
      return;
    }

    // Registrar SIEMPRE colecciones modificadas localmente, incluso en modo offline
    if (prevSnap.ambulances !== ambulances) dirtyKeysRef.current.add('ambulances');
    if (prevSnap.workshops !== workshops) dirtyKeysRef.current.add('workshops');
    if (prevSnap.preventiveSchedules !== preventiveSchedules)
      dirtyKeysRef.current.add('preventiveSchedules');
    if (prevSnap.checklists !== checklists) dirtyKeysRef.current.add('checklists');
    if (prevSnap.workOrders !== workOrders) dirtyKeysRef.current.add('workOrders');
    if (prevSnap.spareParts !== spareParts) dirtyKeysRef.current.add('spareParts');
    if (prevSnap.stockMovements !== stockMovements)
      dirtyKeysRef.current.add('stockMovements');
    if (prevSnap.auditLogs !== auditLogs)
      dirtyKeysRef.current.add('auditLogs');
    if (prevSnap.sharedBoard !== sharedBoard)
      dirtyKeysRef.current.add('sharedBoard');
    if (prevSnap.dismissedAlerts !== dismissedAlerts)
      dirtyKeysRef.current.add('dismissedAlerts');

    prevSyncSnapshotRef.current = currentSnap;

    const dirtyList = Array.from(dirtyKeysRef.current);
    savePendingSyncKeys(dirtyList);
    setPendingSyncKeys(dirtyList);

    if (dirtyList.length === 0) return;
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) return;

    const delayMs = 2000;
    const timer = window.setTimeout(() => {
      const keysToPush = Array.from(dirtyKeysRef.current);
      if (keysToPush.length === 0) return;

      const pushedSnap = { ...currentSnap };
      const nowIso = new Date().toISOString();

      pushFleetStateToFirebase(
        {
          updatedAt: nowIso,
          updatedByRole: currentRole,
          ...pushedSnap,
        },
        cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
        cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey,
        keysToPush
      ).then((res) => {
        if (res.ok) {
          // Limpiar solo las colecciones que no volvieron a cambiar mientras subían
          const latestSnap = prevSyncSnapshotRef.current;
          for (const k of keysToPush) {
            if (!latestSnap || latestSnap[k] === pushedSnap[k]) {
              dirtyKeysRef.current.delete(k);
            }
          }
          const remaining = Array.from(dirtyKeysRef.current);
          savePendingSyncKeys(remaining);
          setPendingSyncKeys(remaining);
          setRealtimeLive(true);
          setCloudConfig((prev) => {
            const next = { ...prev, lastSyncedAt: res.timestamp };
            saveCloudSyncConfig(next);
            return next;
          });
          if (res.warning) {
            recordAppError('FirebaseSyncWarning', res.warning);
            setFirebaseStatusMsg(`⚠️ ${res.warning}`);
          }
        } else {
          keysToPush.forEach((k) => dirtyKeysRef.current.add(k));
          const remaining = Array.from(dirtyKeysRef.current);
          savePendingSyncKeys(remaining);
          setPendingSyncKeys(remaining);
          recordAppError('FirebaseSync', res.error || 'Error al sincronizar');
          setRealtimeLive(false);
          setFirebaseStatusMsg(
            `⚠️ Error al sincronizar: ${res.error || 'pendiente en cola offline'}`
          );
        }
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    isAuthenticated,
    cloudConfig.enabled,
    isOnline,
    ambulances,
    workshops,
    preventiveSchedules,
    checklists,
    workOrders,
    spareParts,
    stockMovements,
    auditLogs,
    sharedBoard,
    dismissedAlerts,
    firebaseUserEmail,
  ]);

  // Persistencia automática, control de cuota y snapshot de backup automático (solo tras hidratar IndexedDB)
  useEffect(() => {
    safeSaveToStorage(`${STORAGE_KEY}_role`, currentRole);
  }, [currentRole]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_ambulances`, ambulances, () => setQuotaAlert(true));
  }, [ambulances]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_workshops`, workshops, () => setQuotaAlert(true));
  }, [workshops]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_preventive`, preventiveSchedules, () => setQuotaAlert(true));
  }, [preventiveSchedules]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_checklists`, checklists, () => setQuotaAlert(true));
  }, [checklists]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_workorders`, workOrders, () => setQuotaAlert(true));
  }, [workOrders]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_parts`, spareParts, () => setQuotaAlert(true));
  }, [spareParts]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_movements`, stockMovements, () => setQuotaAlert(true));
  }, [stockMovements]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_audit`, auditLogs);
  }, [auditLogs]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_shared_board`, sharedBoard, () =>
      setQuotaAlert(true)
    );
  }, [sharedBoard]);

  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    safeSaveToStorage(`${STORAGE_KEY}_dismissed_alerts`, dismissedAlerts);
  }, [dismissedAlerts]);

  // Debounce de copia automática local para evitar serializaciones síncronas continuas
  useEffect(() => {
    if (!isIdbHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      saveAutoBackupSnapshot(
        {
          ambulances,
          workshops,
          preventiveSchedules,
          checklists,
          workOrders,
          spareParts,
          stockMovements,
          auditLogs,
          sharedBoard,
          dismissedAlerts,
        },
        'Copia automática tras cambio de datos'
      );
      setStorageStats(getStorageUsageStats());
      getStorageUsageStatsAsync().then((stats) => setStorageStats(stats));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [
    ambulances,
    workshops,
    preventiveSchedules,
    checklists,
    workOrders,
    spareParts,
    stockMovements,
    auditLogs,
    sharedBoard,
    dismissedAlerts,
  ]);

  // Solicitar almacenamiento persistente e hidratar desde IndexedDB (alta capacidad > 5 MB)
  useEffect(() => {
    let cancelled = false;
    requestPersistentStorage();
    const hydrateFromIdb = async () => {
      const [
        idbAmbs,
        idbWs,
        idbPrev,
        idbChk,
        idbWo,
        idbParts,
        idbMovs,
        idbAudit,
        idbBoard,
        idbDismissedAlerts,
      ] = await Promise.all([
        idbGet<Ambulance[]>(`${STORAGE_KEY}_ambulances`),
        idbGet<ExternalWorkshop[]>(`${STORAGE_KEY}_workshops`),
        idbGet<PreventiveSchedule[]>(`${STORAGE_KEY}_preventive`),
        idbGet<FleetChecklist[]>(`${STORAGE_KEY}_checklists`),
        idbGet<WorkOrder[]>(`${STORAGE_KEY}_workorders`),
        idbGet<SparePart[]>(`${STORAGE_KEY}_parts`),
        idbGet<StockMovement[]>(`${STORAGE_KEY}_movements`),
        idbGet<AuditLogEntry[]>(`${STORAGE_KEY}_audit`),
        idbGet<SharedBoardNotice[]>(`${STORAGE_KEY}_shared_board`),
        idbGet<DismissedAlertRecord[]>(`${STORAGE_KEY}_dismissed_alerts`),
      ]);
      if (cancelled) return;
      const didHydrateAny =
        (Array.isArray(idbAmbs) && idbAmbs.length > 0) ||
        (Array.isArray(idbWs) && idbWs.length > 0) ||
        (Array.isArray(idbPrev) && idbPrev.length > 0) ||
        (Array.isArray(idbChk) && idbChk.length > 0) ||
        (Array.isArray(idbWo) && idbWo.length > 0) ||
        (Array.isArray(idbParts) && idbParts.length > 0) ||
        (Array.isArray(idbMovs) && idbMovs.length > 0) ||
        (Array.isArray(idbAudit) && idbAudit.length > 0) ||
        (Array.isArray(idbBoard) && idbBoard.length > 0) ||
        (Array.isArray(idbDismissedAlerts) && idbDismissedAlerts.length > 0);
      if (didHydrateAny) {
        isApplyingRemoteRef.current = true;
      }
      if (Array.isArray(idbAmbs) && idbAmbs.length > 0) {
        setAmbulances(hydrateAmbulancesWithFullFleet(idbAmbs));
      }
      if (Array.isArray(idbWs) && idbWs.length > 0) setWorkshops(idbWs);
      if (Array.isArray(idbPrev) && idbPrev.length > 0)
        setPreventiveSchedules(idbPrev);
      if (Array.isArray(idbChk) && idbChk.length > 0) setChecklists(idbChk);
      if (Array.isArray(idbWo) && idbWo.length > 0)
        setWorkOrders(hydrateWorkOrders(idbWo));
      if (Array.isArray(idbParts) && idbParts.length > 0)
        setSpareParts(hydrateSpareParts(idbParts));
      if (Array.isArray(idbMovs) && idbMovs.length > 0)
        setStockMovements(idbMovs);
      if (Array.isArray(idbAudit) && idbAudit.length > 0)
        setAuditLogs(idbAudit);
      if (Array.isArray(idbBoard) && idbBoard.length > 0)
        setSharedBoard(idbBoard);
      if (Array.isArray(idbDismissedAlerts) && idbDismissedAlerts.length > 0)
        setDismissedAlerts(idbDismissedAlerts);
      isIdbHydratedRef.current = true;
      const stats = await getStorageUsageStatsAsync();
      if (!cancelled) setStorageStats(stats);
    };
    hydrateFromIdb();
    return () => {
      cancelled = true;
    };
  }, []);

  // Vigilar cambios de sesión de Firebase Auth (y mantener actualizado el correo conectado)
  useEffect(() => {
    if (!isAuthenticated || !cloudConfig.enabled || !isOnline) return;
    let authMode: string | null = null;
    try {
      authMode =
        sessionStorage.getItem(AUTH_MODE_KEY) || localStorage.getItem(AUTH_MODE_KEY);
    } catch {
      authMode = null;
    }

    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    let sawSignedIn = false;
    const unsubscribe = onFirebaseAuthChanged(
      (user) => {
        if (user && !user.isAnonymous && user.email) {
          sawSignedIn = true;
          setFirebaseUserEmail(user.email);
        } else {
          setFirebaseUserEmail(null);
          if (authMode === 'firebase' && sawSignedIn && !user) {
            setIsAuthenticated(false);
            try {
              sessionStorage.removeItem(AUTH_SESSION_KEY);
              localStorage.removeItem(AUTH_SESSION_KEY);
              sessionStorage.removeItem(AUTH_MODE_KEY);
              localStorage.removeItem(AUTH_MODE_KEY);
            } catch {
              // ignorar
            }
          }
        }
      },
      pid,
      key
    );
    return () => unsubscribe();
  }, [
    isAuthenticated,
    cloudConfig.enabled,
    cloudConfig.firebaseProjectId,
    cloudConfig.firebaseApiKey,
    isOnline,
  ]);

  const recordStockMovement = (
    part: SparePart,
    type: StockMovementType,
    quantityChange: number,
    targetReference: string,
    performedBy: string,
    notes?: string
  ) => {
    const now = new Date();
    const formattedDate = `${getLocalDateString(now)} ${now
      .toTimeString()
      .slice(0, 5)}`;
    const newMov: StockMovement = stampEntityUpdate({
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: formattedDate,
      partId: part.id,
      partName: part.name,
      sku: part.sku,
      type,
      quantityChange,
      targetReference,
      notes,
      performedBy,
    });
    setStockMovements((prev) => [newMov, ...prev]);
  };

  // --- Handlers Flota ---
  const handleAddAmbulance = (newAmb: Omit<Ambulance, 'id'>): string => {
    const newId = `amb-${Date.now()}`;
    const baseCreated: Ambulance = {
      ...newAmb,
      id: newId,
    };
    const created: Ambulance = stampEntityUpdate({
      ...baseCreated,
      documents: ensureAmbulanceDocuments(baseCreated),
    });
    setAmbulances((prev) => [...prev, created]);
    logAudit('Alta de unidad', `${created.code} (${created.plate})`, `${created.brand} ${created.model}`);
    if (isOnline) {
      void ensureUnitDriveFolder(`${created.code} (${created.plate})`).then(
        (res) => {
          if (res.ok && res.folderUrl) {
            setAmbulances((prev) =>
              prev.map((a) =>
                a.id === newId
                  ? stampEntityUpdate({ ...a, driveFolderUrl: res.folderUrl })
                  : a
              )
            );
          }
        }
      );
    }
    return newId;
  };

  const handleOpenUnitDriveFolder = async (amb: Ambulance) => {
    if (amb.driveFolderUrl) {
      window.open(amb.driveFolderUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const folderName = `${amb.code} (${amb.plate})`;
    const res = await ensureUnitDriveFolder(folderName);
    if (res.ok && res.folderUrl) {
      setAmbulances((prev) =>
        prev.map((a) =>
          a.id === amb.id
            ? stampEntityUpdate({ ...a, driveFolderUrl: res.folderUrl })
            : a
        )
      );
      window.open(res.folderUrl, '_blank', 'noopener,noreferrer');
    } else {
      alert(
        res.error ||
          `No se pudo crear la carpeta "${folderName}" en Google Drive. Revisa el Token Secreto en Backup.`
      );
    }
  };

  const handleDeleteAmbulance = (id: string) => {
    const target = ambulances.find((a) => a.id === id);
    const nowIso = new Date().toISOString();
    logAudit(
      'Baja de unidad',
      target ? `${target.code} (${target.plate})` : id
    );
    setAmbulances((prev) => softDeleteById(prev, id, nowIso));
    setPreventiveSchedules((prev) =>
      softDeleteWhere(prev, (p) => p.ambulanceId === id, nowIso)
    );
    setChecklists((prev) =>
      softDeleteWhere(prev, (c) => c.ambulanceId === id, nowIso)
    );
    setWorkOrders((prev) =>
      softDeleteWhere(prev, (w) => w.ambulanceId === id, nowIso)
    );
  };

  const handleUpdateAmbulance = (
    id: string,
    patch: Partial<
      Pick<
        Ambulance,
        'code' | 'plate' | 'brand' | 'model' | 'year' | 'type' | 'baseLocation'
      >
    >
  ) => {
    const target = ambulances.find((a) => a.id === id);
    setAmbulances((prev) =>
      prev.map((a) => (a.id === id ? stampEntityUpdate({ ...a, ...patch }) : a))
    );
    if (target) {
      logAudit(
        'Edición de unidad',
        `${patch.code || target.code} (${patch.plate || target.plate})`,
        `${patch.brand || target.brand} ${patch.model || target.model}`
      );
    }
  };

  const handleUpdateAmbulanceStatus = (id: string, status: AmbulanceStatus) => {
    const target = ambulances.find((a) => a.id === id);
    if (target && target.status !== status) {
      logAudit('Cambio de estado', `${target.code} (${target.plate})`, `${target.status} -> ${status}`);
    }
    setAmbulances((prev) =>
      prev.map((a) => (a.id === id ? stampEntityUpdate({ ...a, status }) : a))
    );
  };

  const handleUpdateMileage = (id: string, newMileage: number) => {
    setAmbulances((prev) =>
      prev.map((a) =>
        a.id === id ? stampEntityUpdate({ ...a, mileage: newMileage }) : a
      )
    );
  };

  const handleUpdateLegalDates = (
    id: string,
    itvExpiry: string,
    sanitaryCertExpiry: string,
    insuranceExpiry: string
  ) => {
    setAmbulances((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const docs = ensureAmbulanceDocuments(a).map((doc) => {
          if (doc.type === 'ITV') return { ...doc, expiryDate: itvExpiry };
          if (doc.type === 'Certificado Técnico-Sanitario')
            return { ...doc, expiryDate: sanitaryCertExpiry };
          if (doc.type === 'Seguro') return { ...doc, expiryDate: insuranceExpiry };
          return doc;
        });
        return stampEntityUpdate({
          ...a,
          itvExpiry,
          sanitaryCertExpiry,
          insuranceExpiry,
          documents: docs,
        });
      })
    );
  };

  const handleUpdateVehicleDocument = (
    ambulanceId: string,
    updatedDoc: VehicleDocument
  ) => {
    const targetAmb = ambulances.find((a) => a.id === ambulanceId);
    const prevDoc = targetAmb?.documents?.find((d) => d.type === updatedDoc.type);
    const docWithFlag: VehicleDocument = {
      ...updatedDoc,
      hasStoredFile: Boolean(
        updatedDoc.fileDataUrl || updatedDoc.driveFileId || updatedDoc.hasStoredFile
      ),
    };

    setAmbulances((prev) =>
      prev.map((a) => {
        if (a.id !== ambulanceId) return a;
        const currentDocs = ensureAmbulanceDocuments(a);
        const nextDocs = currentDocs.map((d) =>
          d.type === updatedDoc.type ? docWithFlag : d
        );
        return stampEntityUpdate({
          ...a,
          itvExpiry:
            updatedDoc.type === 'ITV' ? updatedDoc.expiryDate : a.itvExpiry,
          sanitaryCertExpiry:
            updatedDoc.type === 'Certificado Técnico-Sanitario'
              ? updatedDoc.expiryDate
              : a.sanitaryCertExpiry,
          insuranceExpiry:
            updatedDoc.type === 'Seguro'
              ? updatedDoc.expiryDate
              : a.insuranceExpiry,
          documents: nextDocs,
        });
      })
    );

    if (
      updatedDoc.fileDataUrl &&
      targetAmb &&
      prevDoc?.fileDataUrl !== updatedDoc.fileDataUrl
    ) {
      const pid =
        cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
      const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
      const rawDataUrl = updatedDoc.fileDataUrl;

      const fallbackToFirebase = () => {
        if (!cloudConfig.enabled || !isOnline) return;
        void uploadVehicleDocToStorage(
          `${targetAmb.code}_${targetAmb.plate}`,
          updatedDoc.type,
          updatedDoc.fileName || 'documento',
          rawDataUrl,
          pid,
          key
        ).then((storageRes) => {
          if (storageRes.ok && storageRes.fileUrl) {
            setAmbulances((prev) =>
              prev.map((a) => {
                if (a.id !== ambulanceId) return a;
                const currentDocs = ensureAmbulanceDocuments(a);
                return stampEntityUpdate({
                  ...a,
                  documents: currentDocs.map((d) =>
                    d.type === updatedDoc.type
                      ? { ...d, fileUrl: storageRes.fileUrl }
                      : d
                  ),
                });
              })
            );
          }
        });

        void saveVehicleDocFileToFirebase(
          ambulanceId,
          updatedDoc.type,
          updatedDoc.fileName || 'documento',
          rawDataUrl,
          pid,
          key
        );
      };

      if (isOnline && isDriveHardDriveConfigured()) {
        const mimeMatch = rawDataUrl.match(/^data:([^;]+);base64,/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
        void uploadToGoogleDrive({
          fileName: `${updatedDoc.type}_${updatedDoc.fileName || 'documento'}`,
          mimeType,
          base64Content: rawDataUrl,
          subfolder: `${targetAmb.code} (${targetAmb.plate})`,
        }).then((driveRes) => {
          if (driveRes.ok && (driveRes.fileId || driveRes.fileUrl || driveRes.folderUrl)) {
            if (driveRes.fileId) {
              void cacheDriveMediaLocally(driveRes.fileId, rawDataUrl);
            }
            setAmbulances((prev) =>
              prev.map((a) => {
                if (a.id !== ambulanceId) return a;
                const currentDocs = ensureAmbulanceDocuments(a);
                return stampEntityUpdate({
                  ...a,
                  driveFolderUrl: driveRes.folderUrl || a.driveFolderUrl,
                  documents: currentDocs.map((d) =>
                    d.type === updatedDoc.type
                      ? {
                          ...d,
                          driveFileId: driveRes.fileId || d.driveFileId,
                          fileUrl: driveRes.fileUrl || d.fileUrl,
                          hasStoredFile: true,
                        }
                      : d
                  ),
                });
              })
            );
          } else {
            fallbackToFirebase();
          }
        });
      } else {
        fallbackToFirebase();
      }
    }
  };

  const handleLoadVehicleDocFile = async (
    ambulanceId: string,
    docType: VehicleDocument['type']
  ): Promise<string | null> => {
    const localAmb = ambulancesRef.current.find((a) => a.id === ambulanceId);
    const localDoc = localAmb?.documents?.find((d) => d.type === docType);
    if (localDoc?.fileDataUrl) return localDoc.fileDataUrl;

    if (localDoc?.driveFileId) {
      const fromDrive = await resolveDriveMediaSrc(
        buildDriveMediaRef(localDoc.driveFileId)
      );
      if (fromDrive) {
        setAmbulances((prev) =>
          prev.map((a) => {
            if (a.id !== ambulanceId) return a;
            const currentDocs = ensureAmbulanceDocuments(a);
            return {
              ...a,
              documents: currentDocs.map((d) =>
                d.type === docType
                  ? { ...d, fileDataUrl: fromDrive, hasStoredFile: true }
                  : d
              ),
            };
          })
        );
        return fromDrive;
      }
    }

    if (!cloudConfig.enabled || !isOnline) return null;

    const pid =
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    const fetched = await fetchVehicleDocFileFromFirebase(
      ambulanceId,
      docType,
      pid,
      key
    );
    if (fetched) {
      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id !== ambulanceId) return a;
          const currentDocs = ensureAmbulanceDocuments(a);
          return {
            ...a,
            documents: currentDocs.map((d) =>
              d.type === docType
                ? { ...d, fileDataUrl: fetched, hasStoredFile: true }
                : d
            ),
          };
        })
      );
    }
    return fetched;
  };

  const handleUpdateVehiclePartQty = (
    ambulanceId: string,
    partId: string,
    field: 'currentQty' | 'requiredQty',
    delta: number
  ) => {
    setAmbulances((prev) =>
      prev.map((a) => {
        if (a.id !== ambulanceId) return a;
        return {
          ...a,
          onboardParts: a.onboardParts.map((p) => {
            if (p.partId !== partId) return p;
            const minVal = field === 'requiredQty' ? 1 : 0;
            return {
              ...p,
              [field]: Math.max(minVal, p[field] + delta),
            };
          }),
        };
      })
    );
  };

  const handleAddPartToVehicleOnboard = (
    ambulanceId: string,
    partId: string,
    requiredQty: number,
    currentQty: number
  ) => {
    const partInfo = spareParts.find((sp) => sp.id === partId);
    const amb = ambulances.find((a) => a.id === ambulanceId);
    if (!partInfo || !amb) return;

    const safeReq = Math.max(1, Math.floor(requiredQty));
    const safeCur = Math.max(0, Math.floor(currentQty));

    if (safeCur > 0) {
      if (partInfo.stockQuantity < safeCur) {
        alert(
          `Stock insuficiente en almacén para "${partInfo.name}". Disponible: ${partInfo.stockQuantity} uds.`
        );
        return;
      }
      recordStockMovement(
        partInfo,
        'Salida a vehículo',
        -safeCur,
        `${amb.code} (${amb.plate}) • Dotación a bordo`,
        activeActorLabel
      );
      setSpareParts((prev) =>
        prev.map((sp) =>
          sp.id === partId
            ? { ...sp, stockQuantity: Math.max(0, sp.stockQuantity - safeCur) }
            : sp
        )
      );
    }

    setAmbulances((prev) =>
      prev.map((a) => {
        if (a.id !== ambulanceId) return a;
        const exists = a.onboardParts.some((p) => p.partId === partId);
        if (exists) {
          return {
            ...a,
            onboardParts: a.onboardParts.map((p) =>
              p.partId === partId
                ? {
                    ...p,
                    requiredQty: p.requiredQty + safeReq,
                    currentQty: p.currentQty + safeCur,
                  }
                : p
            ),
          };
        }
        return {
          ...a,
          onboardParts: [
            ...a.onboardParts,
            {
              partId: partInfo.id,
              partName: partInfo.name,
              requiredQty: safeReq,
              currentQty: safeCur,
            },
          ],
        };
      })
    );
  };

  const handleRemovePartFromVehicleOnboard = (
    ambulanceId: string,
    partId: string
  ) => {
    setAmbulances((prev) =>
      prev.map((a) =>
        a.id === ambulanceId
          ? {
              ...a,
              onboardParts: a.onboardParts.filter((p) => p.partId !== partId),
            }
          : a
      )
    );
  };

  // Reponer pieza de la dotación a bordo de una ambulancia descontando del almacén (validando stock disponible)
  const handleRestockVehiclePart = (ambulanceId: string, partId: string) => {
    const amb = ambulances.find((a) => a.id === ambulanceId);
    if (!amb) return;
    const onboard = amb.onboardParts.find((p) => p.partId === partId);
    if (!onboard) return;
    const needed = onboard.requiredQty - onboard.currentQty;
    if (needed <= 0) return;

    const part = spareParts.find((sp) => sp.id === partId);
    if (!part || part.stockQuantity <= 0) {
      alert(
        `No hay unidades disponibles en el almacén de taller para "${
          part?.name || onboard.partName
        }". Registra primero una entrada de mercancía en Inventario.`
      );
      return;
    }

    const actualToRestock = Math.min(needed, part.stockQuantity);

    recordStockMovement(
      part,
      'Salida a vehículo',
      -actualToRestock,
      `Dotación a bordo ${amb.code} (${amb.plate})`,
      activeActorLabel
    );

    setSpareParts((prev) =>
      prev.map((sp) =>
        sp.id === partId
          ? {
              ...sp,
              stockQuantity: Math.max(0, sp.stockQuantity - actualToRestock),
            }
          : sp
      )
    );

    setAmbulances((prev) =>
      prev.map((a) =>
        a.id === ambulanceId
          ? {
              ...a,
              onboardParts: a.onboardParts.map((p) =>
                p.partId === partId
                  ? { ...p, currentQty: p.currentQty + actualToRestock }
                  : p
              ),
            }
          : a
      )
    );
  };

  const handleSendSelectedBreakdownsToWorkOrder = (
    ambulanceId: string,
    workshopId: string,
    selectedTodos: PizarraTodoItem[],
    priority: WorkOrder['priority'],
    initialStatus: 'Asignada' | 'En taller' = 'Asignada',
    options?: {
      existingWorkOrderId?: string;
      partsToAttach?: PizarraPartDraft[];
    }
  ): { id: string; code: string; appended: boolean } | null => {
    if (selectedTodos.length === 0) return null;
    const amb = ambulances.find((a) => a.id === ambulanceId);
    const today = getLocalDateString();
    const firstChecklistId = selectedTodos[0].checklistId;
    const firstChecklist = firstChecklistId
      ? checklists.find((c) => c.id === firstChecklistId)
      : undefined;
    const sourcePhotos = checklists
      .filter((c) => selectedTodos.some((t) => t.checklistId === c.id))
      .flatMap((c) => c.photos || []);

    const existingWo = options?.existingWorkOrderId
      ? activeWorkOrders.find(
          (w) =>
            w.id === options.existingWorkOrderId &&
            w.ambulanceId === ambulanceId &&
            w.status !== 'Cerrada'
        )
      : undefined;

    const targetWoId = existingWo ? existingWo.id : `wo-${Date.now()}`;
    const targetWoCode = existingWo
      ? existingWo.code
      : getNextWorkOrderCode(workOrders);
    const resolvedWorkshopId =
      existingWo?.workshopId || workshopId || workshops[0]?.id || 'ws-1';
    const ws = workshops.find((w) => w.id === resolvedWorkshopId);

    // Descontar y preparar repuestos adjuntos del almacén (si se seleccionaron)
    const attachedParts: WorkOrder['partsUsed'] = [];
    const stockDeductions = new Map<string, number>();
    for (const draft of options?.partsToAttach || []) {
      if (!draft.partId || draft.quantity <= 0) continue;
      const part = spareParts.find((p) => p.id === draft.partId);
      if (!part) continue;
      const alreadyReserved = stockDeductions.get(part.id) || 0;
      const available = Math.max(0, part.stockQuantity - alreadyReserved);
      const qtyToUse = Math.min(draft.quantity, available);
      if (qtyToUse <= 0) continue;
      stockDeductions.set(part.id, alreadyReserved + qtyToUse);
      attachedParts.push({
        partId: part.id,
        partName: part.name,
        sku: part.sku,
        quantity: qtyToUse,
        deductedFromStock: true,
      });
      recordStockMovement(
        part,
        'Salida a reparación',
        -qtyToUse,
        `${amb?.code || ''} (${amb?.plate || ''}) • ${targetWoCode} (${
          ws?.name || 'Taller Externo'
        })`,
        activeActorLabel
      );
    }

    if (stockDeductions.size > 0) {
      setSpareParts((prev) =>
        prev.map((p) => {
          const dec = stockDeductions.get(p.id);
          return dec
            ? { ...p, stockQuantity: Math.max(0, p.stockQuantity - dec) }
            : p;
        })
      );
    }

    if (existingWo) {
      const nextStatus: WorkOrderStatus =
        initialStatus === 'En taller' ? 'En taller' : existingWo.status;
      setWorkOrders((prev) =>
        prev.map((w) =>
          w.id === existingWo.id
            ? {
                ...w,
                status: nextStatus,
                description: appendItemsToWorkOrderDescription(
                  w.description,
                  selectedTodos.map((t) => ({ title: t.title, detail: t.detail })),
                  today
                ),
                partsUsed: [...w.partsUsed, ...attachedParts],
                photos: Array.from(new Set([...(w.photos || []), ...sourcePhotos])),
                updatedAt: new Date().toISOString(),
              }
            : w
        )
      );
      if (nextStatus === 'En taller') {
        handleUpdateAmbulanceStatus(ambulanceId, 'En taller');
      }
      logAudit(
        'Añadido a orden desde Pizarra',
        `${existingWo.code}${amb ? ` • ${amb.code}` : ''}`,
        `${selectedTodos.length} incidencia(s)${
          attachedParts.length > 0 ? ` + ${attachedParts.length} repuesto(s)` : ''
        }`
      );
    } else {
      const titles = selectedTodos.map((t) =>
        t.title.replace(/^(Avería|Observación):\s*/i, '')
      );
      const newWo: WorkOrder = {
        id: targetWoId,
        code: targetWoCode,
        ambulanceId,
        workshopId: resolvedWorkshopId,
        type: 'Incidencia / Checklist',
        priority,
        status: initialStatus,
        title:
          titles.length === 1
            ? titles[0]
            : `${titles[0]} (+${titles.length - 1} más)`,
        description: selectedTodos
          .map((t, i) => `${i + 1}. ${t.title}${t.detail ? ` (${t.detail})` : ''}`)
          .join('\n'),
        reportedBy:
          firstChecklist?.inspectorName || `${activeActorLabel} (Pizarra)`,
        createdAt: today,
        entryDate: today,
        mileageAtEntry: amb?.mileage || 0,
        partsUsed: attachedParts,
        workshopReport: '',
        warranty: 'Pendiente de confirmar por taller',
        sourceChecklistId: firstChecklistId,
        photos: sourcePhotos,
      };

      setWorkOrders((prev) => [newWo, ...prev]);
      if (initialStatus === 'En taller') {
        handleUpdateAmbulanceStatus(ambulanceId, 'En taller');
      }
      logAudit(
        'Orden desde Pizarra',
        `${newWo.code}${amb ? ` • ${amb.code}` : ''}`,
        newWo.title
      );
    }

    const manualTaskIds = selectedTodos
      .filter((t) => t.id.startsWith('manual-'))
      .map((t) => t.id.slice('manual-'.length));
    if (manualTaskIds.length > 0) {
      const manualSet = new Set(manualTaskIds);
      setAmbulances((prev) =>
        prev.map((a) =>
          a.id === ambulanceId
            ? {
                ...a,
                boardTasks: (a.boardTasks || []).map((bt) =>
                  manualSet.has(bt.id) ? { ...bt, done: true } : bt
                ),
              }
            : a
        )
      );
    }

    setChecklists((prev) =>
      prev.map((chk) => {
        const matchedForChk = selectedTodos.filter(
          (t) => t.checklistId === chk.id
        );
        if (matchedForChk.length === 0) return chk;
        const newlySentIds = matchedForChk
          .map((t) => t.checklistItemId)
          .filter((id): id is string => Boolean(id));
        const mergedSentIds = Array.from(
          new Set([...(chk.sentItemIds || []), ...newlySentIds])
        );
        const allFaults = chk.items.filter(
          (i) => i.status === 'Avería' || i.status === 'Observación'
        );
        const allSent =
          allFaults.length === 0 ||
          allFaults.every((i) => mergedSentIds.includes(i.id));
        return {
          ...chk,
          sentItemIds: mergedSentIds,
          workshopStatus: allSent
            ? 'Orden Externa Creada'
            : chk.workshopStatus,
          linkedWorkOrderId: targetWoId,
        };
      })
    );

    return { id: targetWoId, code: targetWoCode, appended: Boolean(existingWo) };
  };

  const handleCloseWorkOrderFromPizarra = (
    woId: string,
    workshopReport: string,
    warranty: string,
    markAmbulanceAvailable: boolean
  ) => {
    const wo = activeWorkOrders.find((w) => w.id === woId);
    if (!wo) return;
    const today = getLocalDateString();
    const cleanReport = workshopReport.trim();
    const cleanWarranty = warranty.trim() || wo.warranty || 'Estándar taller';

    logAudit(
      'Cierre orden desde Pizarra',
      wo.code,
      cleanReport || 'Cerrada desde Pizarra'
    );

    setWorkOrders((prev) =>
      prev.map((w) =>
        w.id === woId
          ? {
              ...w,
              status: 'Cerrada',
              workshopReport: cleanReport || w.workshopReport,
              warranty: cleanWarranty,
              exitDate: w.exitDate || today,
              completedAt: today,
              updatedAt: new Date().toISOString(),
            }
          : w
      )
    );

    if (markAmbulanceAvailable) {
      const hasOtherInShop = activeWorkOrders.some(
        (other) =>
          other.id !== woId &&
          other.ambulanceId === wo.ambulanceId &&
          other.status === 'En taller'
      );
      setAmbulances((prev) =>
        prev.map((a) =>
          a.id === wo.ambulanceId
            ? stampEntityUpdate({
                ...a,
                status: hasOtherInShop ? 'En taller' : 'Disponible',
                lastServiceDate: today,
                lastServiceMileage: a.mileage,
              })
            : a
        )
      );
    }

    if (wo.sourceChecklistId) {
      const chk = checklists.find((c) => c.id === wo.sourceChecklistId);
      if (chk && chk.workshopStatus !== 'Cerrada / Resuelta') {
        const resolutionText =
          cleanReport || wo.workshopReport?.trim() || `Cerrada vía orden ${wo.code}`;
        const closedBy = activeActorLabel;
        setChecklists((prev) =>
          prev.map((c) =>
            c.id === chk.id
              ? stampEntityUpdate({
                  ...c,
                  workshopStatus: 'Cerrada / Resuelta',
                  closedAt: today,
                  closedBy,
                  closingResolution: resolutionText,
                })
              : c
          )
        );
        const amb = ambulances.find((a) => a.id === chk.ambulanceId);
        const ws = workshops.find((w) => w.id === wo.workshopId);
        persistClosedReport({
          id: `closed-${chk.id}`,
          checklistId: chk.id,
          ambulanceId: chk.ambulanceId,
          ambulanceCode: amb?.code || '?',
          plate: amb?.plate || '',
          reportDate: chk.date,
          closedAt: today,
          closedAtIso: new Date().toISOString(),
          reporterName: chk.inspectorName,
          closedBy,
          mileage: chk.mileageAtInspection,
          urgency: chk.overallUrgency,
          summary: chk.generalObservations,
          anomalies: chk.items
            .filter((i) => i.status !== 'OK')
            .map((i) => `${i.label}: ${i.comment || i.status}`),
          resolution: resolutionText,
          closureType: 'Orden de Taller',
          linkedWorkOrderCode: wo.code,
          workshopName: ws?.name,
        });
      }
    }
  };

  const handleExecuteAiAction = (
    action: AiProposedAction
  ): { ok: boolean; message: string } => {
    if (action.requiresManager && currentRole !== 'Encargado') {
      return {
        ok: false,
        message: 'Esta acción requiere rol de Encargado.',
      };
    }

    const today = getLocalDateString();

    if (action.type === 'add_pizarra_note') {
      const amb = ambulances.find((a) => a.id === action.ambulanceId);
      if (!amb) {
        return { ok: false, message: 'No se encontró la ambulancia.' };
      }
      const nextTask: BoardTask = {
        id: `bt-ai-${Date.now()}`,
        text: action.text,
        done: false,
        createdAt: today,
      };
      handleUpdateBoardTasks(amb.id, [nextTask, ...(amb.boardTasks || [])]);
      logAudit('Nota Pizarra (IA)', amb.code, action.text);
      return {
        ok: true,
        message: `Nota añadida a la Pizarra de ${amb.code}.`,
      };
    }

    if (action.type === 'update_mileage') {
      const amb = ambulances.find((a) => a.id === action.ambulanceId);
      if (!amb) {
        return { ok: false, message: 'No se encontró la ambulancia.' };
      }
      handleUpdateMileage(amb.id, action.mileage);
      logAudit(
        'Kilometraje actualizado (IA)',
        amb.code,
        `${action.mileage.toLocaleString()} km`
      );
      return {
        ok: true,
        message: `${amb.code} actualizada a ${action.mileage.toLocaleString()} km.`,
      };
    }

    if (action.type === 'create_work_order') {
      const syntheticItem: PizarraTodoItem = {
        id: `ai-wo-${Date.now()}`,
        category: 'Checklist / Parte',
        urgency:
          action.priority === 'Crítica (Urgente)' ? 'critical' : 'warning',
        title: action.title,
        detail: `Creada por Copiloto IA (${today})`,
        targetTab: 'workorders',
      };
      const res = handleSendSelectedBreakdownsToWorkOrder(
        action.ambulanceId,
        action.workshopId,
        [syntheticItem],
        action.priority,
        action.initialStatus
      );
      if (!res) {
        return { ok: false, message: 'No se pudo crear la orden de taller.' };
      }
      return {
        ok: true,
        message: `Orden ${res.code} creada para ${action.ambulanceCode} (${action.workshopName}).`,
      };
    }

    if (action.type === 'attach_part_to_wo') {
      const part = spareParts.find((p) => p.id === action.partId);
      const wo = activeWorkOrders.find((w) => w.id === action.workOrderId);
      if (!part || !wo) {
        return { ok: false, message: 'Orden o repuesto no encontrado.' };
      }
      if (part.stockQuantity < action.quantity) {
        return {
          ok: false,
          message: `Stock insuficiente para ${part.name} (disponible: ${part.stockQuantity} uds.).`,
        };
      }
      handleAddPartToWorkOrder(wo.id, part.id, action.quantity);
      return {
        ok: true,
        message: `Descontado(s) ${action.quantity}× ${part.name} para ${wo.code}.`,
      };
    }

    if (action.type === 'close_work_order') {
      const wo = activeWorkOrders.find((w) => w.id === action.workOrderId);
      if (!wo) {
        return { ok: false, message: 'No se encontró la orden de taller.' };
      }
      handleCloseWorkOrderFromPizarra(
        wo.id,
        action.workshopReport,
        action.warranty,
        action.markAvailable
      );
      return {
        ok: true,
        message: `Orden ${wo.code} cerrada${
          action.markAvailable ? ' y unidad marcada Disponible' : ''
        }.`,
      };
    }

    if (action.type === 'add_board_notice') {
      handleAddSharedBoardNotice({
        text: action.text,
        category: action.category,
        urgent: action.urgent,
        pinned: action.urgent,
        ambulanceId: action.ambulanceId,
      });
      logAudit(
        'Aviso Tablón (IA)',
        action.ambulanceCode || 'Tablón Común',
        `${action.urgent ? '[URGENTE] ' : ''}${action.text}`
      );
      return {
        ok: true,
        message: `Aviso publicado en el Tablón Común${
          action.ambulanceCode ? ` (${action.ambulanceCode})` : ''
        }.`,
      };
    }

    if (action.type === 'send_unit_to_board') {
      const amb = activeAmbulances.find((a) => a.id === action.ambulanceId);
      if (!amb) {
        return { ok: false, message: 'No se encontró la ambulancia.' };
      }
      const todos = collectUnitTodos(
        amb,
        activeWorkOrders,
        activeChecklists,
        activePreventiveSchedules,
        today
      );
      const summaryItems = todos.map((t) => ({
        category: t.category,
        title: t.title,
        urgency: t.urgency,
      }));
      const res = handleSendUnitToSharedBoard(amb, summaryItems);
      if (res.action === 'noop') {
        return {
          ok: true,
          message: `${amb.code} está al día y no tiene pendientes para pasar al Tablón.`,
        };
      }
      return {
        ok: true,
        message:
          res.action === 'resolved'
            ? `${amb.code} marcada como al día en el Tablón Común.`
            : `${amb.code} ${
                res.action === 'updated' ? 'actualizada' : 'publicada'
              } en el Tablón con ${res.itemCount} pendiente(s).`,
      };
    }

    if (action.type === 'complete_board_notice') {
      const notice = sharedBoard.find(
        (n) => n.id === action.noticeId && !n.done && !n.deletedAt
      );
      if (!notice) {
        return {
          ok: false,
          message: 'El aviso ya estaba cerrado o no se encontró en el Tablón.',
        };
      }
      handleToggleSharedBoardDone(notice.id, true);
      logAudit('Tablón marcado Hecho (IA)', 'Tablón Común', notice.text.slice(0, 80));
      return {
        ok: true,
        message: 'Aviso marcado como Hecho en el Tablón Común.',
      };
    }

    if (action.type === 'update_ambulance_status') {
      const amb = activeAmbulances.find((a) => a.id === action.ambulanceId);
      if (!amb) {
        return { ok: false, message: 'No se encontró la ambulancia.' };
      }
      handleUpdateAmbulanceStatus(amb.id, action.status);
      logAudit(
        'Estado unidad cambiado (IA)',
        amb.code,
        `${amb.status} → ${action.status}`
      );
      return {
        ok: true,
        message: `${amb.code} marcada como ${action.status}.`,
      };
    }

    if (action.type === 'restock_vehicle_part') {
      const amb = activeAmbulances.find((a) => a.id === action.ambulanceId);
      const part = activeSpareParts.find((p) => p.id === action.partId);
      if (!amb || !part) {
        return { ok: false, message: 'Unidad o repuesto no encontrado.' };
      }
      if (part.stockQuantity < action.quantity) {
        return {
          ok: false,
          message: `Stock insuficiente para ${part.name} (disponible: ${part.stockQuantity} uds.).`,
        };
      }
      for (let i = 0; i < action.quantity; i += 1) {
        handleRestockVehiclePart(amb.id, part.id);
      }
      logAudit(
        'Reposición dotación (IA)',
        amb.code,
        `${action.quantity}× ${part.name}`
      );
      return {
        ok: true,
        message: `Repuesto ${action.quantity}× ${part.name} en ${amb.code}.`,
      };
    }

    if (action.type === 'send_whatsapp') {
      logAudit(
        'WhatsApp preparado (IA)',
        action.recipientName,
        action.message.slice(0, 90)
      );
      return {
        ok: true,
        message: `WhatsApp abierto para ${action.recipientName}.`,
      };
    }

    if (action.type === 'send_email') {
      logAudit(
        'Correo enviado/abierto (IA)',
        action.to || action.recipientName,
        action.subject
      );
      return {
        ok: true,
        message: `Correo procesado para ${action.to || action.recipientName}.`,
      };
    }

    return { ok: false, message: 'Acción no reconocida.' };
  };

  // --- Handlers Mantenimiento Preventivo ---
  const handleAddSchedule = (sched: Omit<PreventiveSchedule, 'id'>) => {
    setPreventiveSchedules((prev) => [
      ...prev,
      stampEntityUpdate({ ...sched, id: `prev-${Date.now()}` }),
    ]);
  };

  const handleAddSchedulesBulk = (
    items: Omit<PreventiveSchedule, 'id'>[]
  ) => {
    const baseTs = Date.now();
    const nowIso = new Date().toISOString();
    setPreventiveSchedules((prev) => [
      ...prev,
      ...items.map((item, idx) =>
        stampEntityUpdate({ ...item, id: `prev-${baseTs}-${idx}` }, nowIso)
      ),
    ]);
  };

  const handleUpdateSchedule = (updated: PreventiveSchedule) => {
    setPreventiveSchedules((prev) =>
      prev.map((s) => (s.id === updated.id ? stampEntityUpdate(updated) : s))
    );
  };

  const handleDeleteSchedule = (scheduleId: string) => {
    setPreventiveSchedules((prev) => softDeleteById(prev, scheduleId));
  };

  const handleCompletePreventive = (scheduleId: string) => {
    const sched = preventiveSchedules.find((s) => s.id === scheduleId);
    if (!sched) return;
    const amb = ambulances.find((a) => a.id === sched.ambulanceId);
    const currentKm = amb?.mileage || sched.lastDoneKm || 100000;
    const today = getLocalDateString();
    const nextDueDate = addMonthsLocal(today, sched.intervalMonths || 6);

    setPreventiveSchedules((prev) =>
      prev.map((s) =>
        s.id === scheduleId
          ? stampEntityUpdate({
              ...s,
              lastDoneKm: currentKm,
              nextDueKm: s.intervalKm ? currentKm + s.intervalKm : undefined,
              lastDoneDate: today,
              nextDueDate,
            })
          : s
      )
    );
  };

  const handleGenerateWorkOrderFromPreventive = (sched: PreventiveSchedule) => {
    const amb = ambulances.find((a) => a.id === sched.ambulanceId);
    if (!amb) return;

    const today = getLocalDateString();
    const newWo: WorkOrder = stampEntityUpdate({
      id: `wo-${Date.now()}`,
      code: getNextWorkOrderCode(workOrders),
      ambulanceId: amb.id,
      workshopId: workshops[0]?.id || 'ws-1',
      type: 'Preventivo',
      priority: 'Alta',
      status: 'Asignada',
      title: `Mantenimiento Preventivo: ${sched.title}`,
      description: `Programado desde el plan preventivo (${sched.category}). ${
        sched.notes || ''
      }`,
      reportedBy: 'Plan Preventivo (Encargado de Vehículos)',
      createdAt: today,
      entryDate: today,
      mileageAtEntry: amb.mileage,
      partsUsed: [],
      workshopReport: '',
      warranty: '6 meses en mantenimiento preventivo',
    });

    setWorkOrders((prev) => [newWo, ...prev]);
    setActiveTab('workorders');
  };

  // --- Handlers Checklist / Incidencias ---
  const handleCreateWorkOrderFromChecklist = (chk: FleetChecklist) => {
    const amb = ambulances.find((a) => a.id === chk.ambulanceId);
    if (!amb) return;

    const faultItems = chk.items.filter((i) => i.status !== 'OK');
    const faultSummary = faultItems
      .map((i) => `[${i.status}] ${i.label}${i.comment ? `: ${i.comment}` : ''}`)
      .join(' | ');
    const missingSummary =
      chk.missingParts.length > 0
        ? ` | Piezas a reponer en vehículo: ${chk.missingParts
            .map((m) => `${m.partName} (x${m.missingQty})`)
            .join(', ')}`
        : '';

    const today = getLocalDateString();
    const newWoId = `wo-${Date.now()}`;
    const newWo: WorkOrder = stampEntityUpdate({
      id: newWoId,
      code: getNextWorkOrderCode(workOrders),
      ambulanceId: amb.id,
      workshopId: workshops[0]?.id || 'ws-1',
      type: 'Incidencia / Checklist',
      priority:
        chk.overallUrgency === 'Inmovilización Inmediata'
          ? 'Crítica (Urgente)'
          : chk.overallUrgency === 'Prioritaria'
          ? 'Alta'
          : 'Media',
      status: 'En taller',
      title: `Incidencia Flota (${amb.code}): ${
        faultItems.length > 0
          ? faultItems[0].label
          : 'Reposición de Stock y Revisión en Taller Externo'
      }`,
      description: `${chk.generalObservations}. Detalle puntos: ${faultSummary}${missingSummary}`,
      reportedBy: chk.inspectorName,
      createdAt: today,
      entryDate: today,
      mileageAtEntry: chk.mileageAtInspection,
      partsUsed: [],
      workshopReport: '',
      warranty: '6 meses en reparación',
      sourceChecklistId: chk.id,
      photos: chk.photos,
      inspectorSignature: chk.inspectorSignature,
    });

    setWorkOrders((prev) => [newWo, ...prev]);
    setChecklists((prev) =>
      prev.map((c) =>
        c.id === chk.id
          ? stampEntityUpdate({
              ...c,
              workshopStatus: 'Orden Externa Creada',
              linkedWorkOrderId: newWoId,
            })
          : c
      )
    );
    handleUpdateAmbulanceStatus(amb.id, 'En taller');
    setActiveTab('workorders');
  };

  const handleSubmitChecklist = (
    checklistData: Omit<FleetChecklist, 'id'>,
    autoCreateWorkOrder: boolean,
    updatedOnboardQtys: Record<string, number>
  ) => {
    const newChk: FleetChecklist = stampEntityUpdate({
      ...checklistData,
      id: `chk-rep-${Date.now()}`,
    });

    const targetAmb = ambulances.find((a) => a.id === checklistData.ambulanceId);
    if (
      targetAmb &&
      checklistData.photos &&
      checklistData.photos.length > 0 &&
      isDriveHardDriveConfigured()
    ) {
      const folder = `${targetAmb.code} (${targetAmb.plate})`;
      checklistData.photos.forEach((photoUrl, idx) => {
        if (!photoUrl.startsWith('data:')) return;
        void uploadDataUrlToDriveHardDrive({
          dataUrl: photoUrl,
          fileName: `Checklist_${checklistData.date}_foto_${idx + 1}.jpg`,
          subfolder: folder,
        }).then((resolvedRef) => {
          if (!isDriveMediaRef(resolvedRef)) return;
          setChecklists((prev) =>
            prev.map((c) => {
              if (c.id !== newChk.id || !c.photos) return c;
              let changed = false;
              const nextPhotos = c.photos.map((p) => {
                if (!changed && p === photoUrl) {
                  changed = true;
                  return resolvedRef;
                }
                return p;
              });
              return changed ? stampEntityUpdate({ ...c, photos: nextPhotos }) : c;
            })
          );
        });
      });
    }

    setAmbulances((prev) =>
      prev.map((a) => {
        if (a.id !== checklistData.ambulanceId) return a;
        return stampEntityUpdate({
          ...a,
          mileage: Math.max(a.mileage, checklistData.mileageAtInspection),
          status: autoCreateWorkOrder
            ? 'En taller'
            : checklistData.overallUrgency === 'Inmovilización Inmediata'
            ? 'Fuera de servicio'
            : a.status,
          onboardParts: a.onboardParts.map((p) => ({
            ...p,
            currentQty:
              updatedOnboardQtys[p.partId] !== undefined
                ? updatedOnboardQtys[p.partId]
                : p.currentQty,
          })),
        });
      })
    );

    setChecklists((prev) => [newChk, ...prev]);

    if (autoCreateWorkOrder) {
      handleCreateWorkOrderFromChecklist(newChk);
    }
  };

  // --- Handlers Talleres Externos ---
  const handleAddWorkshop = (wsData: Omit<ExternalWorkshop, 'id'>) => {
    setWorkshops((prev) => [
      ...prev,
      stampEntityUpdate({ ...wsData, id: `ws-${Date.now()}` }),
    ]);
  };

  const handleUpdateWorkshop = (updated: ExternalWorkshop) => {
    setWorkshops((prev) =>
      prev.map((w) => (w.id === updated.id ? stampEntityUpdate(updated) : w))
    );
  };

  const handleDeleteWorkshop = (id: string) => {
    setWorkshops((prev) => softDeleteById(prev, id));
  };

  // --- Handlers Órdenes de Reparación Externas ---
  const handleCreateWorkOrder = (woData: Omit<WorkOrder, 'id' | 'code'>) => {
    const wsTarget = workshops.find((w) => w.id === woData.workshopId);
    const newWo: WorkOrder = stampEntityUpdate({
      ...woData,
      id: `wo-${Date.now()}`,
      code: getNextWorkOrderCode(workOrders),
      timeline: appendWorkOrderTimelineEvent(woData.timeline, {
        by: woData.reportedBy || activeActorLabel,
        action: 'Orden creada',
        detail: `${woData.status} • ${wsTarget?.name || 'Taller Externo'}${
          woData.estimatedExitDate ? ` • Salida prevista ${woData.estimatedExitDate}` : ''
        }`,
      }),
    });
    setWorkOrders((prev) => [newWo, ...prev]);
    const ambTarget = ambulances.find((a) => a.id === woData.ambulanceId);
    logAudit(
      'Nueva orden taller',
      `${newWo.code}${ambTarget ? ` • ${ambTarget.code}` : ''}`,
      newWo.title
    );
    if (woData.status === 'En taller') {
      handleUpdateAmbulanceStatus(woData.ambulanceId, 'En taller');
    }
  };

  const persistClosedReport = (record: ClosedReportRecord) => {
    setClosedReports((prev) => {
      const next = [record, ...prev.filter((r) => r.id !== record.id)];
      safeSaveToStorage(`${STORAGE_KEY}_closed_reports`, next);
      return next;
    });
    if (cloudConfig.enabled && isOnline) {
      const pid =
        cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
      const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
      void saveClosedReportToFirebase(record, pid, key);
    }
    void appendClosedReportToGoogleSheet(record);
  };

  const handleCloseChecklistReport = (
    checklistId: string,
    resolution: string,
    markAmbulanceAvailable: boolean
  ) => {
    const chk = checklists.find((c) => c.id === checklistId);
    if (!chk) return;
    const today = getLocalDateString();
    const nowIso = new Date().toISOString();
    const closedBy = activeActorLabel;

    setChecklists((prev) =>
      prev.map((c) =>
        c.id === checklistId
          ? stampEntityUpdate(
              {
                ...c,
                workshopStatus: 'Cerrada / Resuelta',
                closedAt: today,
                closedBy,
                closingResolution: resolution.trim() || 'Resuelto y cerrado.',
              },
              nowIso
            )
          : c
      )
    );
    logAudit(
      'Cierre de parte',
      `${chk.inspectorName}`,
      resolution.trim() || 'Resuelto y cerrado.'
    );

    if (markAmbulanceAvailable) {
      const hasOtherActiveWo = activeWorkOrders.some(
        (w) =>
          w.ambulanceId === chk.ambulanceId &&
          w.id !== chk.linkedWorkOrderId &&
          w.status === 'En taller'
      );
      if (!hasOtherActiveWo) {
        handleUpdateAmbulanceStatus(chk.ambulanceId, 'Disponible');
      }
    }

    const amb = ambulances.find((a) => a.id === chk.ambulanceId);
    const linkedWo = chk.linkedWorkOrderId
      ? activeWorkOrders.find((w) => w.id === chk.linkedWorkOrderId)
      : undefined;
    const linkedWs = linkedWo
      ? workshops.find((w) => w.id === linkedWo.workshopId)
      : undefined;

    const anomalies = chk.items
      .filter((i) => i.status !== 'OK')
      .map((i) => `${i.label}: ${i.comment || i.status}`);

    persistClosedReport({
      id: `closed-${chk.id}`,
      checklistId: chk.id,
      ambulanceId: chk.ambulanceId,
      ambulanceCode: amb?.code || '?',
      plate: amb?.plate || '',
      reportDate: chk.date,
      closedAt: today,
      closedAtIso: nowIso,
      reporterName: chk.inspectorName,
      closedBy,
      mileage: chk.mileageAtInspection,
      urgency: chk.overallUrgency,
      summary: chk.generalObservations,
      anomalies,
      resolution: resolution.trim() || 'Resuelto y cerrado.',
      closureType: linkedWo ? 'Orden de Taller' : 'Cierre Directo',
      linkedWorkOrderCode: linkedWo?.code,
      workshopName: linkedWs?.name,
    });
  };

  /**
   * Cierra/resuelve en el momento (sin taller) uno o varios procesos abiertos
   * de forma independiente: una avería concreta de un parte (sin cerrar el resto),
   * un parte completo, un daño de carrocería o una orden abierta.
   */
  const handleResolvePizarraItemsInPlace = (
    ambulanceId: string,
    items: PizarraTodoItem[],
    resolutionNote: string
  ) => {
    if (!items || items.length === 0) return;
    const today = getLocalDateString();
    const nowIso = new Date().toISOString();
    const actor = activeActorLabel;
    const cleanNote =
      resolutionNote.trim() || 'Solucionado en el momento sin ir a taller.';
    const amb = ambulances.find((a) => a.id === ambulanceId);

    // 1. Ítems individuales de checklists agrupados por checklistId
    const itemIdsByChecklist = new Map<string, string[]>();
    const wholeChecklistIds = new Set<string>();
    const bodyDamageIds = new Set<string>();
    const workOrderIds = new Set<string>();

    for (const item of items) {
      if (item.checklistId && item.checklistItemId) {
        const list = itemIdsByChecklist.get(item.checklistId) || [];
        list.push(item.checklistItemId);
        itemIdsByChecklist.set(item.checklistId, list);
      } else if (item.checklistId) {
        wholeChecklistIds.add(item.checklistId);
      } else if (item.id.startsWith('dmg-')) {
        bodyDamageIds.add(item.id.slice(4));
      } else if (item.id.startsWith('wo-')) {
        workOrderIds.add(item.id.slice(3));
      }
    }

    let shouldCheckAmbulanceAvailable = false;

    if (itemIdsByChecklist.size > 0) {
      const updatedById = new Map<string, FleetChecklist>();
      const autoClosedChecklists: FleetChecklist[] = [];
      for (const chk of checklists) {
        const ids = itemIdsByChecklist.get(chk.id);
        if (!ids || ids.length === 0) continue;
        const res = resolveChecklistItemsInPlace(
          chk,
          ids,
          cleanNote,
          actor,
          today,
          nowIso
        );
        if (res.resolvedCount > 0) {
          updatedById.set(chk.id, res.updatedChecklist);
          if (res.autoClosed) {
            autoClosedChecklists.push(chk);
            shouldCheckAmbulanceAvailable = true;
          }
        }
      }

      if (updatedById.size > 0) {
        setChecklists((prev) =>
          prev.map((chk) => updatedById.get(chk.id) || chk)
        );
      }

      for (const chk of autoClosedChecklists) {
        const anomalies = chk.items
          .filter((i) => i.status !== 'OK')
          .map((i) => `${i.label}: ${i.comment || i.status}`);
        persistClosedReport({
          id: `closed-${chk.id}`,
          checklistId: chk.id,
          ambulanceId: chk.ambulanceId,
          ambulanceCode: amb?.code || '?',
          plate: amb?.plate || '',
          reportDate: chk.date,
          closedAt: today,
          closedAtIso: nowIso,
          reporterName: chk.inspectorName,
          closedBy: actor,
          mileage: chk.mileageAtInspection,
          urgency: chk.overallUrgency,
          summary: chk.generalObservations,
          anomalies,
          resolution: cleanNote,
          closureType: 'Cierre Directo',
        });
      }
    }

    // 2. Partes sin ítems individuales (observación general)
    wholeChecklistIds.forEach((chkId) => {
      handleCloseChecklistReport(chkId, cleanNote, true);
    });

    // 3. Daños de carrocería resueltos en el momento
    if (bodyDamageIds.size > 0) {
      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id !== ambulanceId || !a.bodyDamages) return a;
          return stampEntityUpdate(
            {
              ...a,
              bodyDamages: a.bodyDamages.map((d) =>
                bodyDamageIds.has(d.id)
                  ? {
                      ...d,
                      repaired: true,
                      note: d.note
                        ? `${d.note} [Resuelto ${today}: ${cleanNote}]`
                        : `Resuelto ${today}: ${cleanNote}`,
                    }
                  : d
              ),
            },
            nowIso
          );
        })
      );
    }

    // 4. Órdenes abiertas solucionadas sin ir a taller
    workOrderIds.forEach((woId) => {
      handleCloseWorkOrderFromPizarra(
        woId,
        cleanNote,
        'Sin taller (resuelto en el momento)',
        true
      );
    });

    if (shouldCheckAmbulanceAvailable && amb && amb.status === 'Fuera de servicio') {
      const hasOtherInShop = activeWorkOrders.some(
        (w) => w.ambulanceId === ambulanceId && w.status === 'En taller'
      );
      if (!hasOtherInShop) {
        handleUpdateAmbulanceStatus(ambulanceId, 'Disponible');
      }
    }

    const titles = items.map((i) => i.title).slice(0, 3).join(', ');
    logAudit(
      'Resuelto en el momento (sin taller)',
      amb ? `${amb.code} (${amb.plate})` : ambulanceId,
      `${titles}${items.length > 3 ? ` (+${items.length - 3} más)` : ''} · ${cleanNote}`
    );
  };

  const handleUpdateWorkOrderStatus = (woId: string, status: WorkOrderStatus) => {
    const wo = activeWorkOrders.find((w) => w.id === woId);
    if (wo && wo.status !== status) {
      logAudit('Estado orden taller', wo.code, `${wo.status} -> ${status}`);
    }
    const today = getLocalDateString();

    setWorkOrders((prev) =>
      prev.map((w) =>
        w.id === woId
          ? stampEntityUpdate({
              ...w,
              status,
              exitDate:
                (status === 'Reparada' || status === 'Cerrada') && !w.exitDate
                  ? today
                  : w.exitDate,
              completedAt:
                status === 'Cerrada' ? today : w.completedAt,
              timeline:
                w.status !== status
                  ? appendWorkOrderTimelineEvent(w.timeline, {
                      by: activeActorLabel,
                      action: 'Cambio de estado',
                      detail: `${w.status} → ${status}`,
                    })
                  : w.timeline,
            })
          : w
      )
    );

    if (wo) {
      if (status === 'En taller') {
        handleUpdateAmbulanceStatus(wo.ambulanceId, 'En taller');
      } else if (status === 'Cerrada') {
        const hasOtherInShop = activeWorkOrders.some(
          (other) =>
            other.id !== woId &&
            other.ambulanceId === wo.ambulanceId &&
            other.status === 'En taller'
        );
        setAmbulances((prev) =>
          prev.map((a) =>
            a.id === wo.ambulanceId
              ? stampEntityUpdate({
                  ...a,
                  status:
                    a.status === 'Fuera de servicio'
                      ? 'Fuera de servicio'
                      : hasOtherInShop
                      ? 'En taller'
                      : 'Disponible',
                  lastServiceDate: today,
                  lastServiceMileage: a.mileage,
                })
              : a
          )
        );
        if (wo.sourceChecklistId) {
          const chk = checklists.find((c) => c.id === wo.sourceChecklistId);
          if (chk && chk.workshopStatus !== 'Cerrada / Resuelta') {
            const resolutionText =
              wo.workshopReport?.trim() || `Cerrada vía orden ${wo.code}`;
            const closedBy = activeActorLabel;
            setChecklists((prev) =>
              prev.map((c) =>
                c.id === chk.id
                  ? {
                      ...c,
                      workshopStatus: 'Cerrada / Resuelta',
                      closedAt: today,
                      closedBy,
                      closingResolution: resolutionText,
                    }
                  : c
              )
            );
            const amb = ambulances.find((a) => a.id === chk.ambulanceId);
            const ws = workshops.find((w) => w.id === wo.workshopId);
            persistClosedReport({
              id: `closed-${chk.id}`,
              checklistId: chk.id,
              ambulanceId: chk.ambulanceId,
              ambulanceCode: amb?.code || '?',
              plate: amb?.plate || '',
              reportDate: chk.date,
              closedAt: today,
              closedAtIso: new Date().toISOString(),
              reporterName: chk.inspectorName,
              closedBy,
              mileage: chk.mileageAtInspection,
              urgency: chk.overallUrgency,
              summary: chk.generalObservations,
              anomalies: chk.items
                .filter((i) => i.status !== 'OK')
                .map((i) => `${i.label}: ${i.comment || i.status}`),
              resolution: resolutionText,
              closureType: 'Orden de Taller',
              linkedWorkOrderCode: wo.code,
              workshopName: ws?.name,
            });
          }
        }
      }
    }
  };

  const handleAddPartToWorkOrder = (
    woId: string,
    partId: string,
    quantity: number
  ) => {
    const part = spareParts.find((p) => p.id === partId);
    const wo = activeWorkOrders.find((w) => w.id === woId);
    if (!part || !wo) return;
    if (part.stockQuantity < quantity) {
      alert(
        `Stock insuficiente en almacén para "${part.name}". Disponible: ${part.stockQuantity} uds.`
      );
      return;
    }
    const amb = ambulances.find((a) => a.id === wo.ambulanceId);
    const ws = workshops.find((w) => w.id === wo.workshopId);

    recordStockMovement(
      part,
      'Salida a reparación',
      -quantity,
      `${amb?.code || ''} (${amb?.plate || ''}) • ${wo.code} (${
        ws?.name || 'Taller Externo'
      })`,
      activeActorLabel
    );

    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? { ...p, stockQuantity: Math.max(0, p.stockQuantity - quantity) }
          : p
      )
    );

    setWorkOrders((prev) =>
      prev.map((item) =>
        item.id === woId
          ? stampEntityUpdate({
              ...item,
              partsUsed: [
                ...item.partsUsed,
                {
                  partId: part.id,
                  partName: part.name,
                  sku: part.sku,
                  quantity,
                  deductedFromStock: true,
                },
              ],
              timeline: appendWorkOrderTimelineEvent(item.timeline, {
                by: activeActorLabel,
                action: 'Repuesto suministrado',
                detail: `${quantity}× ${part.name} (${part.sku})`,
              }),
            })
          : item
      )
    );
  };

  const handleRemovePartFromWorkOrder = (woId: string, partIndex: number) => {
    const wo = activeWorkOrders.find((w) => w.id === woId);
    if (!wo) return;
    const removedEntry = wo.partsUsed[partIndex];
    if (!removedEntry) return;

    const part = spareParts.find((p) => p.id === removedEntry.partId);
    const amb = ambulances.find((a) => a.id === wo.ambulanceId);
    if (part && removedEntry.deductedFromStock === true) {
      recordStockMovement(
        part,
        'Ajuste',
        removedEntry.quantity,
        `Devolución desde ${wo.code} (${amb?.code || ''})`,
        activeActorLabel
      );
      setSpareParts((prev) =>
        prev.map((p) =>
          p.id === part.id
            ? stampEntityUpdate({
                ...p,
                stockQuantity: p.stockQuantity + removedEntry.quantity,
              })
            : p
        )
      );
    }

    setWorkOrders((prev) =>
      prev.map((item) =>
        item.id === woId
          ? stampEntityUpdate({
              ...item,
              partsUsed: item.partsUsed.filter((_, idx) => idx !== partIndex),
              timeline: appendWorkOrderTimelineEvent(item.timeline, {
                by: activeActorLabel,
                action: 'Repuesto devuelto',
                detail: `${removedEntry.quantity}× ${removedEntry.partName} (${removedEntry.sku})`,
              }),
            })
          : item
      )
    );
  };

  const handleDeleteWorkOrder = (
    woId: string,
    options: DeleteWorkOrderOptions
  ) => {
    if (currentRole !== 'Encargado') return;

    const effects = computeWorkOrderDeletionEffects({
      woId,
      workOrders,
      ambulances,
      checklists,
      options,
    });
    if (!effects) return;

    const { targetWo } = effects;
    const amb = ambulances.find((a) => a.id === targetWo.ambulanceId);

    // 1. Marcar tombstone deletedAt en workOrders para sincronizar borrado en todos los dispositivos
    setWorkOrders(effects.nextWorkOrders);

    // 2. Devolver repuestos suministrados al stock del almacén si se solicitó
    if (effects.stockRestorations.length > 0) {
      const restorationMap = new Map<string, number>();
      effects.stockRestorations.forEach((entry) => {
        restorationMap.set(entry.partId, entry.quantity);
        const part = spareParts.find((p) => p.id === entry.partId);
        if (part) {
          recordStockMovement(
            part,
            'Ajuste',
            entry.quantity,
            `Devolución por orden eliminada ${targetWo.code} (${amb?.code || ''})`,
            activeActorLabel
          );
        }
      });
      setSpareParts((prev) =>
        prev.map((p) => {
          const restoreQty = restorationMap.get(p.id);
          return restoreQty
            ? stampEntityUpdate({ ...p, stockQuantity: p.stockQuantity + restoreQty })
            : p;
        })
      );
    }

    // 3. Recalcular estado de ambulancia (En taller -> Disponible si no tiene otra OT en taller)
    if (effects.nextAmbulanceStatus) {
      handleUpdateAmbulanceStatus(
        targetWo.ambulanceId,
        effects.nextAmbulanceStatus
      );
    }

    // 4. Reabrir partes/checklists origen en Pizarra si se solicitó
    if (effects.reopenedChecklistIds.length > 0) {
      const reopenSet = new Set(effects.reopenedChecklistIds);
      setChecklists((prev) =>
        prev.map((chk) =>
          reopenSet.has(chk.id)
            ? stampEntityUpdate({
                ...chk,
                workshopStatus: 'Pendiente de Asignar Taller',
                linkedWorkOrderId: undefined,
                sentItemIds: [],
              })
            : chk
        )
      );
    }

    // 5. Registrar en historial de auditoría
    const summaryDetails = [
      targetWo.title,
      effects.stockRestorations.length > 0
        ? `devueltos ${effects.stockRestorations.reduce((a, b) => a + b.quantity, 0)} repuestos`
        : null,
      effects.reopenedChecklistIds.length > 0 ? 'parte reabierto en Pizarra' : null,
      effects.nextAmbulanceStatus ? `unidad -> ${effects.nextAmbulanceStatus}` : null,
    ]
      .filter(Boolean)
      .join(' • ');

    logAudit(
      'Orden taller eliminada',
      `${targetWo.code}${amb ? ` • ${amb.code}` : ''}`,
      summaryDetails
    );
  };

  const handleUpdateWorkOrderDetails = (
    woId: string,
    patch: Partial<
      Pick<
        WorkOrder,
        | 'ambulanceId'
        | 'workshopId'
        | 'type'
        | 'priority'
        | 'title'
        | 'description'
        | 'reportedBy'
        | 'mileageAtEntry'
        | 'entryDate'
        | 'estimatedExitDate'
        | 'exitDate'
        | 'workshopReport'
        | 'warranty'
        | 'partsDeliverySignature'
        | 'partsDeliveryDate'
        | 'partsReceivedBy'
      >
    >,
    editSummary?: string
  ) => {
    const existing = activeWorkOrders.find((w) => w.id === woId);
    const actor = activeActorLabel;

    setWorkOrders((prev) =>
      prev.map((wo) => {
        if (wo.id !== woId) return wo;
        let nextTimeline = wo.timeline;
        if (editSummary) {
          nextTimeline = appendWorkOrderTimelineEvent(nextTimeline, {
            by: actor,
            action: 'Orden editada',
            detail: editSummary,
          });
        } else if (patch.partsDeliverySignature && !wo.partsDeliverySignature) {
          nextTimeline = appendWorkOrderTimelineEvent(nextTimeline, {
            by: actor,
            action: 'Albarán repuestos firmado',
            detail: patch.partsReceivedBy
              ? `Recibido por ${patch.partsReceivedBy}`
              : 'Entrega firmada por taller',
          });
        }
        return stampEntityUpdate({
          ...wo,
          ...patch,
          timeline: nextTimeline,
        });
      })
    );

    if (existing && editSummary) {
      const amb = ambulances.find(
        (a) => a.id === (patch.ambulanceId || existing.ambulanceId)
      );
      logAudit(
        'Orden taller editada',
        `${existing.code}${amb ? ` • ${amb.code}` : ''}`,
        editSummary
      );
    }

    // Si cambió la ambulancia asignada en una orden 'En taller', recalcular estados de ambas
    if (
      existing &&
      patch.ambulanceId &&
      patch.ambulanceId !== existing.ambulanceId &&
      existing.status === 'En taller'
    ) {
      const oldAmbStillInShop = activeWorkOrders.some(
        (other) =>
          other.id !== woId &&
          other.ambulanceId === existing.ambulanceId &&
          other.status === 'En taller'
      );
      if (!oldAmbStillInShop) {
        const oldAmb = ambulances.find((a) => a.id === existing.ambulanceId);
        if (oldAmb && oldAmb.status === 'En taller') {
          handleUpdateAmbulanceStatus(existing.ambulanceId, 'Disponible');
        }
      }
      handleUpdateAmbulanceStatus(patch.ambulanceId, 'En taller');
    }
  };

  const handleReopenWorkOrder = (
    woId: string,
    targetStatus: 'En taller' | 'Asignada',
    reason: string
  ) => {
    if (currentRole !== 'Encargado') return;
    const wo = activeWorkOrders.find((w) => w.id === woId);
    if (!wo || wo.status !== 'Cerrada') return;

    const actor = activeActorLabel;
    const reopened = buildReopenedWorkOrder(wo, targetStatus, reason, actor);

    setWorkOrders((prev) => prev.map((item) => (item.id === woId ? reopened : item)));

    if (targetStatus === 'En taller') {
      handleUpdateAmbulanceStatus(wo.ambulanceId, 'En taller');
    }

    const amb = ambulances.find((a) => a.id === wo.ambulanceId);
    logAudit(
      'Orden taller reabierta',
      `${wo.code}${amb ? ` • ${amb.code}` : ''}`,
      `Cerrada → ${targetStatus} • ${reopened.reopenReason || ''}`
    );
  };

  const handleUpdateBodyAndVisualState = (
    ambulanceId: string,
    patch: Partial<Pick<Ambulance, 'bodyDamages' | 'tires' | 'batteries'>>
  ) => {
    setAmbulances((prev) =>
      prev.map((a) =>
        a.id === ambulanceId ? stampEntityUpdate({ ...a, ...patch }) : a
      )
    );
  };

  const handleUpdateBoardTasks = (ambulanceId: string, tasks: BoardTask[]) => {
    setAmbulances((prev) =>
      prev.map((a) =>
        a.id === ambulanceId ? stampEntityUpdate({ ...a, boardTasks: tasks }) : a
      )
    );
  };

  const handleUpdateWorkOrderSignatureAndPhotos = (
    woId: string,
    workshopConformitySignature?: string,
    newPhotoUrl?: string
  ) => {
    if (newPhotoUrl && newPhotoUrl.startsWith('data:') && isDriveHardDriveConfigured()) {
      const wo = activeWorkOrders.find((w) => w.id === woId);
      const amb = wo ? ambulances.find((a) => a.id === wo.ambulanceId) : undefined;
      if (wo && amb) {
        void uploadDataUrlToDriveHardDrive({
          dataUrl: newPhotoUrl,
          fileName: `Orden_${wo.code}_${getLocalDateString()}.jpg`,
          subfolder: `${amb.code} (${amb.plate})`,
        }).then((resolvedRef) => {
          if (!isDriveMediaRef(resolvedRef)) return;
          setWorkOrders((prev) =>
            prev.map((item) => {
              if (item.id !== woId || !item.photos) return item;
              let changed = false;
              const nextPhotos = item.photos.map((p) => {
                if (!changed && p === newPhotoUrl) {
                  changed = true;
                  return resolvedRef;
                }
                return p;
              });
              return changed
                ? stampEntityUpdate({ ...item, photos: nextPhotos })
                : item;
            })
          );
        });
      }
    }

    setWorkOrders((prev) =>
      prev.map((wo) => {
        if (wo.id !== woId) return wo;
        return stampEntityUpdate({
          ...wo,
          workshopConformitySignature:
            workshopConformitySignature !== undefined
              ? workshopConformitySignature || undefined
              : wo.workshopConformitySignature,
          photos: newPhotoUrl
            ? [...(wo.photos || []), newPhotoUrl]
            : wo.photos,
        });
      })
    );
  };

  // --- Handlers Inventario de Repuestos ---
  const handleAddSparePart = (partData: Omit<SparePart, 'id'>) => {
    const nowIso = new Date().toISOString();
    const created: SparePart = {
      ...partData,
      id: `part-${Date.now()}`,
      updatedAt: nowIso,
    };
    setSpareParts((prev) => [...prev, created]);
    logAudit(
      'Alta repuesto',
      `${created.sku} • ${created.name}`,
      `Stock inicial: ${created.stockQuantity} uds. (${created.warehouseLocation})`
    );
  };

  const handleUpdateSparePart = (updated: SparePart) => {
    const prevPart = spareParts.find((p) => p.id === updated.id);
    const nowIso = new Date().toISOString();
    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === updated.id ? { ...updated, updatedAt: nowIso } : p
      )
    );
    // Sincronizar nombre y categoría si el repuesto forma parte de dotación a bordo
    if (
      prevPart &&
      (prevPart.name !== updated.name || prevPart.category !== updated.category)
    ) {
      setAmbulances((prev) =>
        prev.map((amb) =>
          amb.onboardParts.some((op) => op.partId === updated.id)
            ? {
                ...amb,
                updatedAt: nowIso,
                onboardParts: amb.onboardParts.map((op) =>
                  op.partId === updated.id
                    ? { ...op, partName: updated.name, category: updated.category }
                    : op
                ),
              }
            : amb
        )
      );
    }
    if (prevPart && prevPart.stockQuantity !== updated.stockQuantity) {
      const delta = updated.stockQuantity - prevPart.stockQuantity;
      recordStockMovement(
        updated,
        'Ajuste',
        delta,
        `Almacén (${updated.warehouseLocation})`,
        activeActorLabel,
        `Edición ficha repuesto (${prevPart.stockQuantity} → ${updated.stockQuantity} uds.)`
      );
    }
    logAudit(
      'Edición repuesto',
      `${updated.sku} • ${updated.name}`,
      `Ubicación: ${updated.warehouseLocation} | Mín: ${updated.minStockAlert}`
    );
  };

  const handleDeleteSparePart = (partId: string) => {
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    setSpareParts((prev) => softDeleteById(prev, partId));
    logAudit(
      'Baja repuesto',
      `${part.sku} • ${part.name}`,
      `Eliminado del almacén (último stock: ${part.stockQuantity} uds.)`
    );
  };

  const handleSetPhysicalStockCount = (
    partId: string,
    realCount: number,
    notes?: string
  ) => {
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    const targetQty = Math.max(0, Math.round(realCount));
    const delta = targetQty - part.stockQuantity;
    if (delta === 0) return;
    const nowIso = new Date().toISOString();
    recordStockMovement(
      part,
      'Ajuste',
      delta,
      `Almacén (${part.warehouseLocation})`,
      activeActorLabel,
      notes?.trim() ||
        `Recuento físico inventario (${part.stockQuantity} → ${targetQty} uds.)`
    );
    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? { ...p, stockQuantity: targetQty, updatedAt: nowIso }
          : p
      )
    );
    logAudit(
      'Recuento inventario',
      `${part.sku} • ${part.name}`,
      `${part.stockQuantity} → ${targetQty} uds. (${delta > 0 ? `+${delta}` : delta})`
    );
  };

  const handleUpdatePartStock = (
    partId: string,
    delta: number,
    notes?: string
  ) => {
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    if (delta < 0 && part.stockQuantity < Math.abs(delta)) {
      alert(
        `No hay stock suficiente para restar ${Math.abs(delta)} uds. de "${part.name}" (Stock actual: ${part.stockQuantity}).`
      );
      return;
    }
    const nextQty = Math.max(0, part.stockQuantity + delta);
    const actualDelta = nextQty - part.stockQuantity;
    if (actualDelta === 0) return;

    recordStockMovement(
      part,
      'Ajuste',
      actualDelta,
      `Almacén (${part.warehouseLocation})`,
      activeActorLabel,
      notes || 'Ajuste de inventario en almacén'
    );
    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? { ...p, stockQuantity: nextQty, updatedAt: new Date().toISOString() }
          : p
      )
    );
  };

  const handleRecordCustomMovement = (
    partId: string,
    type: StockMovementType,
    quantity: number,
    destination: string,
    notes: string,
    performedBy: string
  ) => {
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    const isOutbound =
      type === 'Salida a reparación' || type === 'Salida a vehículo';
    if (isOutbound && part.stockQuantity < quantity) {
      alert(
        `Stock insuficiente para "${part.name}". Disponible: ${part.stockQuantity} uds.`
      );
      return;
    }
    const delta = isOutbound ? -Math.abs(quantity) : Math.abs(quantity);
    recordStockMovement(
      part,
      type,
      delta,
      destination,
      performedBy,
      notes || undefined
    );
    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? stampEntityUpdate({
              ...p,
              stockQuantity: Math.max(0, p.stockQuantity + delta),
            })
          : p
      )
    );
  };

  const handleReceiveSupplierOrder = (partId: string, quantityToAdd: number) => {
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    recordStockMovement(
      part,
      'Entrada',
      quantityToAdd,
      `Recepción Proveedor: ${part.supplier}`,
      activeActorLabel
    );
    setSpareParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? stampEntityUpdate({
              ...p,
              stockQuantity: p.stockQuantity + quantityToAdd,
            })
          : p
      )
    );
  };

  const handleDownloadJsonBackup = () => {
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      ambulances,
      workshops,
      preventiveSchedules,
      checklists,
      workOrders,
      spareParts,
      stockMovements,
      auditLogs,
      sharedBoard,
      dismissedAlerts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ambu-lzflota_copia_seguridad_${getLocalDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportJsonBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          throw new Error('Estructura inválida');
        }
        const hasValidSection =
          Array.isArray(data.ambulances) ||
          Array.isArray(data.workshops) ||
          Array.isArray(data.workOrders) ||
          Array.isArray(data.spareParts);
        if (!hasValidSection) {
          throw new Error('Sin secciones válidas');
        }

        const confirmed = window.confirm(
          '¿Seguro que deseas restaurar esta copia de seguridad? Se guardará una copia automática del estado actual antes de sobrescribir.'
        );
        if (!confirmed) return;

        saveAutoBackupSnapshot(
          {
            ambulances,
            workshops,
            preventiveSchedules,
            checklists,
            workOrders,
            spareParts,
            stockMovements,
            auditLogs,
            sharedBoard,
            dismissedAlerts,
          },
          'Pre-importación manual JSON'
        );

        const nextAmbulances = Array.isArray(data.ambulances)
          ? hydrateAmbulancesWithFullFleet(data.ambulances)
          : null;
        const nextWorkshops = Array.isArray(data.workshops)
          ? (data.workshops as ExternalWorkshop[])
          : null;
        const nextPreventive = Array.isArray(data.preventiveSchedules)
          ? (data.preventiveSchedules as PreventiveSchedule[])
          : null;
        const nextChecklists = Array.isArray(data.checklists)
          ? (data.checklists as FleetChecklist[])
          : null;
        const nextWorkOrders = Array.isArray(data.workOrders)
          ? hydrateWorkOrders(data.workOrders)
          : null;
        const nextSpareParts = Array.isArray(data.spareParts)
          ? hydrateSpareParts(data.spareParts)
          : null;
        const nextMovements = Array.isArray(data.stockMovements)
          ? (data.stockMovements as StockMovement[])
          : null;
        const nextAuditLogs = Array.isArray(data.auditLogs)
          ? (data.auditLogs as AuditLogEntry[])
          : null;
        const nextSharedBoard = Array.isArray(data.sharedBoard)
          ? (data.sharedBoard as SharedBoardNotice[])
          : null;
        const nextDismissedAlerts = Array.isArray(data.dismissedAlerts)
          ? (data.dismissedAlerts as DismissedAlertRecord[])
          : null;

        if (nextAmbulances) setAmbulances(nextAmbulances);
        if (nextWorkshops) setWorkshops(nextWorkshops);
        if (nextPreventive) setPreventiveSchedules(nextPreventive);
        if (nextChecklists) setChecklists(nextChecklists);
        if (nextWorkOrders) setWorkOrders(nextWorkOrders);
        if (nextSpareParts) setSpareParts(nextSpareParts);
        if (nextMovements) setStockMovements(nextMovements);
        if (nextAuditLogs) setAuditLogs(nextAuditLogs);
        if (nextSharedBoard) setSharedBoard(nextSharedBoard);
        if (nextDismissedAlerts) setDismissedAlerts(nextDismissedAlerts);
        setShowBackupModal(false);
      } catch {
        alert('El archivo seleccionado no es una copia de seguridad válida.');
      } finally {
        inputEl.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleRestoreAutoBackup = async () => {
    const snap = await loadAutoBackupSnapshotAsync<{
      ambulances?: Ambulance[];
      workshops?: ExternalWorkshop[];
      preventiveSchedules?: PreventiveSchedule[];
      checklists?: FleetChecklist[];
      workOrders?: WorkOrder[];
      spareParts?: SparePart[];
      stockMovements?: StockMovement[];
      auditLogs?: AuditLogEntry[];
      sharedBoard?: SharedBoardNotice[];
      dismissedAlerts?: DismissedAlertRecord[];
    }>();
    if (!snap || !snap.payload) {
      alert('No se encontró ninguna copia automática en este dispositivo.');
      return;
    }
    const { payload } = snap;
    if (payload.ambulances)
      setAmbulances(hydrateAmbulancesWithFullFleet(payload.ambulances));
    if (payload.workshops) setWorkshops(payload.workshops);
    if (payload.preventiveSchedules)
      setPreventiveSchedules(payload.preventiveSchedules);
    if (payload.checklists) setChecklists(payload.checklists);
    if (payload.workOrders)
      setWorkOrders(hydrateWorkOrders(payload.workOrders));
    if (payload.spareParts)
      setSpareParts(hydrateSpareParts(payload.spareParts));
    if (payload.stockMovements) setStockMovements(payload.stockMovements);
    if (Array.isArray(payload.auditLogs)) setAuditLogs(payload.auditLogs);
    if (Array.isArray(payload.sharedBoard)) setSharedBoard(payload.sharedBoard);
    if (Array.isArray(payload.dismissedAlerts))
      setDismissedAlerts(payload.dismissedAlerts);
    setShowBackupModal(false);
  };

  const handlePushToFirebase = async () => {
    setIsSyncingFirebase(true);
    setFirebaseStatusMsg('Subiendo datos a Firebase...');
    const nowIso = new Date().toISOString();
    const res = await pushFleetStateToFirebase(
      {
        updatedAt: nowIso,
        updatedByRole: currentRole,
        ambulances,
        workshops,
        preventiveSchedules,
        checklists,
        workOrders,
        spareParts,
        stockMovements,
        auditLogs,
        sharedBoard,
        dismissedAlerts,
      },
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
      cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
    );
    setIsSyncingFirebase(false);
    if (res.ok) {
      dirtyKeysRef.current.clear();
      savePendingSyncKeys([]);
      setPendingSyncKeys([]);
      setRealtimeLive(true);
      const next = { ...cloudConfig, lastSyncedAt: nowIso };
      setCloudConfig(next);
      saveCloudSyncConfig(next);
      setFirebaseStatusMsg(
        res.warning
          ? `✅ Sincronizado (${new Date(nowIso).toLocaleTimeString('es-ES')}) • ⚠️ ${res.warning}`
          : `✅ Sincronizado con Firebase (${new Date(nowIso).toLocaleTimeString('es-ES')})`
      );
    } else {
      recordAppError('FirebaseManualPush', res.error || 'Error en subida manual');
      setFirebaseStatusMsg(`⚠️ ${res.error}`);
    }
  };

  const handlePullFromFirebase = async () => {
    setIsSyncingFirebase(true);
    setFirebaseStatusMsg('Descargando estado de flota desde Firebase...');
    const res = await pullFleetStateFromFirebase(
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
      cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
    );
    setIsSyncingFirebase(false);
    if (res.ok && res.data) {
      const d = res.data;
      isApplyingRemoteRef.current = true;
      if (Array.isArray(d.ambulances) && d.ambulances.length > 0)
        setAmbulances(
          mergePreservingLocalDocFiles(
            hydrateAmbulancesWithFullFleet(d.ambulances as Ambulance[]),
            ambulancesRef.current
          )
        );
      if (Array.isArray(d.workshops) && d.workshops.length > 0)
        setWorkshops(d.workshops as ExternalWorkshop[]);
      if (Array.isArray(d.preventiveSchedules))
        setPreventiveSchedules(d.preventiveSchedules as PreventiveSchedule[]);
      if (Array.isArray(d.checklists))
        setChecklists(d.checklists as FleetChecklist[]);
      if (Array.isArray(d.workOrders))
        setWorkOrders(hydrateWorkOrders(d.workOrders as WorkOrder[]));
      if (Array.isArray(d.spareParts) && d.spareParts.length > 0)
        setSpareParts(hydrateSpareParts(d.spareParts as SparePart[]));
      if (Array.isArray(d.stockMovements))
        setStockMovements(d.stockMovements as StockMovement[]);
      if (Array.isArray(d.auditLogs))
        setAuditLogs(d.auditLogs as AuditLogEntry[]);
      if (Array.isArray(d.sharedBoard))
        setSharedBoard(d.sharedBoard as SharedBoardNotice[]);
      if (Array.isArray(d.dismissedAlerts))
        setDismissedAlerts(d.dismissedAlerts as DismissedAlertRecord[]);
      const next = { ...cloudConfig, lastSyncedAt: d.updatedAt || new Date().toISOString() };
      setCloudConfig(next);
      saveCloudSyncConfig(next);
      setFirebaseStatusMsg(
        `✅ Datos actualizados desde Firebase (subidos por ${d.updatedByRole || 'Flota'} el ${new Date(
          d.updatedAt || Date.now()
        ).toLocaleString('es-ES')})`
      );
    } else {
      setFirebaseStatusMsg(`⚠️ ${res.error}`);
    }
  };

  /**
   * Fusión bidireccional sin pérdida (Local ↔ Nube):
   * Descarga lo último de Firebase, fusiona cada colección por ID con Last-Write-Wins
   * conservando TODOS los registros locales nuevos y TODOS los remotos nuevos,
   * actualiza el estado local y vuelve a subir el resultado unificado a Firebase.
   */
  const handleMergeLocalAndCloud = async (): Promise<{
    ok: boolean;
    message?: string;
    error?: string;
  }> => {
    if (!isOnline) {
      const err = 'Sin conexión a internet. Conéctate para fusionar local y nube.';
      setFirebaseStatusMsg(`⚠️ ${err}`);
      return { ok: false, error: err };
    }
    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    if (!isFirebaseStaffAuthenticated(pid, key)) {
      const err =
        'Estás en modo Clave Local. Conecta tu Cuenta Flota (Email y contraseña) aquí abajo para fusionar tus cambios locales con la nube.';
      setFirebaseStatusMsg(`⚠️ ${err}`);
      return { ok: false, error: err };
    }

    setIsSyncingFirebase(true);
    setFirebaseStatusMsg('🔄 Fusionando datos locales con la nube sin perder cambios...');

    const pullRes = await pullFleetStateFromFirebase(pid, key);
    const cloudIsEmpty =
      !pullRes.ok && Boolean(pullRes.error?.includes('Aún no hay datos'));

    if (!pullRes.ok && !cloudIsEmpty) {
      setIsSyncingFirebase(false);
      const err = pullRes.error || 'No se pudo leer la nube de Firebase.';
      setFirebaseStatusMsg(`⚠️ ${err}`);
      return { ok: false, error: err };
    }

    const remote = pullRes.data || {};
    const remoteAmbs = Array.isArray(remote.ambulances)
      ? hydrateAmbulancesWithFullFleet(remote.ambulances as Ambulance[])
      : [];
    const remoteWorkshops = Array.isArray(remote.workshops)
      ? (remote.workshops as ExternalWorkshop[])
      : [];
    const remoteSchedules = Array.isArray(remote.preventiveSchedules)
      ? (remote.preventiveSchedules as PreventiveSchedule[])
      : [];
    const remoteChecklists = Array.isArray(remote.checklists)
      ? (remote.checklists as FleetChecklist[])
      : [];
    const remoteWorkOrders = Array.isArray(remote.workOrders)
      ? hydrateWorkOrders(remote.workOrders as WorkOrder[])
      : [];
    const remoteParts = Array.isArray(remote.spareParts)
      ? hydrateSpareParts(remote.spareParts as SparePart[])
      : [];
    const remoteMovements = Array.isArray(remote.stockMovements)
      ? (remote.stockMovements as StockMovement[])
      : [];
    const remoteAudit = Array.isArray(remote.auditLogs)
      ? (remote.auditLogs as AuditLogEntry[])
      : [];
    const remoteBoard = Array.isArray(remote.sharedBoard)
      ? (remote.sharedBoard as SharedBoardNotice[])
      : [];
    const remoteDismissedAlerts = Array.isArray(remote.dismissedAlerts)
      ? (remote.dismissedAlerts as DismissedAlertRecord[])
      : [];

    const ambMerge = mergeCollectionBidirectionalWithStats(ambulances, remoteAmbs);
    const mergedAmbs = mergePreservingLocalDocFiles(ambMerge.merged, ambulances);
    const wsMerge = mergeCollectionBidirectionalWithStats(workshops, remoteWorkshops);
    const schedMerge = mergeCollectionBidirectionalWithStats(
      preventiveSchedules,
      remoteSchedules
    );
    const chkMerge = mergeCollectionBidirectionalWithStats(checklists, remoteChecklists);
    const woMerge = mergeCollectionBidirectionalWithStats(workOrders, remoteWorkOrders);
    const partMerge = mergeCollectionBidirectionalWithStats(spareParts, remoteParts);
    const movMerge = mergeCollectionBidirectionalWithStats(
      stockMovements,
      remoteMovements
    );
    const auditMerge = mergeCollectionBidirectionalWithStats(auditLogs, remoteAudit);
    const boardMerge = mergeCollectionBidirectionalWithStats(sharedBoard, remoteBoard);
    const dismissedAlertsMerge = mergeCollectionBidirectionalWithStats(
      dismissedAlerts,
      remoteDismissedAlerts
    );

    const totalLocalOnly =
      ambMerge.localOnlyAdded +
      wsMerge.localOnlyAdded +
      schedMerge.localOnlyAdded +
      chkMerge.localOnlyAdded +
      woMerge.localOnlyAdded +
      partMerge.localOnlyAdded +
      movMerge.localOnlyAdded +
      boardMerge.localOnlyAdded +
      dismissedAlertsMerge.localOnlyAdded;
    const totalRemoteOnly =
      ambMerge.remoteOnlyAdded +
      wsMerge.remoteOnlyAdded +
      schedMerge.remoteOnlyAdded +
      chkMerge.remoteOnlyAdded +
      woMerge.remoteOnlyAdded +
      partMerge.remoteOnlyAdded +
      movMerge.remoteOnlyAdded +
      boardMerge.remoteOnlyAdded +
      dismissedAlertsMerge.remoteOnlyAdded;
    const totalLocalWins =
      ambMerge.localWins +
      wsMerge.localWins +
      schedMerge.localWins +
      chkMerge.localWins +
      woMerge.localWins +
      partMerge.localWins +
      movMerge.localWins +
      boardMerge.localWins +
      dismissedAlertsMerge.localWins;
    const totalRemoteWins =
      ambMerge.remoteWins +
      wsMerge.remoteWins +
      schedMerge.remoteWins +
      chkMerge.remoteWins +
      woMerge.remoteWins +
      partMerge.remoteWins +
      movMerge.remoteWins +
      boardMerge.remoteWins +
      dismissedAlertsMerge.remoteWins;

    const mergedAuditTrimmed = auditMerge.merged.slice(0, 400);

    // Aplicar estado unificado en local sin disparar doble push del efecto automático
    isApplyingRemoteRef.current = true;
    ambulancesRef.current = mergedAmbs;
    checklistsRef.current = chkMerge.merged;
    setAmbulances(mergedAmbs);
    setWorkshops(wsMerge.merged);
    setPreventiveSchedules(schedMerge.merged);
    setChecklists(chkMerge.merged);
    setWorkOrders(woMerge.merged);
    setSpareParts(partMerge.merged);
    setStockMovements(movMerge.merged);
    setAuditLogs(mergedAuditTrimmed);
    setSharedBoard(boardMerge.merged);
    setDismissedAlerts(dismissedAlertsMerge.merged);

    const nowIso = new Date().toISOString();
    const pushRes = await pushFleetStateToFirebase(
      {
        updatedAt: nowIso,
        updatedByRole: activeActorLabel,
        ambulances: mergedAmbs,
        workshops: wsMerge.merged,
        preventiveSchedules: schedMerge.merged,
        checklists: chkMerge.merged,
        workOrders: woMerge.merged,
        spareParts: partMerge.merged,
        stockMovements: movMerge.merged,
        auditLogs: mergedAuditTrimmed,
        sharedBoard: boardMerge.merged,
        dismissedAlerts: dismissedAlertsMerge.merged,
      },
      pid,
      key
    );

    setIsSyncingFirebase(false);
    if (pushRes.ok) {
      dirtyKeysRef.current.clear();
      savePendingSyncKeys([]);
      setPendingSyncKeys([]);
      try {
        localStorage.removeItem(HAD_LOCAL_WORK_KEY);
      } catch {
        // ignorar
      }
      setRealtimeLive(true);
      const next = { ...cloudConfig, lastSyncedAt: nowIso };
      setCloudConfig(next);
      saveCloudSyncConfig(next);

      const summary = `✅ Fusión Local ↔ Nube completada (${new Date(nowIso).toLocaleTimeString('es-ES')}): +${totalLocalOnly} locales subidos, +${totalRemoteOnly} de la nube traídos (${totalLocalWins} mejoras locales / ${totalRemoteWins} de la nube conservadas).`;
      setFirebaseStatusMsg(
        pushRes.warning ? `${summary} • ⚠️ ${pushRes.warning}` : summary
      );
      return { ok: true, message: summary };
    }

    const err = pushRes.error || 'Error al subir el resultado fusionado a Firebase.';
    recordAppError('FirebaseMergePush', err);
    setFirebaseStatusMsg(`⚠️ Datos fusionados en local, pero fallo al subir: ${err}`);
    return { ok: false, error: err };
  };

  const [boardSyncStatus, setBoardSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [boardSyncError, setBoardSyncError] = useState<string>('');

  const pushSharedBoardImmediately = (nextBoard: SharedBoardNotice[]) => {
    if (!cloudConfig.enabled || !isOnline) return;
    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    setBoardSyncStatus('syncing');
    setBoardSyncError('');
    const nowIso = new Date().toISOString();
    void pushFleetStateToFirebase(
      {
        updatedAt: nowIso,
        updatedByRole: activeActorLabel,
        ambulances,
        workshops,
        preventiveSchedules,
        checklists,
        workOrders,
        spareParts,
        stockMovements,
        auditLogs,
        sharedBoard: nextBoard,
      },
      pid,
      key,
      ['sharedBoard']
    ).then((res) => {
      if (res.ok) {
        dirtyKeysRef.current.delete('sharedBoard');
        const remaining = Array.from(dirtyKeysRef.current);
        savePendingSyncKeys(remaining);
        setPendingSyncKeys(remaining);
        setRealtimeLive(true);
        setBoardSyncStatus('synced');
        setBoardSyncError('');
        setCloudConfig((prev) => {
          const next = { ...prev, lastSyncedAt: res.timestamp };
          saveCloudSyncConfig(next);
          return next;
        });
      } else {
        dirtyKeysRef.current.add('sharedBoard');
        const remaining = Array.from(dirtyKeysRef.current);
        savePendingSyncKeys(remaining);
        setPendingSyncKeys(remaining);
        setBoardSyncStatus('error');
        const errText = res.error || 'No se pudo subir al Tablón en la nube.';
        setBoardSyncError(errText);
        recordAppError('SharedBoardSync', errText);
        setFirebaseStatusMsg(`⚠️ Tablón Común: ${errText}`);
      }
    });
  };

  // --- Handlers Tablón Común ---
  const handleAddSharedBoardNotice = (params: {
    text: string;
    category: SharedBoardCategory;
    urgent: boolean;
    pinned: boolean;
    ambulanceId?: string;
    photoUrl?: string;
  }) => {
    const created = createSharedBoardNotice({
      ...params,
      createdBy: activeActorLabel,
    });
    const nextBoard = [created, ...sharedBoard];
    setSharedBoard(nextBoard);
    pushSharedBoardImmediately(nextBoard);
    logAudit(
      'Nota Tablón Común',
      params.category,
      `${params.urgent ? '[URGENTE] ' : ''}${params.text.slice(0, 120)}`
    );

    if (
      params.photoUrl &&
      params.photoUrl.startsWith('data:') &&
      isDriveHardDriveConfigured()
    ) {
      const targetAmb = params.ambulanceId
        ? ambulances.find((a) => a.id === params.ambulanceId)
        : undefined;
      const folder = targetAmb
        ? `${targetAmb.code} (${targetAmb.plate})`
        : 'Tablon_Comun';
      void uploadDataUrlToDriveHardDrive({
        dataUrl: params.photoUrl,
        fileName: `Tablon_${getLocalDateString()}_${created.id}.jpg`,
        subfolder: folder,
      }).then((resolvedRef) => {
        if (!isDriveMediaRef(resolvedRef)) return;
        setSharedBoard((prev) => {
          const updated = prev.map((n) =>
            n.id === created.id
              ? stampEntityUpdate({ ...n, photoUrl: resolvedRef })
              : n
          );
          pushSharedBoardImmediately(updated);
          return updated;
        });
      });
    }
  };

  const handleToggleSharedBoardDone = (
    noticeId: string,
    done: boolean,
    resolutionNote?: string
  ) => {
    const nextBoard = sharedBoard.map((n) =>
      n.id === noticeId
        ? toggleSharedBoardNoticeDone(n, done, activeActorLabel, resolutionNote)
        : n
    );
    setSharedBoard(nextBoard);
    pushSharedBoardImmediately(nextBoard);
  };

  const handleToggleSharedBoardPin = (noticeId: string) => {
    const nextBoard = sharedBoard.map((n) =>
      n.id === noticeId ? toggleSharedBoardNoticePin(n) : n
    );
    setSharedBoard(nextBoard);
    pushSharedBoardImmediately(nextBoard);
  };

  const handleDeleteSharedBoardNotice = (noticeId: string) => {
    const nextBoard = compactTombstones(
      sharedBoard.map((n) =>
        n.id === noticeId ? softDeleteSharedBoardNotice(n) : n
      ),
      30
    );
    setSharedBoard(nextBoard);
    pushSharedBoardImmediately(nextBoard);
  };

  const handleSendSharedBoardNoticeToPizarra = (
    ambulanceId: string,
    notice: SharedBoardNotice
  ) => {
    const amb = ambulances.find((a) => a.id === ambulanceId);
    if (!amb) return;
    const newTask: BoardTask = {
      id: `bt-board-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      text: `${notice.urgent ? '[URGENTE] ' : ''}[Tablón · ${notice.category}] ${notice.text}`,
      done: false,
      createdAt: getLocalDateString(),
    };
    handleUpdateBoardTasks(ambulanceId, [newTask, ...(amb.boardTasks || [])]);
    logAudit(
      'Tablón → Pizarra',
      `${amb.code} (${amb.plate})`,
      notice.text.slice(0, 120)
    );
  };

  const handleSendUnitToSharedBoard = (
    ambulance: Ambulance,
    items: VehicleMissingSummaryItem[]
  ) => {
    const res = upsertVehicleMissingSummaryOnSharedBoard(sharedBoard, {
      ambulance,
      items,
      actorLabel: activeActorLabel,
    });
    if (res.action !== 'noop') {
      setSharedBoard(res.notices);
      pushSharedBoardImmediately(res.notices);
      logAudit(
        'Pizarra → Tablón',
        `${ambulance.code} (${ambulance.plate})`,
        res.action === 'resolved'
          ? 'Marcado como al día en el Tablón'
          : `${res.action === 'updated' ? 'Actualizado' : 'Publicado'} con ${res.itemCount} pendiente(s)`
      );
    }
    return { action: res.action, itemCount: res.itemCount };
  };

  // --- Handlers Centro de Alertas (limpieza inmediata sincronizada + resolución rápida) ---
  const pushDismissedAlertsImmediately = (nextDismissed: DismissedAlertRecord[]) => {
    if (!cloudConfig.enabled || !isOnline) return;
    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    const nowIso = new Date().toISOString();
    void pushFleetStateToFirebase(
      {
        updatedAt: nowIso,
        updatedByRole: activeActorLabel,
        ambulances,
        workshops,
        preventiveSchedules,
        checklists,
        workOrders,
        spareParts,
        stockMovements,
        auditLogs,
        sharedBoard,
        dismissedAlerts: nextDismissed,
      },
      pid,
      key,
      ['dismissedAlerts']
    ).then((res) => {
      if (res.ok) {
        dirtyKeysRef.current.delete('dismissedAlerts');
        const remaining = Array.from(dirtyKeysRef.current);
        savePendingSyncKeys(remaining);
        setPendingSyncKeys(remaining);
        setRealtimeLive(true);
        setCloudConfig((prev) => {
          const next = { ...prev, lastSyncedAt: res.timestamp };
          saveCloudSyncConfig(next);
          return next;
        });
      } else {
        dirtyKeysRef.current.add('dismissedAlerts');
        const remaining = Array.from(dirtyKeysRef.current);
        savePendingSyncKeys(remaining);
        setPendingSyncKeys(remaining);
      }
    });
  };

  const handleDismissAlert = (alert: UnifiedAlert) => {
    const next = upsertDismissedAlertRecord(
      dismissedAlerts,
      alert,
      activeActorLabel
    );
    setDismissedAlerts(next);
    pushDismissedAlertsImmediately(next);
    logAudit('Alerta limpiada', alert.category, alert.title);
  };

  const handleDismissAlertsBulk = (alertsToClean: UnifiedAlert[]) => {
    if (alertsToClean.length === 0) return;
    const next = upsertDismissedAlertRecordsBulk(
      dismissedAlerts,
      alertsToClean,
      activeActorLabel
    );
    setDismissedAlerts(next);
    pushDismissedAlertsImmediately(next);
    logAudit(
      'Limpieza masiva alertas',
      `${alertsToClean.length} alerta(s)`,
      alertsToClean
        .slice(0, 4)
        .map((a) => a.title)
        .join(' · ')
    );
  };

  const handleRestoreDismissedAlert = (alertId: string) => {
    const next = restoreDismissedAlertRecord(dismissedAlerts, alertId);
    setDismissedAlerts(next);
    pushDismissedAlertsImmediately(next);
  };

  const handleRestoreAllDismissedAlerts = () => {
    const next = restoreAllDismissedAlertRecords(dismissedAlerts);
    setDismissedAlerts(next);
    pushDismissedAlertsImmediately(next);
  };

  const handleQuickMarkBatteryOk = (ambulanceId: string) => {
    const amb = ambulances.find((a) => a.id === ambulanceId);
    if (!amb || !amb.batteries) return;
    const today = getLocalDateString();
    handleUpdateBodyAndVisualState(ambulanceId, {
      batteries: {
        ...amb.batteries,
        starterStatus: 'OK',
        auxStatus: 'OK',
        starterVoltage:
          amb.batteries.starterVoltage < 12.4 ? 12.6 : amb.batteries.starterVoltage,
        auxVoltage:
          amb.batteries.auxVoltage < 12.4 ? 12.6 : amb.batteries.auxVoltage,
        lastCheckDate: today,
      },
    });
    logAudit(
      'Baterías OK (Alertas)',
      `${amb.code} (${amb.plate})`,
      'Estado batería motor y auxiliar actualizado a OK desde Centro de Alertas'
    );
  };

  const handleQuickMarkTireOk = (ambulanceId: string, position: TirePosition) => {
    const amb = ambulances.find((a) => a.id === ambulanceId);
    if (!amb || !Array.isArray(amb.tires)) return;
    const today = getLocalDateString();
    const targetTire = amb.tires.find((t) => t.position === position);
    const nextTires = amb.tires.map((t) =>
      t.position === position
        ? {
            ...t,
            treadDepthMm: 8,
            condition: 'OK' as const,
            lastCheckDate: today,
          }
        : t
    );
    handleUpdateBodyAndVisualState(ambulanceId, { tires: nextTires });
    logAudit(
      'Neumático OK (Alertas)',
      `${amb.code} (${amb.plate})`,
      `${targetTire?.label || position} actualizado a 8 mm (OK) desde Centro de Alertas`
    );
  };

  const handleQuickCompletePreventiveFromAlert = (scheduleId: string) => {
    const sched = preventiveSchedules.find((s) => s.id === scheduleId);
    handleCompletePreventive(scheduleId);
    if (sched) {
      const amb = ambulances.find((a) => a.id === sched.ambulanceId);
      logAudit(
        'Preventivo realizado (Alertas)',
        `${amb?.code || sched.ambulanceId} — ${sched.title}`,
        'Marcado como realizado en 1 clic desde Centro de Alertas'
      );
    }
  };

  /**
   * Permite pasar de modo Clave Local a sesión Online (Cuenta Flota Email)
   * directamente desde Backup y Nube y fusionar inmediatamente sin perder nada.
   */
  const handleConnectFirebaseAndMerge = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    const authRes = await signInFirebaseWithEmail(email, password, pid, key);
    if (!authRes.ok) {
      const err = authRes.error || 'Credenciales de Cuenta Flota incorrectas.';
      setFirebaseStatusMsg(`⚠️ ${err}`);
      return { ok: false, error: err };
    }

    setFirebaseUserEmail(authRes.user?.email || email.trim());
    try {
      sessionStorage.setItem(AUTH_MODE_KEY, 'firebase');
      if (rememberDevice) {
        localStorage.setItem(AUTH_MODE_KEY, 'firebase');
      }
    } catch {
      // ignorar
    }

    return handleMergeLocalAndCloud();
  };

  const { pizarraBadgeCount, criticalUnitsCount } = useMemo(() => {
    const todayStr = getLocalDateString();
    let totalTodos = 0;
    let criticalUnits = 0;
    for (const amb of activeAmbulances) {
      const autoTodos = collectUnitTodos(
        amb,
        activeWorkOrders,
        activeChecklists,
        activePreventiveSchedules,
        todayStr
      );
      const manualCount = (amb.boardTasks || []).filter((t) => !t.done).length;
      totalTodos += autoTodos.length + manualCount;
      if (autoTodos.some((t) => t.urgency === 'critical')) {
        criticalUnits += 1;
      }
    }
    return { pizarraBadgeCount: totalTodos, criticalUnitsCount: criticalUnits };
  }, [
    activeAmbulances,
    activeWorkOrders,
    activeChecklists,
    activePreventiveSchedules,
  ]);

  const totalAlertsCount = useMemo(
    () =>
      filterActiveUnifiedAlerts(
        buildUnifiedAlerts({
          ambulances: activeAmbulances,
          preventiveSchedules: activePreventiveSchedules,
          spareParts: activeSpareParts,
          workOrders: activeWorkOrders,
          workshops: activeWorkshops,
        }),
        dismissedAlerts
      ).length,
    [
      activeAmbulances,
      activePreventiveSchedules,
      activeSpareParts,
      activeWorkOrders,
      activeWorkshops,
      dismissedAlerts,
    ]
  );

  const openOrdersCount = useMemo(
    () => activeWorkOrders.filter((w) => w.status !== 'Cerrada').length,
    [activeWorkOrders]
  );

  const lowStockCount = useMemo(
    () => activeSpareParts.filter((p) => p.stockQuantity <= p.minStockAlert).length,
    [activeSpareParts]
  );

  const allNavItems: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
    encargadoOnly?: boolean;
  }[] = [
    {
      id: 'pizarra',
      label: 'Pizarra (Por hacer)',
      shortLabel: 'Pizarra',
      icon: <LayoutGrid className="w-4 h-4" />,
      badge: pizarraBadgeCount,
    },
    {
      id: 'board',
      label: 'Tablón Común',
      shortLabel: 'Tablón',
      icon: <Megaphone className="w-4 h-4" />,
      badge: sharedBoardPendingCount,
    },
    {
      id: 'fleet',
      label: `Flota (${ambulances.length}) y Preventivo`,
      shortLabel: 'Flota',
      icon: <Truck className="w-4 h-4" />,
      badge: ambulances.length,
    },
    {
      id: 'workorders',
      label: 'Órdenes y Talleres',
      shortLabel: 'Órdenes',
      icon: <Wrench className="w-4 h-4" />,
      badge: openOrdersCount,
      encargadoOnly: true,
    },
    {
      id: 'parts',
      label: 'Stock de Repuestos',
      shortLabel: 'Stock',
      icon: <Package className="w-4 h-4" />,
      badge: lowStockCount,
    },
    {
      id: 'dashboard',
      label: 'Panel / Disponibilidad',
      shortLabel: 'Inicio',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
  ];

  const navItems =
    currentRole === 'Encargado'
      ? allNavItems
      : allNavItems.filter((item) => !item.encargadoOnly);

  const availableUnitsCount = useMemo(
    () => activeAmbulances.filter((a) => a.status === 'Disponible').length,
    [activeAmbulances]
  );
  const inWorkshopUnitsCount = useMemo(
    () => activeAmbulances.filter((a) => a.status === 'En taller').length,
    [activeAmbulances]
  );

  // Atajos de teclado rápidos en PC (Ctrl+K búsqueda global, Esc cerrar, 1-6 cambiar vista)
  useEffect(() => {
    if (!isAuthenticated || isUnitReportMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (showGlobalSearch) setShowGlobalSearch(false);
        if (showToolsMenu) setShowToolsMenu(false);
        if (showThemeMenu) setShowThemeMenu(false);
        if (tabletBoardDrawerOpen) setTabletBoardDrawerOpen(false);
        if (mobileSidebarOpen) setMobileSidebarOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }
      const hasOpenModal =
        showGlobalSearch ||
        showAlertCenter ||
        showAiModal ||
        showBackupModal ||
        showAuditLog ||
        showHelpModal ||
        showPinModal ||
        showTeamModal ||
        showSyncDiagnostics ||
        showBreakdownReportModal;
      if (hasOpenModal) return;

      const idx = Number(e.key) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < navItems.length) {
        const nextTab = navItems[idx].id;
        navigateOrFocusTab(nextTab);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAuthenticated,
    isUnitReportMode,
    navItems,
    isWindowsModeActive,
    showGlobalSearch,
    showToolsMenu,
    showThemeMenu,
    tabletBoardDrawerOpen,
    mobileSidebarOpen,
    showAlertCenter,
    showAiModal,
    showBackupModal,
    showAuditLog,
    showHelpModal,
    showPinModal,
    showTeamModal,
    showSyncDiagnostics,
    showBreakdownReportModal,
  ]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (authLockUntil > now) {
      const secs = Math.ceil((authLockUntil - now) / 1000);
      setAuthError(`Demasiados intentos fallidos. Espera ${secs}s.`);
      return;
    }

    const pid = cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId;
    const key = cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey;
    let valid = false;
    let signedInFirebaseEmail = false;
    if (useFirebaseEmailLogin && firebaseEmail.trim()) {
      const res = await signInFirebaseWithEmail(
        firebaseEmail,
        passwordInput,
        pid,
        key
      );
      if (res.ok) {
        valid = true;
        signedInFirebaseEmail = true;
      } else {
        const nextFails = authFailedAttempts + 1;
        setAuthFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setAuthLockUntil(Date.now() + 30000);
          setAuthFailedAttempts(0);
        }
        setAuthError(res.error || 'Error de autenticación en Firebase.');
        return;
      }
    } else {
      valid = await verifyLocalAccessPassword(passwordInput);
    }

    if (valid) {
      let effectiveProfiles = managerProfiles;
      if (signedInFirebaseEmail && cloudConfig.enabled && isOnline) {
        const pulled = await pullSharedManagerProfilesFromFirebase(pid, key);
        if (pulled.ok && pulled.exists && pulled.profiles) {
          effectiveProfiles = pulled.profiles;
          setManagerProfiles(pulled.profiles);
          saveLocalManagerProfiles(pulled.profiles);
        }
      }

      if (currentRole === 'Encargado') {
        const matchedManager = await identifyManagerByPin(
          loginPinInput,
          effectiveProfiles
        );
        if (!matchedManager) {
          if (signedInFirebaseEmail) {
            await signOutFirebase(pid, key);
          }
          const nextFails = authFailedAttempts + 1;
          setAuthFailedAttempts(nextFails);
          if (nextFails >= 5) {
            setAuthLockUntil(Date.now() + 30000);
            setAuthFailedAttempts(0);
            setAuthError('Demasiados intentos fallidos. Bloqueado 30 segundos.');
          } else {
            setAuthError(
              'PIN personal de Encargado incorrecto (4–6 dígitos).'
            );
          }
          return;
        }
        setActiveManagerId(matchedManager.id);
        saveActiveManagerId(matchedManager.id);
      } else {
        setActiveManagerId(null);
        saveActiveManagerId(null);
      }
      const modeValue = signedInFirebaseEmail ? 'firebase' : 'local';
      if (signedInFirebaseEmail) {
        setFirebaseUserEmail(firebaseEmail.trim());
        let hadLocalMode = false;
        try {
          hadLocalMode = localStorage.getItem(HAD_LOCAL_WORK_KEY) === 'true';
        } catch {
          hadLocalMode = false;
        }
        if (hadLocalMode) {
          ALL_FLEET_COLLECTION_KEYS.forEach((k) => dirtyKeysRef.current.add(k));
          const allDirty = Array.from(dirtyKeysRef.current);
          savePendingSyncKeys(allDirty);
          setPendingSyncKeys(allDirty);
          setFirebaseStatusMsg(
            '🔄 Detectados cambios previos en modo local: fusionando automáticamente con Firebase sin perder datos...'
          );
          try {
            localStorage.removeItem(HAD_LOCAL_WORK_KEY);
          } catch {
            // ignorar
          }
        }
      } else {
        setFirebaseUserEmail(null);
        try {
          localStorage.setItem(HAD_LOCAL_WORK_KEY, 'true');
        } catch {
          // ignorar
        }
      }
      setAuthFailedAttempts(0);
      setAuthLockUntil(0);
      setIsAuthenticated(true);
      setAuthError('');
      setPasswordInput('');
      setLoginPinInput('');
      try {
        sessionStorage.setItem(AUTH_SESSION_KEY, 'true');
        sessionStorage.setItem(AUTH_MODE_KEY, modeValue);
        if (rememberDevice) {
          localStorage.setItem(AUTH_SESSION_KEY, 'true');
          localStorage.setItem(AUTH_MODE_KEY, modeValue);
        }
      } catch {
        // Ignorar errores de storage
      }
    } else {
      const nextFails = authFailedAttempts + 1;
      setAuthFailedAttempts(nextFails);
      if (nextFails >= 5) {
        setAuthLockUntil(Date.now() + 30000);
        setAuthFailedAttempts(0);
        setAuthError('Demasiados intentos fallidos. Bloqueado 30 segundos.');
      } else {
        setAuthError('Contraseña incorrecta. Verifica mayúsculas y números.');
      }
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setPasswordInput('');
    setActiveManagerId(null);
    saveActiveManagerId(null);
    signOutFirebase(
      cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
      cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
    );
    try {
      sessionStorage.removeItem(AUTH_SESSION_KEY);
      localStorage.removeItem(AUTH_SESSION_KEY);
      sessionStorage.removeItem(AUTH_MODE_KEY);
      localStorage.removeItem(AUTH_MODE_KEY);
    } catch {
      // Ignorar errores de storage
    }
  };

  if (isUnitReportMode) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
            Cargando parte rápido...
          </div>
        }
      >
        <UnitReportView
          projectId={
            cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId
          }
          apiKey={cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey}
          onExitToLogin={() => {
            setIsUnitReportMode(false);
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('modo');
              window.history.replaceState({}, '', url.toString());
            } catch {
              // ignorar
            }
          }}
        />
      </Suspense>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        useFirebaseEmailLogin={useFirebaseEmailLogin}
        onToggleFirebaseEmailLogin={(useEmail) => {
          setUseFirebaseEmailLogin(useEmail);
          setAuthError('');
        }}
        firebaseEmail={firebaseEmail}
        onFirebaseEmailChange={setFirebaseEmail}
        passwordInput={passwordInput}
        onPasswordInputChange={(val) => {
          setPasswordInput(val);
          if (authError) setAuthError('');
        }}
        showPassword={showPassword}
        onToggleShowPassword={() => setShowPassword((prev) => !prev)}
        currentRole={currentRole}
        onRoleChange={setCurrentRole}
        loginPinInput={loginPinInput}
        onLoginPinChange={(val) => {
          setLoginPinInput(val);
          if (authError) setAuthError('');
        }}
        rememberDevice={rememberDevice}
        onRememberDeviceChange={setRememberDevice}
        authError={authError}
        onSubmit={handleLoginSubmit}
        onOpenUnitReportMode={() => setIsUnitReportMode(true)}
      />
    );
  }

  const renderDashboardView = () => (
    <DashboardView
      ambulances={activeAmbulances}
      preventiveSchedules={activePreventiveSchedules}
      checklists={activeChecklists}
      workOrders={activeWorkOrders}
      spareParts={activeSpareParts}
      onNavigate={navigateOrFocusTab}
      onCreateWorkOrderFromChecklist={handleCreateWorkOrderFromChecklist}
      onCloseChecklistReport={handleCloseChecklistReport}
      onOpenBreakdownReport={() => setShowBreakdownReportModal(true)}
    />
  );

  const renderPizarraCore = (compact: boolean) => (
    <PizarraView
      ambulances={activeAmbulances}
      workOrders={activeWorkOrders}
      checklists={activeChecklists}
      preventiveSchedules={activePreventiveSchedules}
      workshops={activeWorkshops}
      spareParts={activeSpareParts}
      initialSelectedAmbulanceId={qrSelectedAmbId}
      compactColumns={compact}
      onNavigateToUnitTab={(tab, ambId) => {
        setQrSelectedAmbId(ambId);
        if (tab === 'preventive') {
          setFleetSubTab(currentRole === 'Encargado' ? 'preventive' : 'vehicles');
          navigateOrFocusTab('fleet');
        } else if (currentRole === 'Operador' && tab === 'workorders') {
          setFleetSubTab('vehicles');
          navigateOrFocusTab('fleet');
        } else {
          if (tab === 'workorders') setOrdersSubTab('orders');
          if (tab === 'fleet') setFleetSubTab('vehicles');
          navigateOrFocusTab(tab);
        }
      }}
      onNavigateToWorkOrder={(woId, ambId) => {
        setQrSelectedAmbId(ambId);
        setFocusedWorkOrderId(woId);
        if (currentRole === 'Operador') {
          setFleetSubTab('vehicles');
          navigateOrFocusTab('fleet');
        } else {
          setOrdersSubTab('orders');
          navigateOrFocusTab('workorders');
        }
      }}
      onUpdateBoardTasks={handleUpdateBoardTasks}
      onRestockFromPizarra={handleRestockVehiclePart}
      onSendSelectedBreakdownsToWorkOrder={
        handleSendSelectedBreakdownsToWorkOrder
      }
      onResolveItemsInPlace={handleResolvePizarraItemsInPlace}
      onUpdateWorkOrderStatus={handleUpdateWorkOrderStatus}
      onAddPartToWorkOrder={handleAddPartToWorkOrder}
      onCloseChecklistReport={handleCloseChecklistReport}
      onCloseWorkOrder={(woId) =>
        handleUpdateWorkOrderStatus(woId, 'Cerrada')
      }
      onCloseWorkOrderWithDetails={handleCloseWorkOrderFromPizarra}
      currentRole={currentRole}
      onSubmitQuickInspection={(checklistData) => {
        handleSubmitChecklist(checklistData, false, {});
        const ambTarget = activeAmbulances.find(
          (a) => a.id === checklistData.ambulanceId
        );
        const faultCount = checklistData.items.filter(
          (i) => i.status !== 'OK'
        ).length;
        logAudit(
          'Revisión rápida Pizarra',
          ambTarget
            ? `${ambTarget.code} (${ambTarget.plate})`
            : checklistData.ambulanceId,
          faultCount === 0
            ? 'Todo OK'
            : `${faultCount} incidencia(s) enviadas a Pizarra`
        );
      }}
      sharedBoardNotices={sharedBoard}
      onSendUnitToSharedBoard={handleSendUnitToSharedBoard}
      onOpenSharedBoardForUnit={(ambCode) => {
        setBoardSearchFilter(ambCode);
        navigateOrFocusTab('board');
      }}
      closedReports={closedReports}
    />
  );

  const renderBoardView = () => (
    <SharedBoardView
      notices={sharedBoard}
      ambulances={activeAmbulances}
      activeActorLabel={activeActorLabel}
      isOnline={isOnline}
      firebaseUserEmail={firebaseUserEmail}
      realtimeLive={realtimeLive}
      syncStatus={boardSyncStatus}
      syncError={boardSyncError}
      initialSearchQuery={boardSearchFilter}
      onOpenCloudSync={() => setShowBackupModal(true)}
      onAddNotice={handleAddSharedBoardNotice}
      onToggleDone={handleToggleSharedBoardDone}
      onTogglePin={handleToggleSharedBoardPin}
      onDeleteNotice={handleDeleteSharedBoardNotice}
      onSendToPizarra={handleSendSharedBoardNoticeToPizarra}
      onOpenAmbulance={(ambId) => {
        setQrSelectedAmbId(ambId);
        navigateOrFocusTab('pizarra');
      }}
    />
  );

  const renderFleetSection = () => (
    <div className="space-y-4">
      {currentRole === 'Encargado' && (
        <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setActiveTab('fleet');
              setFleetSubTab('vehicles');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
              fleetSubTab === 'vehicles' && activeTab !== 'preventive'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            Vehículos y Documentación ({activeAmbulances.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('fleet');
              setFleetSubTab('preventive');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
              fleetSubTab === 'preventive' || activeTab === 'preventive'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            Mantenimiento Preventivo
          </button>
        </div>
      )}

      {fleetSubTab === 'preventive' || activeTab === 'preventive' ? (
        <PreventiveView
          ambulances={activeAmbulances}
          schedules={activePreventiveSchedules}
          onAddSchedule={handleAddSchedule}
          onAddSchedulesBulk={handleAddSchedulesBulk}
          onUpdateSchedule={handleUpdateSchedule}
          onDeleteSchedule={handleDeleteSchedule}
          onCompletePreventive={handleCompletePreventive}
          onGenerateWorkOrderFromPreventive={(sched) => {
            handleGenerateWorkOrderFromPreventive(sched);
            setOrdersSubTab('orders');
          }}
        />
      ) : (
        <FleetView
          ambulances={activeAmbulances}
          spareParts={activeSpareParts}
          workOrders={activeWorkOrders}
          checklists={activeChecklists}
          preventiveSchedules={activePreventiveSchedules}
          stockMovements={stockMovements}
          workshops={activeWorkshops}
          initialSelectedAmbulanceId={qrSelectedAmbId}
          onAddAmbulance={handleAddAmbulance}
          onUpdateAmbulance={handleUpdateAmbulance}
          onDeleteAmbulance={handleDeleteAmbulance}
          onUpdateStatus={handleUpdateAmbulanceStatus}
          onUpdateMileage={handleUpdateMileage}
          onUpdateLegalDates={handleUpdateLegalDates}
          onUpdateVehicleDocument={handleUpdateVehicleDocument}
          onLoadVehicleDocFile={handleLoadVehicleDocFile}
          onOpenUnitDriveFolder={handleOpenUnitDriveFolder}
          onUpdateBodyAndVisualState={handleUpdateBodyAndVisualState}
          onRestockVehiclePart={handleRestockVehiclePart}
          onUpdateVehiclePartQty={handleUpdateVehiclePartQty}
          onAddPartToVehicleOnboard={handleAddPartToVehicleOnboard}
          onRemovePartFromVehicleOnboard={handleRemovePartFromVehicleOnboard}
        />
      )}
    </div>
  );

  const renderChecklistView = () => (
    <ChecklistView
      ambulances={activeAmbulances}
      checklists={activeChecklists}
      workOrders={activeWorkOrders}
      workshops={activeWorkshops}
      closedReports={closedReports}
      onSubmitChecklist={handleSubmitChecklist}
      onCreateWorkOrderFromChecklist={handleCreateWorkOrderFromChecklist}
      onCloseChecklistReport={handleCloseChecklistReport}
    />
  );

  const renderWorkOrdersSection = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={() => {
            setActiveTab('workorders');
            setOrdersSubTab('orders');
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            ordersSubTab === 'orders' && activeTab !== 'workshops'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wrench className="w-4 h-4" />
          Órdenes Externas (
          {activeWorkOrders.filter((w) => w.status !== 'Cerrada').length} abiertas)
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('workorders');
            setOrdersSubTab('workshops');
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            ordersSubTab === 'workshops' || activeTab === 'workshops'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Building2 className="w-4 h-4" />
          Talleres Externos ({activeWorkshops.length})
        </button>
      </div>

      {ordersSubTab === 'workshops' || activeTab === 'workshops' ? (
        <WorkshopsView
          workshops={activeWorkshops}
          workOrders={activeWorkOrders}
          ambulances={activeAmbulances}
          currentRole={currentRole}
          onAddWorkshop={handleAddWorkshop}
          onUpdateWorkshop={handleUpdateWorkshop}
          onDeleteWorkshop={handleDeleteWorkshop}
        />
      ) : (
        <WorkOrdersView
          ambulances={activeAmbulances}
          workshops={activeWorkshops}
          workOrders={activeWorkOrders}
          spareParts={activeSpareParts}
          currentRole={currentRole}
          defaultReporterName={activeActorLabel}
          initialSelectedWoId={focusedWorkOrderId}
          onCreateWorkOrder={handleCreateWorkOrder}
          onUpdateWorkOrderStatus={handleUpdateWorkOrderStatus}
          onAddPartToWorkOrder={handleAddPartToWorkOrder}
          onRemovePartFromWorkOrder={handleRemovePartFromWorkOrder}
          onUpdateWorkOrderDetails={handleUpdateWorkOrderDetails}
          onUpdateWorkOrderSignatureAndPhotos={
            handleUpdateWorkOrderSignatureAndPhotos
          }
          onReopenWorkOrder={handleReopenWorkOrder}
          onDeleteWorkOrder={handleDeleteWorkOrder}
        />
      )}
    </div>
  );

  const renderPartsView = () => (
    <PartsInventoryView
      spareParts={activeSpareParts}
      ambulances={activeAmbulances}
      workshops={activeWorkshops}
      workOrders={activeWorkOrders}
      stockMovements={stockMovements}
      currentRole={currentRole}
      onAddSparePart={handleAddSparePart}
      onUpdateSparePart={handleUpdateSparePart}
      onDeleteSparePart={handleDeleteSparePart}
      onSetPhysicalStockCount={handleSetPhysicalStockCount}
      onUpdatePartStock={handleUpdatePartStock}
      onRecordCustomMovement={handleRecordCustomMovement}
      onRestockVehiclePart={handleRestockVehiclePart}
      onReceiveSupplierOrder={handleReceiveSupplierOrder}
    />
  );

  const desktopWindowsCatalog: DesktopWindowDefinition[] = [
    {
      id: 'pizarra',
      title: 'Pizarra de Flota',
      shortTitle: 'Pizarra',
      icon: <LayoutGrid className="w-3.5 h-3.5" />,
      badge: criticalUnitsCount,
      badgeTone: 'rose',
      render: () => renderPizarraCore(true),
    },
    {
      id: 'board',
      title: 'Tablón Común',
      shortTitle: 'Tablón',
      icon: <Megaphone className="w-3.5 h-3.5" />,
      badge: sharedBoardPendingCount,
      badgeTone: sharedBoardHasUrgent ? 'rose' : 'indigo',
      render: () => renderBoardView(),
    },
    ...(currentRole === 'Encargado'
      ? [
          {
            id: 'workorders' as const,
            title: 'Órdenes y Talleres',
            shortTitle: 'Órdenes',
            icon: <Wrench className="w-3.5 h-3.5" />,
            badge: openOrdersCount,
            badgeTone: 'amber' as const,
            render: () => renderWorkOrdersSection(),
          },
        ]
      : []),
    {
      id: 'fleet',
      title:
        currentRole === 'Encargado'
          ? 'Flota y Preventivo'
          : 'Flota de Ambulancias',
      shortTitle: 'Flota',
      icon: <Truck className="w-3.5 h-3.5" />,
      render: () => renderFleetSection(),
    },
    {
      id: 'parts',
      title: 'Almacén y Stock',
      shortTitle: 'Almacén',
      icon: <Package className="w-3.5 h-3.5" />,
      render: () => renderPartsView(),
    },
    ...(currentRole === 'Encargado'
      ? [
          {
            id: 'dashboard' as const,
            title: 'Panel General',
            shortTitle: 'Panel',
            icon: <LayoutDashboard className="w-3.5 h-3.5" />,
            render: () => renderDashboardView(),
          },
        ]
      : [
          {
            id: 'checklist' as const,
            title: 'Partes y Revisiones',
            shortTitle: 'Partes',
            icon: <FileText className="w-3.5 h-3.5" />,
            render: () => renderChecklistView(),
          },
        ]),
    {
      id: 'ai',
      title: 'Agente IA · 12 acciones',
      shortTitle: 'Agente IA',
      icon: <Sparkles className="w-3.5 h-3.5" />,
      render: () => (
        <div className="h-full min-h-[420px]">
          <AiAssistantModal
            embedded
            fleetContext={{
              ambulances: activeAmbulances,
              workshops: activeWorkshops,
              workOrders: activeWorkOrders,
              checklists: activeChecklists,
              preventiveSchedules: activePreventiveSchedules,
              spareParts: activeSpareParts,
              sharedBoard,
              defaultEmail: firebaseUserEmail || undefined,
            }}
            currentRole={currentRole}
            cloudSyncEnabled={cloudConfig.enabled}
            onSaveSharedGeminiKey={(newKey) =>
              saveSharedGeminiApiKeyToFirebase(
                newKey,
                currentRole,
                cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
                cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
              )
            }
            onExecuteAiAction={handleExecuteAiAction}
            onClose={() => setShowAiModal(false)}
          />
        </div>
      ),
    },
  ];

  return (
    <div
      className={`min-h-screen bg-slate-50 flex flex-col pt-[52px] md:pl-16 ${
        sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-56'
      } ${
        isWindowsModeActive ? 'pb-0 lg:pb-8' : 'pb-20 md:pb-4 lg:pb-8'
      } transition-[padding] duration-200`}
    >
      {/* Rail Compacto en Tablet (md) + Sidebar Plegable estilo PC (lg+) */}
      <aside
        className={`hidden md:flex md:flex-col md:fixed md:top-[52px] md:bottom-0 lg:bottom-8 md:left-0 md:w-16 ${
          sidebarCollapsed ? 'lg:w-16' : 'lg:w-56'
        } bg-slate-50 text-slate-800 border-r border-slate-200 z-30 transition-[width] duration-200 print:hidden`}
      >
        {/* Navegación principal */}
        <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item, idx) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={`${item.label}${idx < 6 ? ` (Tecla ${idx + 1})` : ''}`}
                onClick={() => {
                  navigateOrFocusTab(item.id);
                }}
                className={`relative w-full ${
                  sidebarCollapsed
                    ? 'px-2 py-2.5 justify-center'
                    : 'px-2 py-2.5 md:justify-center lg:px-3 lg:justify-between'
                } rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <span
                    className={`truncate ${
                      sidebarCollapsed ? 'hidden' : 'hidden lg:inline'
                    }`}
                  >
                    {item.shortLabel || item.label}
                  </span>
                </span>

                {/* Badge completo o atajo numérico cuando está expandido */}
                <span
                  className={`${
                    sidebarCollapsed ? 'hidden' : 'hidden lg:flex'
                  } items-center gap-1.5 shrink-0`}
                >
                  {item.badge !== undefined && item.badge > 0 ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        isActive
                          ? 'bg-white/25 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : (
                    <span
                      className={`text-[10px] font-mono ${
                        isActive ? 'text-white/75' : 'text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}
                </span>

                {/* Mini badge flotante cuando está en modo rail de iconos */}
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`${
                      sidebarCollapsed ? 'flex' : 'flex lg:hidden'
                    } absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black items-center justify-center leading-none ${
                      isActive
                        ? 'bg-white text-blue-700'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Herramientas PC limpias al pie del menú lateral */}
        <div className="p-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
          <div
            className={`${
              sidebarCollapsed ? 'hidden' : 'hidden lg:block'
            } px-2.5 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400`}
          >
            Herramientas PC
          </div>
          {canInstallPwa && (
            <button
              type="button"
              onClick={() => void installPwa()}
              title="Instalar Ambu-lzflota como aplicación de PC"
              className={`w-full py-2 ${
                sidebarCollapsed
                  ? 'px-1.5 justify-center'
                  : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
              } rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-xs`}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
                Instalar en PC
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            title="Asistente IA (Gratis)"
            className={`w-full py-1.5 ${
              sidebarCollapsed
                ? 'px-1.5 justify-center'
                : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
            } rounded-xl hover:bg-indigo-50 text-indigo-700 font-bold text-xs flex items-center gap-2 transition`}
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
              Asistente IA
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowBreakdownReportModal(true)}
            title="Informe Roturas (Jefe)"
            className={`w-full py-1.5 ${
              sidebarCollapsed
                ? 'px-1.5 justify-center'
                : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
            } rounded-xl hover:bg-slate-200/70 text-slate-700 font-semibold text-xs flex items-center gap-2 transition`}
          >
            <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
              Informe Roturas
            </span>
          </button>
          <button
            type="button"
            onClick={() => openGoogleDriveFolder()}
            title="Abrir Google Drive"
            className={`w-full py-1.5 ${
              sidebarCollapsed
                ? 'px-1.5 justify-center'
                : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
            } rounded-xl hover:bg-slate-200/70 text-slate-700 font-semibold text-xs flex items-center gap-2 transition`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
              Google Drive
            </span>
          </button>
          {currentRole === 'Encargado' && (
            <button
              type="button"
              onClick={() => setShowAuditLog(true)}
              title={`Registro Auditoría (${auditLogs.length})`}
              className={`w-full py-1.5 ${
                sidebarCollapsed
                  ? 'px-1.5 justify-center'
                  : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
              } rounded-xl hover:bg-slate-200/70 text-slate-700 font-semibold text-xs flex items-center gap-2 transition`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
                Auditoría ({auditLogs.length})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const link = `${window.location.origin}${window.location.pathname}?modo=parte`;
              navigator.clipboard?.writeText(link);
              setFirebaseStatusMsg(
                `📋 Enlace de Parte Rápido copiado: ${link}`
              );
              setShowBackupModal(true);
            }}
            title="Copiar Enlace de Parte Unidad"
            className={`w-full py-1.5 ${
              sidebarCollapsed
                ? 'px-1.5 justify-center'
                : 'px-1.5 md:justify-center lg:px-2.5 lg:justify-start'
            } rounded-xl hover:bg-rose-50 text-rose-700 font-semibold text-xs flex items-center gap-2 transition`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className={sidebarCollapsed ? 'hidden' : 'hidden lg:inline'}>
              Parte Unidad
            </span>
          </button>
          {/* Botón abrir menú completo en Tablet (md) */}
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            title="Expandir menú en tablet"
            className="md:flex lg:hidden w-full py-2 px-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 items-center justify-center"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Drawer Lateral Deslizable en Móvil y Tablet (< lg) */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-slate-50 text-slate-900 h-full flex flex-col shadow-2xl border-r border-slate-200 z-10">
            <div className="px-4 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-600 flex items-center justify-center shadow-xs">
                  <Activity className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                    Ambu-<span className="text-rose-600">lzflota</span>
                  </h2>
                  <p className="text-[10px] text-slate-500 font-semibold">
                    Menú Principal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900"
                aria-label="Cerrar menú"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateOrFocusTab(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          isActive
                            ? 'bg-white/25 text-white'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-200 bg-white space-y-2 text-xs">
              {canInstallPwa && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    void installPwa();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  Instalar App en este dispositivo
                </button>
              )}
              <div className="space-y-1.5 pb-1">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Palette className="w-3 h-3" />
                    Paleta ({activeThemeOption.shortLabel})
                  </span>
                  <button
                    type="button"
                    onClick={() => setLargeText((v) => !v)}
                    className={`py-1 px-2 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                      largeText
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <Type className="w-3 h-3" />
                    {largeText ? 'Texto normal' : 'Texto +'}
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {VISUAL_THEME_OPTIONS.map((opt) => {
                    const selected = visualTheme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisualTheme(opt.id)}
                        title={opt.label}
                        className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                          selected
                            ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/30'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border border-slate-300 shadow-inner block"
                          style={{
                            background: `linear-gradient(135deg, ${opt.bgSwatch} 50%, ${opt.accentSwatch} 50%)`,
                          }}
                        />
                        <span className="text-[9px] font-bold text-slate-700 truncate w-full text-center leading-none">
                          {opt.group === 'oled'
                            ? opt.shortLabel.replace('OLED ', '')
                            : opt.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    setShowBackupModal(true);
                  }}
                  className="py-2 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Backup ({storageStats.usagePercent}%)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    setShowHelpModal(true);
                  }}
                  className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold flex items-center justify-center gap-1.5"
                >
                  <HelpCircle className="w-4 h-4 text-emerald-600" />
                  Ayuda / RGPD
                </button>
              </div>
              {currentRole === 'Encargado' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    setShowAuditLog(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Auditoría ({auditLogs.length})
                </button>
              )}
              <p className="pt-1 text-center text-[10px] text-slate-500 font-medium">
                © 2026 Ambu-lzflota · Creado por <span className="text-slate-700 font-semibold">Fran Callero</span>
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Barra Superior fija de lado a lado estilo Aplicación de PC / Tablet / Móvil */}
      <header className="fixed top-0 inset-x-0 h-[52px] bg-slate-50/95 backdrop-blur-md text-slate-900 border-b border-slate-200 z-40 safe-top print:hidden">
        <div className="w-full h-full px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
          {/* Izquierda: Menú móvil / Plegar menú PC + Marca */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Abrir menú lateral"
              className="md:hidden p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="hidden lg:flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition shrink-0"
              title={sidebarCollapsed ? 'Expandir menú lateral' : 'Plegar menú lateral'}
              aria-label={sidebarCollapsed ? 'Expandir menú lateral' : 'Plegar menú lateral'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <div className="w-7 h-7 rounded-lg bg-rose-600 flex items-center justify-center shadow-xs shrink-0">
              <Activity className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-tight truncate text-slate-900">
                Ambu-<span className="text-rose-600">lzflota</span>
              </h1>
              <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md bg-white text-slate-500 border border-slate-200 text-[10px] font-bold shrink-0">
                Escritorio PC
              </span>
              <span className="hidden xl:inline-block text-slate-300">/</span>
              <span className="hidden xl:inline-block text-xs font-bold text-slate-600 truncate">
                {navItems.find((n) => n.id === activeTab)?.shortLabel || 'Panel'}
              </span>
            </div>
          </div>

          {/* Centro: Barra de búsqueda rápida tipo aplicación de PC (Ctrl+K) */}
          <button
            type="button"
            onClick={() => setShowGlobalSearch(true)}
            title="Búsqueda rápida en toda la flota (Ctrl+K)"
            className="hidden md:flex flex-1 max-w-md h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-slate-500 hover:text-slate-800 text-xs font-medium items-center justify-between gap-2 transition"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">Buscar coche, matrícula, avería o SKU...</span>
            </span>
            <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-500 shrink-0">
              Ctrl K
            </kbd>
          </button>

          {/* Derecha: Acciones esenciales */}
          <div className="flex items-center gap-1.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              title="Abrir Copiloto IA"
              className="md:hidden h-9 px-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-1 shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>IA</span>
            </button>

            {canInstallPwa && (
              <button
                type="button"
                onClick={() => void installPwa()}
                title="Instalar Ambu-lzflota como aplicación en este dispositivo"
                className="flex md:hidden h-9 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold items-center justify-center gap-1 shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Instalar</span>
              </button>
            )}

            {/* Toggle Modo Escritorio Multi-Ventana (PC y Tablet) */}
            <button
              type="button"
              onClick={() => setDesktopWindowsMode((v) => !v)}
              title={
                isWindowsModeActive
                  ? 'Salir del Modo Ventanas flotantes (volver a vista clásica)'
                  : 'Activar Modo Escritorio con ventanas flotantes y mosaico (PC / Tablet)'
              }
              className={`hidden md:flex relative h-9 px-2.5 rounded-xl text-xs font-bold items-center justify-center gap-1.5 border transition ${
                isWindowsModeActive
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
            >
              <AppWindow className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Ventanas</span>
            </button>

            {/* Toggle Tablón lateral acoplado en PC (lg+) / deslizable en Tablet (md) en vista clásica */}
            {!isWindowsModeActive &&
              (activeTab === 'pizarra' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setDockedBoardOpen((v) => !v)}
                    title={
                      dockedBoardOpen
                        ? 'Ocultar panel lateral del Tablón Común'
                        : 'Mostrar Tablón Común acoplado a la derecha'
                    }
                    className={`hidden lg:flex relative h-9 px-2.5 rounded-xl text-xs font-bold items-center justify-center gap-1.5 border transition ${
                      dockedBoardOpen
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                    }`}
                  >
                    <PanelRight className="w-3.5 h-3.5" />
                    <span>Tablón</span>
                    {sharedBoardPendingCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-white text-[10px] font-black leading-none ${
                          sharedBoardHasUrgent ? 'bg-rose-600' : 'bg-indigo-500'
                        }`}
                      >
                        {sharedBoardPendingCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabletBoardDrawerOpen(true)}
                    title="Abrir panel rápido del Tablón Común"
                    className="hidden md:flex lg:hidden relative h-9 px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold items-center justify-center gap-1.5 transition"
                  >
                    <PanelRight className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Tablón</span>
                    {sharedBoardPendingCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-white text-[10px] font-black leading-none ${
                          sharedBoardHasUrgent ? 'bg-rose-600' : 'bg-indigo-600'
                        }`}
                      >
                        {sharedBoardPendingCount}
                      </span>
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('board');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  title="Abrir Tablón Común"
                  className={`hidden sm:flex relative h-9 px-2.5 rounded-xl text-xs font-bold items-center justify-center gap-1.5 border transition ${
                    activeTab === 'board'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  <Megaphone
                    className={`w-3.5 h-3.5 ${
                      activeTab === 'board' ? 'text-white' : 'text-indigo-600'
                    }`}
                  />
                  <span className="hidden lg:inline">Tablón</span>
                  {sharedBoardPendingCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-white text-[10px] font-black leading-none ${
                        sharedBoardHasUrgent ? 'bg-rose-600' : 'bg-indigo-500'
                      }`}
                    >
                      {sharedBoardPendingCount}
                    </span>
                  )}
                </button>
              ))}

            {/* Botón Actualizar visible cuando la app está instalada en PC/móvil o hay nueva versión */}
            {(isInstalledPwa || pwaUpdateAvailable) && (
              <button
                type="button"
                onClick={() => void checkAndApplyAppUpdate()}
                disabled={isCheckingUpdate}
                title={
                  pwaUpdateAvailable
                    ? 'Nueva versión lista — pulsa para actualizar ahora'
                    : 'Comprobar y actualizar la aplicación instalada'
                }
                aria-label="Actualizar aplicación"
                className={`relative h-9 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  pwaUpdateAvailable
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isCheckingUpdate ? 'animate-spin' : ''
                  } ${pwaUpdateAvailable ? 'text-white' : 'text-blue-600'}`}
                />
                <span className={pwaUpdateAvailable ? 'inline' : 'hidden xl:inline'}>
                  {isCheckingUpdate
                    ? 'Actualizando...'
                    : pwaUpdateAvailable
                    ? 'Nueva versión'
                    : 'Actualizar'}
                </span>
                {pwaUpdateAvailable && !isCheckingUpdate && (
                  <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                )}
              </button>
            )}

            {/* Selector desplegable de Paleta de Colores (Pastel, Clásicos y Gama OLED) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  setShowThemeMenu((v) => !v);
                }}
                title={`Paleta de colores: ${activeThemeOption.label}`}
                aria-label="Abrir paleta de colores"
                className={`h-9 px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold transition ${
                  showThemeMenu
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-slate-300 shrink-0 shadow-inner"
                  style={{
                    background: `linear-gradient(135deg, ${activeThemeOption.bgSwatch} 50%, ${activeThemeOption.accentSwatch} 50%)`,
                  }}
                />
                <span className="hidden 2xl:inline">
                  {activeThemeOption.shortLabel}
                </span>
              </button>

              {showThemeMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowThemeMenu(false)}
                  />
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 z-50 space-y-3 text-xs text-slate-700">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-200">
                      <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-blue-600" />
                        Paleta de colores
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowThemeMenu(false)}
                        className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                        aria-label="Cerrar paleta"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {(
                      [
                        { key: 'pastel', title: 'Gama Pastel (suave)' },
                        { key: 'classic', title: 'Clásicos' },
                        { key: 'oled', title: 'Gama OLED (Negro puro #000)' },
                      ] as const
                    ).map((section) => (
                      <div key={section.key} className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-0.5">
                          {section.title}
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {VISUAL_THEME_OPTIONS.filter(
                            (opt) => opt.group === section.key
                          ).map((opt) => {
                            const selected = visualTheme === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setVisualTheme(opt.id)}
                                className={`px-2.5 py-2 rounded-xl border flex items-center gap-2 text-left transition ${
                                  selected
                                    ? 'border-blue-600 bg-blue-50 text-blue-800 font-extrabold ring-2 ring-blue-500/25'
                                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold'
                                }`}
                              >
                                <span
                                  className="w-4 h-4 rounded-full border border-slate-300 shrink-0 shadow-inner"
                                  style={{
                                    background: `linear-gradient(135deg, ${opt.bgSwatch} 50%, ${opt.accentSwatch} 50%)`,
                                  }}
                                />
                                <span className="truncate text-[11px]">
                                  {opt.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAlertCenter(true)}
              title="Centro único de alertas"
              className="relative h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 transition"
            >
              <Bell className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-500" />
              <span className="hidden 2xl:inline">Alertas</span>
              {totalAlertsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none">
                  {totalAlertsCount}
                </span>
              )}
            </button>
            {/* Selector de Rol / Encargado Activo */}
            <div className="hidden sm:flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl px-2.5 h-9 text-xs">
              {currentRole === 'Encargado' && activeManager?.isOwner ? (
                <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              )}
              <select
                value={currentRole}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__switch_manager__') {
                    setShowPinModal(true);
                    return;
                  }
                  const nextRole = val as UserRole;
                  if (nextRole === 'Encargado' && currentRole === 'Operador') {
                    setShowPinModal(true);
                    return;
                  }
                  setCurrentRole(nextRole);
                  if (nextRole === 'Operador') {
                    setActiveManagerId(null);
                    saveActiveManagerId(null);
                  }
                  if (
                    nextRole === 'Operador' &&
                    (activeTab === 'workorders' ||
                      activeTab === 'workshops' ||
                      activeTab === 'preventive')
                  ) {
                    setActiveTab('dashboard');
                  }
                }}
                aria-label="Seleccionar rol o encargado activo"
                className="bg-transparent text-slate-900 font-bold text-xs focus:outline-none cursor-pointer"
              >
                <option value="Encargado" className="text-slate-900">
                  {currentRole === 'Encargado' && activeManager
                    ? `${activeManager.name}${activeManager.isOwner ? ' (Dueño)' : ''}`
                    : 'Encargado (PIN)'}
                </option>
                {currentRole === 'Encargado' && (
                  <option value="__switch_manager__" className="text-slate-900">
                    ↻ Cambiar encargado (PIN)...
                  </option>
                )}
                <option value="Operador" className="text-slate-900">
                  Operador
                </option>
              </select>
            </div>
            {currentRole === 'Encargado' && (
              <button
                type="button"
                onClick={() => setShowTeamModal(true)}
                title="Gestionar equipo de encargados y PINs personales"
                className="hidden md:flex relative h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold items-center justify-center gap-1.5 border border-slate-200 transition"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden 2xl:inline">PINs</span>
                {activeManager?.isOwner &&
                  managerProfiles.some((m) => m.active && !m.pinHash) && (
                    <span
                      className="w-2 h-2 rounded-full bg-amber-500"
                      title="Hay encargados pendientes de asignar PIN"
                    />
                  )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSyncDiagnostics(true)}
              title={
                isOnline
                  ? 'Abrir diagnóstico de sincronización y cola offline'
                  : 'Modo sin conexión activo: pulsa para ver cola pendiente'
              }
              className={`hidden xl:flex h-9 px-2.5 rounded-xl text-[11px] font-bold items-center gap-1.5 border transition ${
                !isOnline
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : pendingSyncKeys.length > 0
                  ? 'bg-blue-50 text-blue-800 border-blue-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>
                    {pendingSyncKeys.length > 0
                      ? `Pendiente (${pendingSyncKeys.length})`
                      : realtimeLive
                      ? 'En Vivo'
                      : 'Online'}
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>
                    Offline{pendingSyncKeys.length > 0 ? ` (${pendingSyncKeys.length})` : ''}
                  </span>
                </>
              )}
            </button>

            {/* Botón único de Herramientas / Más opciones (Móvil, Tablet y Web) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowToolsMenu((v) => !v)}
                title="Herramientas y ajustes"
                aria-label="Herramientas y ajustes"
                className={`h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
                  showToolsMenu
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                }`}
              >
                <MoreVertical className="w-4 h-4" />
                <span className="hidden xl:inline">Más</span>
              </button>

              {showToolsMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowToolsMenu(false)}
                  />
                  <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-2xl p-2 z-50 space-y-1 text-xs text-slate-700">
                    {canInstallPwa && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowToolsMenu(false);
                          void installPwa();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-between gap-2 font-bold mb-1"
                      >
                        <span className="flex items-center gap-2.5">
                          <Download className="w-4 h-4" />
                          Instalar App en PC / Móvil
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isCheckingUpdate}
                      onClick={() => {
                        setShowToolsMenu(false);
                        void checkAndApplyAppUpdate();
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 font-semibold ${
                        pwaUpdateAvailable
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <RefreshCw
                          className={`w-4 h-4 ${
                            isCheckingUpdate ? 'animate-spin' : ''
                          } ${pwaUpdateAvailable ? 'text-emerald-600' : 'text-blue-600'}`}
                        />
                        {isCheckingUpdate
                          ? 'Comprobando versión...'
                          : pwaUpdateAvailable
                          ? 'Instalar nueva versión'
                          : 'Actualizar app'}
                      </span>
                      {pwaUpdateAvailable && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold">
                          Nueva
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowGlobalSearch(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Search className="w-4 h-4 text-blue-600" />
                        Búsqueda global
                      </span>
                      <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500">
                        Ctrl K
                      </kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setBoardPipOpen((v) => !v);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <PictureInPicture2 className="w-4 h-4 text-indigo-600" />
                        Tablón flotante (PiP)
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                          boardPipOpen
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {boardPipOpen ? 'Activo' : 'Abrir'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleToggleAlarmSound();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        {alarmSoundEnabled ? (
                          <Volume2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <VolumeX className="w-4 h-4 text-slate-400" />
                        )}
                        Alarma de partes
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                          alarmSoundEnabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {alarmSoundEnabled ? 'Activa' : 'Muda'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowThemeMenu(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Palette className="w-4 h-4 text-blue-600" />
                        Paleta de colores
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-bold">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-slate-300"
                          style={{
                            background: `linear-gradient(135deg, ${activeThemeOption.bgSwatch} 50%, ${activeThemeOption.accentSwatch} 50%)`,
                          }}
                        />
                        {activeThemeOption.shortLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLargeText((v) => !v)}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Type className="w-4 h-4 text-blue-600" />
                        Tamaño de texto
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-bold">
                        {largeText ? 'Grande' : 'Normal'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowSyncDiagnostics(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Activity className="w-4 h-4 text-emerald-600" />
                        Diagnóstico Sync
                      </span>
                      {pendingSyncKeys.length > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                          {pendingSyncKeys.length} pend.
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowBackupModal(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Download className="w-4 h-4 text-blue-600" />
                        Backup y Nube
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-mono font-bold">
                        {storageStats.usagePercent}%
                      </span>
                    </button>
                    {currentRole === 'Encargado' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            setShowTeamModal(true);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                        >
                          <span className="flex items-center gap-2.5">
                            <Users className="w-4 h-4 text-amber-600" />
                            Equipo y PINs
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold truncate max-w-[90px]">
                            {activeManager?.name || 'Encargado'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowToolsMenu(false);
                            setShowAuditLog(true);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                        >
                          <span className="flex items-center gap-2.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            Auditoría
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-bold">
                            {auditLogs.length}
                          </span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowHelpModal(true);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between gap-2 font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        <HelpCircle className="w-4 h-4 text-emerald-600" />
                        Ayuda / Guía / RGPD
                      </span>
                    </button>
                    <div className="sm:hidden pt-1.5 mt-1 border-t border-slate-200 px-2 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 font-semibold">Usuario:</span>
                      <select
                        value={currentRole}
                        onChange={(e) => {
                          const val = e.target.value;
                          setShowToolsMenu(false);
                          if (val === '__switch_manager__') {
                            setShowPinModal(true);
                            return;
                          }
                          const nextRole = val as UserRole;
                          if (nextRole === 'Encargado' && currentRole === 'Operador') {
                            setShowPinModal(true);
                            return;
                          }
                          setCurrentRole(nextRole);
                          if (nextRole === 'Operador') {
                            setActiveManagerId(null);
                            saveActiveManagerId(null);
                          }
                        }}
                        className="bg-slate-100 text-slate-900 font-bold text-xs px-2 py-1 rounded-lg border border-slate-200"
                      >
                        <option value="Encargado">
                          {currentRole === 'Encargado' && activeManager
                            ? `${activeManager.name}${activeManager.isOwner ? ' (Dueño)' : ''}`
                            : 'Encargado (PIN)'}
                        </option>
                        {currentRole === 'Encargado' && (
                          <option value="__switch_manager__">
                            ↻ Cambiar encargado (PIN)...
                          </option>
                        )}
                        <option value="Operador">Operador</option>
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Bloquear aplicación / Cerrar sesión"
              className="w-9 h-9 sm:w-auto sm:px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 border border-rose-200 transition"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden xl:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content — área de trabajo integrada estilo aplicación de PC / Tablet */}
      <main
        className={`w-full flex-1 overflow-x-hidden ${
          isWindowsModeActive
            ? 'p-0'
            : activeTab === 'pizarra'
            ? 'px-3 py-3 sm:px-4 lg:p-0'
            : 'max-w-[1600px] mx-auto px-3 sm:px-5 py-4 space-y-4'
        }`}
      >
        {(pwaUpdateAvailable || incomingUnitAlert || storageStats.isWarning || quotaAlert) && (
          <div
            className={
              isWindowsModeActive
                ? 'px-3 pt-2 pb-1 space-y-2'
                : activeTab === 'pizarra'
                ? 'lg:px-4 lg:pt-3 space-y-3'
                : 'space-y-3'
            }
          >
            {pwaUpdateAvailable && (
              <PwaUpdateBanner
                onApplyUpdate={applyPwaUpdate}
                onDismiss={dismissPwaUpdate}
              />
            )}
            {incomingUnitAlert && (
              <IncomingUnitAlertBanner
                alert={incomingUnitAlert}
                onViewInPizarra={() => {
                  if (incomingUnitAlert.ambulanceId) {
                    setQrSelectedAmbId(incomingUnitAlert.ambulanceId);
                  }
                  navigateOrFocusTab('pizarra');
                  setIncomingUnitAlert(null);
                }}
                onDismiss={() => setIncomingUnitAlert(null)}
              />
            )}
            {/* Aviso automático de límite de almacenamiento local */}
            {(storageStats.isWarning || quotaAlert) && (
              <div
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                  storageStats.isCritical || quotaAlert
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-bold">
                      Aviso de límite de almacenamiento local ({storageStats.usagePercent}% ocupado —{' '}
                      {formatBytes(storageStats.usedBytes)} de {formatBytes(storageStats.maxBytes)})
                    </p>
                    <p className="text-[11px] opacity-90">
                      Te recomendamos descargar una copia de seguridad JSON o limpiar fotografías antiguas para evitar alcanzar el tope del navegador.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadJsonBackup}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 shrink-0"
                >
                  Descargar Backup JSON Ahora
                </button>
              </div>
            )}
          </div>
        )}

        <Suspense
          fallback={
            <div className="space-y-4 animate-pulse p-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-2xl bg-white border border-slate-200 p-4 space-y-2"
                  >
                    <div className="h-3 w-24 bg-slate-200 rounded" />
                    <div className="h-6 w-16 bg-slate-200 rounded" />
                  </div>
                ))}
              </div>
              <div className="h-56 rounded-2xl bg-white border border-slate-200" />
            </div>
          }
        >
          {isWindowsModeActive ? (
            <DesktopWorkspace
              windowsCatalog={desktopWindowsCatalog}
              focusRequest={windowFocusRequest}
              isPipOpen={boardPipOpen}
              onTogglePip={() => setBoardPipOpen((v) => !v)}
              onExitWindowsMode={() => setDesktopWindowsMode(false)}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && renderDashboardView()}

              {activeTab === 'pizarra' && (
                <div className="flex flex-col lg:flex-row items-stretch lg:min-h-[calc(100vh-84px)] lg:divide-x lg:divide-slate-200">
                  <div className="flex-1 min-w-0 w-full">
                    {renderPizarraCore(dockedBoardOpen)}
                  </div>

                  {/* Columna 3 acoplada en PC (lg+): Tablón Común siempre a la vista */}
                  {dockedBoardOpen && (
                    <aside className="hidden lg:block w-[275px] xl:w-[310px] 2xl:w-[340px] shrink-0 print:hidden">
                      <DockedBoardPanel
                        mode="docked"
                        notices={sharedBoard}
                        ambulances={activeAmbulances}
                        onAddQuickNotice={handleAddSharedBoardNotice}
                        onToggleDone={handleToggleSharedBoardDone}
                        onSelectAmbulance={(ambId) => setQrSelectedAmbId(ambId)}
                        onOpenFullBoard={() => {
                          setActiveTab('board');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        onClose={() => setDockedBoardOpen(false)}
                        onTogglePip={() => setBoardPipOpen((v) => !v)}
                        isPipOpen={boardPipOpen}
                      />
                    </aside>
                  )}
                </div>
              )}

              {/* Cajón deslizable del Tablón Común en Tablet (md) */}
              {tabletBoardDrawerOpen && activeTab === 'pizarra' && (
                <div className="hidden md:flex lg:hidden fixed inset-0 z-50 justify-end print:hidden">
                  <div
                    className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
                    onClick={() => setTabletBoardDrawerOpen(false)}
                  />
                  <div className="relative w-80 max-w-[85vw] h-full z-10">
                    <DockedBoardPanel
                      mode="drawer"
                      notices={sharedBoard}
                      ambulances={activeAmbulances}
                      onAddQuickNotice={handleAddSharedBoardNotice}
                      onToggleDone={handleToggleSharedBoardDone}
                      onSelectAmbulance={(ambId) => {
                        setQrSelectedAmbId(ambId);
                        setTabletBoardDrawerOpen(false);
                      }}
                      onOpenFullBoard={() => {
                        setTabletBoardDrawerOpen(false);
                        setActiveTab('board');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onClose={() => setTabletBoardDrawerOpen(false)}
                      onTogglePip={() => {
                        setTabletBoardDrawerOpen(false);
                        setBoardPipOpen((v) => !v);
                      }}
                      isPipOpen={boardPipOpen}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'board' && renderBoardView()}
              {(activeTab === 'fleet' || activeTab === 'preventive') &&
                renderFleetSection()}
              {activeTab === 'checklist' && renderChecklistView()}
              {(activeTab === 'workorders' || activeTab === 'workshops') &&
                renderWorkOrdersSection()}
              {activeTab === 'parts' && renderPartsView()}
            </>
          )}
        </Suspense>
      </main>

      {/* Ventana flotante siempre encima (Document PiP en PC Chrome/Edge, flotante arrastrable en Tablet) */}
      <FloatingBoardPip
        isOpen={boardPipOpen}
        onClose={() => setBoardPipOpen(false)}
        notices={sharedBoard}
        ambulances={activeAmbulances}
        onAddQuickNotice={handleAddSharedBoardNotice}
        onToggleDone={handleToggleSharedBoardDone}
        onSelectAmbulance={(ambId) => {
          setQrSelectedAmbId(ambId);
          navigateOrFocusTab('pizarra');
        }}
        onOpenFullBoard={() => {
          navigateOrFocusTab('board');
        }}
      />

      {showBackupModal && (
        <Suspense fallback={null}>
          <BackupAndSyncModal
            currentRole={currentRole}
            storageStats={storageStats}
            cloudConfig={cloudConfig}
            firebaseStatusMsg={firebaseStatusMsg}
            isSyncingFirebase={isSyncingFirebase}
            driveWebhookUrl={driveWebhookUrl}
            onDriveWebhookUrlChange={setDriveWebhookUrl}
            driveSecretToken={driveSecretToken}
            onDriveSecretTokenChange={setDriveSecretToken}
            ambulances={activeAmbulances}
            workshops={activeWorkshops}
            preventiveSchedules={activePreventiveSchedules}
            checklists={activeChecklists}
            workOrders={activeWorkOrders}
            spareParts={activeSpareParts}
            stockMovements={stockMovements}
            onDownloadJsonBackup={handleDownloadJsonBackup}
            onImportJsonBackup={handleImportJsonBackup}
            onRestoreAutoBackup={handleRestoreAutoBackup}
            firebaseUserEmail={firebaseUserEmail}
            pendingSyncCount={pendingSyncKeys.length}
            onMergeLocalAndCloud={handleMergeLocalAndCloud}
            onConnectFirebaseAndMerge={handleConnectFirebaseAndMerge}
            onPushToFirebase={handlePushToFirebase}
            onPullFromFirebase={handlePullFromFirebase}
            onSaveSharedDriveConfig={(webhookUrl, secretToken) =>
              saveSharedDriveConfigToFirebase(
                { webhookUrl, secretToken },
                currentRole,
                cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
                cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
              )
            }
            onResetAllData={async () => {
              const confirmed = window.confirm(
                '¿Seguro que quieres DEJAR TODO A CERO? Se borrarán todas las ambulancias, órdenes, preventivos, partes, repuestos y talleres tanto en este dispositivo como en Firebase.'
              );
              if (!confirmed) return;
              ambulancesRef.current = [];
              checklistsRef.current = [];
              setAmbulances([]);
              setWorkshops([]);
              setPreventiveSchedules([]);
              setChecklists([]);
              setWorkOrders([]);
              setSpareParts([]);
              setStockMovements([]);
              setClosedReports([]);
              setAuditLogs([]);
              setSharedBoard([]);
              setDismissedAlerts([]);
              safeSaveToStorage(`${STORAGE_KEY}_closed_reports`, []);
              if (cloudConfig.enabled && isOnline) {
                const pid =
                  cloudConfig.firebaseProjectId ||
                  DEFAULT_FIREBASE_CONFIG.projectId;
                const key =
                  cloudConfig.firebaseApiKey ||
                  DEFAULT_FIREBASE_CONFIG.apiKey;
                await pushFleetStateToFirebase(
                  {
                    updatedAt: new Date().toISOString(),
                    updatedByRole: currentRole,
                    ambulances: [],
                    workshops: [],
                    preventiveSchedules: [],
                    checklists: [],
                    workOrders: [],
                    spareParts: [],
                    stockMovements: [],
                    auditLogs: [],
                    sharedBoard: [],
                    dismissedAlerts: [],
                  },
                  pid,
                  key
                );
                await publishPublicPlates([], pid, key);
              }
              dirtyKeysRef.current.clear();
              savePendingSyncKeys([]);
              setPendingSyncKeys([]);
              setFirebaseStatusMsg('🧹 Todo dejado a cero (local y nube).');
              setShowBackupModal(false);
            }}
            onClose={() => setShowBackupModal(false)}
          />
        </Suspense>
      )}

      {showPinModal && (
        <Suspense fallback={null}>
          <ManagerPinModal
            managerProfiles={managerProfiles}
            currentManagerId={activeManager?.id || null}
            onSuccess={(matchedManager) => {
              setActiveManagerId(matchedManager.id);
              saveActiveManagerId(matchedManager.id);
              setCurrentRole('Encargado');
              setShowPinModal(false);
            }}
            onClose={() => setShowPinModal(false)}
          />
        </Suspense>
      )}

      {showTeamModal && currentRole === 'Encargado' && (
        <Suspense fallback={null}>
          <ManagerTeamModal
            managerProfiles={managerProfiles}
            activeManager={activeManager}
            cloudSyncEnabled={cloudConfig.enabled}
            onSaveProfiles={handleSaveManagerProfiles}
            onSwitchManager={() => setShowPinModal(true)}
            onClose={() => setShowTeamModal(false)}
          />
        </Suspense>
      )}

      {showSyncDiagnostics && (
        <Suspense fallback={null}>
          <SyncDiagnosticsModal
            isOnline={isOnline}
            realtimeLive={realtimeLive}
            pendingKeys={pendingSyncKeys}
            lastSyncedAt={cloudConfig.lastSyncedAt}
            firebaseProjectId={
              cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId
            }
            firebaseApiKey={
              cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
            }
            statusMessage={firebaseStatusMsg}
            storageStats={storageStats}
            isSyncing={isSyncingFirebase}
            onRetrySyncNow={handlePushToFirebase}
            onOpenBackupModal={() => setShowBackupModal(true)}
            onClose={() => setShowSyncDiagnostics(false)}
          />
        </Suspense>
      )}

      <MobileBottomNav
        activeTab={activeTab}
        currentRole={currentRole}
        criticalCount={criticalUnitsCount}
        boardPendingCount={sharedBoardPendingCount}
        boardHasUrgent={sharedBoardHasUrgent}
        openOrdersCount={openOrdersCount}
        onSelectTab={(tab) => {
          if (tab === 'workorders') setOrdersSubTab('orders');
          if (tab === 'fleet') setFleetSubTab('vehicles');
          setActiveTab(tab);
        }}
        onOpenMenu={() => setMobileSidebarOpen(true)}
      />

      {/* Barra de estado inferior de lado a lado estilo aplicación de PC (solo lg+) */}
      <footer className="hidden lg:flex fixed bottom-0 inset-x-0 h-8 px-4 bg-slate-50 text-slate-600 border-t border-slate-200 z-40 items-center justify-between gap-4 text-[11px] print:hidden">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setShowSyncDiagnostics(true)}
            className="flex items-center gap-1.5 font-bold text-slate-800 hover:text-blue-600 transition shrink-0"
            title="Abrir diagnóstico de sincronización"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                !isOnline
                  ? 'bg-amber-500'
                  : realtimeLive
                  ? 'bg-emerald-500'
                  : 'bg-blue-500'
              }`}
            />
            <span>
              {!isOnline
                ? 'Sin conexión'
                : realtimeLive
                ? 'Firebase En Vivo'
                : 'Online PWA'}
            </span>
          </button>
          <span className="text-slate-500 truncate">
            Flota: <strong className="text-slate-900">{activeAmbulances.length}</strong>{' '}
            ({availableUnitsCount} disp. · {inWorkshopUnitsCount} taller
            {criticalUnitsCount > 0 ? ` · ${criticalUnitsCount} críticas` : ''})
          </span>
          <button
            type="button"
            disabled={isCheckingUpdate}
            onClick={() => void checkAndApplyAppUpdate()}
            title="Comprobar si hay nueva versión y actualizar la app"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold transition shrink-0 ${
              pwaUpdateAvailable
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'text-slate-600 hover:text-blue-600 hover:bg-slate-200/70'
            }`}
          >
            <RefreshCw
              className={`w-3 h-3 ${isCheckingUpdate ? 'animate-spin' : ''}`}
            />
            <span>
              {isCheckingUpdate
                ? 'Actualizando...'
                : pwaUpdateAvailable
                ? 'Nueva versión'
                : 'Actualizar'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-500 shrink-0">
          <span>Ctrl+K Buscar</span>
          <span>1–{navItems.length} Vistas</span>
          {activeTab === 'pizarra' && (
            <>
              <span>↑↓ Coche</span>
              <span>T Tablón</span>
            </>
          )}
          <span className="text-slate-300">|</span>
          <span className="font-sans text-[10px] text-slate-500">
            Creado por <strong className="text-slate-800">Fran Callero</strong>
          </span>
        </div>
      </footer>

      {/* Botón flotante global de Agente IA (solo tablet/escritorio; en móvil va en la cabecera para no tapar controles) */}
      <button
        type="button"
        onClick={() => {
          if (isWindowsModeActive) {
            setWindowFocusRequest((prev) => ({
              id: 'ai',
              seq: (prev?.seq || 0) + 1,
            }));
          } else {
            setShowAiModal(true);
          }
        }}
        title="Abrir Agente IA de Flota (12 acciones + WhatsApp y Correo)"
        className={`hidden md:flex fixed ${
          isWindowsModeActive
            ? 'bottom-14 lg:bottom-[86px]'
            : 'bottom-5 lg:bottom-11'
        } right-5 z-40 px-4 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-extrabold items-center justify-center gap-2 shadow-xl shadow-indigo-950/30 ring-2 ring-white/30 print:hidden`}
      >
        <Sparkles className="w-4 h-4" />
        <span>Agente IA</span>
      </button>

      {showAiModal && (
        <Suspense fallback={null}>
          <AiAssistantModal
            fleetContext={{
              ambulances: activeAmbulances,
              workshops: activeWorkshops,
              workOrders: activeWorkOrders,
              checklists: activeChecklists,
              preventiveSchedules: activePreventiveSchedules,
              spareParts: activeSpareParts,
              sharedBoard,
              defaultEmail: firebaseUserEmail || undefined,
            }}
            currentRole={currentRole}
            cloudSyncEnabled={cloudConfig.enabled}
            onSaveSharedGeminiKey={(newKey) =>
              saveSharedGeminiApiKeyToFirebase(
                newKey,
                currentRole,
                cloudConfig.firebaseProjectId || DEFAULT_FIREBASE_CONFIG.projectId,
                cloudConfig.firebaseApiKey || DEFAULT_FIREBASE_CONFIG.apiKey
              )
            }
            onExecuteAiAction={handleExecuteAiAction}
            onClose={() => setShowAiModal(false)}
          />
        </Suspense>
      )}

      {showBreakdownReportModal && (
        <Suspense fallback={null}>
          <BreakdownReportModal
            ambulances={activeAmbulances}
            workOrders={activeWorkOrders}
            checklists={activeChecklists}
            workshops={activeWorkshops}
            onClose={() => setShowBreakdownReportModal(false)}
          />
        </Suspense>
      )}

      {showGlobalSearch && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            ambulances={activeAmbulances}
            workOrders={activeWorkOrders}
            workshops={activeWorkshops}
            spareParts={activeSpareParts}
            checklists={activeChecklists}
            onNavigate={(tab, ambId) => {
              if (ambId) setQrSelectedAmbId(ambId);
              if (
                currentRole === 'Operador' &&
                (tab === 'workorders' || tab === 'workshops')
              ) {
                setActiveTab('fleet');
              } else {
                setActiveTab(tab);
              }
              setShowGlobalSearch(false);
            }}
            onClose={() => setShowGlobalSearch(false)}
          />
        </Suspense>
      )}

      {showAlertCenter && (
        <AlertCenterModal
          ambulances={activeAmbulances}
          preventiveSchedules={activePreventiveSchedules}
          spareParts={activeSpareParts}
          workOrders={activeWorkOrders}
          workshops={activeWorkshops}
          dismissedAlerts={dismissedAlerts}
          onDismissAlert={handleDismissAlert}
          onDismissAlertsBulk={handleDismissAlertsBulk}
          onRestoreDismissedAlert={handleRestoreDismissedAlert}
          onRestoreAllDismissedAlerts={handleRestoreAllDismissedAlerts}
          onQuickCompletePreventive={handleQuickCompletePreventiveFromAlert}
          onQuickMarkBatteryOk={handleQuickMarkBatteryOk}
          onQuickMarkTireOk={handleQuickMarkTireOk}
          onNavigate={(tab, ambId) => {
            if (ambId) setQrSelectedAmbId(ambId);
            if (
              currentRole === 'Operador' &&
              (tab === 'workorders' || tab === 'preventive')
            ) {
              setActiveTab('fleet');
            } else {
              setActiveTab(tab);
            }
            setShowAlertCenter(false);
          }}
          onClose={() => setShowAlertCenter(false)}
        />
      )}

      {showAuditLog && (
        <Suspense fallback={null}>
          <AuditLogModal
            logs={auditLogs}
            onClose={() => setShowAuditLog(false)}
          />
        </Suspense>
      )}

      {showHelpModal && (
        <Suspense fallback={null}>
          <HelpAndOnboardingModal
            currentRole={currentRole}
            onClose={() => setShowHelpModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
