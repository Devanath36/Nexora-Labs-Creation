import {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Quote,
  X,
} from 'lucide-react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import {
  formatConvertedEstimate,
  PRICING_CONFIG,
} from '../config/pricingConfig';
import {
  ABOUT_VALUES,
  BRAND_INFO,
  FEATURED_PROJECTS,
  HOW_IT_WORKS_STAGES,
  SERVICES,
} from '../data/studioContent';
import type {UseExchangeRatesState} from '../hooks/useExchangeRates';
import type {
  NavigationOptions,
  PageRoute,
  ProjectCaseStudy,
} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandSymbol} from '../components/common/BrandLogo';
import {CtaBanner} from '../components/common/CtaBanner';
import {LaunchCountdownSection} from '../components/common/LaunchCountdownSection';
import {ScrollReveal} from '../components/common/ScrollExperience';
import {SectionHeader} from '../components/common/SectionHeader';
import {ServiceIcon} from '../components/common/ServiceIcon';
import {ShowcaseCarousel} from '../components/home/ShowcaseCarousel';

interface HomePageProps {
  onNavigate: (page: PageRoute, options?: NavigationOptions) => void;
  currencyState: UseExchangeRatesState;
}

const HERO_PILLARS = [
  {
    index: '01',
    label: 'Design',
    detail: 'Structured UI/UX systems and responsive layouts',
  },
  {
    index: '02',
    label: 'Develop',
    detail: 'Clean React, TypeScript, and full-stack architecture',
  },
  {
    index: '03',
    label: 'Deliver',
    detail: 'Milestone-driven launches built for reliability',
  },
  {
    index: '04',
    label: 'Scale',
    detail: 'Custom APIs, AI workflows, and cloud readiness',
  },
];

