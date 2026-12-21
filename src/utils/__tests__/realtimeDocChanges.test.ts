import { describe, expect, it } from 'vitest';
import {
  FleetCollectionKey,
  extractRemoteFleetDocChanges,
} from '../firebaseSync';

describe('extractRemoteFleetDocChanges (realtime sync filtering)', () => {
  it('ignores presence, meta, config docs, local echoes, and duplicate updatedAt', () => {
    const lastSeen = new Map<FleetCollectionKey, string>();

    // Latido de presencia + meta + eco propio -> cero recargas
    const first = extractRemoteFleetDocChanges(
      [
        {
          type: 'modified',
          id: 'presence',
          data: { sessions: {}, updatedAt: '2026-12-21T12:00:00.000Z' },
        },
        {
          type: 'modified',
          id: 'meta',
          data: { updatedAt: '2026-12-21T12:00:00.000Z', clientId: 'other' },
        },
        {
          type: 'modified',
          id: 'sharedBoard',
          data: {
            items: [{ id: 'n1' }],
            updatedAt: '2026-12-21T12:00:00.000Z',
            clientId: 'self-client',
          },
        },
      ],
      'self-client',
      lastSeen
    );

    expect(first.hasRemoteChange).toBe(false);
    expect(Object.keys(first.partial)).toHaveLength(0);

    // Cambio remoto real en sharedBoard -> entra solo sharedBoard
    const second = extractRemoteFleetDocChanges(
      [
        {
          type: 'modified',
          id: 'sharedBoard',
          data: {
            items: [{ id: 'n1' }, { id: 'n2' }],
            updatedAt: '2026-12-21T12:01:00.000Z',
            clientId: 'other-client',
          },
        },
      ],
      'self-client',
      lastSeen
    );

    expect(second.hasRemoteChange).toBe(true);
    expect(second.partial.sharedBoard).toHaveLength(2);
    expect(second.partial.ambulances).toBeUndefined();
    expect(second.latestUpdatedAt).toBe('2026-12-21T12:01:00.000Z');

    // Re-emisión duplicada del mismo updatedAt -> ignorada
    const duplicate = extractRemoteFleetDocChanges(
      [
        {
          type: 'modified',
          id: 'sharedBoard',
          data: {
            items: [{ id: 'n1' }, { id: 'n2' }],
            updatedAt: '2026-12-21T12:01:00.000Z',
            clientId: 'other-client',
          },
        },
      ],
      'self-client',
      lastSeen
    );

    expect(duplicate.hasRemoteChange).toBe(false);
  });
});
