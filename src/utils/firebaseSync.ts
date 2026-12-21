import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  User,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  FirebaseStorage,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadString,
} from 'firebase/storage';
import { submitUnitReportToDriveFallback } from './driveSync';
import {
  isDriveHardDriveConfigured,
  uploadDataUrlToDriveHardDrive,
} from './driveMedia';
import { ManagerProfile } from '../types';
import { normalizeManagerProfiles } from './managerProfiles';
import type { PresenceSession } from './presence';

export const DEFAULT_FIREBASE_CONFIG = {
  projectId: 'gestion-ambulancias-flota',
  appId: '1:201020766723:web:c227815d7a87b4fba32c36',
  storageBucket: 'gestion-ambulancias-flota.firebasestorage.app',
  apiKey: 'AIzaSyCULiQnlrBZqqcB7D_WrA9LyayoHZMh9zU',
  authDomain: 'gestion-ambulancias-flota.firebaseapp.com',
  messagingSenderId: '201020766723',
  hostingUrl: 'https://gestion-ambulancias-flota.web.app',
};

export interface FirebaseFleetPayload {
  updatedAt: string;
  updatedByRole: string;
  ambulances: unknown[];
  workshops: unknown[];
  preventiveSchedules: unknown[];
  checklists: unknown[];
  workOrders: unknown[];
  spareParts: unknown[];
  stockMovements: unknown[];
  auditLogs?: unknown[];
  sharedBoard?: unknown[];
  dismissedAlerts?: unknown[];
}

export const FLEET_COLLECTION_KEYS = [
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
] as const;

export type FleetCollectionKey = (typeof FLEET_COLLECTION_KEYS)[number];

// Identificador único de esta pestaña/dispositivo para evitar eco en onSnapshot
export const LOCAL_CLIENT_ID =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;
let cachedStorage: FirebaseStorage | null = null;

export const getFirebaseServices = (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): { app: FirebaseApp; db: Firestore; auth: Auth; storage: FirebaseStorage } => {
  const existing = getApps().find((a) => a.name === `ambufleet-${projectId}`);
  if (existing && cachedApp === existing && cachedDb && cachedAuth && cachedStorage) {
    return { app: cachedApp, db: cachedDb, auth: cachedAuth, storage: cachedStorage };
  }

  const app =
    existing ||
    initializeApp(
      {
        ...DEFAULT_FIREBASE_CONFIG,
        projectId,
        apiKey,
      },
      `ambufleet-${projectId}`
    );

  let db: Firestore;
  try {
    db = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    db = getFirestore(app);
  }

  const auth = getAuth(app);
  const storage = getStorage(app);
  cachedApp = app;
  cachedDb = db;
  cachedAuth = auth;
  cachedStorage = storage;
  return { app, db, auth, storage };
};

export const signInFirebaseWithEmail = async (
  email: string,
  password: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; user?: User; error?: string }> => {
  try {
    const { auth } = getFirebaseServices(projectId, apiKey);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return { ok: true, user: cred.user };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error al autenticar con Firebase Auth.',
    };
  }
};

export const ensureFirebaseAuthSession = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; user?: User; error?: string }> => {
  try {
    const { auth } = getFirebaseServices(projectId, apiKey);
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (auth.currentUser) {
      return { ok: true, user: auth.currentUser };
    }
    const cred = await signInAnonymously(auth);
    return { ok: true, user: cred.user };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Activa Autenticación Anónima o Email/Contraseña en Firebase Console.',
    };
  }
};

export const signOutFirebase = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<void> => {
  try {
    const { auth } = getFirebaseServices(projectId, apiKey);
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // ignorar
  }
};

export const onFirebaseAuthChanged = (
  cb: (user: User | null) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { auth } = getFirebaseServices(projectId, apiKey);
  return onAuthStateChanged(auth, cb);
};

const stripInlineVehicleDocs = (items: unknown[]): unknown[] =>
  items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const amb = item as Record<string, unknown>;
    if (!Array.isArray(amb.documents)) return item;
    return {
      ...amb,
      documents: amb.documents.map((d) => {
        if (!d || typeof d !== 'object') return d;
        const docObj = d as Record<string, unknown>;
        const { fileDataUrl, ...rest } = docObj;
        return {
          ...rest,
          hasStoredFile: Boolean(
            fileDataUrl || docObj.driveFileId || docObj.hasStoredFile
          ),
        };
      }),
    };
  });

const FIRESTORE_DOC_SOFT_LIMIT_BYTES = 850_000;

export const estimateJsonBytes = (value: unknown): number => {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
};

