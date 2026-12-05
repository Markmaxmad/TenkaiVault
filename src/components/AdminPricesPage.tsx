import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  Check,
  CopyPlus,
  Download,
  Loader2,
  LogOut,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { STORES_REGISTRY, findStoreDefinition } from '../data/stores';
import { SeriesGroup } from '../lib/mangaSearch';
import { isSupabaseConfigured, signOutUser } from '../lib/supabase.js';
import {
  AdminPriceUpsertInput,
  ALLOWED_PRICE_CURRENCIES,
  ALLOWED_PRICE_MEDIA,
  ALLOWED_PRICE_REGIONS,
  checkIsCurrentUserAdmin,
  deleteAdminMangaPrice,
  fetchAdminPricesForSeries,
  MangaPriceRecord,
  markAdminOfferVerifiedToday,
  PriceCurrency,
  PriceMedium,
  PriceRegion,
  sanitizeHttpUrl,
  upsertAdminMangaPrices,
} from '../services/priceService';
import { UserProfile } from '../types/manga';
import { AuthPage } from './AuthPage';
import { StoreLogo } from './StoreLogo';

interface AdminPricesPageProps {
  allSeries: SeriesGroup[];
  user: UserProfile | null;
  authReady: boolean;
  onAuthSuccess: (user: UserProfile) => Promise<void> | void;
  onBackToSite: () => void;
  onUserSignedOut: () => void;
}

interface EditableOfferRow {
  localKey: string;
  dbId: string | null;
  series_id: string;
  volume: number | null;
  store_id: string;
  medium: PriceMedium;
  region: PriceRegion;
  priceText: string;
  currency: PriceCurrency;
  shippingText: string;
  inStockText: '' | 'true' | 'false';
  productUrl: string;
  verifiedAt: string | null;
  previousPrice: number | null;
  dirty: boolean;
  saving: boolean;
  verifying: boolean;
  deleting: boolean;
  confirmDelete: boolean;
  rowError: string | null;
  rowSuccess: string | null;
}

const CSV_HEADERS = [
  'series_id',
  'volume',
  'store_id',
  'medium',
  'region',
  'price',
  'currency',
  'shipping_cost',
  'in_stock',
  'product_url',
] as const;

const REGION_DEFAULT_CURRENCY: Record<PriceRegion, PriceCurrency> = {
  ES: 'EUR',
  MX: 'MXN',
  LATAM: 'USD',
};

