import { idbGet, idbSet } from './indexedDbStorage';
import {
  fetchFileDataUrlFromGoogleDrive,
  getDriveSecretToken,
  getDriveWebhookUrl,
  uploadToGoogleDrive,
} from './driveSync';

export const GDRIVE_MEDIA_PREFIX = 'gdrive://';
const IDB_MEDIA_PREFIX = 'ambufleet_gdrive_media_';

const memoryMediaCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

export const isDriveMediaRef = (val: unknown): val is string =>
  typeof val === 'string' && val.startsWith(GDRIVE_MEDIA_PREFIX);

export const extractDriveFileId = (ref: string): string =>
  ref.startsWith(GDRIVE_MEDIA_PREFIX)
    ? ref.slice(GDRIVE_MEDIA_PREFIX.length).trim()
    : ref.trim();

export const buildDriveMediaRef = (fileId: string): string =>
  `${GDRIVE_MEDIA_PREFIX}${fileId.trim()}`;

export const isDriveHardDriveConfigured = (): boolean =>
  Boolean(getDriveWebhookUrl().trim() && getDriveSecretToken().trim());

export const getCachedDriveMediaSync = (ref?: string): string | null => {
  if (!ref) return null;
  if (!isDriveMediaRef(ref)) return ref;
  const fileId = extractDriveFileId(ref);
  return memoryMediaCache.get(fileId) ?? null;
};

export const cacheDriveMediaLocally = async (
  fileId: string,
  dataUrl: string
): Promise<void> => {
  const cleanId = fileId.trim();
  if (!cleanId || !dataUrl) return;
  memoryMediaCache.set(cleanId, dataUrl);
  await idbSet(`${IDB_MEDIA_PREFIX}${cleanId}`, dataUrl);
};

/**
 * Resuelve cualquier referencia de imagen/documento:
 * - Si es `data:...` o `https://...`, la devuelve tal cual sin coste.
 * - Si es `gdrive://<fileId>`, busca primero en memoria, luego en IndexedDB (offline)
 *   y finalmente la descarga una sola vez desde Google Drive y la cachea localmente.
 */
export const resolveDriveMediaSrc = async (
  src?: string
): Promise<string | null> => {
  if (!src || typeof src !== 'string') return null;
  if (!isDriveMediaRef(src)) return src;

  const fileId = extractDriveFileId(src);
  if (!fileId) return null;

  const fromMem = memoryMediaCache.get(fileId);
  if (fromMem) return fromMem;

  const existingPromise = inFlightRequests.get(fileId);
  if (existingPromise) return existingPromise;

  const loader = (async (): Promise<string | null> => {
    try {
      const fromIdb = await idbGet<string>(`${IDB_MEDIA_PREFIX}${fileId}`);
      if (typeof fromIdb === 'string' && fromIdb.startsWith('data:')) {
        memoryMediaCache.set(fileId, fromIdb);
        return fromIdb;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return null;
      }

      const fetched = await fetchFileDataUrlFromGoogleDrive(fileId);
      if (fetched.ok && fetched.dataUrl) {
        await cacheDriveMediaLocally(fileId, fetched.dataUrl);
        return fetched.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(fileId);
    }
  })();

  inFlightRequests.set(fileId, loader);
  return loader;
};

/**
 * Sube una foto/firma/documento base64 a Google Drive y devuelve `gdrive://<fileId>`
 * cacheando la copia en IndexedDB para lectura instantánea offline.
 * Si Drive no está configurado, no hay red o falla la subida, devuelve el `dataUrl`
 * original para no perder nunca ningún dato.
 */
export const uploadDataUrlToDriveHardDrive = async (params: {
  dataUrl: string;
  fileName: string;
  subfolder: string;
}): Promise<string> => {
  const { dataUrl, fileName, subfolder } = params;
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  if (!isDriveHardDriveConfigured()) return dataUrl;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return dataUrl;

  const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  try {
    const res = await uploadToGoogleDrive({
      fileName,
      mimeType,
      base64Content: dataUrl,
      subfolder,
    });
    if (res.ok && res.fileId) {
      await cacheDriveMediaLocally(res.fileId, dataUrl);
      return buildDriveMediaRef(res.fileId);
    }
    return dataUrl;
  } catch {
    return dataUrl;
  }
};

export const resetDriveMediaCacheForTests = (): void => {
  memoryMediaCache.clear();
  inFlightRequests.clear();
};
