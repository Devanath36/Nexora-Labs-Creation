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
  const {countdown, progress} = gate;
  const daysStr = padCountdownUnit(countdown.days);
  const hoursStr = padCountdownUnit(countdown.hours);
  const minutesStr = padCountdownUnit(countdown.minutes);
  const secondsStr = padCountdownUnit(countdown.seconds);

  const safeStartMs = Math.trunc(gate.countdownStartMs);
  const safeServerNowMs = Math.trunc(gate.serverNowMs);
  const safeTargetMs = Math.trunc(gate.targetTimestampMs);
  const initialPercentWidth = Math.max(1.5, progress.percentExact).toFixed(2);
  const launchStatusUrl =
    options?.launchStatusUrl?.trim() || '/api/launch-status';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} — Coming Soon | Launching 06 January 2027</title>
    <meta name="description" content="The next generation of digital innovation. ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} officially goes live on ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchDateDisplay)} at ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay)} ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation)}." />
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
        width: 100%;
        height: 100vh;
        height: 100dvh;
        max-height: 100vh;
        max-height: 100dvh;
        background-color: var(--obsidian);
        color: var(--warm-white);
        font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif;
        -webkit-font-smoothing: antialiased;
        overflow: hidden;
        overscroll-behavior: none;
      }

      body {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        position: relative;
        padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
      }

      /* Futuristic Background Layers */
      .nx-bg-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
        z-index: 0;
      }

      .nx-ambient-glow {
        position: absolute;
        inset: 0;
        background-image:
          radial-gradient(62% 46% at 50% 4%, rgba(184, 149, 90, 0.17) 0%, rgba(8, 9, 9, 0) 70%),
          radial-gradient(50% 42% at 50% 96%, rgba(215, 189, 138, 0.1) 0%, rgba(8, 9, 9, 0) 76%);
      }

      .nx-perspective-wrap {
        position: absolute;
        inset: 0;
        perspective: 540px;
        mask-image: linear-gradient(to bottom, transparent 16%, rgba(0, 0, 0, 0.85) 68%, transparent 100%);
      }

      @keyframes nx-grid-drift {
        0% { background-position: 0 0; }
        100% { background-position: 0 56px; }
      }

      .nx-perspective-grid {
        position: absolute;
        inset: -15% -25% -40% -25%;
        transform: rotateX(62deg);
        transform-origin: center 65%;
        background-image:
          linear-gradient(to right, rgba(184, 149, 90, 0.14) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(184, 149, 90, 0.14) 1px, transparent 1px);
        background-size: 56px 56px;
        animation: nx-grid-drift 12s linear infinite;
      }

      .nx-circuit-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0.36;
      }

      #nx-neural-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }

      @keyframes nx-scan-beam {
        0%, 100% { transform: translateY(-20%); opacity: 0.06; }
        50% { transform: translateY(115%); opacity: 0.22; }
      }

      .nx-scan-beam {
        position: absolute;
        inset-inline: 0;
        top: 0;
        height: 160px;
        background: linear-gradient(180deg, transparent 0%, rgba(184, 149, 90, 0.08) 50%, transparent 100%);
        animation: nx-scan-beam 11s ease-in-out infinite;
      }

      .nx-vignette {
        position: absolute;
        inset: 0;
        background: radial-gradient(ellipse at center, transparent 48%, rgba(8, 9, 9, 0.74) 100%);
      }

      /* Shell & Header */
      .gate-shell {
        position: relative;
        z-index: 1;
        width: 100%;
        max-width: 900px;
        margin: 0 auto;
        padding: clamp(6px, 1.2dvh, 14px) clamp(12px, 3vw, 24px);
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }

      .hero-eyebrow {
        margin: 0 0 clamp(4px, 0.8dvh, 9px);
        text-align: center;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.52rem, 1.45vw, 0.66rem);
        font-weight: 600;
        letter-spacing: clamp(0.12em, 0.32vw, 0.24em);
        text-transform: uppercase;
        color: rgba(215, 189, 138, 0.92);
        flex-shrink: 0;
      }

      .brand-lockup {
        display: inline-flex;
        align-items: center;
        gap: 11px;
        padding: clamp(5px, 0.75dvh, 8px) clamp(12px, 2vw, 18px);
        margin-bottom: clamp(6px, 1.2dvh, 14px);
        border-radius: 14px;
        border: 1px solid rgba(184, 149, 90, 0.28);
        background: rgba(18, 19, 19, 0.68);
        backdrop-filter: blur(10px);
        box-shadow: 0 0 18px -12px rgba(184, 149, 90, 0.28);
        flex-shrink: 0;
      }

      .brand-lockup svg {
        width: clamp(26px, 4vw, 32px);
        height: auto;
        flex-shrink: 0;
      }

      .brand-wordmark {
        display: flex;
        flex-direction: column;
        line-height: 1;
      }

      .brand-title {
        font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
        font-weight: 700;
        font-size: clamp(0.84rem, 1.8vw, 0.98rem);
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--warm-white);
      }

      .brand-sub {
        margin-top: 4px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.52rem, 1.2vw, 0.6rem);
        font-weight: 500;
        letter-spacing: 0.26em;
        text-transform: uppercase;
        color: var(--gold);
      }

      /* Main Glass Panel */
      .gate-panel {
        position: relative;
        width: 100%;
        max-height: 100%;
        border-radius: clamp(18px, 2.4vw, 24px);
        border: 1px solid rgba(184, 149, 90, 0.36);
        background: linear-gradient(170deg, rgba(27, 28, 27, 0.84) 0%, rgba(18, 19, 19, 0.92) 52%, rgba(8, 9, 9, 0.96) 100%);
        backdrop-filter: blur(16px);
        box-shadow:
          0 24px 64px -24px rgba(0, 0, 0, 0.9),
          0 0 36px -22px rgba(184, 149, 90, 0.18);
        padding: clamp(12px, 2dvh, 26px) clamp(14px, 3vw, 36px);
        text-align: center;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        justify-content: center;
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

      /* Holographic Orbital Centerpiece */
      @keyframes nx-spin-orbit {
        from { transform: rotateX(64deg) rotateY(-18deg) rotateZ(0deg); }
        to { transform: rotateX(64deg) rotateY(-18deg) rotateZ(360deg); }
      }
      @keyframes nx-spin-orbit-rev {
        from { transform: rotateX(58deg) rotateY(28deg) rotateZ(360deg); }
        to { transform: rotateX(58deg) rotateY(28deg) rotateZ(0deg); }
      }
      @keyframes nx-spin-slow {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      .holo-core {
        position: relative;
        width: clamp(56px, 9.5dvh, 96px);
        height: clamp(56px, 9.5dvh, 96px);
        margin: 0 auto clamp(6px, 1.2dvh, 14px);
        display: flex;
        align-items: center;
        justify-content: center;
        perspective: 760px;
        flex-shrink: 0;
      }

      .holo-glow {
        position: absolute;
        inset: 8px;
        border-radius: 999px;
        filter: blur(12px);
        background: radial-gradient(circle, rgba(215, 189, 138, 0.16) 0%, rgba(184, 149, 90, 0.06) 50%, transparent 75%);
      }

      .holo-ring-outer {
        position: absolute;
        inset: 0;
        border-radius: 999px;
        border: 1px solid rgba(184, 149, 90, 0.35);
        animation: nx-spin-orbit 34s linear infinite;
      }

      .holo-ring-inner {
        position: absolute;
        inset: 9px;
        border-radius: 999px;
        border: 1px dashed rgba(215, 189, 138, 0.3);
        animation: nx-spin-orbit-rev 28s linear infinite;
      }

      .holo-node {
        position: absolute;
        width: 5px;
        height: 5px;
        border-radius: 999px;
        background: var(--gold-champagne);
        box-shadow: 0 0 8px rgba(215, 189, 138, 0.8);
      }

      .holo-node-top { top: -3px; left: 50%; transform: translateX(-50%); }
      .holo-node-left { top: 50%; left: -3px; transform: translateY(-50%); }

      .holo-reticle {
        position: absolute;
        inset: 6px;
        width: calc(100% - 12px);
        height: calc(100% - 12px);
        opacity: 0.65;
        animation: nx-spin-slow 46s linear infinite;
      }

      .holo-medallion {
        position: relative;
        z-index: 2;
        width: clamp(34px, 5.2dvh, 52px);
        height: clamp(34px, 5.2dvh, 52px);
        border-radius: 12px;
        border: 1px solid rgba(184, 149, 90, 0.45);
        background: rgba(8, 9, 9, 0.92);
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow:
          inset 0 1px 0 rgba(215, 189, 138, 0.2),
          0 0 18px rgba(184, 149, 90, 0.2);
      }

      .holo-medallion svg {
        width: clamp(19px, 3dvh, 29px);
        height: auto;
      }

      h1 {
        margin: 0;
        font-family: "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif;
        font-weight: 700;
        font-size: clamp(1.22rem, min(4.2vw, 4dvh), 2.7rem);
        line-height: 1.06;
        letter-spacing: -0.02em;
        color: var(--warm-white);
      }

      .lead-copy {
        margin: clamp(5px, 0.9dvh, 11px) auto 0;
        max-width: 560px;
        font-size: clamp(0.71rem, min(2.15vw, 1.55dvh), 0.96rem);
        line-height: 1.4;
        color: var(--soft-grey);
      }

      .launch-schedule-pill {
        margin: clamp(4px, 0.8dvh, 10px) auto 0;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.6rem, min(1.8vw, 1.32dvh), 0.78rem);
        font-weight: 600;
        letter-spacing: 0.07em;
        color: var(--gold-champagne);
      }

      /* Countdown Grid & Rolling Digit Effect */
      .countdown-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        align-items: stretch;
        gap: clamp(6px, 1.4vw, 16px);
        margin: clamp(8px, 1.5dvh, 18px) auto 0;
        width: 100%;
        max-width: 700px;
      }

      .countdown-card {
        position: relative;
        height: 100%;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: clamp(9px, 1.5dvh, 18px) clamp(4px, 1vw, 12px);
        border-radius: clamp(10px, 1.5vw, 16px);
        border: 1px solid rgba(184, 149, 90, 0.35);
        background: linear-gradient(180deg, rgba(18, 19, 19, 0.82) 0%, rgba(8, 9, 9, 0.94) 100%);
        backdrop-filter: blur(12px);
        box-shadow:
          inset 0 1px 0 rgba(215, 189, 138, 0.12),
          0 12px 24px -16px rgba(0, 0, 0, 0.82);
        overflow: hidden;
      }

      .countdown-card::before {
        content: "";
        position: absolute;
        inset-inline: 14px;
        top: 0;
        height: 1px;
        background: linear-gradient(90deg, transparent, rgba(215, 189, 138, 0.5), transparent);
      }

      @keyframes nx-digit-roll {
        0% { opacity: 0.82; transform: translateY(4px); }
        100% { opacity: 1; transform: translateY(0); }
      }

      .countdown-value {
        display: inline-block;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-weight: 700;
        font-size: clamp(1.18rem, min(4.4vw, 4.1dvh), 2.8rem);
        line-height: 1;
        letter-spacing: -0.03em;
        font-variant-numeric: tabular-nums;
        color: var(--warm-white);
      }

      .countdown-value.is-rolling {
        animation: nx-digit-roll 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }

      .countdown-label {
        margin-top: clamp(4px, 0.6dvh, 7px);
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.5rem, 1.35vw, 0.66rem);
        font-weight: 600;
        letter-spacing: clamp(0.07em, 0.2vw, 0.18em);
        text-transform: uppercase;
        color: var(--gold);
      }

      /* Launch Progress Bar */
      .progress-panel {
        margin: clamp(7px, 1.25dvh, 15px) auto 0;
        width: 100%;
        max-width: 700px;
        border-radius: 14px;
        border: 1px solid rgba(184, 149, 90, 0.25);
        background: rgba(8, 9, 9, 0.72);
        padding: clamp(7px, 1dvh, 11px) 14px;
      }

      .progress-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.58rem, 1.4vw, 0.68rem);
      }

      .progress-label {
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--soft-grey);
      }

      .progress-percent {
        font-weight: 600;
        color: var(--gold-champagne);
        font-variant-numeric: tabular-nums;
        text-align: right;
      }

      .progress-track {
        margin-top: 6px;
        width: 100%;
        height: 6px;
        border-radius: 999px;
        background-color: var(--graphite);
        overflow: hidden;
      }

      .progress-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, var(--gold) 0%, var(--gold-champagne) 65%, var(--warm-white) 100%);
        transition: width 0.7s ease;
      }

      /* Notify Me Gold CTA with Light Sweep & Subtle Pulse */
      @keyframes nx-gold-pulse {
        0%, 100% {
          box-shadow: 0 8px 20px -8px rgba(184, 149, 90, 0.36), 0 0 14px -6px rgba(215, 189, 138, 0.2);
        }
        50% {
          box-shadow: 0 10px 26px -6px rgba(184, 149, 90, 0.5), 0 0 22px -4px rgba(215, 189, 138, 0.3);
        }
      }

      .notify-cta-row {
        margin: clamp(8px, 1.35dvh, 16px) auto 0;
        display: flex;
        justify-content: center;
      }

      .notify-launch-btn {
        position: relative;
        overflow: hidden;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 9px;
        width: 100%;
        max-width: 280px;
        min-height: clamp(36px, 4.6dvh, 45px);
        padding: 8px 20px;
        border-radius: 999px;
        border: 1px solid rgba(239, 224, 190, 0.62);
        background: linear-gradient(135deg, #D7BD8A 0%, #B8955A 100%);
        color: #080909;
        font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
        font-size: clamp(0.72rem, 1.8vw, 0.84rem);
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        cursor: pointer;
        animation: nx-gold-pulse 3.4s ease-in-out infinite;
        transition: transform 0.18s ease, filter 0.18s ease;
      }

      .notify-launch-btn::after {
        content: "";
        position: absolute;
        inset-block: 0;
        left: -60%;
        width: 48%;
        transform: skewX(-18deg);
        background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.42), transparent);
        transition: transform 0.65s ease;
      }

      .notify-launch-btn:hover {
        transform: translateY(-2px);
        filter: brightness(1.06);
      }

      .notify-launch-btn:hover::after {
        transform: translateX(360%) skewX(-18deg);
      }

      .notify-launch-btn:focus-visible {
        outline: 2px solid var(--gold-champagne);
        outline-offset: 3px;
      }

      /* Tech Feature Strip — Full Label Visibility, Zero Truncation */
      .tech-strip {
        margin: clamp(8px, 1.35dvh, 16px) auto 0;
        padding: clamp(8px, 1.1dvh, 14px) 0 0;
        width: 100%;
        max-width: 700px;
        border-top: 1px solid rgba(51, 51, 48, 0.82);
        list-style: none;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: stretch;
        gap: clamp(5px, 1vw, 10px);
      }

      .tech-strip-item {
        display: flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        min-width: 0;
        border: 1px solid rgba(51, 51, 48, 0.85);
        border-radius: 10px;
        background-color: rgba(8, 9, 9, 0.68);
        padding: clamp(5px, 0.8dvh, 8px) 8px;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.51rem, 2.1vw, 0.61rem);
        font-weight: 600;
        line-height: 1.25;
        letter-spacing: clamp(0.03em, 0.12vw, 0.08em);
        text-transform: uppercase;
        color: rgba(215, 189, 138, 0.92);
      }

      .status-note {
        margin: clamp(5px, 0.85dvh, 10px) auto 0;
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: clamp(0.55rem, 1.35vw, 0.66rem);
        color: var(--soft-grey);
      }

      /* Modal */
      .notify-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 50;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        overflow-y: auto;
        background-color: rgba(8, 9, 9, 0.84);
        backdrop-filter: blur(8px);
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
        font-size: 0.68rem;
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

      .notify-btn-row {
        margin-top: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .notify-submit-btn {
        flex: 1;
        min-height: 46px;
        padding: 12px 20px;
        border-radius: 12px;
        border: none;
        background: linear-gradient(135deg, #D7BD8A 0%, #B8955A 100%);
        color: #080909;
        font-family: inherit;
        font-size: 0.92rem;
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

      .notify-cancel-btn {
        min-height: 46px;
        padding: 12px 20px;
        border-radius: 12px;
        border: 1px solid var(--border-grey);
        background-color: var(--obsidian);
        color: var(--soft-grey);
        font-family: inherit;
        font-size: 0.9rem;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 0.15s ease, color 0.15s ease;
      }

      .notify-cancel-btn:hover {
        border-color: rgba(184, 149, 90, 0.6);
        color: var(--warm-white);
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

      .notify-success-panel[hidden] {
        display: none;
      }

      .notify-success-box {
        margin-top: 16px;
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 14px;
        border-radius: 14px;
        border: 1px solid rgba(215, 189, 138, 0.55);
        background-color: rgba(184, 149, 90, 0.11);
        color: var(--gold-champagne);
        font-size: 0.9rem;
        line-height: 1.55;
      }

      .notify-privacy {
        margin: 14px 0 0;
        font-size: 0.78rem;
        line-height: 1.5;
        color: var(--soft-grey);
      }

      /* Footer */
      .gate-footer {
        position: relative;
        z-index: 1;
        flex-shrink: 0;
        padding: clamp(7px, 1.1dvh, 13px) 18px;
        font-size: clamp(0.62rem, 1.5vw, 0.74rem);
        color: var(--soft-grey);
        border-top: 1px solid rgba(51, 51, 48, 0.55);
      }

      .gate-footer-inner {
        max-width: 900px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: space-between;
        gap: 5px;
        text-align: center;
      }

      .gate-footer strong {
        color: var(--warm-white);
        font-weight: 600;
      }

      .gate-footer .initiative-tag {
        color: var(--gold);
      }

      .footer-links {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: clamp(12px, 2.4vw, 18px);
      }

      .footer-link {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: var(--soft-grey);
        text-decoration: none;
        transition: color 0.15s ease;
      }

      .footer-link svg {
        color: var(--gold);
        flex-shrink: 0;
      }

      .footer-link:hover {
        color: var(--gold-champagne);
      }

      @media (min-width: 640px) {
        .tech-strip {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
        .tech-strip-item {
          font-size: clamp(0.5rem, 1.02vw, 0.61rem);
          letter-spacing: clamp(0.04em, 0.1vw, 0.08em);
        }
        .notify-btn-row {
          flex-direction: row;
        }
        .gate-footer-inner {
          flex-direction: row;
          text-align: left;
          gap: 12px;
        }
      }

      @media (max-height: 620px) {
        .gate-shell {
          padding-block: 4px;
        }
        .hero-eyebrow {
          margin-bottom: 3px;
        }
        .brand-lockup {
          padding: 4px 12px;
          margin-bottom: 5px;
        }
        .gate-panel {
          padding-block: 10px;
        }
        .holo-core {
          width: 48px;
          height: 48px;
          margin-bottom: 4px;
        }
        .holo-medallion {
          width: 30px;
          height: 30px;
          border-radius: 9px;
        }
        .holo-medallion svg {
          width: 18px;
        }
        .lead-copy {
          margin-top: 4px;
          line-height: 1.28;
        }
        .launch-schedule-pill {
          margin-top: 3px;
        }
        .countdown-grid {
          margin-top: 6px;
        }
        .countdown-card {
          padding: 6px 4px;
        }
        .progress-panel {
          margin-top: 6px;
          padding: 5px 12px;
        }
        .notify-cta-row {
          margin-top: 6px;
        }
        .notify-launch-btn {
          min-height: 34px;
          padding: 6px 18px;
        }
        .tech-strip {
          margin-top: 6px;
          padding-top: 6px;
          gap: 4px;
        }
        .tech-strip-item {
          padding: 4px 5px;
        }
        .status-note {
          margin-top: 4px;
        }
        .gate-footer {
          padding-block: 5px;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .nx-perspective-grid,
        .nx-scan-beam,
        .holo-ring-outer,
        .holo-ring-inner,
        .holo-reticle,
        .countdown-value.is-rolling,
        .notify-launch-btn {
          animation: none !important;
        }
        .notify-launch-btn::after {
          display: none;
        }
      }
    </style>
  </head>
  <body>
    <div class="nx-bg-layer" aria-hidden="true">
      <div class="nx-ambient-glow"></div>
      <div class="nx-perspective-wrap">
        <div class="nx-perspective-grid"></div>
      </div>
      <svg class="nx-circuit-svg" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" fill="none">
        <g stroke="#B8955A" stroke-opacity="0.24" stroke-width="1">
          <path d="M40 120 H220 L265 165 H410" />
          <path d="M1160 120 H980 L935 165 H790" />
          <path d="M80 470 H260 L300 430 H440" />
          <path d="M1120 470 H940 L900 430 H760" />
        </g>
        <g fill="#D7BD8A" fill-opacity="0.48">
          <circle cx="220" cy="120" r="2.2" />
          <circle cx="410" cy="165" r="2.5" />
          <circle cx="980" cy="120" r="2.2" />
          <circle cx="790" cy="165" r="2.5" />
          <circle cx="260" cy="470" r="2.2" />
          <circle cx="440" cy="430" r="2.5" />
          <circle cx="940" cy="470" r="2.2" />
          <circle cx="760" cy="430" r="2.5" />
        </g>
      </svg>
      <canvas id="nx-neural-canvas"></canvas>
      <div class="nx-scan-beam"></div>
      <div class="nx-vignette"></div>
    </div>

    <main class="gate-shell">
      <p class="hero-eyebrow">THE NEXT GENERATION OF DIGITAL INNOVATION</p>

      <div class="brand-lockup" aria-label="${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)}">
        <svg viewBox="0 0 64 54" width="38" height="32" fill="none" aria-hidden="true">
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
        <div class="holo-core" aria-hidden="true">
          <div class="holo-glow"></div>
          <div class="holo-ring-outer">
            <span class="holo-node holo-node-top"></span>
          </div>
          <div class="holo-ring-inner">
            <span class="holo-node holo-node-left"></span>
          </div>
          <svg viewBox="0 0 180 180" class="holo-reticle" fill="none">
            <circle cx="90" cy="90" r="72" stroke="#B8955A" stroke-opacity="0.24" stroke-width="1" />
            <line x1="90" y1="8" x2="90" y2="24" stroke="#D7BD8A" stroke-opacity="0.65" stroke-width="1.2" />
            <line x1="90" y1="156" x2="90" y2="172" stroke="#D7BD8A" stroke-opacity="0.65" stroke-width="1.2" />
            <line x1="8" y1="90" x2="24" y2="90" stroke="#D7BD8A" stroke-opacity="0.65" stroke-width="1.2" />
            <line x1="156" y1="90" x2="172" y2="90" stroke="#D7BD8A" stroke-opacity="0.65" stroke-width="1.2" />
          </svg>
          <div class="holo-medallion">
            <svg viewBox="0 0 64 54" width="38" height="32" fill="none">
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
          </div>
        </div>

        <h1 id="coming-soon-heading">SOMETHING NEW IS COMING.</h1>

        <p id="launch-subtitle" class="lead-copy">
          We're building something exciting. A new space for innovation, collaboration and digital possibilities. The next chapter begins soon.
        </p>

        <p class="launch-schedule-pill">
          ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchDateDisplay)} · ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.launchTimeDisplay)} ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.timezoneAbbreviation)} (${escapeHtml(OFFICIAL_LAUNCH_CONFIG.ianaTimezone)})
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

        <div class="progress-panel">
          <div class="progress-meta">
            <span class="progress-label">Launch Progress</span>
            <span id="launch-progress-percent" class="progress-percent">${escapeHtml(progress.displayPercent)} Complete</span>
          </div>
          <div
            id="launch-progress-bar"
            class="progress-track"
            role="progressbar"
            aria-label="Real-time countdown progress to official launch"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="${progress.percentRounded}"
          >
            <div id="launch-progress-fill" class="progress-fill" style="width: ${initialPercentWidth}%"></div>
          </div>
        </div>

        <div class="notify-cta-row">
          <button type="button" id="open-notify-modal-btn" class="notify-launch-btn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            <span>NOTIFY ME FOR LAUNCH</span>
          </button>
        </div>

        <ul class="tech-strip" aria-label="Innovation focus pillars">
          <li class="tech-strip-item">DIGITAL INNOVATION</li>
          <li class="tech-strip-item">INTELLIGENT TECHNOLOGY</li>
          <li class="tech-strip-item">CREATIVE SOLUTIONS</li>
          <li class="tech-strip-item">FUTURE-READY EXPERIENCES</li>
        </ul>

        <p id="launch-sync-note" class="status-note">
          Server-synchronized schedule: ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.targetTimestampDisplay)}.
        </p>
      </section>
    </main>

    <div id="notify-modal-backdrop" class="notify-modal-backdrop" hidden>
      <div class="notify-modal" role="dialog" aria-modal="true" aria-labelledby="notify-modal-title">
        <div class="notify-modal-header">
          <div>
            <p class="notify-modal-kicker">06 January 2027 · 08:00 AM IST</p>
            <h2 id="notify-modal-title" class="notify-modal-title">BE THE FIRST TO KNOW.</h2>
          </div>
          <button type="button" id="close-notify-modal-btn" class="notify-modal-close" aria-label="Close launch notification dialog">×</button>
        </div>

        <div id="notify-form-panel">
          <p class="notify-modal-desc">
            Get notified when ${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)} officially goes live.
          </p>

          <form id="notify-subscribe-form" class="notify-form" novalidate>
            <label for="notify-email-input" class="notify-label">Email Address</label>
            <input
              id="notify-email-input"
              name="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              aria-label="Email address for launch notification"
              placeholder="you@example.com"
              required
              class="notify-input"
            />

            <div class="notify-btn-row">
              <button type="submit" id="notify-submit-btn" class="notify-submit-btn">Notify Me</button>
              <button type="button" id="notify-cancel-btn" class="notify-cancel-btn">Cancel</button>
            </div>

            <div id="notify-feedback" class="notify-feedback" role="status" aria-live="polite" hidden></div>

            <p class="notify-privacy">
              Your email will only be used for Nexora Labs Creation launch notifications.
            </p>
          </form>
        </div>

        <div id="notify-success-panel" class="notify-success-panel" hidden>
          <div class="notify-success-box">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0;margin-top:2px;">
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <p id="notify-success-copy" style="margin:0;">
              Thank you for joining us. We'll notify you when Nexora Labs Creation goes live on 6 January 2027 at 8:00 AM IST.
            </p>
          </div>
          <div class="notify-btn-row" style="margin-top:16px;">
            <button type="button" id="notify-done-btn" class="notify-submit-btn">Done</button>
          </div>
        </div>
      </div>
    </div>

    <footer class="gate-footer">
      <div class="gate-footer-inner">
        <div>
          © 2027 <strong>${escapeHtml(OFFICIAL_LAUNCH_CONFIG.projectName)}</strong> · <span class="initiative-tag">A D Hub Studios Initiative</span> · All Rights Reserved.
        </div>
        <div class="footer-links">
          <a href="mailto:Devanathdevanath36@gmail.com" class="footer-link">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
            <span>Email Studio</span>
          </a>
          <a href="https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V" target="_blank" rel="noopener noreferrer" class="footer-link">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
            </svg>
            <span>WhatsApp</span>
          </a>
        </div>
      </div>
    </footer>

    <script>
      (function () {
        var START_MS = ${safeStartMs};
        var SERVER_NOW_MS = ${safeServerNowMs};
        var TARGET_MS = ${safeTargetMs};
        var STATUS_URL = ${JSON.stringify(launchStatusUrl)};
        var clockOffsetMs = SERVER_NOW_MS - Date.now();
        var activating = false;

        var elDays = document.getElementById('cd-days');
        var elHours = document.getElementById('cd-hours');
        var elMinutes = document.getElementById('cd-minutes');
        var elSeconds = document.getElementById('cd-seconds');
        var elHeading = document.getElementById('coming-soon-heading');
        var elNote = document.getElementById('launch-sync-note');
        var elProgressPercent = document.getElementById('launch-progress-percent');
        var elProgressFill = document.getElementById('launch-progress-fill');
        var elProgressBar = document.getElementById('launch-progress-bar');

        function pad(n) {
          return String(Math.max(0, Math.floor(n))).padStart(2, '0');
        }

        function setDigitValue(el, nextText) {
          if (!el || el.textContent === nextText) return;
          el.textContent = nextText;
          el.classList.remove('is-rolling');
          void el.offsetWidth;
          el.classList.add('is-rolling');
        }

        function updateProgressBar(nowMs) {
          var total = Math.max(1, TARGET_MS - START_MS);
          var elapsed = Math.min(total, Math.max(0, nowMs - START_MS));
          var pct = Math.min(100, Math.max(0, (elapsed / total) * 100));
          var display = pct >= 100 ? '100%' : pct.toFixed(1) + '%';
          if (elProgressPercent) elProgressPercent.textContent = display + ' Complete';
          if (elProgressFill) elProgressFill.style.width = Math.max(1.5, pct).toFixed(2) + '%';
          if (elProgressBar) elProgressBar.setAttribute('aria-valuenow', String(Math.round(pct)));
        }

        function setZeros() {
          setDigitValue(elDays, '00');
          setDigitValue(elHours, '00');
          setDigitValue(elMinutes, '00');
          setDigitValue(elSeconds, '00');
          updateProgressBar(TARGET_MS);
        }

        function confirmAndEnterLiveSite() {
          if (activating) return;
          activating = true;
          setZeros();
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

          setDigitValue(elDays, pad(days));
          setDigitValue(elHours, pad(hours));
          setDigitValue(elMinutes, pad(minutes));
          setDigitValue(elSeconds, pad(seconds));
          updateProgressBar(estimatedServerNow);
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

        // Lightweight AI Neural Network Canvas Background
        (function initNeuralCanvas() {
          var canvas = document.getElementById('nx-neural-canvas');
          if (!canvas || !canvas.getContext) return;
          var ctx = canvas.getContext('2d');
          if (!ctx) return;

          var reducedMotionQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
          var isReduced = reducedMotionQuery ? reducedMotionQuery.matches : false;
          var isMobile = window.innerWidth < 640;
          var isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

          var width = window.innerWidth || 1200;
          var height = window.innerHeight || 720;
          var dpr = Math.min(window.devicePixelRatio || 1, 2);
          var count = isMobile ? 20 : 38;
          var maxDist = isMobile ? 115 : 155;
          var nodes = [];
          for (var i = 0; i < count; i++) {
            var angle = (i * 137.508 * Math.PI) / 180;
            var depth = 0.45 + ((i * 19) % 10) * 0.065;
            var speed = 0.14 + depth * 0.18;
            nodes.push({
              x: (((i * 29 + 11) % 97) / 97) * width,
              y: (((i * 43 + 17) % 89) / 89) * height,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              r: 1.15 + (i % 3) * 0.55,
              depth: depth,
              phase: i * 0.72
            });
          }

          var px = 0, py = 0, sx = 0, sy = 0;
          function resizeCanvas() {
            width = window.innerWidth || 1200;
            height = window.innerHeight || 720;
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.max(1, Math.floor(width * dpr));
            canvas.height = Math.max(1, Math.floor(height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }

          function draw(timeSec, advance) {
            ctx.clearRect(0, 0, width, height);
            if (advance) {
              sx += (px - sx) * 0.05;
              sy += (py - sy) * 0.05;
            }
            var ox = sx * 16;
            var oy = sy * 12;

            for (var i = 0; i < nodes.length; i++) {
              var n = nodes[i];
              if (advance) {
                n.x += n.vx;
                n.y += n.vy;
                if (n.x < -20) n.x = width + 20;
                else if (n.x > width + 20) n.x = -20;
                if (n.y < -20) n.y = height + 20;
                else if (n.y > height + 20) n.y = -20;
              }
            }

            ctx.lineWidth = 0.75;
            for (var i = 0; i < nodes.length; i++) {
              var a = nodes[i];
              var ax = a.x + ox * a.depth;
              var ay = a.y + oy * a.depth;
              for (var j = i + 1; j < nodes.length; j++) {
                var b = nodes[j];
                var bx = b.x + ox * b.depth;
                var by = b.y + oy * b.depth;
                var dx = ax - bx;
                var dy = ay - by;
                var d2 = dx * dx + dy * dy;
                if (d2 > maxDist * maxDist) continue;
                var alpha = (1 - Math.sqrt(d2) / maxDist) * 0.2;
                if (alpha <= 0.01) continue;
                ctx.strokeStyle = 'rgba(184, 149, 90, ' + alpha.toFixed(3) + ')';
                ctx.beginPath();
                ctx.moveTo(ax, ay);
                ctx.lineTo(bx, by);
                ctx.stroke();
              }
            }

            for (var i = 0; i < nodes.length; i++) {
              var n = nodes[i];
              var nx = n.x + ox * n.depth;
              var ny = n.y + oy * n.depth;
              var pulse = advance ? 0.5 + 0.5 * Math.sin(timeSec * 1.4 + n.phase) : 0.65;
              ctx.fillStyle = 'rgba(215, 189, 138, ' + (0.25 + pulse * 0.4).toFixed(3) + ')';
              ctx.beginPath();
              ctx.arc(nx, ny, n.r, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          resizeCanvas();
          window.addEventListener('resize', resizeCanvas);
          if (!isCoarse && !isReduced) {
            window.addEventListener('pointermove', function (e) {
              px = (e.clientX / Math.max(1, width) - 0.5) * 2;
              py = (e.clientY / Math.max(1, height) - 0.5) * 2;
            }, { passive: true });
          }

          if (isReduced) {
            draw(0, false);
            return;
          }

          var rafId = 0;
          function step(ts) {
            if (!document.hidden) {
              draw(ts * 0.001, true);
            }
            rafId = window.requestAnimationFrame(step);
          }
          rafId = window.requestAnimationFrame(step);
          window.addEventListener('pagehide', function () {
            window.cancelAnimationFrame(rafId);
          });
        })();

        // Notify Me for Launch modal & API subscription workflow
        var SUBSCRIBE_URL = '/api/launch-notifications/subscribe';
        var openModalBtn = document.getElementById('open-notify-modal-btn');
        var modalBackdrop = document.getElementById('notify-modal-backdrop');
        var closeModalBtn = document.getElementById('close-notify-modal-btn');
        var cancelBtn = document.getElementById('notify-cancel-btn');
        var doneBtn = document.getElementById('notify-done-btn');
        var modalTitle = document.getElementById('notify-modal-title');
        var formPanel = document.getElementById('notify-form-panel');
        var successPanel = document.getElementById('notify-success-panel');
        var successCopy = document.getElementById('notify-success-copy');
        var subscribeForm = document.getElementById('notify-subscribe-form');
        var emailInput = document.getElementById('notify-email-input');
        var submitBtn = document.getElementById('notify-submit-btn');
        var feedbackBox = document.getElementById('notify-feedback');

        function setFeedback(kind, message) {
          if (!feedbackBox) return;
          feedbackBox.className = 'notify-feedback ' + (kind === 'info' ? 'is-info' : 'is-error');
          feedbackBox.textContent = message;
          feedbackBox.hidden = false;
        }

        function clearFeedback() {
          if (!feedbackBox) return;
          feedbackBox.hidden = true;
          feedbackBox.textContent = '';
        }

        function resetModalState() {
          clearFeedback();
          if (modalTitle) modalTitle.textContent = 'BE THE FIRST TO KNOW.';
          if (formPanel) formPanel.hidden = false;
          if (successPanel) successPanel.hidden = true;
        }

        function openNotifyModal() {
          if (!modalBackdrop) return;
          resetModalState();
          modalBackdrop.hidden = false;
          if (emailInput) emailInput.focus();
        }

        function closeNotifyModal() {
          if (!modalBackdrop) return;
          modalBackdrop.hidden = true;
          if (openModalBtn) openModalBtn.focus();
        }

        if (openModalBtn) openModalBtn.addEventListener('click', openNotifyModal);
        if (closeModalBtn) closeModalBtn.addEventListener('click', closeNotifyModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closeNotifyModal);
        if (doneBtn) doneBtn.addEventListener('click', closeNotifyModal);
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
            var emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/;
            if (!rawEmail || !emailPattern.test(rawEmail)) {
              setFeedback('error', 'Please enter a valid email address.');
              if (emailInput) emailInput.focus();
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.textContent = 'Submitting...';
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
                  if (modalTitle) modalTitle.textContent = "YOU'RE ON THE LIST!";
                  if (successCopy) {
                    successCopy.textContent =
                      result.data.message ||
                      "Thank you for joining us. We'll notify you when Nexora Labs Creation goes live on 6 January 2027 at 8:00 AM IST.";
                  }
                  if (formPanel) formPanel.hidden = true;
                  if (successPanel) successPanel.hidden = false;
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
                  submitBtn.textContent = 'Notify Me';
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
