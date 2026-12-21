import React, { useEffect, useMemo, useState } from 'react';
import {
  Ambulance,
  ExternalWorkshop,
  SparePart,
  UserRole,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkOrderType,
} from '../types';
import { SignaturePad } from './SignaturePad';
import { VoiceDictationButton } from './VoiceDictationButton';
import { DriveImage } from './DriveImage';
import { compressImageFile } from '../utils/imageCompression';
import {
  shareWorkOrderViaWhatsApp,
  printWorkOrderReport,
  printPartsDeliveryNote,
} from '../utils/shareAndPrint';
import { detectActiveWarranties } from '../utils/warrantyDetector';
import { getLocalDateString } from '../utils/dateUtils';
import { suggestLocalBreakdownTriage } from '../utils/aiAssistant';
import {
  WorkshopMessageMode,
  draftWorkshopMessageWithAi,
} from '../utils/aiCopilot';
import { DeleteWorkOrderOptions } from '../utils/workOrderDeletion';
import {
  DEFAULT_WORK_ORDER_FILTERS,
  WorkOrderFilterState,
  WorkOrderStatusFilter,
  buildDisplayWorkOrderTimeline,
  countActiveWorkOrderFilters,
  detectWorkOrderReincidence,
  filterWorkOrders,
  formatTimelineTimestamp,
  getWorkOrderSlaStatus,
} from '../utils/workOrderEnhancements';
import {
  Plus,
  PackagePlus,
  Camera,
  CheckCircle2,
  PenTool,
  MessageCircle,
  Printer,
  Trash2,
  Building2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  FileCheck2,
  Sparkles,
  Edit3,
  RotateCcw,
  History,
  Filter,
  Search,
  X,
  CalendarClock,
} from 'lucide-react';

interface WorkOrdersViewProps {
  ambulances: Ambulance[];
  workshops: ExternalWorkshop[];
  workOrders: WorkOrder[];
  spareParts: SparePart[];
  currentRole?: UserRole;
  defaultReporterName?: string;
  initialSelectedWoId?: string;
  onCreateWorkOrder: (wo: Omit<WorkOrder, 'id' | 'code'>) => void;
  onUpdateWorkOrderStatus: (woId: string, status: WorkOrderStatus) => void;
  onAddPartToWorkOrder: (woId: string, partId: string, quantity: number) => void;
  onRemovePartFromWorkOrder: (woId: string, partIndex: number) => void;
  onUpdateWorkOrderDetails: (
    woId: string,
    patch: Partial<
      Pick<
        WorkOrder,
        | 'ambulanceId'
        | 'workshopId'
        | 'type'
        | 'priority'
        | 'title'
        | 'description'
        | 'reportedBy'
        | 'mileageAtEntry'
        | 'entryDate'
        | 'estimatedExitDate'
        | 'exitDate'
        | 'workshopReport'
        | 'warranty'
        | 'partsDeliverySignature'
        | 'partsDeliveryDate'
        | 'partsReceivedBy'
      >
    >,
    editSummary?: string
  ) => void;
  onUpdateWorkOrderSignatureAndPhotos: (
    woId: string,
    workshopConformitySignature?: string,
    newPhotoUrl?: string
  ) => void;
  onReopenWorkOrder?: (
    woId: string,
    targetStatus: 'En taller' | 'Asignada',
    reason: string
  ) => void;
  onDeleteWorkOrder?: (woId: string, options: DeleteWorkOrderOptions) => void;
}

