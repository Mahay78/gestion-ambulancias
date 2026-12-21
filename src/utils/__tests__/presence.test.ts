import { describe, it, expect } from 'vitest';
import {
  PRESENCE_ONLINE_TTL_MS,
  PRESENCE_RECENT_TTL_MS,
  PRESENCE_STALE_PRUNE_MS,
  detectDeviceType,
  formatRelativePresence,
  getTabDisplayLabel,
  partitionPresenceSessions,
} from '../presence';

describe('presence helpers (Quién está conectado)', () => {
  it('detects device types accurately', () => {
    expect(
      detectDeviceType(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
        390
      )
    ).toBe('Móvil');
    expect(
      detectDeviceType(
        'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
        820
      )
    ).toBe('Tablet');
    expect(
      detectDeviceType(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0',
        1440
      )
    ).toBe('PC');
  });

  it('maps tab identifiers to Spanish labels', () => {
    expect(getTabDisplayLabel('pizarra')).toBe('Pizarra');
    expect(getTabDisplayLabel('board')).toBe('Tablón Común');
    expect(getTabDisplayLabel('workorders')).toBe('Órdenes de taller');
    expect(getTabDisplayLabel('parts')).toBe('Repuestos');
  });

  it('partitions online, recent, and stale sessions and puts self first', () => {
    const nowMs = Date.parse('2026-12-21T12:00:00.000Z');
    const rawSessions = {
      'client-other': {
        clientId: 'client-other',
        actorLabel: 'Encargado (Ana)',
        role: 'Encargado',
        email: 'ana@flota.es',
        deviceType: 'Móvil',
        activeTab: 'Tablón Común',
        lastSeenAt: new Date(nowMs - 10_000).toISOString(),
        online: true,
      },
      'client-self': {
        clientId: 'client-self',
        actorLabel: 'Encargado (Mahay)',
        role: 'Encargado',
        email: 'mahay@flota.es',
        deviceType: 'PC',
        activeTab: 'Pizarra',
        lastSeenAt: new Date(nowMs - 30_000).toISOString(),
        online: true,
      },
      'client-recent-offline': {
        clientId: 'client-recent-offline',
        actorLabel: 'Operador',
        role: 'Operador',
        email: 'op@flota.es',
        deviceType: 'Móvil',
        activeTab: 'Flota',
        lastSeenAt: new Date(nowMs - 60_000).toISOString(),
        online: false,
      },
      'client-recent-idle': {
        clientId: 'client-recent-idle',
        actorLabel: 'Encargado (Carlos)',
        role: 'Encargado',
        email: 'carlos@flota.es',
        deviceType: 'Tablet',
        activeTab: 'Órdenes de taller',
        lastSeenAt: new Date(nowMs - (PRESENCE_ONLINE_TTL_MS + 60_000)).toISOString(),
        online: true,
      },
      'client-too-old': {
        clientId: 'client-too-old',
        actorLabel: 'Operador',
        role: 'Operador',
        email: 'old@flota.es',
        deviceType: 'PC',
        activeTab: 'Resumen',
        lastSeenAt: new Date(nowMs - (PRESENCE_RECENT_TTL_MS + 60_000)).toISOString(),
        online: true,
      },
      'client-stale': {
        clientId: 'client-stale',
        actorLabel: 'Antiguo',
        role: 'Operador',
        email: 'stale@flota.es',
        deviceType: 'PC',
        activeTab: 'Pizarra',
        lastSeenAt: new Date(nowMs - (PRESENCE_STALE_PRUNE_MS + 60_000)).toISOString(),
        online: true,
      },
    };

    const result = partitionPresenceSessions(rawSessions, 'client-self', nowMs);

    expect(result.online).toHaveLength(2);
    expect(result.online[0].clientId).toBe('client-self');
    expect(result.online[0].isSelf).toBe(true);
    expect(result.online[1].clientId).toBe('client-other');

    expect(result.recent).toHaveLength(2);
    expect(result.recent.map((r) => r.clientId)).toEqual([
      'client-recent-offline',
      'client-recent-idle',
    ]);

    expect(result.staleClientIds).toEqual(['client-stale']);
  });

  it('formats relative presence strings clearly', () => {
    const nowMs = Date.parse('2026-12-21T12:00:00.000Z');
    expect(
      formatRelativePresence(new Date(nowMs - 15_000).toISOString(), nowMs)
    ).toBe('Ahora mismo');
    expect(
      formatRelativePresence(new Date(nowMs - 75_000).toISOString(), nowMs)
    ).toBe('Hace 1 min');
    expect(
      formatRelativePresence(new Date(nowMs - 5 * 60_000).toISOString(), nowMs)
    ).toBe('Hace 5 min');
  });
});