export interface FirebaseAuthDiagnostics {
  signedIn: boolean;
  isAnonymous: boolean;
  email: string | null;
  uid: string | null;
  projectId: string;
}

export const getFirebaseAuthDiagnostics = (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): FirebaseAuthDiagnostics => {
  try {
    const { auth } = getFirebaseServices(projectId, apiKey);
    const user = auth.currentUser;
    return {
      signedIn: Boolean(user),
      isAnonymous: Boolean(user?.isAnonymous),
      email: user?.email || null,
      uid: user?.uid || null,
      projectId,
    };
  } catch {
    return {
      signedIn: false,
      isAnonymous: false,
      email: null,
      uid: null,
      projectId,
    };
  }
};

export const isFirebaseStaffAuthenticated = (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): boolean => {
  const diag = getFirebaseAuthDiagnostics(projectId, apiKey);
  return diag.signedIn && !diag.isAnonymous && Boolean(diag.email);
};

// En plan Spark (sin coste) Firebase Storage puede no estar habilitado;
// si falla una subida por configuración/permisos, desactivamos reintentos durante la sesión.
let storageUnavailableInSession = false;

const isDataImageUrl = (val: unknown): val is string =>
  typeof val === 'string' && val.startsWith('data:image/');

const uploadInlineMediaToStorage = async (
  collectionName: string,
  itemId: string,
  fieldLabel: string,
  dataUrl: string,
  projectId: string,
  apiKey: string
): Promise<string> => {
  const ext = dataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
  const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeField = fieldLabel.replace(/[^a-zA-Z0-9_-]/g, '_');

  // 1. Prioridad sin coste: Google Drive como disco duro (15 GB gratis, privado con token)
  if (isDriveHardDriveConfigured()) {
    const driveRef = await uploadDataUrlToDriveHardDrive({
      dataUrl,
      fileName: `${safeId}_${safeField}_${Date.now()}.${ext}`,
      subfolder: `Media_${collectionName}`,
    });
    if (driveRef !== dataUrl) {
      return driveRef;
    }
  }

  // 2. Respaldo opcional: Firebase Storage (solo si está habilitado)
  if (storageUnavailableInSession) {
    return dataUrl;
  }
  try {
    const { storage } = getFirebaseServices(projectId, apiKey);
    const path = `media/${collectionName}/${safeId}/${safeField}_${Date.now()}.${ext}`;
    const fileRef = storageRef(storage, path);
    await uploadString(fileRef, dataUrl, 'data_url');
    return await getDownloadURL(fileRef);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      msg.includes('storage/') ||
      msg.includes('bucket') ||
      msg.includes('unauthorized') ||
      msg.includes('404') ||
      msg.includes('cors') ||
      msg.includes('network')
    ) {
      storageUnavailableInSession = true;
    }
    // Si Drive y Storage fallan (ej. offline), mantener el dataUrl para no perder nunca datos
    return dataUrl;
  }
};

const externalizeCollectionMedia = async (
  collectionKey: FleetCollectionKey,
  items: unknown[],
  projectId: string,
  apiKey: string
): Promise<unknown[]> => {
  if (collectionKey === 'ambulances') {
    return stripInlineVehicleDocs(items);
  }
  if (
    (!isDriveHardDriveConfigured() && storageUnavailableInSession) ||
    (collectionKey !== 'checklists' &&
      collectionKey !== 'workOrders' &&
      collectionKey !== 'sharedBoard')
  ) {
    return items;
  }

  const signatureFields = [
    'inspectorSignature',
    'workshopConformitySignature',
    'partsDeliverySignature',
  ] as const;

  return Promise.all(
    items.map(async (rawItem) => {
      if (!rawItem || typeof rawItem !== 'object') return rawItem;
      const item = { ...(rawItem as Record<string, unknown>) };
      const itemId = String(item.id || `item_${Date.now()}`);

      if (isDataImageUrl(item.photoUrl)) {
        item.photoUrl = await uploadInlineMediaToStorage(
          collectionKey,
          itemId,
          'photo',
          item.photoUrl,
          projectId,
          apiKey
        );
      }

      if (Array.isArray(item.photos)) {
        item.photos = await Promise.all(
          item.photos.map(async (photo, idx) =>
            isDataImageUrl(photo)
              ? uploadInlineMediaToStorage(
                  collectionKey,
                  itemId,
                  `photo_${idx}`,
                  photo,
                  projectId,
                  apiKey
                )
              : photo
          )
        );
      }

      if (collectionKey === 'checklists' && Array.isArray(item.items)) {
        item.items = await Promise.all(
          item.items.map(async (sub, idx) => {
            if (!sub || typeof sub !== 'object') return sub;
            const subObj = sub as Record<string, unknown>;
            if (!isDataImageUrl(subObj.photoUrl)) return sub;
            const url = await uploadInlineMediaToStorage(
              collectionKey,
              itemId,
              `item_${idx}`,
              subObj.photoUrl,
              projectId,
              apiKey
            );
            return { ...subObj, photoUrl: url };
          })
        );
      }

      for (const field of signatureFields) {
        if (isDataImageUrl(item[field])) {
          item[field] = await uploadInlineMediaToStorage(
            collectionKey,
            itemId,
            field,
            item[field] as string,
            projectId,
            apiKey
          );
        }
      }

      return item;
    })
  );
};

