import {useId} from 'react';

export type BrandLogoVariant = 'horizontal' | 'stacked' | 'symbol';
export type BrandLogoTone =
  | 'primary'
  | 'monochrome-white'
  | 'gold-dark'
  | 'dark-light';
export type BrandLogoSize = 'nav' | 'footer' | 'md' | 'showcase';

/**
 * Official Concept 2 – Royal Geometric Mountain Logo System.
 *
 * Supports all 6 official brand variations cleanly via vector SVG geometry:
 * 1. Primary Horizontal (`variant="horizontal"`, `tone="primary"`)
 * 2. Stacked (`variant="stacked"`, `tone="primary"`)
 * 3. Symbol-Only (`variant="symbol"`)
 * 4. Monochrome White (`tone="monochrome-white"`)
 * 5. Gold for Dark Backgrounds (`tone="gold-dark"`)
 * 6. Dark for Light Backgrounds (`tone="dark-light"`)
 *
 * Optional drop-in overrides: if master raster/vector files are later placed under
 * `/public/assets/brand/`, set their paths below to override the inline vector mark.
 */
export const OFFICIAL_CONCEPT2_ASSETS: Record<
  'horizontal' | 'stacked' | 'symbol' | 'monochromeWhite' | 'goldDark' | 'darkLight',
  string
> = {
  horizontal: '',
  stacked: '',
  symbol: '',
  monochromeWhite: '',
  goldDark: '',
  darkLight: '',
};

interface BrandSymbolProps {
  tone?: BrandLogoTone;
  className?: string;
}

/**
 * Concept 2 – Royal Geometric Mountain vector emblem:
 * Layered angular architectural twin shoulder peaks flanking a central crown peak
 * with dimensional metallic champagne-gold and warm-white geometric planes.
 */
