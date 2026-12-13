import {useEffect, useState, type KeyboardEvent} from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Quote,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import type {ProjectCaseStudy} from '../../types/studio';

interface ShowcaseCarouselProps {
  projects: ProjectCaseStudy[];
  onInspectProject: (project: ProjectCaseStudy) => void;
  onRequestSimilar: () => void;
}

export function ShowcaseCarousel({
  projects,
  onInspectProject,
  onRequestSimilar,
}: ShowcaseCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const total = projects.length;
  const activeProject = projects[activeIndex] ?? projects[0];

  const goToIndex = (nextIndex: number) => {
    if (total === 0) return;
    const normalized = ((nextIndex % total) + total) % total;
    setDirection(normalized >= activeIndex ? 1 : -1);
    setActiveIndex(normalized);
  };

  const handlePrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => (prev - 1 + total) % total);
  };

  const handleNext = () => {
    setDirection(1);
    setActiveIndex((prev) => (prev + 1) % total);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNext();
    }
  };

  useEffect(() => {
    if (prefersReducedMotion || isPaused || isInteracting || total <= 1) {
      return;
    }

    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % total);
    }, 7000);

    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPaused, isInteracting, total]);

  if (!activeProject) {
    return null;
  }

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Case Studies and Client Feedback Showcase"
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => setIsInteracting(false)}
      onFocusCapture={() => setIsInteracting(true)}
      onBlurCapture={() => setIsInteracting(false)}
      onKeyDown={handleKeyDown}
      className="mt-10"
    >
      {/* Carousel Toolbar: Counter, Play/Pause, Prev/Next */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <p className="font-mono text-xs font-semibold text-gold tabular-nums">
            Showcase {String(activeIndex + 1).padStart(2, '0')} /{' '}
            {String(total).padStart(2, '0')}
          </p>
          <span className="text-xs text-soft-grey">
            {activeProject.category} · {activeProject.clientLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!prefersReducedMotion && (
            <button
              type="button"
              onClick={() => setIsPaused((prev) => !prev)}
              aria-label={
                isPaused ? 'Resume showcase rotation' : 'Pause showcase rotation'
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 text-xs font-semibold text-warm-white transition-colors hover:border-gold hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
            >
              {isPaused ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous case study"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gold/70 bg-obsidian text-warm-white transition-colors hover:bg-gold hover:text-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Next case study"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gold/70 bg-obsidian text-warm-white transition-colors hover:bg-gold hover:text-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Text-Led Slide Frame */}
      <div className="overflow-hidden rounded-2xl border border-border-grey bg-obsidian">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeProject.id}
            initial={
              prefersReducedMotion
                ? false
                : {opacity: 0, x: direction * 24}
            }
            animate={{opacity: 1, x: 0}}
            exit={
              prefersReducedMotion
                ? undefined
                : {opacity: 0, x: direction * -24}
            }
            transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
            className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-stretch"
          >
            {/* Left Architectural Specification Panel (Image-Free) */}
            <div className="flex flex-col justify-between rounded-xl border border-border-grey bg-charcoal p-6 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between border-b border-border-grey pb-4">
                  <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                    Case Study {String(activeIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-medium text-soft-grey">
                    {activeProject.category}
                  </span>
                </div>

                <div className="mt-5">
                  <p className="text-xs font-semibold text-gold">
                    Core Deliverables
                  </p>
                  <ul className="mt-3 space-y-2.5 text-xs text-warm-white/90 sm:text-sm">
                    {activeProject.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-6 border-t border-border-grey pt-4">
                <p className="text-xs font-semibold text-gold">
                  Technology Stack
                </p>
                <p className="mt-2 font-mono text-xs leading-relaxed text-soft-grey">
                  {activeProject.stack.join(' · ')}
                </p>
              </div>
            </div>

            {/* Right Case Study Summary + Paired Testimonial Placeholder */}
            <div className="flex flex-col justify-between gap-6 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold text-gold">
                  {activeProject.category} · {activeProject.clientLabel}
                </p>
                <h3 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white sm:text-3xl">
                  {activeProject.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                  {activeProject.summary}
                </p>
                <p className="mt-4 border-t border-border-grey pt-4 text-xs leading-relaxed text-warm-white/85 sm:text-sm">
                  <span className="font-semibold text-gold">
                    Delivery Scope:
                  </span>{' '}
                  {activeProject.deliverySummary}
                </p>
              </div>

              {/* Paired Client Testimonial Placeholder */}
              <figure className="rounded-xl border border-gold/30 bg-graphite p-5 text-warm-white">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-gold">
                    Client Feedback · Editable Sample Placeholder
                  </span>
                  <Quote
                    className="h-4 w-4 shrink-0 text-gold"
                    aria-hidden="true"
                  />
                </div>
                <blockquote className="mt-3 text-sm leading-relaxed text-warm-white sm:text-base">
                  {activeProject.testimonialSample.quote}
                </blockquote>
                <figcaption className="mt-4 border-t border-border-grey pt-3">
                  <p className="font-display text-sm font-bold text-warm-white">
                    {activeProject.testimonialSample.authorPlaceholder}
                  </p>
                  <p className="text-xs text-soft-grey">
                    {activeProject.testimonialSample.rolePlaceholder}
                  </p>
                </figcaption>
              </figure>

              {/* Footer Row Actions */}
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-grey pt-4">
                <button
                  type="button"
                  onClick={() => onInspectProject(activeProject)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-4 py-2 text-xs font-semibold text-warm-white transition-all duration-150 hover:-translate-y-0.5 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inspect Full Brief
                </button>

                <button
                  type="button"
                  onClick={onRequestSimilar}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-all duration-150 hover:-translate-y-0.5 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Request Similar Build</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Slide Selectors */}
      <div
        role="tablist"
        aria-label="Choose a case study slide"
        className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        {projects.map((project, index) => {
          const isSelected = index === activeIndex;
          return (
            <button
              key={project.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => goToIndex(index)}
              className={`flex min-h-12 flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold cursor-pointer ${
                isSelected
                  ? 'border-gold bg-graphite text-warm-white'
                  : 'border-border-grey bg-obsidian/70 text-soft-grey hover:border-gold/50 hover:text-warm-white'
              }`}
            >
              <span className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                {String(index + 1).padStart(2, '0')} · {project.category}
              </span>
              <span className="mt-0.5 w-full truncate font-display text-xs font-semibold">
                {project.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