export const calculateDowntimeDays = (
  entryDate?: string,
  exitDate?: string,
  status?: WorkOrderStatus
): number => {
  if (!entryDate) return 0;
  const start = new Date(`${entryDate}T00:00:00`);
  if (isNaN(start.getTime())) return 0;
  const endStr =
    exitDate ||
    (status === 'Cerrada' || status === 'Reparada'
      ? entryDate
      : getLocalDateString());
  const end = new Date(`${endStr}T00:00:00`);
  if (isNaN(end.getTime())) return 0;
  const diff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 3600 * 24));
  return Math.max(0, diff);
};

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  ambulances,
  workshops,
  workOrders,
  spareParts,
  currentRole = 'Encargado',
  defaultReporterName = 'Encargado de Flota',
  initialSelectedWoId,
  onCreateWorkOrder,
  onUpdateWorkOrderStatus,
  onAddPartToWorkOrder,
  onRemovePartFromWorkOrder,
  onUpdateWorkOrderDetails,
  onUpdateWorkOrderSignatureAndPhotos,
  onReopenWorkOrder,
  onDeleteWorkOrder,
}) => {
  const [selectedWoId, setSelectedWoId] = useState<string>(
    initialSelectedWoId || workOrders[0]?.id || ''
  );
  const [filters, setFilters] = useState<WorkOrderFilterState>(
    DEFAULT_WORK_ORDER_FILTERS
  );
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  useEffect(() => {
    if (initialSelectedWoId) {
      setSelectedWoId(initialSelectedWoId);
      setFilters(DEFAULT_WORK_ORDER_FILTERS);
    }
  }, [initialSelectedWoId]);

  const [showNewModal, setShowNewModal] = useState(false);
  const [editingWo, setEditingWo] = useState<{
    id: string;
    code: string;
    ambulanceId: string;
    workshopId: string;
    type: WorkOrderType;
    priority: WorkOrderPriority;
    title: string;
    description: string;
    reportedBy: string;
    mileageAtEntry: number;
    entryDate: string;
    estimatedExitDate: string;
    warranty: string;
  } | null>(null);
  const [reopeningWo, setReopeningWo] = useState<WorkOrder | null>(null);
  const [reopenTargetStatus, setReopenTargetStatus] = useState<
    'En taller' | 'Asignada'
  >('En taller');
  const [reopenReasonInput, setReopenReasonInput] = useState('');
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [showPartsDeliveryModal, setShowPartsDeliveryModal] = useState(false);
  const [partsReceivedByInput, setPartsReceivedByInput] = useState('');
  const [confirmCloseWo, setConfirmCloseWo] = useState<WorkOrder | null>(null);
  const [closeNote, setCloseNote] = useState('');
  const [confirmDeleteWo, setConfirmDeleteWo] = useState<WorkOrder | null>(null);
  const [deleteRestoreParts, setDeleteRestoreParts] = useState<boolean>(true);
  const [deleteReopenChecklist, setDeleteReopenChecklist] = useState<boolean>(true);
  const [aiDraftModal, setAiDraftModal] = useState<{
    wo: WorkOrder;
    amb?: Ambulance;
    ws?: ExternalWorkshop;
    mode: WorkshopMessageMode;
    text: string;
    loading: boolean;
    provider?: 'gemini-free' | 'local-free';
    copied?: boolean;
  } | null>(null);

  const openAiWorkshopDrafter = async (
    wo: WorkOrder,
    amb: Ambulance | undefined,
    ws: ExternalWorkshop | undefined,
    mode: WorkshopMessageMode = 'estado'
  ) => {
    setAiDraftModal({ wo, amb, ws, mode, text: '', loading: true });
    const warranties = amb
      ? detectActiveWarranties(amb.id, amb.mileage, workOrders, workshops)
      : [];
    const res = await draftWorkshopMessageWithAi({
      wo,
      amb,
      ws,
      mode,
      activeWarranties: warranties,
    });
    setAiDraftModal((prev) =>
      prev && prev.wo.id === wo.id && prev.mode === mode
        ? { ...prev, text: res.text, provider: res.provider, loading: false }
        : prev
    );
  };

  // Selector para suministrar pieza propia a la Orden Externa activa
  const [partIdToAdd, setPartIdToAdd] = useState<string>(
    spareParts[0]?.id || ''
  );
  const [partQtyToAdd, setPartQtyToAdd] = useState<number>(1);

  const today = getLocalDateString();

  // Formulario nueva Orden de Reparación Externa
  const [newWo, setNewWo] = useState({
    ambulanceId: ambulances[0]?.id || 'amb-1',
    workshopId: workshops[0]?.id || 'ws-1',
    type: 'Correctivo (Avería)' as WorkOrderType,
    priority: 'Alta' as WorkOrderPriority,
    status: 'Asignada' as WorkOrderStatus,
    title: '',
    description: '',
    reportedBy: defaultReporterName,
    entryDate: today,
    estimatedExitDate: '',
    workshopReport: '',
    warranty: '6 meses en reparación',
  });

  useEffect(() => {
    setNewWo((prev) => ({ ...prev, reportedBy: defaultReporterName }));
  }, [defaultReporterName]);

  const overdueSlaCount = useMemo(
    () =>
      workOrders.filter(
        (w) => getWorkOrderSlaStatus(w, today).state === 'overdue'
      ).length,
    [workOrders, today]
  );

  const activeFilterCount = useMemo(
    () => countActiveWorkOrderFilters(filters),
    [filters]
  );

  const filteredOrders = useMemo(
    () => filterWorkOrders(workOrders, filters, ambulances, workshops, today),
    [workOrders, filters, ambulances, workshops, today]
  );

  const selectedWo =
    filteredOrders.find((w) => w.id === selectedWoId) ||
    workOrders.find((w) => w.id === selectedWoId) ||
    filteredOrders[0];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWo.title.trim()) return;
    const amb = ambulances.find((a) => a.id === newWo.ambulanceId);
    onCreateWorkOrder({
      ...newWo,
      estimatedExitDate: newWo.estimatedExitDate || undefined,
      createdAt: today,
      mileageAtEntry: amb?.mileage || 0,
      partsUsed: [],
    });
    setShowNewModal(false);
    setNewWo({ ...newWo, title: '', description: '', estimatedExitDate: '' });
  };

  const openEditModal = (wo: WorkOrder) => {
    setEditingWo({
      id: wo.id,
      code: wo.code,
      ambulanceId: wo.ambulanceId,
      workshopId: wo.workshopId,
      type: wo.type,
      priority: wo.priority,
      title: wo.title,
      description: wo.description,
      reportedBy: wo.reportedBy,
      mileageAtEntry: wo.mileageAtEntry,
      entryDate: wo.entryDate || wo.createdAt,
      estimatedExitDate: wo.estimatedExitDate || '',
      warranty: wo.warranty || '',
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWo || !editingWo.title.trim()) return;
    const orig = workOrders.find((w) => w.id === editingWo.id);
    const changes: string[] = [];
    if (orig) {
      if (orig.title !== editingWo.title.trim()) changes.push('título');
      if (orig.description !== editingWo.description.trim()) changes.push('descripción');
      if (orig.priority !== editingWo.priority) changes.push(`prioridad (${editingWo.priority})`);
      if (orig.type !== editingWo.type) changes.push(`tipo (${editingWo.type})`);
      if (orig.ambulanceId !== editingWo.ambulanceId) {
        const nextAmb = ambulances.find((a) => a.id === editingWo.ambulanceId);
        changes.push(`unidad (${nextAmb?.code || editingWo.ambulanceId})`);
      }
      if (orig.workshopId !== editingWo.workshopId) {
        const nextWs = workshops.find((w) => w.id === editingWo.workshopId);
        changes.push(`taller (${nextWs?.name || editingWo.workshopId})`);
      }
      if ((orig.estimatedExitDate || '') !== editingWo.estimatedExitDate) {
        changes.push(
          editingWo.estimatedExitDate
            ? `plazo SLA (${editingWo.estimatedExitDate})`
            : 'plazo SLA eliminado'
        );
      }
      if (orig.mileageAtEntry !== Number(editingWo.mileageAtEntry || 0)) {
        changes.push(`km (${Number(editingWo.mileageAtEntry || 0).toLocaleString()})`);
      }
    }

    onUpdateWorkOrderDetails(
      editingWo.id,
      {
        ambulanceId: editingWo.ambulanceId,
        workshopId: editingWo.workshopId,
        type: editingWo.type,
        priority: editingWo.priority,
        title: editingWo.title.trim(),
        description: editingWo.description.trim(),
        reportedBy: editingWo.reportedBy.trim() || 'Encargado de Flota',
        mileageAtEntry: Math.max(0, Number(editingWo.mileageAtEntry) || 0),
        entryDate: editingWo.entryDate,
        estimatedExitDate: editingWo.estimatedExitDate || undefined,
        warranty: editingWo.warranty.trim(),
      },
      changes.length > 0 ? `Modificado: ${changes.join(', ')}` : 'Datos de la orden actualizados'
    );
    setEditingWo(null);
  };

  const handleAddPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo || !partIdToAdd || partQtyToAdd <= 0) return;
    onAddPartToWorkOrder(selectedWo.id, partIdToAdd, partQtyToAdd);
    setPartQtyToAdd(1);
  };

  const handleWorkshopPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (!selectedWo) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.65);
      onUpdateWorkOrderSignatureAndPhotos(selectedWo.id, undefined, compressed);
    } catch {
      alert('No se pudo procesar la fotografía.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Barra superior de filtros combinados + buscador + creación */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                'Todas',
                'Reportada',
                'Asignada',
                'En taller',
                'Reparada',
                'Cerrada',
              ] as WorkOrderStatusFilter[]
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, status: st }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  filters.status === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
            {overdueSlaCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    status:
                      prev.status === 'Con retraso (SLA)'
                        ? 'Todas'
                        : 'Con retraso (SLA)',
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 border ${
                  filters.status === 'Con retraso (SLA)'
                    ? 'bg-rose-600 text-white border-rose-700'
                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Retraso SLA ({overdueSlaCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition ${
                showAdvancedFilters || activeFilterCount > 0
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Filtros
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Nueva Orden de Reparación Externa
            </button>
          </div>
        </div>

        {/* Buscador rápido + resumen de resultados */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, query: e.target.value }))
              }
              placeholder="Buscar por código, matrícula, avería, taller o SKU de repuesto..."
              className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-300 bg-slate-50/70 focus:bg-white text-xs"
            />
            {filters.query && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                title="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <span className="text-[11px] font-bold text-slate-500">
            Mostrando <strong className="text-slate-800">{filteredOrders.length}</strong> de{' '}
            {workOrders.length} órdenes
          </span>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_WORK_ORDER_FILTERS)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              Limpiar filtros
            </button>
          )}
        </div>

        {/* Panel desplegable de filtros combinados (Taller, Ambulancia, Prioridad, Fechas) */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Taller Externo
              </label>
              <select
                value={filters.workshopId}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, workshopId: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="Todos">Todos los talleres</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Ambulancia
              </label>
              <select
                value={filters.ambulanceId}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, ambulanceId: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="Todas">Todas las unidades</option>
                {ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} ({a.plate})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Prioridad
              </label>
              <select
                value={filters.priority}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    priority: e.target.value as WorkOrderFilterState['priority'],
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="Todas">Todas</option>
                <option value="Crítica (Urgente)">Crítica (Urgente)</option>
                <option value="Alta">Alta</option>
                <option value="Media">Media</option>
                <option value="Baja">Baja</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Entrada desde
              </label>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Entrada hasta
              </label>
              <input
                type="date"
                value={filters.dateTo}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
            </div>
          </div>
        )}
      </div>

      {/* Selector Rápido de Orden en Móvil y Tablet Vertical (< 1024px) */}
      {filteredOrders.length > 0 && (
        <div className="lg:hidden bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Seleccionar Orden Externa ({filteredOrders.length})
          </label>
          <select
            value={selectedWo?.id || ''}
            onChange={(e) => setSelectedWoId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900"
          >
            {filteredOrders.map((wo) => {
              const amb = ambulances.find((a) => a.id === wo.ambulanceId);
              return (
                <option key={wo.id} value={wo.id}>
                  {wo.code} — {amb?.code} ({amb?.plate}) • {wo.title} [{wo.status}]
                </option>
              );
            })}
          </select>
        </div>
      )}

      {/* Embudo visual de estados */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 min-w-max">
          {(
            [
              { status: 'Reportada', cls: 'bg-slate-100 text-slate-800 border-slate-300' },
              { status: 'Asignada', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
              { status: 'En taller', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
              { status: 'Reparada', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
              { status: 'Cerrada', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
            ] as const
          ).map((step, idx, arr) => {
            const count = workOrders.filter((w) => w.status === step.status).length;
            const active = filters.status === step.status;
            return (
              <React.Fragment key={step.status}>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      status: active ? 'Todas' : step.status,
                    }))
                  }
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition ${
                    active
                      ? 'ring-2 ring-blue-500 shadow-sm ' + step.cls
                      : step.cls + ' opacity-90 hover:opacity-100'
                  }`}
                >
                  <span>{step.status}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-white/80 text-[11px] font-black">
                    {count}
                  </span>
                </button>
                {idx < arr.length - 1 && (
                  <span className="text-slate-300 font-black text-xs">→</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Layout Maestro-Detalle de Órdenes de Reparación Externas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Lista de Órdenes */}
        <div className="lg:col-span-5 space-y-3">
          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
              <p>No hay órdenes de reparación que coincidan con estos filtros.</p>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_WORK_ORDER_FILTERS)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-xs"
                >
                  Limpiar todos los filtros
                </button>
              )}
            </div>
          ) : (
            filteredOrders.map((wo) => {
              const amb = ambulances.find((a) => a.id === wo.ambulanceId);
              const ws = workshops.find((w) => w.id === wo.workshopId);
              const isSelected = selectedWo?.id === wo.id;
              const totalPartsQty = wo.partsUsed.reduce(
                (acc, p) => acc + p.quantity,
                0
              );
              const downtimeDays = calculateDowntimeDays(
                wo.entryDate || wo.createdAt,
                wo.exitDate || wo.completedAt,
                wo.status
              );
              const sla = getWorkOrderSlaStatus(wo, today);

              return (
                <div
                  key={wo.id}
                  onClick={() => setSelectedWoId(wo.id)}
                  className={`p-4 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-500/20 shadow-sm'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-slate-900 text-white">
                        {wo.code}
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        {amb?.code} ({amb?.plate})
                      </span>
                      {wo.reopenedAt && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Reabierta
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                        wo.status === 'Cerrada'
                          ? 'bg-emerald-100 text-emerald-800'
                          : wo.status === 'Reparada'
                          ? 'bg-teal-100 text-teal-800'
                          : wo.status === 'En taller'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {wo.status}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 mt-2">
                    {wo.title}
                  </h3>
                  <p className="text-xs font-semibold text-blue-700 mt-0.5 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" />
                    {ws?.name || 'Taller externo pendiente de asignar'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                    {wo.description}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 font-extrabold px-2 py-0.5 rounded-full border ${
                          downtimeDays >= 10 && wo.status !== 'Cerrada'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : downtimeDays >= 4 && wo.status !== 'Cerrada'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {downtimeDays} {downtimeDays === 1 ? 'día' : 'días'} parado
                      </span>
                      {sla.state !== 'none' && (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                            sla.state === 'overdue'
                              ? 'bg-rose-100 text-rose-800 border-rose-300'
                              : sla.state === 'due_today'
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : sla.state === 'completed_late'
                              ? 'bg-orange-50 text-orange-800 border-orange-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          <CalendarClock className="w-3 h-3" />
                          {sla.label}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {wo.photos && wo.photos.length > 0 && (
                        <span className="text-blue-600 font-semibold">
                          📷 {wo.photos.length}
                        </span>
                      )}
                      <span className="font-semibold text-slate-700">
                        {totalPartsQty} repuestos
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Detalle de la Orden Externa seleccionada */}
        {selectedWo && (
          <div className="lg:col-span-7">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-6">
              {(() => {
                const amb = ambulances.find(
                  (a) => a.id === selectedWo.ambulanceId
                );
                const ws = workshops.find((w) => w.id === selectedWo.workshopId);
                const totalPartsCount = selectedWo.partsUsed.reduce(
                  (acc, p) => acc + p.quantity,
                  0
                );
                const downtimeDays = calculateDowntimeDays(
                  selectedWo.entryDate || selectedWo.createdAt,
                  selectedWo.exitDate || selectedWo.completedAt,
                  selectedWo.status
                );
                const sla = getWorkOrderSlaStatus(selectedWo, today);
                const activeWarranties = amb
                  ? detectActiveWarranties(
                      amb.id,
                      amb.mileage,
                      workOrders.filter((w) => w.id !== selectedWo.id),
                      workshops
                    )
                  : [];
                const reincidenceMatches = detectWorkOrderReincidence(
                  selectedWo,
                  workOrders,
                  workshops,
                  today
                );

                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-bold">
                            {selectedWo.code}
                          </span>
                          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700">
                            {selectedWo.type}
                          </span>
                          <span className="text-xs font-bold px-2.5 py-1 rounded bg-rose-50 text-rose-700">
                            Prioridad: {selectedWo.priority}
                          </span>
                          {sla.state !== 'none' && (
                            <span
                              className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 ${
                                sla.state === 'overdue'
                                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                                  : sla.state === 'due_today'
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : sla.state === 'completed_late'
                                  ? 'bg-orange-50 text-orange-800 border-orange-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              <CalendarClock className="w-3 h-3" />
                              {sla.label}
                            </span>
                          )}
                          {selectedWo.reopenedAt && (
                            <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                              Reabierta {selectedWo.reopenedAt}
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-bold text-slate-900 mt-2">
                          {selectedWo.title}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Unidad: <strong>{amb?.code}</strong> ({amb?.brand}{' '}
                          {amb?.model} - {amb?.plate}) • Km Entrada:{' '}
                          <strong>
                            {selectedWo.mileageAtEntry.toLocaleString()} km
                          </strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            shareWorkOrderViaWhatsApp(selectedWo, amb, ws)
                          }
                          className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp Taller
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAiWorkshopDrafter(selectedWo, amb, ws, 'estado')
                          }
                          className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
                          title="Redactar mensaje al taller con Gemini IA (estado, garantía o retraso)"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Redactar IA
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            printWorkOrderReport(selectedWo, amb, ws)
                          }
                          className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Volante Taller PDF
                        </button>
                        {selectedWo.partsUsed.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPartsReceivedByInput(
                                selectedWo.partsReceivedBy || ws?.contactPerson || ''
                              );
                              setShowPartsDeliveryModal(true);
                            }}
                            className="px-3 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-semibold flex items-center gap-1.5"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            Albarán Repuestos ({selectedWo.partsDeliverySignature ? 'Firmado' : 'Firmar / PDF'})
                          </button>
                        )}
                        {currentRole === 'Encargado' && (
                          <button
                            type="button"
                            onClick={() => openEditModal(selectedWo)}
                            className="px-3 py-2 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-600 text-xs font-semibold flex items-center gap-1.5 transition"
                            title="Editar datos principales de esta orden"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                        )}
                        {currentRole === 'Encargado' &&
                          selectedWo.status === 'Cerrada' &&
                          onReopenWorkOrder && (
                            <button
                              type="button"
                              onClick={() => {
                                setReopenTargetStatus('En taller');
                                setReopenReasonInput('');
                                setReopeningWo(selectedWo);
                              }}
                              className="px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-300 hover:border-amber-600 text-xs font-semibold flex items-center gap-1.5 transition"
                              title="Reabrir esta orden cerrada por reincidencia o cierre por error"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reabrir
                            </button>
                          )}
                        {currentRole === 'Encargado' && onDeleteWorkOrder && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteRestoreParts(true);
                              setDeleteReopenChecklist(true);
                              setConfirmDeleteWo(selectedWo);
                            }}
                            className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-semibold flex items-center gap-1.5 transition"
                            title="Eliminar esta orden de taller"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Eliminar
                          </button>
                        )}
                        <div className="w-full sm:w-auto">
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                            Estado (toca para cambiar)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                {
                                  status: 'Reportada' as WorkOrderStatus,
                                  label: '1. Reportada',
                                  activeCls: 'bg-slate-800 text-white border-slate-900',
                                },
                                {
                                  status: 'Asignada' as WorkOrderStatus,
                                  label: '2. Asignada',
                                  activeCls: 'bg-blue-600 text-white border-blue-700',
                                },
                                {
                                  status: 'En taller' as WorkOrderStatus,
                                  label: '3. En taller',
                                  activeCls: 'bg-amber-500 text-white border-amber-600',
                                },
                                {
                                  status: 'Reparada' as WorkOrderStatus,
                                  label: '4. Reparada',
                                  activeCls: 'bg-indigo-600 text-white border-indigo-700',
                                },
                                {
                                  status: 'Cerrada' as WorkOrderStatus,
                                  label: '5. Cerrada',
                                  activeCls: 'bg-emerald-600 text-white border-emerald-700',
                                },
                              ]
                            ).map((step) => {
                              const isActive = selectedWo.status === step.status;
                              return (
                                <button
                                  key={step.status}
                                  type="button"
                                  onClick={() => {
                                    if (
                                      step.status === 'Cerrada' &&
                                      selectedWo.status !== 'Cerrada'
                                    ) {
                                      setCloseNote(selectedWo.workshopReport || '');
                                      setConfirmCloseWo(selectedWo);
                                      return;
                                    }
                                    onUpdateWorkOrderStatus(
                                      selectedWo.id,
                                      step.status
                                    );
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                                    isActive
                                      ? `${step.activeCls} shadow-xs`
                                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {step.label}
                                </button>
                              );
                            })}
                            {selectedWo.status !== 'Cerrada' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCloseNote(
                                    selectedWo.workshopReport?.trim() ||
                                      'Solucionado en el momento sin necesidad de taller externo.'
                                  );
                                  setConfirmCloseWo(selectedWo);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-500 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition shadow-xs"
                                title="Cerrar esta orden ahora mismo porque se solucionó en el momento sin ir a taller"
                              >
                                ⚡ Solucionado sin taller
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Aviso de Reapertura si aplica */}
                    {selectedWo.reopenedAt && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="font-extrabold">
                            Orden reabierta el {selectedWo.reopenedAt}:
                          </strong>{' '}
                          {selectedWo.reopenReason || 'Reapertura registrada por Encargado'}
                        </div>
                      </div>
                    )}

                    {/* Detección de Reincidencias / Garantía Activa en esta Unidad */}
                    {(activeWarranties.length > 0 || reincidenceMatches.length > 0) && (
                      <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-300 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            {activeWarranties.length > 0
                              ? `Posible Garantía Activa / Reincidencia en ${amb?.code || 'esta unidad'}`
                              : `Posible Reincidencia en ${amb?.code || 'esta unidad'} (últimos 90 días)`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openAiWorkshopDrafter(selectedWo, amb, ws, 'garantia')
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3" />
                            Redactar Reclamación IA
                          </button>
                        </div>

                        {activeWarranties.slice(0, 2).map((w) => (
                          <div
                            key={`war-${w.workOrder.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/80 border border-amber-200 text-[11px]"
                          >
                            <span className="text-amber-950">
                              <strong className="text-emerald-800">Garantía vigente:</strong>{' '}
                              <strong>{w.workOrder.code}</strong> ({w.baseDate}) en{' '}
                              <strong>{w.workshop?.name || 'Taller'}</strong> — «{w.workOrder.title}» •{' '}
                              {w.daysRemaining}d restantes
                              {w.kmRemaining !== null
                                ? ` / ${w.kmRemaining.toLocaleString()} km`
                                : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedWoId(w.workOrder.id)}
                              className="text-blue-700 hover:underline font-bold shrink-0"
                            >
                              Ver {w.workOrder.code} →
                            </button>
                          </div>
                        ))}

                        {reincidenceMatches
                          .filter(
                            (m) =>
                              !activeWarranties.some(
                                (w) => w.workOrder.id === m.previousWo.id
                              )
                          )
                          .slice(0, 2)
                          .map((m) => (
                            <div
                              key={`reinc-${m.previousWo.id}`}
                              className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/80 border border-amber-200 text-[11px]"
                            >
                              <span className="text-amber-950">
                                <strong>Intervención previa hace {m.daysAgo}d:</strong>{' '}
                                <strong>{m.previousWo.code}</strong> en{' '}
                                <strong>{m.workshopName}</strong>
                                {m.sameWorkshop ? ' (mismo taller)' : ''} — «
                                {m.previousWo.title}»
                                {m.sharedKeywords.length > 0
                                  ? ` • Coincide: ${m.sharedKeywords.slice(0, 3).join(', ')}`
                                  : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedWoId(m.previousWo.id)}
                                className="text-blue-700 hover:underline font-bold shrink-0"
                              >
                                Ver {m.previousWo.code} →
                              </button>
                            </div>
                          ))}
                      </div>
                    )}

                    {/* Taller Externo Asignado y Fechas Entrada / Prevista SLA / Salida / Días Parado */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2">
                        <span className="text-slate-500 font-bold uppercase block">
                          Taller Externo Asignado
                        </span>
                        <select
                          value={selectedWo.workshopId || ''}
                          onChange={(e) =>
                            onUpdateWorkOrderDetails(selectedWo.id, {
                              workshopId: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
                        >
                          {workshops.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name} ({w.specialty})
                            </option>
                          ))}
                        </select>
                        {ws && (
                          <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                            <p>
                              Contacto: <strong>{ws.contactPerson}</strong> • Tel:{' '}
                              <strong>{ws.phone}</strong>
                            </p>
                            <p>Zona: {ws.zone}</p>
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-bold uppercase">
                            Estancia y Plazo (SLA)
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold">
                            {downtimeDays} {downtimeDays === 1 ? 'día' : 'días'} parado
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                              Entrada Taller
                            </label>
                            <input
                              type="date"
                              value={selectedWo.entryDate || selectedWo.createdAt}
                              onChange={(e) =>
                                onUpdateWorkOrderDetails(selectedWo.id, {
                                  entryDate: e.target.value,
                                })
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                              Prevista (SLA)
                            </label>
                            <input
                              type="date"
                              value={selectedWo.estimatedExitDate || ''}
                              onChange={(e) =>
                                onUpdateWorkOrderDetails(selectedWo.id, {
                                  estimatedExitDate: e.target.value || undefined,
                                })
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                              Salida Real
                            </label>
                            <input
                              type="date"
                              value={selectedWo.exitDate || ''}
                              onChange={(e) =>
                                onUpdateWorkOrderDetails(selectedWo.id, {
                                  exitDate: e.target.value || undefined,
                                })
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Motivo reportado y Garantía */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                        <span className="text-slate-500 font-bold uppercase block mb-1">
                          Motivo / Descripción de la Avería
                        </span>
                        <p className="text-slate-800">{selectedWo.description}</p>
                        <p className="text-slate-500 mt-2">
                          Reportado por: <strong>{selectedWo.reportedBy}</strong>
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2">
                        <span className="text-slate-500 font-bold uppercase flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          Garantía de la Reparación Externa
                        </span>
                        <input
                          type="text"
                          value={selectedWo.warranty || ''}
                          onChange={(e) =>
                            onUpdateWorkOrderDetails(selectedWo.id, {
                              warranty: e.target.value,
                            })
                          }
                          placeholder="Ej. 6 meses o 15.000 km en piezas y montaje"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                        />
                        <p className="text-[11px] text-slate-500">
                          Registra el plazo o condiciones de garantía indicadas por el taller externo.
                        </p>
                      </div>
                    </div>

                    {/* Informe del Taller Externo */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <label className="block text-xs font-bold uppercase text-slate-600">
                          Informe Técnico del Taller Externo
                        </label>
                        <VoiceDictationButton
                          label="Dictar Informe del Taller"
                          onTranscript={(text) =>
                            onUpdateWorkOrderDetails(selectedWo.id, {
                              workshopReport: selectedWo.workshopReport
                                ? `${selectedWo.workshopReport}. ${text}`
                                : text,
                            })
                          }
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={selectedWo.workshopReport || ''}
                        onChange={(e) =>
                          onUpdateWorkOrderDetails(selectedWo.id, {
                            workshopReport: e.target.value,
                          })
                        }
                        placeholder="Describe los trabajos realizados por el taller externo, piezas sustituidas y observaciones de entrega..."
                        className="w-full p-3 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    {/* Galería de Fotos de Avería / Reparación */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-blue-600" />
                          Fotografías de la Avería / Parte del Taller (
                          {selectedWo.photos?.length || 0})
                        </span>
                        <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          <span>Adjuntar Foto Comprimida</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleWorkshopPhotoUpload}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {selectedWo.photos && selectedWo.photos.length > 0 ? (
                        <div className="flex flex-wrap gap-3">
                          {selectedWo.photos.map((ph, idx) => (
                            <DriveImage
                              key={idx}
                              src={ph}
                              alt={`Foto Orden ${idx + 1}`}
                              onClick={() => setPreviewPhoto(ph)}
                              className="w-24 h-20 object-cover rounded-lg border border-slate-300 cursor-pointer hover:opacity-90"
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          No hay fotos adjuntas en esta orden todavía.
                        </p>
                      )}
                    </div>

                    {/* Repuestos propios suministrados al taller externo (SIN importes, descuentan stock) */}
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <PackagePlus className="w-4 h-4 text-blue-600" />
                        Repuestos Propios Suministrados al Taller Externo (Descuentan Stock)
                      </h3>

                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                              <th className="py-2.5 px-3">Pieza / Repuesto Entregado</th>
                              <th className="py-2.5 px-3">Referencia SKU</th>
                              <th className="py-2.5 px-3 text-right">
                                Cantidad Suministrada
                              </th>
                              {selectedWo.status !== 'Cerrada' && (
                                <th className="py-2.5 px-3 text-right">Devolver</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {selectedWo.partsUsed.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={selectedWo.status !== 'Cerrada' ? 4 : 3}
                                  className="py-4 text-center text-slate-400"
                                >
                                  No se han suministrado repuestos propios a esta orden externa.
                                </td>
                              </tr>
                            ) : (
                              selectedWo.partsUsed.map((pu, idx) => (
                                <tr key={`${pu.partId}-${idx}`}>
                                  <td className="py-2.5 px-3 font-medium text-slate-800">
                                    {pu.partName}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-500">
                                    {pu.sku}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                    {pu.quantity} uds.
                                  </td>
                                  {selectedWo.status !== 'Cerrada' && (
                                    <td className="py-2.5 px-3 text-right">
                                      <button
                                        type="button"
                                        title="Cancelar suministro y devolver repuesto al stock del almacén"
                                        onClick={() =>
                                          onRemovePartFromWorkOrder(
                                            selectedWo.id,
                                            idx
                                          )
                                        }
                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Formulario para suministrar repuesto desde almacén propio */}
                      {selectedWo.status !== 'Cerrada' && (
                        <form
                          onSubmit={handleAddPart}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2 text-xs"
                        >
                          <select
                            value={partIdToAdd}
                            onChange={(e) => setPartIdToAdd(e.target.value)}
                            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium"
                          >
                            {spareParts.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.name} (Stock almacén: {sp.stockQuantity} uds.)
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={1}
                            value={partQtyToAdd}
                            onChange={(e) =>
                              setPartQtyToAdd(Number(e.target.value))
                            }
                            className="w-20 px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                          >
                            + Suministrar Repuesto a Taller
                          </button>
                        </form>
                      )}
                    </div>

                    {/* Firmas Digitales: Entrega y Recepción de Conformidad */}
                    <div className="space-y-4 pt-3 border-t border-slate-100">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <PenTool className="w-4 h-4 text-blue-600" />
                        Conformidad de Entrega y Recepción del Vehículo
                      </h3>

                      {selectedWo.inspectorSignature && (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                          <div className="text-xs">
                            <span className="font-bold text-slate-800 block">
                              Firma de Apertura / Envío a Taller Externo
                            </span>
                            <span className="text-slate-500">
                              {selectedWo.reportedBy}
                            </span>
                          </div>
                          <DriveImage
                            src={selectedWo.inspectorSignature}
                            alt="Firma Encargado"
                            className="h-14 bg-white px-3 py-1 rounded border border-slate-200 object-contain"
                          />
                        </div>
                      )}

                      {selectedWo.workshopConformitySignature ? (
                        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs">
                            <span className="font-bold text-emerald-900 flex items-center gap-1">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              Recepción y Conformidad Firmada
                            </span>
                            <span className="text-emerald-700">
                              Taller: {ws?.name || 'Taller Externo'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <DriveImage
                              src={selectedWo.workshopConformitySignature}
                              alt="Firma Conformidad"
                              className="h-14 bg-white px-3 py-1 rounded border border-emerald-200 object-contain"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWorkOrderSignatureAndPhotos(
                                  selectedWo.id,
                                  ''
                                )
                              }
                              className="text-xs text-rose-600 font-semibold hover:underline"
                            >
                              Borrar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <SignaturePad
                          label="Firma de Recepción / Conformidad de Reparación Externa"
                          subtitle="Firma al recoger la ambulancia del taller externo para validar el cierre de la orden."
                          value={selectedWo.workshopConformitySignature}
                          onChange={(sig) =>
                            onUpdateWorkOrderSignatureAndPhotos(
                              selectedWo.id,
                              sig
                            )
                          }
                        />
                      )}
                    </div>

                    {/* Línea de Tiempo / Historial de Eventos de la Orden */}
                    {(() => {
                      const timelineItems = buildDisplayWorkOrderTimeline(selectedWo);
                      return (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                              <History className="w-4 h-4 text-blue-600" />
                              Línea de Tiempo / Historial ({timelineItems.length})
                            </h3>
                            <span className="text-[11px] text-slate-500">
                              Trazabilidad automática
                            </span>
                          </div>
                          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-2.5 pl-4">
                            {[...timelineItems].reverse().map((ev) => (
                              <li key={ev.id} className="relative text-xs">
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-slate-50 absolute -left-[22px] top-1" />
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <span className="font-bold text-slate-900">
                                    {ev.action}
                                  </span>
                                  <span className="text-[10px] font-mono font-semibold text-slate-500">
                                    {formatTimelineTimestamp(ev.at)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 mt-0.5">
                                  {ev.detail}{' '}
                                  <span className="text-slate-400">• {ev.by}</span>
                                </p>
                              </li>
                            ))}
                          </ol>
                        </div>
                      );
                    })()}

                    {/* Resumen Operativo sin ningún campo monetario */}
                    <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <span className="text-slate-400">Días Parado: </span>
                        <strong className="text-amber-400">
                          {downtimeDays} {downtimeDays === 1 ? 'día' : 'días'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Garantía: </span>
                        <strong className="text-white">
                          {selectedWo.warranty || 'Según taller externo'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400">
                          Repuestos Suministrados:{' '}
                        </span>
                        <strong className="text-emerald-400 text-sm">
                          {totalPartsCount} unidades
                        </strong>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* Modal Vista Previa de Foto */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div className="max-w-2xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl">
            <DriveImage
              src={previewPhoto}
              alt="Foto Orden de Reparación"
              className="w-full max-h-[75vh] object-contain bg-slate-900"
            />
            <div className="p-3 bg-slate-900 text-white flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nueva Orden de Reparación Externa */}
      {showNewModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 mb-4">
              Nueva Orden de Reparación en Taller Externo
            </h3>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <span className="font-semibold text-slate-600 block mb-1.5">
                  Plantillas rápidas de avería:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      label: 'Frenos',
                      type: 'Correctivo (Avería)' as WorkOrderType,
                      priority: 'Crítica (Urgente)' as WorkOrderPriority,
                      title: 'Revisión / sustitución pastillas y discos de freno',
                      description:
                        'Comprobar desgaste de pastillas, discos y nivel de líquido de frenos.',
                    },
                    {
                      label: 'Batería / Alternador',
                      type: 'Correctivo (Avería)' as WorkOrderType,
                      priority: 'Crítica (Urgente)' as WorkOrderPriority,
                      title: 'Fallo carga batería motor / alternador',
                      description:
                        'Verificar voltaje alternador, batería arranque y relé separador célula.',
                    },
                    {
                      label: 'Neumáticos',
                      type: 'Correctivo (Avería)' as WorkOrderType,
                      priority: 'Alta' as WorkOrderPriority,
                      title: 'Sustitución y equilibrado de neumáticos',
                      description:
                        'Cambiar neumáticos desgastados, equilibrar y revisar paralelo.',
                    },
                    {
                      label: 'A/C Célula',
                      type: 'Correctivo (Avería)' as WorkOrderType,
                      priority: 'Alta' as WorkOrderPriority,
                      title: 'Avería climatización / A/C célula sanitaria',
                      description:
                        'Comprobar carga de gas, compresor y ventiladores traseros.',
                    },
                    {
                      label: 'Pre-ITV',
                      type: 'ITV / Pre-ITV' as WorkOrderType,
                      priority: 'Media' as WorkOrderPriority,
                      title: 'Revisión Pre-ITV completa y gases',
                      description:
                        'Luces prioritarias, sirena, frenado, holguras y opacidad.',
                    },
                    {
                      label: 'Chapa / Lunas',
                      type: 'Correctivo (Avería)' as WorkOrderType,
                      priority: 'Media' as WorkOrderPriority,
                      title: 'Reparación carrocería / sustitución luna',
                      description:
                        'Reparar golpe o sustituir cristal con sellado estanco.',
                    },
                  ].map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() =>
                        setNewWo((prev) => ({
                          ...prev,
                          type: tpl.type,
                          priority: tpl.priority,
                          title: tpl.title,
                          description: tpl.description,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-semibold border border-slate-200 transition"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Ambulancia
                  </label>
                  <select
                    value={newWo.ambulanceId}
                    onChange={(e) =>
                      setNewWo({ ...newWo, ambulanceId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  >
                    {ambulances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} - {a.plate} ({a.brand})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Taller Externo Asignado
                  </label>
                  <select
                    value={newWo.workshopId}
                    onChange={(e) =>
                      setNewWo({ ...newWo, workshopId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  >
                    {workshops.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.specialty})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(() => {
                const targetAmb = ambulances.find((a) => a.id === newWo.ambulanceId);
                const warranties = detectActiveWarranties(
                  newWo.ambulanceId,
                  targetAmb?.mileage || 0,
                  workOrders,
                  workshops
                );
                if (warranties.length === 0) return null;
                const latest = warranties[0];
                return (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        ¡Garantía Vigente Detectada en {targetAmb?.code}!
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewWo((prev) => ({
                            ...prev,
                            workshopId: latest.workOrder.workshopId,
                            title: `Reclamación Garantía (${latest.workOrder.code}): ${latest.workOrder.title}`,
                            description: `Posible reincidencia cubierta por garantía (${latest.warrantyText}) de la orden ${latest.workOrder.code} realizada el ${latest.baseDate}.`,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0"
                      >
                        Reclamar Garantía
                      </button>
                    </div>
                    <p className="text-amber-800">
                      Orden <strong>{latest.workOrder.code}</strong> en{' '}
                      <strong>{latest.workshop?.name || 'Taller externo'}</strong> ({latest.baseDate}):{' '}
                      <em>{latest.workOrder.title}</em> — Garantía:{' '}
                      <strong>{latest.warrantyText}</strong> ({latest.daysRemaining} días restantes
                      {latest.kmRemaining !== null ? ` / ${latest.kmRemaining.toLocaleString()} km` : ''}).
                    </p>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Estado Inicial
                  </label>
                  <select
                    value={newWo.status}
                    onChange={(e) =>
                      setNewWo({
                        ...newWo,
                        status: e.target.value as WorkOrderStatus,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                  >
                    <option value="Reportada">Reportada</option>
                    <option value="Asignada">Asignada</option>
                    <option value="En taller">En taller</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Prioridad
                  </label>
                  <select
                    value={newWo.priority}
                    onChange={(e) =>
                      setNewWo({
                        ...newWo,
                        priority: e.target.value as WorkOrderPriority,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  >
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Crítica (Urgente)">Crítica (Urgente)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Fecha Entrada
                  </label>
                  <input
                    type="date"
                    value={newWo.entryDate}
                    onChange={(e) =>
                      setNewWo({ ...newWo, entryDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Fecha Prevista Salida (SLA)
                  </label>
                  <input
                    type="date"
                    value={newWo.estimatedExitDate}
                    onChange={(e) =>
                      setNewWo({ ...newWo, estimatedExitDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 block">
                    Motivo de la Reparación *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const triage = suggestLocalBreakdownTriage(
                        `${newWo.title} ${newWo.description}`,
                        workshops
                      );
                      setNewWo((prev) => ({
                        ...prev,
                        priority: triage.priority,
                        workshopId:
                          triage.recommendedWorkshopId || prev.workshopId,
                      }));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[11px] flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sugerir Taller y Prioridad (IA)
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Ej. Fallo en compresor A/C célula sanitaria"
                  value={newWo.title}
                  onChange={(e) =>
                    setNewWo({ ...newWo, title: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 block">
                    Descripción / Síntomas para el Taller Externo
                  </label>
                  <VoiceDictationButton
                    label="Dictar Síntomas"
                    onTranscript={(text) =>
                      setNewWo((prev) => ({
                        ...prev,
                        description: prev.description
                          ? `${prev.description}. ${text}`
                          : text,
                      }))
                    }
                  />
                </div>
                <textarea
                  rows={3}
                  required
                  value={newWo.description}
                  onChange={(e) =>
                    setNewWo({ ...newWo, description: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Reportado por
                  </label>
                  <input
                    type="text"
                    value={newWo.reportedBy}
                    onChange={(e) =>
                      setNewWo({ ...newWo, reportedBy: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Condiciones de Garantía
                  </label>
                  <input
                    type="text"
                    value={newWo.warranty}
                    onChange={(e) =>
                      setNewWo({ ...newWo, warranty: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  Crear Orden Externa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Albarán de Entrega de Repuestos Propios (Firma + PDF) */}
      {showPartsDeliveryModal && selectedWo && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Albarán de Entrega de Repuestos ({selectedWo.code})
                </h3>
                <p className="text-[11px] text-slate-600">
                  Firma del taller receptor para justificar el material propio entregado
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPartsDeliveryModal(false)}
                className="text-slate-400 hover:text-slate-700 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-1">
                <div className="font-bold text-slate-700">
                  Piezas incluidas ({selectedWo.partsUsed.length}):
                </div>
                {selectedWo.partsUsed.map((p, i) => (
                  <div key={i} className="flex justify-between text-slate-600">
                    <span>
                      {p.partName} ({p.sku})
                    </span>
                    <strong className="text-slate-900">x{p.quantity}</strong>
                  </div>
                ))}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Nombre del receptor en taller externo
                </label>
                <input
                  type="text"
                  value={partsReceivedByInput}
                  onChange={(e) => setPartsReceivedByInput(e.target.value)}
                  placeholder="Ej. Jefe de taller / Recepción..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <SignaturePad
                label="Firma de Recepción Conforme (Taller)"
                value={selectedWo.partsDeliverySignature}
                onChange={(sig: string) => {
                  onUpdateWorkOrderDetails(selectedWo.id, {
                    partsDeliverySignature: sig,
                    partsDeliveryDate: sig ? getLocalDateString() : '',
                    partsReceivedBy: partsReceivedByInput.trim() || 'Receptor Taller',
                  });
                }}
              />

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPartsDeliveryModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const amb = ambulances.find(
                      (a) => a.id === selectedWo.ambulanceId
                    );
                    const ws = workshops.find(
                      (w) => w.id === selectedWo.workshopId
                    );
                    printPartsDeliveryNote(
                      {
                        ...selectedWo,
                        partsReceivedBy:
                          partsReceivedByInput.trim() ||
                          selectedWo.partsReceivedBy,
                      },
                      amb,
                      ws
                    );
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  Imprimir / PDF Albarán
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {confirmCloseWo && (
        <div
          onClick={() => setConfirmCloseWo(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
          >
            <div className="flex items-center gap-3 text-emerald-700">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  ¿Cerrar orden {confirmCloseWo.code}?
                </h3>
                <p className="text-slate-500">
                  La ambulancia pasará a{' '}
                  <strong className="text-emerald-700">Disponible</strong> (si no
                  tiene otra orden en taller) y se archivará el parte.
                </p>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="font-bold text-slate-700">
                  Informe / nota final de cierre (opcional)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCloseNote(
                      'Solucionado en el momento sin necesidad de taller externo.'
                    )
                  }
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                >
                  ⚡ Sin taller (0 €)
                </button>
              </div>
              <textarea
                rows={3}
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                placeholder="Qué se ha reparado o comprobado..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmCloseWo(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = closeNote.trim();
                  const isNoWorkshop =
                    trimmed.toLowerCase().includes('sin necesidad de taller') ||
                    trimmed.toLowerCase().includes('sin taller');
                  if (trimmed && trimmed !== (confirmCloseWo.workshopReport || '')) {
                    onUpdateWorkOrderDetails(confirmCloseWo.id, {
                      workshopReport: trimmed,
                      ...(isNoWorkshop
                        ? { warranty: 'Sin taller (resuelto en el momento)' }
                        : {}),
                    });
                  }
                  onUpdateWorkOrderStatus(confirmCloseWo.id, 'Cerrada');
                  setConfirmCloseWo(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                Sí, Cerrar Orden
              </button>
            </div>
          </div>
        </div>
      )}
      {aiDraftModal && (
        <div
          onClick={() => setAiDraftModal(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-300" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    Redactor IA para Taller — {aiDraftModal.wo.code}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {aiDraftModal.ws?.name || 'Taller externo'}
                    {aiDraftModal.provider
                      ? ` • ${aiDraftModal.provider === 'gemini-free' ? 'Gemini IA' : 'Plantilla Local'}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiDraftModal(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
              >
                Cerrar
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'estado', label: '📋 Pedir estado' },
                    { id: 'garantia', label: '🛡️ Reclamar garantía' },
                    { id: 'retraso', label: '⏱️ Seguimiento retraso' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      openAiWorkshopDrafter(
                        aiDraftModal.wo,
                        aiDraftModal.amb,
                        aiDraftModal.ws,
                        opt.id
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                      aiDraftModal.mode === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {aiDraftModal.loading ? (
                <div className="py-10 text-center text-slate-500 font-semibold animate-pulse">
                  Redactando mensaje personalizado...
                </div>
              ) : (
                <textarea
                  rows={8}
                  value={aiDraftModal.text}
                  onChange={(e) =>
                    setAiDraftModal((prev) =>
                      prev ? { ...prev, text: e.target.value, copied: false } : null
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={aiDraftModal.loading || !aiDraftModal.text.trim()}
                  onClick={() => {
                    navigator.clipboard?.writeText(aiDraftModal.text);
                    setAiDraftModal((prev) =>
                      prev ? { ...prev, copied: true } : null
                    );
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold"
                >
                  {aiDraftModal.copied ? '✅ Copiado' : 'Copiar texto'}
                </button>
                <button
                  type="button"
                  disabled={aiDraftModal.loading || !aiDraftModal.text.trim()}
                  onClick={() => {
                    const phoneDigits = (aiDraftModal.ws?.phone || '').replace(
                      /[^0-9]/g,
                      ''
                    );
                    const waUrl = phoneDigits
                      ? `https://wa.me/${phoneDigits.length === 9 ? `34${phoneDigits}` : phoneDigits}?text=${encodeURIComponent(aiDraftModal.text)}`
                      : `https://wa.me/?text=${encodeURIComponent(aiDraftModal.text)}`;
                    window.open(waUrl, '_blank', 'noopener,noreferrer');
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  Enviar por WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {confirmDeleteWo && onDeleteWorkOrder && (() => {
        const delAmb = ambulances.find((a) => a.id === confirmDeleteWo.ambulanceId);
        const delWs = workshops.find((w) => w.id === confirmDeleteWo.workshopId);
        const deductiblePartsQty = confirmDeleteWo.partsUsed
          .filter((p) => p.deductedFromStock === true)
          .reduce((acc, p) => acc + p.quantity, 0);
        const willReturnAvailable =
          delAmb?.status === 'En taller' &&
          !workOrders.some(
            (other) =>
              other.id !== confirmDeleteWo.id &&
              other.ambulanceId === confirmDeleteWo.ambulanceId &&
              other.status === 'En taller'
          );

        return (
          <div
            onClick={() => setConfirmDeleteWo(null)}
            className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 overflow-hidden animate-panel-in"
            >
              <div className="px-5 py-4 bg-rose-700 text-white flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-200 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    Eliminar Orden {confirmDeleteWo.code}
                  </h3>
                  <p className="text-[11px] text-rose-100">
                    {delAmb ? `${delAmb.code} (${delAmb.plate})` : 'Ambulancia'} •{' '}
                    {delWs?.name || 'Taller externo'}
                  </p>
                </div>
              </div>

              <div className="p-5 space-y-3.5 text-xs">
                <p className="text-slate-700 leading-relaxed">
                  Vas a eliminar la orden{' '}
                  <strong className="text-slate-900">{confirmDeleteWo.code}</strong>{' '}
                  («{confirmDeleteWo.title}»). El borrado quedará registrado en el
                  historial de auditoría y se sincronizará con todos los dispositivos.
                </p>

                {deductiblePartsQty > 0 && (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteRestoreParts}
                      onChange={(e) => setDeleteRestoreParts(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-emerald-400 text-emerald-600 shrink-0"
                    />
                    <span className="text-emerald-950 font-bold">
                      Devolver {deductiblePartsQty} repuesto(s) suministrado(s) al
                      stock del almacén
                    </span>
                  </label>
                )}

                {confirmDeleteWo.sourceChecklistId && (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteReopenChecklist}
                      onChange={(e) =>
                        setDeleteReopenChecklist(e.target.checked)
                      }
                      className="mt-0.5 w-4 h-4 rounded border-blue-400 text-blue-600 shrink-0"
                    />
                    <span className="text-blue-950 font-bold">
                      Recuperar la incidencia en Pizarra como «Pendiente de
                      asignar taller»
                    </span>
                  </label>
                )}

                {willReturnAvailable && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-[11px]">
                    ℹ️ Como no tiene otra orden en taller,{' '}
                    <strong>{delAmb?.code}</strong> pasará automáticamente a estado{' '}
                    <strong>Disponible</strong>.
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteWo(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const deletingId = confirmDeleteWo.id;
                      const fallbackNext = workOrders.find(
                        (w) => w.id !== deletingId
                      );
                      onDeleteWorkOrder(deletingId, {
                        restorePartsToStock: deleteRestoreParts,
                        reopenSourceChecklists: deleteReopenChecklist,
                      });
                      setConfirmDeleteWo(null);
                      setSelectedWoId(fallbackNext?.id || '');
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Sí, eliminar orden
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Editar Orden de Taller */}
      {editingWo && (
        <div
          onClick={() => setEditingWo(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto animate-panel-in"
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-400" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    Editar Orden {editingWo.code}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Los cambios quedarán registrados en la línea de tiempo y auditoría
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingWo(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Ambulancia
                  </label>
                  <select
                    value={editingWo.ambulanceId}
                    onChange={(e) =>
                      setEditingWo({ ...editingWo, ambulanceId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    {ambulances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.plate} ({a.brand})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Taller Externo
                  </label>
                  <select
                    value={editingWo.workshopId}
                    onChange={(e) =>
                      setEditingWo({ ...editingWo, workshopId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    {workshops.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.specialty})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Tipo de Orden
                  </label>
                  <select
                    value={editingWo.type}
                    onChange={(e) =>
                      setEditingWo({
                        ...editingWo,
                        type: e.target.value as WorkOrderType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Correctivo (Avería)">Correctivo (Avería)</option>
                    <option value="Preventivo">Preventivo</option>
                    <option value="Incidencia / Checklist">Incidencia / Checklist</option>
                    <option value="ITV / Pre-ITV">ITV / Pre-ITV</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Prioridad
                  </label>
                  <select
                    value={editingWo.priority}
                    onChange={(e) =>
                      setEditingWo({
                        ...editingWo,
                        priority: e.target.value as WorkOrderPriority,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Crítica (Urgente)">Crítica (Urgente)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Motivo de la Reparación *
                </label>
                <input
                  type="text"
                  required
                  value={editingWo.title}
                  onChange={(e) =>
                    setEditingWo({ ...editingWo, title: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Descripción / Síntomas *
                </label>
                <textarea
                  rows={3}
                  required
                  value={editingWo.description}
                  onChange={(e) =>
                    setEditingWo({ ...editingWo, description: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Km Entrada
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingWo.mileageAtEntry}
                    onChange={(e) =>
                      setEditingWo({
                        ...editingWo,
                        mileageAtEntry: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Fecha Entrada
                  </label>
                  <input
                    type="date"
                    value={editingWo.entryDate}
                    onChange={(e) =>
                      setEditingWo({ ...editingWo, entryDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Prevista (SLA)
                  </label>
                  <input
                    type="date"
                    value={editingWo.estimatedExitDate}
                    onChange={(e) =>
                      setEditingWo({
                        ...editingWo,
                        estimatedExitDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Reportado por
                  </label>
                  <input
                    type="text"
                    value={editingWo.reportedBy}
                    onChange={(e) =>
                      setEditingWo({ ...editingWo, reportedBy: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Garantía
                  </label>
                  <input
                    type="text"
                    value={editingWo.warranty}
                    onChange={(e) =>
                      setEditingWo({ ...editingWo, warranty: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingWo(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Reabrir Orden de Taller Cerrada */}
      {reopeningWo && onReopenWorkOrder && (
        <div
          onClick={() => setReopeningWo(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-amber-200 overflow-hidden animate-panel-in"
          >
            <div className="px-5 py-4 bg-amber-600 text-white flex items-center gap-2.5">
              <RotateCcw className="w-5 h-5 text-amber-100 shrink-0" />
              <div>
                <h3 className="text-sm font-extrabold">
                  Reabrir Orden {reopeningWo.code}
                </h3>
                <p className="text-[11px] text-amber-100">
                  {reopeningWo.title}
                </p>
              </div>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Esta acción volverá a abrir la orden cerrada y limpiará su fecha de
                salida. Si eliges <strong>En taller</strong>, la ambulancia volverá
                automáticamente al estado <strong>En taller</strong>.
              </p>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Estado al reabrir
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['En taller', 'Asignada'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setReopenTargetStatus(st)}
                      className={`px-3 py-2 rounded-xl border font-bold transition ${
                        reopenTargetStatus === st
                          ? 'bg-amber-600 text-white border-amber-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Motivo de la reapertura *
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'Reincidencia del mismo fallo',
                    'Reclamación en garantía',
                    'Cerrada por error',
                    'Pendiente remate de taller',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReopenReasonInput(preset)}
                      className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={reopenReasonInput}
                  onChange={(e) => setReopenReasonInput(e.target.value)}
                  placeholder="Indica por qué se reabre esta orden..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReopeningWo(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onReopenWorkOrder(
                      reopeningWo.id,
                      reopenTargetStatus,
                      reopenReasonInput
                    );
                    setReopeningWo(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Confirmar Reapertura
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