export function HomePage({onNavigate, currencyState}: HomePageProps) {
  const [selectedProject, setSelectedProject] =
    useState<ProjectCaseStudy | null>(null);
  const heroRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const {scrollYProgress: heroScrollProgress} = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroParallaxY = useTransform(heroScrollProgress, [0, 1], [0, 36]);

  const homeServices = SERVICES.filter((s) => s.featuredOnHome);
  const homeProjects = FEATURED_PROJECTS.filter((p) => p.featuredOnHome);

  return (
    <div>
      {/* 1. Hero Experience — Full-Width Animated Obsidian Stage */}
      <section
        ref={heroRef}
        className="relative overflow-hidden border-b border-border-grey bg-obsidian"
      >
        <AmbientBackground variant="hero" />

        <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24 sm:pb-16 lg:px-8 lg:pt-28 lg:pb-20">
          <motion.div
            style={prefersReducedMotion ? undefined : {y: heroParallaxY}}
            className="max-w-3xl"
          >
            <motion.p
              initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.35, ease: [0.16, 1, 0.3, 1]}}
              className="font-mono text-xs font-semibold tracking-[0.14em] text-gold"
            >
              A D HUB STUDIOS INITIATIVE
            </motion.p>

            <h1 className="mt-5 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl lg:text-[3.75rem] lg:leading-[1.06]">
              <motion.span
                initial={prefersReducedMotion ? false : {opacity: 0, y: 16}}
                animate={{opacity: 1, y: 0}}
                transition={{
                  duration: 0.42,
                  delay: 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="block"
              >
                Building{' '}
                <span className="text-gold-champagne">Digital Experiences.</span>
              </motion.span>
              <motion.span
                initial={prefersReducedMotion ? false : {opacity: 0, y: 16}}
                animate={{opacity: 1, y: 0}}
                transition={{
                  duration: 0.42,
                  delay: 0.16,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="mt-1 block"
              >
                Creating{' '}
                <span className="text-gold-champagne">Business Impact.</span>
              </motion.span>
            </h1>

            <motion.p
              initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
              animate={{opacity: 1, y: 0}}
              transition={{
                duration: 0.42,
                delay: 0.24,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="mt-6 max-w-2xl text-base leading-relaxed text-soft-grey sm:text-lg"
            >
              We design and develop responsive websites, powerful web
              applications and intelligent digital solutions that help
              businesses grow.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
              animate={{opacity: 1, y: 0}}
              transition={{
                duration: 0.42,
                delay: 0.32,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="mt-9 flex flex-col gap-3.5 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-7 py-3 text-sm font-semibold text-obsidian transition-all duration-150 hover:-translate-y-0.5 hover:bg-gold-champagne hover:shadow-[0_10px_28px_-6px_rgba(184,149,90,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('services')}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gold bg-transparent px-7 py-3 text-sm font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore Services
              </button>
            </motion.div>
          </motion.div>

          {/* Hero Engineering Pillars */}
          <div className="mt-14 grid grid-cols-1 gap-6 border-t border-border-grey pt-8 sm:grid-cols-2 lg:grid-cols-4">
            {HERO_PILLARS.map((pillar) => (
              <div key={pillar.index} className="flex flex-col">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-medium text-gold tabular-nums">
                    {pillar.index}
                  </span>
                  <h2 className="font-display text-base font-semibold text-warm-white">
                    {pillar.label}
                  </h2>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-soft-grey">
                  {pillar.detail}
                </p>
              </div>
            ))}
          </div>

          {/* Subtle Animated Scroll Indicator */}
          <div className="mt-10 flex items-center justify-center">
            <a
              href="#launch-announcement"
              className="group inline-flex flex-col items-center gap-2 text-[11px] font-mono tracking-widest text-soft-grey transition-colors hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
            >
              <span>SCROLL TO EXPLORE</span>
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-gold/45 text-gold transition-colors group-hover:border-gold-champagne group-hover:text-gold-champagne"
              >
                <ArrowDown className="h-3.5 w-3.5 nx-scroll-cue" />
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* Official Launch Announcement & Live IST Countdown */}
      <LaunchCountdownSection onNavigate={onNavigate} />

      {/* 2. Studio Introduction (Image-Free Architectural Layout) */}
      <section
        id="studio-introduction"
        className="border-b border-border-grey bg-charcoal py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch lg:gap-12">
              {/* Left Architectural Discipline Matrix (SVG + Geometric Framing) */}
              <div className="lg:col-span-5">
                <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-gold/30 bg-obsidian p-7 sm:p-8">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-14 -bottom-14 h-52 w-52 rounded-full border border-gold/15"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-6 -bottom-6 h-36 w-36 rounded-full border border-gold/25"
                  />

                  <div className="relative">
                    <div className="mb-5 flex items-center justify-between gap-4">
                      <BrandSymbol tone="primary" className="h-10 w-auto" />
                      <p className="font-mono text-xs font-semibold text-gold">
                        Studio Architecture
                      </p>
                    </div>
                    <h3 className="font-display text-2xl font-bold tracking-tight text-warm-white sm:text-3xl">
                      {BRAND_INFO.name}
                    </h3>
                    <p className="mt-2 font-mono text-xs font-medium text-gold-champagne">
                      {BRAND_INFO.tagline}
                    </p>
                  </div>

                  <div className="relative my-8 border-y border-border-grey py-6">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-soft-grey">Initiative</span>
                      <span className="font-semibold text-warm-white">
                        {BRAND_INFO.affiliation}
                      </span>
                    </div>
                  </div>

                  <p className="relative text-xs leading-relaxed text-soft-grey">
                    Direct collaboration with the studio team building your
                    interface, backend architecture, and production launch.
                  </p>
                </div>
              </div>

              {/* Right Studio Introduction Copy */}
              <div className="flex flex-col justify-between lg:col-span-7">
                <div>
                  <SectionHeader
                    kicker={`Studio Introduction · ${BRAND_INFO.affiliation}`}
                    title="Direct technical partnership from concept to live deployment."
                    description="Nexora Labs Creation works directly with businesses, retail brands, and B2B teams to design and ship dependable digital products—without layered agency overhead."
                  />

                  <div className="mt-8 grid grid-cols-1 gap-5 border-t border-border-grey pt-6 sm:grid-cols-2">
                    {ABOUT_VALUES.slice(0, 2).map((pillar) => (
                      <div key={pillar.index}>
                        <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                          {pillar.index} · {pillar.title}
                        </p>
                        <p className="mt-1.5 text-sm leading-relaxed text-soft-grey">
                          {pillar.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-border-grey pt-6">
                  <button
                    type="button"
                    onClick={() => onNavigate('about')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold bg-transparent px-5 py-2 text-sm font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>About Nexora Labs</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('pricing')}
                    className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-gold transition-colors hover:text-gold-champagne whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Review INR Pricing Structure</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 3. Featured Services (Strictly Image-Free, Gold Iconography & Animated Borders) */}
      <section className="border-b border-border-grey bg-obsidian py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <SectionHeader
                kicker="Featured Services"
                title="Specialized engineering across websites, full-stack apps, design, and dashboards."
                description={`Explore six core capabilities below, or view all nine approved services on our Services and Pricing pages. ${PRICING_CONFIG.scopeNote}`}
              />
              <button
                type="button"
                onClick={() => onNavigate('services')}
                className="inline-flex min-h-10 items-center gap-1.5 self-start text-sm font-semibold text-gold transition-colors hover:text-gold-champagne md:self-end whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Explore All 9 Services</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {homeServices.map((service) => {
                const priceInfo = formatConvertedEstimate(
                  service.startingPriceInr,
                  currencyState.selectedCurrency,
                  currencyState.snapshot
                );
                return (
                  <article
                    key={service.id}
                    className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border-grey bg-charcoal p-6 transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-1 hover:border-gold/75 hover:bg-graphite/85 hover:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)]"
                  >
                    {/* Subtle Top Animated Gold Border Hairline */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-gold via-gold-champagne to-gold transition-transform duration-300 ease-out group-hover:scale-x-100"
                    />

                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold/40 bg-obsidian transition-colors duration-200 group-hover:border-gold-champagne group-hover:bg-graphite">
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

                      <div className="mt-5">
                        <p className="text-xs font-medium text-soft-grey">
                          <span className="font-mono font-semibold text-gold tabular-nums">
                            {service.index}
                          </span>{' '}
                          · {service.category}
                        </p>
                        <h3 className="mt-2 font-display text-xl font-bold tracking-tight text-warm-white transition-colors duration-200 group-hover:text-gold-champagne">
                          {service.title}
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-soft-grey">
                          {service.shortSummary}
                        </p>

                        <div className="mt-5 border-t border-border-grey pt-4">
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
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border-grey pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('services', {serviceId: service.id})
                        }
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
                );
              })}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 4. Selected Projects & Testimonials Showcase (Text-Led) */}
      <section className="border-b border-border-grey bg-charcoal py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="Selected Projects & Client Feedback · Sample Showcases"
              title="Project delivery showcases paired with client feedback placeholders."
              description="Browse representative builds across storefronts, admin consoles, corporate design systems, and AI workflows—each paired with an editable client testimonial slot."
            />

            <ShowcaseCarousel
              projects={homeProjects}
              onInspectProject={(project) => setSelectedProject(project)}
              onRequestSimilar={() => onNavigate('contact')}
            />
          </ScrollReveal>
        </div>
      </section>

      {/* 5. Why Choose Nexora */}
      <section className="border-b border-border-grey bg-obsidian py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="Why Choose Nexora"
              title="Engineered for direct communication, structural clarity, and long-term maintainability."
              description="Every engagement balances refined visual execution with clean engineering discipline."
            />

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {ABOUT_VALUES.map((pillar) => (
                <article
                  key={pillar.index}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border-grey bg-charcoal p-6 transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-gold/65 hover:bg-graphite/80"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                      {pillar.index}
                    </p>
                    <h3 className="mt-3 font-display text-lg font-bold text-warm-white transition-colors group-hover:text-gold-champagne">
                      {pillar.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-soft-grey">
                      {pillar.description}
                    </p>
                  </div>
                  <div className="mt-6 h-px w-8 bg-gold/45 transition-all duration-300 group-hover:w-16 group-hover:bg-gold-champagne" />
                </article>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 6. Development Process Preview */}
      <section className="border-b border-border-grey bg-charcoal py-16 text-warm-white sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <SectionHeader
                kicker="Development Process · Workflow Preview"
                title="Six structured stages from initial enquiry to live launch."
                description="Every build follows transparent checkpoints covering scope alignment, iterative engineering, staging reviews, milestone clearance, and clean handoff."
              />

              <button
                type="button"
                onClick={() => onNavigate('how-it-works')}
                className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-gold px-5 py-2.5 text-xs font-semibold text-obsidian transition-all duration-150 hover:-translate-y-0.5 hover:bg-gold-champagne md:self-end whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                <span>See Full Workflow</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {HOW_IT_WORKS_STAGES.map((stage) => (
                <article
                  key={stage.step}
                  className="flex flex-col justify-between rounded-2xl border border-border-grey bg-graphite p-6 transition-colors duration-150 hover:border-gold/60"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold text-gold tabular-nums">
                      Stage {stage.step}
                    </p>
                    <h3 className="mt-2 font-display text-lg font-bold text-warm-white">
                      {stage.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-soft-grey">
                      {stage.summary}
                    </p>
                  </div>

                  <p className="mt-5 border-t border-border-grey pt-3 text-xs font-medium text-gold-champagne">
                    Output: {stage.clientOutput}
                  </p>
                </article>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border-grey pt-6 text-sm">
              <p className="text-soft-grey">
                Have questions about timelines, technologies, or milestone
                terms?
              </p>
              <div className="flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="inline-flex items-center gap-1.5 font-semibold text-warm-white transition-colors hover:text-gold-champagne cursor-pointer"
                >
                  <span>Read FAQ</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="inline-flex items-center gap-1.5 font-semibold text-gold transition-colors hover:text-gold-champagne cursor-pointer"
                >
                  <span>View INR Pricing</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 7. Client Feedback Placeholders (Transparent Sample Overview) */}
      <section className="border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <SectionHeader
              kicker="Testimonials · Editable Placeholders"
              title="Structured client feedback slots prepared for verified project launches."
              description="Sample placeholders below demonstrate how verified client testimonials appear alongside delivered engagements."
            />

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
              {homeProjects.slice(0, 2).map((project) => (
                <figure
                  key={project.id}
                  className="flex flex-col justify-between rounded-2xl border border-border-grey bg-charcoal p-6 transition-colors duration-150 hover:border-gold/55"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs font-semibold text-gold">
                        {project.category} · Sample Slot
                      </span>
                      <Quote
                        className="h-4 w-4 shrink-0 text-gold/75"
                        aria-hidden="true"
                      />
                    </div>
                    <blockquote className="mt-4 text-sm leading-relaxed text-warm-white sm:text-base">
                      {project.testimonialSample.quote}
                    </blockquote>
                  </div>

                  <figcaption className="mt-5 border-t border-border-grey pt-4">
                    <p className="font-display text-sm font-bold text-warm-white">
                      {project.testimonialSample.authorPlaceholder}
                    </p>
                    <p className="mt-0.5 text-xs text-soft-grey">
                      {project.testimonialSample.rolePlaceholder}
                    </p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 8. Final Contact Call-to-Action */}
      <ScrollReveal>
        <CtaBanner
          title="Ready to start a project with Nexora Labs Creation?"
          description="Share your requirements on our Contact page to initiate a direct consultation."
          primaryLabel="Get Started"
          secondaryLabel="Explore Services"
          onPrimaryClick={() => onNavigate('contact')}
          onSecondaryClick={() => onNavigate('services')}
        />
      </ScrollReveal>

      {/* Sample Work Inspection Modal (Strictly Text-Led, Image-Free) */}
      {selectedProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-project-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/85 p-4 backdrop-blur-xs"
          onClick={() => setSelectedProject(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gold/45 bg-charcoal p-6 text-warm-white shadow-2xl sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-gold">
                  {selectedProject.category} · {selectedProject.clientLabel}
                </p>
                <h2
                  id="home-project-modal-title"
                  className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white"
                >
                  {selectedProject.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close sample project details"
                onClick={() => setSelectedProject(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-grey text-warm-white transition-colors hover:border-gold hover:bg-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 space-y-5 text-sm leading-relaxed text-soft-grey">
              <div className="rounded-xl border border-border-grey bg-obsidian p-4">
                <h3 className="font-display text-sm font-semibold text-warm-white">
                  Scope &amp; Brief
                </h3>
                <p className="mt-1.5">{selectedProject.challenge}</p>
              </div>

              <div className="rounded-xl border border-border-grey bg-obsidian p-4">
                <h3 className="font-display text-sm font-semibold text-warm-white">
                  Architectural Approach
                </h3>
                <p className="mt-1.5">{selectedProject.solution}</p>
              </div>

              <div>
                <h3 className="font-display text-sm font-semibold text-warm-white">
                  Included Deliverables
                </h3>
                <ul className="mt-2.5 space-y-2">
                  {selectedProject.deliverables.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-warm-white/90"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-border-grey pt-4 font-mono text-xs text-soft-grey">
                <span className="font-semibold text-warm-white">Stack:</span>{' '}
                {selectedProject.stack.join(' · ')}
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 border-t border-border-grey pt-5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-5 py-2 text-sm font-semibold text-warm-white transition-colors hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedProject(null);
                  onNavigate('contact');
                }}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
              >
                <span>Request a Similar Build</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
