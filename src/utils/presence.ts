import { UserRole } from '../types';

export type PresenceDeviceType = 'Móvil' | 'Tablet' | 'PC';

export interface PresenceSession {
  clientId: string;
  actorLabel: string;
  role: UserRole;
  email: string;
  deviceType: PresenceDeviceType;
  activeTab: string;
  lastSeenAt: string;
  online: boolean;
}

export interface PresenceSessionView extends PresenceSession {
  isSelf: boolean;
}

export const PRESENCE_HEARTBEAT_MS = 60_000;
export const PRESENCE_ONLINE_TTL_MS = 150_000; // 2.5 min
export const PRESENCE_RECENT_TTL_MS = 15 * 60_000; // 15 min
export const PRESENCE_STALE_PRUNE_MS = 24 * 60 * 60_000; // 24 h

const TAB_LABELS: Record<string, string> = {
  pizarra: 'Pizarra',
  board: 'Tablón Común',
  dashboard: 'Resumen',
  fleet: 'Flota',
  preventive: 'Preventivo',
  checklist: 'Partes / Checklists',
  workorders: 'Órdenes de taller',
  workshops: 'Talleres',
  parts: 'Repuestos',
};

export const getTabDisplayLabel = (tab: string): string =>
  TAB_LABELS[tab] || tab || 'Pizarra';

export const detectDeviceType = (
  userAgent?: string,
  viewportWidth?: number
): PresenceDeviceType => {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  const width =
    typeof viewportWidth === 'number'
      ? viewportWidth
      : typeof window !== 'undefined'
        ? window.innerWidth
        : 1280;

  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return 'Tablet';
  }
  if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return 'Móvil';
  }
  if (width > 0 && width < 640) return 'Móvil';
  if (width >= 640 && width < 1024) return 'Tablet';
  return 'PC';
};

export const sanitizePresenceSession = (
  clientId: string,
  raw: unknown
): PresenceSession | null => {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const lastSeenAt = typeof obj.lastSeenAt === 'string' ? obj.lastSeenAt : '';
  if (!lastSeenAt || Number.isNaN(Date.parse(lastSeenAt))) return null;

  const role: UserRole = obj.role === 'Encargado' ? 'Encargado' : 'Operador';
  const deviceType: PresenceDeviceType =
    obj.deviceType === 'Móvil' || obj.deviceType === 'Tablet' || obj.deviceType === 'PC'
      ? obj.deviceType
      : 'PC';

  return {
    clientId: typeof obj.clientId === 'string' && obj.clientId ? obj.clientId : clientId,
    actorLabel:
      typeof obj.actorLabel === 'string' && obj.actorLabel.trim()
        ? obj.actorLabel.trim()
        : role,
    role,
    email: typeof obj.email === 'string' ? obj.email : '',
    deviceType,
    activeTab:
      typeof obj.activeTab === 'string' && obj.activeTab.trim()
        ? obj.activeTab.trim()
        : 'Pizarra',
    lastSeenAt,
    online: obj.online !== false,
  };
};

export const partitionPresenceSessions = (
  rawSessions: Record<string, unknown> | null | undefined,
  localClientId: string,
  nowMs = Date.now()
): {
  online: PresenceSessionView[];
  recent: PresenceSessionView[];
  staleClientIds: string[];
} => {
  const online: PresenceSessionView[] = [];
  const recent: PresenceSessionView[] = [];
  const staleClientIds: string[] = [];

  if (!rawSessions || typeof rawSessions !== 'object') {
    return { online, recent, staleClientIds };
  }

  for (const [key, raw] of Object.entries(rawSessions)) {
    const parsed = sanitizePresenceSession(key, raw);
    if (!parsed) {
      staleClientIds.push(key);
      continue;
    }

    const lastMs = Date.parse(parsed.lastSeenAt);
    const ageMs = Math.max(0, nowMs - lastMs);
    const isSelf = parsed.clientId === localClientId || key === localClientId;

    if (ageMs > PRESENCE_STALE_PRUNE_MS && !isSelf) {
      staleClientIds.push(key);
      continue;
    }

    const view: PresenceSessionView = {
      ...parsed,
      isSelf,
    };

    if (parsed.online && ageMs <= PRESENCE_ONLINE_TTL_MS) {
      online.push(view);
    } else if (ageMs <= PRESENCE_RECENT_TTL_MS) {
      recent.push(view);
    }
  }

  online.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });

  recent.sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));

  return { online, recent, staleClientIds };
};

export const formatRelativePresence = (
  iso: string,
  nowMs = Date.now()
): string => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 45) return 'Ahora mismo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin <= 1) return 'Hace 1 min';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  return diffHours === 1 ? 'Hace 1 h' : `Hace ${diffHours} h`;
};
