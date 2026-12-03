import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

interface VolumePickerButtonProps {
  seriesTitle: string;
  selectedVolume: number;
  availableVolumes: number[];
  loadingVolumes?: boolean;
  onSelectVolume: (volume: number) => void;
  onRefreshVolumes?: () => void;
  getVolumePriceLabel?: (volNum: number) => string | null;
  compact?: boolean;
  popoverAlign?: 'auto' | 'center' | 'left';
}

const PAGE_SIZE = 24;

export function VolumePickerButton({
  seriesTitle,
  selectedVolume,
  availableVolumes,
  loadingVolumes = false,
  onSelectVolume,
  onRefreshVolumes,
  getVolumePriceLabel,
  compact = false,
  popoverAlign = 'auto',
}: VolumePickerButtonProps) {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [rangeIdx, setRangeIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedVolumes = useMemo(() => {
    const unique = Array.from(new Set(availableVolumes));
    if (!unique.includes(selectedVolume)) {
      unique.push(selectedVolume);
    }
    return unique.sort((a, b) => a - b);
  }, [availableVolumes, selectedVolume]);

  const ranges = useMemo(() => {
    if (normalizedVolumes.length <= PAGE_SIZE) return [];
    const chunks: Array<{ label: string; volumes: number[] }> = [];
    for (let i = 0; i < normalizedVolumes.length; i += PAGE_SIZE) {
      const slice = normalizedVolumes.slice(i, i + PAGE_SIZE);
      chunks.push({
        label: `${slice[0]}–${slice[slice.length - 1]}`,
        volumes: slice,
      });
    }
    return chunks;
  }, [normalizedVolumes]);

  useEffect(() => {
    if (ranges.length === 0) return;
    const idx = ranges.findIndex((r) => r.volumes.includes(selectedVolume));
    if (idx >= 0) setRangeIdx(idx);
  }, [selectedVolume, ranges]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const parsedSearchNumber = useMemo(() => {
    const digits = searchText.replace(/[^0-9]/g, '');
    if (!digits) return null;
    const n = parseInt(digits, 10);
    return Number.isFinite(n) && n >= 0 && n <= 500 ? n : null;
  }, [searchText]);

  const visibleVolumes = useMemo(() => {
    const digits = searchText.replace(/[^0-9]/g, '');
    if (digits) {
      const matches = normalizedVolumes.filter((v) => String(v).includes(digits));
      // Priorizar coincidencia exacta al principio
      matches.sort((a, b) => {
        if (parsedSearchNumber !== null) {
          if (a === parsedSearchNumber) return -1;
          if (b === parsedSearchNumber) return 1;
        }
        return a - b;
      });
      return matches;
    }

    if (ranges.length > 0) {
      return ranges[Math.min(rangeIdx, ranges.length - 1)]?.volumes || normalizedVolumes;
    }
    return normalizedVolumes;
  }, [searchText, normalizedVolumes, parsedSearchNumber, ranges, rangeIdx]);

  const currentIdx = normalizedVolumes.indexOf(selectedVolume);
  const prevVol = currentIdx > 0 ? normalizedVolumes[currentIdx - 1] : null;
  const nextVol =
    currentIdx >= 0 && currentIdx < normalizedVolumes.length - 1
      ? normalizedVolumes[currentIdx + 1]
      : null;

  const chooseVolume = (vol: number) => {
    onSelectVolume(vol);
    setOpen(false);
    setSearchText('');
  };

  const popoverPositionClass =
    popoverAlign === 'center'
      ? 'left-1/2 -translate-x-1/2'
      : popoverAlign === 'left'
        ? 'left-0'
        : 'left-1/2 -translate-x-1/2 md:left-0 md:translate-x-0';

  return (
    <div ref={containerRef} className="relative inline-flex max-w-full flex-wrap items-center gap-1.5">
      <div className="inline-flex max-w-full items-center gap-1 rounded-xl border border-[#7C3AED]/55 bg-[#16142C] p-1 shadow-[0_8px_24px_rgba(124,58,237,0.18)]">
        <button
          type="button"
          disabled={prevVol === null}
          onClick={() => prevVol !== null && onSelectVolume(prevVol)}
          aria-label="Tomo anterior"
          title={prevVol !== null ? `Ir al Tomo #${prevVol}` : 'Primer tomo'}
          className="inline-flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-[#7C3AED]/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:h-9"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((prev) => !prev)}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] transition-colors hover:bg-[#9333EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[36px] ${
            compact ? 'sm:px-3' : 'sm:px-4 sm:text-[13px]'
          }`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">
            Seleccionar tomo · <strong>#{selectedVolume}</strong>
          </span>
          <span className="hidden rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-bold text-violet-100 sm:inline">
            {loadingVolumes ? '...' : `${normalizedVolumes.length} disp.`}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          disabled={nextVol === null}
          onClick={() => nextVol !== null && onSelectVolume(nextVol)}
          aria-label="Siguiente tomo"
          title={nextVol !== null ? `Ir al Tomo #${nextVol}` : 'Último tomo listado'}
          className="inline-flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-[#7C3AED]/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:h-9"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={`Seleccionar tomo específico de ${seriesTitle}`}
          className={`absolute top-full z-40 mt-2 w-[min(92vw,420px)] rounded-2xl border border-[#7C3AED]/50 bg-[#121124] p-3.5 shadow-[0_22px_54px_rgba(0,0,0,0.8)] backdrop-blur-md ${popoverPositionClass}`}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">
                Elegir tomo específico
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                {loadingVolumes
                  ? 'Comprobando tomos publicados...'
                  : `${normalizedVolumes.length} ${
                      normalizedVolumes.length === 1 ? 'tomo disponible' : 'tomos disponibles'
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {onRefreshVolumes && (
                <button
                  type="button"
                  disabled={loadingVolumes}
                  onClick={onRefreshVolumes}
                  title="Actualizar lista de tomos"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2 text-[11px] font-semibold text-gray-200 transition-colors hover:border-[#7C3AED]/60 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 text-violet-300 ${loadingVolumes ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Actualizar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Cerrar selector de tomos"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-gray-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (parsedSearchNumber !== null) {
                chooseVolume(parsedSearchNumber);
              }
            }}
            className="relative mb-2.5 flex items-center gap-1.5"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-violet-300"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                inputMode="numeric"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar tomo por número (ej. 12, 45)..."
                aria-label="Buscar tomo por número"
                className="h-9 w-full rounded-xl border border-white/15 bg-[#0B0B14] pl-8 pr-8 text-xs text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Limpiar búsqueda de tomo"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {parsedSearchNumber !== null && (
              <button
                type="submit"
                className="h-9 shrink-0 rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#9333EA]"
              >
                Ir #{parsedSearchNumber}
              </button>
            )}
          </form>

          {!searchText.trim() && ranges.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1">
              {ranges.map((range, idx) => (
                <button
                  key={range.label}
                  type="button"
                  onClick={() => setRangeIdx(idx)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                    idx === rangeIdx
                      ? 'bg-[#7C3AED] text-white'
                      : 'border border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {range.label}
                </button>
              ))}
            </div>
          )}

          <div
            role="listbox"
            aria-label={`Lista de tomos de ${seriesTitle}`}
            className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-4"
          >
            {visibleVolumes.map((vol) => {
              const active = vol === selectedVolume;
              const priceLabel = getVolumePriceLabel?.(vol) || null;
              return (
                <button
                  key={vol}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => chooseVolume(vol)}
                  className={`flex flex-col items-start justify-center rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                    active
                      ? 'border-emerald-400/70 bg-[#7C3AED]/35 text-white shadow-[0_0_12px_rgba(124,58,237,0.35)]'
                      : 'border-white/10 bg-[#0B0B14]/85 text-gray-200 hover:border-[#9333EA]/60 hover:bg-[#7C3AED]/15 hover:text-white'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1 text-xs font-bold">
                    <span>Tomo #{vol}</span>
                    {active && (
                      <Check className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
                    )}
                  </span>
                  {priceLabel && (
                    <span className="font-mono-nums mt-0.5 text-[10px] font-semibold text-emerald-300">
                      {priceLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {visibleVolumes.length === 0 && parsedSearchNumber !== null && (
            <div className="rounded-xl border border-white/10 bg-[#0B0B14]/85 p-3 text-center">
              <p className="text-xs text-gray-300">
                El Tomo #{parsedSearchNumber} no aparece aún en la lista rápida, pero puedes
                consultarlo directamente:
              </p>
              <button
                type="button"
                onClick={() => chooseVolume(parsedSearchNumber)}
                className="mt-2 inline-flex min-h-[34px] items-center justify-center rounded-lg bg-[#7C3AED] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#9333EA]"
              >
                Seleccionar Tomo #{parsedSearchNumber}
              </button>
            </div>
          )}

          {visibleVolumes.length === 0 && parsedSearchNumber === null && (
            <p className="py-4 text-center text-xs text-[#9CA3AF]">
              Escribe un número de tomo válido para filtrarlo.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
