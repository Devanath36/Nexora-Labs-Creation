import {
  OFFICIAL_LAUNCH_CONFIG,
  padCountdownUnit,
  type LaunchGateState,
} from './launchConfig.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderComingSoonHtml(
  gate: LaunchGateState,
  options?: {launchStatusUrl?: string}
): string {
  const {countdown} = gate;
  const daysStr = padCountdownUnit(countdown.days);
  const hoursStr = padCountdownUnit(countdown.hours);
  const minutesStr = padCountdownUnit(countdown.minutes);
  const secondsStr = padCountdownUnit(countdown.seconds);

  const safeServerNowMs = Math.trunc(gate.serverNowMs);
  const safeTargetMs = Math.trunc(gate.targetTimestampMs);
  const launchStatusUrl =
    options?.launchStatusUrl?.trim() || '/api/launch-status';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} — Coming Soon | Launching 06 January 2027</title>
    <meta name="description" content="Something New Is Coming! ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} goes live on ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchDateDisplay)} at ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay)} ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation)}." />
    <meta name="theme-color" content="#080909" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <style>
      :root {
        color-scheme: dark;
        --obsidian: #080909;
        --charcoal: #121313;
        --graphite: #1B1C1B;
        --gold: #B8955A;
        --gold-champagne: #D7BD8A;
        --warm-white: #F5F3EF;
        --soft-grey: #AAA9A3;
        --border-grey: #333330;
      }

      *, *::before, *::after {
        box-sizing: border-box;
      }

      html, body {
        margin: 0;
        min-height: 100%;
        background-color: var(--obsidian);
        color: var(--warm-white);
        font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      body {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        position: relative;
        overflow-x: hidden;
        background-image:
          radial-gradient(65% 48% at 50% 0%, rgba(184, 149, 90, 0.14) 0%, rgba(8, 9, 9, 0) 70%),
          radial-gradient(50% 42% at 50% 100%, rgba(215, 189, 138, 0.08) 0%, rgba(8, 9, 9, 0) 75%);
      }

      .grid-overlay {
        position: fixed;
        inset: 0;
        pointer-events: none;
        opacity: 0.22;
        background-image:
          linear-gradient(to right, rgba(184, 149, 90, 0.08) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(184, 149, 90, 0.08) 1px, transparent 1px);
        background-size: 64px 64px;
        mask-image: radial-gradient(ellipse at center, black 35%, transparent 80%);
      }

      .gate-shell {
        position: relative;
        z-index: 1;
        width: 100%;
        max-width: 960px;
        margin: 0 auto;
        padding: 40px 20px 32px;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }

      .brand-lockup {
        display: inline-flex;
        align-items: center;
        gap: 14px;
        margin-bottom: 28px;
      }

      .brand-wordmark {
        display: flex;
        flex-direction: column;
        line-height: 1;
      }

      .brand-title {
        font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
        font-weight: 700;
        font-size: 1.15rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--warm-white);
      }

      .brand-sub {
        margin-top: 5px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.68rem;
        font-weight: 500;
        letter-spacing: 0.28em;
        text-transform: uppercase;
        color: var(--gold);
      }

      .gate-panel {
        position: relative;
        width: 100%;
        border-radius: 22px;
        border: 1px solid rgba(184, 149, 90, 0.42);
        background: linear-gradient(165deg, rgba(27, 28, 27, 0.88) 0%, rgba(18, 19, 19, 0.96) 52%, rgba(8, 9, 9, 0.98) 100%);
        box-shadow:
          0 28px 80px -24px rgba(0, 0, 0, 0.9),
          0 0 60px -24px rgba(184, 149, 90, 0.25);
        padding: 36px 22px;
        text-align: center;
        overflow: hidden;
      }

      .gate-panel::before {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        top: 0;
        height: 2px;
        background: linear-gradient(90deg, transparent 0%, var(--gold) 28%, var(--gold-champagne) 50%, var(--gold) 72%, transparent 100%);
      }

      .badge-row {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 20px;
      }

      .launch-badge {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 14px;
        border-radius: 999px;
        border: 1px solid rgba(215, 189, 138, 0.45);
        background-color: rgba(184, 149, 90, 0.1);
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--gold-champagne);
      }

      h1 {
        margin: 0;
        font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
        font-weight: 700;
        font-size: clamp(2rem, 5vw, 3.35rem);
        line-height: 1.08;
        letter-spacing: -0.02em;
        color: var(--warm-white);
      }

      .lead-copy {
        margin: 16px auto 0;
        max-width: 580px;
        font-size: clamp(1rem, 2vw, 1.15rem);
        line-height: 1.65;
        color: var(--soft-grey);
      }

      .lead-copy strong {
        color: var(--gold-champagne);
        font-weight: 600;
      }

      .countdown-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 14px;
        margin: 34px auto 0;
        max-width: 700px;
      }

      .countdown-card {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 24px 14px;
        border-radius: 16px;
        border: 1px solid rgba(184, 149, 90, 0.34);
        background: linear-gradient(180deg, rgba(18, 19, 19, 0.96) 0%, rgba(8, 9, 9, 0.98) 100%);
        box-shadow:
          inset 0 1px 0 rgba(215, 189, 138, 0.12),
          0 12px 30px -16px rgba(0, 0, 0, 0.85),
          0 0 28px -18px rgba(184, 149, 90, 0.35);
      }

      .countdown-value {
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-weight: 700;
        font-size: clamp(2.15rem, 5vw, 3.25rem);
        line-height: 1;
        letter-spacing: -0.03em;
        font-variant-numeric: tabular-nums;
        color: var(--warm-white);
      }

      .countdown-label {
        margin-top: 10px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: var(--gold);
      }

      .notify-cta-row {
        margin: 28px auto 0;
        display: flex;
        justify-content: center;
      }

      .notify-launch-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        width: 100%;
        max-width: 300px;
        min-height: 48px;
        padding: 13px 26px;
        border-radius: 999px;
        border: 1px solid rgba(239, 224, 190, 0.55);
        background: linear-gradient(135deg, #D7BD8A 0%, #B8955A 100%);
        color: #080909;
        font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
        font-size: 0.95rem;
        font-weight: 700;
        letter-spacing: 0.01em;
        cursor: pointer;
        box-shadow:
          0 10px 28px -8px rgba(184, 149, 90, 0.55),
          0 0 24px -6px rgba(215, 189, 138, 0.35);
        transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
      }

      .notify-launch-btn:hover {
        transform: translateY(-2px);
        filter: brightness(1.06);
        box-shadow:
          0 16px 34px -8px rgba(184, 149, 90, 0.7),
          0 0 32px -4px rgba(215, 189, 138, 0.45);
      }

      .notify-launch-btn:active {
        transform: translateY(0);
      }

      .notify-launch-btn:focus-visible {
        outline: 2px solid var(--gold-champagne);
        outline-offset: 3px;
      }

      .notify-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 50;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background-color: rgba(8, 9, 9, 0.84);
        backdrop-filter: blur(6px);
      }

      .notify-modal-backdrop[hidden] {
        display: none;
      }

      .notify-modal {
        position: relative;
        width: 100%;
        max-width: 460px;
        border-radius: 20px;
        border: 1px solid rgba(184, 149, 90, 0.45);
        background: linear-gradient(170deg, #1B1C1B 0%, #121313 55%, #080909 100%);
        padding: 28px 24px;
        text-align: left;
        box-shadow:
          0 28px 70px -16px rgba(0, 0, 0, 0.95),
          0 0 42px -18px rgba(184, 149, 90, 0.35);
      }

      .notify-modal-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
      }

      .notify-modal-kicker {
        margin: 0;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.7rem;
        font-weight: 600;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--gold);
      }

      .notify-modal-title {
        margin: 8px 0 0;
        font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
        font-size: 1.5rem;
        font-weight: 700;
        line-height: 1.15;
        color: var(--warm-white);
      }

      .notify-modal-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: 10px;
        border: 1px solid var(--border-grey);
        background-color: var(--obsidian);
        color: var(--soft-grey);
        font-size: 1.15rem;
        cursor: pointer;
        flex-shrink: 0;
        transition: border-color 0.15s ease, color 0.15s ease;
      }

      .notify-modal-close:hover {
        border-color: var(--gold);
        color: var(--warm-white);
      }

      .notify-modal-desc {
        margin: 12px 0 0;
        font-size: 0.92rem;
        line-height: 1.55;
        color: var(--soft-grey);
      }

      .notify-form {
        margin-top: 20px;
      }

      .notify-label {
        display: block;
        margin-bottom: 8px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.74rem;
        font-weight: 600;
        letter-spacing: 0.06em;
        color: var(--warm-white);
      }

      .notify-input {
        width: 100%;
        min-height: 46px;
        padding: 11px 14px;
        border-radius: 12px;
        border: 1px solid var(--border-grey);
        background-color: var(--obsidian);
        color: var(--warm-white);
        font-family: inherit;
        font-size: 0.95rem;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .notify-input:focus {
        border-color: var(--gold-champagne);
        box-shadow: 0 0 0 3px rgba(184, 149, 90, 0.22);
      }

      .notify-submit-btn {
        margin-top: 14px;
        width: 100%;
        min-height: 46px;
        padding: 12px 20px;
        border-radius: 12px;
        border: none;
        background: linear-gradient(135deg, #D7BD8A 0%, #B8955A 100%);
        color: #080909;
        font-family: inherit;
        font-size: 0.95rem;
        font-weight: 700;
        cursor: pointer;
        transition: filter 0.15s ease, transform 0.15s ease;
      }

      .notify-submit-btn:hover:not(:disabled) {
        filter: brightness(1.06);
        transform: translateY(-1px);
      }

      .notify-submit-btn:disabled {
        opacity: 0.65;
        cursor: not-allowed;
      }

      .notify-feedback {
        margin-top: 14px;
        padding: 12px 14px;
        border-radius: 12px;
        font-size: 0.88rem;
        line-height: 1.5;
        border: 1px solid var(--border-grey);
      }

      .notify-feedback[hidden] {
        display: none;
      }

      .notify-feedback.is-success {
        border-color: rgba(215, 189, 138, 0.55);
        background-color: rgba(184, 149, 90, 0.12);
        color: var(--gold-champagne);
      }

      .notify-feedback.is-info {
        border-color: rgba(184, 149, 90, 0.45);
        background-color: rgba(27, 28, 27, 0.9);
        color: var(--warm-white);
      }

      .notify-feedback.is-error {
        border-color: rgba(239, 68, 68, 0.5);
        background-color: rgba(127, 29, 29, 0.25);
        color: #FCA5A5;
      }

      .notify-privacy {
        margin: 14px 0 0;
        font-size: 0.78rem;
        line-height: 1.5;
        color: var(--soft-grey);
      }

      .schedule-strip {
        margin: 32px auto 0;
        padding-top: 22px;
        max-width: 700px;
        border-top: 1px solid var(--border-grey);
        display: grid;
        grid-template-columns: 1fr;
        gap: 12px;
        text-align: left;
      }

      .schedule-cell {
        border: 1px solid var(--border-grey);
        border-radius: 12px;
        background-color: rgba(8, 9, 9, 0.7);
        padding: 12px 16px;
      }

      .schedule-key {
        display: block;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.68rem;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--soft-grey);
      }

      .schedule-val {
        display: block;
        margin-top: 4px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.86rem;
        font-weight: 600;
        color: var(--gold-champagne);
      }

      .status-note {
        margin: 22px auto 0;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 0.75rem;
        color: var(--soft-grey);
      }

      .gate-footer {
        position: relative;
        z-index: 1;
        text-align: center;
        padding: 18px 20px 26px;
        font-size: 0.78rem;
        color: var(--soft-grey);
        border-top: 1px solid rgba(51, 51, 48, 0.55);
      }

      .gate-footer strong {
        color: var(--gold);
        font-weight: 600;
      }

      @media (min-width: 640px) {
        .gate-panel {
          padding: 48px 42px;
        }
        .countdown-grid {
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 18px;
        }
        .schedule-strip {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
      }
    </style>
  </head>
  <body>
    <div class="grid-overlay" aria-hidden="true"></div>

    <main class="gate-shell">
      <div class="brand-lockup" aria-label="${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)}">
        <svg viewBox="0 0 64 54" width="44" height="38" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="nx-g-bright" x1="8" y1="4" x2="54" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#EFE0BE" />
              <stop offset="48%" stop-color="#D7BD8A" />
              <stop offset="100%" stop-color="#B8955A" />
            </linearGradient>
            <linearGradient id="nx-g-deep" x1="4" y1="20" x2="42" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#C4A063" />
              <stop offset="100%" stop-color="#8A6C39" />
            </linearGradient>
            <linearGradient id="nx-g-white" x1="32" y1="4" x2="56" y2="46" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#F5F3EF" />
              <stop offset="100%" stop-color="#D6D0C5" />
            </linearGradient>
          </defs>
          <polygon points="4,43 14.5,19 21,32.5 12.5,43" fill="url(#nx-g-deep)" />
          <polygon points="14.5,19 24.5,38 19.5,43 15.2,33.5" fill="url(#nx-g-bright)" />
          <polygon points="49.5,19 39.5,38 44.5,43 48.8,33.5" fill="url(#nx-g-bright)" />
          <polygon points="60,43 49.5,19 43,32.5 51.5,43" fill="url(#nx-g-white)" fill-opacity="0.94" />
          <polygon points="32,3 17.5,43 27.5,34.5 32,20" fill="url(#nx-g-bright)" />
          <polygon points="32,3 32,20 37,34 46.5,43" fill="url(#nx-g-white)" />
          <polygon points="23.5,43 32,24 40.5,43 36,43 32,33.5 28,43" fill="#080909" />
          <polygon points="28,43 32,33.5 36,43" fill="url(#nx-g-deep)" fill-opacity="0.85" />
          <polygon points="9,48.5 32,45.8 55,48.5 32,50.4" fill="url(#nx-g-bright)" />
        </svg>
        <div class="brand-wordmark">
          <span class="brand-title">Nexora Labs</span>
          <span class="brand-sub">Creation</span>
        </div>
      </div>

      <section class="gate-panel" aria-labelledby="coming-soon-heading">
        <div class="badge-row">
          <span id="launch-badge" class="launch-badge" aria-live="polite">
            Launching Soon
          </span>
        </div>

        <h1 id="coming-soon-heading">Something New Is Coming!</h1>

        <p id="launch-subtitle" class="lead-copy">
          A new journey is about to begin. <strong>We're Going Live Soon.</strong><br />
          ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} officially opens on
          <strong>${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchDateDisplay)}</strong> at
          <strong>${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay)} ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation)}</strong>.
        </p>

        <div class="countdown-grid" aria-live="off" aria-label="Time remaining until official launch">
          <div class="countdown-card">
            <span id="cd-days" class="countdown-value">${daysStr}</span>
            <span class="countdown-label">Days</span>
          </div>
          <div class="countdown-card">
            <span id="cd-hours" class="countdown-value">${hoursStr}</span>
            <span class="countdown-label">Hours</span>
          </div>
          <div class="countdown-card">
            <span id="cd-minutes" class="countdown-value">${minutesStr}</span>
            <span class="countdown-label">Minutes</span>
          </div>
          <div class="countdown-card">
            <span id="cd-seconds" class="countdown-value">${secondsStr}</span>
            <span class="countdown-label">Seconds</span>
          </div>
        </div>

        <div class="notify-cta-row">
          <button type="button" id="open-notify-modal-btn" class="notify-launch-btn">
            <span aria-hidden="true">🔔</span>
            <span>Notify Me for Launch</span>
          </button>
        </div>

        <div class="schedule-strip">
          <div class="schedule-cell">
            <span class="schedule-key">Launch Date</span>
            <span class="schedule-val">${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchDateDisplay)}</span>
          </div>
          <div class="schedule-cell">
            <span class="schedule-key">Launch Time</span>
            <span class="schedule-val">${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay)} ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation)}</span>
          </div>
          <div class="schedule-cell">
            <span class="schedule-key">Timezone</span>
            <span class="schedule-val">${escapeHtml(OFFICIAL_LAUNCH_CONFIG.ianaTimezone)} (UTC+05:30)</span>
          </div>
        </div>

        <p id="launch-sync-note" class="status-note">
          Synchronized to official server time (${escapeHtml(OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay)}).
        </p>
      </section>
    </main>

    <div id="notify-modal-backdrop" class="notify-modal-backdrop" hidden>
      <div class="notify-modal" role="dialog" aria-modal="true" aria-labelledby="notify-modal-title">
        <div class="notify-modal-header">
          <div>
            <p class="notify-modal-kicker">06 January 2027 · 08:00 AM IST</p>
            <h2 id="notify-modal-title" class="notify-modal-title">Get Notified When We Launch!</h2>
          </div>
          <button type="button" id="close-notify-modal-btn" class="notify-modal-close" aria-label="Close launch notification dialog">×</button>
        </div>

        <p class="notify-modal-desc">
          Enter your email address below and we will send you a single notification as soon as ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} goes live.
        </p>

        <form id="notify-subscribe-form" class="notify-form" novalidate>
          <label for="notify-email-input" class="notify-label">Email Address</label>
          <input
            id="notify-email-input"
            name="email"
            type="email"
            inputmode="email"
            autocomplete="email"
            placeholder="you@example.com"
            required
            class="notify-input"
          />

          <button type="submit" id="notify-submit-btn" class="notify-submit-btn">Subscribe</button>

          <div id="notify-feedback" class="notify-feedback" role="status" aria-live="polite" hidden></div>

          <p class="notify-privacy">
            Your email will only be used to notify you about the Nexora Labs Creation launch.
          </p>
        </form>
      </div>
    </div>

    <footer class="gate-footer">
      <strong>A D Hub Studios Initiative</strong> · © 2027 ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} · All Rights Reserved.
    </footer>

    <script>
      (function () {
        var SERVER_NOW_MS = ${safeServerNowMs};
        var TARGET_MS = ${safeTargetMs};
        var STATUS_URL = ${JSON.stringify(launchStatusUrl)};
        var clockOffsetMs = SERVER_NOW_MS - Date.now();
        var activating = false;

        var elDays = document.getElementById('cd-days');
        var elHours = document.getElementById('cd-hours');
        var elMinutes = document.getElementById('cd-minutes');
        var elSeconds = document.getElementById('cd-seconds');
        var elBadge = document.getElementById('launch-badge');
        var elHeading = document.getElementById('coming-soon-heading');
        var elNote = document.getElementById('launch-sync-note');

        function pad(n) {
          return String(Math.max(0, Math.floor(n))).padStart(2, '0');
        }

        function setZeros() {
          if (elDays) elDays.textContent = '00';
          if (elHours) elHours.textContent = '00';
          if (elMinutes) elMinutes.textContent = '00';
          if (elSeconds) elSeconds.textContent = '00';
        }

        function confirmAndEnterLiveSite() {
          if (activating) return;
          activating = true;
          setZeros();
          if (elBadge) elBadge.textContent = "We're Live!";
          if (elHeading) elHeading.textContent = 'Nexora Labs Creation Is Live!';
          if (elNote) elNote.textContent = 'Verifying official launch activation with server...';

          function pollStatus() {
            fetch(STATUS_URL, { cache: 'no-store' })
              .then(function (res) { return res.ok ? res.json() : null; })
              .then(function (data) {
                if (data && typeof data.serverNowMs === 'number') {
                  clockOffsetMs = data.serverNowMs - Date.now();
                }
                if (data && data.isLive === true) {
                  window.location.replace('/');
                  return;
                }
                window.setTimeout(pollStatus, 1000);
              })
              .catch(function () {
                window.setTimeout(function () {
                  window.location.replace('/');
                }, 1500);
              });
          }

          pollStatus();
        }

        function tick() {
          var estimatedServerNow = Date.now() + clockOffsetMs;
          var remainingMs = Math.max(0, TARGET_MS - estimatedServerNow);
          if (remainingMs <= 0) {
            window.clearInterval(timerId);
            confirmAndEnterLiveSite();
            return;
          }

          var totalSec = Math.ceil(remainingMs / 1000);
          var days = Math.floor(totalSec / 86400);
          var hours = Math.floor((totalSec % 86400) / 3600);
          var minutes = Math.floor((totalSec % 3600) / 60);
          var seconds = totalSec % 60;

          if (elDays) elDays.textContent = pad(days);
          if (elHours) elHours.textContent = pad(hours);
          if (elMinutes) elMinutes.textContent = pad(minutes);
          if (elSeconds) elSeconds.textContent = pad(seconds);
        }

        var timerId = window.setInterval(tick, 1000);
        tick();

        window.addEventListener('visibilitychange', function () {
          if (!document.hidden && !activating) {
            fetch(STATUS_URL, { cache: 'no-store' })
              .then(function (res) { return res.ok ? res.json() : null; })
              .then(function (data) {
                if (!data) return;
                if (typeof data.serverNowMs === 'number') {
                  clockOffsetMs = data.serverNowMs - Date.now();
                }
                if (data.isLive === true) {
                  window.clearInterval(timerId);
                  confirmAndEnterLiveSite();
                } else {
                  tick();
                }
              })
              .catch(function () { tick(); });
          }
        });

        // Notify Me for Launch modal & API subscription workflow
        var SUBSCRIBE_URL = '/api/launch-notifications/subscribe';
        var openModalBtn = document.getElementById('open-notify-modal-btn');
        var modalBackdrop = document.getElementById('notify-modal-backdrop');
        var closeModalBtn = document.getElementById('close-notify-modal-btn');
        var subscribeForm = document.getElementById('notify-subscribe-form');
        var emailInput = document.getElementById('notify-email-input');
        var submitBtn = document.getElementById('notify-submit-btn');
        var feedbackBox = document.getElementById('notify-feedback');

        function setFeedback(kind, message) {
          if (!feedbackBox) return;
          feedbackBox.className = 'notify-feedback ' + (kind === 'success' ? 'is-success' : kind === 'info' ? 'is-info' : 'is-error');
          feedbackBox.textContent = message;
          feedbackBox.hidden = false;
        }

        function clearFeedback() {
          if (!feedbackBox) return;
          feedbackBox.hidden = true;
          feedbackBox.textContent = '';
        }

        function openNotifyModal() {
          if (!modalBackdrop) return;
          clearFeedback();
          modalBackdrop.hidden = false;
          if (emailInput) emailInput.focus();
        }

        function closeNotifyModal() {
          if (!modalBackdrop) return;
          modalBackdrop.hidden = true;
          if (openModalBtn) openModalBtn.focus();
        }

        if (openModalBtn) {
          openModalBtn.addEventListener('click', openNotifyModal);
        }
        if (closeModalBtn) {
          closeModalBtn.addEventListener('click', closeNotifyModal);
        }
        if (modalBackdrop) {
          modalBackdrop.addEventListener('click', function (evt) {
            if (evt.target === modalBackdrop) {
              closeNotifyModal();
            }
          });
        }
        document.addEventListener('keydown', function (evt) {
          if (evt.key === 'Escape' && modalBackdrop && !modalBackdrop.hidden) {
            closeNotifyModal();
          }
        });

        if (subscribeForm) {
          subscribeForm.addEventListener('submit', function (evt) {
            evt.preventDefault();
            clearFeedback();
            var rawEmail = emailInput ? emailInput.value.trim() : '';
            var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
            if (!rawEmail || !emailPattern.test(rawEmail)) {
              setFeedback('error', 'Please enter a valid email address.');
              if (emailInput) emailInput.focus();
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.textContent = 'Subscribing...';
            }

            fetch(SUBSCRIBE_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: rawEmail }),
            })
              .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                  return { status: res.status, ok: res.ok, data: data };
                });
              })
              .then(function (result) {
                if (result.ok && result.data && result.data.subscribed) {
                  setFeedback('success', result.data.message || "You're registered! We'll notify you when we launch.");
                  if (emailInput) emailInput.value = '';
                  return;
                }
                if (result.status === 409 && result.data && result.data.alreadySubscribed) {
                  setFeedback('info', result.data.message || 'This email address is already registered for our launch notification.');
                  return;
                }
                setFeedback('error', (result.data && result.data.error) || 'Unable to register right now. Please try again.');
              })
              .catch(function () {
                setFeedback('error', 'Unable to connect to the subscription service right now. Please try again shortly.');
              })
              .finally(function () {
                if (submitBtn) {
                  submitBtn.disabled = false;
                  submitBtn.textContent = 'Subscribe';
                }
              });
          });
        }
      })();
    </script>
  </body>
</html>
`;
}
