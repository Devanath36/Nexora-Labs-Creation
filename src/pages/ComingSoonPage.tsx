import {useEffect, useState, type FormEvent} from 'react';
import {X} from 'lucide-react';
import {
  calculateLaunchCountdown,
  OFFICIAL_LAUNCH_CONFIG,
  padCountdownUnit,
  type LaunchCountdownSnapshot,
  type LaunchGateState,
} from '../config/launchConfig';
import {apiUrl} from '../config/apiBase';
import {BrandLogo} from '../components/common/BrandLogo';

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
  const [countdown, setCountdown] = useState<LaunchCountdownSnapshot>(() =>
    calculateLaunchCountdown(
      Date.now() +
        (typeof initialServerNowMs === 'number'
          ? initialServerNowMs - Date.now()
          : 0),
      OFFICIAL_LAUNCH_CONFIG.targetTimestampMs
    )
  );
  const [activating, setActivating] = useState(false);

  // Notify Me modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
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
    if (!modalOpen) return;
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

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
        setFeedback({
          kind: 'success',
          message:
            data.message ||
            "You're registered! We'll notify you when Nexora Labs Creation launches.",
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
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-obsidian text-warm-white">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(65% 48% at 50% 0%, rgba(184, 149, 90, 0.16) 0%, rgba(8, 9, 9, 0) 70%), radial-gradient(50% 42% at 50% 100%, rgba(215, 189, 138, 0.08) 0%, rgba(8, 9, 9, 0) 75%)',
        }}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 py-12">
        <div className="mb-8">
          <BrandLogo variant="horizontal" tone="primary" size="footer" />
        </div>

        <section
          aria-labelledby="spa-coming-soon-heading"
          className="relative w-full overflow-hidden rounded-2xl border border-gold/40 bg-gradient-to-b from-graphite/90 via-charcoal to-obsidian px-6 py-10 text-center shadow-[0_28px_80px_-24px_rgba(0,0,0,0.9),0_0_60px_-24px_rgba(184,149,90,0.25)] sm:px-10 sm:py-12"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-gold-champagne to-transparent"
          />

          <div className="mb-5 flex justify-center">
            <span
              aria-live="polite"
              className="inline-flex items-center rounded-full border border-gold/45 bg-gold/10 px-4 py-1.5 font-mono text-xs font-semibold tracking-[0.14em] text-gold-champagne uppercase"
            >
              {isLive ? "We're Live!" : 'Launching Soon'}
            </span>
          </div>

          <h1
            id="spa-coming-soon-heading"
            className="font-display text-3xl font-bold tracking-tight text-warm-white sm:text-5xl"
          >
            {isLive
              ? `${OFFICIAL_LAUNCH_CONFIG.projectName} Is Live!`
              : 'Something New Is Coming!'}
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-soft-grey sm:text-lg">
            A new journey is about to begin.{' '}
            <strong className="font-semibold text-gold-champagne">
              We're Going Live Soon.
            </strong>{' '}
            {OFFICIAL_LAUNCH_CONFIG.projectName} launches on{' '}
            <strong className="font-semibold text-gold-champagne">
              {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay}
            </strong>{' '}
            at{' '}
            <strong className="font-semibold text-gold-champagne">
              {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
              {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}
            </strong>
            .
          </p>

          <div
            aria-live="off"
            className="mx-auto mt-9 grid max-w-2xl grid-cols-2 gap-3.5 sm:grid-cols-4 sm:gap-4"
          >
            {timeUnits.map((unit) => (
              <div
                key={unit.label}
                className="flex flex-col items-center justify-center rounded-2xl border border-gold/35 bg-gradient-to-b from-charcoal to-obsidian px-3 py-6 shadow-[inset_0_1px_0_rgba(215,189,138,0.12),0_0_28px_-18px_rgba(184,149,90,0.35)]"
              >
                <span className="font-mono text-3xl font-bold tracking-tight text-warm-white tabular-nums sm:text-5xl">
                  {padCountdownUnit(unit.value)}
                </span>
                <span className="mt-2.5 font-mono text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">
                  {unit.label}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-7 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setModalOpen(true);
              }}
              className="inline-flex min-h-12 w-full max-w-[300px] items-center justify-center gap-2.5 rounded-full border border-gold-champagne/55 bg-gradient-to-br from-gold-champagne to-gold px-6 py-3 text-sm font-bold text-obsidian shadow-[0_10px_28px_-8px_rgba(184,149,90,0.55),0_0_24px_-6px_rgba(215,189,138,0.35)] transition-all duration-150 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-[0_16px_34px_-8px_rgba(184,149,90,0.7)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-champagne cursor-pointer"
            >
              <span aria-hidden="true">🔔</span>
              <span>Notify Me for Launch</span>
            </button>
          </div>

          <div className="mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-3 border-t border-border-grey pt-6 text-left sm:grid-cols-3">
            <div className="rounded-xl border border-border-grey bg-obsidian/70 px-4 py-3">
              <span className="block font-mono text-[11px] tracking-wider text-soft-grey uppercase">
                Launch Date
              </span>
              <span className="mt-1 block font-mono text-sm font-semibold text-gold-champagne">
                {OFFICIAL_LAUNCH_CONFIG.launchDateDisplay}
              </span>
            </div>
            <div className="rounded-xl border border-border-grey bg-obsidian/70 px-4 py-3">
              <span className="block font-mono text-[11px] tracking-wider text-soft-grey uppercase">
                Launch Time
              </span>
              <span className="mt-1 block font-mono text-sm font-semibold text-gold-champagne">
                {OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay}{' '}
                {OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation}
              </span>
            </div>
            <div className="rounded-xl border border-border-grey bg-obsidian/70 px-4 py-3">
              <span className="block font-mono text-[11px] tracking-wider text-soft-grey uppercase">
                Timezone
              </span>
              <span className="mt-1 block font-mono text-sm font-semibold text-gold-champagne">
                {OFFICIAL_LAUNCH_CONFIG.ianaTimezone} (UTC+05:30)
              </span>
            </div>
          </div>

          <p className="mt-6 font-mono text-xs text-soft-grey">
            {isLive
              ? 'Verifying official launch activation with server...'
              : `Synchronized to server time (${OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay}).`}
          </p>
        </section>
      </main>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/85 p-5 backdrop-blur-xs"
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
                <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-gold uppercase">
                  06 January 2027 · 08:00 AM IST
                </p>
                <h2
                  id="spa-notify-modal-title"
                  className="mt-2 font-display text-2xl font-bold text-warm-white"
                >
                  Get Notified When We Launch!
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

            <p className="mt-3 text-sm leading-relaxed text-soft-grey">
              Enter your email address below and we will send you a single
              notification as soon as {OFFICIAL_LAUNCH_CONFIG.projectName} goes
              live.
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
                autoFocus
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 focus:border-gold-champagne focus:outline-none"
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-3.5 min-h-11 w-full rounded-xl bg-gradient-to-br from-gold-champagne to-gold px-5 py-2.5 text-sm font-bold text-obsidian transition-all hover:brightness-105 disabled:opacity-65 cursor-pointer"
              >
                {isSubmitting ? 'Subscribing...' : 'Subscribe'}
              </button>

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
                Your email will only be used to notify you about the Nexora Labs
                Creation launch.
              </p>
            </form>
          </div>
        </div>
      )}

      <footer className="relative z-10 border-t border-border-grey/60 px-5 py-5 text-center text-xs text-soft-grey">
        <strong className="font-semibold text-gold">
          A D Hub Studios Initiative
        </strong>{' '}
        · © 2027 {OFFICIAL_LAUNCH_CONFIG.projectName} · All Rights Reserved.
      </footer>
    </div>
  );
}
