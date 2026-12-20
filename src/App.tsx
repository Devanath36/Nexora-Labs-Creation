/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {
  BackToTopButton,
  ScrollProgressBar,
} from './components/common/ScrollExperience';
import {Footer} from './components/layout/Footer';
import {Navbar} from './components/layout/Navbar';
import {apiUrl} from './config/apiBase';
import {SERVICES} from './data/studioContent';
import {useExchangeRates} from './hooks/useExchangeRates';
import {AboutPage} from './pages/AboutPage';
import {ClientQuotationPage} from './pages/ClientQuotationPage';
import {ContactPage} from './pages/ContactPage';
import {FaqPage} from './pages/FaqPage';
import {HomePage} from './pages/HomePage';
import {HowItWorksPage} from './pages/HowItWorksPage';
import {PricingPage} from './pages/PricingPage';
import {ServicesPage} from './pages/ServicesPage';
import {StudioControlPage} from './pages/StudioControlPage';
import {TermsPage} from './pages/TermsPage';
import type {NavigationOptions, PageRoute} from './types/studio';

interface RouteMatch {
  page: PageRoute;
  serviceId?: string;
  quotationToken?: string;
  adminRecoveryToken?: string;
}

const ROUTE_PATHS: Record<PageRoute, string> = {
  home: '/',
  about: '/about',
  services: '/services',
  pricing: '/pricing',
  'how-it-works': '/how-it-works',
  faq: '/faq',
  terms: '/terms-and-conditions',
  contact: '/contact',
  gmail: '/studio-control',
  'studio-control': '/studio-control',
  quotation: '/quotation',
};

function isAdminPortalPath(rawPath: string): boolean {
  const normalized = (rawPath.split('?')[0]?.split('#')[0] || '/')
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
  return (
    normalized === '/studio-control' ||
    normalized === '/gmail' ||
    normalized.startsWith('/studio-control/recover/')
  );
}

