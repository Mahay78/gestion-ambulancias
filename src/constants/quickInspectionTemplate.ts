import { ChecklistItem, ChecklistItemStatus, FleetChecklist } from '../types';

export interface QuickInspectionPoint {
  id: string;
  section: ChecklistItem['section'];
  label: string;
  hint: string;
}

export interface QuickInspectionItemDraft extends QuickInspectionPoint {
  status: ChecklistItemStatus;
  comment: string;
  photoUrl?: string;
}

export const QUICK_INSPECTION_POINTS: QuickInspectionPoint[] = [
  {
    id: 'qi-niveles',
    section: 'Motor y Niveles',
    label: 'Niveles y fugas',
    hint: 'Aceite, refrigerante, AdBlue y testigos en cuadro',
  },
  {
    id: 'qi-frenos',
    section: 'Frenos, Dirección y Suspensión',
    label: 'Frenos y dirección',
    hint: 'Tacto de pedal, ruidos, freno de mano y ABS',
  },
  {
    id: 'qi-neumaticos',
    section: 'Neumáticos y Carrocería',
    label: 'Neumáticos y presiones',
    hint: 'Dibujo >3 mm, flancos y rueda de repuesto',
  },
  {
    id: 'qi-luces',
    section: 'Electricidad, Baterías y Prioritarios',
    label: 'Luces, prioritarios y sirena',
    hint: 'Puente LED, faros, intermitentes y sirena',
  },
  {
    id: 'qi-baterias',
    section: 'Electricidad, Baterías y Prioritarios',
    label: 'Baterías y toma exterior',
    hint: 'Arranque, auxiliar AGM e inversor 220V',
  },
  {
    id: 'qi-carroceria',
    section: 'Neumáticos y Carrocería',
    label: 'Carrocería, lunas y escobillas',
    hint: 'Golpes nuevos, cristales y limpiaparabrisas',
  },
  {
    id: 'qi-puertas',
    section: 'Neumáticos y Carrocería',
    label: 'Puertas, cierres y peldaño',
    hint: 'Portón trasero, puerta lateral y peldaño retráctil',
  },
  {
    id: 'qi-camilla',
    section: 'Célula Sanitaria y Camilla',
    label: 'Camilla, bancada y anclajes',
    hint: 'Fijación, elevación y cinturones de seguridad',
  },
  {
    id: 'qi-clima',
    section: 'Célula Sanitaria y Camilla',
    label: 'Climatización y luz de célula',
    hint: 'A/C cabina/célula, extractor y luces LED interiores',
  },
  {
    id: 'qi-limpieza',
    section: 'Célula Sanitaria y Camilla',
    label: 'Limpieza, desinfección y dotación',
    hint: 'Célula limpia, extintor, botiquín y oxígeno',
  },
];

export const createInitialQuickInspectionItems =
  (): QuickInspectionItemDraft[] =>
    QUICK_INSPECTION_POINTS.map((p) => ({
      ...p,
      status: 'OK',
      comment: '',
      photoUrl: undefined,
    }));

export const buildQuickInspectionChecklist = (params: {
  ambulanceId: string;
  date: string;
  inspectorName: string;
  mileageAtInspection: number;
  items: QuickInspectionItemDraft[];
  immobilizeUnit: boolean;
  generalNote?: string;
}): Omit<FleetChecklist, 'id'> => {
  const faultItems = params.items.filter((i) => i.status !== 'OK');
  const hasAveria = faultItems.some((i) => i.status === 'Avería');
  const hasFaults = faultItems.length > 0;

  const overallUrgency: FleetChecklist['overallUrgency'] =
    params.immobilizeUnit && hasFaults
      ? 'Inmovilización Inmediata'
      : hasAveria
      ? 'Prioritaria'
      : 'Normal';

  const summaryParts: string[] = ['[REVISIÓN RÁPIDA CAMPA]'];
  if (!hasFaults) {
    summaryParts.push('Unidad revisada sin incidencias.');
  } else {
    summaryParts.push(
      `${faultItems.length} punto(s) detectado(s): ${faultItems
        .map((f) => `${f.label} (${f.status})`)
        .join(', ')}.`
    );
  }
  if (params.generalNote && params.generalNote.trim()) {
    summaryParts.push(params.generalNote.trim());
  }

  const checklistItems: ChecklistItem[] = params.items.map((i) => ({
    id: i.id,
    section: i.section,
    label: i.label,
    status: i.status,
    comment: i.comment.trim(),
    photoUrl: i.photoUrl,
  }));

  const photos = params.items
    .map((i) => i.photoUrl)
    .filter((p): p is string => Boolean(p));

  return {
    ambulanceId: params.ambulanceId,
    date: params.date,
    inspectorName: params.inspectorName,
    mileageAtInspection: params.mileageAtInspection,
    items: checklistItems,
    missingParts: [],
    generalObservations: summaryParts.join(' '),
    overallUrgency,
    workshopStatus: hasFaults
      ? 'Pendiente de Asignar Taller'
      : 'Archivada / OK',
    photos,
  };
};

export interface LastInspectionSummary {
  date: string;
  daysAgo: number;
  hadFaults: boolean;
  inspectorName: string;
}

export const getLastInspectionSummary = (
  ambulanceId: string,
  checklists: FleetChecklist[],
  todayStr: string
): LastInspectionSummary | null => {
  const unitChecklists = checklists
    .filter((c) => c.ambulanceId === ambulanceId && Boolean(c.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const latest = unitChecklists[0];
  if (!latest) return null;

  const d1 = new Date(`${latest.date}T00:00:00`);
  const d2 = new Date(`${todayStr}T00:00:00`);
  const daysAgo =
    !Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())
      ? Math.max(0, Math.floor((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)))
      : 0;

  const hadFaults = latest.items.some((i) => i.status !== 'OK');

  return {
    date: latest.date,
    daysAgo,
    hadFaults,
    inspectorName: latest.inspectorName,
  };
};
