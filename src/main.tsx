import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { tryAutoReloadForChunkError } from './utils/chunkRecovery'
import './index.css'

window.addEventListener('vite:preloadError', (event) => {
  if (tryAutoReloadForChunkError()) {
    event.preventDefault()
  }
})

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let refreshing = false;
    let waitingWorker: ServiceWorker | null = null;
    let lastUpdateCheckAt = Date.now();

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('ambufleet:sw-apply-update', () => {
      if (waitingWorker) {
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      }
    });

    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        const notifyUpdate = (worker: ServiceWorker | null) => {
          if (!worker) return;
          waitingWorker = worker;
          window.dispatchEvent(new CustomEvent('ambufleet:sw-update'));
        };

        if (registration.waiting && navigator.serviceWorker.controller) {
          notifyUpdate(registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              notifyUpdate(installing);
            }
          });
        });

        const checkForSwUpdate = () => {
          if (!navigator.onLine) return;
          lastUpdateCheckAt = Date.now();
          registration.update().catch(() => {
            // Ignorar fallos temporales de red al comprobar actualización
          });
        };

        document.addEventListener('visibilitychange', () => {
          if (
            document.visibilityState === 'visible' &&
            Date.now() - lastUpdateCheckAt > 5 * 60 * 1000
          ) {
            checkForSwUpdate();
          }
        });

        window.setInterval(checkForSwUpdate, 30 * 60 * 1000);
      })
      .catch((err) =>
        console.warn('[AmbuFleet SW] Error al registrar Service Worker:', err)
      );
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
