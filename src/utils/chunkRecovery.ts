const CHUNK_RELOAD_GUARD_KEY = 'ambufleet_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'unable to preload css',
  'chunkloaderror',
  'loading chunk',
];

export const isDynamicImportChunkError = (error: unknown): boolean => {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  const lower = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
};

/**
 * Intenta activar un Service Worker en espera y recargar la app una sola vez
 * (con enfriamiento de 15 s) cuando un despliegue nuevo deja obsoletos los hashes JS.
 */
export const tryAutoReloadForChunkError = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  try {
    const lastReloadRaw = sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY);
    const lastReloadMs = lastReloadRaw ? Number(lastReloadRaw) : 0;
    if (
      Number.isFinite(lastReloadMs) &&
      lastReloadMs > 0 &&
      Date.now() - lastReloadMs < CHUNK_RELOAD_COOLDOWN_MS
    ) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Si sessionStorage no está disponible, evitar bucle infinito
    return false;
  }

  void forceCleanReload();
  return true;
};

/**
 * Limpia cachés antiguas del Service Worker, activa la versión en espera y recarga.
 */
export const forceCleanReload = async (): Promise<void> => {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update().catch(() => undefined);
    }
  } catch {
    // ignorar
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignorar
  }

  window.location.reload();
};
