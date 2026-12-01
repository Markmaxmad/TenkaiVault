import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import { motion } from 'motion/react';
import { MangaItem } from '../types/manga';

interface MangaCoverArtProps {
  manga: MangaItem;
  coverUrl?: string;
  className?: string;
  showBadge?: boolean;
  showTitleOverlay?: boolean;
  sizes?: 'sm' | 'md' | 'lg';
}

export function MangaCoverArt({
  manga,
  coverUrl,
  className = '',
  showBadge = true,
  showTitleOverlay = false,
  sizes = 'md',
}: MangaCoverArtProps) {
  const preferredSrc = coverUrl || manga.cover;
  const [activeSrc, setActiveSrc] = useState(preferredSrc);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(coverUrl || manga.cover);
    setImgFailed(false);
  }, [coverUrl, manga.cover]);

  const handleImageError = () => {
    if (activeSrc !== manga.cover) {
      setActiveSrc(manga.cover);
    } else {
      setImgFailed(true);
    }
  };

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
          alt={`Portada de ${manga.title} (${manga.volumeLabel})`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center p-4 text-center"
          style={{
            background: `radial-gradient(circle at 30% 20%, ${manga.accentColor}44, #0B0B14 85%)`,
          }}
        >
          <BookOpen className="mb-2 h-8 w-8 text-white/70" />
          <span className="font-display text-lg font-extrabold uppercase tracking-wide text-white">
            {manga.title}
          </span>
          <span className="mt-1 text-xs text-gray-400">{manga.editorial}</span>
        </div>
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
