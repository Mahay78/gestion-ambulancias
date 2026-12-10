import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Ambulance,
  ExternalWorkshop,
  SparePart,
  StockMovement,
  StockMovementType,
  UserRole,
  WorkOrder,
} from '../types';
import { getLocalDateString } from '../utils/dateUtils';
import {
  Package,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Truck,
  RefreshCw,
  Search,
  ShoppingCart,
  History,
  MessageCircle,
  PackageCheck,
  ArrowUpDown,
  QrCode,
  Mail,
  Tag,
  Edit3,
  Trash2,
  ClipboardCheck,
} from 'lucide-react';
const BarcodeScannerModal = lazy(() =>
  import('./BarcodeScannerModal').then((m) => ({
    default: m.BarcodeScannerModal,
  }))
);
import { WarehouseQrLabelsModal } from './WarehouseQrLabelsModal';
import { PartFormModal } from './modals/PartFormModal';
import { PhysicalCountModal } from './modals/PhysicalCountModal';
import { PART_CATEGORIES } from '../utils/partLookup';
import { sendEmailViaLinkedGmail } from '../utils/driveSync';
import { getSavedBossEmail } from '../utils/storage';

interface PartsInventoryViewProps {
  spareParts: SparePart[];
  ambulances: Ambulance[];
  workshops?: ExternalWorkshop[];
  workOrders?: WorkOrder[];
  stockMovements: StockMovement[];
  currentRole?: UserRole;
  onAddSparePart: (part: Omit<SparePart, 'id'>) => void;
  onUpdateSparePart?: (part: SparePart) => void;
  onDeleteSparePart?: (partId: string) => void;
  onSetPhysicalStockCount?: (
    partId: string,
    realCount: number,
    notes?: string
  ) => void;
  onUpdatePartStock: (partId: string, delta: number, notes?: string) => void;
  onRecordCustomMovement?: (
    partId: string,
    type: StockMovementType,
    quantity: number,
    destination: string,
    notes: string,
    performedBy: string
  ) => void;
  onRestockVehiclePart: (ambulanceId: string, partId: string) => void;
  onReceiveSupplierOrder: (partId: string, quantityToAdd: number) => void;
}

