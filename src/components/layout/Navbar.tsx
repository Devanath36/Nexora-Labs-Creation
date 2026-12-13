import {useEffect, useState} from 'react';
import {Menu, X} from 'lucide-react';
import type {NavigationOptions, PageRoute} from '../../types/studio';
import {BrandLogo} from '../common/BrandLogo';

interface NavbarProps {
  currentPage: PageRoute;
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
  wideContainer?: boolean;
}

const DESKTOP_NAV_ITEMS: {label: string; page: PageRoute; href: string}[] = [
  {label: 'Home', page: 'home', href: '/'},
  {label: 'About', page: 'about', href: '/about'},
  {label: 'Services', page: 'services', href: '/services'},
  {label: 'Pricing', page: 'pricing', href: '/pricing'},
  {label: 'How It Works', page: 'how-it-works', href: '/how-it-works'},
  {label: 'FAQ', page: 'faq', href: '/faq'},
];

const MOBILE_NAV_ITEMS: {label: string; page: PageRoute; href: string}[] = [
  ...DESKTOP_NAV_ITEMS,
  {label: 'Contact', page: 'contact', href: '/contact'},
];

export function Navbar({
  currentPage,
  onNavigate,
  wideContainer = false,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [currentPage]);

  const handleLinkClick = (page: PageRoute) => {
    setMobileOpen(false);
    onNavigate(page);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border-grey bg-obsidian/95 backdrop-blur-md">
      <div
        className={`mx-auto flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8 ${
          wideContainer ? 'max-w-7xl' : 'max-w-6xl'
        }`}
      >
        {/* Zone 1: Official Concept 2 Royal Geometric Mountain Logo */}
        <a
          href="/"
          aria-label="Nexora Labs Creation — Home"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('home');
          }}
          className="group inline-flex shrink-0 items-center rounded-sm py-1 pr-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
        >
          <BrandLogo
            variant="horizontal"
            tone="primary"
            size="nav"
            responsiveMobileSymbol
          />
        </a>

        {/* Zone 2: Primary navigation links (Home | About | Services | Pricing | How It Works | FAQ) */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-4 text-[13px] font-medium text-warm-white/90 lg:gap-7 lg:text-sm"
        >
          {DESKTOP_NAV_ITEMS.map((item) => {
            const isActive = currentPage === item.page;
            return (
              <a
                key={item.page}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(item.page);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative whitespace-nowrap shrink-0 py-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold ${
                  isActive
                    ? 'text-gold-champagne font-semibold'
                    : 'text-warm-white/90 hover:text-gold-champagne'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-0.5 h-0.5 bg-gold transition-transform duration-200 origin-left ${
                    isActive
                      ? 'scale-x-100'
                      : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action (Contact) + mobile menu trigger */}
        <div className="flex shrink-0 items-center gap-3">
          <a
            href="/contact"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('contact');
            }}
            aria-current={currentPage === 'contact' ? 'page' : undefined}
            className={`hidden md:inline-flex min-h-10 items-center justify-center rounded-lg border px-4 py-2 text-[13px] font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 lg:px-5 lg:text-sm ${
              currentPage === 'contact'
                ? 'border-gold-champagne bg-gold text-obsidian shadow-[0_0_20px_-4px_rgba(184,149,90,0.45)]'
                : 'border-gold bg-transparent text-warm-white hover:border-gold-champagne hover:bg-gold hover:text-obsidian hover:shadow-[0_0_20px_-4px_rgba(184,149,90,0.35)]'
            }`}
          >
            Contact
          </a>

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border-grey text-warm-white transition-colors duration-150 hover:border-gold hover:bg-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive mobile drawer */}
      {mobileOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile Navigation"
          className="border-t border-border-grey bg-obsidian px-4 py-4 md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {MOBILE_NAV_ITEMS.map((item) => {
              const isActive = currentPage === item.page;
              return (
                <li key={item.page}>
                  <a
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(item.page);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-11 items-center justify-between rounded-lg px-3 py-2 text-base font-medium transition-colors ${
                      isActive
                        ? 'bg-graphite text-gold-champagne font-semibold'
                        : 'text-warm-white/90 hover:bg-charcoal hover:text-gold-champagne'
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="text-xs font-medium text-gold">
                        Active
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </header>
  );
}
