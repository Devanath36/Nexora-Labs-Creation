import {ArrowUpRight, MessageCircle} from 'lucide-react';
import {OFFICIAL_LAUNCH_CONFIG} from '../../config/launchConfig';
import {
  BRAND_INFO,
  OWNER_CONTACT_CONFIG,
  SERVICES,
} from '../../data/studioContent';
import type {NavigationOptions, PageRoute} from '../../types/studio';
import {BrandLogo} from '../common/BrandLogo';

interface FooterProps {
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
}

const PAGE_LINKS: {label: string; page: PageRoute; href: string}[] = [
  {label: 'Home', page: 'home', href: '/'},
  {label: 'About', page: 'about', href: '/about'},
  {label: 'Services', page: 'services', href: '/services'},
  {label: 'Pricing', page: 'pricing', href: '/pricing'},
  {label: 'How It Works', page: 'how-it-works', href: '/how-it-works'},
  {label: 'Contact', page: 'contact', href: '/contact'},
];

const RESOURCE_LINKS: {label: string; page: PageRoute; href: string}[] = [
  {label: 'FAQ', page: 'faq', href: '/faq'},
  {
    label: 'Terms & Conditions',
    page: 'terms',
    href: '/terms-and-conditions',
  },
  {
    label: 'Client Portal',
    page: 'client-portal',
    href: '/client-portal',
  },
];

export function Footer({onNavigate}: FooterProps) {
  return (
    <footer className="border-t border-border-grey bg-obsidian text-soft-grey">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand & Affiliation */}
          <div className="sm:col-span-2 lg:col-span-4">
            <a
              href="/"
              aria-label="Nexora Labs Creation — Home"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('home');
              }}
              className="group inline-block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
            >
              <BrandLogo variant="horizontal" tone="primary" size="footer" />
            </a>
            <p className="mt-2 text-sm font-semibold text-gold">
              {BRAND_INFO.tagline}
            </p>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-soft-grey">
              An independent freelance technology studio building responsive
              websites, web applications, e-commerce platforms, and operational
              admin dashboards.
            </p>
            <p className="mt-5 text-xs font-medium text-warm-white/80">
              {BRAND_INFO.affiliation} · Independent Studio Entity
            </p>
            <p className="mt-2 font-mono text-[11px] text-gold-champagne">
              {OFFICIAL_LAUNCH_CONFIG.launchType}:{' '}
              {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} ·{' '}
              {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
              {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}
            </p>
          </div>

          {/* Studio Pages */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-semibold text-warm-white">
              Pages
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {PAGE_LINKS.map((item) => (
                <li key={item.page}>
                  <a
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.page);
                    }}
                    className="inline-block text-soft-grey transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* All 9 Approved Services */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-sm font-semibold text-warm-white">
              Services
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-soft-grey">
              {SERVICES.map((service) => (
                <li key={service.id}>
                  <a
                    href={`/services/${service.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('services', {serviceId: service.id});
                    }}
                    className="inline-block text-soft-grey transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    {service.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Information & Legal */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-sm font-semibold text-warm-white">
              Information &amp; Legal
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {RESOURCE_LINKS.map((item) => (
                <li key={item.page}>
                  <a
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.page);
                    }}
                    className="inline-block text-soft-grey transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-3 border-t border-border-grey pt-5">
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
              >
                <span>Open Contact &amp; Direct Channels</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <div>
                <a
                  href={
                    OWNER_CONTACT_CONFIG.whatsappChannelUrl ??
                    'https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-soft-grey transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  <MessageCircle
                    className="h-4 w-4 text-gold"
                    aria-hidden="true"
                  />
                  <span>WhatsApp Channel</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Footer Bar */}
        <div className="mt-12 border-t border-border-grey pt-6">
          <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
            <p className="text-xs font-medium text-gold">
              D Hub Studios Initiative.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3.5 text-xs text-soft-grey sm:justify-end">
              <a
                href="/faq"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('faq');
                }}
                className="transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                FAQ
              </a>
              <span aria-hidden="true" className="text-border-grey">
                |
              </span>
              <a
                href="/terms-and-conditions"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('terms');
                }}
                className="transition-colors duration-150 hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Terms &amp; Conditions
              </a>
            </div>
          </div>

          <div className="mt-6 text-center">
            <p className="text-xs font-semibold text-warm-white sm:text-sm">
              © 2027 Nexora Labs Creation
            </p>
            <p className="mt-1 text-[11px] text-soft-grey">
              All Rights Reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