const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 600
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const isPermissionOrQuota =
        msg.includes('permission') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('exceeds');
      if (isPermissionOrQuota || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
    }
  }
  throw lastError;
};

export const stripUndefinedDeep = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
};

const compactCollectionTombstones = (
  items: unknown[],
  maxAgeDays = 30,
  nowMs = Date.now()
): unknown[] => {
  const cutoffMs = nowMs - maxAgeDays * 24 * 60 * 60 * 1000;
  return items.filter((raw) => {
    if (!raw || typeof raw !== 'object') return true;
    const del = (raw as Record<string, unknown>).deletedAt;
    if (typeof del !== 'string' || !del) return true;
    const delMs = Date.parse(del);
    if (Number.isNaN(delMs)) return false;
    return delMs >= cutoffMs;
  });
};

/**
 * Sube el estado dividido en documentos independientes dentro de `ambufleet_sync`
 * para evitar el límite de 1 MB de un único documento y permitir sincronización granular.
 * Externaliza automáticamente fotos y firmas base64 a Google Drive / Firebase Storage.
 */
export const pushFleetStateToFirebase = async (
  payload: FirebaseFleetPayload,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey,
  onlyKeys?: FleetCollectionKey[]
): Promise<{
  ok: boolean;
  timestamp: string;
  warning?: string;
  error?: string;
}> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);

    const keysToPush =
      onlyKeys && onlyKeys.length > 0 ? onlyKeys : [...FLEET_COLLECTION_KEYS];

    const warnings: string[] = [];

    await Promise.all(
      keysToPush.map(async (key) => {
        const rawItems = compactCollectionTombstones(payload[key] || [], 30);
        const items = await externalizeCollectionMedia(
          key,
          rawItems,
          projectId,
          apiKey
        );
        const docPayload = stripUndefinedDeep({
          items,
          updatedAt: payload.updatedAt,
          updatedByRole: payload.updatedByRole,
          clientId: LOCAL_CLIENT_ID,
        });
        const bytes = estimateJsonBytes(docPayload);
        if (bytes > FIRESTORE_DOC_SOFT_LIMIT_BYTES) {
          warnings.push(
            `Colección "${key}" cerca del límite de 1 MB (${Math.round(bytes / 1024)} KB).`
          );
        }
        return retryWithBackoff(() =>
          setDoc(doc(db, 'ambufleet_sync', key), docPayload)
        );
      })
    );

    await retryWithBackoff(() =>
      setDoc(doc(db, 'ambufleet_sync', 'meta'), {
        updatedAt: payload.updatedAt,
        updatedByRole: payload.updatedByRole,
        clientId: LOCAL_CLIENT_ID,
        schemaVersion: 3,
      })
    );

    return {
      ok: true,
      timestamp: payload.updatedAt,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      timestamp: payload.updatedAt,
      error:
        err instanceof Error
          ? err.message
          : 'Error al sincronizar con Cloud Firestore.',
    };
  }
};

/**
 * Descarga las colecciones desde `ambufleet_sync/*` (con fallback al documento legacy `fleet_state`).
 */
export const pullFleetStateFromFirebase = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{
  ok: boolean;
  data?: Partial<FirebaseFleetPayload>;
  error?: string;
}> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);

    const snap = await getDocs(collection(db, 'ambufleet_sync'));
    const docsMap = new Map<string, Record<string, unknown>>();
    snap.forEach((d) => docsMap.set(d.id, d.data() as Record<string, unknown>));

    const hasAnyCollection = FLEET_COLLECTION_KEYS.some((k) => docsMap.has(k));
    if (hasAnyCollection) {
      const meta = docsMap.get('meta') || {};
      const payload: Partial<FirebaseFleetPayload> = {
        updatedAt: String(meta.updatedAt || new Date().toISOString()),
        updatedByRole: String(meta.updatedByRole || 'Encargado'),
      };
      for (const key of FLEET_COLLECTION_KEYS) {
        const docData = docsMap.get(key);
        if (docData && Array.isArray(docData.items)) {
          payload[key] = docData.items;
        }
      }
      return { ok: true, data: payload };
    }

    // Fallback a documento legacy `fleet_state`
    const legacySnap = await getDoc(doc(db, 'ambufleet_sync', 'fleet_state'));
    if (legacySnap.exists()) {
      const rawJson = legacySnap.data()?.jsonPayload;
      if (typeof rawJson === 'string') {
        const parsed = JSON.parse(rawJson) as FirebaseFleetPayload;
        return { ok: true, data: parsed };
      }
    }

    return {
      ok: false,
      error:
        'Aún no hay datos guardados en la nube de Firebase. Pulsa "Subir Datos Actuales a Firebase" para inicializarla.',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al conectar con Firebase.',
    };
  }
};

