import { useCallback, useRef } from 'react';

interface Subtle3DTiltOptions {
  maxTiltDeg?: number;
  scale?: number;
  liftPx?: number;
  perspectivePx?: number;
}

/**
 * Hook ligero para aplicar inclinación 3D sutil y brillo especular
 * siguiendo el puntero sin provocar re-renders en cada frame.
 */
export function useSubtle3DTilt({
  maxTiltDeg = 6,
  scale = 1.04,
  liftPx = 6,
  perspectivePx = 900,
}: Subtle3DTiltOptions = {}) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);

  const isDisabled = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch' || isDisabled()) return;
      const el = surfaceRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
      const py = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1);

      const rotateY = (px - 0.5) * 2 * maxTiltDeg;
      const rotateX = (0.5 - py) * 2 * maxTiltDeg;

      el.style.transition = 'transform 75ms linear, box-shadow 220ms cubic-bezier(0.16, 1, 0.3, 1)';
      el.style.transform = `perspective(${perspectivePx}px) translate3d(0, -${liftPx}px, 0) rotateX(${rotateX.toFixed(
        2
      )}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(${scale}, ${scale}, 1)`;

      if (glareRef.current) {
        glareRef.current.style.opacity = '1';
        glareRef.current.style.background = `radial-gradient(circle at ${(px * 100).toFixed(
          1
        )}% ${(py * 100).toFixed(
          1
        )}%, rgba(255,255,255,0.22) 0%, rgba(167,139,250,0.09) 36%, transparent 72%)`;
      }
    },
    [liftPx, maxTiltDeg, perspectivePx, scale]
  );

  const handlePointerLeave = useCallback(() => {
    const el = surfaceRef.current;
    if (el) {
      el.style.transition =
        'transform 360ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 300ms cubic-bezier(0.16, 1, 0.3, 1)';
      el.style.transform = `perspective(${perspectivePx}px) translate3d(0, 0, 0) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)`;
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = '0';
    }
  }, [perspectivePx]);

  return {
    surfaceRef,
    glareRef,
    tiltHandlers: {
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
      onPointerCancel: handlePointerLeave,
    },
  };
}