function createLocalKey(): string {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function calcDaysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  return Math.floor(Math.max(0, Date.now() - ts) / (1000 * 60 * 60 * 24));
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Sin guardar';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Sin guardar';
  return new Date(ts).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function recordToEditableRow(rec: MangaPriceRecord): EditableOfferRow {
  const validCurrency = ALLOWED_PRICE_CURRENCIES.includes(rec.currency as PriceCurrency)
    ? (rec.currency as PriceCurrency)
    : REGION_DEFAULT_CURRENCY[rec.region];

  return {
    localKey: `db-${rec.id}`,
    dbId: rec.id,
    series_id: rec.series_id,
    volume: rec.volume,
    store_id: rec.store_id,
    medium: rec.medium,
    region: rec.region,
    priceText: rec.price > 0 ? String(rec.price) : '',
    currency: validCurrency,
    shippingText:
      rec.shipping_cost !== null && Number.isFinite(rec.shipping_cost)
        ? String(rec.shipping_cost)
        : '',
    inStockText: rec.in_stock === true ? 'true' : rec.in_stock === false ? 'false' : '',
    productUrl: rec.product_url || '',
    verifiedAt: rec.verified_at,
    previousPrice: rec.previous_price,
    dirty: false,
    saving: false,
    verifying: false,
    deleting: false,
    confirmDelete: false,
    rowError: null,
    rowSuccess: null,
  };
}

function createEmptyRow(seriesId: string, volume: number | null): EditableOfferRow {
  const defaultStore = STORES_REGISTRY[0];
  return {
    localKey: createLocalKey(),
    dbId: null,
    series_id: seriesId,
    volume,
    store_id: defaultStore.id,
    medium: defaultStore.medium === 'digital' ? 'digital' : 'physical',
    region: defaultStore.regions[0] || 'ES',
    priceText: '',
    currency: REGION_DEFAULT_CURRENCY[defaultStore.regions[0] || 'ES'],
    shippingText: '',
    inStockText: '',
    productUrl: '',
    verifiedAt: null,
    previousPrice: null,
    dirty: true,
    saving: false,
    verifying: false,
    deleting: false,
    confirmDelete: false,
    rowError: null,
    rowSuccess: null,
  };
}

function parseCsvText(rawText: string): string[][] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function AdminPricesPage({
  allSeries,
  user,
  authReady,
  onAuthSuccess,
  onBackToSite,
  onUserSignedOut,
}: AdminPricesPageProps) {
  // Etiqueta meta noindex mientras #/admin esté abierto
  useEffect(() => {
    const prevRobots = document.querySelector('meta[name="robots"]');
    const createdMeta = !prevRobots;
    const prevContent = prevRobots?.getAttribute('content') ?? null;

    const metaEl = prevRobots || document.createElement('meta');
    metaEl.setAttribute('name', 'robots');
    metaEl.setAttribute('content', 'noindex, nofollow');
    if (createdMeta) {
      document.head.appendChild(metaEl);
    }

    return () => {
      if (createdMeta) {
        metaEl.remove();
      } else if (prevContent !== null) {
        metaEl.setAttribute('content', prevContent);
      } else {
        metaEl.removeAttribute('content');
      }
    };
  }, []);

  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    if (!isSupabaseConfigured || !user || user.isDemo) {
      setIsAdmin(false);
      setCheckingAdmin(false);
      return;
    }

    let cancelled = false;
    setCheckingAdmin(true);
    void checkIsCurrentUserAdmin(user.id)
      .then((allowed) => {
        if (!cancelled) {
          setIsAdmin(allowed);
        }
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      })
      .finally(() => {
        if (!cancelled) setCheckingAdmin(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Estado del panel una vez autorizado
  const [seriesSearch, setSeriesSearch] = useState('');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    () => allSeries[0]?.seriesId || ''
  );
  const [selectedVolume, setSelectedVolume] = useState<number | null>(1);
  const [copyTargetVolume, setCopyTargetVolume] = useState<number | null>(2);

  const [seriesSavedRows, setSeriesSavedRows] = useState<MangaPriceRecord[]>([]);
  const [loadingSeriesRows, setLoadingSeriesRows] = useState(false);
  const [seriesLoadError, setSeriesLoadError] = useState<string | null>(null);

  const [tableRows, setTableRows] = useState<EditableOfferRow[]>([]);
  const [globalBanner, setGlobalBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const seriesById = useMemo(() => {
    const map = new Map<string, SeriesGroup>();
    for (const s of allSeries) map.set(s.seriesId, s);
    return map;
  }, [allSeries]);

  const knownStoreIds = useMemo(
    () => new Set(STORES_REGISTRY.map((s) => s.id)),
    []
  );

  const selectedSeries = useMemo(
    () => seriesById.get(selectedSeriesId) || allSeries[0] || null,
    [allSeries, selectedSeriesId, seriesById]
  );

  const filteredSeries = useMemo(() => {
    const q = seriesSearch.trim().toLowerCase();
    if (!q) return allSeries;
    return allSeries.filter((s) => {
      return (
        s.seriesTitle.toLowerCase().includes(q) ||
        s.seriesId.toLowerCase().includes(q) ||
        s.japaneseTitle.toLowerCase().includes(q) ||
        s.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [allSeries, seriesSearch]);

  const availableVolumeOptions = useMemo(() => {
    if (!selectedSeries) return [1];
    const volSet = new Set<number>(selectedSeries.availableVolumes);
    const maxVol = Math.max(1, selectedSeries.totalVolumes || 0);
    for (let i = 1; i <= maxVol; i += 1) volSet.add(i);
    for (const r of seriesSavedRows) {
      if (typeof r.volume === 'number' && r.volume >= 0) volSet.add(r.volume);
    }
    return Array.from(volSet).sort((a, b) => a - b);
  }, [selectedSeries, seriesSavedRows]);

  const loadSeriesOffers = useCallback(async (seriesId: string) => {
    if (!seriesId) return;
    setLoadingSeriesRows(true);
    setSeriesLoadError(null);
    try {
      const rows = await fetchAdminPricesForSeries(seriesId);
      setSeriesSavedRows(rows);
    } catch (err) {
      setSeriesLoadError(
        err instanceof Error ? err.message : 'No se pudieron cargar los precios.'
      );
      setSeriesSavedRows([]);
    } finally {
      setLoadingSeriesRows(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin || !selectedSeries?.seriesId) return;
    void loadSeriesOffers(selectedSeries.seriesId);
  }, [isAdmin, selectedSeries?.seriesId, loadSeriesOffers]);

  // Sincronizar las filas editables de la tabla al cambiar serie, tomo o filas guardadas
  useEffect(() => {
    if (!selectedSeries) {
      setTableRows([]);
      return;
    }
    const matching = seriesSavedRows.filter((r) =>
      selectedVolume === null ? r.volume === null : r.volume === selectedVolume
    );
    setTableRows(matching.map(recordToEditableRow));
  }, [selectedSeries, selectedVolume, seriesSavedRows]);

  // Ajustar el tomo destino sugerido para "Añadir las mismas tiendas a otro tomo"
  useEffect(() => {
    if (selectedVolume === null) {
      setCopyTargetVolume(1);
    } else {
      const idx = availableVolumeOptions.indexOf(selectedVolume);
      const nextVol =
        idx >= 0 && idx + 1 < availableVolumeOptions.length
          ? availableVolumeOptions[idx + 1]
          : selectedVolume + 1;
      setCopyTargetVolume(nextVol);
    }
  }, [selectedVolume, availableVolumeOptions]);

  const volumeMetaByNumber = useMemo(() => {
    const map = new Map<string, { count: number; hasStale: boolean }>();
    for (const row of seriesSavedRows) {
      const key = row.volume === null ? 'null' : String(row.volume);
      const days = calcDaysSince(row.verified_at);
      const stale = days !== null && days > 7;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
        if (stale) prev.hasStale = true;
      } else {
        map.set(key, { count: 1, hasStale: stale });
      }
    }
    return map;
  }, [seriesSavedRows]);

  const updateRowField = (
    localKey: string,
    patch: Partial<EditableOfferRow>
  ) => {
    setTableRows((prev) =>
      prev.map((r) =>
        r.localKey === localKey
          ? { ...r, ...patch, dirty: true, rowError: null, rowSuccess: null }
          : r
      )
    );
  };

  const handleStoreChange = (localKey: string, nextStoreId: string) => {
    const def = findStoreDefinition(nextStoreId);
    setTableRows((prev) =>
      prev.map((r) => {
        if (r.localKey !== localKey) return r;
        const nextMedium: PriceMedium =
          def?.medium === 'digital' ? 'digital' : 'physical';
        let nextRegion = r.region;
        let nextCurrency = r.currency;
        if (!r.dbId && def && def.regions.length > 0 && !def.regions.includes(r.region)) {
          nextRegion = def.regions[0];
          nextCurrency = REGION_DEFAULT_CURRENCY[nextRegion];
        }
        return {
          ...r,
          store_id: nextStoreId,
          medium: nextMedium,
          region: nextRegion,
          currency: nextCurrency,
          dirty: true,
          rowError: null,
          rowSuccess: null,
        };
      })
    );
  };

  const handleAddEmptyRow = () => {
    if (!selectedSeries) return;
    setGlobalBanner(null);
    setTableRows((prev) => [...prev, createEmptyRow(selectedSeries.seriesId, selectedVolume)]);
  };

  const handleSaveRow = async (localKey: string) => {
    if (!selectedSeries) return;
    const row = tableRows.find((r) => r.localKey === localKey);
    if (!row) return;

    const parsedPrice = Number(row.priceText.replace(',', '.').trim());
    if (!row.priceText.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey
            ? { ...r, rowError: 'Ingresa un precio válido mayor que 0.' }
            : r
        )
      );
      return;
    }

    let parsedShipping: number | null = null;
    if (row.shippingText.trim() !== '') {
      const num = Number(row.shippingText.replace(',', '.').trim());
      if (!Number.isFinite(num) || num < 0) {
        setTableRows((prev) =>
          prev.map((r) =>
            r.localKey === localKey
              ? { ...r, rowError: 'El envío debe ser 0 o mayor, o quedar vacío.' }
              : r
          )
        );
        return;
      }
      parsedShipping = num;
    }

    const trimmedUrl = row.productUrl.trim();
    let safeUrl: string | null = null;
    if (trimmedUrl !== '') {
      safeUrl = sanitizeHttpUrl(trimmedUrl);
      if (!safeUrl) {
        setTableRows((prev) =>
          prev.map((r) =>
            r.localKey === localKey
              ? { ...r, rowError: 'El enlace debe empezar por http:// o https://.' }
              : r
          )
        );
        return;
      }
    }

    const inStockVal =
      row.inStockText === 'true' ? true : row.inStockText === 'false' ? false : null;

    setTableRows((prev) =>
      prev.map((r) =>
        r.localKey === localKey ? { ...r, saving: true, rowError: null, rowSuccess: null } : r
      )
    );

    try {
      const saved = await upsertAdminMangaPrices([
        {
          series_id: selectedSeries.seriesId,
          series_title: selectedSeries.seriesTitle,
          volume: row.volume,
          store_id: row.store_id,
          medium: row.medium,
          region: row.region,
          price: parsedPrice,
          currency: row.currency,
          shipping_cost: parsedShipping,
          in_stock: inStockVal,
          product_url: safeUrl,
        },
      ]);

      const updatedRecord = saved[0];
      if (updatedRecord) {
        setSeriesSavedRows((prev) => {
          const withoutDup = prev.filter(
            (item) =>
              item.id !== updatedRecord.id &&
              !(
                item.series_id === updatedRecord.series_id &&
                item.volume === updatedRecord.volume &&
                item.store_id === updatedRecord.store_id &&
                item.medium === updatedRecord.medium &&
                item.region === updatedRecord.region
              )
          );
          return [...withoutDup, updatedRecord];
        });
        setTableRows((prev) =>
          prev.map((r) =>
            r.localKey === localKey
              ? { ...recordToEditableRow(updatedRecord), rowSuccess: 'Guardado' }
              : r
          )
        );
      }
    } catch (err) {
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey
            ? {
                ...r,
                saving: false,
                rowError: err instanceof Error ? err.message : 'Error al guardar.',
              }
            : r
        )
      );
    }
  };

  const handleVerifiedTodayRow = async (localKey: string) => {
    const row = tableRows.find((r) => r.localKey === localKey);
    if (!row || !row.dbId || !selectedSeries) return;

    setTableRows((prev) =>
      prev.map((r) =>
        r.localKey === localKey ? { ...r, verifying: true, rowError: null, rowSuccess: null } : r
      )
    );

    try {
      const updated = await markAdminOfferVerifiedToday(row.dbId, selectedSeries.seriesId);
      setSeriesSavedRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey
            ? { ...recordToEditableRow(updated), rowSuccess: 'Verificado hoy' }
            : r
        )
      );
    } catch (err) {
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey
            ? {
                ...r,
                verifying: false,
                rowError: err instanceof Error ? err.message : 'Error al verificar.',
              }
            : r
        )
      );
    }
  };

  const handleDeleteRow = async (localKey: string) => {
    const row = tableRows.find((r) => r.localKey === localKey);
    if (!row || !selectedSeries) return;

    if (!row.dbId) {
      setTableRows((prev) => prev.filter((r) => r.localKey !== localKey));
      return;
    }

    if (!row.confirmDelete) {
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey ? { ...r, confirmDelete: true } : { ...r, confirmDelete: false }
        )
      );
      return;
    }

    setTableRows((prev) =>
      prev.map((r) => (r.localKey === localKey ? { ...r, deleting: true, rowError: null } : r))
    );

    try {
      await deleteAdminMangaPrice(row.dbId, selectedSeries.seriesId);
      setSeriesSavedRows((prev) => prev.filter((r) => r.id !== row.dbId));
      setTableRows((prev) => prev.filter((r) => r.localKey !== localKey));
    } catch (err) {
      setTableRows((prev) =>
        prev.map((r) =>
          r.localKey === localKey
            ? {
                ...r,
                deleting: false,
                confirmDelete: false,
                rowError: err instanceof Error ? err.message : 'Error al eliminar.',
              }
            : r
        )
      );
    }
  };

  const handleCopyStoresToAnotherVolume = () => {
    if (!selectedSeries) return;
    if (tableRows.length === 0) {
      setGlobalBanner({
        type: 'error',
        text: 'Primero añade al menos una tienda en la vista actual para poder copiarla.',
      });
      return;
    }

    if (copyTargetVolume === selectedVolume) {
      setGlobalBanner({
        type: 'error',
        text: 'Elige un tomo destino distinto al actual.',
      });
      return;
    }

    const templateSignatures = new Set<string>();
    const templateRows: EditableOfferRow[] = [];

    for (const source of tableRows) {
      const sig = `${source.store_id}::${source.medium}::${source.region}`;
      if (templateSignatures.has(sig)) continue;
      templateSignatures.add(sig);
      templateRows.push({
        localKey: createLocalKey(),
        dbId: null,
        series_id: selectedSeries.seriesId,
        volume: copyTargetVolume,
        store_id: source.store_id,
        medium: source.medium,
        region: source.region,
        priceText: '',
        currency: source.currency,
        shippingText: '',
        inStockText: '',
        productUrl: '',
        verifiedAt: null,
        previousPrice: null,
        dirty: true,
        saving: false,
        verifying: false,
        deleting: false,
        confirmDelete: false,
        rowError: null,
        rowSuccess: null,
      });
    }

    // Cambiar al tomo destino y anexar solo tiendas que aún no existan en ese tomo
    const existingTargetRows = seriesSavedRows
      .filter((r) => (copyTargetVolume === null ? r.volume === null : r.volume === copyTargetVolume))
      .map(recordToEditableRow);
    const existingSigs = new Set(
      existingTargetRows.map((r) => `${r.store_id}::${r.medium}::${r.region}`)
    );
    const toAppend = templateRows.filter(
      (r) => !existingSigs.has(`${r.store_id}::${r.medium}::${r.region}`)
    );

    setSelectedVolume(copyTargetVolume);
    window.setTimeout(() => {
      setTableRows([...existingTargetRows, ...toAppend]);
    }, 0);

    const targetLabel = copyTargetVolume === null ? 'Serie / Pack' : `Tomo #${copyTargetVolume}`;
    setGlobalBanner({
      type: 'success',
      text:
        toAppend.length > 0
          ? `Se copiaron ${toAppend.length} tiendas vacías (sin precios) a ${targetLabel}. Rellena los precios y pulsa Guardar en cada fila.`
          : `${targetLabel} ya tenía registradas esas mismas tiendas.`,
    });
  };

  const handleExportCsv = () => {
    if (!selectedSeries) return;
    const lines = [CSV_HEADERS.join(',')];

    for (const r of seriesSavedRows) {
      const cells = [
        r.series_id,
        r.volume === null ? '' : String(r.volume),
        r.store_id,
        r.medium,
        r.region,
        String(r.price),
        r.currency,
        r.shipping_cost === null ? '' : String(r.shipping_cost),
        r.in_stock === null ? '' : String(r.in_stock),
        r.product_url || '',
      ];
      lines.push(cells.map((c) => escapeCsvCell(c)).join(','));
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tenkaivault-precios-${selectedSeries.seriesId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCsvErrors([]);
    setGlobalBanner(null);

    try {
      const text = await file.text();
      const parsedRows = parseCsvText(text);
      if (parsedRows.length < 2) {
        setCsvErrors(['El archivo CSV está vacío o solo contiene la cabecera.']);
        return;
      }

      const headerRow = parsedRows[0].map((h) => h.trim().toLowerCase());
      const expectedHeader = [...CSV_HEADERS];
      const headerValid =
        headerRow.length === expectedHeader.length &&
        expectedHeader.every((col, idx) => headerRow[idx] === col);

      if (!headerValid) {
        setCsvErrors([
          `Cabecera CSV inválida. Debe ser exactamente: ${CSV_HEADERS.join(',')}`,
        ]);
        return;
      }

      const errors: string[] = [];
      const validatedPayloads: AdminPriceUpsertInput[] = [];
      const seenComposite = new Map<string, number>();

      for (let i = 1; i < parsedRows.length; i += 1) {
        const lineNum = i + 1;
        const cells = parsedRows[i];
        if (cells.length !== CSV_HEADERS.length) {
          errors.push(
            `Fila ${lineNum}: se esperaban ${CSV_HEADERS.length} columnas y se encontraron ${cells.length}.`
          );
          continue;
        }

        const [
          rawSeriesId,
          rawVolume,
          rawStoreId,
          rawMedium,
          rawRegion,
          rawPrice,
          rawCurrency,
          rawShipping,
          rawInStock,
          rawProductUrl,
        ] = cells.map((c) => c.trim());

        const matchedSeries = seriesById.get(rawSeriesId);
        if (!rawSeriesId || !matchedSeries) {
          errors.push(
            `Fila ${lineNum}: series_id "${rawSeriesId}" no existe en el catálogo.`
          );
        }

        let volumeVal: number | null = null;
        if (rawVolume !== '' && rawVolume.toLowerCase() !== 'null') {
          const volNum = Number(rawVolume);
          if (!Number.isInteger(volNum) || volNum < 0 || volNum > 500) {
            errors.push(
              `Fila ${lineNum}: volume "${rawVolume}" debe ser un entero >= 0 o estar vacío.`
            );
          } else {
            volumeVal = volNum;
          }
        }

        if (!rawStoreId || !knownStoreIds.has(rawStoreId)) {
          errors.push(
            `Fila ${lineNum}: store_id "${rawStoreId}" no está registrado en src/data/stores.ts.`
          );
        }

        if (!ALLOWED_PRICE_MEDIA.includes(rawMedium as PriceMedium)) {
          errors.push(
            `Fila ${lineNum}: medium "${rawMedium}" debe ser "physical" o "digital".`
          );
        }

        const normRegion = rawRegion.toUpperCase() as PriceRegion;
        if (!ALLOWED_PRICE_REGIONS.includes(normRegion)) {
          errors.push(
            `Fila ${lineNum}: region "${rawRegion}" debe ser ES, MX o LATAM.`
          );
        }

        const priceNum = Number(rawPrice.replace(',', '.'));
        if (rawPrice === '' || !Number.isFinite(priceNum) || priceNum <= 0) {
          errors.push(
            `Fila ${lineNum}: price "${rawPrice}" debe ser un número mayor que 0.`
          );
        }

        const normCurrency = rawCurrency.toUpperCase() as PriceCurrency;
        if (!ALLOWED_PRICE_CURRENCIES.includes(normCurrency)) {
          errors.push(
            `Fila ${lineNum}: currency "${rawCurrency}" debe ser EUR, MXN, USD, ARS, COP, CLP o PEN.`
          );
        }

        let shippingVal: number | null = null;
        if (rawShipping !== '' && rawShipping.toLowerCase() !== 'null') {
          const shipNum = Number(rawShipping.replace(',', '.'));
          if (!Number.isFinite(shipNum) || shipNum < 0) {
            errors.push(
              `Fila ${lineNum}: shipping_cost "${rawShipping}" debe ser >= 0 o estar vacío.`
            );
          } else {
            shippingVal = shipNum;
          }
        }

        let inStockVal: boolean | null = null;
        if (rawInStock !== '' && rawInStock.toLowerCase() !== 'null') {
          const lowerStock = rawInStock.toLowerCase();
          if (lowerStock === 'true') inStockVal = true;
          else if (lowerStock === 'false') inStockVal = false;
          else {
            errors.push(
              `Fila ${lineNum}: in_stock "${rawInStock}" debe ser true, false o estar vacío.`
            );
          }
        }

        let urlVal: string | null = null;
        if (rawProductUrl !== '') {
          urlVal = sanitizeHttpUrl(rawProductUrl);
          if (!urlVal) {
            errors.push(
              `Fila ${lineNum}: product_url "${rawProductUrl}" no es una URL http/https válida.`
            );
          }
        }

        const compositeKey = `${rawSeriesId}::${volumeVal ?? 'null'}::${rawStoreId}::${rawMedium}::${normRegion}`;
        const prevLine = seenComposite.get(compositeKey);
        if (prevLine) {
          errors.push(
            `Fila ${lineNum}: oferta duplicada dentro del CSV (misma combinación que fila ${prevLine}).`
          );
        } else {
          seenComposite.set(compositeKey, lineNum);
        }

        if (matchedSeries && errors.length === 0) {
          validatedPayloads.push({
            series_id: matchedSeries.seriesId,
            series_title: matchedSeries.seriesTitle,
            volume: volumeVal,
            store_id: rawStoreId,
            medium: rawMedium as PriceMedium,
            region: normRegion,
            price: priceNum,
            currency: normCurrency,
            shipping_cost: shippingVal,
            in_stock: inStockVal,
            product_url: urlVal,
          });
        }
      }

      if (errors.length > 0) {
        setCsvErrors(errors);
        setGlobalBanner({
          type: 'error',
          text: `Importación cancelada: se encontraron ${errors.length} errores. No se guardó ningún registro.`,
        });
        return;
      }

      if (validatedPayloads.length === 0) {
        setCsvErrors(['No hay filas válidas para importar.']);
        return;
      }

      setCsvImporting(true);
      await upsertAdminMangaPrices(validatedPayloads);
      if (selectedSeries) {
        await loadSeriesOffers(selectedSeries.seriesId);
      }
      setGlobalBanner({
        type: 'success',
        text: `Importación completada: ${validatedPayloads.length} ofertas guardadas/actualizadas correctamente.`,
      });
    } catch (err) {
      setCsvErrors([
        err instanceof Error ? err.message : 'Error inesperado al importar el CSV.',
      ]);
    } finally {
      setCsvImporting(false);
    }
  };

  // 1. Esperando inicialización de sesión o verificación de rol
  if (!authReady || checkingAdmin) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B14] px-4 text-white">
        <Loader2 className="h-7 w-7 animate-spin text-violet-400" aria-label="Cargando" />
      </div>
    );
  }

  // 2. Si Supabase no está configurado -> "No tienes acceso"
  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B14] px-4 text-white">
        <p className="text-sm font-medium text-gray-200">No tienes acceso</p>
      </div>
    );
  }

  // 3. Si no ha iniciado sesión todavía -> usar el inicio de sesión existente de Supabase
  if (!user) {
    return (
      <AuthPage
        mode="login"
        reasonMessage="Inicia sesión con tu cuenta de administrador de Supabase para acceder al panel."
        onModeChange={() => undefined}
        onBack={onBackToSite}
        onAuthSuccess={onAuthSuccess}
      />
    );
  }

  // 4. Si el usuario autenticado NO existe en la tabla `admins` -> "No tienes acceso" y nada más
  if (!isAdmin) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B14] px-4 text-white">
        <p className="text-sm font-medium text-gray-200">No tienes acceso</p>
      </div>
    );
  }

  const staleCountInSeries = seriesSavedRows.filter((r) => {
    const d = calcDaysSince(r.verified_at);
    return d !== null && d > 7;
  }).length;

  return (
    <div className="min-h-[100dvh] bg-[#0B0B14] text-white">
      {/* Cabecera propia del panel de administración (aislada de Navbar.tsx) */}
      <header className="border-b border-white/10 bg-[#111120]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>Ir a la tienda</span>
            </button>
            <div>
              <h1 className="font-display text-lg font-extrabold uppercase tracking-tight text-white sm:text-xl">
                Panel de precios · Tenkai Vault
              </h1>
              <p className="text-[11px] text-[#9CA3AF]">
                Conectado como <strong className="text-violet-200">{user.email}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              onUserSignedOut();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-gray-200 transition-colors hover:border-rose-400/45 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Selector de serie + buscador y selector de tomo */}
        <section className="rounded-2xl border border-white/12 bg-[#111120] p-4 shadow-xl sm:p-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
            {/* Buscador + Selector de Serie */}
            <div className="space-y-2.5">
              <label
                htmlFor="admin-series-search"
                className="block text-xs font-semibold uppercase tracking-wider text-violet-300"
              >
                1. Selecciona una serie del catálogo ({filteredSeries.length})
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]"
                  aria-hidden="true"
                />
                <input
                  id="admin-series-search"
                  type="text"
                  value={seriesSearch}
                  onChange={(e) => setSeriesSearch(e.target.value)}
                  placeholder="Buscar por título, alias o series_id (ej. Spy x Family, naruto, catalog-8)..."
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0B0B14] pl-9 pr-3 text-sm text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>

              <select
                aria-label="Seleccionar serie"
                value={selectedSeries?.seriesId || ''}
                onChange={(e) => {
                  setSelectedSeriesId(e.target.value);
                  setSelectedVolume(1);
                  setGlobalBanner(null);
                  setCsvErrors([]);
                }}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0B0B14] px-3 text-sm font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
              >
                {filteredSeries.map((s) => (
                  <option key={s.seriesId} value={s.seriesId} className="bg-[#111120] text-white">
                    {s.seriesTitle} ({s.seriesId}) · {s.totalVolumes || s.availableVolumes.length}{' '}
                    tomos
                  </option>
                ))}
              </select>

              {selectedSeries && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono-nums text-violet-200">
                    ID: {selectedSeries.seriesId}
                  </span>
                  <span>
                    {seriesSavedRows.length}{' '}
                    {seriesSavedRows.length === 1 ? 'oferta guardada' : 'ofertas guardadas'} en la
                    serie
                  </span>
                  {staleCountInSeries > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {staleCountInSeries} con más de 7 días sin verificar
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Selector de Tomo */}
            <div className="space-y-2.5">
              <label
                htmlFor="admin-volume-select"
                className="block text-xs font-semibold uppercase tracking-wider text-violet-300"
              >
                2. Selecciona el tomo o pack
              </label>

              <select
                id="admin-volume-select"
                value={selectedVolume === null ? 'null' : String(selectedVolume)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedVolume(val === 'null' ? null : Number(val));
                  setGlobalBanner(null);
                }}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0B0B14] px-3 text-sm font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
              >
                <option value="null" className="bg-[#111120] text-white">
                  Serie completa / Pack (volume: null)
                  {volumeMetaByNumber.get('null')
                    ? ` — ${volumeMetaByNumber.get('null')!.count} ofertas`
                    : ''}
                </option>
                {availableVolumeOptions.map((vol) => {
                  const meta = volumeMetaByNumber.get(String(vol));
                  return (
                    <option key={vol} value={String(vol)} className="bg-[#111120] text-white">
                      Tomo #{vol}
                      {meta ? ` — ${meta.count} ofertas${meta.hasStale ? ' (revisar)' : ''}` : ''}
                    </option>
                  );
                })}
              </select>

              {/* Acceso rápido a tomos con precios ya guardados */}
              {seriesSavedRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-[#9CA3AF]">Con precios:</span>
                  {Array.from(volumeMetaByNumber.entries()).map(([volKey, info]) => {
                    const isNull = volKey === 'null';
                    const isActive = isNull
                      ? selectedVolume === null
                      : selectedVolume === Number(volKey);
                    return (
                      <button
                        key={`quick-${volKey}`}
                        type="button"
                        onClick={() => setSelectedVolume(isNull ? null : Number(volKey))}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          info.hasStale
                            ? isActive
                              ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                              : 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            : isActive
                              ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                              : 'border-white/15 bg-white/5 text-gray-200 hover:border-violet-400/50'
                        }`}
                      >
                        {isNull ? 'Pack' : `#${volKey}`} ({info.count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Barra de acciones: Añadir fila, Copiar tiendas a otro tomo, Exportar / Importar CSV */}
        <section className="flex flex-col gap-3 rounded-2xl border border-white/12 bg-[#111120] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleAddEmptyRow}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.35)] transition-colors hover:bg-[#6D28D9]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Añadir oferta</span>
              </button>

              {/* Añadir las mismas tiendas a otro tomo */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/12 bg-[#0B0B14] p-1">
                <select
                  aria-label="Tomo destino para copiar tiendas"
                  value={copyTargetVolume === null ? 'null' : String(copyTargetVolume)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCopyTargetVolume(val === 'null' ? null : Number(val));
                  }}
                  className="min-h-[34px] rounded-lg bg-transparent px-2 text-xs font-semibold text-white focus:outline-none"
                >
                  <option value="null" className="bg-[#111120] text-white">
                    Pack / Serie
                  </option>
                  {availableVolumeOptions.map((vol) => (
                    <option key={`copy-${vol}`} value={String(vol)} className="bg-[#111120] text-white">
                      Tomo #{vol}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCopyStoresToAnotherVolume}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-violet-400/40 bg-[#7C3AED]/20 px-3 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/35"
                >
                  <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Añadir las mismas tiendas a otro tomo</span>
                </button>
              </div>
            </div>

            {/* Exportar e Importar CSV */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!selectedSeries}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                <span>Exportar CSV</span>
              </button>

              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleImportCsvFile}
                className="sr-only"
                aria-label="Seleccionar archivo CSV para importar precios"
              />
              <button
                type="button"
                disabled={csvImporting}
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-violet-400/45 bg-[#7C3AED]/15 px-3.5 py-2 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/30 disabled:opacity-50"
              >
                {csvImporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                )}
                <span>{csvImporting ? 'Importando CSV...' : 'Importar CSV'}</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[#9CA3AF]">
            Columnas CSV:{' '}
            <code className="font-mono-nums text-violet-200">{CSV_HEADERS.join(',')}</code>
          </p>

          {globalBanner && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                globalBanner.type === 'success'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                  : 'border-rose-400/40 bg-rose-500/15 text-rose-100'
              }`}
            >
              {globalBanner.text}
            </div>
          )}

          {csvErrors.length > 0 && (
            <div
              role="alert"
              className="space-y-1.5 rounded-xl border border-rose-400/45 bg-rose-500/12 p-3.5 text-xs text-rose-100"
            >
              <p className="font-bold">Errores de validación en CSV (no se importó nada):</p>
              <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5">
                {csvErrors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            </div>
          )}

          {seriesLoadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100"
            >
              Error al consultar Supabase: {seriesLoadError}
            </div>
          )}
        </section>

        {/* Tabla editable de ofertas */}
        <section className="rounded-2xl border border-white/12 bg-[#111120] p-4 shadow-xl sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white sm:text-base">
              Ofertas para {selectedSeries?.seriesTitle} ·{' '}
              <span className="text-violet-300">
                {selectedVolume === null ? 'Serie completa / Pack' : `Tomo #${selectedVolume}`}
              </span>
            </h2>
            <span className="text-xs text-[#9CA3AF]">
              Las filas en naranja tienen más de 7 días sin verificar.
            </span>
          </div>

          {loadingSeriesRows ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#9CA3AF]">
              <Loader2 className="h-5 w-5 animate-spin text-violet-400" aria-hidden="true" />
              <span>Cargando ofertas guardadas...</span>
            </div>
          ) : tableRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B0B14]/70 px-4 py-10 text-center">
              <p className="text-sm font-medium text-gray-300">
                No hay ofertas guardadas para{' '}
                {selectedVolume === null ? 'este pack/serie' : `el Tomo #${selectedVolume}`}.
              </p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                En la página pública se mostrará “Ver precio en tienda”. Pulsa “Añadir oferta” para
                registrar precios reales.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {tableRows.map((row) => {
                const daysAgo = calcDaysSince(row.verifiedAt);
                const isStale = Boolean(row.dbId && daysAgo !== null && daysAgo > 7);
                const storeDef =
                  findStoreDefinition(row.store_id, row.region) || STORES_REGISTRY[0];

                return (
                  <div
                    key={row.localKey}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isStale
                        ? 'border-orange-500/75 bg-orange-500/[0.09]'
                        : row.dirty
                          ? 'border-violet-400/55 bg-[#16142C]'
                          : 'border-white/12 bg-[#0B0B14]/85'
                    }`}
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[1.5fr_0.75fr_0.7fr_0.75fr_0.65fr_0.75fr_0.85fr_1.3fr]">
                      {/* Tienda con logo */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Tienda
                        </label>
                        <div className="flex items-center gap-2">
                          <StoreLogo store={storeDef} className="h-8 w-8 shrink-0" />
                          <select
                            value={row.store_id}
                            onChange={(e) => handleStoreChange(row.localKey, e.target.value)}
                            aria-label="Tienda"
                            className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                          >
                            {STORES_REGISTRY.map((s) => (
                              <option key={s.id} value={s.id} className="bg-[#111120] text-white">
                                {s.name} ({s.medium === 'digital' ? 'Digital' : s.regions.join('/')})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Formato */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Formato
                        </label>
                        <select
                          value={row.medium}
                          onChange={(e) =>
                            updateRowField(row.localKey, {
                              medium: e.target.value as PriceMedium,
                            })
                          }
                          aria-label="Formato"
                          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                        >
                          <option value="physical" className="bg-[#111120] text-white">
                            Físico
                          </option>
                          <option value="digital" className="bg-[#111120] text-white">
                            Digital
                          </option>
                        </select>
                      </div>

                      {/* Región */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Región
                        </label>
                        <select
                          value={row.region}
                          onChange={(e) =>
                            updateRowField(row.localKey, {
                              region: e.target.value as PriceRegion,
                            })
                          }
                          aria-label="Región"
                          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                        >
                          {ALLOWED_PRICE_REGIONS.map((reg) => (
                            <option key={reg} value={reg} className="bg-[#111120] text-white">
                              {reg}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Precio */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Precio
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.priceText}
                          onChange={(e) =>
                            updateRowField(row.localKey, { priceText: e.target.value })
                          }
                          placeholder="0.00"
                          aria-label="Precio"
                          className="font-mono-nums min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs font-bold text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                        />
                        {row.previousPrice !== null && (
                          <span className="mt-0.5 block text-[10px] text-[#9CA3AF]">
                            Ant: {row.previousPrice} {row.currency}
                          </span>
                        )}
                      </div>

                      {/* Moneda */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Moneda
                        </label>
                        <select
                          value={row.currency}
                          onChange={(e) =>
                            updateRowField(row.localKey, {
                              currency: e.target.value as PriceCurrency,
                            })
                          }
                          aria-label="Moneda"
                          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                        >
                          {ALLOWED_PRICE_CURRENCIES.map((curr) => (
                            <option key={curr} value={curr} className="bg-[#111120] text-white">
                              {curr}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Envío */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Envío (vacío = ?)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.shippingText}
                          onChange={(e) =>
                            updateRowField(row.localKey, { shippingText: e.target.value })
                          }
                          placeholder="Desconocido"
                          aria-label="Coste de envío"
                          className="font-mono-nums min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                        />
                      </div>

                      {/* Stock */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Stock
                        </label>
                        <select
                          value={row.inStockText}
                          onChange={(e) =>
                            updateRowField(row.localKey, {
                              inStockText: e.target.value as '' | 'true' | 'false',
                            })
                          }
                          aria-label="Disponibilidad de stock"
                          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                        >
                          <option value="" className="bg-[#111120] text-white">
                            Desconocido
                          </option>
                          <option value="true" className="bg-[#111120] text-white">
                            En stock
                          </option>
                          <option value="false" className="bg-[#111120] text-white">
                            Sin stock
                          </option>
                        </select>
                      </div>

                      {/* Enlace al producto */}
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">
                          Enlace directo (opcional)
                        </label>
                        <input
                          type="url"
                          value={row.productUrl}
                          onChange={(e) =>
                            updateRowField(row.localKey, { productUrl: e.target.value })
                          }
                          placeholder="https://..."
                          aria-label="Enlace directo al producto"
                          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#111120] px-2.5 text-xs text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Pie de fila: fecha de verificación + botones Guardar / Verificado hoy / Eliminar */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {row.dbId ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isStale
                                ? 'border border-orange-400/60 bg-orange-500/20 text-orange-200'
                                : 'border border-white/10 bg-white/[0.04] text-[#9CA3AF]'
                            }`}
                          >
                            {isStale && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                            <span>
                              Verificado: {formatShortDate(row.verifiedAt)} (
                              {daysAgo === 0
                                ? 'hace 0 días'
                                : daysAgo === 1
                                  ? 'hace 1 día'
                                  : `hace ${daysAgo} días`}
                              )
                            </span>
                          </span>
                        ) : (
                          <span className="rounded-md border border-violet-400/35 bg-[#7C3AED]/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                            Borrador sin guardar
                          </span>
                        )}

                        {row.rowError && (
                          <span role="alert" className="text-xs font-medium text-rose-300">
                            {row.rowError}
                          </span>
                        )}
                        {row.rowSuccess && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {row.rowSuccess}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={row.saving}
                          onClick={() => void handleSaveRow(row.localKey)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] disabled:opacity-60"
                        >
                          {row.saving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Guardar</span>
                        </button>

                        {row.dbId && (
                          <button
                            type="button"
                            disabled={row.verifying || row.dirty}
                            title={
                              row.dirty
                                ? 'Guarda los cambios pendientes antes de marcar verificado hoy'
                                : 'Actualiza verified_at sin cambiar el precio'
                            }
                            onClick={() => void handleVerifiedTodayRow(row.localKey)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {row.verifying ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Verificado hoy</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={row.deleting}
                          onClick={() => void handleDeleteRow(row.localKey)}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                            row.confirmDelete
                              ? 'border-rose-400 bg-rose-600 text-white hover:bg-rose-500'
                              : 'border-rose-400/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                          }`}
                        >
                          {row.deleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{row.confirmDelete ? 'Confirmar borrado' : 'Eliminar'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
