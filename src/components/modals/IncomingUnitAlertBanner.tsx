import React from 'react';
import { Bell } from 'lucide-react';

export interface IncomingUnitAlertData {
  plate: string;
  code: string;
  urgency: string;
  description: string;
  reporterName: string;
  ambulanceId?: string;
  count: number;
}

interface IncomingUnitAlertBannerProps {
  alert: IncomingUnitAlertData;
  onViewInPizarra: () => void;
  onDismiss: () => void;
}

export const IncomingUnitAlertBanner: React.FC<IncomingUnitAlertBannerProps> = ({
  alert,
  onViewInPizarra,
  onDismiss,
}) => (
  <div className="p-4 rounded-2xl bg-rose-600 text-white shadow-xl border-2 border-rose-300 flex flex-wrap items-center justify-between gap-3 animate-pulse">
    <div className="flex items-start gap-3 min-w-0">
      <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
        <Bell className="w-5 h-5 text-white" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-black uppercase tracking-wider text-rose-100">
          Alarma de Parte Recibido ({alert.count}) • {alert.urgency}
        </p>
        <p className="text-sm font-extrabold truncate">
          {alert.code} ({alert.plate}) — {alert.reporterName}
        </p>
        <p className="text-xs text-rose-100 truncate">{alert.description}</p>
      </div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onViewInPizarra}
        className="px-3.5 py-2 rounded-xl bg-white text-rose-700 font-black text-xs hover:bg-rose-50 shadow-sm"
      >
        Ver en Pizarra
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="px-3 py-2 rounded-xl bg-rose-800/80 hover:bg-rose-900 text-white font-bold text-xs border border-rose-400/50"
      >
        Entendido
      </button>
    </div>
  </div>
);