export const PartsInventoryView: React.FC<PartsInventoryViewProps> = ({
  spareParts,
  ambulances,
  workshops = [],
  workOrders = [],
  stockMovements,
  currentRole = 'Encargado',
  onAddSparePart,
  onUpdateSparePart,
  onDeleteSparePart,
  onSetPhysicalStockCount,
  onUpdatePartStock,
  onRecordCustomMovement,
  onRestockVehiclePart,
  onReceiveSupplierOrder,
}) => {
  const [subTab, setSubTab] = useState<
    'warehouse' | 'vehicles' | 'orders' | 'movements'
  >('warehouse');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [onlyMissingOnboard, setOnlyMissingOnboard] = useState(false);

  // Modales de Repuesto (Alta / Edición / Alta desde escáner), Recuento y Movimientos
  const [showPartModal, setShowPartModal] = useState(false);
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [scannedNewCode, setScannedNewCode] = useState<string | undefined>(
    undefined
  );
  const [countingPart, setCountingPart] = useState<SparePart | null>(null);
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [showQrLabels, setShowQrLabels] = useState(false);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);

  const defaultUserLabel = `${currentRole} de Flota`;

  const [newMovForm, setNewMovForm] = useState({
    partId: spareParts[0]?.id || '',
    type: 'Entrada' as StockMovementType,
    quantity: 1,
    destinationPreset: 'Almacén Central',
    customDestination: '',
    notes: '',
    performedBy: defaultUserLabel,
  });

  // Sincronizar partId inicial cuando cambia el catálogo y usuario cuando cambia el rol (#3)
  useEffect(() => {
    setNewMovForm((prev) => {
      const hasValidPart = spareParts.some((sp) => sp.id === prev.partId);
      const nextPartId = hasValidPart ? prev.partId : spareParts[0]?.id || '';
      return {
        ...prev,
        partId: nextPartId,
        performedBy: defaultUserLabel,
      };
    });
  }, [spareParts, defaultUserLabel]);

  const openWorkOrders = workOrders.filter((wo) => wo.status !== 'Cerrada');

  const getDefaultPresetForMovementType = (type: StockMovementType): string => {
    if (type === 'Salida a vehículo') {
      const firstAmb = ambulances[0];
      return firstAmb ? `${firstAmb.code} (${firstAmb.plate})` : '__manual__';
    }
    if (type === 'Salida a reparación') {
      const firstWo = openWorkOrders[0];
      if (firstWo) {
        const amb = ambulances.find((a) => a.id === firstWo.ambulanceId);
        const ws = workshops.find((w) => w.id === firstWo.workshopId);
        return `${amb?.code || 'Unidad'} • ${firstWo.code} (${ws?.name || 'Taller externo'})`;
      }
      const firstWs = workshops[0];
      return firstWs ? firstWs.name : '__manual__';
    }
    if (type === 'Entrada') return 'Recepción proveedor / Almacén Central';
    return 'Almacén Central';
  };

  const openMovementModalWith = (
    overrides?: Partial<{ partId: string; type: StockMovementType }>
  ) => {
    const nextType = overrides?.type || 'Entrada';
    setNewMovForm((prev) => ({
      ...prev,
      partId: overrides?.partId || prev.partId || spareParts[0]?.id || '',
      type: nextType,
      quantity: 1,
      destinationPreset: getDefaultPresetForMovementType(nextType),
      customDestination: '',
      notes: '',
      performedBy: defaultUserLabel,
    }));
    setShowMovementModal(true);
  };

  const filteredParts = spareParts.filter((p) => {
    const matchesCategory =
      selectedCategory === 'Todas' || p.category === selectedCategory;
    const matchesQuery =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.warehouseLocation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.supplier.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.compatibleModels.some((m) =>
        m.toLowerCase().includes(searchQuery.toLowerCase())
      );
    const matchesMissing =
      !onlyMissingOnboard ||
      ambulances.some((amb) =>
        amb.onboardParts.some(
          (op) => op.partId === p.id && op.currentQty < op.requiredQty
        )
      );
    return matchesCategory && matchesQuery && matchesMissing;
  });

  const totalUnitsInStock = spareParts.reduce(
    (acc, p) => acc + p.stockQuantity,
    0
  );

  const lowStockCount = spareParts.filter(
    (p) => p.stockQuantity <= p.minStockAlert
  ).length;

  // Calcular Lista Automática de Pedido a Proveedores (sin importes)
  const supplierOrderLines = spareParts
    .map((part) => {
      const missingAcrossVehicles = ambulances.reduce((sum, amb) => {
        const onboard = amb.onboardParts.find((op) => op.partId === part.id);
        if (!onboard) return sum;
        return sum + Math.max(0, onboard.requiredQty - onboard.currentQty);
      }, 0);

      const warehouseShortfall = Math.max(
        0,
        part.minStockAlert * 2 - part.stockQuantity
      );
      const needsOrder =
        part.stockQuantity <= part.minStockAlert ||
        missingAcrossVehicles > part.stockQuantity;

      const suggestedOrderQty = Math.max(
        1,
        warehouseShortfall + missingAcrossVehicles
      );

      return {
        part,
        missingAcrossVehicles,
        needsOrder,
        suggestedOrderQty,
      };
    })
    .filter((item) => item.needsOrder);

  const sendSupplierOrderViaWhatsApp = () => {
    if (supplierOrderLines.length === 0) return;
    const lines = supplierOrderLines
      .map(
        (l) =>
          `• *${l.part.name}* (${l.part.sku}) → Solicitar *${l.suggestedOrderQty} uds.* [Proveedor: ${l.part.supplier || 'Sin proveedor'} (${l.part.supplierContact || 'Sin contacto'}) | Stock actual: ${l.part.stockQuantity}]`
      )
      .join('\n');

    const text = [
      `📦 *SOLICITUD DE PEDIDO DE REPUESTOS — AMBU-LZFLOTA*`,
      `Fecha: ${getLocalDateString()}`,
      ``,
      lines,
    ].join('\n');

    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleSavePartFromModal = (
    partData: Omit<SparePart, 'id'>,
    existingId?: string
  ) => {
    if (existingId && onUpdateSparePart) {
      onUpdateSparePart({ ...partData, id: existingId });
      setOrderNotice(`Repuesto "${partData.name}" actualizado.`);
      setTimeout(() => setOrderNotice(null), 3500);
    } else {
      onAddSparePart(partData);
      setOrderNotice(`Repuesto "${partData.name}" añadido al almacén.`);
      setTimeout(() => setOrderNotice(null), 3500);
    }
    setShowPartModal(false);
    setEditingPart(null);
    setScannedNewCode(undefined);
  };

  const handleDeleteWithConfirm = (part: SparePart) => {
    if (!onDeleteSparePart) return;
    const confirmed = window.confirm(
      `¿Eliminar "${part.name}" (${part.sku}) del almacén? Esta acción quedará registrada en auditoría.`
    );
    if (!confirmed) return;
    onDeleteSparePart(part.id);
    setOrderNotice(`Repuesto "${part.name}" eliminado.`);
    setTimeout(() => setOrderNotice(null), 3500);
  };

  const handleCreateCustomMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedDestination =
      newMovForm.destinationPreset === '__manual__'
        ? newMovForm.customDestination.trim()
        : newMovForm.destinationPreset.trim();

    if (!newMovForm.partId || newMovForm.quantity <= 0 || !resolvedDestination) {
      return;
    }

    if (onRecordCustomMovement) {
      onRecordCustomMovement(
        newMovForm.partId,
        newMovForm.type,
        newMovForm.quantity,
        resolvedDestination,
        newMovForm.notes,
        newMovForm.performedBy.trim() || defaultUserLabel
      );
    } else {
      const sign =
        newMovForm.type === 'Salida a reparación' ||
        newMovForm.type === 'Salida a vehículo'
          ? -newMovForm.quantity
          : newMovForm.quantity;
      onUpdatePartStock(newMovForm.partId, sign, newMovForm.notes);
    }
    setShowMovementModal(false);
    setNewMovForm((prev) => ({
      ...prev,
      notes: '',
      quantity: 1,
      customDestination: '',
    }));
  };

  const selectedMovPart = spareParts.find((sp) => sp.id === newMovForm.partId);
  const isMovOutbound =
    newMovForm.type === 'Salida a reparación' ||
    newMovForm.type === 'Salida a vehículo';
  const hasInsufficientStock =
    isMovOutbound &&
    selectedMovPart !== undefined &&
    newMovForm.quantity > selectedMovPart.stockQuantity;

  return (
    <div className="space-y-6">
      {/* Cabecera de Inventario y Selector de 4 Sub-Pestañas */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('warehouse')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === 'warehouse'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Package className="w-4 h-4" />
            Almacén ({spareParts.length})
          </button>

          <button
            type="button"
            onClick={() => setSubTab('vehicles')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === 'vehicles'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Truck className="w-4 h-4" />
            Dotación ({ambulances.length})
          </button>

          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === 'orders'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            Pedidos ({supplierOrderLines.length})
          </button>

          <button
            type="button"
            onClick={() => setSubTab('movements')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              subTab === 'movements'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            Movimientos ({stockMovements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="text-right text-xs">
            <span className="text-slate-400 block">
              Stock Total ({lowStockCount} en alerta)
            </span>
            <span className="text-sm font-extrabold text-slate-900">
              {totalUnitsInStock} uds.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowBarcodeScanner(true)}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <QrCode className="w-4 h-4" />
            Escanear QR / Barras
          </button>
          <button
            type="button"
            onClick={() => setShowQrLabels(true)}
            className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <Tag className="w-4 h-4" />
            Etiquetas QR
          </button>
          {lowStockCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                const lines = spareParts
                  .filter((p) => p.stockQuantity <= p.minStockAlert)
                  .map(
                    (p) =>
                      `- ${p.name} (SKU: ${p.sku}) | Actual: ${p.stockQuantity} / Mín: ${p.minStockAlert} | Pedir: ${Math.max(1, p.minStockAlert * 2 - p.stockQuantity)} uds | Proveedor: ${p.supplier || 'Sin proveedor'}`
                  );
                const text = `PEDIDO AUTOMÁTICO DE REPUESTOS BAJO MÍNIMO (${lines.length} refs):\n\n${lines.join('\n')}`;
                const bossEmail = getSavedBossEmail();
                if (bossEmail) {
                  try {
                    const res = await sendEmailViaLinkedGmail({
                      to: bossEmail,
                      subject: `Ambu-lzflota • Pedido reposición (${lines.length} repuestos)`,
                      body: text,
                    });
                    if (res.ok) {
                      setOrderNotice(
                        `Lista de pedido enviada por email a ${bossEmail}`
                      );
                      setTimeout(() => setOrderNotice(null), 5000);
                      return;
                    }
                  } catch {
                    // fallback a WhatsApp
                  }
                }
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(text)}`,
                  '_blank'
                );
              }}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5"
              title="Generar y enviar lista de compra de repuestos bajo mínimo"
            >
              <Mail className="w-4 h-4" />
              Pedir Bajo Mínimos ({lowStockCount})
            </button>
          )}
          <button
            type="button"
            disabled={spareParts.length === 0}
            onClick={() => openMovementModalWith()}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowUpDown className="w-4 h-4" />
            Registrar Movimiento
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPart(null);
              setScannedNewCode(undefined);
              setShowPartModal(true);
            }}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nuevo Repuesto
          </button>
        </div>
      </div>

      {/* Sub-pestaña 1: Almacén Propio de Repuestos (Sin Costes) */}
      {subTab === 'warehouse' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Buscar por SKU, nombre, ubicación en almacén, proveedor o modelo compatible..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['Todas', ...PART_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOnlyMissingOnboard((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  onlyMissingOnboard
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                }`}
              >
                Falta en ambulancias
              </button>
            </div>
          </div>

          {filteredParts.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500 space-y-2">
              <p className="font-semibold text-slate-700">
                No hay repuestos que coincidan con los filtros actuales.
              </p>
              <p>
                Usa <strong>Nuevo Repuesto</strong> o{' '}
                <strong>Escanear QR / Barras</strong> para añadir referencias
                con búsqueda automática en internet e IA.
              </p>
            </div>
          ) : (
            <>
              {/* Vista Tarjetas para Móvil (< md) (#8) */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredParts.map((part) => {
                  const isLow = part.stockQuantity <= part.minStockAlert;
                  return (
                    <div
                      key={`mob-${part.id}`}
                      className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-500 block">
                            {part.sku}
                          </span>
                          <h4 className="font-extrabold text-slate-900 text-sm leading-snug">
                            {part.name}
                          </h4>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {part.category} • {part.warehouseLocation}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-extrabold shrink-0 ${
                            isLow
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                          {part.stockQuantity} / mín {part.minStockAlert}
                        </span>
                      </div>

                      {(part.supplier || part.compatibleModels.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {part.isVehicleOnboardStandard && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                              Dotación a Bordo
                            </span>
                          )}
                          {part.supplier && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                              Prov: {part.supplier}
                            </span>
                          )}
                          {part.compatibleModels.map((m) => (
                            <span
                              key={m}
                              className="px-2 py-0.5 rounded bg-slate-100 text-slate-600"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePartStock(
                                part.id,
                                -1,
                                'Ajuste rápido salida (-1)'
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-extrabold"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePartStock(
                                part.id,
                                1,
                                'Ajuste rápido entrada (+1)'
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-extrabold"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePartStock(
                                part.id,
                                5,
                                'Recepción lote almacén (+5)'
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold"
                          >
                            +5
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {onSetPhysicalStockCount && (
                            <button
                              type="button"
                              onClick={() => setCountingPart(part)}
                              title="Recuento físico rápido"
                              className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-bold inline-flex items-center gap-1"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              Recuento
                            </button>
                          )}
                          {onUpdateSparePart && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPart(part);
                                setScannedNewCode(undefined);
                                setShowPartModal(true);
                              }}
                              aria-label="Editar repuesto"
                              className="p-2 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteSparePart && (
                            <button
                              type="button"
                              onClick={() => handleDeleteWithConfirm(part)}
                              aria-label="Eliminar repuesto"
                              className="p-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vista Tabla para Tablet/Escritorio (md+) */}
              <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                        <th className="py-3 px-4">SKU / Repuesto</th>
                        <th className="py-3 px-4">Categoría</th>
                        <th className="py-3 px-4">Modelos Compatibles</th>
                        <th className="py-3 px-4">
                          Ubicación Almacén / Proveedor
                        </th>
                        <th className="py-3 px-4 text-center">
                          Cantidad / Mínimo
                        </th>
                        <th className="py-3 px-4 text-right">
                          Stock y Acciones
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredParts.map((part) => {
                        const isLow = part.stockQuantity <= part.minStockAlert;
                        return (
                          <tr key={part.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4">
                              <span className="font-mono text-[11px] text-slate-500 block">
                                {part.sku}
                              </span>
                              <span className="font-bold text-slate-900 text-sm">
                                {part.name}
                              </span>
                              {part.isVehicleOnboardStandard && (
                                <span className="inline-block mt-1 text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                                  Dotación a Bordo
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-700">
                              {part.category}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap gap-1">
                                {part.compatibleModels.map((m) => (
                                  <span
                                    key={m}
                                    className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]"
                                  >
                                    {m}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              <strong className="text-slate-800 block">
                                {part.warehouseLocation}
                              </strong>
                              <span className="font-semibold text-slate-700">
                                {part.supplier || '-'}
                              </span>
                              {part.supplierContact && (
                                <span className="block text-[11px] text-slate-400">
                                  {part.supplierContact}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold ${
                                  isLow
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isLow && (
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                )}
                                {part.stockQuantity} uds.
                              </span>
                              <span className="block text-[10px] text-slate-500 mt-0.5">
                                Stock mín: {part.minStockAlert}
                              </span>
                              <div className="w-20 h-1.5 rounded-full bg-slate-200 overflow-hidden mx-auto mt-1">
                                <div
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.round(
                                        (part.stockQuantity /
                                          Math.max(1, part.minStockAlert * 2)) *
                                          100
                                      )
                                    )}%`,
                                  }}
                                  className={`h-full ${
                                    isLow ? 'bg-rose-600' : 'bg-emerald-600'
                                  }`}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePartStock(
                                      part.id,
                                      -1,
                                      'Ajuste rápido salida (-1)'
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 font-bold"
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePartStock(
                                      part.id,
                                      1,
                                      'Ajuste rápido entrada (+1)'
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 font-bold"
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePartStock(
                                      part.id,
                                      5,
                                      'Recepción lote almacén (+5)'
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                                >
                                  +5
                                </button>
                                {onSetPhysicalStockCount && (
                                  <button
                                    type="button"
                                    onClick={() => setCountingPart(part)}
                                    title="Recuento físico de inventario"
                                    className="p-1.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                                  >
                                    <ClipboardCheck className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {onUpdateSparePart && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPart(part);
                                      setScannedNewCode(undefined);
                                      setShowPartModal(true);
                                    }}
                                    title="Editar repuesto"
                                    className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {onDeleteSparePart && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWithConfirm(part)}
                                    title="Eliminar repuesto"
                                    className="p-1.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Sub-pestaña 2: Dotación a Bordo Obligatoria por Vehículo (OK / Falta) */}
      {subTab === 'vehicles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {ambulances.map((amb) => {
            const missingTotal = amb.onboardParts.reduce(
              (acc, p) => acc + Math.max(0, p.requiredQty - p.currentQty),
              0
            );
            return (
              <div
                key={amb.id}
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-bold">
                        {amb.code}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">
                        {amb.brand} {amb.model} ({amb.plate})
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {amb.type} • {amb.baseLocation}
                    </p>
                  </div>

                  {missingTotal === 0 ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Dotación OK
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Falta (
                      {missingTotal} uds.)
                    </span>
                  )}
                </div>

                <div className="p-4 divide-y divide-slate-100 text-xs">
                  {amb.onboardParts.map((item) => {
                    const isComplete = item.currentQty >= item.requiredQty;
                    return (
                      <div
                        key={item.partId}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-extrabold text-[10px] ${
                                isComplete
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              {isComplete ? 'OK' : 'FALTA'}
                            </span>
                            <p className="font-semibold text-slate-800">
                              {item.partName}
                            </p>
                          </div>
                          <p className="text-slate-500 mt-0.5">
                            A bordo: <strong>{item.currentQty}</strong> /
                            Exigido: <strong>{item.requiredQty}</strong>
                          </p>
                        </div>

                        {isComplete ? (
                          <span className="text-emerald-600 font-bold">
                            Completo
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onRestockVehiclePart(amb.id, item.partId)
                            }
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" /> Suministrar
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sub-pestaña 3: Pedidos a Proveedor Opcionales (Sin Importes) */}
      {subTab === 'orders' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-rose-600" />
                Pedidos a Proveedores (Sin Importes — Basado en Stock Mínimo)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Referencias con cantidad menor o igual al stock mínimo o
                pendientes de reponer en la dotación de las ambulancias.
              </p>
            </div>

            {supplierOrderLines.length > 0 && (
              <button
                type="button"
                onClick={sendSupplierOrderViaWhatsApp}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-xs"
              >
                <MessageCircle className="w-4 h-4" />
                Enviar Pedido por WhatsApp
              </button>
            )}
          </div>

          {supplierOrderLines.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Todas las referencias superan el stock mínimo. No hay pedidos
              pendientes a proveedor.
            </div>
          ) : (
            <>
              {/* Tarjetas móvil (< md) (#8) */}
              <div className="divide-y divide-slate-200 md:hidden">
                {supplierOrderLines.map(
                  ({ part, missingAcrossVehicles, suggestedOrderQty }) => (
                    <div
                      key={`mob-ord-${part.id}`}
                      className="p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {part.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {part.sku} • {part.warehouseLocation}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            Proveedor:{' '}
                            <strong>{part.supplier || 'Sin proveedor'}</strong>{' '}
                            {part.supplierContact
                              ? `(${part.supplierContact})`
                              : ''}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-extrabold shrink-0">
                          +{suggestedOrderQty} uds.
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                          Stock: {part.stockQuantity} / mín {part.minStockAlert}
                          {missingAcrossVehicles > 0
                            ? ` • Faltan ${missingAcrossVehicles} en flota`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onReceiveSupplierOrder(part.id, suggestedOrderQty)
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Registrar Entrada
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Tabla escritorio (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-500 font-bold uppercase">
                      <th className="py-3 px-4">Proveedor / Contacto</th>
                      <th className="py-3 px-4">Repuesto / SKU / Ubicación</th>
                      <th className="py-3 px-4 text-center">Stock Almacén</th>
                      <th className="py-3 px-4 text-center">
                        Faltan en Ambulancias
                      </th>
                      <th className="py-3 px-4 text-center">
                        Cantidad a Pedir
                      </th>
                      <th className="py-3 px-4 text-right">
                        Recepción en Almacén
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {supplierOrderLines.map(
                      ({ part, missingAcrossVehicles, suggestedOrderQty }) => (
                        <tr key={part.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 block">
                              {part.supplier || 'Sin proveedor'}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {part.supplierContact || 'Contacto general'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">
                              {part.name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {part.sku} • {part.warehouseLocation}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                              {part.stockQuantity} / mín {part.minStockAlert}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center font-semibold text-purple-700">
                            {missingAcrossVehicles > 0
                              ? `${missingAcrossVehicles} uds.`
                              : '-'}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-3 py-1 rounded-lg bg-slate-900 text-white font-extrabold">
                              +{suggestedOrderQty} uds.
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                onReceiveSupplierOrder(
                                  part.id,
                                  suggestedOrderQty
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Registrar Entrada
                            </button>
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Sub-pestaña 4: Historial de Movimientos de Stock */}
      {subTab === 'movements' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-blue-600" />
                Movimientos de Stock (Entrada, Salida a reparación, Salida a
                vehículo y Ajuste)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Trazabilidad completa con fecha, cantidad, destino, notas y
                usuario que realiza la operación.
              </p>
            </div>
            <button
              type="button"
              disabled={spareParts.length === 0}
              onClick={() => openMovementModalWith()}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Movimiento Manual
            </button>
          </div>

          {stockMovements.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Aún no hay movimientos registrados en el almacén.
            </div>
          ) : (
            <>
              {/* Tarjetas móvil (< md) (#8) */}
              <div className="divide-y divide-slate-200 md:hidden">
                {stockMovements.map((mov) => (
                  <div
                    key={`mob-mov-${mov.id}`}
                    className="p-4 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          mov.quantityChange < 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {mov.type}
                      </span>
                      <span
                        className={`font-extrabold text-sm ${
                          mov.quantityChange < 0
                            ? 'text-rose-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {mov.quantityChange > 0
                          ? `+${mov.quantityChange}`
                          : mov.quantityChange}{' '}
                        uds.
                      </span>
                    </div>
                    <div className="font-bold text-slate-900">
                      {mov.partName}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-400">
                        ({mov.sku})
                      </span>
                    </div>
                    <div className="text-slate-700 font-semibold">
                      Destino: {mov.targetReference}
                    </div>
                    {mov.notes && (
                      <div className="text-slate-500">{mov.notes}</div>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span className="font-mono">{mov.date}</span>
                      <span>{mov.performedBy}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabla escritorio (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-500 font-bold uppercase">
                      <th className="py-3 px-4">Fecha / Hora</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4">Repuesto / SKU</th>
                      <th className="py-3 px-4 text-center">Cantidad</th>
                      <th className="py-3 px-4">Destino / Referencia</th>
                      <th className="py-3 px-4">Notas</th>
                      <th className="py-3 px-4">Usuario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {stockMovements.map((mov) => (
                      <tr key={mov.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-slate-600">
                          {mov.date}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                              mov.quantityChange < 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {mov.type}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900">
                            {mov.partName}
                          </span>
                          <span className="block font-mono text-[11px] text-slate-400">
                            {mov.sku}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`font-extrabold text-sm ${
                              mov.quantityChange < 0
                                ? 'text-rose-600'
                                : 'text-emerald-600'
                            }`}
                          >
                            {mov.quantityChange > 0
                              ? `+${mov.quantityChange}`
                              : mov.quantityChange}{' '}
                            uds.
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {mov.targetReference}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {mov.notes || '-'}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-medium">
                          {mov.performedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal Registrar Movimiento de Stock con destino inteligente (#3 y #4) */}
      {showMovementModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              Registrar Movimiento de Almacén
            </h3>
            <form
              onSubmit={handleCreateCustomMovement}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Repuesto
                </label>
                <select
                  value={newMovForm.partId}
                  onChange={(e) =>
                    setNewMovForm({ ...newMovForm, partId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                >
                  {spareParts.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.sku} — {sp.name} (Actual: {sp.stockQuantity} uds.)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Tipo de Movimiento
                  </label>
                  <select
                    value={newMovForm.type}
                    onChange={(e) => {
                      const nextType = e.target.value as StockMovementType;
                      setNewMovForm({
                        ...newMovForm,
                        type: nextType,
                        destinationPreset:
                          getDefaultPresetForMovementType(nextType),
                        customDestination: '',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                  >
                    <option value="Entrada">Entrada</option>
                    <option value="Salida a reparación">
                      Salida a reparación
                    </option>
                    <option value="Salida a vehículo">Salida a vehículo</option>
                    <option value="Ajuste">Ajuste</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Cantidad (uds.)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newMovForm.quantity}
                    onChange={(e) =>
                      setNewMovForm({
                        ...newMovForm,
                        quantity: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                  />
                </div>
              </div>

              {hasInsufficientStock && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                  Stock insuficiente: solo hay {selectedMovPart?.stockQuantity}{' '}
                  uds. disponibles en almacén.
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Destino / Referencia
                </label>
                <select
                  value={newMovForm.destinationPreset}
                  onChange={(e) =>
                    setNewMovForm({
                      ...newMovForm,
                      destinationPreset: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                >
                  {newMovForm.type === 'Salida a vehículo' && (
                    <optgroup label="Ambulancias de la Flota">
                      {ambulances.map((amb) => {
                        const label = `${amb.code} (${amb.plate})`;
                        return (
                          <option key={amb.id} value={label}>
                            {label} — {amb.brand} {amb.model}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}

                  {newMovForm.type === 'Salida a reparación' && (
                    <>
                      {openWorkOrders.length > 0 && (
                        <optgroup label="Órdenes de Taller Abiertas">
                          {openWorkOrders.map((wo) => {
                            const amb = ambulances.find(
                              (a) => a.id === wo.ambulanceId
                            );
                            const ws = workshops.find(
                              (w) => w.id === wo.workshopId
                            );
                            const label = `${amb?.code || 'Unidad'} • ${wo.code} (${ws?.name || 'Taller externo'})`;
                            return (
                              <option key={wo.id} value={label}>
                                {label} — {wo.title}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                      {workshops.length > 0 && (
                        <optgroup label="Talleres Externos">
                          {workshops.map((ws) => (
                            <option key={ws.id} value={ws.name}>
                              {ws.name} ({ws.specialty})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}

                  {(newMovForm.type === 'Entrada' ||
                    newMovForm.type === 'Ajuste') && (
                    <optgroup label="Almacén">
                      <option value="Recepción proveedor / Almacén Central">
                        Recepción proveedor / Almacén Central
                      </option>
                      <option value="Almacén Central">Almacén Central</option>
                      <option value="Regularización de inventario">
                        Regularización de inventario
                      </option>
                    </optgroup>
                  )}

                  <option value="__manual__">
                    Escribir destino personalizado...
                  </option>
                </select>

                {newMovForm.destinationPreset === '__manual__' && (
                  <input
                    type="text"
                    required
                    value={newMovForm.customDestination}
                    onChange={(e) =>
                      setNewMovForm({
                        ...newMovForm,
                        customDestination: e.target.value,
                      })
                    }
                    placeholder="Ej. AMB-04 / Talleres DieselSur / Almacén"
                    className="w-full mt-2 px-3 py-2 rounded-lg border border-slate-300"
                  />
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Notas
                </label>
                <input
                  type="text"
                  value={newMovForm.notes}
                  onChange={(e) =>
                    setNewMovForm({ ...newMovForm, notes: e.target.value })
                  }
                  placeholder="Motivo o albarán de entrega sin importes..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Usuario
                </label>
                <input
                  type="text"
                  required
                  value={newMovForm.performedBy}
                  onChange={(e) =>
                    setNewMovForm({
                      ...newMovForm,
                      performedBy: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowMovementModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={hasInsufficientStock}
                  className="px-4 py-2 rounded-lg bg-blue-600 disabled:opacity-40 text-white font-semibold hover:bg-blue-700"
                >
                  Guardar Movimiento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Alta / Edición de Repuesto con búsqueda automática Internet + IA (#1 y #6) */}
      {showPartModal && (
        <PartFormModal
          editingPart={editingPart}
          initialScannedCode={scannedNewCode}
          autoLookupOnOpen={Boolean(scannedNewCode && !editingPart)}
          onSave={handleSavePartFromModal}
          onClose={() => {
            setShowPartModal(false);
            setEditingPart(null);
            setScannedNewCode(undefined);
          }}
        />
      )}

      {/* Modal Recuento Físico de Inventario (#7) */}
      {countingPart && onSetPhysicalStockCount && (
        <PhysicalCountModal
          part={countingPart}
          onConfirmCount={(partId, realCount, notes) => {
            onSetPhysicalStockCount(partId, realCount, notes);
            setOrderNotice(
              `Recuento aplicado a "${countingPart.name}" (${realCount} uds.).`
            );
            setTimeout(() => setOrderNotice(null), 3500);
          }}
          onClose={() => setCountingPart(null)}
        />
      )}

      {/* Escáner QR / Código de Barras con alta + búsqueda automática si no existe (#6) */}
      {showBarcodeScanner && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            onDetected={(code) => {
              setShowBarcodeScanner(false);
              const trimmed = code.trim();
              const normalized = trimmed.toLowerCase();
              const match = spareParts.find(
                (p) =>
                  p.sku.toLowerCase() === normalized ||
                  p.id.toLowerCase() === normalized
              );
              setSubTab('warehouse');
              if (match) {
                setSearchQuery(trimmed);
                openMovementModalWith({
                  partId: match.id,
                  type: 'Salida a reparación',
                });
              } else {
                setEditingPart(null);
                setScannedNewCode(trimmed);
                setShowPartModal(true);
              }
            }}
            onClose={() => setShowBarcodeScanner(false)}
          />
        </Suspense>
      )}

      {orderNotice && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-700 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-lg">
          {orderNotice}
        </div>
      )}

      {showQrLabels && (
        <WarehouseQrLabelsModal
          spareParts={spareParts}
          onClose={() => setShowQrLabels(false)}
        />
      )}
    </div>
  );
};
