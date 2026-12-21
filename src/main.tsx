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
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        const notifyUpdate = (worker: ServiceWorker | null) => {
          if (!worker) return;
          window.dispatchEvent(new CustomEvent('ambufleet:sw-update'));
          window.addEventListener(
            'ambufleet:sw-apply-update',
            () => {
              worker.postMessage({ type: 'SKIP_WAITING' });
            },
            { once: true }
          );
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
