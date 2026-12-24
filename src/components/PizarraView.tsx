import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ambulance,
  BoardTask,
  ClosedReportRecord,
  ExternalWorkshop,
  FleetChecklist,
  PreventiveSchedule,
  SharedBoardNotice,
  SparePart,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../types';
import {
  VehicleMissingSummaryItem,
  findActiveVehicleSummaryNotice,
} from '../utils/sharedBoard';
import { collectAllDocumentAlerts } from '../utils/expiryAlerts';
import { getLocalDateString } from '../utils/dateUtils';
import { detectActiveWarranties } from '../utils/warrantyDetector';
import { shareWorkOrderViaWhatsApp } from '../utils/shareAndPrint';
import { generateShiftSummaryForWhatsApp } from '../utils/aiCopilot';
import {
  PizarraPartDraft,
  computeWorkshopSuggestionForItems,
  getWorkOrderDaysOpen,
  isWorkshopBulkSelectable,
} from '../utils/pizarraWorkOrderHelpers';
import { QuickSendToWorkshopModal } from './modals/QuickSendToWorkshopModal';
import { QuickCloseWorkOrderModal } from './modals/QuickCloseWorkOrderModal';
import { QuickInspectionModal } from './modals/QuickInspectionModal';
import { getLastInspectionSummary } from '../constants/quickInspectionTemplate';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  CheckSquare,
  Square,
  Wrench,
  FileWarning,
  CalendarClock,
  Package,
  PackagePlus,
  Car,
  ClipboardCheck,
  Disc,
  BatteryCharging,
  Printer,
  Check,
  ShieldAlert,
  MessageCircle,
  Sparkles,
  Building2,
  Clock,
  Megaphone,
  X,
} from 'lucide-react';

export interface PizarraTodoItem {
  id: string;
  category:
    | 'Documento'
    | 'Preventivo'
    | 'Orden Taller'
    | 'Checklist / Parte'
    | 'Dotación'
    | 'Carrocería'
    | 'Neumáticos / Batería';
  urgency: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  targetTab: 'fleet' | 'preventive' | 'checklist' | 'workorders';
  checklistId?: string;
  checklistItemId?: string;
}

export const collectUnitTodos = (
  amb: Ambulance,
  workOrders: WorkOrder[],
  checklists: FleetChecklist[],
  preventiveSchedules: PreventiveSchedule[],
  today: string
): PizarraTodoItem[] => {
  const todos: PizarraTodoItem[] = [];

  // 1. Documentos vencidos o <= 30 días
  const docAlerts = collectAllDocumentAlerts([amb], today);
  docAlerts.forEach((a) => {
    todos.push({
      id: `doc-${a.document.id}`,
      category: 'Documento',
      urgency:
        a.level === 'expired' || a.level === 'days7' ? 'critical' : 'warning',
      title: `${a.document.type} (${a.daysRemaining < 0 ? `VENCIDA hace ${Math.abs(a.daysRemaining)}d` : `vence en ${a.daysRemaining}d`})`,
      detail: `Fecha límite: ${a.document.expiryDate}`,
      targetTab: 'fleet',
    });
  });

  // 2. Órdenes externas abiertas
  workOrders
    .filter((w) => w.ambulanceId === amb.id && w.status !== 'Cerrada')
    .forEach((wo) => {
      todos.push({
        id: `wo-${wo.id}`,
        category: 'Orden Taller',
        urgency:
          wo.priority === 'Crítica (Urgente)' || wo.priority === 'Alta'
            ? 'critical'
            : 'warning',
        title: `${wo.code}: ${wo.title}`,
        detail: `Estado: ${wo.status} • Prioridad: ${wo.priority}`,
        targetTab: 'workorders',
      });
    });

  // 3. Checklists / Partes pendientes de asignar taller (listar cada avería individualmente)
  checklists
    .filter(
      (c) =>
        c.ambulanceId === amb.id &&
        c.workshopStatus === 'Pendiente de Asignar Taller'
    )
    .forEach((chk) => {
      const isDotacionReport =
        chk.generalObservations.includes('[DOTACIÓN UNIDAD') ||
        (chk.missingParts && chk.missingParts.length > 0);
      const sentSet = new Set(chk.sentItemIds || []);
      const faultItems = chk.items.filter(
        (i) =>
          (i.status === 'Avería' || i.status === 'Observación') &&
          !sentSet.has(i.id)
      );

      if (faultItems.length > 0) {
        faultItems.forEach((item) => {
          todos.push({
            id: `chk-${chk.id}-${item.id}`,
            category: isDotacionReport ? 'Dotación' : 'Checklist / Parte',
            urgency:
              item.status === 'Avería' &&
              chk.overallUrgency === 'Inmovilización Inmediata'
                ? 'critical'
                : item.status === 'Avería'
                ? 'warning'
                : 'info',
            title: `${item.status === 'Avería' ? 'Avería' : 'Observación'}: ${item.label}`,
            detail: `${item.comment ? `${item.comment} • ` : ''}Parte del ${chk.date} por ${chk.inspectorName}`,
            targetTab: 'fleet',
            checklistId: chk.id,
            checklistItemId: item.id,
          });
        });
      } else if ((chk.sentItemIds || []).length === 0) {
        todos.push({
          id: `chk-${chk.id}`,
          category: isDotacionReport ? 'Dotación' : 'Checklist / Parte',
          urgency:
            chk.overallUrgency === 'Inmovilización Inmediata'
              ? 'critical'
              : 'warning',
          title:
            chk.generalObservations ||
            'Incidencia pendiente de asignar a taller',
          detail: `Parte del ${chk.date} por ${chk.inspectorName}`,
          targetTab: 'fleet',
          checklistId: chk.id,
        });
      }
    });

  // 4. Preventivos vencidos o próximos (<= 25d o <= 2500 km)
  preventiveSchedules
    .filter((ps) => ps.ambulanceId === amb.id)
    .forEach((ps) => {
      const remKm = ps.nextDueKm ? ps.nextDueKm - amb.mileage : null;
      const diffDays = ps.nextDueDate
        ? Math.ceil(
            (new Date(`${ps.nextDueDate}T00:00:00`).getTime() -
              new Date(`${today}T00:00:00`).getTime()) /
              (1000 * 3600 * 24)
          )
        : null;

      const isOverdue =
        (remKm !== null && remKm <= 0) || (diffDays !== null && diffDays < 0);
      const isSoon =
        (remKm !== null && remKm <= 2500) ||
        (diffDays !== null && diffDays <= 25);

      if (isOverdue || isSoon) {
        todos.push({
          id: `prev-${ps.id}`,
          category: 'Preventivo',
          urgency: isOverdue ? 'critical' : 'warning',
          title: `${ps.title} (${isOverdue ? 'VENCIDO' : 'PRÓXIMO'})`,
          detail: [
            remKm !== null ? `${remKm.toLocaleString()} km rest.` : '',
            ps.nextDueDate ? `Fecha: ${ps.nextDueDate}` : '',
          ]
            .filter(Boolean)
            .join(' • '),
          targetTab: 'preventive',
        });
      }
    });

  // 5. Dotación a bordo incompleta (FALTA) y reportes de dotación en checklists activos
  const onboardMissingIds = new Set<string>();
  amb.onboardParts
    .filter((p) => p.currentQty < p.requiredQty || p.status === 'Falta')
    .forEach((p) => {
      onboardMissingIds.add(p.partId);
      todos.push({
        id: `part-${p.partId}`,
        category: 'Dotación',
        urgency: 'warning',
        title: `Falta dotación: ${p.partName}`,
        detail: `A bordo: ${p.currentQty} / Requeridas: ${p.requiredQty}`,
        targetTab: 'fleet',
      });
    });

  checklists
    .filter(
      (c) =>
        c.ambulanceId === amb.id &&
        c.workshopStatus !== 'Archivada / OK' &&
        c.missingParts &&
        c.missingParts.length > 0
    )
    .forEach((chk) => {
      chk.missingParts.forEach((mp, idx) => {
        if (onboardMissingIds.has(mp.partId)) return;
        if (chk.workshopStatus === 'Pendiente de Asignar Taller' && chk.generalObservations.includes('[DOTACIÓN UNIDAD')) {
          return;
        }
        todos.push({
          id: `chk-dot-${chk.id}-${idx}`,
          category: 'Dotación',
          urgency: 'warning',
          title: `Dotación reportada (${chk.date}): ${mp.partName}`,
          detail: `Faltan ${mp.missingQty} uds. • ${mp.actionRequired}`,
          targetTab: 'fleet',
        });
      });
    });

  // 6. Daños de carrocería/lunas activos
  (amb.bodyDamages || [])
    .filter((d) => !d.repaired)
    .forEach((d) => {
      todos.push({
        id: `dmg-${d.id}`,
        category: 'Carrocería',
        urgency: d.type === 'Luna / Cristal' ? 'critical' : 'info',
        title: `${d.type} (${d.moment})`,
        detail: d.note,
        targetTab: 'fleet',
      });
    });

  // 7. Neumáticos críticos (<3mm) y baterías bajas/críticas
  (amb.tires || [])
    .filter((t) => t.treadDepthMm < 3)
    .forEach((t) => {
      todos.push({
        id: `tire-${t.position}`,
        category: 'Neumáticos / Batería',
        urgency: 'critical',
        title: `Neumático ${t.label} crítico (${t.treadDepthMm} mm)`,
        detail: `Presión: ${t.pressureBar} bar`,
        targetTab: 'fleet',
      });
    });

  if (amb.batteries) {
    if (amb.batteries.starterStatus !== 'OK') {
      todos.push({
        id: 'batt-starter',
        category: 'Neumáticos / Batería',
        urgency:
          amb.batteries.starterStatus === 'Crítica' ? 'critical' : 'warning',
        title: `Batería Arranque ${amb.batteries.starterStatus} (${amb.batteries.starterVoltage}V)`,
        detail: 'Revisar carga o sustituir batería de motor',
        targetTab: 'fleet',
      });
    }
    if (amb.batteries.auxStatus !== 'OK') {
      todos.push({
        id: 'batt-aux',
        category: 'Neumáticos / Batería',
        urgency:
          amb.batteries.auxStatus === 'Crítica' ? 'critical' : 'warning',
        title: `Batería Auxiliar AGM ${amb.batteries.auxStatus} (${amb.batteries.auxVoltage}V)`,
        detail: amb.batteries.auxType,
        targetTab: 'fleet',
      });
    }
  }

  const rank = { critical: 0, warning: 1, info: 2 };
  return todos.sort((a, b) => rank[a.urgency] - rank[b.urgency]);
};

