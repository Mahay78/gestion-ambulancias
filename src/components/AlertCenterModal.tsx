import React, { useMemo, useState } from 'react';
import {
  Ambulance,
  DismissedAlertRecord,
  ExternalWorkshop,
  PreventiveSchedule,
  SparePart,
  TirePosition,
  WorkOrder,
} from '../types';
import {
  AlertCategory,
  UnifiedAlert,
  buildUnifiedAlerts,
  filterActiveUnifiedAlerts,
  getActiveDismissedAlerts,
} from '../utils/alertCenter';
import {
  Bell,
  AlertTriangle,
  ArrowRight,
  X,
  CheckCircle2,
  Check,
  RotateCcw,
  Sparkles,
  Wrench,
} from 'lucide-react';

export { buildUnifiedAlerts };
export type { UnifiedAlert, AlertCategory };

interface AlertCenterModalProps {
  ambulances: Ambulance[];
  preventiveSchedules: PreventiveSchedule[];
  spareParts: SparePart[];
  workOrders: WorkOrder[];
  workshops: ExternalWorkshop[];
  dismissedAlerts?: DismissedAlertRecord[];
  onDismissAlert?: (alert: UnifiedAlert) => void;
  onDismissAlertsBulk?: (alerts: UnifiedAlert[]) => void;
  onRestoreDismissedAlert?: (alertId: string) => void;
  onRestoreAllDismissedAlerts?: () => void;
  onQuickCompletePreventive?: (scheduleId: string) => void;
  onQuickMarkBatteryOk?: (ambulanceId: string) => void;
  onQuickMarkTireOk?: (ambulanceId: string, position: TirePosition) => void;
  onNavigate: (
    tab: 'fleet' | 'preventive' | 'parts' | 'workorders',
    ambulanceId?: string
  ) => void;
  onClose: () => void;
}

