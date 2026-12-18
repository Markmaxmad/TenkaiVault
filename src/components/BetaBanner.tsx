export function BetaBanner() {
  return (
    <div
      role="region"
      aria-label="Aviso de fase beta"
      className="fixed inset-x-0 top-0 z-[55] flex h-7 items-center justify-center gap-1.5 border-b border-violet-300/25 bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#6D28D9] px-2.5 text-center text-[10.5px] font-semibold tracking-wide text-white shadow-[0_2px_10px_rgba(124,58,237,0.35)] whitespace-nowrap min-[375px]:gap-2 min-[375px]:text-[11px] sm:text-xs"
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/95"
      />
      <span>Fase Beta</span>
      <span aria-hidden="true" className="text-violet-200/80">
        ·
      </span>
      <span className="truncate font-medium text-violet-100">
        Plataforma en desarrollo
      </span>
    </div>
  );
}
