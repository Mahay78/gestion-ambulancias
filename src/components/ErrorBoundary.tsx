import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { recordAppError } from '../utils/errorLogger';
import {
  forceCleanReload,
  isDynamicImportChunkError,
  tryAutoReloadForChunkError,
} from '../utils/chunkRecovery';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isChunkError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isChunk = isDynamicImportChunkError(error);
    return {
      hasError: true,
      isChunkError: isChunk,
      message: isChunk
        ? 'Se ha publicado una nueva versión de Ambu-lzflota. Recargando para cargar los archivos actualizados...'
        : error?.message || 'Error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error) {
    recordAppError('ErrorBoundary', error);
    if (isDynamicImportChunkError(error)) {
      tryAutoReloadForChunkError();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 shadow-xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {this.state.isChunkError
                  ? 'Actualización disponible en Ambu-lzflota'
                  : 'Algo ha salido mal en Ambu-lzflota'}
              </h2>
              <p className="text-xs text-slate-600 mt-1">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={() => void forceCleanReload()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              {this.state.isChunkError
                ? 'Actualizar aplicación ahora'
                : 'Recargar aplicación'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