export function BrandSymbol({
  tone = 'primary',
  className = 'h-9 w-auto',
}: BrandSymbolProps) {
  const uid = useId().replace(/:/g, '');
  const gradBrightId = `nx-c2-bright-${uid}`;
  const gradDeepId = `nx-c2-deep-${uid}`;
  const gradWhiteId = `nx-c2-white-${uid}`;

  const isMonochromeWhite = tone === 'monochrome-white';
  const isGoldDark = tone === 'gold-dark';
  const isDarkLight = tone === 'dark-light';

  const leftShoulderFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#1B1C1B'
      : `url(#${gradDeepId})`;

  const leftInnerBevelFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#B8955A'
      : `url(#${gradBrightId})`;

  const rightInnerBevelFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#333330'
      : `url(#${gradBrightId})`;

  const rightShoulderFill = isMonochromeWhite
    ? '#F5F3EF'
    : isGoldDark
      ? `url(#${gradDeepId})`
      : isDarkLight
        ? '#080909'
        : `url(#${gradWhiteId})`;

  const centerLeftFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#B8955A'
      : `url(#${gradBrightId})`;

  const centerRightFill = isMonochromeWhite
    ? '#F5F3EF'
    : isGoldDark
      ? `url(#${gradDeepId})`
      : isDarkLight
        ? '#121313'
        : `url(#${gradWhiteId})`;

  const innerCutoutFill = isDarkLight ? '#F5F3EF' : '#080909';
  const innerRidgeFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#B8955A'
      : `url(#${gradDeepId})`;

  const plinthFill = isMonochromeWhite
    ? '#F5F3EF'
    : isDarkLight
      ? '#080909'
      : `url(#${gradBrightId})`;

  return (
    <svg
      viewBox="0 0 64 54"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradBrightId}
          x1="8"
          y1="4"
          x2="54"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#EFE0BE" />
          <stop offset="48%" stopColor="#D7BD8A" />
          <stop offset="100%" stopColor="#B8955A" />
        </linearGradient>
        <linearGradient
          id={gradDeepId}
          x1="4"
          y1="20"
          x2="42"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#C4A063" />
          <stop offset="100%" stopColor="#8A6C39" />
        </linearGradient>
        <linearGradient
          id={gradWhiteId}
          x1="32"
          y1="4"
          x2="56"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#F5F3EF" />
          <stop offset="100%" stopColor="#D6D0C5" />
        </linearGradient>
      </defs>

      {/* Left Flanking Royal Shoulder Peak */}
      <polygon
        points="4,43 14.5,19 21,32.5 12.5,43"
        fill={leftShoulderFill}
        fillOpacity={isMonochromeWhite ? 0.62 : 1}
      />
      <polygon
        points="14.5,19 24.5,38 19.5,43 15.2,33.5"
        fill={leftInnerBevelFill}
        fillOpacity={isMonochromeWhite ? 0.84 : 1}
      />

      {/* Right Flanking Royal Shoulder Peak */}
      <polygon
        points="49.5,19 39.5,38 44.5,43 48.8,33.5"
        fill={rightInnerBevelFill}
        fillOpacity={isMonochromeWhite ? 0.72 : 1}
      />
      <polygon
        points="60,43 49.5,19 43,32.5 51.5,43"
        fill={rightShoulderFill}
        fillOpacity={isMonochromeWhite ? 0.9 : isGoldDark ? 0.92 : 0.94}
      />

      {/* Central Royal Crown Peak — Left Metallic Gold Plane & Right Architectural Plane */}
      <polygon
        points="32,3 17.5,43 27.5,34.5 32,20"
        fill={centerLeftFill}
        fillOpacity={isMonochromeWhite ? 1 : 1}
      />
      <polygon
        points="32,3 32,20 37,34 46.5,43"
        fill={centerRightFill}
        fillOpacity={isMonochromeWhite ? 0.86 : 1}
      />

      {/* Inner Precision Cutout & Layered Fold */}
      <polygon
        points="23.5,43 32,24 40.5,43 36,43 32,33.5 28,43"
        fill={innerCutoutFill}
      />
      <polygon
        points="28,43 32,33.5 36,43"
        fill={innerRidgeFill}
        fillOpacity={isMonochromeWhite ? 0.52 : 0.85}
      />

      {/* Tapered Architectural Base Plinth */}
      <polygon
        points="9,48.5 32,45.8 55,48.5 32,50.4"
        fill={plinthFill}
        fillOpacity={isMonochromeWhite ? 0.88 : 1}
      />
    </svg>
  );
}

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  tone?: BrandLogoTone;
  size?: BrandLogoSize;
  showSubline?: boolean;
  responsiveMobileSymbol?: boolean;
  logoSrc?: string;
  alt?: string;
  className?: string;
}

function getAssetOverride(
  variant: BrandLogoVariant,
  tone: BrandLogoTone,
  explicitSrc?: string
): string {
  if (explicitSrc && explicitSrc.trim()) return explicitSrc.trim();
  if (tone === 'monochrome-white' && OFFICIAL_CONCEPT2_ASSETS.monochromeWhite) {
    return OFFICIAL_CONCEPT2_ASSETS.monochromeWhite;
  }
  if (tone === 'gold-dark' && OFFICIAL_CONCEPT2_ASSETS.goldDark) {
    return OFFICIAL_CONCEPT2_ASSETS.goldDark;
  }
  if (tone === 'dark-light' && OFFICIAL_CONCEPT2_ASSETS.darkLight) {
    return OFFICIAL_CONCEPT2_ASSETS.darkLight;
  }
  return OFFICIAL_CONCEPT2_ASSETS[variant] || '';
}

