import {motion, useReducedMotion} from 'motion/react';

interface SectionHeaderProps {
  kicker?: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
  tone?: 'dark' | 'light';
}

export function SectionHeader({
  kicker,
  title,
  description,
  align = 'left',
}: SectionHeaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const alignmentClasses =
    align === 'center' ? 'mx-auto text-center max-w-2xl' : 'max-w-2xl';

  return (
    <motion.div
      initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
      whileInView={{opacity: 1, y: 0}}
      viewport={{once: true, amount: 0.25}}
      transition={{duration: 0.4, ease: [0.16, 1, 0.3, 1]}}
      className={alignmentClasses}
    >
      {kicker && (
        <p className="text-xs font-semibold tracking-wide text-gold">
          {kicker}
        </p>
      )}
      <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-4xl">
        {title}
      </h2>
      {description && (
        <p className="mt-3 text-base leading-relaxed text-soft-grey sm:text-lg">
          {description}
        </p>
      )}
    </motion.div>
  );
}
