import { useState } from 'react';
import { StoreDefinition } from '../data/stores';

interface StoreLogoProps {
  store: Pick<StoreDefinition, 'id' | 'name' | 'domain' | 'brandBgClass'>;
  className?: string;
}

/**
 * Logo de tienda con tres niveles de respaldo y dimensiones fijas (40x40)
 * para evitar desplazamientos de diseño (CLS).
 * 1) Logo local en ./assets/stores/{id}.png
 * 2) Favicon de Google (64px)
 * 3) Círculo con la inicial de la tienda y color de marca
 */
export function StoreLogo({ store, className = '' }: StoreLogoProps) {
  const [tier, setTier] = useState<1 | 2 | 3>(1);

  const initial = (store.name || 'T').trim().charAt(0).toUpperCase() || 'T';
  const localSrc = `./assets/stores/${store.id}.png`;
  const faviconSrc = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
    store.domain
  )}&sz=64`;

  if (tier === 3) {
    return (
      <div
        role="img"
        aria-label={store.name}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 text-sm font-extrabold text-white shadow-inner ${store.brandBgClass} ${className}`}
      >
        <span aria-hidden="true">{initial}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/95 p-1 ${className}`}
    >
      <img
        src={tier === 1 ? localSrc : faviconSrc}
        alt={store.name}
        width={40}
        height={40}
        loading="lazy"
        decoding="async"
        onError={() => {
          setTier((prev) => (prev === 1 ? 2 : 3));
        }}
        className="h-full w-full rounded-full object-contain"
      />
    </div>
  );
}
