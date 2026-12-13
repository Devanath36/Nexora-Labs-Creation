import {ArrowRight, Check} from 'lucide-react';
import {
  formatConvertedEstimate,
  PRICING_CONFIG,
} from '../config/pricingConfig';
import {SERVICE_WISE_PRICING} from '../data/studioContent';
import type {UseExchangeRatesState} from '../hooks/useExchangeRates';
import type {NavigationOptions, PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {CtaBanner} from '../components/common/CtaBanner';
import {ScrollReveal} from '../components/common/ScrollExperience';
import {SectionHeader} from '../components/common/SectionHeader';
import {ServiceIcon} from '../components/common/ServiceIcon';
import {CurrencySelectorBar} from '../components/pricing/CurrencySelectorBar';

interface PricingPageProps {
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
  currencyState: UseExchangeRatesState;
}

export function PricingPage({onNavigate, currencyState}: PricingPageProps) {
  const {
    selectedCurrency,
    setSelectedCurrency,
    snapshot,
    isLoading,
    error,
    refreshRates,
  } = currencyState;

  return (
    <div>
      {/* Header + Live International Currency Selector */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              Pricing · Indian Rupees (INR ₹) Default
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              Transparent starting prices for all nine approved services.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Base starting prices are configured in Indian Rupees (INR ₹).{' '}
              {PRICING_CONFIG.scopeNote} Use the currency selector below to view
              live exchange-rate estimates in USD, EUR, or GBP.
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-border-grey bg-charcoal p-5 sm:p-6">
            <p className="mb-3 text-xs font-semibold text-gold">
              Currency Selector · Default INR (₹)
            </p>
            <CurrencySelectorBar
              selectedCurrency={selectedCurrency}
              onSelectCurrency={setSelectedCurrency}
              snapshot={snapshot}
              isLoading={isLoading}
              error={error}
              onRefreshRates={refreshRates}
            />
          </div>
        </div>
      </section>

      {/* 1. All 9 Approved Service Starting Prices */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="All 9 Services · Starting Prices"
              title="Service-wise starting rates and scope summaries."
              description={`${PRICING_CONFIG.scopeNote} Select Request a Quote on any service below to share your requirements.`}
            />

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {SERVICE_WISE_PRICING.map((item) => {
                const priceInfo = formatConvertedEstimate(
                  item.startingPriceInr,
                  selectedCurrency,
                  snapshot
                );
                return (
                  <article
                    key={item.serviceId}
                    className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border-grey bg-graphite p-6 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-gold/75 hover:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)] sm:p-7"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-gold transition-transform duration-300 ease-out group-hover:scale-x-100"
                    />

                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gold/35 bg-obsidian">
                            <ServiceIcon
                              serviceId={item.serviceId}
                              className="h-4 w-4 text-gold"
                            />
                          </span>
                          <span className="font-mono font-semibold text-gold tabular-nums">
                            {item.index}
                          </span>
                        </div>
                        <span className="text-soft-grey">{item.category}</span>
                      </div>

                      <h2 className="mt-4 font-display text-xl font-bold tracking-tight text-warm-white transition-colors duration-200 group-hover:text-gold-champagne">
                        {item.serviceTitle}
                      </h2>

                      <div className="mt-4 border-y border-border-grey py-4">
                        <p className="text-xs font-medium text-soft-grey">
                          {PRICING_CONFIG.startingFromLabel}
                          {priceInfo.isEstimate ? ' (Estimate)' : ''}
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-mono text-2xl font-bold text-gold tabular-nums">
                            {priceInfo.displayText}
                          </p>
                          {priceInfo.isEstimate && (
                            <span className="font-mono text-xs text-soft-grey tabular-nums">
                              Base: {priceInfo.baseInrText} INR
                            </span>
                          )}
                        </div>
                        {priceInfo.isEstimate && snapshot && (
                          <p className="mt-1 text-xs text-soft-grey">
                            Live estimate as of {snapshot.date}
                          </p>
                        )}
                      </div>

                      <p className="mt-4 text-sm leading-relaxed text-soft-grey">
                        {item.shortSummary}
                      </p>

                      <ul className="mt-5 space-y-2 text-xs text-warm-white/90 sm:text-sm">
                        {item.deliverables.slice(0, 3).map((deliverable) => (
                          <li
                            key={deliverable}
                            className="flex items-start gap-2"
                          >
                            <Check
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                              aria-hidden="true"
                            />
                            <span>{deliverable}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 border-t border-border-grey pt-4">
                      <p className="mb-4 text-xs text-soft-grey">
                        {PRICING_CONFIG.scopeNote}
                      </p>
                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('contact', {
                              service: item.serviceTitle,
                              budget: `${item.serviceTitle} — ${PRICING_CONFIG.startingFromLabel} ${priceInfo.baseInrText}`,
                            })
                          }
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap cursor-pointer"
                        >
                          <span>Request a Quote</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('services', {serviceId: item.serviceId})
                          }
                          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-3.5 py-2 text-xs font-semibold text-warm-white transition-colors hover:border-gold-champagne hover:bg-obsidian hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap cursor-pointer"
                        >
                          Scope
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 2. Quotation & Payment Policy Disclosures */}
      <section className="border-b border-border-grey bg-obsidian py-16 text-warm-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="Quotation & Payment Policies"
              title="Scope-based quotations and payment terms pending approval."
              description="Starting prices represent the baseline entry point for each service. Final project totals, accepted payment channels, and milestone percentages are confirmed cleanly during consultation."
            />

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-xl border border-border-grey bg-charcoal p-6">
                <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                  01 · Scope &amp; Complexity
                </p>
                <h3 className="mt-2 font-display text-base font-bold text-warm-white">
                  Tailored Final Quotations
                </h3>
                <p className="mt-2 text-sm text-soft-grey">
                  {PRICING_CONFIG.scopeNote} Multi-page platforms, custom backend
                  integrations, and AI workflows are itemized transparently
                  before kickoff.
                </p>
              </div>
              <div className="rounded-xl border border-border-grey bg-charcoal p-6">
                <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                  02 · Currency Integrity
                </p>
                <h3 className="mt-2 font-display text-base font-bold text-warm-white">
                  INR Base With Live Estimates
                </h3>
                <p className="mt-2 text-sm text-soft-grey">
                  Underlying INR (₹) base starting prices never change during
                  currency switching. International USD, EUR, and GBP conversions
                  are live estimates only.
                </p>
              </div>
              <div className="rounded-xl border border-border-grey bg-charcoal p-6">
                <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                  03 · Payment Rules
                </p>
                <h3 className="mt-2 font-display text-base font-bold text-warm-white">
                  Pending Owner Approval
                </h3>
                <p className="mt-2 text-sm text-soft-grey">
                  Accepted domestic and international payment methods, advance
                  deposit rules, and milestone percentages await formal owner
                  approval.
                </p>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      <ScrollReveal>
        <CtaBanner
          title="Need a project-specific quote in INR or your local currency?"
          description="Send us your requirements via the Contact page for a tailored scope discussion."
          primaryLabel="Request a Quote"
          secondaryLabel="See How It Works"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('how-it-works')}
        />
      </ScrollReveal>
    </div>
  );
}