function resolveRouteFromLocation(): RouteMatch {
  if (typeof window === 'undefined') {
    return {page: 'home'};
  }

  const rawHash = window.location.hash.replace(/^#/, '').trim();
  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';

  // Prefer explicit pathname when present, falling back to hash aliases
  const candidate = (rawPath !== '/' ? rawPath : rawHash || '/').replace(
    /^\/+/,
    '/'
  );

  if (candidate === '/' || candidate === '/home') {
    return {page: 'home'};
  }
  if (candidate === '/about') {
    return {page: 'about'};
  }
  if (candidate === '/services') {
    return {page: 'services'};
  }
  if (candidate.startsWith('/services/')) {
    const slug = candidate.replace('/services/', '').trim();
    const matched = SERVICES.find((s) => s.id === slug);
    return {page: 'services', serviceId: matched?.id};
  }
  if (candidate === '/pricing') {
    return {page: 'pricing'};
  }
  if (candidate === '/how-it-works') {
    return {page: 'how-it-works'};
  }
  if (candidate === '/faq') {
    return {page: 'faq'};
  }
  if (candidate === '/terms-and-conditions' || candidate === '/terms') {
    return {page: 'terms'};
  }
  if (candidate === '/contact') {
    return {page: 'contact'};
  }
  if (candidate === '/studio-control' || candidate === '/gmail') {
    return {page: 'studio-control'};
  }
  if (candidate.startsWith('/studio-control/recover/')) {
    const token = candidate.slice('/studio-control/recover/'.length).trim();
    if (token) {
      return {
        page: 'studio-control',
        adminRecoveryToken: decodeURIComponent(token),
      };
    }
  }
  if (candidate.startsWith('/quotation/')) {
    const token = candidate.slice('/quotation/'.length).trim();
    if (token) {
      return {page: 'quotation', quotationToken: decodeURIComponent(token)};
    }
  }

  return {page: 'home'};
}

export default function App() {
  const initialRoute = resolveRouteFromLocation();
  const [currentPage, setCurrentPage] = useState<PageRoute>(initialRoute.page);
  const [selectedServiceId, setSelectedServiceId] = useState<
    string | undefined
  >(initialRoute.serviceId);
  const [quotationToken, setQuotationToken] = useState<string | undefined>(
    initialRoute.quotationToken
  );
  const [adminRecoveryToken, setAdminRecoveryToken] = useState<
    string | undefined
  >(initialRoute.adminRecoveryToken);
  const [preselectedService, setPreselectedService] = useState<
    string | undefined
  >(undefined);
  const [preselectedBudget, setPreselectedBudget] = useState<
    string | undefined
  >(undefined);

  const prefersReducedMotion = useReducedMotion();
  const currencyState = useExchangeRates();

  useEffect(() => {
    const syncRoute = () => {
      const matched = resolveRouteFromLocation();
      setCurrentPage(matched.page);
      setSelectedServiceId(matched.serviceId);
      setQuotationToken(matched.quotationToken);
      setAdminRecoveryToken(matched.adminRecoveryToken);
      window.scrollTo({top: 0, behavior: 'auto'});
    };

    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const isAdminRoute =
    currentPage === 'studio-control' ||
    currentPage === 'gmail' ||
    (typeof window !== 'undefined' &&
      isAdminPortalPath(window.location.pathname));

  // Real first-party public traffic & engagement tracker (plus optional GA4 gtag)
  const lastTrackedPathRef = useRef<string>('');
  useEffect(() => {
    if (typeof window === 'undefined' || isAdminRoute) return;

    const getSessionId = () => {
      try {
        let sid = window.sessionStorage.getItem('nlc_analytics_sid');
        if (!sid) {
          sid = `ses_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
          window.sessionStorage.setItem('nlc_analytics_sid', sid);
        }
        return sid;
      } catch {
        return `ses_${Date.now().toString(36)}`;
      }
    };

    const sessionId = getSessionId();
    const pathname = window.location.pathname || '/';
    const searchParams = new URLSearchParams(window.location.search);
    const utmSource = searchParams.get('utm_source') || '';
    const utmMedium = searchParams.get('utm_medium') || '';
    const referrer = document.referrer || '';
    const pageTitle = document.title || '';
    const enteredAt = Date.now();

    if (lastTrackedPathRef.current !== pathname) {
      lastTrackedPathRef.current = pathname;
      void fetch(apiUrl('/api/analytics/collect'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          eventType: 'pageview',
          path: pathname,
          pageTitle,
          referrer,
          utmSource,
          utmMedium,
          sessionId,
        }),
        keepalive: true,
      }).catch(() => {
        // Never block visitor experience if analytics request fails
      });

      const gaId = (
        import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined
      )?.trim();
      if (gaId && /^G-[A-Z0-9]{4,20}$/i.test(gaId)) {
        const w = window as unknown as {
          dataLayer?: unknown[];
          gtag?: (...args: unknown[]) => void;
        };
        if (!document.getElementById('nlc-ga4-script')) {
          w.dataLayer = w.dataLayer || [];
          w.gtag = function gtag(...args: unknown[]) {
            w.dataLayer?.push(args);
          };
          w.gtag('js', new Date());
          const script = document.createElement('script');
          script.id = 'nlc-ga4-script';
          script.async = true;
          script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
          document.head.appendChild(script);
        }
        w.gtag?.('config', gaId, {page_path: pathname});
      }
    }

    let engagementSent = false;
    const sendEngagement = () => {
      if (engagementSent) return;
      const durationMs = Date.now() - enteredAt;
      if (durationMs < 1000) return;
      engagementSent = true;
      const payload = JSON.stringify({
        eventType: 'engagement',
        path: pathname,
        sessionId,
        durationMs,
      });
      if (navigator.sendBeacon) {
        const blob = new Blob([payload], {type: 'application/json'});
        navigator.sendBeacon(apiUrl('/api/analytics/collect'), blob);
      } else {
        void fetch(apiUrl('/api/analytics/collect'), {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        sendEngagement();
      }
    };

    window.addEventListener('pagehide', sendEngagement);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', sendEngagement);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      sendEngagement();
    };
  }, [currentPage, selectedServiceId, isAdminRoute]);

  const navigate = (page: PageRoute, options?: NavigationOptions) => {

    setSelectedServiceId(page === 'services' ? options?.serviceId : undefined);
    setQuotationToken(page === 'quotation' ? options?.token : undefined);
    setAdminRecoveryToken(undefined);
    setPreselectedService(options?.service);
    setPreselectedBudget(options?.budget);
    setCurrentPage(page);

    const targetUrl =
      page === 'services' && options?.serviceId
        ? `/services/${options.serviceId}`
        : page === 'quotation' && options?.token
          ? `/quotation/${encodeURIComponent(options.token)}`
          : ROUTE_PATHS[page];

    if (
      window.location.pathname + window.location.search !== targetUrl ||
      window.location.hash.length > 0
    ) {
      window.history.pushState(null, '', targetUrl);
    }

    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-obsidian text-warm-white">
      <ScrollProgressBar />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-obsidian"
      >
        Skip to main content
      </a>

      <Navbar
        currentPage={currentPage}
        onNavigate={navigate}
        wideContainer={
          currentPage === 'studio-control' || currentPage === 'gmail'
        }
      />

      <main id="main-content" className="flex-1">
        <motion.div
          key={`${currentPage}-${selectedServiceId ?? 'root'}`}
          initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        >
          {currentPage === 'home' && (
            <HomePage onNavigate={navigate} currencyState={currencyState} />
          )}
          {currentPage === 'about' && <AboutPage onNavigate={navigate} />}
          {currentPage === 'services' && (
            <ServicesPage
              onNavigate={navigate}
              selectedServiceId={selectedServiceId}
              currencyState={currencyState}
            />
          )}
          {currentPage === 'pricing' && (
            <PricingPage onNavigate={navigate} currencyState={currencyState} />
          )}
          {currentPage === 'how-it-works' && (
            <HowItWorksPage onNavigate={navigate} />
          )}
          {currentPage === 'faq' && <FaqPage onNavigate={navigate} />}
          {currentPage === 'terms' && <TermsPage onNavigate={navigate} />}
          {currentPage === 'contact' && (
            <ContactPage
              initialService={preselectedService}
              initialBudget={preselectedBudget}
              onNavigate={navigate}
            />
          )}
          {(currentPage === 'studio-control' || currentPage === 'gmail') && (
            <StudioControlPage
              onNavigate={navigate}
              recoveryToken={adminRecoveryToken}
            />
          )}
          {currentPage === 'quotation' && quotationToken && (
            <ClientQuotationPage token={quotationToken} />
          )}
        </motion.div>
      </main>

      <Footer onNavigate={navigate} />
      <BackToTopButton />
    </div>
  );
}
