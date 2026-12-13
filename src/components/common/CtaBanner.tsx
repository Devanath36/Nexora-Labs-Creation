import {ArrowRight} from 'lucide-react';
import type {PageRoute} from '../../types/studio';
import {AmbientBackground} from './AmbientBackground';

interface CtaBannerProps {
  kicker?: string;
  title: string;
  description: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  onPrimaryClick: () => void;
  onSecondaryClick?: () => void;
  onNavigate?: (page: PageRoute) => void;
}

export function CtaBanner({
  kicker = 'Start Your Project',
  title,
  description,
  primaryLabel = 'Start a Project Enquiry',
  secondaryLabel = 'View Pricing Estimates',
  onPrimaryClick,
  onSecondaryClick,
}: CtaBannerProps) {
  return (
    <section className="bg-obsidian py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-gold/35 bg-gradient-to-br from-graphite via-charcoal to-obsidian px-6 py-12 text-warm-white sm:px-12 sm:py-16">
          <AmbientBackground
            variant="subtle"
            showGeometric={false}
            className="opacity-85"
          />

          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-gold">
                {kicker}
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-4xl">
                {title}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-soft-grey sm:text-lg">
                {description}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center shrink-0">
              <button
                type="button"
                onClick={onPrimaryClick}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-6 py-3 text-sm font-semibold text-obsidian transition-all duration-150 hover:-translate-y-0.5 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{primaryLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {onSecondaryClick && (
                <button
                  type="button"
                  onClick={onSecondaryClick}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gold bg-transparent px-6 py-3 text-sm font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {secondaryLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
