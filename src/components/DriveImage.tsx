import React, { useEffect, useState } from 'react';
import {
  getCachedDriveMediaSync,
  isDriveMediaRef,
  resolveDriveMediaSrc,
} from '../utils/driveMedia';

interface DriveImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  fallbackText?: string;
}

/**
 * Componente <img> compatible con data:image/, https:// y referencias privadas `gdrive://<fileId>`.
 * Cuando el src no es de Drive, renderiza un <img> normal sin latencia ni overhead.
 */
export const DriveImage: React.FC<DriveImageProps> = ({
  src,
  alt = '',
  className = '',
  fallbackText = 'Sin vista previa (Drive)',
  onClick,
  ...rest
}) => {
  const isDrive = isDriveMediaRef(src);
  const [resolved, setResolved] = useState<string | null>(() =>
    getCachedDriveMediaSync(src || undefined)
  );
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(isDrive && !getCachedDriveMediaSync(src || undefined))
  );

  useEffect(() => {
    if (!src) {
      setResolved(null);
      setLoading(false);
      return;
    }
    if (!isDriveMediaRef(src)) {
      setResolved(src);
      setLoading(false);
      return;
    }

    const syncHit = getCachedDriveMediaSync(src);
    if (syncHit) {
      setResolved(syncHit);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void resolveDriveMediaSrc(src).then((url) => {
      if (!cancelled) {
        setResolved(url);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!src) return null;

  if (loading) {
    return (
      <div
        aria-label={alt || 'Cargando imagen desde Google Drive'}
        className={`${className} bg-slate-200 animate-pulse flex items-center justify-center text-[10px] text-slate-500 font-semibold`}
      >
        Drive...
      </div>
    );
  }

  if (!resolved) {
    return (
      <div
        title={fallbackText}
        className={`${className} bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] text-slate-500 text-center p-1`}
      >
        {fallbackText}
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt}
      className={className}
      onClick={onClick}
      {...rest}
    />
  );
};