const formatShortDateTime = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AlertCenterModal: React.FC<AlertCenterModalProps> = ({
  ambulances,
  preventiveSchedules,
  spareParts,
  workOrders,
  workshops,
  dismissedAlerts = [],
  onDismissAlert,
  onDismissAlertsBulk,
  onRestoreDismissedAlert,
  onRestoreAllDismissedAlerts,
  onQuickCompletePreventive,
  onQuickMarkBatteryOk,
  onQuickMarkTireOk,
  onNavigate,
  onClose,
}) => {
  const [viewTab, setViewTab] = useState<'active' | 'cleared'>('active');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AlertCategory>(
    'all'
  );
  const [confirmBulkClear, setConfirmBulkClear] = useState(false);
  const [lastAction, setLastAction] = useState<{
    message: string;
    undoAlertId?: string;
  } | null>(null);

  const allAlerts = useMemo(
    () =>
      buildUnifiedAlerts({
        ambulances,
        preventiveSchedules,
        spareParts,
        workOrders,
        workshops,
      }),
    [ambulances, preventiveSchedules, spareParts, workOrders, workshops]
  );

  const activeAlerts = useMemo(
    () => filterActiveUnifiedAlerts(allAlerts, dismissedAlerts),
    [allAlerts, dismissedAlerts]
  );

  const clearedRecords = useMemo(
    () => getActiveDismissedAlerts(dismissedAlerts),
    [dismissedAlerts]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<AlertCategory, number>();
    for (const al of activeAlerts) {
      counts.set(al.category, (counts.get(al.category) || 0) + 1);
    }
    return counts;
  }, [activeAlerts]);

  const effectiveCategory =
    categoryFilter !== 'all' && !categoryCounts.has(categoryFilter)
      ? 'all'
      : categoryFilter;

  const visibleAlerts = useMemo(
    () =>
      effectiveCategory === 'all'
        ? activeAlerts
        : activeAlerts.filter((al) => al.category === effectiveCategory),
    [activeAlerts, effectiveCategory]
  );

  const handleCleanOne = (al: UnifiedAlert) => {
    if (!onDismissAlert) return;
    setConfirmBulkClear(false);
    onDismissAlert(al);
    setLastAction({
      message:
        al.category === 'Revisión Garantía'
          ? `Garantía revisada y limpiada: ${al.title}`
          : `Alerta limpiada: ${al.title}`,
      undoAlertId: al.id,
    });
  };

  const handleCleanVisibleBulk = () => {
    if (!onDismissAlertsBulk || visibleAlerts.length === 0) return;
    const count = visibleAlerts.length;
    onDismissAlertsBulk(visibleAlerts);
    setConfirmBulkClear(false);
    setLastAction({
      message: `Se han limpiado ${count} alerta${count === 1 ? '' : 's'}.`,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-sm font-extrabold">
                Centro de Alertas Único ({activeAlerts.length})
              </h3>
              <p className="text-[11px] text-slate-300">
                Limpia avisos ya revisados o resuélvelos en 1 clic · Sincronizado en nube
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            aria-label="Cerrar centro de alertas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pestañas Activas / Limpiadas */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-200/80 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setViewTab('active');
                setConfirmBulkClear(false);
              }}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                viewTab === 'active'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activas ({activeAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewTab('cleared');
                setConfirmBulkClear(false);
              }}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                viewTab === 'cleared'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Limpiadas ({clearedRecords.length})
            </button>
          </div>

          {viewTab === 'active' &&
            onDismissAlertsBulk &&
            visibleAlerts.length > 0 &&
            !confirmBulkClear && (
              <button
                type="button"
                onClick={() => setConfirmBulkClear(true)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 font-bold text-[11px] flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                Limpiar {effectiveCategory === 'all' ? 'todas' : effectiveCategory} (
                {visibleAlerts.length})
              </button>
            )}

          {viewTab === 'cleared' &&
            onRestoreAllDismissedAlerts &&
            clearedRecords.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onRestoreAllDismissedAlerts();
                  setLastAction({
                    message: 'Todas las alertas limpiadas han sido restauradas.',
                  });
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px] flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar todas
              </button>
            )}
        </div>

        {/* Confirmación en línea para limpieza masiva */}
        {confirmBulkClear && viewTab === 'active' && (
          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-900">
              ¿Limpiar {visibleAlerts.length} alerta
              {visibleAlerts.length === 1 ? '' : 's'} visible
              {visibleAlerts.length === 1 ? '' : 's'}? Podrás restaurarlas desde «Limpiadas».
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCleanVisibleBulk}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
              >
                Sí, limpiar
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulkClear(false)}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px]"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Barra de confirmación / Deshacer */}
        {lastAction && (
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs">
            <span className="text-emerald-900 font-semibold truncate">
              ✓ {lastAction.message}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {lastAction.undoAlertId && onRestoreDismissedAlert && (
                <button
                  type="button"
                  onClick={() => {
                    onRestoreDismissedAlert(lastAction.undoAlertId!);
                    setLastAction(null);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-extrabold text-[11px]"
                >
                  Deshacer
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastAction(null)}
                className="text-emerald-700 hover:text-emerald-950 p-0.5"
                aria-label="Ocultar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Filtros por categoría (solo en Activas cuando hay más de 1 categoría) */}
        {viewTab === 'active' && categoryCounts.size > 1 && (
          <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setConfirmBulkClear(false);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition-colors ${
                effectiveCategory === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todas ({activeAlerts.length})
            </button>
            {Array.from(categoryCounts.entries()).map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setConfirmBulkClear(false);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition-colors ${
                  effectiveCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}

        {/* Listado */}
        <div className="p-4 overflow-y-auto space-y-2 text-xs flex-1">
          {viewTab === 'active' ? (
            visibleAlerts.length === 0 ? (
              <div className="py-10 text-center text-emerald-700 font-bold flex flex-col items-center gap-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
                <span>Sin alertas activas en toda la flota.</span>
                {clearedRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setViewTab('cleared')}
                    className="mt-1 text-[11px] text-slate-500 hover:text-slate-800 underline font-semibold"
                  >
                    Ver {clearedRecords.length} alerta
                    {clearedRecords.length === 1 ? '' : 's'} limpiada
                    {clearedRecords.length === 1 ? '' : 's'}
                  </button>
                )}
              </div>
            ) : (
              visibleAlerts.map((al) => (
                <div
                  key={al.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    al.severity === 'critical'
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        al.severity === 'critical'
                          ? 'text-rose-600'
                          : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        {al.category}
                      </span>
                      <p className="font-bold text-slate-900">{al.title}</p>
                      <p className="text-[11px] text-slate-600">{al.detail}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 sm:justify-end">
                    {/* Resolución real en 1 clic cuando aplica */}
                    {al.category === 'Preventivo' &&
                      al.scheduleId &&
                      onQuickCompletePreventive && (
                        <button
                          type="button"
                          onClick={() => {
                            onQuickCompletePreventive(al.scheduleId!);
                            setLastAction({
                              message: `Preventivo marcado como realizado: ${al.title}`,
                            });
                          }}
                          title="Registrar mantenimiento como hecho y pasar al siguiente ciclo"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
                        >
                          <Wrench className="w-3 h-3" />
                          Hecho
                        </button>
                      )}

                    {al.category === 'Baterías' &&
                      al.ambulanceId &&
                      onQuickMarkBatteryOk && (
                        <button
                          type="button"
                          onClick={() => {
                            onQuickMarkBatteryOk(al.ambulanceId!);
                            setLastAction({
                              message: `Baterías actualizadas a OK: ${al.title}`,
                            });
                          }}
                          title="Marcar batería motor y auxiliar como OK en la ficha de la unidad"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          Batería OK
                        </button>
                      )}

                    {al.category === 'Neumáticos' &&
                      al.ambulanceId &&
                      al.tirePosition &&
                      onQuickMarkTireOk && (
                        <button
                          type="button"
                          onClick={() => {
                            onQuickMarkTireOk(al.ambulanceId!, al.tirePosition!);
                            setLastAction({
                              message: `Neumático actualizado a OK (8 mm): ${al.title}`,
                            });
                          }}
                          title="Marcar rueda como cambiada (8 mm · OK) en la ficha de la unidad"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          Rueda OK
                        </button>
                      )}

                    {/* Limpiar / Revisada en 1 clic */}
                    {onDismissAlert && (
                      <button
                        type="button"
                        onClick={() => handleCleanOne(al)}
                        title={
                          al.category === 'Revisión Garantía'
                            ? 'Marcar garantía como revisada y quitar de alertas'
                            : 'Limpiar alerta ya revisada (volverá a avisar si cambia de ciclo o empeora)'
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-[11px] flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        {al.category === 'Revisión Garantía'
                          ? 'Revisada'
                          : 'Limpiar'}
                      </button>
                    )}

                    {/* Navegar al detalle */}
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(al.targetTab, al.ambulanceId);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-[11px] flex items-center gap-1"
                    >
                      Ver <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )
          ) : clearedRecords.length === 0 ? (
            <div className="py-10 text-center text-slate-500 font-semibold">
              No hay alertas limpiadas todavía.
            </div>
          ) : (
            <>
              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                Las alertas limpiadas no molestan en el aviso superior, pero si cambia su ciclo (nueva caducidad, menos stock o empeora la avería) volverán a avisar automáticamente.
              </p>
              {clearedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      {rec.category}
                    </span>
                    <p className="font-bold text-slate-700 line-through decoration-slate-400">
                      {rec.title}
                    </p>
                    <p className="text-[11px] text-slate-500">{rec.detail}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Limpiada por {rec.dismissedBy}
                      {rec.dismissedAt
                        ? ` · ${formatShortDateTime(rec.dismissedAt)}`
                        : ''}
                    </p>
                  </div>
                  {onRestoreDismissedAlert && (
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreDismissedAlert(rec.id);
                        setLastAction({
                          message: `Alerta restaurada: ${rec.title}`,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px] flex items-center gap-1 shrink-0 self-start sm:self-center"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restaurar
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