export interface RealtimeDocChangeInput {
  type: 'added' | 'modified' | 'removed';
  id: string;
  data: Record<string, unknown>;
}

/**
 * Filtra únicamente cambios remotos reales en colecciones de flota (`FLEET_COLLECTION_KEYS`),
 * ignorando documentos auxiliares como `presence`, `meta`, `ai_config`, `drive_config`,
 * ecos propios (`LOCAL_CLIENT_ID`) o re-emisiones duplicadas con el mismo `updatedAt`.
 */
export const extractRemoteFleetDocChanges = (
  changes: RealtimeDocChangeInput[],
  localClientId: string,
  lastSeenByKey: Map<FleetCollectionKey, string>
): {
  partial: Partial<FirebaseFleetPayload>;
  hasRemoteChange: boolean;
  latestUpdatedAt: string;
} => {
  const partial: Partial<FirebaseFleetPayload> = {};
  let hasRemoteChange = false;
  let latestUpdatedAt = '';

  for (const change of changes) {
    if (change.type === 'removed') continue;
    const { id, data } = change;
    if (!(FLEET_COLLECTION_KEYS as readonly string[]).includes(id)) continue;
    if (data.clientId === localClientId) continue;
    if (!Array.isArray(data.items)) continue;

    const key = id as FleetCollectionKey;
    const docUpdatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : '';
    if (docUpdatedAt && lastSeenByKey.get(key) === docUpdatedAt) {
      continue;
    }

    if (docUpdatedAt) {
      lastSeenByKey.set(key, docUpdatedAt);
      if (docUpdatedAt > latestUpdatedAt) {
        latestUpdatedAt = docUpdatedAt;
      }
    }
    partial[key] = data.items;
    hasRemoteChange = true;
  }

  return { partial, hasRemoteChange, latestUpdatedAt };
};

/**
 * Suscripción en tiempo real (onSnapshot) a cambios remotos reales en `ambufleet_sync`.
 * Usa `snapshot.docChanges()` para que los latidos de `presence` u otros documentos
 * auxiliares no provoquen recargas ni fusiones fantasma cada 60 segundos.
 */
export const subscribeFleetRealtime = (
  onRemoteUpdate: (data: Partial<FirebaseFleetPayload>, updatedAt: string) => void,
  onError?: (err: string) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const colRef = collection(db, 'ambufleet_sync');
  const lastSeenByKey = new Map<FleetCollectionKey, string>();

  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.empty) return;
      const changes: RealtimeDocChangeInput[] = snapshot
        .docChanges()
        .map((c) => ({
          type: c.type,
          id: c.doc.id,
          data: c.doc.data() as Record<string, unknown>,
        }));

      const { partial, hasRemoteChange, latestUpdatedAt } =
        extractRemoteFleetDocChanges(changes, LOCAL_CLIENT_ID, lastSeenByKey);

      if (hasRemoteChange) {
        onRemoteUpdate(partial, latestUpdatedAt || new Date().toISOString());
      }
    },
    (error) => {
      if (onError) {
        onError(error.message || 'Error en suscripción en tiempo real de Firestore.');
      }
    }
  );
};

export interface PublicPlateEntry {
  id: string;
  code: string;
  plate: string;
  brand: string;
  model: string;
  mileage: number;
}

export interface UnitBreakdownReport {
  id: string;
  ambulanceId?: string;
  ambulanceCode?: string;
  plate: string;
  reporterName: string;
  mileage: number;
  reportType?: 'averia' | 'dotacion';
  urgency: 'Normal' | 'Prioritaria' | 'Inmovilización Inmediata';
  description: string;
  photos: string[];
  date: string;
  createdAtIso: string;
  status: 'pending' | 'imported';
}

