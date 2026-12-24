import { STORAGE_KEY } from './storage';

const DRIVE_WEBHOOK_KEY = `${STORAGE_KEY}_gdrive_webhook_url`;
const DRIVE_FOLDER_URL_KEY = `${STORAGE_KEY}_gdrive_root_folder_url`;
const DRIVE_SECRET_TOKEN_KEY = `${STORAGE_KEY}_gdrive_secret_token`;
export const DEFAULT_DRIVE_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbzYi-86Y8JoWRCAAqr_54iXAODd-fhoIb3BWT2NhtYwemYIpyk9Cqb-loFr9V72VledSA/exec';

export const getDriveSecretToken = (): string => {
  try {
    return localStorage.getItem(DRIVE_SECRET_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const saveDriveSecretToken = (token: string): void => {
  try {
    const clean = token.trim();
    if (clean) {
      localStorage.setItem(DRIVE_SECRET_TOKEN_KEY, clean);
    } else {
      localStorage.removeItem(DRIVE_SECRET_TOKEN_KEY);
    }
  } catch {
    // ignorar
  }
};

const TOKEN_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/**
 * Genera un token secreto aleatorio fuerte (32 caracteres sin símbolos ambiguos)
 * listo para usar como AMBUFLEET_SECRET_TOKEN en Google Apps Script.
 */
export const generateDriveSecretToken = (length = 32): string => {
  const safeLen = Math.max(24, Math.min(64, Math.floor(length)));
  const bytes = new Uint8Array(safeLen);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < safeLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < safeLen; i++) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
};

export const getSavedDriveFolderUrl = (): string => {
  try {
    return (
      localStorage.getItem(DRIVE_FOLDER_URL_KEY) ||
      'https://drive.google.com/drive/search?q=Ambu-lzflota'
    );
  } catch {
    return 'https://drive.google.com/drive/search?q=Ambu-lzflota';
  }
};

const saveDriveFolderUrl = (url?: string): void => {
  if (!url) return;
  try {
    localStorage.setItem(DRIVE_FOLDER_URL_KEY, url);
  } catch {
    // ignorar
  }
};

export const getDriveWebhookUrl = (): string => {
  try {
    return localStorage.getItem(DRIVE_WEBHOOK_KEY) || DEFAULT_DRIVE_WEBHOOK_URL;
  } catch {
    return DEFAULT_DRIVE_WEBHOOK_URL;
  }
};

export const saveDriveWebhookUrl = (url: string): void => {
  try {
    const clean = url.trim();
    if (clean) {
      localStorage.setItem(DRIVE_WEBHOOK_KEY, clean);
    } else {
      localStorage.removeItem(DRIVE_WEBHOOK_KEY);
    }
  } catch {
    // ignorar
  }
};

export interface DriveUploadResult {
  ok: boolean;
  fileUrl?: string;
  fileId?: string;
  folderUrl?: string;
  error?: string;
}

/**
 * Sube un archivo (foto base64, PDF base64 o JSON) al Google Drive de flotaambulz@gmail.com
 * mediante Google Apps Script (usa text/plain para evitar preflight CORS en navegador).
 */
export const uploadToGoogleDrive = async (params: {
  fileName: string;
  mimeType: string;
  base64Content: string;
  subfolder?: string;
}): Promise<DriveUploadResult> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return {
      ok: false,
      error: 'Configura primero la URL del Web App de Google Apps Script en Backup.',
    };
  }

  try {
    const cleanBase64 = params.base64Content.includes(',')
      ? params.base64Content.split(',')[1]
      : params.base64Content;

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        fileName: params.fileName,
        mimeType: params.mimeType,
        base64: cleanBase64,
        subfolder: params.subfolder || 'General',
      }),
    });

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al subir a Google Drive.` };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      fileUrl?: string;
      fileId?: string;
      folderUrl?: string;
      rootFolderUrl?: string;
      error?: string;
    };
    if (data.rootFolderUrl) {
      saveDriveFolderUrl(data.rootFolderUrl);
    }
    if (data.ok) {
      return {
        ok: true,
        fileUrl: data.fileUrl,
        fileId: data.fileId,
        folderUrl: data.folderUrl,
      };
    }
    return { ok: false, error: data.error || 'Error en Google Apps Script.' };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al conectar con Google Drive.',
    };
  }
};

export interface DriveFetchFileResult {
  ok: boolean;
  dataUrl?: string;
  mimeType?: string;
  fileName?: string;
  fileUrl?: string;
  error?: string;
}

/**
 * Descarga un archivo privado desde Google Drive (acción get_file en Apps Script)
 * protegido con el AMBUFLEET_SECRET_TOKEN.
 */
export const fetchFileDataUrlFromGoogleDrive = async (
  fileId: string
): Promise<DriveFetchFileResult> => {
  const webhookUrl = getDriveWebhookUrl();
  const token = getDriveSecretToken();
  if (!webhookUrl || !token) {
    return {
      ok: false,
      error: 'Configura la URL y el Token Secreto de Google Drive en Backup y Nube.',
    };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token,
        action: 'get_file',
        fileId: fileId.trim(),
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al leer archivo de Google Drive.` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      dataUrl?: string;
      mimeType?: string;
      fileName?: string;
      fileUrl?: string;
      error?: string;
    };
    if (data.ok && typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:')) {
      return {
        ok: true,
        dataUrl: data.dataUrl,
        mimeType: data.mimeType,
        fileName: data.fileName,
        fileUrl: data.fileUrl,
      };
    }
    return {
      ok: false,
      fileUrl: data.fileUrl,
      error: data.error || 'No se pudo descargar el archivo desde Google Drive.',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al descargar archivo de Google Drive.',
    };
  }
};

