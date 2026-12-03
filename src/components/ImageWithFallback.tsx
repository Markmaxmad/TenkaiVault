import { useEffect, useId, useRef } from 'react';
import { CoverLoadPhase, useCoverLoader } from '../hooks/useCoverLoader';

export interface ImageWithFallbackProps {
  src?: string | null;
  fallbackUrls?: Array<string | null | undefined>;
  alt: string;
  title?: string;
  subtitle?: string;
  volumeNumber?: number | null;
  accentColor?: string;
  externalLoading?: boolean;
  minWidth?: number;
  minHeight?: number;
  compact?: boolean;
  hideErrorTitle?: boolean;
  loadingLabel?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  onStatusChange?: (status: {
    phase: CoverLoadPhase;
    activeSrc: string | null;
    hasError: boolean;
  }) => void;
  onAllFailed?: () => void;
}

export function ImageWithFallback({
  src,
  fallbackUrls = [],
  alt,
  title,
  accentColor = '#7C3AED',
  externalLoading = false,
  minWidth = 80,
  minHeight = 80,
  compact = false,
  hideErrorTitle = false,
  className = '',
  imgClassName = '',
  loading = 'lazy',
  onStatusChange,
  onAllFailed,
}: ImageWithFallbackProps) {
  const uid = useId().replace(/:/g, '');
  const onStatusChangeRef = useRef(onStatusChange);
  const onAllFailedRef = useRef(onAllFailed);
  onStatusChangeRef.current = onStatusChange;
  onAllFailedRef.current = onAllFailed;

  const {
    activeSrc,
    phase,
    hasError,
    imgRef,
    handleLoad,
    handleError,
  } = useCoverLoader({
    urls: [src, ...fallbackUrls],
    externalLoading,
    minWidth,
    minHeight,
    stallTimeoutMs: loading === 'eager' ? 6500 : 0,
  });

  useEffect(() => {
    onStatusChangeRef.current?.({ phase, activeSrc, hasError });
  }, [phase, activeSrc, hasError]);

  useEffect(() => {
    if (hasError) {
      onAllFailedRef.current?.();
    }
  }, [hasError]);

  const showStillWaiting = phase === 'placeholder';
  const imageVisibilityClasses =
    phase === 'loaded'
      ? 'opacity-100 blur-0 scale-100'
      : phase === 'blur'
        ? 'opacity-90 blur-md scale-[1.03]'
        : 'opacity-0 blur-md scale-[1.04]';

  const displayTitle = (title || alt || 'Tenkai Vault').replace(/^Portada de\s+/i, '').trim();

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-[#0E0D1B] select-none ${className}`}
    >
      {/* Capa base (z-0 para aislar contexto de apilamiento): ilustración Tankōbon de marca */}
      <div
        role={hasError ? 'img' : undefined}
        aria-label={hasError ? alt : undefined}
        aria-hidden={hasError ? undefined : true}
        className="absolute inset-0 z-0 flex flex-col items-center justify-center overflow-hidden"
        style={{
          background: `radial-gradient(circle at 30% 18%, ${accentColor}38 0%, rgba(76, 29, 149, 0.22) 42%, #0B0B14 92%)`,
        }}
      >
        {/* Ilustración vectorial SVG estilo Tankōbon + Bóveda Tenkai */}
        <svg
          viewBox="0 0 180 240"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`spine-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.45" />
              <stop offset="55%" stopColor="#7C3AED" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#3B0764" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id={`cover-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E163B" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0E0B1D" stopOpacity="0.98" />
            </linearGradient>
            <pattern id={`dots-${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="0.85" fill="#A78BFA" fillOpacity="0.16" />
            </pattern>
          </defs>

          <rect width="180" height="240" fill={`url(#dots-${uid})`} />

          <path
            d="M-10 190 L190 50 M-10 218 L190 78"
            stroke="#8B5CF6"
            strokeOpacity="0.14"
            strokeWidth="1.2"
          />

          <g transform="translate(38, 34)">
            <rect
              x="6"
              y="8"
              width="102"
              height="148"
              rx="6"
              fill="#05050A"
              fillOpacity="0.65"
            />
            <rect
              x="0"
              y="0"
              width="102"
              height="148"
              rx="6"
              fill={`url(#cover-${uid})`}
              stroke="#A78BFA"
              strokeOpacity="0.34"
              strokeWidth="1.2"
            />
            <rect
              x="0"
              y="0"
              width="14"
              height="148"
              rx="4"
              fill={`url(#spine-${uid})`}
            />
            <line
              x1="14"
              y1="2"
              x2="14"
              y2="146"
              stroke="#C4B5FD"
              strokeOpacity="0.28"
              strokeWidth="1"
            />
            <polygon
              points="58,38 76,58 58,78 40,58"
              fill="#7C3AED"
              fillOpacity="0.28"
              stroke="#C4B5FD"
              strokeOpacity="0.6"
              strokeWidth="1.2"
            />
            <polygon
              points="58,47 67,58 58,69 49,58"
              fill="#A78BFA"
              fillOpacity="0.45"
            />
            <rect
              x="14"
              y="108"
              width="88"
              height="24"
              fill="#7C3AED"
              fillOpacity="0.26"
            />
            <line
              x1="14"
              y1="108"
              x2="102"
              y2="108"
              stroke="#A78BFA"
              strokeOpacity="0.4"
              strokeWidth="0.9"
            />
          </g>
        </svg>

        {/* Brillo progresivo mientras carga la portada (sin texto encima) */}
        {showStillWaiting && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-tr from-[#7C3AED]/10 via-[#A78BFA]/15 to-transparent motion-reduce:animate-none"
          />
        )}

        {/* Solo muestra el nombre del manga si todas las portadas fallaron definitivamente */}
        {hasError && !hideErrorTitle && (
          <div
            className={`relative z-10 flex w-full flex-col items-center text-center ${
              compact ? 'px-1.5 py-2' : 'px-3.5 py-4'
            }`}
          >
            <span
              className={`font-display line-clamp-3 font-extrabold uppercase leading-tight tracking-wide text-violet-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] ${
                compact ? 'text-[8px]' : 'text-sm sm:text-base'
              }`}
            >
              {displayTitle}
            </span>
          </div>
        )}
      </div>

      {/* Imagen real (z-10 siempre por encima del placeholder): placeholder -> blur -> nitidez final */}
      {activeSrc && !hasError && (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={loading}
          decoding="async"
          onLoad={handleLoad}
          onError={handleError}
          className={`relative z-10 h-full w-full object-cover transition-[opacity,filter,transform] duration-300 ease-out motion-reduce:transition-none ${imageVisibilityClasses} ${imgClassName}`}
        />
      )}
    </div>
  );
}