export const publishPublicPlates = async (
  plates: PublicPlateEntry[],
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<void> => {
  try {
    const sig = JSON.stringify(plates);
    const sigKey = `ambufleet_plates_sig_${projectId}`;
    if (typeof localStorage !== 'undefined' && localStorage.getItem(sigKey) === sig) {
      return;
    }
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(doc(db, 'ambufleet_public', 'plates'), {
      items: plates,
      updatedAt: new Date().toISOString(),
    });
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(sigKey, sig);
    }
  } catch {
    // Silencioso si no hay conexión o auth
  }
};

export const fetchPublicPlates = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<PublicPlateEntry[] | null> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const snap = await getDoc(doc(db, 'ambufleet_public', 'plates'));
    if (snap.exists() && Array.isArray(snap.data()?.items)) {
      return snap.data().items as PublicPlateEntry[];
    }
    return null;
  } catch {
    return null;
  }
};

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`TIMEOUT:${label}`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });

const toFirestoreRestValue = (val: unknown): Record<string, unknown> => {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((v) => toFirestoreRestValue(v)) } };
  }
  return { stringValue: String(val ?? '') };
};

const submitUnitReportViaRest = async (
  reportId: string,
  sanitized: Record<string, unknown>,
  projectId: string,
  apiKey: string,
  idToken?: string
): Promise<void> => {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sanitized)) {
    fields[k] = toFirestoreRestValue(v);
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/ambufleet_unit_reports/${encodeURIComponent(
    reportId
  )}?key=${encodeURIComponent(apiKey)}`;

  const { auth } = getFirebaseServices(projectId, apiKey);
  const tokenToUse =
    idToken ||
    (auth.currentUser
      ? await auth.currentUser.getIdToken().catch(() => '')
      : '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (tokenToUse) {
    headers.Authorization = `Bearer ${tokenToUse}`;
  }

  const res = await withTimeout(
    fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields }),
    }),
    10000,
    'rest'
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} Firestore REST: ${text || res.statusText}`);
  }
};

export const submitUnitBreakdownReport = async (
  report: Omit<UnitBreakdownReport, 'status'>,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; viaDriveFallback?: boolean; error?: string }> => {
  const sanitized = Object.fromEntries(
    Object.entries({ ...report, status: 'pending' }).filter(
      ([, v]) => v !== undefined
    )
  );

  let authRes: { ok: boolean; user?: User; error?: string } = { ok: false };
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    authRes = await withTimeout(
      ensureFirebaseAuthSession(projectId, apiKey),
      4000,
      'auth'
    ).catch((authErr) => ({
      ok: false,
      error:
        authErr instanceof Error
          ? authErr.message
          : 'No se pudo iniciar sesión anónima en Firebase Auth.',
    }));

    await withTimeout(
      setDoc(doc(db, 'ambufleet_unit_reports', report.id), sanitized),
      8000,
      'setDoc'
    );
    return { ok: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isPermission =
      rawMsg.includes('permission') || rawMsg.includes('PERMISSION_DENIED');
    const isTooLarge =
      rawMsg.includes('exceeds') || rawMsg.includes('too large');

    if (isTooLarge) {
      return {
        ok: false,
        error: 'Las fotos pesan demasiado para un único envío. Prueba con menos fotos.',
      };
    }

    if (!isPermission) {
      try {
        const { auth } = getFirebaseServices(projectId, apiKey);
        const idToken = auth.currentUser
          ? await auth.currentUser.getIdToken().catch(() => undefined)
          : undefined;
        await submitUnitReportViaRest(
          report.id,
          sanitized,
          projectId,
          apiKey,
          idToken
        );
        return { ok: true };
      } catch (restErr) {
        const restMsg =
          restErr instanceof Error
            ? restErr.message
            : 'No se pudo enviar el parte a Firebase.';
        // Si Firebase agota cuota (429) o falla la red, usar respaldo gratuito en Google Drive/Sheets
        const driveRes = await submitUnitReportToDriveFallback(report);
        if (driveRes.ok) {
          return { ok: true, viaDriveFallback: true };
        }
        return {
          ok: false,
          error:
            restMsg.includes('429') || restMsg.includes('RESOURCE_EXHAUSTED')
              ? `Cuota diaria de Firebase agotada y fallo en respaldo Drive: ${driveRes.error || 'revisa el script de Drive'}`
              : restMsg.includes('TIMEOUT')
              ? 'Tiempo de espera agotado al conectar con Firebase. Revisa tu conexión a internet.'
              : restMsg,
        };
      }
    }

    // Si Firestore deniega permiso, intentar respaldo gratuito en Google Drive/Sheets
    const driveRes = await submitUnitReportToDriveFallback(report);
    if (driveRes.ok) {
      return { ok: true, viaDriveFallback: true };
    }

    const authHint = !authRes.ok
      ? ` (Sesión anónima fallida: ${authRes.error || 'activa Autenticación Anónima y añade mahay78.github.io en Dominios autorizados en Firebase Console'})`
      : '';
    return {
      ok: false,
      error: `Permiso denegado en Firestore. Verifica las reglas de ambufleet_unit_reports en Firebase Console${authHint}.`,
    };
  }
};

