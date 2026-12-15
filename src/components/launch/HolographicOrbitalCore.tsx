import {BrandSymbol} from '../common/BrandLogo';

interface HolographicOrbitalCoreProps {
  compact?: boolean;
  viewportFit?: boolean;
  className?: string;
}

/**
 * Tilted 3D holographic orbital visualization framing the central Nexora Labs
 * Royal Geometric Mountain mark with orbiting nodes and precision connecting arcs.
 */
export function HolographicOrbitalCore({
  compact = false,
  viewportFit = false,
  className = '',
}: HolographicOrbitalCoreProps) {
  const sizeClass = viewportFit
    ? 'h-[clamp(64px,10.8dvh,112px)] w-[clamp(64px,10.8dvh,112px)]'
    : compact
      ? 'h-32 w-32 sm:h-36 sm:w-36'
      : 'h-36 w-36 sm:h-44 sm:w-44';

  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto flex items-center justify-center ${viewportFit ? 'nx-cs-orbital' : ''} ${sizeClass} ${className}`}
      style={{perspective: '760px'}}
    >
      {/* Ambient radial gold core halo */}
      <div
        className="absolute inset-3 rounded-full blur-lg"
        style={{
          background:
            'radial-gradient(circle, rgba(215, 189, 138, 0.16) 0%, rgba(184, 149, 90, 0.06) 50%, transparent 75%)',
        }}
      />

      {/* Outer tilted orbital ring */}
      <div className="nx-orbit-slow absolute inset-0 rounded-full border border-gold/35">
        <span className="absolute -top-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-gold-champagne shadow-[0_0_8px_rgba(215,189,138,0.8)]" />
        <span className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-gold/75" />
      </div>

      {/* Counter-rotating secondary orbital plane */}
      <div className="nx-orbit-reverse absolute inset-2.5 rounded-full border border-dashed border-gold-champagne/30">
        <span className="absolute top-1/2 -left-1 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-gold-champagne" />
        <span className="absolute top-1/2 -right-1 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-gold" />
      </div>

      {/* Precision vector HUD reticle */}
      <svg
        viewBox="0 0 180 180"
        className="nx-spin-very-slow absolute inset-1.5 h-[calc(100%-12px)] w-[calc(100%-12px)] opacity-65"
        fill="none"
      >
        <circle
          cx="90"
          cy="90"
          r="72"
          stroke="#B8955A"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <line
          x1="90"
          y1="8"
          x2="90"
          y2="24"
          stroke="#D7BD8A"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <line
          x1="90"
          y1="156"
          x2="90"
          y2="172"
          stroke="#D7BD8A"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <line
          x1="8"
          y1="90"
          x2="24"
          y2="90"
          stroke="#D7BD8A"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <line
          x1="156"
          y1="90"
          x2="172"
          y2="90"
          stroke="#D7BD8A"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
      </svg>

      {/* Central Nexora emblem inside dark glass medallion */}
      <div
        className={`relative z-10 flex items-center justify-center rounded-2xl border border-gold/50 bg-obsidian/94 shadow-[inset_0_1px_0_rgba(215,189,138,0.24),0_0_22px_rgba(184,149,90,0.24)] ${
          viewportFit
            ? 'nx-cs-medallion h-[clamp(38px,6.2dvh,64px)] w-[clamp(38px,6.2dvh,64px)] rounded-[15px]'
            : 'h-16 w-16 sm:h-20 sm:w-20'
        }`}
      >
        <BrandSymbol
          tone="primary"
          className={
            viewportFit
              ? 'nx-cs-medallion-symbol h-[clamp(22px,3.6dvh,36px)] w-auto'
              : compact
                ? 'h-9 w-auto sm:h-10'
                : 'h-10 w-auto sm:h-11'
          }
        />
      </div>
    </div>
  );
}
export default HolographicOrbitalCore;
