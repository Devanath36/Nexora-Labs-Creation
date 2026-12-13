import type {CurrencyCode, CurrencyOption} from '../types/studio';

export interface ServiceBasePriceMap {
  'website-development': number;
  'web-application-development': number;
  'full-stack-development': number;
  'ecommerce-development': number;
  'ui-ux-design': number;
  'ai-powered-applications': number;
  'admin-dashboard-development': number;
  'api-backend-services': number;
  'deployment-cloud-services': number;
}

export type ServiceSlug = keyof ServiceBasePriceMap;

export interface CentralPricingConfig {
  defaultCurrency: CurrencyCode;
  startingFromLabel: string;
  scopeNote: string;
  estimateDisclaimer: string;
  baseInrPrices: ServiceBasePriceMap;
}

/**
 * Central editable pricing configuration for Nexora Labs Creation.
 * Underlying INR base prices remain fixed regardless of currency conversion display.
 */
export const PRICING_CONFIG: CentralPricingConfig = {
  defaultCurrency: 'INR',
  startingFromLabel: 'Starting from',
  scopeNote: 'Final quotations depend on project scope and complexity.',
  estimateDisclaimer:
    'Converted prices in USD, EUR, and GBP are estimates calculated from live exchange rates. Underlying INR (₹) base prices do not change.',
  baseInrPrices: {
    'website-development': 2500,
    'web-application-development': 1999,
    'full-stack-development': 4000,
    'ecommerce-development': 3000,
    'ui-ux-design': 1500,
    'ai-powered-applications': 4999,
    'admin-dashboard-development': 4500,
    'api-backend-services': 2999,
    'deployment-cloud-services': 999,
  },
};

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  {code: 'INR', symbol: '₹', label: 'INR (₹) · Default', isPrimary: true},
  {code: 'USD', symbol: '$', label: 'USD ($)', isPrimary: false},
  {code: 'EUR', symbol: '€', label: 'EUR (€)', isPrimary: false},
  {code: 'GBP', symbol: '£', label: 'GBP (£)', isPrimary: false},
];

export type SupportedInternationalCurrency = Exclude<CurrencyCode, 'INR'>;

export interface ExchangeRateSnapshot {
  base: 'INR';
  date: string;
  provider: string;
  rates: Record<SupportedInternationalCurrency, number>;
}

export function formatInrAmount(amountInr: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amountInr);
}

export function formatConvertedEstimate(
  amountInr: number,
  currency: CurrencyCode,
  snapshot: ExchangeRateSnapshot | null
): {
  displayText: string;
  isEstimate: boolean;
  baseInrText: string;
  rateUnavailable: boolean;
} {
  const baseInrText = formatInrAmount(amountInr);

  if (currency === 'INR') {
    return {
      displayText: baseInrText,
      isEstimate: false,
      baseInrText,
      rateUnavailable: false,
    };
  }

  const rate = snapshot?.rates[currency];
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    return {
      displayText: baseInrText,
      isEstimate: false,
      baseInrText,
      rateUnavailable: true,
    };
  }

  const converted = amountInr * rate;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(converted);

  return {
    displayText: `~${formatted}`,
    isEstimate: true,
    baseInrText,
    rateUnavailable: false,
  };
}
