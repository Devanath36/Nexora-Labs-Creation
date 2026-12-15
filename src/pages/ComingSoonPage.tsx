import {lazy, Suspense, useEffect, useState, type FormEvent} from 'react';
import {
  Bell,
  CheckCircle2,
  Mail,
  MessageCircle,
  X,
} from 'lucide-react';
import {
  calculateLaunchCountdown,
  calculateLaunchProgress,
  OFFICIAL_LAUNCH_CONFIG,
  padCountdownUnit,
  type LaunchCountdownSnapshot,
  type LaunchGateState,
  type LaunchProgressSnapshot,
} from '../config/launchConfig';
import {apiUrl} from '../config/apiBase';
import {BRAND_INFO, OWNER_CONTACT_CONFIG} from '../data/studioContent';
import {BrandLogo} from '../components/common/BrandLogo';
import {AnimatedCountdownDigit} from '../components/launch/AnimatedCountdownDigit';

const LazyFuturisticBackdrop = lazy(
  () => import('../components/launch/FuturisticLaunchBackdrop')
);
const LazyHolographicCore = lazy(
  () => import('../components/launch/HolographicOrbitalCore')
);

const TECH_FEATURE_PILLARS = [
  'DIGITAL INNOVATION',
  'INTELLIGENT TECHNOLOGY',
  'CREATIVE SOLUTIONS',
  'FUTURE-READY EXPERIENCES',
] as const;

interface ComingSoonPageProps {
  initialServerNowMs?: number;
  onLaunchActivated?: (nextState: LaunchGateState) => void;
}

