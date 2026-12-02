import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, Trash2, X, ExternalLink } from 'lucide-react';
import { MANGAS, REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import {
  appendImageProxyFallbacks,
  getCachedCatalogBookCover,
} from '../services/coverService';
import { MangaItem, RegionCode, SavedMangaRecord, UserProfile } from '../types/manga';
import { useLockBodyScroll } from '../lib/useLockBodyScroll';

interface VaultDrawerProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  savedRecords: SavedMangaRecord[];
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  region: RegionCode;
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem) => void;
  onSearchSavedTitle: (title: string) => void;
  onRemoveSaved: (mangaId: string) => void;
}

export function VaultDrawer({
  open,
  onClose,
  user,
  savedRecords,
  liveCovers,
  liveCatalogCovers = {},
  region,
  onSelectManga,
  onSelectCatalogManga,
  onSearchSavedTitle,
  onRemoveSaved,
}: VaultDrawerProps) {
  useLockBodyScroll(open);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [thumbAttempts, setThumbAttempts] = useState<Record<string, number>>({});
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            aria-label="Mi Vault"
            className="relative z-10 flex h-full w-full max-w-md flex-col overscroll-contain border-l border-white/10 bg-[#0E0E1B] shadow-2xl"
          >
            {/* Cabecera del cajón con logo 100% transparente */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                  alt="Tenkai Vault"
                  className="h-8 w-auto object-contain bg-transparent"
                />
                <div>
                  <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-white">
                    Mi Vault
                  </h2>
                  <p className="text-[11px] text-[#9CA3AF]">
                    {user ? `${user.name} · ${user.email}` : 'Colección personal'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar Mi Vault"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Contenido */}
            <div className="flex-1 overflow-y-auto p-5">
              {savedRecords.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
                  <Bookmark className="mb-3 h-8 w-8 text-violet-400" />
                  <h3 className="text-base font-bold text-white">Tu bóveda está vacía</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                    Pulsa &ldquo;Guardar en Mi Vault&rdquo; en cualquier manga del catálogo o del
                    buscador para tenerlo siempre a mano y comprar cuando quieras.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {savedRecords.map((record) => {
                    const catalogMatch = MANGAS.find((m) => m.id === record.manga_id) as
                      | MangaItem
                      | undefined;
                    const catalog50Match = record.manga_id.startsWith('catalog-')
                      ? MANGA_CATALOG.find((c) => `catalog-${c.id}` === record.manga_id)
                      : undefined;

                    const rawCoverSrc =
                      (catalogMatch && liveCovers[catalogMatch.malId]) ||
                      (catalog50Match &&
                        (liveCatalogCovers[catalog50Match.id] ||
                          getCachedCatalogBookCover(catalog50Match.id))) ||
                      record.cover_url ||
                      catalogMatch?.cover;
                    const coverChain = appendImageProxyFallbacks([rawCoverSrc]);
                    const attemptIdx = thumbAttempts[record.manga_id] || 0;
                    const coverSrc = !brokenThumbs[record.manga_id]
                      ? coverChain[attemptIdx] || null
                      : null;
                    const handleThumbError = () => {
                      if (attemptIdx + 1 < coverChain.length) {
                        setThumbAttempts((prev) => ({
                          ...prev,
                          [record.manga_id]: attemptIdx + 1,
                        }));
                      } else {
                        setBrokenThumbs((prev) => ({ ...prev, [record.manga_id]: true }));
                      }
                    };
                    const best = catalogMatch ? getBestOffer(catalogMatch, region).bestOffer : null;

                    return (
                      <motion.div
                        key={record.id || record.manga_id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 40 }}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-md"
                      >
                        {catalog50Match ? (
                          onSelectCatalogManga ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectCatalogManga(catalog50Match);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              {coverSrc ? (
                                <img
                                  src={coverSrc}
                                  alt={record.manga_title}
                                  referrerPolicy="no-referrer"
                                  onError={handleThumbError}
                                  className="h-16 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                                />
                              ) : (
                                <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1333] p-1 text-center text-[8px] font-bold uppercase leading-tight text-violet-200">
                                  <span className="line-clamp-3">{record.manga_title}</span>
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-white">
                                  {record.manga_title}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">
                                  {catalog50Match.category} · {catalog50Match.creator}
                                </p>
                                <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-violet-300">
                                  Elegir tomo y tiendas{' '}
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </span>
                              </div>
                            </button>
                          ) : (
                            <a
                              href={catalog50Match.buyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={onClose}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              {coverSrc ? (
                                <img
                                  src={coverSrc}
                                  alt={record.manga_title}
                                  referrerPolicy="no-referrer"
                                  onError={handleThumbError}
                                  className="h-16 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                                />
                              ) : (
                                <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1333] p-1 text-center text-[8px] font-bold uppercase leading-tight text-violet-200">
                                  <span className="line-clamp-3">{record.manga_title}</span>
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-white">
                                  {record.manga_title}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">
                                  {catalog50Match.category} · {catalog50Match.creator}
                                </p>
                                <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-violet-300">
                                  Comprar manga en Amazon{' '}
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </span>
                              </div>
                            </a>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              if (catalogMatch) {
                                onSelectManga(catalogMatch);
                              } else {
                                onSearchSavedTitle(record.manga_title);
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            {coverSrc ? (
                              <img
                                src={coverSrc}
                                alt={record.manga_title}
                                referrerPolicy="no-referrer"
                                onError={handleThumbError}
                                className="h-16 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                              />
                            ) : (
                              <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1333] p-1 text-center text-[8px] font-bold uppercase leading-tight text-violet-200">
                                <span className="line-clamp-3">{record.manga_title}</span>
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-white">
                                {record.manga_title}
                              </p>
                              {best ? (
                                <p className="font-mono-nums mt-0.5 text-xs text-emerald-300">
                                  {formatPrice(best.price, region)} · {best.store}
                                </p>
                              ) : (
                                <p className="mt-0.5 text-xs text-[#9CA3AF]">
                                  Guardado en {REGIONS[record.region as RegionCode]?.label || region}
                                </p>
                              )}
                              <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-violet-300">
                                {catalogMatch ? 'Ver comparativa' : 'Buscar ediciones y tiendas'}{' '}
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </span>
                            </div>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onRemoveSaved(record.manga_id)}
                          aria-label={`Eliminar ${record.manga_title} de Mi Vault`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-400 transition-colors hover:border-rose-400/40 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pie del cajón */}
            <div className="border-t border-white/10 px-5 py-3.5 text-[11px] text-[#9CA3AF]">
              {user?.isDemo
                ? 'Modo demostración local activo (guardado en este navegador).'
                : 'Sincronizado en la nube con Supabase.'}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
