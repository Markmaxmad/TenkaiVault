import { useEffect, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { BookCheck, Globe2, ShieldCheck, Sparkles } from 'lucide-react';

interface StatItemProps {
  icon: React.ReactNode;
  target: number;
  prefix?: string;
  suffix?: string;
  label: string;
  detail: string;
  delay: number;
}

function AnimatedCounter({
  target,
  prefix = '',
  suffix = '',
  inView,
}: {
  target: number;
  prefix?: string;
  suffix?: string;
  inView: boolean;
}) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!inView) return;
    let rafId = 0;
    const duration = 1100;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [inView, target]);

  return (
    <span className="font-mono-nums text-2xl font-bold text-white sm:text-3xl">
      {prefix}
      {value.toLocaleString('es-ES')}
      {suffix}
    </span>
  );
}

function StatCard({
  icon,
  target,
  prefix,
  suffix,
  label,
  detail,
  delay,
  inView,
}: StatItemProps & { inView: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
      transition={{ duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-md sm:p-5"
    >
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/25 bg-[#7C3AED]/15 text-violet-300 sm:h-10 sm:w-10">
          {icon}
        </div>
        <AnimatedCounter target={target} prefix={prefix} suffix={suffix} inView={inView} />
      </div>
      <div className="mt-3 sm:mt-4">
        <p className="text-xs font-semibold leading-snug text-white sm:text-sm">{label}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-[#9CA3AF] sm:text-xs">{detail}</p>
      </div>
    </motion.div>
  );
}

export function StatsBar() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-60px' });

  return (
    <section
      aria-label="Estadísticas de Tenkai Vault"
      className="mx-auto max-w-7xl px-4 pb-6 sm:px-6 lg:px-8"
    >
      <div ref={ref} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={<BookCheck className="h-5 w-5" />}
          target={1200}
          prefix="+"
          label="Tomos rastreados"
          detail="Deportes, Shonen, Comedia romántica y Seinen"
          delay={0}
          inView={inView}
        />
        <StatCard
          icon={<Globe2 className="h-5 w-5" />}
          target={3}
          label="Regiones con precios locales"
          detail="España (€), México (MXN) y Latam (USD)"
          delay={0.08}
          inView={inView}
        />
        <StatCard
          icon={<ShieldCheck className="h-5 w-5" />}
          target={100}
          suffix="%"
          label="Tiendas oficiales verificadas"
          detail="Ediciones originales de Planeta, Ivrea, Norma y Panini"
          delay={0.16}
          inView={inView}
        />
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
          transition={{ duration: 0.45, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col justify-between rounded-2xl border border-violet-400/25 bg-[#7C3AED]/10 p-3.5 backdrop-blur-md sm:p-5"
        >
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/35 bg-[#7C3AED]/25 text-violet-200 sm:h-10 sm:w-10">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="font-display text-2xl font-extrabold uppercase tracking-wide text-white sm:text-3xl">
              Google
            </span>
          </div>
          <div className="mt-3 sm:mt-4">
            <p className="text-xs font-semibold leading-snug text-white sm:text-sm">
              Alertas con tecnología Google
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-violet-200/80 sm:text-xs">
              Búsqueda en vivo con Google Search Grounding
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
