import {lazy, Suspense, useEffect, useState} from 'react';
import {ArrowRight, Calendar, Clock, Globe2, Sparkles} from 'lucide-react';
import {
  calculateLaunchCountdown,
  calculateLaunchProgress,
  OFFICIAL_LAUNCH_CONFIG,
  padCountdownUnit,
  type LaunchCountdownSnapshot,
  type LaunchProgressSnapshot,
} from '../../config/launchConfig';
import type {NavigationOptions, PageRoute} from '../../types/studio';
import {AnimatedCountdownDigit} from '../launch/AnimatedCountdownDigit';

const LazyFuturisticBackdrop = lazy(
  () => import('../launch/FuturisticLaunchBackdrop')
);
const LazyHolographicCore = lazy(
  () => import('../launch/HolographicOrbitalCore')
);

const TECH_STRIP_ITEMS = [
  'DIGITAL INNOVATION',
  'INTELLIGENT TECHNOLOGY',
  'CREATIVE SOLUTIONS',
  'FUTURE-READY EXPERIENCES',
] as const;

interface LaunchCountdownSectionProps {
  targetTimestampMs?: number;
  onNavigate?: (page: PageRoute, options?: NavigationOptions) => void;
}

export function LaunchCountdownSection({
  targetTimestampMs = OFFICIAL_LAUNCH_CONFIG.targetTimestampMs,
  onNavigate,
}: LaunchCountdownSectionProps) {
  const [countdown, setCountdown] = useState<LaunchCountdownSnapshot>(() =>
    calculateLaunchCountdown(Date.now(), targetTimestampMs)
  );
  const [progress, setProgress] = useState<LaunchProgressSnapshot>(() =>
    calculateLaunchProgress(
      Date.now(),
      OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
      targetTimestampMs
    )
  );

  useEffect(() => {
    const syncCountdown = () => {
      const nowMs = Date.now();
      const next = calculateLaunchCountdown(nowMs, targetTimestampMs);
      const nextProgress = calculateLaunchProgress(
        nowMs,
        OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
        targetTimestampMs
      );
      setCountdown(next);
      setProgress(nextProgress);
      return next;
    };

    const current = syncCountdown();
    if (current.isLive) {
      return;
    }

    const intervalId = window.setInterval(() => {
      const next = syncCountdown();
      if (next.isLive) {
        window.clearInterval(intervalId);
      }
    }, 1000);

    const handleVisibilityOrFocus = () => {
      const next = syncCountdown();
      if (next.isLive) {
        window.clearInterval(intervalId);
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [targetTimestampMs]);

  const timeUnits = [
    {label: 'Days', value: countdown.days},
    {label: 'Hours', value: countdown.hours},
    {label: 'Minutes', value: countdown.minutes},
    {label: 'Seconds', value: countdown.seconds},
  ];

  const isLive = countdown.isLive;

  return (
    <section
      id="launch-announcement"
      aria-labelledby="launch-announcement-heading"
      className="border-b border-border-grey bg-graphite py-14 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-gold/40 bg-obsidian p-6 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.9)] sm:p-10 lg:p-12">
          <Suspense fallback={null}>
            <LazyFuturisticBackdrop variant="contained" className="opacity-70" />
          </Suspense>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] bg-gradient-to-r from-transparent via-gold-champagne to-transparent"
          />

          <div className="relative z-10 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
            {/* Editorial Launch Announcement */}
            <div className="lg:col-span-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="font-mono font-semibold tracking-[0.16em] text-gold uppercase">
                  THE NEXT GENERATION OF DIGITAL INNOVATION
                </span>
                <span aria-hidden="true" className="text-border-grey">
                  ·
                </span>
                <span
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 border-b border-gold/55 pb-0.5 font-mono font-semibold tracking-wide text-gold-champagne"
                  data-testid="launch-status-label"
                >
                  {isLive && (
                    <Sparkles
                      className="h-3.5 w-3.5 text-gold-champagne"
                      aria-hidden="true"
                    />
                  )}
                  <span>{isLive ? "We're Live!" : 'Launching Soon'}</span>
                </span>
              </div>

              <h2
                id="launch-announcement-heading"
                className="mt-4 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-4xl"
              >
                {isLive
                  ? `${OFFICIAL_LAUNCH_CONFIG.projectName} Is Live!`
                  : 'SOMETHING NEW IS COMING.'}
              </h2>

              <p className="mt-3 text-base leading-relaxed text-soft-grey sm:text-lg">
                {isLive
                  ? `Our official live launch has arrived. Discover ${OFFICIAL_LAUNCH_CONFIG.projectName} and explore our websites, web applications, design systems, and engineering services.`
                  : "We're building something exciting. A new space for innovation, collaboration and digital possibilities. The next chapter begins soon."}
              </p>

              <p className="mt-4 font-display text-base font-semibold text-gold-champagne sm:text-lg">
                {isLive
                  ? `Official Live Launch began on ${OFFICIAL_LAUNCH_CONFIG.launchDateNatural} at ${OFFICIAL_LAUNCH_CONFIG.launchTimeShort} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}.`
                  : `Official Launch: ${OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} at ${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}`}
              </p>

              {/* Structured Launch Metadata */}
              <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border-grey pt-5 text-xs sm:grid-cols-2">
                <div className="flex items-start gap-2.5">
                  <Calendar
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="text-soft-grey">Launch Date</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-warm-white">
                      {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Clock
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="text-soft-grey">Launch Time</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-warm-white">
                      {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
                      {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 sm:col-span-2">
                  <Globe2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                    aria-hidden="true"
                  />
                  <div>
                    <dt className="text-soft-grey">Official Timezone</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-warm-white">
                      {OFFICIAL_LAUNCH_CONFIG.timezoneName} ·{' '}
                      <span className="text-gold-champagne">
                        {OFFICIAL_LAUNCH_CONFIG.ianaTimezone}
                      </span>
                    </dd>
                  </div>
                </div>
              </dl>

              {isLive && onNavigate && (
                <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border-grey pt-5">
                  <button
                    type="button"
                    onClick={() => onNavigate('services')}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-xs font-semibold text-obsidian transition-colors duration-150 hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Explore Services</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('contact')}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-5 py-2.5 text-xs font-semibold text-warm-white transition-colors duration-150 hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Start a Project
                  </button>
                </div>
              )}
            </div>

            {/* Holographic Visual + Real-Time Countdown + Progress Bar */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-gold/30 bg-charcoal/75 p-5 backdrop-blur-md sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-4 border-b border-border-grey/80 pb-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-warm-white">
                      {isLive
                        ? 'Official Launch Active'
                        : 'Time Remaining Until Launch'}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-medium text-gold tabular-nums">
                      {OFFICIAL_LAUNCH_CONFIG.ianaTimezone} (UTC
                      {OFFICIAL_LAUNCH_CONFIG.utcOffset})
                    </p>
                  </div>

                  <Suspense fallback={<div className="h-16 w-16" />}>
                    <div className="shrink-0">
                      <LazyHolographicCore compact />
                    </div>
                  </Suspense>
                </div>

                <span className="sr-only">
                  {isLive
                    ? `We're Live! ${OFFICIAL_LAUNCH_CONFIG.projectName} launched on ${OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} at ${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}.`
                    : `Countdown to ${OFFICIAL_LAUNCH_CONFIG.projectName} launch on ${OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} at ${OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay} ${OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}.`}
                </span>

                <div
                  aria-live="off"
                  className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5"
                >
                  {timeUnits.map((unit) => (
                    <AnimatedCountdownDigit
                      key={unit.label}
                      label={unit.label}
                      value={padCountdownUnit(unit.value)}
                      isLive={isLive}
                      testId={`countdown-${unit.label.toLowerCase()}`}
                    />
                  ))}
                </div>

                {/* Real Launch Progress Bar */}
                <div className="mt-5 rounded-xl border border-border-grey/90 bg-obsidian/70 p-3.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="tracking-[0.12em] text-soft-grey uppercase">
                      Launch Trajectory Progress
                    </span>
                    <span
                      data-testid="launch-progress-percent"
                      className="font-semibold text-gold-champagne tabular-nums"
                    >
                      {progress.displayPercent}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Official launch timeline progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress.percentRounded}
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-graphite"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-gold via-gold-champagne to-warm-white transition-[width] duration-700"
                      style={{
                        width: `${Math.max(1.5, progress.percentExact).toFixed(2)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-soft-grey">
                  <span>
                    Target: {OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay}
                  </span>
                  <span className="text-gold-champagne">
                    {isLive ? '00:00:00:00 · Live' : 'Live IST Sync'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Technology Feature Strip */}
          <div className="relative z-10 mt-8 border-t border-border-grey/80 pt-5">
            <ul className="grid grid-cols-2 gap-2.5 text-center font-mono text-[10px] font-medium tracking-[0.16em] text-soft-grey uppercase sm:grid-cols-4 sm:text-[11px]">
              {TECH_STRIP_ITEMS.map((item) => (
                <li
                  key={item}
                  className="rounded-lg border border-border-grey/60 bg-charcoal/50 px-3 py-2 text-gold-champagne/90"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