export const backupFleetJsonToGoogleDrive = async (
  payload: Record<string, unknown>,
  dateStr: string
): Promise<DriveUploadResult> => {
  const jsonString = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(jsonString);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  return uploadToGoogleDrive({
    fileName: `ambu-lzflota_backup_${dateStr}.json`,
    mimeType: 'application/json',
    base64Content: base64,
    subfolder: 'Backups',
  });
};

export const uploadDataUrlToUnitFolder = (
  unitFolderName: string,
  fileName: string,
  dataUrl: string
): void => {
  if (!dataUrl || !dataUrl.startsWith('data:')) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';

  void uploadToGoogleDrive({
    fileName,
    mimeType,
    base64Content: dataUrl,
    subfolder: unitFolderName,
  });
};

export const sendEmailViaLinkedGmail = async (params: {
  to: string;
  subject: string;
  body: string;
  htmlBody?: string;
}): Promise<{ ok: boolean; sentFrom?: string; error?: string }> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return { ok: false, error: 'No hay URL de Google Apps Script configurada.' };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'send_email',
        to: params.to.trim(),
        subject: params.subject,
        body: params.body,
        htmlBody: params.htmlBody,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al enviar correo.` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      sentFrom?: string;
      rootFolderUrl?: string;
      error?: string;
    };
    if (data.rootFolderUrl) {
      saveDriveFolderUrl(data.rootFolderUrl);
    }
    if (data.ok) {
      return { ok: true, sentFrom: data.sentFrom || 'flotaambulz@gmail.com' };
    }
    return { ok: false, error: data.error || 'Error enviando el correo desde Apps Script.' };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al conectar con flotaambulz@gmail.com.',
    };
  }
};

export const ensureUnitDriveFolder = async (
  unitFolderName: string
): Promise<{ ok: boolean; folderUrl?: string; error?: string }> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return {
      ok: false,
      error: 'Configura la URL del Web App de Google Drive en Backup.',
    };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'ensure_unit_folder',
        subfolder: unitFolderName,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al crear carpeta en Drive.` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      folderUrl?: string;
      rootFolderUrl?: string;
      error?: string;
    };
    if (data.rootFolderUrl) {
      saveDriveFolderUrl(data.rootFolderUrl);
    }
    if (data.ok && data.folderUrl) {
      return { ok: true, folderUrl: data.folderUrl };
    }
    return {
      ok: false,
      error: data.error || 'Actualiza GOOGLE_DRIVE_SCRIPT.gs para usar ensure_unit_folder.',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red con Google Drive.',
    };
  }
};

