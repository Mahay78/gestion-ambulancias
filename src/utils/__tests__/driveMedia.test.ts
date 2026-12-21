import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDriveMediaRef,
  cacheDriveMediaLocally,
  extractDriveFileId,
  getCachedDriveMediaSync,
  isDriveMediaRef,
  resetDriveMediaCacheForTests,
  resolveDriveMediaSrc,
  uploadDataUrlToDriveHardDrive,
} from '../driveMedia';
import {
  generateDriveSecretToken,
  saveDriveSecretToken,
  saveDriveWebhookUrl,
} from '../driveSync';

const SAMPLE_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=';
const SAMPLE_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB=';

describe('Google Drive Hard Drive media layer (gdrive://)', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });
    resetDriveMediaCacheForTests();
    saveDriveSecretToken('');
    saveDriveWebhookUrl('');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses and builds gdrive:// references accurately', () => {
    const ref = buildDriveMediaRef('  1AbCdEfGhIjKlMnOpQrStUv  ');
    expect(ref).toBe('gdrive://1AbCdEfGhIjKlMnOpQrStUv');
    expect(isDriveMediaRef(ref)).toBe(true);
    expect(extractDriveFileId(ref)).toBe('1AbCdEfGhIjKlMnOpQrStUv');

    expect(isDriveMediaRef(SAMPLE_JPEG)).toBe(false);
    expect(isDriveMediaRef('https://example.com/photo.jpg')).toBe(false);
    expect(isDriveMediaRef(null)).toBe(false);
  });

  it('falls back to original dataUrl without network calls when Drive token is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await uploadDataUrlToDriveHardDrive({
      dataUrl: SAMPLE_JPEG,
      fileName: 'foto.jpg',
      subfolder: 'AMB-01 (1234-ABC)',
    });

    expect(result).toBe(SAMPLE_JPEG);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uploads dataUrl to Google Drive, returns gdrive://<fileId>, and caches locally', async () => {
    saveDriveWebhookUrl('https://script.google.com/macros/s/test-deploy/exec');
    saveDriveSecretToken('secret-token-123');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        fileId: 'driveFile999888',
        fileUrl: 'https://drive.google.com/file/d/driveFile999888/view',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const ref = await uploadDataUrlToDriveHardDrive({
      dataUrl: SAMPLE_JPEG,
      fileName: 'Checklist_foto_1.jpg',
      subfolder: 'AMB-01 (1234-ABC)',
    });

    expect(ref).toBe('gdrive://driveFile999888');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getCachedDriveMediaSync(ref)).toBe(SAMPLE_JPEG);

    // Subsequent resolution hits memory cache without another network request
    const resolved = await resolveDriveMediaSrc(ref);
    expect(resolved).toBe(SAMPLE_JPEG);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves original dataUrl if Drive upload fails (zero data loss)', async () => {
    saveDriveWebhookUrl('https://script.google.com/macros/s/test-deploy/exec');
    saveDriveSecretToken('secret-token-123');

    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await uploadDataUrlToDriveHardDrive({
      dataUrl: SAMPLE_JPEG,
      fileName: 'offline.jpg',
      subfolder: 'Media_checklists',
    });

    expect(result).toBe(SAMPLE_JPEG);
  });

  it('passes through inline data URLs and https URLs unchanged', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await resolveDriveMediaSrc(SAMPLE_PNG)).toBe(SAMPLE_PNG);
    expect(
      await resolveDriveMediaSrc('https://example.com/signed-photo.jpg')
    ).toBe('https://example.com/signed-photo.jpg');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches private gdrive:// file via get_file once with concurrent deduplication', async () => {
    saveDriveWebhookUrl('https://script.google.com/macros/s/test-deploy/exec');
    saveDriveSecretToken('secret-token-123');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        fileId: 'privFile123456',
        dataUrl: SAMPLE_PNG,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const ref = buildDriveMediaRef('privFile123456');
    const [r1, r2] = await Promise.all([
      resolveDriveMediaSrc(ref),
      resolveDriveMediaSrc(ref),
    ]);

    expect(r1).toBe(SAMPLE_PNG);
    expect(r2).toBe(SAMPLE_PNG);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body || '{}'));
    expect(sentBody).toMatchObject({
      action: 'get_file',
      fileId: 'privFile123456',
      token: 'secret-token-123',
    });
  });

  it('returns cached media immediately and returns null cleanly on Drive fetch failure', async () => {
    await cacheDriveMediaLocally('cachedFile777', SAMPLE_JPEG);
    expect(await resolveDriveMediaSrc('gdrive://cachedFile777')).toBe(SAMPLE_JPEG);

    saveDriveWebhookUrl('https://script.google.com/macros/s/test-deploy/exec');
    saveDriveSecretToken('secret-token-123');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: false, error: 'Archivo no encontrado' }),
      })
    );

    expect(await resolveDriveMediaSrc('gdrive://missingFile000')).toBeNull();
  });

  it('generates strong alphanumeric Drive secret tokens with safe length bounds', () => {
    const t1 = generateDriveSecretToken();
    const t2 = generateDriveSecretToken();
    expect(t1).toHaveLength(32);
    expect(t2).toHaveLength(32);
    expect(t1).not.toBe(t2);
    expect(/^[A-Za-z0-9]+$/.test(t1)).toBe(true);
    expect(generateDriveSecretToken(8)).toHaveLength(24);
  });
});
