import { ChecklistItem } from '../types';

export const DEFAULT_CHECKLIST_TEMPLATE: Omit<ChecklistItem, 'status' | 'comment'>[] = [
  // Motor y Niveles
  { id: 'chk-1', section: 'Motor y Niveles', label: 'Nivel y estado de aceite de motor (sin fugas visibles)' },
  { id: 'chk-2', section: 'Motor y Niveles', label: 'Líquido refrigerante y circuito de radiador / manguitos' },
  { id: 'chk-3', section: 'Motor y Niveles', label: 'Nivel de líquido de frenos y dirección asistida' },
  { id: 'chk-4', section: 'Motor y Niveles', label: 'Nivel de AdBlue y ausencia de testigos de emisiones en cuadro' },
  { id: 'chk-5', section: 'Motor y Niveles', label: 'Arranque en frío, ruidos anómalos de correa auxiliar / turbo' },

  // Frenos, Dirección y Suspensión
  { id: 'chk-6', section: 'Frenos, Dirección y Suspensión', label: 'Desgaste visual de pastillas y discos de freno delanteros/traseros' },
  { id: 'chk-7', section: 'Frenos, Dirección y Suspensión', label: 'Tacto de pedal de freno, freno de estacionamiento y ABS' },
  { id: 'chk-8', section: 'Frenos, Dirección y Suspensión', label: 'Amortiguadores, ballestas/suspensión neumática trasera y silentblocks' },
  { id: 'chk-9', section: 'Frenos, Dirección y Suspensión', label: 'Holguras en dirección, alineación y rótulas' },

  // Neumáticos y Carrocería
  { id: 'chk-10', section: 'Neumáticos y Carrocería', label: 'Presión, dibujo (>3mm) y estado de flancos en los 4 neumáticos + repuesto' },
  { id: 'chk-11', section: 'Neumáticos y Carrocería', label: 'Escobillas limpiaparabrisas, eyectores y estado de luna delantera' },
  { id: 'chk-12', section: 'Neumáticos y Carrocería', label: 'Bisagras, cerraduras de puertas traseras, puerta lateral y peldaño retráctil' },

  // Electricidad, Baterías y Prioritarios
  { id: 'chk-13', section: 'Electricidad, Baterías y Prioritarios', label: 'Batería principal de arranque y tensión de alternador (14.2V)' },
  { id: 'chk-14', section: 'Electricidad, Baterías y Prioritarios', label: 'Batería auxiliar de célula sanitaria, inversor 220V y toma exterior carrozado' },
  { id: 'chk-15', section: 'Electricidad, Baterías y Prioritarios', label: 'Puente de luces prioritarias LED, estroboscópicos perimetrales y faros' },
  { id: 'chk-16', section: 'Electricidad, Baterías y Prioritarios', label: 'Sirena bitonal / megafonía y botonera de consola central' },

  // Célula Sanitaria y Camilla
  { id: 'chk-17', section: 'Célula Sanitaria y Camilla', label: 'Bancada hidroneumática / eléctrica de camilla y anclajes de seguridad' },
  { id: 'chk-18', section: 'Célula Sanitaria y Camilla', label: 'Climatización independiente frío/calor de célula sanitaria y extractor' },
  { id: 'chk-19', section: 'Célula Sanitaria y Camilla', label: 'Iluminación interior LED de célula sanitaria y luces de trabajo traseras' },
];
