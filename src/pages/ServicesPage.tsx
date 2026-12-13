import {useEffect, useState} from 'react';
import {ArrowLeft, ArrowRight, ArrowUpRight, Check} from 'lucide-react';
import {
  formatConvertedEstimate,
  PRICING_CONFIG,
} from '../config/pricingConfig';
import {SERVICES} from '../data/studioContent';
import type {UseExchangeRatesState} from '../hooks/useExchangeRates';
import type {
  NavigationOptions,
  PageRoute,
  ServiceCategory,
  ServiceItem,
} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {CtaBanner} from '../components/common/CtaBanner';
import {ScrollReveal} from '../components/common/ScrollExperience';
import {ServiceIcon} from '../components/common/ServiceIcon';
import {CurrencySelectorBar} from '../components/pricing/CurrencySelectorBar';

interface ServicesPageProps {
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
  selectedServiceId?: string;
  currencyState: UseExchangeRatesState;
}

type FilterOption = 'All' | ServiceCategory;

const FILTER_OPTIONS: FilterOption[] = [
  'All',
  'Web & Full-Stack',
  'Design & Commerce',
  'AI, Data & Cloud',
];

export function ServicesPage({
  onNavigate,
  selectedServiceId,
  currencyState,
}: ServicesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<FilterOption>('All');
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(
    () =>
      selectedServiceId
        ? (SERVICES.find((s) => s.id === selectedServiceId) ?? null)
        : null
  );

  useEffect(() => {
    if (selectedServiceId) {
      const matched = SERVICES.find((s) => s.id === selectedServiceId) ?? null;
      setSelectedService(matched);
    } else {
      setSelectedService(null);
    }
  }, [selectedServiceId]);

  const visibleServices =
    selectedCategory === 'All'
      ? SERVICES
      : SERVICES.filter((s) => s.category === selectedCategory);

  const openServiceDetails = (service: ServiceItem) => {
    setSelectedService(service);
    onNavigate('services', {serviceId: service.id});
  };

  const closeServiceDetails = () => {
    setSelectedService(null);
    onNavigate('services');
  };

  // Dedicated Service Detail View (Strictly Image-Free Architectural Layout)
  if (selectedService) {
    const currentIndex = SERVICES.findIndex((s) => s.id === selectedService.id);
    const prevService = currentIndex > 0 ? SERVICES[currentIndex - 1] : null;
    const nextService =
      currentIndex >= 0 && currentIndex < SERVICES.length - 1
        ? SERVICES[currentIndex + 1]
        : null;
    const detailPrice = formatConvertedEstimate(
      selectedService.startingPriceInr,
      currencyState.selectedCurrency,
      currencyState.snapshot
    );

    return (
      <div>
        <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-12 sm:py-16">
          <AmbientBackground variant="subtle" showGeometric={false} />

          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={closeServiceDetails}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold bg-transparent px-4 py-2 text-xs font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to All Services</span>
            </button>

            <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
              <div className="flex flex-col justify-center lg:col-span-7">
                <p className="text-xs font-semibold tracking-wide text-gold">
                  <span className="font-mono tabular-nums">
                    {selectedService.index}
                  </span>{' '}
                  · {selectedService.category}
                </p>
                <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-5xl">
                  {selectedService.title}
                </h1>
                <p className="mt-4 text-base leading-relaxed text-soft-grey sm:text-lg">
                  {selectedService.description}
                </p>

                <div className="mt-6 rounded-xl border border-border-grey bg-charcoal p-4 sm:p-5">
                  <p className="text-xs font-medium text-soft-grey">
                    {PRICING_CONFIG.startingFromLabel}
                    {detailPrice.isEstimate ? ' (Live Estimate)' : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-2xl font-bold text-gold tabular-nums">
                      {detailPrice.displayText}
                    </span>
                    {detailPrice.isEstimate && (
                      <span className="font-mono text-xs text-soft-grey tabular-nums">
                        Base INR: {detailPrice.baseInrText}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-soft-grey">
                    {PRICING_CONFIG.scopeNote}
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('contact', {
                        service: selectedService.title,
                        budget: `${selectedService.title} — ${PRICING_CONFIG.startingFromLabel} ${detailPrice.baseInrText}`,
                      })
                    }
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-6 py-3 text-sm font-semibold text-obsidian transition-all duration-150 hover:-translate-y-0.5 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Request a Quote</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gold bg-transparent px-6 py-3 text-sm font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    View All Service Pricing
                  </button>
                </div>
              </div>

              {/* Right Column: Geometric Service Specification Card */}
              <div className="lg:col-span-5">
                <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-gold/30 bg-charcoal p-6 sm:p-8">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-12 -right-12 h-44 w-44 rounded-full border border-gold/15"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-5 -right-5 h-28 w-28 rounded-full border border-gold/25"
                  />

                  <div className="relative flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-gold/45 bg-obsidian">
                      <ServiceIcon
                        serviceId={selectedService.id}
                        className="h-6 w-6 text-gold"
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      Service {selectedService.index} / 09
                    </span>
                  </div>

                  <div className="relative my-7 space-y-3 border-y border-border-grey py-5 text-xs">
                    <div>
                      <p className="font-semibold text-gold">Category</p>
                      <p className="mt-1 text-sm text-warm-white">
                        {selectedService.category}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-gold">
                        Primary Technologies
                      </p>
                      <p className="mt-1 font-mono text-xs leading-relaxed text-soft-grey">
                        {selectedService.technologies.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="relative text-xs leading-relaxed text-soft-grey">
                    <span className="font-semibold text-warm-white">
                      Best suited for:
                    </span>{' '}
                    {selectedService.idealFor}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="rounded-2xl border border-border-grey bg-graphite p-6 sm:p-8 lg:col-span-7">
                <h2 className="font-display text-xl font-bold text-warm-white">
                  Included Deliverables
                </h2>
                <ul className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {selectedService.deliverables.map((deliverable) => (
                    <li
                      key={deliverable}
                      className="flex items-start gap-2.5 text-sm text-warm-white/90"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                        aria-hidden="true"
                      />
                      <span>{deliverable}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-6 lg:col-span-5">
                <div className="rounded-2xl border border-border-grey bg-graphite p-6">
                  <h2 className="font-display text-base font-bold text-warm-white">
                    Technologies
                  </h2>
                  <p className="mt-2.5 font-mono text-xs leading-relaxed text-gold">
                    {selectedService.technologies.join(' · ')}
                  </p>
                </div>

                <div className="rounded-2xl border border-border-grey bg-graphite p-6">
                  <h2 className="font-display text-base font-bold text-warm-white">
                    Engagement Scope
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-soft-grey">
                    {selectedService.scopeNote}
                  </p>
                  <p className="mt-3 border-t border-border-grey pt-3 text-xs text-soft-grey">
                    <span className="font-semibold text-warm-white">
                      Best suited for:
                    </span>{' '}
                    {selectedService.idealFor}
                  </p>
                </div>
              </div>
            </div>

            {/* Previous / Next Service Switcher */}
            <div className="mt-10 flex flex-col gap-4 border-t border-border-grey pt-8 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {prevService && (
                  <button
                    type="button"
                    onClick={() => openServiceDetails(prevService)}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-warm-white transition-colors hover:text-gold-champagne cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {prevService.index}. {prevService.title}
                    </span>
                  </button>
                )}
              </div>

              <div>
                {nextService && (
                  <button
                    type="button"
                    onClick={() => openServiceDetails(nextService)}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-gold transition-colors hover:text-gold-champagne cursor-pointer"
                  >
                    <span>
                      {nextService.index}. {nextService.title}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <CtaBanner
          title={`Ready to scope ${selectedService.title}?`}
          description="Send us your goals and requirements to initiate a direct consultation."
          primaryLabel="Request a Quote"
          secondaryLabel="See How It Works"
          onPrimaryClick={() =>
            onNavigate('contact', {service: selectedService.title})
          }
          onSecondaryClick={() => onNavigate('how-it-works')}
        />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              Services
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              Nine specialized web, AI, and cloud engineering services.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Explore our nine approved service categories below. Open any
              service to review its deliverables, technologies, and scope, or
              request a quote directly.
            </p>
          </div>

          <div className="mt-8 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div
              role="group"
              aria-label="Filter services by category"
              className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl border border-border-grey bg-charcoal p-1"
            >
              {FILTER_OPTIONS.map((category) => {
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                      isActive
                        ? 'bg-gold text-obsidian'
                        : 'text-soft-grey hover:text-warm-white'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <CurrencySelectorBar
              selectedCurrency={currencyState.selectedCurrency}
              onSelectCurrency={currencyState.setSelectedCurrency}
              snapshot={currencyState.snapshot}
              isLoading={currencyState.isLoading}
              error={currencyState.error}
              onRefreshRates={currencyState.refreshRates}
              compact
            />
          </div>
        </div>
      </section>

      {/* 3-Column Desktop / 2-Column Tablet / 1-Column Mobile Image-Free Grid */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
            {visibleServices.map((service, idx) => {
              const priceInfo = formatConvertedEstimate(
                service.startingPriceInr,
                currencyState.selectedCurrency,
                currencyState.snapshot
              );
              return (
                <ScrollReveal key={service.id} delay={Math.min(idx * 0.04, 0.2)}>
                  <article className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border-grey bg-graphite p-6 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-gold/75 hover:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)]">
                    {/* Animated Top Gold Border Accent */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-gold transition-transform duration-300 ease-out group-hover:scale-x-100"
                    />

                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold/40 bg-obsidian transition-colors duration-200 group-hover:border-gold-champagne">
                          <ServiceIcon
                            serviceId={service.id}
                            className="h-5 w-5 text-gold transition-colors duration-200 group-hover:text-gold-champagne"
                          />
                        </div>
                        <ArrowUpRight
                          className="h-4 w-4 text-gold/60 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gold-champagne"
                          aria-hidden="true"
                        />
                      </div>

                      {/* Title, Short Description & Starting Price */}
                      <div className="mt-5">
                        <p className="text-xs font-medium text-soft-grey">
                          <span className="font-mono font-semibold text-gold tabular-nums">
                            {service.index}
                          </span>{' '}
                          · {service.category}
                        </p>
                        <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-warm-white transition-colors duration-200 group-hover:text-gold-champagne">
                          {service.title}
                        </h2>
                        <p className="mt-2.5 text-sm leading-relaxed text-soft-grey">
                          {service.shortSummary}
                        </p>

                        <p className="mt-4 font-mono text-[11px] text-soft-grey/90">
                          {service.technologies.slice(0, 3).join(' · ')}
                        </p>

                        <div className="mt-4 border-t border-border-grey pt-3.5">
                          <p className="text-xs font-medium text-soft-grey">
                            {PRICING_CONFIG.startingFromLabel}
                            {priceInfo.isEstimate ? ' (Estimate)' : ''}
                          </p>
                          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                            <p className="font-mono text-lg font-bold text-gold tabular-nums">
                              {priceInfo.displayText}
                            </p>
                            {priceInfo.isEstimate && (
                              <span className="font-mono text-xs text-soft-grey tabular-nums">
                                Base: {priceInfo.baseInrText}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-soft-grey">
                            {PRICING_CONFIG.scopeNote}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border-grey pt-4">
                      <button
                        type="button"
                        onClick={() => openServiceDetails(service)}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-3 py-2 text-xs font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-obsidian hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View Details
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('contact', {
                            service: service.title,
                            budget: `${service.title} — ${PRICING_CONFIG.startingFromLabel} ${priceInfo.baseInrText}`,
                          })
                        }
                        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-gold px-3 py-2 text-xs font-semibold text-obsidian transition-colors duration-150 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Request a Quote
                      </button>
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Need a combined engagement across multiple capabilities?"
          description="Share your requirements and we will outline a tailored scope across design, frontend, backend, AI, or cloud deployment."
          primaryLabel="Request a Quote"
          secondaryLabel="View Pricing"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('pricing')}
        />
      </ScrollReveal>
    </div>
  );
}
