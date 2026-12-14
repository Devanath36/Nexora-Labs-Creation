/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {BrandLogo} from './components/common/BrandLogo';
import {
  BackToTopButton,
  ScrollProgressBar,
} from './components/common/ScrollExperience';
import {Footer} from './components/layout/Footer';
import {Navbar} from './components/layout/Navbar';
import {apiUrl} from './config/apiBase';
import {
  evaluateLaunchGateState,
  isAdminPortalPath,
  type LaunchGateState,
} from './config/launchConfig';
import {SERVICES} from './data/studioContent';
import {useExchangeRates} from './hooks/useExchangeRates';
import {AboutPage} from './pages/AboutPage';
import {ClientEnquiryDashboardPage} from './pages/ClientEnquiryDashboardPage';
import {ClientPortalPage} from './pages/ClientPortalPage';
import {ClientQuotationPage} from './pages/ClientQuotationPage';
import {ComingSoonPage} from './pages/ComingSoonPage';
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
  portalMode?: 'login' | 'invite' | 'reset';
  portalToken?: string;
  enquiryReference?: string;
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
  'client-portal': '/client-portal',
  'track-enquiry': '/track-enquiry',
};

function resolveRouteFromLocation(): RouteMatch {
  if (typeof window === 'undefined') {
    return {page: 'home'};
  }

  const rawHash = window.location.hash.replace(/^#/, '').trim();
  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(window.location.search);
  const queryRef = searchParams.get('reference')?.trim() || undefined;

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
  if (candidate === '/client-portal') {
    return {
      page: 'client-portal',
      portalMode: 'login',
      enquiryReference: queryRef,
    };
  }
  if (candidate.startsWith('/client-portal/invite/')) {
    const token = candidate.slice('/client-portal/invite/'.length).trim();
    if (token) {
      return {
        page: 'client-portal',
        portalMode: 'invite',
        portalToken: decodeURIComponent(token),
        enquiryReference: queryRef,
      };
    }
  }
  if (candidate.startsWith('/client-portal/reset/')) {
    const token = candidate.slice('/client-portal/reset/'.length).trim();
    if (token) {
      return {
        page: 'client-portal',
        portalMode: 'reset',
        portalToken: decodeURIComponent(token),
        enquiryReference: queryRef,
      };
    }
  }

  if (candidate === '/track-enquiry') {
    return {
      page: 'track-enquiry',
      enquiryReference: queryRef,
    };
  }
  if (candidate.startsWith('/track-enquiry/')) {
    const ref = candidate.slice('/track-enquiry/'.length).trim();
    if (ref) {
      return {
        page: 'track-enquiry',
        enquiryReference: decodeURIComponent(ref),
      };
    }
  }
  if (candidate.startsWith('/client-portal/enquiry/')) {
    const ref = candidate.slice('/client-portal/enquiry/'.length).trim();
    if (ref) {
      return {
        page: 'track-enquiry',
        enquiryReference: decodeURIComponent(ref),
      };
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
  const [portalMode, setPortalMode] = useState<
    'login' | 'invite' | 'reset' | undefined
  >(initialRoute.portalMode);
  const [portalToken, setPortalToken] = useState<string | undefined>(
    initialRoute.portalToken
  );
  const [enquiryReference, setEnquiryReference] = useState<string | undefined>(
    initialRoute.enquiryReference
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
  const [launchGate, setLaunchGate] = useState<LaunchGateState>(() =>
    evaluateLaunchGateState(Date.now())
  );
  const [launchStatusResolved, setLaunchStatusResolved] = useState(false);

  useEffect(() => {
    let active = true;

    const refreshLaunchStatus = async () => {
      try {
        const res = await fetch(apiUrl('/api/launch-status'), {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as LaunchGateState;
        if (active && typeof data.isLive === 'boolean') {
          setLaunchGate(data);
        }
      } catch {
        // Keep conservative fail-closed state on transient network failure
      } finally {
        if (active) {
          setLaunchStatusResolved(true);
        }
      }
    };

    void refreshLaunchStatus();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const matched = resolveRouteFromLocation();
      setCurrentPage(matched.page);
      setSelectedServiceId(matched.serviceId);
      setQuotationToken(matched.quotationToken);
      setPortalMode(matched.portalMode);
      setPortalToken(matched.portalToken);
      setEnquiryReference(matched.enquiryReference);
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

  const isWebsiteLive = launchStatusResolved && launchGate.isLive;

  const navigate = (page: PageRoute, options?: NavigationOptions) => {
    if (!isWebsiteLive && page !== 'studio-control' && page !== 'gmail') {
      window.location.replace('/');
      return;
    }

    setSelectedServiceId(page === 'services' ? options?.serviceId : undefined);
    setQuotationToken(page === 'quotation' ? options?.token : undefined);
    setPortalMode(page === 'client-portal' ? options?.portalMode : undefined);
    setPortalToken(page === 'client-portal' ? options?.token : undefined);
    setEnquiryReference(
      page === 'client-portal' || page === 'track-enquiry'
        ? options?.enquiryReference
        : undefined
    );
    setAdminRecoveryToken(undefined);
    setPreselectedService(options?.service);
    setPreselectedBudget(options?.budget);
    setCurrentPage(page);

    const basePath =
      page === 'services' && options?.serviceId
        ? `/services/${options.serviceId}`
        : page === 'quotation' && options?.token
          ? `/quotation/${encodeURIComponent(options.token)}`
          : page === 'track-enquiry' && options?.enquiryReference
            ? `/track-enquiry/${encodeURIComponent(options.enquiryReference)}`
            : ROUTE_PATHS[page];

    const targetUrl =
      page === 'client-portal' && options?.enquiryReference
        ? `${basePath}?reference=${encodeURIComponent(options.enquiryReference)}`
        : basePath;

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

  if (!isWebsiteLive && !isAdminRoute) {
    if (!launchStatusResolved) {
      return <div className="min-h-screen bg-obsidian" aria-busy="true" />;
    }
    return (
      <ComingSoonPage
        initialServerNowMs={launchGate.serverNowMs}
        onLaunchActivated={(nextState) => {
          setLaunchGate(nextState);
          setLaunchStatusResolved(true);
        }}
      />
    );
  }

  if (!isWebsiteLive && isAdminRoute) {
    return (
      <div className="flex min-h-screen flex-col bg-obsidian text-warm-white">
        <header className="sticky top-0 z-40 border-b border-border-grey bg-obsidian/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <BrandLogo variant="horizontal" tone="primary" size="nav" />
            <span className="font-mono text-xs font-semibold tracking-wider text-gold-champagne">
              Pre-Launch Studio Control
            </span>
          </div>
        </header>

        <main id="main-content" className="flex-1">
          <StudioControlPage
            onNavigate={navigate}
            recoveryToken={adminRecoveryToken}
          />
        </main>
      </div>
    );
  }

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
          currentPage === 'studio-control' ||
          currentPage === 'gmail' ||
          currentPage === 'track-enquiry'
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
          {currentPage === 'client-portal' && (
            <ClientPortalPage
              portalMode={portalMode}
              portalToken={portalToken}
              enquiryReference={enquiryReference}
            />
          )}
          {currentPage === 'track-enquiry' && (
            <ClientEnquiryDashboardPage
              key={enquiryReference || 'lookup'}
              referenceId={enquiryReference}
            />
          )}
        </motion.div>
      </main>

      <Footer onNavigate={navigate} />
      <BackToTopButton />
    </div>
  );
}