export function ComingSoonPage({
  initialServerNowMs,
  onLaunchActivated,
}: ComingSoonPageProps) {
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() =>
    typeof initialServerNowMs === 'number'
      ? initialServerNowMs - Date.now()
      : 0
  );
  const [countdown, setCountdown] = useState<LaunchCountdownSnapshot>(() => {
    const initialNow =
      Date.now() +
      (typeof initialServerNowMs === 'number'
        ? initialServerNowMs - Date.now()
        : 0);
    return calculateLaunchCountdown(
      initialNow,
      OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
    );
  });
  const [progress, setProgress] = useState<LaunchProgressSnapshot>(() => {
    const initialNow =
      Date.now() +
      (typeof initialServerNowMs === 'number'
        ? initialServerNowMs - Date.now()
        : 0);
    return calculateLaunchProgress(
      initialNow,
      OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
      OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
    );
  });
  const [activating, setActivating] = useState(false);

  // Notify Me modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [subscribedSuccess, setSubscribedSuccess] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (typeof initialServerNowMs === 'number') {
      setClockOffsetMs(initialServerNowMs - Date.now());
    }
  }, [initialServerNowMs]);

  useEffect(() => {
    let cancelled = false;

    const verifyWithServer = async () => {
      try {
        const res = await fetch(apiUrl('/api/launch-status'), {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as LaunchGateState;
        if (cancelled) return;
        if (typeof data.serverNowMs === 'number') {
          setClockOffsetMs(data.serverNowMs - Date.now());
        }
        if (data.isLive) {
          setActivating(true);
          if (onLaunchActivated) {
            onLaunchActivated(data);
          } else {
            window.location.replace('/');
          }
        }
      } catch {
        // Retry cleanly on next tick
      }
    };

    const tick = () => {
      const estimatedServerNow = Date.now() + clockOffsetMs;
      const next = calculateLaunchCountdown(
        estimatedServerNow,
        OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
      );
      const nextProgress = calculateLaunchProgress(
        estimatedServerNow,
        OFFICIAL_LAUNCH_CONFIG.countdownStartMs,
        OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
      );
      setCountdown(next);
      setProgress(nextProgress);
      if (next.isLive && !activating) {
        setActivating(true);
        void verifyWithServer();
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 1000);
    const onFocusOrVisible = () => {
      if (!document.hidden) {
        void verifyWithServer();
      }
    };
    window.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [clockOffsetMs, activating, onLaunchActivated]);

  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const handleOpenModal = () => {
    setFeedback(null);
    setSubscribedSuccess(false);
    setModalOpen(true);
  };

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setFeedback({
        kind: 'error',
        message: 'Please enter a valid email address.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/launch-notifications/subscribe'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: trimmed}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        subscribed?: boolean;
        alreadySubscribed?: boolean;
        message?: string;
        error?: string;
      };

      if (res.ok && data.subscribed) {
        setSubscribedSuccess(true);
        setFeedback({
          kind: 'success',
          message:
            data.message ||
            "Thank you for joining us. We'll notify you when Nexora Labs Creation goes live on 6 January 2027 at 8:00 AM IST.",
        });
        setEmail('');
        return;
      }

      if (res.status === 409 && data.alreadySubscribed) {
        setFeedback({
          kind: 'info',
          message:
            data.message ||
            'This email address is already registered for our launch notification.',
        });
        return;
      }

      setFeedback({
        kind: 'error',
        message:
          data.error || 'Unable to register right now. Please try again.',
      });
    } catch {
      setFeedback({
        kind: 'error',
        message:
          'Unable to connect to the subscription service right now. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const timeUnits = [
    {label: 'Days', value: countdown.days},
    {label: 'Hours', value: countdown.hours},
    {label: 'Minutes', value: countdown.minutes},
    {label: 'Seconds', value: countdown.seconds},
  ];

  const isLive = countdown.isLive || activating;

  return (
    <div className="relative flex h-dvh max-h-dvh w-full flex-col justify-between overflow-hidden overscroll-none bg-obsidian text-warm-white [padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]">
      <Suspense fallback={null}>
        <LazyFuturisticBackdrop variant="fullpage" />
      </Suspense>

      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-[900px] flex-1 flex-col items-center justify-center px-[clamp(12px,3vw,24px)] py-[clamp(6px,1.2dvh,14px)]">
        {/* Illuminated Brand Header */}
        <div className="mb-[clamp(6px,1.2dvh,14px)] flex shrink-0 flex-col items-center text-center">
          <p className="mb-[clamp(4px,0.8dvh,9px)] font-mono text-[clamp(0.52rem,1.45vw,0.66rem)] font-semibold tracking-[clamp(0.12em,0.32vw,0.24em)] text-gold-champagne/90 uppercase">
            THE NEXT GENERATION OF DIGITAL INNOVATION
          </p>
          <div className="rounded-[14px] border border-gold/28 bg-charcoal/70 px-[clamp(12px,2vw,18px)] py-[clamp(5px,0.75dvh,8px)] backdrop-blur-md shadow-[0_0_18px_-12px_rgba(184,149,90,0.28)]">
            <BrandLogo variant="horizontal" tone="primary" size="nav" />
          </div>
        </div>

        {/* Main Futuristic Obsidian Glass Frame */}
        <section
          aria-labelledby="spa-coming-soon-heading"
          className="relative flex max-h-full w-full flex-col justify-center overflow-hidden rounded-[clamp(18px,2.4vw,24px)] border border-gold/36 bg-gradient-to-b from-graphite/85 via-charcoal/90 to-obsidian/95 px-[clamp(14px,3vw,36px)] py-[clamp(12px,2dvh,26px)] text-center backdrop-blur-xl shadow-[0_24px_64px_-24px_rgba(0,0,0,0.9),0_0_36px_-22px_rgba(184,149,90,0.18)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-gold-champagne to-transparent"
          />

          {/* Holographic Central Orbital Visualization */}
          <div className="mb-[clamp(6px,1.2dvh,14px)] shrink-0">
            <Suspense
              fallback={
                <div className="mx-auto h-[clamp(56px,9.5dvh,96px)] w-[clamp(56px,9.5dvh,96px)]" />
              }
            >
              <LazyHolographicCore viewportFit />
            </Suspense>
          </div>

          <h1
            id="spa-coming-soon-heading"
            className="font-display text-[clamp(1.22rem,min(4.2vw,4dvh),2.7rem)] font-bold leading-[1.06] tracking-tight text-warm-white"
          >
            {isLive
              ? `${OFFICIAL_LAUNCH_CONFIG.projectName} Is Live!`
              : 'SOMETHING NEW IS COMING.'}
          </h1>

          <p className="mx-auto mt-[clamp(5px,0.9dvh,11px)] max-w-[560px] text-[clamp(0.71rem,min(2.15vw,1.55dvh),0.96rem)] leading-[1.4] text-soft-grey">
            We&apos;re building something exciting. A new space for innovation,
            collaboration and digital possibilities. The next chapter begins soon.
          </p>

          <p className="mt-[clamp(4px,0.8dvh,10px)] font-mono text-[clamp(0.6rem,min(1.8vw,1.32dvh),0.78rem)] font-semibold tracking-[0.07em] text-gold-champagne">
            {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} ·{' '}
            {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
            {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation} (
            {OFFICIAL_LAUNCH_CONFIG.ianaTimezone})
          </p>

          {/* Glassmorphic Rolling Countdown Cards */}
          <div
            aria-live="off"
            aria-label="Time remaining until official launch"
            className="mx-auto mt-[clamp(8px,1.5dvh,18px)] grid w-full max-w-[700px] grid-cols-4 items-stretch gap-[clamp(6px,1.4vw,16px)]"
          >
            {timeUnits.map((unit) => (
              <AnimatedCountdownDigit
                key={unit.label}
                label={unit.label}
                value={padCountdownUnit(unit.value)}
                isLive={isLive}
                viewportFit
              />
            ))}
          </div>

          {/* Dynamic Real Launch Trajectory Progress Bar */}
          <div className="mx-auto mt-[clamp(7px,1.25dvh,15px)] w-full max-w-[700px] rounded-[14px] border border-gold/25 bg-obsidian/70 px-3.5 py-[clamp(7px,1dvh,11px)] backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2 font-mono text-[clamp(0.58rem,1.4vw,0.68rem)]">
              <span className="tracking-[0.14em] text-soft-grey uppercase">
                Launch Progress
              </span>
              <span className="text-right font-semibold text-gold-champagne tabular-nums">
                {progress.displayPercent} Complete
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Real-time countdown progress to official launch"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percentRounded}
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-graphite"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold via-gold-champagne to-warm-white transition-[width] duration-700"
                style={{
                  width: `${Math.max(1.5, progress.percentExact).toFixed(2)}%`,
                }}
              />
            </div>
          </div>

          {/* Prominent Gold Notify Me Button with Light Sweep Hover */}
          <div className="mt-[clamp(8px,1.35dvh,16px)] flex justify-center">
            <button
              type="button"
              onClick={handleOpenModal}
              className="group nx-notify-pulse relative inline-flex min-h-[clamp(36px,4.6dvh,45px)] w-full max-w-[280px] items-center justify-center gap-2 overflow-hidden rounded-full border border-gold-champagne/62 bg-gradient-to-br from-gold-champagne to-gold px-5 py-2 text-[clamp(0.72rem,1.8vw,0.84rem)] font-bold tracking-[0.06em] text-obsidian uppercase transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-champagne cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/42 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]"
              />
              <Bell className="relative z-10 h-4 w-4" aria-hidden="true" />
              <span className="relative z-10">NOTIFY ME FOR LAUNCH</span>
            </button>
          </div>

          {/* Technology Feature Strip — Full Label Visibility, Zero Truncation */}
          <div className="mx-auto mt-[clamp(8px,1.35dvh,16px)] w-full max-w-[700px] border-t border-border-grey/80 pt-[clamp(8px,1.1dvh,14px)]">
            <ul className="grid grid-cols-2 items-stretch gap-[clamp(5px,1vw,10px)] font-mono text-[clamp(0.51rem,2.1vw,0.61rem)] font-semibold leading-[1.25] tracking-[clamp(0.03em,0.12vw,0.08em)] uppercase sm:grid-cols-4 sm:text-[clamp(0.5rem,1.02vw,0.61rem)] sm:tracking-[clamp(0.04em,0.1vw,0.08em)]">
              {TECH_FEATURE_PILLARS.map((item) => (
                <li
                  key={item}
                  className="flex min-w-0 items-center justify-center rounded-[10px] border border-border-grey/80 bg-obsidian/68 px-2 py-[clamp(5px,0.8dvh,8px)] text-center text-gold-champagne/92"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-[clamp(5px,0.85dvh,10px)] font-mono text-[clamp(0.55rem,1.35vw,0.66rem)] text-soft-grey">
            {isLive
              ? 'Verifying official launch activation with server...'
              : `Server-synchronized schedule: ${OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay}`}
          </p>
        </section>
      </main>

      {/* Notify Me for Launch Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-obsidian/85 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="spa-notify-modal-title"
            className="w-full max-w-md rounded-2xl border border-gold/45 bg-gradient-to-b from-graphite via-charcoal to-obsidian p-6 text-left shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">
                  06 January 2027 · 08:00 AM IST
                </p>
                <h2
                  id="spa-notify-modal-title"
                  className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white"
                >
                  {subscribedSuccess
                    ? "YOU'RE ON THE LIST!"
                    : 'BE THE FIRST TO KNOW.'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close launch notification dialog"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-obsidian text-soft-grey transition-colors hover:border-gold hover:text-warm-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {subscribedSuccess ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-gold-champagne/55 bg-gold/10 p-4 text-sm leading-relaxed text-gold-champagne">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-gold-champagne"
                    aria-hidden="true"
                  />
                  <p>
                    Thank you for joining us. We&apos;ll notify you when{' '}
                    {OFFICIAL_LAUNCH_CONFIG.projectName} goes live on{' '}
                    {OFFICIAL_LAUNCH_CONFIG.launchDateNatural} at{' '}
                    {OFFICIAL_LAUNCH_CONFIG.launchTimeShort}{' '}
                    {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-11 w-full rounded-xl bg-gradient-to-br from-gold-champagne to-gold px-5 py-2.5 text-sm font-bold text-obsidian transition-all hover:brightness-105 cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <p className="mt-3 text-sm leading-relaxed text-soft-grey">
                  Get notified when {OFFICIAL_LAUNCH_CONFIG.projectName}{' '}
                  officially goes live.
                </p>

                <form onSubmit={handleSubscribe} noValidate className="mt-5">
                  <label
                    htmlFor="spa-notify-email"
                    className="mb-2 block font-mono text-xs font-semibold text-warm-white"
                  >
                    Email Address
                  </label>
                  <input
                    id="spa-notify-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    aria-label="Email address for launch notification"
                    autoFocus
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 focus:border-gold-champagne focus:outline-none"
                  />

                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="min-h-11 flex-1 rounded-xl bg-gradient-to-br from-gold-champagne to-gold px-5 py-2.5 text-sm font-bold text-obsidian transition-all hover:brightness-105 disabled:opacity-65 cursor-pointer"
                    >
                      {isSubmitting ? 'Submitting...' : 'Notify Me'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="min-h-11 rounded-xl border border-border-grey bg-obsidian px-5 py-2.5 text-sm font-semibold text-soft-grey transition-colors hover:border-gold/60 hover:text-warm-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  {feedback && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`mt-3.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${
                        feedback.kind === 'success'
                          ? 'border-gold-champagne/55 bg-gold/10 text-gold-champagne'
                          : feedback.kind === 'info'
                            ? 'border-gold/45 bg-graphite/90 text-warm-white'
                            : 'border-red-500/45 bg-red-950/30 text-red-200'
                      }`}
                    >
                      {feedback.message}
                    </div>
                  )}

                  <p className="mt-3.5 text-xs leading-relaxed text-soft-grey">
                    Your email will only be used for Nexora Labs Creation launch
                    notifications.
                  </p>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Footer with verified direct contacts only — zero links to unreleased pages */}
      <footer className="relative z-10 shrink-0 border-t border-border-grey/60 px-4 py-[clamp(7px,1.1dvh,13px)] text-center text-[clamp(0.62rem,1.5vw,0.74rem)] text-soft-grey">
        <div className="mx-auto flex max-w-[900px] flex-col items-center justify-between gap-1.5 sm:flex-row sm:gap-3">
          <p>
            © 2027{' '}
            <strong className="font-semibold text-warm-white">
              {OFFICIAL_LAUNCH_CONFIG.projectName}
            </strong>{' '}
            · <span className="text-gold">{BRAND_INFO.affiliation}</span> · All
            Rights Reserved.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href={`mailto:${OWNER_CONTACT_CONFIG.email}`}
              className="inline-flex items-center gap-1.5 text-soft-grey transition-colors hover:text-gold-champagne"
            >
              <Mail className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
              <span>Email Studio</span>
            </a>
            <a
              href={
                OWNER_CONTACT_CONFIG.whatsappChannelUrl ??
                'https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V'
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-soft-grey transition-colors hover:text-gold-champagne"
            >
              <MessageCircle
                className="h-3.5 w-3.5 text-gold"
                aria-hidden="true"
              />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