interface PizarraViewProps {
  ambulances: Ambulance[];
  workOrders: WorkOrder[];
  checklists: FleetChecklist[];
  preventiveSchedules: PreventiveSchedule[];
  workshops?: ExternalWorkshop[];
  spareParts?: SparePart[];
  initialSelectedAmbulanceId?: string;
  onNavigateToUnitTab: (
    tab: 'fleet' | 'preventive' | 'checklist' | 'workorders',
    ambulanceId: string
  ) => void;
  onNavigateToWorkOrder?: (woId: string, ambulanceId: string) => void;
  onUpdateBoardTasks: (ambulanceId: string, tasks: BoardTask[]) => void;
  onRestockFromPizarra?: (ambulanceId: string, partId: string) => void;
  onSendSelectedBreakdownsToWorkOrder?: (
    ambulanceId: string,
    workshopId: string,
    selectedTodos: PizarraTodoItem[],
    priority: WorkOrderPriority,
    initialStatus?: 'Asignada' | 'En taller',
    options?: {
      existingWorkOrderId?: string;
      partsToAttach?: PizarraPartDraft[];
    }
  ) => { id: string; code: string; appended: boolean } | null | void;
  onResolveItemsInPlace?: (
    ambulanceId: string,
    items: PizarraTodoItem[],
    resolutionNote: string
  ) => void;
  onUpdateWorkOrderStatus?: (woId: string, status: WorkOrderStatus) => void;
  onAddPartToWorkOrder?: (woId: string, partId: string, quantity: number) => void;
  onCloseChecklistReport?: (
    checklistId: string,
    resolution: string,
    markAmbulanceAvailable: boolean
  ) => void;
  onCloseWorkOrder?: (woId: string) => void;
  onCloseWorkOrderWithDetails?: (
    woId: string,
    workshopReport: string,
    warranty: string,
    markAmbulanceAvailable: boolean
  ) => void;
  onSubmitQuickInspection?: (checklist: Omit<FleetChecklist, 'id'>) => void;
  sharedBoardNotices?: SharedBoardNotice[];
  onSendUnitToSharedBoard?: (
    ambulance: Ambulance,
    items: VehicleMissingSummaryItem[]
  ) => { action: 'created' | 'updated' | 'resolved' | 'noop'; itemCount: number };
  onOpenSharedBoardForUnit?: (ambulanceCode: string) => void;
  compactColumns?: boolean;
  currentRole?: string;
  closedReports?: ClosedReportRecord[];
}