export const openGoogleDriveFolder = async (): Promise<void> => {
  const cached = getSavedDriveFolderUrl();
  const win = window.open(cached, '_blank', 'noopener,noreferrer');
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) return;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: getDriveSecretToken(), action: 'get_folder' }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { ok?: boolean; rootFolderUrl?: string };
    if (data.ok && data.rootFolderUrl) {
      saveDriveFolderUrl(data.rootFolderUrl);
      if (win && data.rootFolderUrl !== cached) {
        win.location.href = data.rootFolderUrl;
      }
    }
  } catch {
    // ignorar
  }
};

export const appendClosedReportToGoogleSheet = async (record: {
  id: string;
  closedAt: string;
  reportDate: string;
  ambulanceCode: string;
  plate: string;
  mileage: number;
  urgency: string;
  reporterName: string;
  closedBy: string;
  closureType: string;
  linkedWorkOrderCode?: string;
  workshopName?: string;
  summary: string;
  anomalies: string[];
  resolution: string;
}): Promise<{ ok: boolean; sheetUrl?: string; error?: string }> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return { ok: false, error: 'Webhook de Google Drive no configurado.' };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'append_closed_report',
        record,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al registrar en Google Sheets.` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      sheetUrl?: string;
      error?: string;
    };
    return { ok: Boolean(data.ok), sheetUrl: data.sheetUrl, error: data.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red con Google Sheets.',
    };
  }
};

export interface DriveUnitReport {
  id: string;
  ambulanceId?: string;
  ambulanceCode?: string;
  plate: string;
  reporterName: string;
  mileage: number;
  reportType?: 'averia' | 'dotacion';
  urgency: 'Normal' | 'Prioritaria' | 'Inmovilización Inmediata';
  description: string;
  photos: string[];
  date: string;
  createdAtIso: string;
  status: 'pending' | 'imported';
}

export const submitUnitReportToDriveFallback = async (
  report: Omit<DriveUnitReport, 'status'>
): Promise<{ ok: boolean; error?: string }> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return { ok: false, error: 'Webhook de Google Drive no configurado.' };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'submit_unit_report',
        report: {
          ...report,
          photos: [],
        },
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} al guardar parte en Google Drive.` };
    }
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return { ok: Boolean(data.ok), error: data.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al guardar en Google Drive.',
    };
  }
};

export const fetchPendingUnitReportsFromDrive = async (): Promise<DriveUnitReport[]> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) return [];
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'get_pending_unit_reports',
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; reports?: DriveUnitReport[] };
    return data.ok && Array.isArray(data.reports) ? data.reports : [];
  } catch {
    return [];
  }
};

export const markUnitReportImportedInDrive = async (reportId: string): Promise<void> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'mark_unit_report_imported',
        reportId,
      }),
    });
  } catch {
    // ignorar
  }
};

export const sendEmailViaDriveWebhook = async (params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ ok: boolean; error?: string }> => {
  const webhookUrl = getDriveWebhookUrl();
  if (!webhookUrl) {
    return { ok: false, error: 'Webhook de Google Apps Script no configurado.' };
  }
  const to = params.to.trim();
  const subject = params.subject.trim();
  const body = params.body.trim();
  if (!to || !subject || !body) {
    return { ok: false, error: 'Faltan destinatario, asunto o cuerpo del correo.' };
  }
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: getDriveSecretToken(),
        action: 'send_email',
        to,
        subject,
        body,
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `HTTP ${res.status} al enviar correo por Apps Script.`,
      };
    }
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!data.ok) {
      return {
        ok: false,
        error:
          data.error ||
          'Tu Apps Script aún no tiene la acción send_email. Puedes usar «Abrir en mi correo» o añadir el bloque send_email en Apps Script.',
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red enviando correo por Apps Script.',
    };
  }
};

export const APPS_SCRIPT_EMAIL_SNIPPET = `if (payload.action === 'send_email') {
  MailApp.sendEmail({
    to: String(payload.to || '').trim(),
    subject: String(payload.subject || 'Ambu-lzflota').trim(),
    body: String(payload.body || '').trim(),
    name: 'Ambu-lzflota'
  });
  return jsonResponse({ ok: true });
}`;

