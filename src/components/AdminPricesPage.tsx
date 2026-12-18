import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  Check,
  CopyPlus,
  Database,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { STORES_REGISTRY, findStoreDefinition } from '../data/stores';
import {
  buildFullCatalogBaselineCsv,
  buildFullCatalogBaselinePayloads,
} from '../data/editorialBaselinePrices';
import { SeriesGroup } from '../lib/mangaSearch';
import {
  buildGoogleSheetsTemplateCsv,
  CSV_HEADERS,
  escapeCsvCell,
  fetchGoogleSheetCsvText,
  parseCsvText,
  validateAndBuildPricePayloads,
} from '../lib/sheetPriceSync';
import { isSupabaseConfigured, signOutUser } from '../lib/supabase.js';
import {
  AdminPriceUpsertInput,
  ALLOWED_PRICE_CURRENCIES,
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
  triggerAdminBatchHybridPriceSync,
  triggerAdminSerpApiPriceSync,
  upsertAdminMangaPrices,
  upsertMissingAdminMangaPrices,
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

const ADMIN_SHEET_URL_STORAGE_KEY = 'tenkai_admin_sheet_url_v1';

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
  const [adminAuthMode, setAdminAuthMode] = useState<'login' | 'register'>('login');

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

  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ADMIN_SHEET_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [sheetSyncing, setSheetSyncing] = useState(false);
  const [showSheetGuide, setShowSheetGuide] = useState(false);

  const [serpApiRegion, setSerpApiRegion] = useState<PriceRegion>('ES');
  const [serpApiSyncing, setSerpApiSyncing] = useState(false);
  const [hybridSeeding, setHybridSeeding] = useState(false);
  const [hybridRotating, setHybridRotating] = useState(false);
  const [showSerpApiGuide, setShowSerpApiGuide] = useState(false);

  const seriesById = useMemo(() => {
    const map = new Map<string, SeriesGroup>();
    for (const s of allSeries) map.set(s.seriesId, s);
    return map;
  }, [allSeries]);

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
      const { payloads: validatedPayloads, errors } = validateAndBuildPricePayloads(
        parsedRows,
        allSeries
      );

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

  const handleDownloadSheetTemplate = () => {
    const csvContent = buildGoogleSheetsTemplateCsv();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tenkaivault-plantilla-google-sheets.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSyncGoogleSheet = async () => {
    setCsvErrors([]);
    setGlobalBanner(null);

    const trimmed = sheetUrl.trim();
    if (!trimmed) {
      setGlobalBanner({
        type: 'error',
        text: 'Pega primero el enlace CSV publicado (o compartido) de tu Google Sheet.',
      });
      return;
    }

    try {
      window.localStorage.setItem(ADMIN_SHEET_URL_STORAGE_KEY, trimmed);
    } catch {
      // Ignorar si localStorage está restringido
    }

    setSheetSyncing(true);
    try {
      const { csvText } = await fetchGoogleSheetCsvText(trimmed);
      const parsedRows = parseCsvText(csvText);
      const { payloads: validatedPayloads, errors } = validateAndBuildPricePayloads(
        parsedRows,
        allSeries
      );

      if (errors.length > 0) {
        setCsvErrors(errors);
        setGlobalBanner({
          type: 'error',
          text: `Sincronización cancelada: se encontraron ${errors.length} errores en tu Google Sheet. No se guardó ningún registro.`,
        });
        return;
      }

      if (validatedPayloads.length === 0) {
        setCsvErrors(['Tu Google Sheet no tiene filas de precios válidas para sincronizar.']);
        return;
      }

      await upsertAdminMangaPrices(validatedPayloads);
      if (selectedSeries) {
        await loadSeriesOffers(selectedSeries.seriesId);
      }
      setGlobalBanner({
        type: 'success',
        text: `Google Sheet sincronizado: ${validatedPayloads.length} ofertas guardadas/actualizadas en Supabase.`,
      });
    } catch (err) {
      setGlobalBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo sincronizar con Google Sheets.',
      });
    } finally {
      setSheetSyncing(false);
    }
  };

  const handleSyncSerpApiCurrent = async () => {
    if (!selectedSeries) return;
    setCsvErrors([]);
    setGlobalBanner(null);
    setSerpApiSyncing(true);

    try {
      const result = await triggerAdminSerpApiPriceSync({
        seriesId: selectedSeries.seriesId,
        seriesTitle: selectedSeries.seriesTitle,
        volume: selectedVolume,
        region: serpApiRegion,
        force: true,
      });

      await loadSeriesOffers(selectedSeries.seriesId);

      const targetLabel =
        selectedVolume === null ? 'Serie / Pack' : `Tomo #${selectedVolume}`;

      if (!result.hasPriceApiKey) {
        setGlobalBanner({
          type: result.upsertedOffers > 0 ? 'success' : 'error',
          text:
            result.upsertedOffers > 0
              ? `Falta configurar PRICE_API_KEY en Supabase Secrets (se guardaron ${result.upsertedOffers} ofertas digitales de respaldo para ${selectedSeries.seriesTitle} · ${targetLabel}).`
              : 'Falta añadir el secret PRICE_API_KEY (SerpApi) en Supabase → Edge Functions → Secrets.',
        });
        return;
      }

      if (result.upsertedOffers > 0) {
        setGlobalBanner({
          type: 'success',
          text: `SerpApi actualizado (${serpApiRegion}): se guardaron ${result.upsertedOffers} ofertas reales para ${selectedSeries.seriesTitle} · ${targetLabel}.`,
        });
      } else {
        const extra = result.warnings[0] ? ` (${result.warnings[0]})` : '';
        setGlobalBanner({
          type: 'error',
          text: `SerpApi no encontró ofertas con precio válido para ${selectedSeries.seriesTitle} · ${targetLabel} en ${serpApiRegion}.${extra}`,
        });
      }
    } catch (err) {
      setGlobalBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo consultar SerpApi desde Supabase Edge Function.',
      });
    } finally {
      setSerpApiSyncing(false);
    }
  };

  const handleSeedHybridCatalogBaseline = async () => {
    setCsvErrors([]);
    setGlobalBanner(null);
    setHybridSeeding(true);

    try {
      const payloads = buildFullCatalogBaselinePayloads({
        regions: ['ES', 'LATAM'],
        includePacks: true,
      });
      const { insertedCount, skippedCount } = await upsertMissingAdminMangaPrices(payloads);
      if (selectedSeries) {
        await loadSeriesOffers(selectedSeries.seriesId);
      }
      setGlobalBanner({
        type: 'success',
        text:
          insertedCount > 0
            ? `Base híbrida poblada: ${insertedCount} ofertas iniciales añadidas para las 97 series (ES + USD). Se omitieron ${skippedCount} ya existentes para proteger tus precios verificados.`
            : `Las 97 series ya tenían cobertura completa en Supabase (${skippedCount} filas existentes conservadas sin cambios).`,
      });
    } catch (err) {
      setGlobalBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo poblar la base híbrida del catálogo en Supabase.',
      });
    } finally {
      setHybridSeeding(false);
    }
  };

  const handleDownloadFullCatalogBaselineCsv = () => {
    const csvContent = buildFullCatalogBaselineCsv({
      regions: ['ES', 'LATAM'],
      includePacks: true,
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tenkaivault-catalogo-hibrido-97-series.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRotateHybridSerpApiBatch = async () => {
    setCsvErrors([]);
    setGlobalBanner(null);
    setHybridRotating(true);

    try {
      const result = await triggerAdminBatchHybridPriceSync({
        regions: ['ES', 'LATAM'],
        limit: 20,
        force: false,
      });

      if (selectedSeries) {
        await loadSeriesOffers(selectedSeries.seriesId);
      }

      if (!result.hasPriceApiKey) {
        setGlobalBanner({
          type: result.upsertedOffers > 0 ? 'success' : 'error',
          text:
            result.upsertedOffers > 0
              ? `Falta PRICE_API_KEY en Supabase Secrets (se rotaron ${result.processedMangas} fichas y se guardaron ${result.upsertedOffers} ofertas digitales de respaldo).`
              : 'Falta añadir el secret PRICE_API_KEY (SerpApi) en Supabase → Edge Functions → Secrets.',
        });
        return;
      }

      if (result.skipped && result.reason === 'all_fresh') {
        setGlobalBanner({
          type: 'success',
          text: 'Todas las series del catálogo ya tienen verificación reciente (< 24h). La próxima rotación automática actualizará las más antiguas.',
        });
        return;
      }

      const extra = result.warnings[0] ? ` (${result.warnings[0]})` : '';
      setGlobalBanner({
        type: result.upsertedOffers > 0 ? 'success' : 'error',
        text:
          result.upsertedOffers > 0
            ? `Rotación SerpApi completada: ${result.processedMangas} búsquedas procesadas y ${result.upsertedOffers} ofertas reales actualizadas en Supabase.`
            : `Rotación ejecutada (${result.processedMangas} búsquedas), pero SerpApi no devolvió ofertas válidas.${extra}`,
      });
    } catch (err) {
      setGlobalBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo ejecutar la rotación automática en SerpApi.',
      });
    } finally {
      setHybridRotating(false);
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
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#0B0B14] px-4 text-white">
        <p className="text-sm font-medium text-gray-200">No tienes acceso</p>
        <button
          type="button"
          onClick={onBackToSite}
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-white/30 hover:text-white"
        >
          Volver a la tienda
        </button>
      </div>
    );
  }

  // 3. Si no ha iniciado sesión todavía -> usar el inicio de sesión existente de Supabase
  if (!user || user.isDemo) {
    return (
      <AuthPage
        mode={adminAuthMode}
        reasonMessage="Inicia sesión con tu cuenta de administrador de Supabase para acceder al panel."
        onModeChange={setAdminAuthMode}
        onBack={onBackToSite}
        onAuthSuccess={onAuthSuccess}
      />
    );
  }

  // 4. Si el usuario autenticado NO existe en la tabla `admins` -> "No tienes acceso"
  if (!isAdmin) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#0B0B14] px-4 text-white">
        <p className="text-sm font-medium text-gray-200">No tienes acceso</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToSite}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-white/30 hover:text-white"
          >
            Volver a la tienda
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              onUserSignedOut();
            }}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-rose-400/45 hover:text-rose-200"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const staleCountInSeries = seriesSavedRows.filter((r) => {
    const d = calcDaysSince(r.verified_at);
    return d !== null && d > 7;
  }).length;

  return (
    <div className="min-h-[100dvh] bg-[#0B0B14] pt-7 text-white">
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

          {/* Sincronización directa desde Google Sheets */}
          <div className="rounded-xl border border-emerald-400/25 bg-[#0B0B14]/85 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                  Sincronizar desde Google Sheets
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSheetTemplate}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:border-emerald-400/45 hover:text-white"
                >
                  <Download className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  <span>Plantilla CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSheetGuide((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-violet-200 transition-colors hover:border-violet-400/50 hover:text-white"
                >
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                  <span>{showSheetGuide ? 'Ocultar guía' : 'Cómo conectarlo'}</span>
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="admin-google-sheet-url" className="sr-only">
                Enlace CSV de Google Sheets
              </label>
              <input
                id="admin-google-sheet-url"
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/.../pub?output=csv (o enlace de tu hoja)"
                className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#111120] px-3 text-xs text-white placeholder-[#9CA3AF] focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={sheetSyncing}
                onClick={() => void handleSyncGoogleSheet()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${sheetSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{sheetSyncing ? 'Sincronizando...' : 'Sincronizar Google Sheet'}</span>
              </button>
            </div>

            {showSheetGuide && (
              <div className="mt-3 space-y-2 rounded-lg border border-white/10 bg-[#111120] p-3 text-[11px] leading-relaxed text-gray-300">
                <p className="font-semibold text-white">Pasos rápidos:</p>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>
                    Descarga la <strong>Plantilla CSV</strong> arriba e impórtala en Google Sheets
                    (puedes poner el título o el ID en{' '}
                    <code className="text-violet-200">series_id</code>, por ejemplo{' '}
                    <code className="text-violet-200">
                      {selectedSeries?.seriesId || 'one-piece'}
                    </code>{' '}
                    o <code className="text-violet-200">One Piece</code>).
                  </li>
                  <li>
                    En Google Sheets abre{' '}
                    <strong>Archivo → Compartir → Publicar en la web</strong>, elige tu hoja y
                    formato <strong>Valores separados por comas (.csv)</strong> y copia el enlace.
                  </li>
                  <li>
                    Pega ese enlace aquí para sincronizar al instante, o guárdalo en GitHub como
                    secret <code className="text-emerald-200">GOOGLE_SHEET_CSV_URL</code> junto con{' '}
                    <code className="text-emerald-200">SUPABASE_SERVICE_ROLE_KEY</code> para que se
                    actualice automáticamente cada día.
                  </li>
                </ol>
                <p className="pt-1 text-[#B4B9C7]">
                  <strong className="text-white">Tiendas válidas (store_id):</strong>{' '}
                  <code className="text-violet-200">
                    {STORES_REGISTRY.map((s) => s.id).join(', ')}
                  </code>
                </p>
              </div>
            )}
          </div>

          {/* Estrategia Híbrida: Base 97 series + CSV completo + Rotación SerpApi */}
          <div className="rounded-xl border border-sky-400/25 bg-[#0B0B14]/85 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-sky-200">
                  Estrategia Híbrida (97 series · ES + USD)
                </h2>
              </div>
              <span className="text-[11px] text-[#9CA3AF]">
                Base oficial por editorial + rotación inteligente por antigüedad
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={hybridSeeding || hybridRotating}
                onClick={() => void handleSeedHybridCatalogBaseline()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
              >
                {hybridSeeding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {hybridSeeding
                    ? 'Poblando 97 series...'
                    : 'Poblar base híbrida (97 series · ES + USD)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadFullCatalogBaselineCsv}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-sky-400/50 hover:text-white"
              >
                <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                <span>Descargar CSV completo (97 series)</span>
              </button>

              <button
                type="button"
                disabled={hybridRotating || hybridSeeding}
                onClick={() => void handleRotateHybridSerpApiBatch()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-violet-400/45 bg-[#7C3AED]/20 px-3.5 py-2 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/35 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-violet-300 ${hybridRotating ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {hybridRotating ? 'Rotando 20 series...' : 'Rotar 20 series en SerpApi'}
                </span>
              </button>
            </div>
          </div>

          {/* Búsqueda automática con SerpApi (Edge Function de Supabase) */}
          <div className="rounded-xl border border-violet-400/25 bg-[#0B0B14]/85 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-violet-400" aria-hidden="true" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-violet-200">
                  Buscar precios automáticos (SerpApi)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSerpApiGuide((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-violet-200 transition-colors hover:border-violet-400/50 hover:text-white"
              >
                <HelpCircle className="h-3 w-3" aria-hidden="true" />
                <span>{showSerpApiGuide ? 'Ocultar configuración' : 'Configurar automático'}</span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <p className="flex-1 text-xs text-gray-300">
                Consulta Google Shopping para{' '}
                <strong className="text-white">{selectedSeries?.seriesTitle}</strong> ·{' '}
                <span className="text-violet-300">
                  {selectedVolume === null ? 'Serie / Pack' : `Tomo #${selectedVolume}`}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Región para búsqueda con SerpApi"
                  value={serpApiRegion}
                  onChange={(e) => setSerpApiRegion(e.target.value as PriceRegion)}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-[#111120] px-3 text-xs font-semibold text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <option value="ES" className="bg-[#111120] text-white">
                    España (ES)
                  </option>
                  <option value="MX" className="bg-[#111120] text-white">
                    México (MX)
                  </option>
                  <option value="LATAM" className="bg-[#111120] text-white">
                    LATAM / Global
                  </option>
                </select>

                <button
                  type="button"
                  disabled={!selectedSeries || serpApiSyncing}
                  onClick={() => void handleSyncSerpApiCurrent()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${serpApiSyncing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {serpApiSyncing ? 'Buscando en SerpApi...' : 'Buscar con SerpApi'}
                  </span>
                </button>
              </div>
            </div>

            {showSerpApiGuide && (
              <div className="mt-3 space-y-2 rounded-lg border border-white/10 bg-[#111120] p-3 text-[11px] leading-relaxed text-gray-300">
                <p className="font-semibold text-white">
                  Activar SerpApi + actualización automática en Supabase:
                </p>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>
                    En <strong>Supabase → Edge Functions → Secrets</strong> añade{' '}
                    <code className="text-violet-200">PRICE_API_KEY</code> con tu clave gratuita de{' '}
                    <strong>serpapi.com</strong> (y opcionalmente{' '}
                    <code className="text-violet-200">CRON_SECRET</code>).
                  </li>
                  <li>
                    Despliega la función{' '}
                    <code className="text-violet-200">update-manga-prices</code> (carpeta{' '}
                    <code className="text-violet-200">supabase/functions/update-manga-prices</code>).
                  </li>
                  <li>
                    Para que corra solo: en <strong>Supabase → Integrations → Cron</strong> programa
                    una llamada <code className="text-emerald-200">POST</code> a{' '}
                    <code className="text-emerald-200">/functions/v1/update-manga-prices</code> con{' '}
                    <code className="text-emerald-200">{'{"mode":"batch_all","limit":20}'}</code>.
                  </li>
                </ol>
              </div>
            )}
          </div>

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