export function BrandLogo({
  variant = 'horizontal',
  tone = 'primary',
  size = 'nav',
  showSubline = false,
  responsiveMobileSymbol = false,
  logoSrc,
  alt = 'Nexora Labs Creation — Concept 2 Royal Geometric Mountain Logo',
  className = '',
}: BrandLogoProps) {
  const assetUrl = getAssetOverride(variant, tone, logoSrc);

  const primaryTextClass =
    tone === 'dark-light'
      ? 'text-[#080909]'
      : tone === 'gold-dark'
        ? 'text-gold-champagne'
        : 'text-warm-white';

  const subTextClass =
    tone === 'monochrome-white'
      ? 'text-warm-white/75'
      : tone === 'dark-light'
        ? 'text-[#B8955A]'
        : 'text-gold';

  const symbolSizing =
    size === 'nav'
      ? 'h-8 w-auto'
      : size === 'footer'
        ? 'h-10 w-auto'
        : size === 'showcase'
          ? 'h-12 w-auto'
          : 'h-9 w-auto';

  const wordmarkSizing =
    size === 'nav'
      ? 'text-sm sm:text-base'
      : size === 'footer'
        ? 'text-lg'
        : size === 'showcase'
          ? 'text-xl sm:text-2xl'
          : 'text-base';

  if (assetUrl) {
    return (
      <span
        data-brand-concept="concept-2-royal-geometric-mountain"
        data-brand-variant={variant}
        data-brand-tone={tone}
        className={`inline-flex items-center whitespace-nowrap shrink-0 ${className}`}
      >
        <img
          src={assetUrl}
          alt={alt}
          decoding="async"
          className={`${symbolSizing} max-w-[230px] object-contain`}
        />
      </span>
    );
  }

  if (variant === 'symbol') {
    return (
      <span
        data-brand-concept="concept-2-royal-geometric-mountain"
        data-brand-variant="symbol"
        data-brand-tone={tone}
        role="img"
        aria-label={alt}
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
      >
        <BrandSymbol tone={tone} className={symbolSizing} />
      </span>
    );
  }

  if (variant === 'stacked') {
    return (
      <span
        data-brand-concept="concept-2-royal-geometric-mountain"
        data-brand-variant="stacked"
        data-brand-tone={tone}
        className={`inline-flex flex-col items-center text-center shrink-0 ${className}`}
      >
        <BrandSymbol tone={tone} className={symbolSizing} />
        <span
          className={`mt-2.5 font-display font-bold tracking-[0.06em] uppercase whitespace-nowrap ${wordmarkSizing} ${primaryTextClass}`}
        >
          Nexora Labs
        </span>
        <span
          className={`mt-0.5 font-mono text-[10px] font-medium tracking-[0.26em] uppercase whitespace-nowrap ${subTextClass}`}
        >
          Creation
        </span>
        {showSubline && (
          <span
            className={`mt-2 text-[11px] font-medium tracking-wider ${subTextClass}`}
          >
            Design. Develop. Deliver.
          </span>
        )}
      </span>
    );
  }

  // Horizontal Primary Lockup (optionally collapses to compact symbol on narrow mobile viewports)
  return (
    <span
      data-brand-concept="concept-2-royal-geometric-mountain"
      data-brand-variant="horizontal"
      data-brand-tone={tone}
      className={`inline-flex items-center gap-3 whitespace-nowrap shrink-0 ${className}`}
    >
      <BrandSymbol
        tone={tone}
        className={`${symbolSizing} shrink-0 transition-transform duration-200 group-hover:scale-[1.03]`}
      />
      <span
        className={`${responsiveMobileSymbol ? 'hidden sm:inline-flex' : 'inline-flex'} flex-col leading-none`}
      >
        <span
          className={`font-display font-bold tracking-[0.04em] uppercase transition-colors duration-150 group-hover:text-gold-champagne ${wordmarkSizing} ${primaryTextClass}`}
        >
          Nexora Labs
        </span>
        <span
          className={`mt-1 font-mono text-[9.5px] font-medium tracking-[0.28em] uppercase ${subTextClass}`}
        >
          Creation
        </span>
      </span>
    </span>
  );
}
