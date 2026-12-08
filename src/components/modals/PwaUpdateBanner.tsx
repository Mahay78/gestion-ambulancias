import React from 'react';
import { RefreshCw, X } from 'lucide-react';

interface PwaUpdateBannerProps {
  onApplyUpdate: () => void;
  onDismiss: () => void;
}

export const PwaUpdateBanner: React.FC<PwaUpdateBannerProps> = ({
  onApplyUpdate,
  onDismiss,
}) => (
  <div className="p-3 rounded-2xl bg-blue-600 text-white shadow-lg border border-blue-400 flex flex-wrap items-center justify-between gap-2 text-xs">
    <div className="flex items-center gap-2 font-bold">
      <RefreshCw className="w-4 h-4 shrink-0" />
      <span>Hay una nueva versión de Ambu-lzflota lista para activar.</span>
    </div>
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onApplyUpdate}
        className="px-3 py-1.5 rounded-xl bg-white text-blue-700 font-extrabold hover:bg-blue-50"
      >
        Actualizar ahora
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso de actualización"
        className="p-1.5 rounded-lg bg-blue-700/70 hover:bg-blue-800 text-white"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
);
