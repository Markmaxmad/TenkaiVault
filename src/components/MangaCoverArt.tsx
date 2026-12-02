import { useState, useEffect, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { MangaItem } from '../types/manga';
import { appendImageProxyFallbacks } from '../services/coverService';

interface MangaCoverArtProps {
  manga: MangaItem;
  coverUrl?: string;
  fallbackUrls?: string[];
  isLoading?: boolean;
  isSeriesFallback?: boolean;
  fallbackMessage?: string | null;
  displayVolumeNumber?: number | null;
  className?: string;
  showBadge?: boolean;
  showTitleOverlay?: boolean;
  sizes?: 'sm' | 'md' | 'lg';
}

export function MangaCoverArt({
  manga,
  coverUrl,
  fallbackUrls = [],
  isLoading = false,
  isSeriesFallback = false,
  fallbackMessage = null,
  displayVolumeNumber = null,
  className = '',
  showBadge = true,
  showTitleOverlay = false,
  sizes = 'md',
}: MangaCoverArtProps) {
  const candidateChain = useMemo(() => {
    return appendImageProxyFallbacks([coverUrl, ...fallbackUrls, manga.cover]);
  }, [coverUrl, fallbackUrls, manga.cover]);

  const [attemptIdx, setAttemptIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setAttemptIdx(0);
    setImgFailed(false);
  }, [candidateChain]);

  const activeSrc = candidateChain[attemptIdx] || '';

  const handleImageError = () => {
    if (attemptIdx + 1 < candidateChain.length) {
      setAttemptIdx((prev) => prev + 1);
    } else {
      setImgFailed(true);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    // descarta imágenes vacías/placeholder de las APIs
    if (naturalWidth < 100 || naturalHeight < 100) {
      handleImageError();
    }
  };

  // Aviso real de portada de referencia: nunca se muestra para Tomo #1 ni si no hay imagen visible
  const isNonFirstVolume = displayVolumeNumber !== null && displayVolumeNumber !== 1;
  const showingSeriesCover =
    !isLoading &&
    !imgFailed &&
    Boolean(activeSrc) &&
    isNonFirstVolume &&
    (isSeriesFallback ||
      (Boolean(manga.cover) &&
        activeSrc === manga.cover &&
        ((Boolean(coverUrl) && activeSrc !== coverUrl) ||
          displayVolumeNumber !== manga.volumeNumber)));

  const badgeTone =
    manga.badge === 'Mejor Precio'
      ? 'bg-[#7C3AED]/95 text-white border-[#A78BFA]/50'
      : manga.badge.startsWith('-')
        ? 'bg-emerald-500/95 text-slate-950 border-emerald-300/50 font-bold'
        : 'bg-black/80 text-white border-white/25';

  return (
    <div
      className={`relative aspect-[3/4] overflow-hidden rounded-xl bg-[#131324] select-none ${className}`}
    >
      {!imgFailed && activeSrc ? (
        <img
          src={activeSrc}
          alt={`Portada de ${manga.seriesTitle || manga.title} (${
            displayVolumeNumber !== null ? `Tomo #${displayVolumeNumber}` : manga.volumeLabel
          })`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onLoad={handleImageLoad}
          onError={handleImageError}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center p-4 text-center"
          style={{
            background: `radial-gradient(circle at 30% 20%, ${manga.accentColor}33, #0B0B14 85%)`,
          }}
        >
          <span className="font-display line-clamp-4 text-base font-extrabold uppercase leading-snug tracking-wide text-white sm:text-lg">
            {manga.seriesTitle || manga.title}
          </span>
        </div>
      )}

      {/* Skeleton / spinner mientras carga la portada exacta del tomo */}
      {isLoading && (
        <div
          role="status"
          aria-label="Buscando portada del tomo"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#0B0B14]/75 backdrop-blur-sm"
        >
          <Loader2 className="h-6 w-6 animate-spin text-violet-400" aria-hidden="true" />
          <span className="text-[10px] font-semibold tracking-wide text-violet-200">
            Cargando tomo...
          </span>
        </div>
      )}

      {/* Aviso visual cuando se usa portada de referencia (Tomo #1 / serie) en lugar del tomo pedido */}
      {showingSeriesCover && (
        <span
          title={
            fallbackMessage ||
            'No se encontró la portada específica del tomo solicitado; mostramos la portada principal de la serie como referencia.'
          }
          className="absolute inset-x-2 bottom-2 z-10 rounded-md border border-amber-400/45 bg-black/85 px-2 py-1 text-center text-[10px] font-semibold text-amber-200 backdrop-blur-md"
        >
          Portada de referencia · Tomo #1
        </span>
      )}

      {/* Reflejo sutil de lomo tipo Tankōbon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/45 via-white/10 to-transparent"
      />

      {/* Insignia animada superior */}
      {showBadge && (
        <motion.span
          initial={{ opacity: 0.9, scale: 0.96 }}
          animate={{ opacity: 1, scale: [1, 1.04, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          className={`absolute left-2 top-2 z-10 rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wide backdrop-blur-md whitespace-nowrap sm:left-2.5 sm:top-2.5 sm:text-[11px] ${badgeTone}`}
        >
          {manga.badge}
        </motion.span>
      )}

      {showTitleOverlay && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#07070D]/95 via-[#07070D]/70 to-transparent px-3 pb-2.5 pt-8">
          <p className="truncate text-[10px] font-medium uppercase tracking-wider text-violet-300/90">
            {manga.japaneseTitle}
          </p>
          <p
            className={`font-display truncate font-extrabold uppercase leading-tight text-white ${
              sizes === 'sm' ? 'text-sm' : sizes === 'lg' ? 'text-xl' : 'text-base'
            }`}
          >
            {manga.title}
          </p>
        </div>
      )}
    </div>
  );
}
