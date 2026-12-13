import {useCallback, useEffect, useState} from 'react';
import {
  PRICING_CONFIG,
  type ExchangeRateSnapshot,
} from '../config/pricingConfig';
import {fetchLiveInrExchangeRates} from '../services/exchangeRateService';
import type {CurrencyCode} from '../types/studio';

export interface UseExchangeRatesState {
  selectedCurrency: CurrencyCode;
  setSelectedCurrency: (currency: CurrencyCode) => void;
  snapshot: ExchangeRateSnapshot | null;
  isLoading: boolean;
  error: string | null;
  refreshRates: () => void;
}

export function useExchangeRates(): UseExchangeRatesState {
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(
    PRICING_CONFIG.defaultCurrency
  );
  const [snapshot, setSnapshot] = useState<ExchangeRateSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRates = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const next = await fetchLiveInrExchangeRates(forceRefresh);
      setSnapshot(next);
    } catch {
      setError(
        'Live exchange rates could not be loaded right now. Underlying INR (₹) starting prices remain available.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedCurrency !== 'INR' && !snapshot && !isLoading) {
      void loadRates(false);
    }
  }, [selectedCurrency, snapshot, isLoading, loadRates]);

  const refreshRates = useCallback(() => {
    void loadRates(true);
  }, [loadRates]);

  return {
    selectedCurrency,
    setSelectedCurrency,
    snapshot,
    isLoading,
    error,
    refreshRates,
  };
}
