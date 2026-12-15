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
          ? 'rounded-xl sm:rounded-2xl px-1.5 py-[clamp(9px,1.5dvh,18px)] sm:px-3'
          : 'rounded-2xl px-3 py-5 sm:py-6'
      } ${
        isLive
          ? 'border-gold-champagne/55 bg-charcoal/85 shadow-[inset_0_1px_0_rgba(215,189,138,0.22),0_0_24px_-16px_rgba(215,189,138,0.35)]'
          : 'border-gold/35 bg-charcoal/75 shadow-[inset_0_1px_0_rgba(215,189,138,0.12),0_12px_24px_-16px_rgba(0,0,0,0.82)]'
      }`}
    >
      {/* Subtle metallic glass top hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-gold-champagne/50 to-transparent"
      />

      <div
        className={`relative flex items-center justify-center ${
          viewportFit
            ? 'min-h-[clamp(1.45rem,4.1dvh,2.85rem)]'
            : 'min-h-[2.6rem] sm:min-h-[3.2rem]'
        }`}
      >
        <span
          key={value}
          data-testid={testId}
          className={`nx-digit-roll inline-block font-mono font-bold tracking-tight tabular-nums ${
            viewportFit
              ? 'text-[clamp(1.18rem,min(4.4vw,4.1dvh),2.8rem)] leading-none'
              : 'text-3xl sm:text-5xl'
          } ${isLive ? 'text-gold-champagne' : 'text-warm-white'}`}
        >
          {value}
        </span>
      </div>

      <span
        className={`font-mono font-semibold text-gold uppercase ${
          viewportFit
            ? 'mt-1.5 text-[clamp(0.5rem,1.35vw,0.66rem)] tracking-[0.08em] sm:tracking-[0.18em]'
            : 'mt-2 text-[10px] tracking-[0.2em] sm:text-[11px]'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
export default AnimatedCountdownDigit;
