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
  OFFICIAL_LAUNCH_CONFIG,
  padCountdownUnit,
  type LaunchCountdownSnapshot,
  type LaunchGateState,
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
      setCountdown(next);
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

      <main className="nx-cs-shell relative z-10 mx-auto flex min-h-0 min-w-0 w-full max-w-[min(88vw,1320px)] flex-1 flex-col items-center justify-center px-[clamp(12px,2.4vw,32px)] py-[clamp(8px,1.5dvh,22px)]">
        {/* Illuminated Brand Header */}
        <header className="nx-cs-header mb-[clamp(10px,1.8dvh,22px)] flex w-full min-w-0 max-w-full shrink-0 flex-col items-center text-center">
          <p className="nx-cs-eyebrow mb-[clamp(6px,1dvh,12px)] max-w-full break-words font-mono text-[clamp(0.56rem,1.2vw,0.78rem)] font-semibold tracking-[clamp(0.1em,0.28vw,0.24em)] text-gold-champagne/95 uppercase">
            THE NEXT GENERATION OF DIGITAL INNOVATION
          </p>
          <div className="nx-cs-lockup max-w-full min-w-0 rounded-2xl border border-gold/32 bg-charcoal/72 px-[clamp(14px,2.2vw,24px)] py-[clamp(6px,0.95dvh,11px)] backdrop-blur-md shadow-[0_0_24px_-12px_rgba(184,149,90,0.32)]">
            <BrandLogo variant="horizontal" tone="primary" size="nav" />
          </div>
        </header>

        {/* Main Futuristic Obsidian Glass Frame */}
        <section
          aria-labelledby="spa-coming-soon-heading"
          className="nx-cs-panel relative flex max-h-full min-h-0 min-w-0 w-full flex-col justify-center overflow-hidden rounded-[clamp(18px,2.2vw,28px)] border border-gold/38 bg-gradient-to-b from-graphite/85 via-charcoal/92 to-obsidian/96 px-[clamp(16px,4vw,56px)] py-[clamp(16px,2.8dvh,38px)] text-center backdrop-blur-xl shadow-[0_28px_72px_-24px_rgba(0,0,0,0.92),0_0_48px_-22px_rgba(184,149,90,0.2)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-gold-champagne to-transparent"
          />

          {/* Holographic Central Orbital Visualization */}
          <div className="nx-cs-core mb-[clamp(8px,1.6dvh,20px)] shrink-0">
            <Suspense
              fallback={
                <div className="mx-auto h-[clamp(64px,10.8dvh,112px)] w-[clamp(64px,10.8dvh,112px)]" />
              }
            >
              <LazyHolographicCore viewportFit />
            </Suspense>
          </div>

          <h1
            id="spa-coming-soon-heading"
            className="nx-cs-title font-display text-[clamp(1.45rem,min(4.1vw,4.7dvh),3.35rem)] font-bold leading-[1.06] tracking-tight text-warm-white"
          >
            {isLive
              ? `${OFFICIAL_LAUNCH_CONFIG.projectName} Is Live!`
              : 'SOMETHING NEW IS COMING.'}
          </h1>

          <p className="nx-cs-lead mx-auto mt-[clamp(8px,1.35dvh,16px)] max-w-[700px] text-[clamp(0.78rem,min(2.05vw,1.85dvh),1.08rem)] leading-[1.5] text-soft-grey">
            We&apos;re building something exciting. A new space for innovation,
            collaboration and digital possibilities. The next chapter begins soon.
          </p>

          <p className="nx-cs-schedule mt-[clamp(7px,1.2dvh,14px)] max-w-full break-words font-mono text-[clamp(0.66rem,min(1.7vw,1.55dvh),0.88rem)] font-semibold tracking-[0.08em] text-gold-champagne">
            {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay} ·{' '}
            {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
            {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation} (
            {OFFICIAL_LAUNCH_CONFIG.ianaTimezone})
          </p>

          {/* Glassmorphic Rolling Countdown Cards — Hero Focal Point */}
          <div
            aria-live="off"
            aria-label="Time remaining until official launch"
            className="nx-cs-grid mx-auto mt-[clamp(12px,2.3dvh,28px)] grid w-full max-w-[min(1080px,100%)] grid-cols-2 items-stretch gap-[clamp(10px,1.8vw,24px)] sm:grid-cols-4"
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

          {/* Prominent Gold Notify Me Button with Light Sweep Hover */}
          <div className="nx-cs-cta-row mt-[clamp(14px,2.3dvh,28px)] flex justify-center">
            <button
              type="button"
              onClick={handleOpenModal}
              className="nx-cs-cta group nx-notify-pulse relative inline-flex min-h-[clamp(42px,5.2dvh,52px)] w-full max-w-[340px] items-center justify-center gap-2.5 overflow-hidden rounded-full border border-gold-champagne/65 bg-gradient-to-br from-gold-champagne to-gold px-6 py-2.5 text-[clamp(0.76rem,1.55vw,0.94rem)] font-bold tracking-[0.06em] text-obsidian uppercase transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-champagne cursor-pointer"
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
          <div className="nx-cs-strip-wrap mx-auto mt-[clamp(14px,2.2dvh,26px)] w-full max-w-[min(1080px,100%)] border-t border-border-grey/85 pt-[clamp(12px,1.8dvh,20px)]">
            <ul className="nx-cs-strip grid grid-cols-2 items-stretch gap-[clamp(8px,1.25vw,16px)] font-mono text-[clamp(0.56rem,2.15vw,0.7rem)] font-semibold leading-[1.3] tracking-[clamp(0.04em,0.12vw,0.09em)] uppercase sm:grid-cols-4 sm:text-[clamp(0.56rem,0.96vw,0.76rem)] sm:tracking-[clamp(0.05em,0.1vw,0.1em)]">
              {TECH_FEATURE_PILLARS.map((item) => (
                <li
                  key={item}
                  className="nx-cs-strip-item flex min-w-0 items-center justify-center rounded-[12px] border border-border-grey/88 bg-obsidian/72 px-3 py-[clamp(8px,1.15dvh,13px)] text-center text-gold-champagne/94"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="nx-cs-note mt-[clamp(8px,1.3dvh,15px)] max-w-full break-words font-mono text-[clamp(0.58rem,1.2vw,0.72rem)] text-soft-grey">
            {isLive
              ? 'Verifying official launch activation with server...'
              : `Server-synchronized schedule: ${OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay}`}
          </p>
        </section>
      </main>

      {/* Notify Me for Launch Modal */}
      {modalOpen && (
        <div
          className="nx-cs-modal-backdrop fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-obsidian/85 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="spa-notify-modal-title"
            className="nx-cs-modal my-auto w-full max-w-md rounded-2xl border border-gold/45 bg-gradient-to-b from-graphite via-charcoal to-obsidian p-6 text-left shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">
                  06 January 2027 · 08:00 AM IST
                </p>
                <h2
                  id="spa-notify-modal-title"
                  className="nx-cs-modal-title mt-2 font-display text-2xl font-bold tracking-tight text-warm-white"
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
      <footer className="nx-cs-footer relative z-10 shrink-0 border-t border-border-grey/60 px-[clamp(14px,2.4vw,32px)] py-[clamp(9px,1.25dvh,15px)] text-center text-[clamp(0.64rem,1.25vw,0.78rem)] text-soft-grey">
        <div className="nx-cs-footer-inner mx-auto flex max-w-[min(88vw,1320px)] flex-col items-center justify-between gap-1.5 sm:flex-row sm:gap-4">
          <p>
            © 2027{' '}
            <strong className="font-semibold text-warm-white">
              {OFFICIAL_LAUNCH_CONFIG.projectName}
            </strong>{' '}
            · <span className="text-gold">{BRAND_INFO.affiliation}</span> · All
            Rights Reserved.
          </p>
          <div className="nx-cs-footer-links flex flex-wrap items-center justify-center gap-5">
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
