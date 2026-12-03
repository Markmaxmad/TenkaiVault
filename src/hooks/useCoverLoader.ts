import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appendImageProxyFallbacks } from '../services/coverService';

export type CoverLoadPhase = 'placeholder' | 'blur' | 'loaded' | 'error';

export interface UseCoverLoaderOptions {
  urls: Array<string | null | undefined>;
  externalLoading?: boolean;
  minWidth?: number;
  minHeight?: number;
  blurDurationMs?: number;
  disableProxyFallback?: boolean;
  stallTimeoutMs?: number;
}

export interface UseCoverLoaderResult {
  activeSrc: string | null;
  candidateChain: string[];
  attemptIndex: number;
  phase: CoverLoadPhase;
  isLoading: boolean;
  isBlurred: boolean;
  isLoaded: boolean;
  hasError: boolean;
  imgRef: React.RefObject<HTMLImageElement | null>;
  handleLoad: (event?: React.SyntheticEvent<HTMLImageElement>) => void;
  handleError: () => void;
  retry: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useCoverLoader({
  urls,
  externalLoading = false,
  minWidth = 80,
  minHeight = 80,
  blurDurationMs = 150,
  disableProxyFallback = false,
  stallTimeoutMs = 0,
}: UseCoverLoaderOptions): UseCoverLoaderResult {
  const urlsSignature = urls
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean)
    .join('||');

  const candidateChain = useMemo(() => {
    const clean = urlsSignature ? urlsSignature.split('||') : [];
    if (clean.length === 0) return [];
    if (disableProxyFallback) return Array.from(new Set(clean));
    return appendImageProxyFallbacks(clean);
  }, [urlsSignature, disableProxyFallback]);

  const rawPrimaryUrl = typeof urls[0] === 'string' ? urls[0].trim() : '';
  const chainKey = candidateChain.join('||');
  const [attemptIndex, setAttemptIndex] = useState(0);
  const [phase, setPhase] = useState<CoverLoadPhase>(() =>
    candidateChain.length > 0 || externalLoading ? 'placeholder' : 'error'
  );
  const imgRef = useRef<HTMLImageElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const loadedSrcRef = useRef<string | null>(null);
  const prevPrimaryUrlRef = useRef<string>(rawPrimaryUrl);
  const attemptRef = useRef(0);
  attemptRef.current = attemptIndex;

  const clearBlurTimer = useCallback(() => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  }, []);

  // Solo evita reiniciar si el src principal es exactamente el mismo y ya cargó correctamente;
  // al cambiar de tomo o portada principal siempre reinicia al intento 0.
  useEffect(() => {
    clearBlurTimer();
    const prevLoaded = loadedSrcRef.current;
    const samePrimary =
      rawPrimaryUrl !== '' &&
      prevPrimaryUrlRef.current === rawPrimaryUrl &&
      Boolean(prevLoaded && candidateChain.includes(prevLoaded));

    prevPrimaryUrlRef.current = rawPrimaryUrl;

    if (samePrimary && prevLoaded) {
      const existingIdx = candidateChain.indexOf(prevLoaded);
      attemptRef.current = existingIdx;
      setAttemptIndex(existingIdx);
      setPhase('loaded');
      return;
    }
    loadedSrcRef.current = null;
    attemptRef.current = 0;
    setAttemptIndex(0);
    setPhase(candidateChain.length > 0 || externalLoading ? 'placeholder' : 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chainKey, rawPrimaryUrl, clearBlurTimer]);

  useEffect(() => {
    if (candidateChain.length > 0) {
      if (phase === 'error' && externalLoading) {
        setPhase('placeholder');
      }
      return;
    }
    clearBlurTimer();
    loadedSrcRef.current = null;
    setPhase(externalLoading ? 'placeholder' : 'error');
  }, [candidateChain.length, externalLoading, phase, clearBlurTimer]);

  useEffect(() => () => clearBlurTimer(), [clearBlurTimer]);

  const activeSrc =
    phase === 'error' ? null : candidateChain[attemptIndex] ?? null;

  const advanceOrFail = useCallback(() => {
    clearBlurTimer();
    loadedSrcRef.current = null;
    const nextIdx = attemptRef.current + 1;
    if (nextIdx < candidateChain.length) {
      attemptRef.current = nextIdx;
      setAttemptIndex(nextIdx);
      setPhase('placeholder');
    } else {
      setPhase(externalLoading ? 'placeholder' : 'error');
    }
  }, [candidateChain.length, externalLoading, clearBlurTimer]);

  const promoteToBlurThenLoaded = useCallback(
    (resolvedUrl: string | null) => {
      clearBlurTimer();
      loadedSrcRef.current = resolvedUrl;
      if (prefersReducedMotion() || blurDurationMs <= 0) {
        setPhase('loaded');
        return;
      }
      setPhase('blur');
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        setPhase('loaded');
      }, blurDurationMs);
    },
    [blurDurationMs, clearBlurTimer]
  );

  const validateAndRevealImage = useCallback(
    (imgEl: HTMLImageElement | null) => {
      if (!imgEl) {
        promoteToBlurThenLoaded(activeSrc);
        return;
      }
      const { naturalWidth, naturalHeight } = imgEl;
      if (naturalWidth < minWidth || naturalHeight < minHeight) {
        advanceOrFail();
        return;
      }
      promoteToBlurThenLoaded(activeSrc);
    },
    [minWidth, minHeight, activeSrc, advanceOrFail, promoteToBlurThenLoaded]
  );

  // Rescata imágenes ya cacheadas en memoria antes de que React enlace onLoad
  useEffect(() => {
    if (!activeSrc || phase !== 'placeholder') return;
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      validateAndRevealImage(imgEl);
    }
  }, [activeSrc, attemptIndex, phase, validateAndRevealImage]);

  // Timeout de seguridad solo para imágenes eager (evita que CDN colgados bloqueen la vista)
  useEffect(() => {
    if (!activeSrc || phase !== 'placeholder' || stallTimeoutMs <= 0) return;
    const timer = window.setTimeout(() => {
      advanceOrFail();
    }, stallTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [activeSrc, attemptIndex, phase, stallTimeoutMs, advanceOrFail]);

  const handleLoad = useCallback(
    (event?: React.SyntheticEvent<HTMLImageElement>) => {
      validateAndRevealImage(event?.currentTarget ?? imgRef.current);
    },
    [validateAndRevealImage]
  );

  const handleError = useCallback(() => {
    advanceOrFail();
  }, [advanceOrFail]);

  const retry = useCallback(() => {
    clearBlurTimer();
    loadedSrcRef.current = null;
    attemptRef.current = 0;
    setAttemptIndex(0);
    setPhase(candidateChain.length > 0 || externalLoading ? 'placeholder' : 'error');
  }, [candidateChain.length, externalLoading, clearBlurTimer]);

  return {
    activeSrc,
    candidateChain,
    attemptIndex,
    phase,
    isLoading: phase === 'placeholder' || phase === 'blur',
    isBlurred: phase === 'blur',
    isLoaded: phase === 'loaded',
    hasError: phase === 'error',
    imgRef,
    handleLoad,
    handleError,
    retry,
  };
}