export const subscribePendingUnitReports = (
  onReports: (reports: UnitBreakdownReport[]) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const pendingQuery = query(
    collection(db, 'ambufleet_unit_reports'),
    where('status', '==', 'pending')
  );

  return onSnapshot(pendingQuery, (snapshot) => {
    const pending: UnitBreakdownReport[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as UnitBreakdownReport;
      if (data && data.status === 'pending') {
        pending.push({ ...data, id: docSnap.id });
      }
    });
    if (pending.length > 0) {
      onReports(pending);
    }
  });
};

export const markUnitReportImported = async (
  reportId: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<void> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(
      doc(db, 'ambufleet_unit_reports', reportId),
      { status: 'imported' },
      { merge: true }
    );
  } catch {
    // ignorar
  }
};

export const fetchLastUnitReportByPlate = async (
  plateOrCode: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<UnitBreakdownReport | null> => {
  const rawUpper = plateOrCode.trim().toUpperCase();
  const clean = rawUpper.replace(/[^A-Z0-9]/g, '');
  if (!clean) return null;
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const colRef = collection(db, 'ambufleet_unit_reports');
    const matches: UnitBreakdownReport[] = [];

    const collectFromQuery = async (field: 'plate' | 'ambulanceCode', value: string) => {
      const snap = await getDocs(query(colRef, where(field, '==', value), limit(10)));
      snap.forEach((d) => {
        const data = d.data() as UnitBreakdownReport;
        matches.push({ ...data, id: d.id });
      });
    };

    await collectFromQuery('plate', rawUpper);
    if (matches.length === 0 && clean !== rawUpper) {
      await collectFromQuery('plate', clean);
    }
    if (matches.length === 0) {
      await collectFromQuery('ambulanceCode', rawUpper);
    }

    if (matches.length === 0) return null;
    matches.sort((a, b) =>
      (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
    );
    return matches[0];
  } catch {
    return null;
  }
};

const buildVehicleDocKey = (ambulanceId: string, docType: string): string =>
  `${ambulanceId}__${docType.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

export const uploadVehicleDocToStorage = async (
  ambulanceCodeOrId: string,
  docType: string,
  fileName: string,
  fileDataUrl: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; fileUrl?: string; error?: string }> => {
  if (storageUnavailableInSession) {
    return { ok: false, error: 'Firebase Storage no habilitado en plan gratuito.' };
  }
  try {
    const { storage } = getFirebaseServices(projectId, apiKey);
    const safeUnit = ambulanceCodeOrId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeType = docType.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeFile = (fileName || 'documento').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `vehiculos/${safeUnit}/${safeType}_${Date.now()}_${safeFile}`;
    const fileRef = storageRef(storage, path);
    await uploadString(fileRef, fileDataUrl, 'data_url');
    const fileUrl = await getDownloadURL(fileRef);
    return { ok: true, fileUrl };
  } catch (err) {
    storageUnavailableInSession = true;
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error al subir el documento a Firebase Storage.',
    };
  }
};

export const saveVehicleDocFileToFirebase = async (
  ambulanceId: string,
  docType: string,
  fileName: string,
  fileDataUrl: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; skippedTooLarge?: boolean; error?: string }> => {
  if (fileDataUrl.length > 750_000) {
    return {
      ok: false,
      skippedTooLarge: true,
      error: 'Archivo > 550 KB: guardado en almacenamiento local (IndexedDB) y Google Drive.',
    };
  }
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(doc(db, 'ambufleet_vehicle_docs', buildVehicleDocKey(ambulanceId, docType)), {
      ambulanceId,
      docType,
      fileName,
      fileDataUrl,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error guardando documento en Firestore.',
    };
  }
};

export const fetchVehicleDocFileFromFirebase = async (
  ambulanceId: string,
  docType: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<string | null> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const snap = await getDoc(
      doc(db, 'ambufleet_vehicle_docs', buildVehicleDocKey(ambulanceId, docType))
    );
    if (snap.exists() && typeof snap.data()?.fileDataUrl === 'string') {
      return snap.data().fileDataUrl as string;
    }
    return null;
  } catch {
    return null;
  }
};

export interface ClosedReportFirestoreRecord {
  id: string;
  checklistId: string;
  ambulanceId: string;
  ambulanceCode: string;
  plate: string;
  reportDate: string;
  closedAt: string;
  closedAtIso: string;
  reporterName: string;
  closedBy: string;
  mileage: number;
  urgency: string;
  summary: string;
  anomalies: string[];
  resolution: string;
  closureType: 'Cierre Directo' | 'Orden de Taller';
  linkedWorkOrderCode?: string;
  workshopName?: string;
}

export const saveClosedReportToFirebase = async (
  record: ClosedReportFirestoreRecord,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(doc(db, 'ambufleet_closed_reports', record.id), record);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el parte cerrado en Firestore.',
    };
  }
};

export const subscribeClosedReports = (
  onReports: (reports: ClosedReportFirestoreRecord[]) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const colRef = collection(db, 'ambufleet_closed_reports');

  return onSnapshot(colRef, (snapshot) => {
    const list: ClosedReportFirestoreRecord[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as ClosedReportFirestoreRecord;
      if (data && data.id) {
        list.push(data);
      }
    });
    list.sort((a, b) => (b.closedAtIso > a.closedAtIso ? 1 : -1));
    onReports(list);
  });
};

export const AI_CONFIG_DOC_ID = 'ai_config';

export const extractGeminiApiKeyFromDoc = (
  data?: Record<string, unknown> | null
): string => {
  if (!data || typeof data !== 'object') return '';
  const candidates = [data.geminiApiKey, data.apiKey, data.key];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
};

export const fetchSharedGeminiApiKey = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; geminiApiKey?: string; exists?: boolean; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const snap = await getDoc(doc(db, 'ambufleet_sync', AI_CONFIG_DOC_ID));
    if (!snap.exists()) {
      return { ok: true, exists: false, geminiApiKey: '' };
    }
    return {
      ok: true,
      exists: true,
      geminiApiKey: extractGeminiApiKeyFromDoc(
        snap.data() as Record<string, unknown>
      ),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo leer la configuración de Gemini en Firebase.',
    };
  }
};

export const saveSharedGeminiApiKeyToFirebase = async (
  geminiApiKey: string,
  updatedByRole: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(doc(db, 'ambufleet_sync', AI_CONFIG_DOC_ID), {
      geminiApiKey: geminiApiKey.trim(),
      updatedAt: new Date().toISOString(),
      updatedByRole,
      clientId: LOCAL_CLIENT_ID,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la API Key de Gemini en Firebase.',
    };
  }
};

export const subscribeSharedGeminiApiKey = (
  onRemoteKey: (geminiApiKey: string) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const ref = doc(db, 'ambufleet_sync', AI_CONFIG_DOC_ID);

  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data() as Record<string, unknown>;
      onRemoteKey(extractGeminiApiKeyFromDoc(data));
    },
    () => {
      // No interrumpir la app si todavía no hay permisos o documento ai_config
    }
  );
};

export const DRIVE_CONFIG_DOC_ID = 'drive_config';

export interface SharedDriveConfig {
  webhookUrl: string;
  secretToken: string;
}

export const saveSharedDriveConfigToFirebase = async (
  config: SharedDriveConfig,
  updatedByRole: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    await setDoc(doc(db, 'ambufleet_sync', DRIVE_CONFIG_DOC_ID), {
      webhookUrl: config.webhookUrl.trim(),
      secretToken: config.secretToken.trim(),
      updatedAt: new Date().toISOString(),
      updatedByRole,
      clientId: LOCAL_CLIENT_ID,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la configuración de Drive en Firebase.',
    };
  }
};

export const subscribeSharedDriveConfig = (
  onRemoteConfig: (config: SharedDriveConfig) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const ref = doc(db, 'ambufleet_sync', DRIVE_CONFIG_DOC_ID);

  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data() as Record<string, unknown>;
      const webhookUrl =
        typeof data.webhookUrl === 'string' ? data.webhookUrl.trim() : '';
      const secretToken =
        typeof data.secretToken === 'string' ? data.secretToken.trim() : '';
      if (webhookUrl || secretToken) {
        onRemoteConfig({ webhookUrl, secretToken });
      }
    },
    () => {
      // No interrumpir la app si todavía no hay documento drive_config
    }
  );
};

export const STAFF_PROFILES_DOC_ID = 'staff_profiles';

export const pullSharedManagerProfilesFromFirebase = async (
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; exists?: boolean; profiles?: ManagerProfile[]; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const snap = await getDoc(doc(db, 'ambufleet_sync', STAFF_PROFILES_DOC_ID));
    if (!snap.exists()) {
      return { ok: true, exists: false };
    }
    const data = snap.data() as Record<string, unknown>;
    if (!Array.isArray(data.profiles)) {
      return { ok: true, exists: false };
    }
    return {
      ok: true,
      exists: true,
      profiles: normalizeManagerProfiles(data.profiles),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudieron leer los perfiles de encargados en Firebase.',
    };
  }
};

export const saveSharedManagerProfilesToFirebase = async (
  profiles: ManagerProfile[],
  updatedBy: string,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const { db } = getFirebaseServices(projectId, apiKey);
    await ensureFirebaseAuthSession(projectId, apiKey);
    const cleanProfiles = normalizeManagerProfiles(profiles).map((p) => {
      const base: Record<string, unknown> = {
        id: p.id,
        name: p.name,
        isOwner: Boolean(p.isOwner),
        active: Boolean(p.active),
      };
      if (p.pinHash) base.pinHash = p.pinHash;
      if (p.updatedAt) base.updatedAt = p.updatedAt;
      return base;
    });
    await setDoc(doc(db, 'ambufleet_sync', STAFF_PROFILES_DOC_ID), {
      profiles: cleanProfiles,
      updatedAt: new Date().toISOString(),
      updatedBy,
      clientId: LOCAL_CLIENT_ID,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los perfiles de encargados en Firebase.',
    };
  }
};

export const subscribeSharedManagerProfiles = (
  onRemoteProfiles: (profiles: ManagerProfile[]) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const ref = doc(db, 'ambufleet_sync', STAFF_PROFILES_DOC_ID);

  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data() as Record<string, unknown>;
      if (Array.isArray(data.profiles)) {
        onRemoteProfiles(normalizeManagerProfiles(data.profiles));
      }
    },
    () => {
      // No interrumpir la app si todavía no hay permisos o documento staff_profiles
    }
  );
};

// --- Presencia en tiempo real del equipo (coste €0 en ambufleet_sync/presence) ---
export const PRESENCE_DOC_ID = 'presence';

export const publishPresenceHeartbeat = async (
  session: PresenceSession,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey,
  staleClientIdsToPrune: string[] = []
): Promise<{ ok: boolean }> => {
  try {
    if (!isFirebaseStaffAuthenticated(projectId, apiKey)) {
      return { ok: false };
    }
    const { db } = getFirebaseServices(projectId, apiKey);
    const sessionsPatch: Record<string, unknown> = {
      [session.clientId]: {
        clientId: session.clientId,
        actorLabel: session.actorLabel,
        role: session.role,
        email: session.email,
        deviceType: session.deviceType,
        activeTab: session.activeTab,
        lastSeenAt: session.lastSeenAt,
        online: session.online,
      },
    };
    for (const staleId of staleClientIdsToPrune.slice(0, 10)) {
      if (staleId && staleId !== session.clientId) {
        sessionsPatch[staleId] = deleteField();
      }
    }
    await setDoc(
      doc(db, 'ambufleet_sync', PRESENCE_DOC_ID),
      {
        sessions: sessionsPatch,
        updatedAt: session.lastSeenAt,
      },
      { merge: true }
    );
    return { ok: true };
  } catch {
    return { ok: false };
  }
};

export const markPresenceOffline = async (
  clientId = LOCAL_CLIENT_ID,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey,
  removeEntry = false
): Promise<void> => {
  try {
    if (!isFirebaseStaffAuthenticated(projectId, apiKey)) return;
    const { db } = getFirebaseServices(projectId, apiKey);
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, 'ambufleet_sync', PRESENCE_DOC_ID),
      {
        sessions: {
          [clientId]: removeEntry
            ? deleteField()
            : {
                online: false,
                lastSeenAt: nowIso,
              },
        },
        updatedAt: nowIso,
      },
      { merge: true }
    );
  } catch {
    // ignorar en cierre de pestaña o pérdida de red
  }
};

export const subscribeTeamPresence = (
  onSessionsChange: (sessions: Record<string, unknown>) => void,
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey
): (() => void) => {
  const { db } = getFirebaseServices(projectId, apiKey);
  const ref = doc(db, 'ambufleet_sync', PRESENCE_DOC_ID);

  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) {
        onSessionsChange({});
        return;
      }
      const data = docSnap.data() as Record<string, unknown>;
      const sessions =
        data.sessions && typeof data.sessions === 'object'
          ? (data.sessions as Record<string, unknown>)
          : {};
      onSessionsChange(sessions);
    },
    () => {
      // No interrumpir la app si todavía no hay permisos
    }
  );
};



