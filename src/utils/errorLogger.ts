import { STORAGE_KEY } from './storage';

const ERROR_LOG_KEY = `${STORAGE_KEY}_error_logs`;
const MAX_ERROR_LOGS = 50;

export interface AppErrorLog {
  id: string;
  timestamp: string;
  source: string;
  message: string;
  stack?: string;
}

export const getErrorLogs = (): AppErrorLog[] => {
  try {
    const raw = localStorage.getItem(ERROR_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const recordAppError = (
  source: string,
  error: unknown
): AppErrorLog => {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Error desconocido';
  const stack = error instanceof Error ? error.stack : undefined;
  const entry: AppErrorLog = {
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    source,
    message,
    stack: stack ? stack.slice(0, 600) : undefined,
  };
  try {
    const next = [entry, ...getErrorLogs()].slice(0, MAX_ERROR_LOGS);
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(next));
  } catch {
    // ignorar si localStorage está lleno
  }
  return entry;
};

export const clearErrorLogs = (): void => {
  try {
    localStorage.removeItem(ERROR_LOG_KEY);
  } catch {
    // ignorar
  }
};
