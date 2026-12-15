interface AnimatedCountdownDigitProps {
  value: string;
  label: string;
  isLive?: boolean;
  viewportFit?: boolean;
  testId?: string;
}

/**
 * Glassmorphic metallic countdown card with smooth rolling transition on digit update.
 * Uses CSS `key={value}` flip/roll transition automatically respecting `prefers-reduced-motion`.
 */
export function AnimatedCountdownDigit({
  value,
  label,
  isLive = false,
  viewportFit = false,
  testId,
}: AnimatedCountdownDigitProps) {
  return (
    <div
      className={`group relative flex h-full min-w-0 flex-col items-center justify-center overflow-hidden border backdrop-blur-md transition-colors duration-200 ${
        viewportFit
          ? 'nx-cs-card rounded-[clamp(12px,1.6vw,20px)] px-2 py-[clamp(12px,2.4dvh,30px)] sm:px-5'
          : 'rounded-2xl px-3 py-5 sm:py-6'
      } ${
        isLive
          ? 'border-gold-champagne/55 bg-charcoal/85 shadow-[inset_0_1px_0_rgba(215,189,138,0.22),0_0_24px_-16px_rgba(215,189,138,0.35)]'
          : 'border-gold/38 bg-charcoal/80 shadow-[inset_0_1px_0_rgba(215,189,138,0.14),0_16px_32px_-18px_rgba(0,0,0,0.86)]'
      }`}
    >
      {/* Subtle metallic glass top hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-gold-champagne/55 to-transparent"
      />

      <div
        className={`relative flex items-center justify-center ${
          viewportFit
            ? 'nx-cs-card-value-wrap min-h-[clamp(1.85rem,5.6dvh,4.1rem)]'
            : 'min-h-[2.6rem] sm:min-h-[3.2rem]'
        }`}
      >
        <span
          key={value}
          data-testid={testId}
          className={`nx-digit-roll inline-block font-mono font-bold tracking-tight tabular-nums ${
            viewportFit
              ? 'nx-cs-card-value text-[clamp(1.75rem,min(5.4vw,5.6dvh),4rem)] leading-none'
              : 'text-3xl sm:text-5xl'
          } ${isLive ? 'text-gold-champagne' : 'text-warm-white'}`}
        >
          {value}
        </span>
      </div>

      <span
        className={`font-mono font-semibold text-gold uppercase ${
          viewportFit
            ? 'nx-cs-card-label mt-[clamp(6px,0.95dvh,11px)] text-[clamp(0.6rem,min(1.5vw,1.4dvh),0.84rem)] tracking-[clamp(0.1em,0.22vw,0.2em)]'
            : 'mt-2 text-[10px] tracking-[0.2em] sm:text-[11px]'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
export default AnimatedCountdownDigit;
