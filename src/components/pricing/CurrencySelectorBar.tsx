import {RefreshCw} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  PRICING_CONFIG,
  type ExchangeRateSnapshot,
} from '../../config/pricingConfig';
import type {CurrencyCode} from '../../types/studio';

interface CurrencySelectorBarProps {
  selectedCurrency: CurrencyCode;
  onSelectCurrency: (currency: CurrencyCode) => void;
  snapshot: ExchangeRateSnapshot | null;
  isLoading: boolean;
  error: string | null;
  onRefreshRates: () => void;
  compact?: boolean;
}

export function CurrencySelectorBar({
  selectedCurrency,
  onSelectCurrency,
  snapshot,
  isLoading,
  error,
  onRefreshRates,
  compact = false,
}: CurrencySelectorBarProps) {
  const isInternational = selectedCurrency !== 'INR';
  const activeRate =
    isInternational && snapshot ? snapshot.rates[selectedCurrency] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Select display currency"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border-grey bg-obsidian p-1"
        >
          {CURRENCY_OPTIONS.map((currency) => {
            const isActive = selectedCurrency === currency.code;
            return (
              <button
                key={currency.code}
                type="button"
                onClick={() => onSelectCurrency(currency.code)}
                aria-pressed={isActive}
                className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                  isActive
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                {currency.label}
              </button>
            );
          })}
        </div>

        {isInternational && (
          <button
            type="button"
            onClick={onRefreshRates}
            disabled={isLoading}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-xs font-medium text-warm-white transition-colors hover:border-gold hover:text-gold-champagne disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isLoading ? 'Updating rates...' : 'Refresh rate'}</span>
          </button>
        )}
      </div>

      {!compact && (
        <div className="text-xs leading-relaxed text-soft-grey">
          {selectedCurrency === 'INR' ? (
            <p>
              Showing approved base starting prices in{' '}
              <span className="font-semibold text-warm-white">
                Indian Rupees (INR ₹)
              </span>
              . Select USD, EUR, or GBP to preview live converted estimates.
            </p>
          ) : isLoading && !snapshot ? (
            <p className="text-gold">
              Fetching live INR to {selectedCurrency} exchange rate...
            </p>
          ) : error && !snapshot ? (
            <p className="text-gold">{error}</p>
          ) : snapshot && activeRate ? (
            <div className="space-y-1">
              <p className="text-warm-white/90">
                <span className="font-semibold text-gold">
                  Live Rate ({snapshot.date}):
                </span>{' '}
                <span className="font-mono tabular-nums">
                  1 INR = {activeRate.toFixed(6)} {selectedCurrency}
                </span>{' '}
                · Source: {snapshot.provider}
              </p>
              <p>{PRICING_CONFIG.estimateDisclaimer}</p>
            </div>
          ) : null}
        </div>
      )}

      {compact && isInternational && snapshot && activeRate && (
        <p className="text-xs text-warm-white/90">
          <span className="font-semibold text-gold">
            Estimate ({snapshot.date}):
          </span>{' '}
          <span className="font-mono tabular-nums">
            1 INR = {activeRate.toFixed(6)} {selectedCurrency}
          </span>{' '}
          · Converted figures are estimates; base INR prices remain unchanged.
        </p>
      )}
    </div>
  );
}
