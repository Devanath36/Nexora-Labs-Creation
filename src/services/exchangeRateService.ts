import type {ExchangeRateSnapshot} from '../config/pricingConfig';

const FRANKFURTER_URL =
  'https://api.frankfurter.dev/v1/latest?base=INR&symbols=USD,EUR,GBP';
const OPEN_ER_API_URL = 'https://open.er-api.com/v6/latest/INR';

let cachedSnapshot: ExchangeRateSnapshot | null = null;
let inflightRequest: Promise<ExchangeRateSnapshot> | null = null;

function isValidRatesObject(
  rates: unknown
): rates is {USD: number; EUR: number; GBP: number} {
  if (!rates || typeof rates !== 'object') return false;
  const candidate = rates as Record<string, unknown>;
  return (
    typeof candidate.USD === 'number' &&
    Number.isFinite(candidate.USD) &&
    candidate.USD > 0 &&
    typeof candidate.EUR === 'number' &&
    Number.isFinite(candidate.EUR) &&
    candidate.EUR > 0 &&
    typeof candidate.GBP === 'number' &&
    Number.isFinite(candidate.GBP) &&
    candidate.GBP > 0
  );
}

async function fetchFromFrankfurter(): Promise<ExchangeRateSnapshot> {
  const response = await fetch(FRANKFURTER_URL, {
    headers: {Accept: 'application/json'},
  });
  if (!response.ok) {
    throw new Error(`Frankfurter API error: ${response.status}`);
  }
  const data = (await response.json()) as {
    base?: string;
    date?: string;
    rates?: unknown;
  };
  if (
    data.base !== 'INR' ||
    typeof data.date !== 'string' ||
    !isValidRatesObject(data.rates)
  ) {
    throw new Error('Unexpected Frankfurter API payload');
  }
  return {
    base: 'INR',
    date: data.date,
    provider: 'European Central Bank (Frankfurter)',
    rates: {
      USD: data.rates.USD,
      EUR: data.rates.EUR,
      GBP: data.rates.GBP,
    },
  };
}

async function fetchFromOpenErApi(): Promise<ExchangeRateSnapshot> {
  const response = await fetch(OPEN_ER_API_URL, {
    headers: {Accept: 'application/json'},
  });
  if (!response.ok) {
    throw new Error(`Open ER API error: ${response.status}`);
  }
  const data = (await response.json()) as {
    result?: string;
    time_last_update_utc?: string;
    rates?: unknown;
  };
  if (data.result !== 'success' || !isValidRatesObject(data.rates)) {
    throw new Error('Unexpected Open ER API payload');
  }

  const parsedDate = data.time_last_update_utc
    ? new Date(data.time_last_update_utc)
    : new Date();
  const isoDate = Number.isNaN(parsedDate.getTime())
    ? new Date().toISOString().slice(0, 10)
    : parsedDate.toISOString().slice(0, 10);

  return {
    base: 'INR',
    date: isoDate,
    provider: 'ExchangeRate-API',
    rates: {
      USD: data.rates.USD,
      EUR: data.rates.EUR,
      GBP: data.rates.GBP,
    },
  };
}

export async function fetchLiveInrExchangeRates(
  forceRefresh = false
): Promise<ExchangeRateSnapshot> {
  if (!forceRefresh && cachedSnapshot) {
    return cachedSnapshot;
  }

  if (!forceRefresh && inflightRequest) {
    return inflightRequest;
  }

  inflightRequest = (async () => {
    try {
      const snapshot = await fetchFromFrankfurter();
      cachedSnapshot = snapshot;
      return snapshot;
    } catch {
      const fallbackSnapshot = await fetchFromOpenErApi();
      cachedSnapshot = fallbackSnapshot;
      return fallbackSnapshot;
    } finally {
      inflightRequest = null;
    }
  })();

  return inflightRequest;
}