export const PizarraView: React.FC<PizarraViewProps> = ({
  ambulances,
  workOrders,
  checklists,
  preventiveSchedules,
  workshops = [],
  spareParts = [],
  initialSelectedAmbulanceId,
  onNavigateToUnitTab,
  onNavigateToWorkOrder,
  onUpdateBoardTasks,
  onRestockFromPizarra,
  onSendSelectedBreakdownsToWorkOrder,
  onResolveItemsInPlace,
  onUpdateWorkOrderStatus,
  onAddPartToWorkOrder,
  onCloseChecklistReport,
  onCloseWorkOrder,
  onCloseWorkOrderWithDetails,
  onSubmitQuickInspection,
  sharedBoardNotices = [],
  onSendUnitToSharedBoard,
  onOpenSharedBoardForUnit,
  compactColumns = false,
  currentRole = 'Encargado',
  closedReports = [],
}) => {
  const today = getLocalDateString();
  const [selectedAmbId, setSelectedAmbId] = useState<string>(
    initialSelectedAmbulanceId || ambulances[0]?.id || ''
  );
  const [resolvingInPlace, setResolvingInPlace] = useState<{
    items: PizarraTodoItem[];
    note: string;
  } | null>(null);

  useEffect(() => {
    if (initialSelectedAmbulanceId) {
      setSelectedAmbId(initialSelectedAmbulanceId);
    }
  }, [initialSelectedAmbulanceId]);

  const [filterMode, setFilterMode] = useState<
    'Todas' | 'Críticas' | 'Con pendientes' | 'Con garantía' | 'En taller' | 'Al día'
  >('Todas');
  const [newTaskText, setNewTaskText] = useState('');
  const [selectedBreakdownIds, setSelectedBreakdownIds] = useState<
    Record<string, boolean>
  >({});
  const [targetWorkshopId, setTargetWorkshopId] = useState<string>(
    workshops[0]?.id || ''
  );
  const [woPriority, setWoPriority] = useState<WorkOrderPriority>('Alta');
  const [manualOverrideWs, setManualOverrideWs] = useState<boolean>(false);
  const [manualOverridePrio, setManualOverridePrio] = useState<boolean>(false);
  const [targetWorkOrderMode, setTargetWorkOrderMode] = useState<'new' | string>('new');
  const [enterWorkshopNow, setEnterWorkshopNow] = useState<boolean>(false);
  const [showPartsPicker, setShowPartsPicker] = useState<boolean>(false);
  const [attachPartsDraft, setAttachPartsDraft] = useState<PizarraPartDraft[]>([]);
  const [draftPartId, setDraftPartId] = useState<string>('');
  const [draftPartQty, setDraftPartQty] = useState<number>(1);
  const [sentWoNotice, setSentWoNotice] = useState<{
    text: string;
    woId?: string;
    woCode?: string;
  } | null>(null);
  const [showQuickSendModal, setShowQuickSendModal] = useState<boolean>(false);
  const [showQuickInspectionModal, setShowQuickInspectionModal] =
    useState<boolean>(false);
  const [inspectionNotice, setInspectionNotice] = useState<string>('');
  const [boardNotice, setBoardNotice] = useState<{
    text: string;
    ambulanceCode: string;
  } | null>(null);
  const [closingWo, setClosingWo] = useState<WorkOrder | null>(null);
  const [inlinePartWoId, setInlinePartWoId] = useState<string | null>(null);
  const [inlinePartId, setInlinePartId] = useState<string>('');
  const [inlinePartQty, setInlinePartQty] = useState<number>(1);
  const [showClosedModal, setShowClosedModal] = useState<boolean>(false);
  const [closedSearch, setClosedSearch] = useState<string>('');
  const [shiftSummaryModal, setShiftSummaryModal] = useState<{
    text: string;
    loading: boolean;
    provider?: 'gemini-free' | 'local-free';
    copied?: boolean;
  } | null>(null);
  const boardTopRef = useRef<HTMLDivElement | null>(null);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);

  const handleSelectUnit = (ambId: string) => {
    setSelectedAmbId(ambId);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      window.setTimeout(() => {
        detailPanelRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    }
  };

  const handleOpenShiftSummary = async () => {
    setShiftSummaryModal({ text: '', loading: true });
    const res = await generateShiftSummaryForWhatsApp(
      {
        ambulances,
        workshops,
        workOrders,
        checklists,
        preventiveSchedules,
        spareParts,
      },
      today
    );
    setShiftSummaryModal({
      text: res.text,
      provider: res.provider,
      loading: false,
      copied: false,
    });
  };

  // Limpiar selección y borradores al cambiar de ambulancia
  useEffect(() => {
    setSelectedBreakdownIds({});
    setManualOverrideWs(false);
    setManualOverridePrio(false);
    setTargetWorkOrderMode('new');
    setShowPartsPicker(false);
    setAttachPartsDraft([]);
    setSentWoNotice(null);
    setInspectionNotice('');
    setBoardNotice(null);
    setInlinePartWoId(null);
    setShowQuickSendModal(false);
    setShowQuickInspectionModal(false);
  }, [selectedAmbId]);

  const availableWarehouseParts = useMemo(
    () => spareParts.filter((p) => p.stockQuantity > 0),
    [spareParts]
  );

  const unitSummaries = useMemo(() => {
    return ambulances.map((amb) => {
      const autoTodos = collectUnitTodos(
        amb,
        workOrders,
        checklists,
        preventiveSchedules,
        today
      );
      const openWos = workOrders.filter(
        (w) => w.ambulanceId === amb.id && w.status !== 'Cerrada'
      );
      const lastInspection = getLastInspectionSummary(amb.id, checklists, today);
      const manualPending = (amb.boardTasks || []).filter((t) => !t.done);
      const criticalCount = autoTodos.filter(
        (t) => t.urgency === 'critical'
      ).length;
      const totalPending = autoTodos.length + manualPending.length;
      const hasActiveWarranty =
        detectActiveWarranties(amb.id, amb.mileage, workOrders, workshops)
          .length > 0;
      return {
        amb,
        autoTodos,
        openWos,
        lastInspection,
        manualTasks: amb.boardTasks || [],
        criticalCount,
        totalPending,
        hasActiveWarranty,
      };
    });
  }, [ambulances, workOrders, checklists, preventiveSchedules, workshops, today]);

  const filteredSummaries = unitSummaries.filter((u) => {
    if (filterMode === 'Críticas') return u.criticalCount > 0;
    if (filterMode === 'Con pendientes') return u.totalPending > 0;
    if (filterMode === 'Con garantía') return u.hasActiveWarranty;
    if (filterMode === 'Al día') return u.totalPending === 0;
    if (filterMode === 'En taller') return u.amb.status === 'En taller';
    return true;
  });

  const activeUnit =
    unitSummaries.find((u) => u.amb.id === selectedAmbId) ||
    filteredSummaries[0] ||
    unitSummaries[0];

  const activeUnitMissingForBoard = useMemo<VehicleMissingSummaryItem[]>(() => {
    if (!activeUnit) return [];
    const fromTodos: VehicleMissingSummaryItem[] = activeUnit.autoTodos
      .filter((t) => t.category !== 'Orden Taller')
      .map((t) => ({
        category: t.category,
        urgency: t.urgency,
        title: t.title,
        detail: t.detail,
      }));
    const fromManual: VehicleMissingSummaryItem[] = activeUnit.manualTasks
      .filter((t) => !t.done)
      .map((t) => ({
        category: 'Nota Pizarra',
        urgency: 'warning',
        title: t.text,
      }));
    return [...fromTodos, ...fromManual];
  }, [activeUnit]);

  const hasActiveBoardSummary = useMemo(
    () =>
      Boolean(
        activeUnit &&
          findActiveVehicleSummaryNotice(sharedBoardNotices, activeUnit.amb.id)
      ),
    [activeUnit, sharedBoardNotices]
  );

  const handleSendActiveUnitToSharedBoard = () => {
    if (!activeUnit || !onSendUnitToSharedBoard) return;
    if (activeUnitMissingForBoard.length === 0 && !hasActiveBoardSummary) return;
    const res = onSendUnitToSharedBoard(
      activeUnit.amb,
      activeUnitMissingForBoard
    );
    if (res.action === 'created') {
      setBoardNotice({
        text: `✅ ${activeUnit.amb.code} pasado al Tablón (${res.itemCount} pendiente${res.itemCount === 1 ? '' : 's'}).`,
        ambulanceCode: activeUnit.amb.code,
      });
    } else if (res.action === 'updated') {
      setBoardNotice({
        text: `🔄 Tablón actualizado para ${activeUnit.amb.code} (${res.itemCount} pendiente${res.itemCount === 1 ? '' : 's'}).`,
        ambulanceCode: activeUnit.amb.code,
      });
    } else if (res.action === 'resolved') {
      setBoardNotice({
        text: `✅ ${activeUnit.amb.code} marcado como al día en el Tablón.`,
        ambulanceCode: activeUnit.amb.code,
      });
    }
  };

  // Atajos de teclado rápidos en PC dentro de Pizarra (↑↓ cambiar coche, T pasar al Tablón)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }
      if (
        showQuickSendModal ||
        showQuickInspectionModal ||
        showClosedModal ||
        Boolean(closingWo) ||
        Boolean(resolvingInPlace) ||
        Boolean(shiftSummaryModal)
      ) {
        return;
      }
      if (
        (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
        filteredSummaries.length > 1
      ) {
        e.preventDefault();
        const curIdx = filteredSummaries.findIndex(
          (u) => u.amb.id === activeUnit?.amb.id
        );
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          ((curIdx < 0 ? 0 : curIdx) + delta + filteredSummaries.length) %
          filteredSummaries.length;
        setSelectedAmbId(filteredSummaries[nextIdx].amb.id);
        return;
      }
      if (e.key.toLowerCase() === 't' && onSendUnitToSharedBoard) {
        if (activeUnitMissingForBoard.length > 0 || hasActiveBoardSummary) {
          e.preventDefault();
          handleSendActiveUnitToSharedBoard();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const selectableBreakdowns = useMemo<PizarraTodoItem[]>(() => {
    if (!activeUnit) return [];
    const manualSelectable: PizarraTodoItem[] = activeUnit.manualTasks
      .filter((t) => !t.done)
      .map((t) => ({
        id: `manual-${t.id}`,
        category: 'Checklist / Parte',
        urgency: 'warning',
        title: t.text,
        detail: `Nota manual de Pizarra (${t.createdAt})`,
        targetTab: 'fleet',
      }));
    return [
      ...activeUnit.autoTodos.filter((t) => t.category !== 'Orden Taller'),
      ...manualSelectable,
    ];
  }, [activeUnit]);

  const chosenBreakdowns = useMemo(
    () => selectableBreakdowns.filter((t) => selectedBreakdownIds[t.id]),
    [selectableBreakdowns, selectedBreakdownIds]
  );

  const selectionSuggestion = useMemo(() => {
    if (!activeUnit || chosenBreakdowns.length === 0) return null;
    return computeWorkshopSuggestionForItems(
      chosenBreakdowns.map((t) => `${t.title} ${t.detail}`),
      workshops,
      activeUnit.amb.id,
      activeUnit.amb.mileage,
      workOrders
    );
  }, [activeUnit, chosenBreakdowns, workshops, workOrders]);

  useEffect(() => {
    if (chosenBreakdowns.length === 0) {
      setManualOverrideWs(false);
      setManualOverridePrio(false);
      return;
    }
    if (!selectionSuggestion) return;
    if (!manualOverrideWs && selectionSuggestion.workshopId) {
      setTargetWorkshopId(selectionSuggestion.workshopId);
    }
    if (!manualOverridePrio) {
      setWoPriority(selectionSuggestion.priority);
    }
  }, [
    chosenBreakdowns.length,
    selectionSuggestion,
    manualOverrideWs,
    manualOverridePrio,
  ]);

  const handleAddManualTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUnit || !newTaskText.trim()) return;
    const nextTask: BoardTask = {
      id: `bt-${Date.now()}`,
      text: newTaskText.trim(),
      done: false,
      createdAt: today,
    };
    onUpdateBoardTasks(activeUnit.amb.id, [
      nextTask,
      ...(activeUnit.manualTasks || []),
    ]);
    setNewTaskText('');
  };

  const handleToggleManualTask = (taskId: string) => {
    if (!activeUnit) return;
    onUpdateBoardTasks(
      activeUnit.amb.id,
      activeUnit.manualTasks.map((t) =>
        t.id === taskId ? { ...t, done: !t.done } : t
      )
    );
  };

  const handleDeleteManualTask = (taskId: string) => {
    if (!activeUnit) return;
    onUpdateBoardTasks(
      activeUnit.amb.id,
      activeUnit.manualTasks.filter((t) => t.id !== taskId)
    );
  };

  const handleAddDraftPart = () => {
    const pid = draftPartId || availableWarehouseParts[0]?.id;
    if (!pid || draftPartQty <= 0) return;
    const part = availableWarehouseParts.find((p) => p.id === pid);
    if (!part) return;
    setAttachPartsDraft((prev) => {
      const existing = prev.find((d) => d.partId === pid);
      if (existing) {
        return prev.map((d) =>
          d.partId === pid
            ? {
                ...d,
                quantity: Math.min(part.stockQuantity, d.quantity + draftPartQty),
              }
            : d
        );
      }
      return [
        ...prev,
        { partId: pid, quantity: Math.min(part.stockQuantity, draftPartQty) },
      ];
    });
    setDraftPartQty(1);
  };

  const renderCategoryIcon = (item: PizarraTodoItem) => {
    switch (item.category) {
      case 'Documento':
        return <FileWarning className="w-4 h-4 text-rose-600" />;
      case 'Orden Taller':
        return <Wrench className="w-4 h-4 text-amber-600" />;
      case 'Checklist / Parte':
        return <ClipboardCheck className="w-4 h-4 text-blue-600" />;
      case 'Preventivo':
        return <CalendarClock className="w-4 h-4 text-indigo-600" />;
      case 'Dotación':
        return <Package className="w-4 h-4 text-orange-600" />;
      case 'Carrocería':
        return <Car className="w-4 h-4 text-purple-600" />;
      case 'Neumáticos / Batería':
        return item.id.startsWith('tire') ? (
          <Disc className="w-4 h-4 text-slate-700" />
        ) : (
          <BatteryCharging className="w-4 h-4 text-blue-600" />
        );
    }
  };

  return (
    <div className="space-y-3.5 lg:space-y-0 lg:flex lg:flex-col lg:min-h-[calc(100vh-84px)]">
      {/* Barra compacta de filtros y acciones de Pizarra */}
      <div className="bg-white rounded-2xl lg:rounded-none border border-slate-200 lg:border-0 lg:border-b px-3 py-2.5 lg:px-4 shadow-xs lg:shadow-none flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              'Todas',
              'Críticas',
              'Con pendientes',
              'Con garantía',
              'En taller',
              'Al día',
            ] as const
          ).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                filterMode === mode
                  ? mode === 'Críticas'
                    ? 'bg-rose-600 text-white'
                    : mode === 'Con garantía'
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs shrink-0">
          <button
            type="button"
            onClick={handleOpenShiftSummary}
            className="px-2.5 py-1.5 rounded-lg font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition flex items-center gap-1.5 shadow-xs"
            title="Generar parte de cambio de turno con IA listo para WhatsApp"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Parte turno</span>
          </button>
          <button
            type="button"
            onClick={() => setShowClosedModal(true)}
            className="px-2.5 py-1.5 rounded-lg font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition flex items-center gap-1.5"
            title="Consultar historial de partes cerrados"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Cerrados ({closedReports.length})</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-2.5 py-1.5 rounded-lg font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition flex items-center gap-1.5"
            title="Imprimir hoja del día"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Imprimir</span>
          </button>
        </div>
      </div>

      {/* Distribución: Tablero de Unidades (izq) + Lista de Cosas por Hacer (der) */}
      <div
        ref={boardTopRef}
        className="grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-0 lg:flex-1 lg:divide-x lg:divide-slate-200 items-start lg:items-stretch scroll-mt-20"
      >
        {/* Columna 1: Tablero / Pizarra de Unidades */}
        <div
          className={`${
            compactColumns
              ? 'md:col-span-5'
              : 'md:col-span-5 lg:col-span-6'
          } lg:p-3.5 lg:bg-slate-50/70`}
        >
          <div
            className={
              compactColumns
                ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 2xl:grid-cols-3 gap-2'
                : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 gap-2.5'
            }
          >
          {filteredSummaries.map(({ amb, openWos, lastInspection, criticalCount, totalPending }) => {
            const isSelected = activeUnit?.amb.id === amb.id;
            const primaryOpenWo =
              openWos.find((w) => w.status === 'En taller') || openWos[0];
            const primaryWsName = primaryOpenWo
              ? workshops.find((w) => w.id === primaryOpenWo.workshopId)?.name
              : undefined;
            const primaryDays = primaryOpenWo
              ? getWorkOrderDaysOpen(primaryOpenWo, today)
              : 0;
            return (
              <button
                key={amb.id}
                type="button"
                onClick={() => handleSelectUnit(amb.id)}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-blue-500/40'
                    : criticalCount > 0
                    ? 'bg-rose-50/70 border-rose-200 hover:border-rose-400 text-slate-900'
                    : totalPending > 0
                    ? 'bg-amber-50/60 border-amber-200 hover:border-amber-400 text-slate-900'
                    : 'bg-white border-slate-200 hover:border-emerald-400 text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`text-sm font-black tabular-nums ${
                      isSelected ? 'text-blue-300' : 'text-slate-900'
                    }`}
                  >
                    {amb.code}
                  </span>
                  {totalPending === 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                      OK
                    </span>
                  ) : (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                        criticalCount > 0
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {totalPending}
                    </span>
                  )}
                </div>

                <div>
                  <div
                    className={`text-xs font-bold tabular-nums ${
                      isSelected ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    {amb.plate}
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      isSelected ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {amb.status}
                  </div>
                  {primaryOpenWo && (
                    <div
                      className={`mt-1 text-[11px] font-bold truncate tabular-nums ${
                        isSelected ? 'text-amber-300' : 'text-amber-700'
                      }`}
                      title={`${primaryOpenWo.code} • ${primaryWsName || 'Taller'} (${primaryDays}d)`}
                    >
                      🛠️ {primaryWsName || primaryOpenWo.code} •{' '}
                      {primaryDays === 0 ? 'hoy' : `${primaryDays}d`}
                    </div>
                  )}
                  {!primaryOpenWo &&
                    lastInspection &&
                    lastInspection.daysAgo === 0 && (
                      <div
                        className={`mt-1 text-[11px] font-bold truncate ${
                          isSelected ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      >
                        ✓ Rev. hoy
                      </div>
                    )}
                </div>
              </button>
            );
          })}
          </div>
        </div>

        {/* Columna 2: Inspector de la Unidad Seleccionada */}
        {activeUnit && (
          <div
            ref={detailPanelRef}
            key={activeUnit.amb.id}
            className={`${
              compactColumns ? 'md:col-span-7' : 'md:col-span-7 lg:col-span-6'
            } bg-white rounded-2xl lg:rounded-none border border-slate-200 lg:border-0 shadow-sm lg:shadow-none overflow-hidden scroll-mt-20 animate-panel-in`}
          >
            {/* Franja semafórica superior + cabecera clara y ligera */}
            <div
              className={`h-1.5 w-full ${
                activeUnit.amb.status === 'Fuera de servicio' ||
                activeUnit.criticalCount > 0
                  ? 'bg-rose-600'
                  : activeUnit.amb.status === 'En taller' ||
                    activeUnit.totalPending > 0
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
            />
            <div className="px-4 py-3.5 sm:px-5 bg-white border-b border-slate-200 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        boardTopRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                      className="md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Unidades
                    </button>
                    <h3 className="text-base font-extrabold text-slate-900 tabular-nums">
                      {activeUnit.amb.code} — {activeUnit.amb.plate}
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                        activeUnit.amb.status === 'Fuera de servicio'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : activeUnit.amb.status === 'En taller'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {activeUnit.amb.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {activeUnit.amb.brand} {activeUnit.amb.model} •{' '}
                    <strong className="text-slate-700">
                      {activeUnit.amb.mileage.toLocaleString()} km
                    </strong>
                    {activeUnit.lastInspection && (
                      <span className="ml-1.5 text-emerald-700 font-bold">
                        •{' '}
                        {activeUnit.lastInspection.daysAgo === 0
                          ? 'Rev. hoy'
                          : `Rev. hace ${activeUnit.lastInspection.daysAgo}d`}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold tabular-nums">
                    Pendientes:{' '}
                    <strong className="text-slate-900">
                      {activeUnit.totalPending}
                    </strong>
                  </span>
                  {onSendUnitToSharedBoard && (
                    <button
                      type="button"
                      disabled={
                        activeUnitMissingForBoard.length === 0 &&
                        !hasActiveBoardSummary
                      }
                      onClick={handleSendActiveUnitToSharedBoard}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition min-h-[38px] ${
                        activeUnitMissingForBoard.length === 0 &&
                        !hasActiveBoardSummary
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed shadow-none'
                          : activeUnitMissingForBoard.length === 0 &&
                            hasActiveBoardSummary
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                      title={
                        activeUnitMissingForBoard.length === 0 &&
                        !hasActiveBoardSummary
                          ? 'Esta unidad está al día, no le falta nada'
                          : activeUnitMissingForBoard.length === 0 &&
                            hasActiveBoardSummary
                          ? 'Esta unidad ya está al día: cerrar su ficha en el Tablón'
                          : hasActiveBoardSummary
                          ? 'Actualizar en el Tablón lo que le falta a esta unidad (sin duplicar)'
                          : 'Pasar al Tablón Común una ficha con lo que le falta a esta unidad'
                      }
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      {activeUnitMissingForBoard.length === 0 &&
                      hasActiveBoardSummary
                        ? 'Cerrar en Tablón'
                        : hasActiveBoardSummary
                        ? 'Actualizar Tablón'
                        : 'Pasar al Tablón'}
                    </button>
                  )}
                  {onSubmitQuickInspection && (
                    <button
                      type="button"
                      onClick={() => setShowQuickInspectionModal(true)}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition min-h-[38px]"
                      title="Revisión rápida de campa (los fallos caen directo a Pizarra)"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      Revisar
                    </button>
                  )}
                  {onSendSelectedBreakdownsToWorkOrder && (
                    <button
                      type="button"
                      onClick={() => setShowQuickSendModal(true)}
                      className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition min-h-[38px]"
                      title="Crear o ampliar orden de taller en 1 paso"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      + Mandar a taller
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-5 text-xs">
              {boardNotice && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-xs">{boardNotice.text}</span>
                  <div className="flex items-center gap-1.5">
                    {onOpenSharedBoardForUnit && (
                      <button
                        type="button"
                        onClick={() => {
                          const code = boardNotice.ambulanceCode;
                          setBoardNotice(null);
                          onOpenSharedBoardForUnit(code);
                        }}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                      >
                        Ver en Tablón →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setBoardNotice(null)}
                      className="text-indigo-700 hover:text-indigo-950 p-1"
                      aria-label="Cerrar aviso del Tablón"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
              {inspectionNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-2">
                  <span className="font-bold text-xs">{inspectionNotice}</span>
                  <button
                    type="button"
                    onClick={() => setInspectionNotice('')}
                    className="text-emerald-700 hover:text-emerald-950 p-1"
                    aria-label="Cerrar aviso"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {(() => {
                const warranties = detectActiveWarranties(
                  activeUnit.amb.id,
                  activeUnit.amb.mileage,
                  workOrders,
                  workshops
                );
                const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
                const recentClosed = workOrders
                  .filter((w) => {
                    if (w.ambulanceId !== activeUnit.amb.id || w.status !== 'Cerrada') {
                      return false;
                    }
                    const refDate = w.exitDate || w.completedAt || w.entryDate || w.createdAt;
                    const t = refDate ? new Date(`${refDate}T12:00:00`).getTime() : NaN;
                    return !Number.isNaN(t) && t >= cutoffMs;
                  })
                  .sort((a, b) =>
                    (b.exitDate || b.createdAt).localeCompare(a.exitDate || a.createdAt)
                  );

                if (warranties.length === 0 && recentClosed.length === 0) {
                  return null;
                }

                const topWarranty = warranties[0];
                const lastClosed = recentClosed[0];

                return (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      {topWarranty ? (
                        <>
                          <p className="font-extrabold text-xs">
                            🛡️ Posible garantía vigente ({topWarranty.workOrder.code} • {topWarranty.workshop?.name || 'Taller externo'})
                          </p>
                          <p className="text-[11px] text-amber-900">
                            Reparación previa: «{topWarranty.workOrder.title}» (
                            {topWarranty.daysRemaining !== null
                              ? `${topWarranty.daysRemaining} días restantes`
                              : topWarranty.kmRemaining !== null
                              ? `${topWarranty.kmRemaining.toLocaleString()} km restantes`
                              : topWarranty.warrantyText}
                            ). Revisa antes de abrir orden nueva.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-extrabold text-xs">
                            ⚠️ Historial reciente (últimos 90 días): {recentClosed.length} orden(es) cerrada(s)
                          </p>
                          <p className="text-[11px] text-amber-900">
                            Última: {lastClosed.code} — «{lastClosed.title}» ({lastClosed.exitDate || lastClosed.createdAt}).
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {sentWoNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-xs">{sentWoNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const woId = sentWoNotice.woId;
                      setSentWoNotice(null);
                      if (woId && onNavigateToWorkOrder) {
                        onNavigateToWorkOrder(woId, activeUnit.amb.id);
                      } else {
                        onNavigateToUnitTab('workorders', activeUnit.amb.id);
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                  >
                    {sentWoNotice.woCode
                      ? `Abrir ${sentWoNotice.woCode} →`
                      : 'Ver en Órdenes Externas →'}
                  </button>
                </div>
              )}

              {/* Órdenes de Taller Abiertas (gestión directa en 1 toque sin salir de Pizarra) */}
              {activeUnit.openWos.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="font-extrabold text-amber-900 uppercase tracking-wide text-[11px] flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-amber-600" />
                    Órdenes de Taller Abiertas ({activeUnit.openWos.length})
                  </h4>
                  <div className="space-y-2.5">
                    {activeUnit.openWos.map((wo) => {
                      const ws = workshops.find((w) => w.id === wo.workshopId);
                      const daysOpen = getWorkOrderDaysOpen(wo, today);
                      const steps: WorkOrderStatus[] = [
                        'Asignada',
                        'En taller',
                        'Reparada',
                        'Cerrada',
                      ];
                      const currentStepIdx = Math.max(
                        0,
                        steps.indexOf(wo.status)
                      );
                      const isAddingPartHere = inlinePartWoId === wo.id;

                      return (
                        <div
                          key={wo.id}
                          className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/50 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-extrabold">
                                  {wo.code}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                    wo.priority === 'Crítica (Urgente)'
                                      ? 'bg-rose-600 text-white'
                                      : wo.priority === 'Alta'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {wo.priority}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                                  <Building2 className="w-3 h-3 text-slate-500" />
                                  {ws?.name || 'Taller externo'}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                    daysOpen >= 5
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-white border border-amber-200 text-amber-800'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  {daysOpen === 0
                                    ? 'Hoy'
                                    : `${daysOpen} día${daysOpen === 1 ? '' : 's'}`}
                                </span>
                              </div>
                              <p className="font-extrabold text-slate-900 mt-1 text-xs">
                                {wo.title}
                              </p>
                            </div>
                          </div>

                          {/* Repuestos ya entregados */}
                          {wo.partsUsed.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {wo.partsUsed.map((p, idx) => (
                                <span
                                  key={`${p.partId}-${idx}`}
                                  className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-700"
                                >
                                  📦 {p.partName} ×{p.quantity}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Barra de estado en 1 toque */}
                          <div className="flex flex-wrap items-center gap-1">
                            {steps.map((step, idx) => {
                              const isCurrent = wo.status === step;
                              const isPast = idx < currentStepIdx;
                              return (
                                <button
                                  key={step}
                                  type="button"
                                  onClick={() => {
                                    if (step === 'Cerrada') {
                                      if (onCloseWorkOrderWithDetails) {
                                        setClosingWo(wo);
                                      } else if (onCloseWorkOrder) {
                                        onCloseWorkOrder(wo.id);
                                      }
                                    } else if (
                                      onUpdateWorkOrderStatus &&
                                      !isCurrent
                                    ) {
                                      onUpdateWorkOrderStatus(wo.id, step);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition ${
                                    isCurrent
                                      ? step === 'En taller'
                                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                        : step === 'Reparada'
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                        : 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                      : step === 'Cerrada'
                                      ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-300'
                                      : isPast
                                      ? 'bg-white/70 text-slate-500 border-slate-200 hover:bg-white'
                                      : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400 hover:text-blue-700'
                                  }`}
                                >
                                  {step === 'Cerrada' ? '✓ Cerrar' : step}
                                </button>
                              );
                            })}
                            {(onCloseWorkOrderWithDetails || onCloseWorkOrder) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const note =
                                    'Solucionado en el momento sin necesidad de ir a taller externo.';
                                  if (onCloseWorkOrderWithDetails) {
                                    onCloseWorkOrderWithDetails(
                                      wo.id,
                                      note,
                                      'Sin taller (resuelto en el momento)',
                                      true
                                    );
                                  } else if (onCloseWorkOrder) {
                                    onCloseWorkOrder(wo.id);
                                  }
                                  setSentWoNotice({
                                    text: `✅ ${wo.code} cerrada como solucionada en el momento (sin taller).`,
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold border border-emerald-400 bg-emerald-600 hover:bg-emerald-700 text-white transition"
                                title="Cerrar esta orden ahora mismo porque se solucionó sin llevar la unidad a taller"
                              >
                                ⚡ Sin taller (Solucionado)
                              </button>
                            )}
                          </div>

                          {/* Fila de acciones rápidas de la orden */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/70">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {onAddPartToWorkOrder &&
                                availableWarehouseParts.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlinePartWoId(
                                        isAddingPartHere ? null : wo.id
                                      );
                                      setInlinePartId(
                                        availableWarehouseParts[0]?.id || ''
                                      );
                                      setInlinePartQty(1);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 text-slate-700 hover:text-emerald-800 text-[11px] font-bold flex items-center gap-1"
                                  >
                                    <PackagePlus className="w-3.5 h-3.5 text-emerald-600" />
                                    + Repuesto
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() =>
                                  shareWorkOrderViaWhatsApp(
                                    wo,
                                    activeUnit.amb,
                                    ws
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center gap-1"
                                title="Enviar estado o consulta por WhatsApp al taller"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WhatsApp
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (onNavigateToWorkOrder) {
                                  onNavigateToWorkOrder(wo.id, activeUnit.amb.id);
                                } else {
                                  onNavigateToUnitTab(
                                    'workorders',
                                    activeUnit.amb.id
                                  );
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1"
                            >
                              Abrir OT <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Selector rápido inline para entregar repuesto a esta orden */}
                          {isAddingPartHere && onAddPartToWorkOrder && (
                            <div className="p-2.5 rounded-xl bg-white border border-emerald-200 flex flex-wrap items-center gap-2">
                              <select
                                value={
                                  inlinePartId ||
                                  availableWarehouseParts[0]?.id ||
                                  ''
                                }
                                onChange={(e) => setInlinePartId(e.target.value)}
                                className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                              >
                                {availableWarehouseParts.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.stockQuantity} disp.)
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={inlinePartQty}
                                onChange={(e) =>
                                  setInlinePartQty(
                                    Math.max(1, Number(e.target.value) || 1)
                                  )
                                }
                                className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const pid =
                                    inlinePartId ||
                                    availableWarehouseParts[0]?.id;
                                  if (!pid) return;
                                  onAddPartToWorkOrder(
                                    wo.id,
                                    pid,
                                    inlinePartQty
                                  );
                                  setInlinePartWoId(null);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                              >
                                Entregar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lista automática de cosas por hacer (resto de pendientes) */}
              <div className="space-y-2">
                {(() => {
                  const nonWoAutoTodos = activeUnit.autoTodos.filter(
                    (t) => t.category !== 'Orden Taller'
                  );
                  const bulkWorkshopItems = selectableBreakdowns.filter((t) =>
                    isWorkshopBulkSelectable(t.category)
                  );
                  const allBulkChecked =
                    bulkWorkshopItems.length > 0 &&
                    bulkWorkshopItems.every((t) => selectedBreakdownIds[t.id]);

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-extrabold text-slate-800 uppercase tracking-wide text-[11px]">
                          Incidencias y alertas detectadas ({nonWoAutoTodos.length})
                        </h4>
                        {onSendSelectedBreakdownsToWorkOrder &&
                          bulkWorkshopItems.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...selectedBreakdownIds };
                                bulkWorkshopItems.forEach((t) => {
                                  next[t.id] = !allBulkChecked;
                                });
                                setSelectedBreakdownIds(next);
                              }}
                              className="text-[11px] font-bold text-blue-700 hover:underline"
                            >
                              {allBulkChecked
                                ? 'Desmarcar averías'
                                : `Seleccionar averías (${bulkWorkshopItems.length})`}
                            </button>
                          )}
                      </div>

                      {/* Barra contextual: solo aparece cuando hay al menos 1 ítem marcado */}
                      {onSendSelectedBreakdownsToWorkOrder &&
                        chosenBreakdowns.length > 0 && (
                          <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-300 space-y-2.5 shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
                                <Wrench className="w-4 h-4 text-blue-600" />
                                Enviar {chosenBreakdowns.length} seleccionada(s) a taller
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBreakdownIds({});
                                  setAttachPartsDraft([]);
                                  setShowPartsPicker(false);
                                }}
                                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-0.5"
                              >
                                <X className="w-3.5 h-3.5" /> Limpiar
                              </button>
                            </div>

                            {selectionSuggestion && (
                              <div
                                className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-1.5 ${
                                  selectionSuggestion.matchingWarranty
                                    ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold'
                                    : 'bg-white/90 border-blue-200 text-indigo-900'
                                }`}
                              >
                                {selectionSuggestion.matchingWarranty ? (
                                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                ) : (
                                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                )}
                                <span className="truncate">
                                  {selectionSuggestion.reason}
                                  {selectionSuggestion.workshopName
                                    ? ` → ${selectionSuggestion.workshopName}`
                                    : ''}
                                </span>
                              </div>
                            )}

                            {/* Si ya hay OT abiertas, permitir añadir a una en vez de duplicar */}
                            {activeUnit.openWos.length > 0 && (
                              <select
                                value={targetWorkOrderMode}
                                onChange={(e) =>
                                  setTargetWorkOrderMode(e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white text-xs font-bold text-slate-800"
                              >
                                <option value="new">
                                  ✨ Crear Orden de Taller nueva
                                </option>
                                {activeUnit.openWos.map((wo) => {
                                  const wsName =
                                    workshops.find((w) => w.id === wo.workshopId)
                                      ?.name || 'Taller externo';
                                  return (
                                    <option key={wo.id} value={wo.id}>
                                      ➕ Añadir a orden abierta {wo.code} ({wsName})
                                    </option>
                                  );
                                })}
                              </select>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              {targetWorkOrderMode === 'new' && (
                                <>
                                  <select
                                    value={
                                      targetWorkshopId || workshops[0]?.id || ''
                                    }
                                    onChange={(e) => {
                                      setTargetWorkshopId(e.target.value);
                                      setManualOverrideWs(true);
                                    }}
                                    className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs font-semibold text-slate-800"
                                  >
                                    {workshops.map((ws) => (
                                      <option key={ws.id} value={ws.id}>
                                        {ws.name} ({ws.specialty})
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={woPriority}
                                    onChange={(e) => {
                                      setWoPriority(
                                        e.target.value as WorkOrderPriority
                                      );
                                      setManualOverridePrio(true);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-xs font-semibold text-slate-800"
                                  >
                                    <option value="Baja">Baja</option>
                                    <option value="Media">Media</option>
                                    <option value="Alta">Alta</option>
                                    <option value="Crítica (Urgente)">
                                      Crítica (Urgente)
                                    </option>
                                  </select>
                                </>
                              )}
                              <label
                                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                                title="Marcar directamente como En taller"
                              >
                                <input
                                  type="checkbox"
                                  checked={enterWorkshopNow}
                                  onChange={(e) =>
                                    setEnterWorkshopNow(e.target.checked)
                                  }
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                                />
                                Ya en taller
                              </label>
                              {availableWarehouseParts.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowPartsPicker((prev) => !prev)
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
                                    showPartsPicker || attachPartsDraft.length > 0
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                      : 'bg-white border-blue-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <PackagePlus className="w-3.5 h-3.5 text-emerald-600" />
                                  Repuestos
                                  {attachPartsDraft.length > 0
                                    ? ` (${attachPartsDraft.length})`
                                    : ''}
                                </button>
                              )}
                              {onResolveItemsInPlace && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setResolvingInPlace({
                                      items: chosenBreakdowns,
                                      note: 'Solucionado en el momento sin ir a taller.',
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition"
                                  title="Cerrar las incidencias seleccionadas directamente sin enviar la ambulancia a taller"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Solucionado sin taller ({chosenBreakdowns.length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const wsId =
                                    targetWorkshopId || workshops[0]?.id || '';
                                  const result =
                                    onSendSelectedBreakdownsToWorkOrder(
                                      activeUnit.amb.id,
                                      wsId,
                                      chosenBreakdowns,
                                      woPriority,
                                      enterWorkshopNow
                                        ? 'En taller'
                                        : 'Asignada',
                                      {
                                        existingWorkOrderId:
                                          targetWorkOrderMode === 'new'
                                            ? undefined
                                            : targetWorkOrderMode,
                                        partsToAttach: attachPartsDraft,
                                      }
                                    );
                                  const next = { ...selectedBreakdownIds };
                                  chosenBreakdowns.forEach((t) => {
                                    delete next[t.id];
                                  });
                                  setSelectedBreakdownIds(next);
                                  setAttachPartsDraft([]);
                                  setShowPartsPicker(false);
                                  setTargetWorkOrderMode('new');
                                  const code =
                                    result && typeof result === 'object'
                                      ? result.code
                                      : undefined;
                                  const id =
                                    result && typeof result === 'object'
                                      ? result.id
                                      : undefined;
                                  const appended =
                                    result && typeof result === 'object'
                                      ? result.appended
                                      : false;
                                  setSentWoNotice({
                                    text: appended
                                      ? `✅ Añadidas ${chosenBreakdowns.length} incidencia(s) a ${code || 'la orden abierta'}.`
                                      : `✅ Creada ${code || 'Orden Externa'} con ${chosenBreakdowns.length} incidencia(s) para ${activeUnit.amb.code}.`,
                                    woId: id,
                                    woCode: code,
                                  });
                                }}
                                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition ml-auto"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                                {targetWorkOrderMode === 'new'
                                  ? `Mandar a Taller (${chosenBreakdowns.length})`
                                  : `Añadir a OT (${chosenBreakdowns.length})`}
                              </button>
                            </div>

                            {showPartsPicker &&
                              availableWarehouseParts.length > 0 && (
                                <div className="p-2.5 rounded-xl bg-white border border-emerald-200 space-y-2">
                                  <div className="flex items-center gap-2">
                                    <select
                                      value={
                                        draftPartId ||
                                        availableWarehouseParts[0]?.id ||
                                        ''
                                      }
                                      onChange={(e) =>
                                        setDraftPartId(e.target.value)
                                      }
                                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                                    >
                                      {availableWarehouseParts.map((p) => (
                                        <option key={p.id} value={p.id}>
                                          {p.name} ({p.stockQuantity} disp.)
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="number"
                                      min={1}
                                      max={20}
                                      value={draftPartQty}
                                      onChange={(e) =>
                                        setDraftPartQty(
                                          Math.max(1, Number(e.target.value) || 1)
                                        )
                                      }
                                      className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                                    />
                                    <button
                                      type="button"
                                      onClick={handleAddDraftPart}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shrink-0"
                                    >
                                      + Añadir
                                    </button>
                                  </div>
                                  {attachPartsDraft.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {attachPartsDraft.map((d) => {
                                        const part = spareParts.find(
                                          (p) => p.id === d.partId
                                        );
                                        return (
                                          <span
                                            key={d.partId}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]"
                                          >
                                            📦 {part?.name || d.partId} ×{d.quantity}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setAttachPartsDraft((prev) =>
                                                  prev.filter(
                                                    (x) => x.partId !== d.partId
                                                  )
                                                )
                                              }
                                              className="hover:text-rose-600"
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        )}

                      {nonWoAutoTodos.length === 0 &&
                      activeUnit.openWos.length === 0 ? (
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          ¡Esta unidad no tiene documentos, averías, preventivos ni dotación pendiente!
                        </div>
                      ) : nonWoAutoTodos.length === 0 ? (
                        <p className="text-[11px] text-slate-500 italic">
                          Sin otras incidencias fuera de las órdenes de taller abiertas.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {nonWoAutoTodos.map((item) => {
                            const isSelectable = Boolean(
                              onSendSelectedBreakdownsToWorkOrder
                            );
                            const isChecked = Boolean(
                              selectedBreakdownIds[item.id]
                            );
                            return (
                              <div
                                key={item.id}
                                onClick={
                                  isSelectable
                                    ? () =>
                                        setSelectedBreakdownIds((prev) => ({
                                          ...prev,
                                          [item.id]: !prev[item.id],
                                        }))
                                    : undefined
                                }
                                className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                                  isSelectable ? 'cursor-pointer' : ''
                                } ${
                                  isChecked
                                    ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300'
                                    : item.urgency === 'critical'
                                    ? 'bg-rose-50 border-rose-200'
                                    : item.urgency === 'warning'
                                    ? 'bg-amber-50/70 border-amber-200'
                                    : 'bg-slate-50 border-slate-200'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  {isSelectable && (
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() =>
                                        setSelectedBreakdownIds((prev) => ({
                                          ...prev,
                                          [item.id]: !prev[item.id],
                                        }))
                                      }
                                      onClick={(e) => e.stopPropagation()}
                                      className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 shrink-0"
                                    />
                                  )}
                                  <div className="mt-0.5 shrink-0">
                                    {item.urgency === 'critical' ? (
                                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                                    ) : (
                                      renderCategoryIcon(item)
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                                      {item.category}
                                    </span>
                                    <p className="font-bold text-slate-900">
                                      {item.title}
                                    </p>
                                    {item.detail && (
                                      <p className="text-[11px] text-slate-600 truncate">
                                        {item.detail}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {onRestockFromPizarra &&
                                    item.id.startsWith('part-') && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onRestockFromPizarra(
                                            activeUnit.amb.id,
                                            item.id.slice(5)
                                          );
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-sm"
                                        title="Marcar dotación como repuesta a bordo"
                                      >
                                        <Check className="w-3 h-3" /> Repuesta
                                      </button>
                                    )}
                                  {(onResolveItemsInPlace || onCloseChecklistReport) &&
                                    (item.checklistId ||
                                      item.id.startsWith('dmg-') ||
                                      item.id.startsWith('wo-')) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (onResolveItemsInPlace) {
                                            setResolvingInPlace({
                                              items: [item],
                                              note: 'Solucionado en el momento sin ir a taller.',
                                            });
                                          } else if (
                                            onCloseChecklistReport &&
                                            item.checklistId
                                          ) {
                                            onCloseChecklistReport(
                                              item.checklistId,
                                              `Resuelto en el momento desde Pizarra (${activeUnit.amb.code})`,
                                              true
                                            );
                                          }
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-sm"
                                        title="Solucionar y cerrar solo este proceso en el momento (sin ir a taller)"
                                      >
                                        <Check className="w-3 h-3" /> Solucionado
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onNavigateToUnitTab(
                                        item.targetTab,
                                        activeUnit.amb.id
                                      );
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-[11px] flex items-center gap-1 shrink-0"
                                  >
                                    Ir <ArrowRight className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Notas / Tareas manuales de la Pizarra */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h4 className="font-extrabold text-slate-800 uppercase tracking-wide text-[11px]">
                  Notas y tareas rápidas en Pizarra ({activeUnit.manualTasks.filter((t) => !t.done).length} pendientes)
                </h4>

                <form onSubmit={handleAddManualTask} className="flex gap-2">
                  <input
                    type="text"
                    value={newTaskText}
                    onChange={(e) => setNewTaskText(e.target.value)}
                    placeholder={`Añadir nota por hacer a ${activeUnit.amb.code}...`}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Añadir
                  </button>
                </form>

                {activeUnit.manualTasks.length > 0 && (
                  <div className="space-y-1.5">
                    {activeUnit.manualTasks.map((task) => (
                      <div
                        key={task.id}
                        className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                          task.done
                            ? 'bg-slate-50 border-slate-200 text-slate-400'
                            : 'bg-blue-50/50 border-blue-200 text-slate-900'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleManualTask(task.id)}
                          className="flex items-center gap-2 text-left flex-1 min-w-0"
                        >
                          {task.done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                          <span
                            className={`font-semibold truncate ${
                              task.done ? 'line-through' : ''
                            }`}
                          >
                            {task.text}
                          </span>
                        </button>
                        {!task.done && onSendSelectedBreakdownsToWorkOrder && (
                          <label
                            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-blue-200 text-[10px] font-bold text-blue-700 cursor-pointer shrink-0"
                            title="Seleccionar para mandar a Orden Externa"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(
                                selectedBreakdownIds[`manual-${task.id}`]
                              )}
                              onChange={() =>
                                setSelectedBreakdownIds((prev) => ({
                                  ...prev,
                                  [`manual-${task.id}`]: !prev[`manual-${task.id}`],
                                }))
                              }
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                            />
                            Taller
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteManualTask(task.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {showClosedModal && (
        <div
          onClick={() => setShowClosedModal(false)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-extrabold">
                  Historial de Partes Cerrados ({closedReports.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowClosedModal(false)}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
              >
                Cerrar
              </button>
            </div>
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <input
                type="text"
                value={closedSearch}
                onChange={(e) => setClosedSearch(e.target.value)}
                placeholder="Buscar por unidad, matrícula, avería o resolución..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              {closedReports
                .filter((r) => {
                  const q = closedSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    r.ambulanceCode.toLowerCase().includes(q) ||
                    r.plate.toLowerCase().includes(q) ||
                    r.summary.toLowerCase().includes(q) ||
                    r.resolution.toLowerCase().includes(q) ||
                    r.reporterName.toLowerCase().includes(q)
                  );
                })
                .map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900">
                        {r.ambulanceCode} ({r.plate})
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {r.closureType} • {r.closedAt}
                      </span>
                    </div>
                    <p className="text-slate-700 font-semibold">{r.summary}</p>
                    <p className="text-emerald-800">
                      <span className="font-bold">Resolución:</span>{' '}
                      {r.resolution}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Reportó: {r.reporterName} • Cerró: {r.closedBy}
                      {r.linkedWorkOrderCode ? ` • ${r.linkedWorkOrderCode}` : ''}
                      {r.workshopName ? ` (${r.workshopName})` : ''}
                    </p>
                  </div>
                ))}
              {closedReports.length === 0 && (
                <p className="text-center text-slate-500 py-8">
                  Aún no hay partes cerrados registrados.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      {showQuickSendModal && activeUnit && onSendSelectedBreakdownsToWorkOrder && (
        <QuickSendToWorkshopModal
          ambulance={activeUnit.amb}
          workshops={workshops}
          workOrders={workOrders}
          openWorkOrders={activeUnit.openWos}
          spareParts={spareParts}
          onClose={() => setShowQuickSendModal(false)}
          onSubmit={({
            title,
            workshopId,
            priority,
            initialStatus,
            existingWorkOrderId,
            partsToAttach,
          }) => {
            const syntheticItem: PizarraTodoItem = {
              id: `quick-${Date.now()}`,
              category: 'Checklist / Parte',
              urgency:
                priority === 'Crítica (Urgente)' ? 'critical' : 'warning',
              title,
              detail: `Alta directa desde Pizarra (${today})`,
              targetTab: 'workorders',
            };
            const result = onSendSelectedBreakdownsToWorkOrder(
              activeUnit.amb.id,
              workshopId,
              [syntheticItem],
              priority,
              initialStatus,
              { existingWorkOrderId, partsToAttach }
            );
            setShowQuickSendModal(false);
            const code =
              result && typeof result === 'object' ? result.code : undefined;
            const id =
              result && typeof result === 'object' ? result.id : undefined;
            const appended =
              result && typeof result === 'object' ? result.appended : false;
            setSentWoNotice({
              text: appended
                ? `✅ Incidencia añadida a ${code || 'la orden abierta'} (${activeUnit.amb.code}).`
                : `✅ Creada ${code || 'Orden Externa'} para ${activeUnit.amb.code}.`,
              woId: id,
              woCode: code,
            });
          }}
        />
      )}

      {closingWo && activeUnit && (
        <QuickCloseWorkOrderModal
          workOrder={closingWo}
          ambulance={activeUnit.amb}
          workshop={workshops.find((w) => w.id === closingWo.workshopId)}
          onClose={() => setClosingWo(null)}
          onConfirmClose={({
            workshopReport,
            warranty,
            markAmbulanceAvailable,
          }) => {
            if (onCloseWorkOrderWithDetails) {
              onCloseWorkOrderWithDetails(
                closingWo.id,
                workshopReport,
                warranty,
                markAmbulanceAvailable
              );
            } else if (onCloseWorkOrder) {
              onCloseWorkOrder(closingWo.id);
            }
            setSentWoNotice({
              text: `✅ Cerrada ${closingWo.code} (${activeUnit.amb.code})${
                markAmbulanceAvailable ? ' • Unidad Disponible' : ''
              }.`,
              woId: closingWo.id,
              woCode: closingWo.code,
            });
            setClosingWo(null);
          }}
        />
      )}
      {showQuickInspectionModal && activeUnit && onSubmitQuickInspection && (
        <QuickInspectionModal
          ambulance={activeUnit.amb}
          inspectorLabel={`${currentRole} de Flota`}
          onClose={() => setShowQuickInspectionModal(false)}
          onSave={(checklistData, faultCount) => {
            onSubmitQuickInspection(checklistData);
            setShowQuickInspectionModal(false);
            setInspectionNotice(
              faultCount === 0
                ? `✅ Revisión rápida guardada para ${activeUnit.amb.code}: Todo OK.`
                : `✅ Revisión guardada para ${activeUnit.amb.code}: ${faultCount} incidencia(s) añadidas a Pizarra.`
            );
          }}
        />
      )}
      {shiftSummaryModal && (
        <div
          onClick={() => setShiftSummaryModal(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-panel-in"
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-300" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    Parte de Cambio de Turno (WhatsApp)
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {shiftSummaryModal.provider === 'gemini-free'
                      ? 'Redactado con Gemini IA'
                      : shiftSummaryModal.loading
                      ? 'Analizando flota...'
                      : 'Resumen local listo para compartir'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShiftSummaryModal(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
              >
                Cerrar
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {shiftSummaryModal.loading ? (
                <div className="py-10 text-center text-slate-500 font-semibold animate-pulse">
                  Generando parte ejecutivo del turno...
                </div>
              ) : (
                <textarea
                  rows={11}
                  value={shiftSummaryModal.text}
                  onChange={(e) =>
                    setShiftSummaryModal((prev) =>
                      prev
                        ? { ...prev, text: e.target.value, copied: false }
                        : null
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={shiftSummaryModal.loading}
                  onClick={() => handleOpenShiftSummary()}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold mr-auto"
                >
                  Regenerar
                </button>
                <button
                  type="button"
                  disabled={
                    shiftSummaryModal.loading || !shiftSummaryModal.text.trim()
                  }
                  onClick={() => {
                    navigator.clipboard?.writeText(shiftSummaryModal.text);
                    setShiftSummaryModal((prev) =>
                      prev ? { ...prev, copied: true } : null
                    );
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold"
                >
                  {shiftSummaryModal.copied ? '✅ Copiado' : 'Copiar'}
                </button>
                <button
                  type="button"
                  disabled={
                    shiftSummaryModal.loading || !shiftSummaryModal.text.trim()
                  }
                  onClick={() =>
                    window.open(
                      `https://wa.me/?text=${encodeURIComponent(
                        shiftSummaryModal.text
                      )}`,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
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

      {/* Modal rápido: Solucionado en el momento (sin taller) */}
      {resolvingInPlace && activeUnit && onResolveItemsInPlace && (
        <div
          onClick={() => setResolvingInPlace(null)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-emerald-200 space-y-3.5 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Solucionado en el momento (Sin taller)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {activeUnit.amb.code} ({activeUnit.amb.plate}) ·{' '}
                    {resolvingInPlace.items.length === 1
                      ? 'Cierra solo este proceso de forma independiente'
                      : `Cierra estos ${resolvingInPlace.items.length} procesos sin taller`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResolvingInPlace(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="max-h-32 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 space-y-1 text-[11px] text-slate-800">
              {resolvingInPlace.items.map((it) => (
                <li key={it.id} className="font-semibold flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{it.title}</span>
                </li>
              ))}
            </ul>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                ¿Qué se hizo para solucionarlo? (opcional)
              </label>
              <input
                type="text"
                autoFocus
                value={resolvingInPlace.note}
                onChange={(e) =>
                  setResolvingInPlace((prev) =>
                    prev ? { ...prev, note: e.target.value } : null
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onResolveItemsInPlace(
                      activeUnit.amb.id,
                      resolvingInPlace.items,
                      resolvingInPlace.note
                    );
                    const nextSel = { ...selectedBreakdownIds };
                    resolvingInPlace.items.forEach((it) => {
                      delete nextSel[it.id];
                    });
                    setSelectedBreakdownIds(nextSel);
                    setSentWoNotice({
                      text: `✅ Cerrado(s) ${resolvingInPlace.items.length} proceso(s) en el momento (sin taller) en ${activeUnit.amb.code}.`,
                    });
                    setResolvingInPlace(null);
                  }
                }}
                placeholder="Ej: Bombilla cambiada en campa, fusible repuesto, ajuste rápido..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setResolvingInPlace(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onResolveItemsInPlace(
                    activeUnit.amb.id,
                    resolvingInPlace.items,
                    resolvingInPlace.note
                  );
                  const nextSel = { ...selectedBreakdownIds };
                  resolvingInPlace.items.forEach((it) => {
                    delete nextSel[it.id];
                  });
                  setSelectedBreakdownIds(nextSel);
                  setSentWoNotice({
                    text: `✅ Cerrado(s) ${resolvingInPlace.items.length} proceso(s) en el momento (sin taller) en ${activeUnit.amb.code}.`,
                  });
                  setResolvingInPlace(null);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4" />
                Confirmar (Sin taller)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
