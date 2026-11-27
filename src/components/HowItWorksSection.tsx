import { motion } from 'motion/react';
import { Cloud, Globe2, Sparkles } from 'lucide-react';

const STEPS = [
  {
    number: '01',
    icon: Globe2,
    title: 'Comparación real por país sin aduanas sorpresa',
    description:
      'Selecciona España, México o Latinoamérica para ver solo tiendas oficiales que operan en tu moneda local (€, MXN o USD) y con envío claro.',
  },
  {
    number: '02',
    icon: Sparkles,
    title: 'Búsqueda inteligente impulsada por Google',
    description:
      'Pregunta por cualquier tomo o pide recomendaciones como "mangas parecidos a Blue Lock" y obtén sinopsis, editoriales en español y precios actuales en tiempo real.',
  },
  {
    number: '03',
    icon: Cloud,
    title: 'Tu bóveda personal sincronizada en la nube',
    description:
      'Crea tu cuenta gratis en segundos para guardar tus colecciones favoritas en Mi Vault y acceder a ellas desde cualquier dispositivo.',
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="como-funciona"
      className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
    >
      <div className="mb-8 max-w-2xl sm:mb-10">
        <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
          Cómo funciona Tenkai Vault
        </p>
        <h2 className="font-display mt-1.5 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
          Diseñado para coleccionistas hispanohablantes
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
          Ahorra tiempo y dinero en cada tomo combinando precios verificados por región, búsquedas
          en vivo con Google y tu lista personal en la nube.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3 lg:gap-6">
        {STEPS.map((step, idx) => {
          const Icon = step.icon;
          return (
            <motion.div
              key={step.number}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: idx * 0.1, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -6 }}
              className="group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-md transition-colors hover:border-violet-400/45 hover:bg-white/[0.08]"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/30 bg-[#7C3AED]/20 text-violet-300 transition-transform duration-200 group-hover:scale-110">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono-nums text-xs font-bold text-violet-300/80">
                    {step.number}
                  </span>
                </div>

                <h3 className="mt-5 text-base font-bold leading-snug text-white sm:text-lg">
                  {step.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
                  {step.description}
                </p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
