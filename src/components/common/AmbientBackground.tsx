import {useEffect, useId, useRef, useState} from 'react';
import {useReducedMotion} from 'motion/react';

interface AmbientBackgroundProps {
  variant?: 'hero' | 'subtle';
  showWaves?: boolean;
  showLighting?: boolean;
  showGeometric?: boolean;
  className?: string;
}

interface WaveParticle {
  t: number;
  speed: number;
  lane: 0 | 1 | 2;
  yOffset: number;
  radius: number;
  alpha: number;
  twinklePhase: number;
  depth: number;
}

function createWaveParticles(count: number): WaveParticle[] {
  const particles: WaveParticle[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic seeded distribution for balanced initial frame
    const frac = (i + 0.5) / count;
    particles.push({
      t: frac,
      speed: 0.009 + ((i * 7) % 11) * 0.0014,
      lane: (i % 3) as 0 | 1 | 2,
      yOffset: (((i * 19) % 29) - 14) * 2.2,
      radius: 0.9 + ((i * 5) % 9) * 0.17,
      alpha: 0.24 + ((i * 3) % 10) * 0.045,
      twinklePhase: i * 0.85,
      depth: 0.45 + ((i * 13) % 10) * 0.08,
    });
  }
  return particles;
}

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );

  useEffect(() => {
    const onVisibilityChange = () => {
      setVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  return visible;
}

/**
 * Reusable Midnight Black & Champagne Gold animated background system:
 * A. Animated Gold Waves + Smooth Floating Gold Wave Particles (Hero Canvas)
 * B. Ambient Lighting (soft radial gradients + lerped desktop pointer spotlight)
 * C. 3D-Inspired Geometric Motion (parallax orbital rings & mountain crest)
 */
export function AmbientBackground({
  variant = 'hero',
  showWaves = true,
  showLighting = true,
  showGeometric = variant === 'hero',
  className = '',
}: AmbientBackgroundProps) {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const mountainLayerRef = useRef<HTMLDivElement>(null);
  const orbitalLayerRef = useRef<HTMLDivElement>(null);

  const prefersReducedMotion = useReducedMotion();
  const isVisible = usePageVisible();
  const [isInView, setIsInView] = useState(true);

  const isHero = variant === 'hero';
  const animateActive = !prefersReducedMotion && isVisible && isInView;

  // Pause hero loops cleanly when scrolled out of viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setIsInView(entries[0].isIntersecting);
        }
      },
      {threshold: 0.02}
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Combined smooth interpolated parallax + silk gold wave particle canvas for hero
  useEffect(() => {
    if (!isHero || !animateActive) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isCoarsePointer =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches;

    let width = container.clientWidth || 1200;
    let height = container.clientHeight || 680;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      if (!container || !canvas) return;
      width = container.clientWidth || 1200;
      height = container.clientHeight || 680;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resizeCanvas);
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', resizeCanvas);
    }

    // Smooth lerped pointer state (-1..1 normalized)
    let targetNx = 0.25;
    let targetNy = -0.18;
    let currentNx = 0.25;
    let currentNy = -0.18;
    let lastInteractionTime = 0;

    const handlePointerMove = (event: PointerEvent) => {
      if (isCoarsePointer) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const rawX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const rawY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      targetNx = Math.max(-1, Math.min(1, rawX));
      targetNy = Math.max(-1, Math.min(1, rawY));
      lastInteractionTime = performance.now();
    };

    const handlePointerLeave = () => {
      targetNx = 0.2;
      targetNy = -0.12;
    };

    if (!isCoarsePointer) {
      window.addEventListener('pointermove', handlePointerMove, {passive: true});
      container.addEventListener('pointerleave', handlePointerLeave);
    }

    const particles = createWaveParticles(36);
    let rafId = 0;
    let lastTime = performance.now();

    const getWaveY = (
      xNorm: number,
      timeSec: number,
      lane: 0 | 1 | 2,
      px: number,
      py: number
    ): number => {
      const baseHeights = [height * 0.64, height * 0.52, height * 0.34];
      const base = baseHeights[lane];
      const freqA = lane === 0 ? 4.4 : lane === 1 ? 5.2 : 3.8;
      const freqB = lane === 0 ? 2.1 : lane === 1 ? 2.8 : 1.7;
      const speed = lane === 0 ? 0.36 : lane === 1 ? -0.28 : 0.22;
      const amp = lane === 0 ? 52 : lane === 1 ? 38 : 30;

      const primaryWave = Math.sin(xNorm * freqA + timeSec * speed) * amp;
      const harmonic =
        Math.cos(xNorm * freqB - timeSec * (speed * 0.72) + lane) * (amp * 0.45);
      const slopeBias = (0.5 - xNorm) * (lane === 2 ? 75 : 115);
      const parallaxShift =
        py * (10 + lane * 4) + px * Math.sin(xNorm * Math.PI) * 6;

      return base + primaryWave + harmonic + slopeBias + parallaxShift;
    };

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const timeSec = now * 0.001;

      // Gentle ambient drift fallback when pointer hasn't moved recently
      if (isCoarsePointer || now - lastInteractionTime > 4500) {
        targetNx = Math.sin(timeSec * 0.22) * 0.28;
        targetNy = Math.cos(timeSec * 0.17) * 0.18;
      }

      // Exponential smoothing for silky parallax feel
      const lerp = 1 - Math.exp(-5.2 * dt);
      currentNx += (targetNx - currentNx) * lerp;
      currentNy += (targetNy - currentNy) * lerp;

      // Apply GPU transform parallax directly to DOM layers without React re-renders
      if (spotlightRef.current) {
        const spotX = 50 + currentNx * 34;
        const spotY = 44 + currentNy * 28;
        spotlightRef.current.style.background = `radial-gradient(620px circle at ${spotX.toFixed(2)}% ${spotY.toFixed(2)}%, rgba(215, 189, 138, 0.1), transparent 68%)`;
      }

      if (mountainLayerRef.current) {
        const mx = (-currentNx * 12).toFixed(2);
        const my = (-currentNy * 8).toFixed(2);
        mountainLayerRef.current.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      }

      if (orbitalLayerRef.current) {
        const ox = (currentNx * 22).toFixed(2);
        const oy = (currentNy * 15).toFixed(2);
        const rotY = (currentNx * 6).toFixed(2);
        const rotX = (-currentNy * 5).toFixed(2);
        orbitalLayerRef.current.style.transform = `translate3d(${ox}px, ${oy}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
      }

      // Clear & draw smooth animated gold wave strands + drifting particles
      ctx.clearRect(0, 0, width, height);

      if (showWaves) {
        // 1. Soft flowing gold wave ribbons
        for (let lane = 0; lane < 3; lane++) {
          const l = lane as 0 | 1 | 2;
          const grad = ctx.createLinearGradient(0, 0, width, 0);
          grad.addColorStop(0, 'rgba(184, 149, 90, 0)');
          grad.addColorStop(
            0.35,
            l === 0 ? 'rgba(215, 189, 138, 0.28)' : 'rgba(184, 149, 90, 0.2)'
          );
          grad.addColorStop(
            0.65,
            l === 1 ? 'rgba(215, 189, 138, 0.32)' : 'rgba(215, 189, 138, 0.18)'
          );
          grad.addColorStop(1, 'rgba(184, 149, 90, 0)');

          ctx.beginPath();
          const steps = 44;
          for (let s = 0; s <= steps; s++) {
            const xNorm = s / steps;
            const x = xNorm * width;
            const y = getWaveY(xNorm, timeSec, l, currentNx, currentNy);
            if (s === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = grad;
          ctx.lineWidth = l === 0 ? 1.35 : 0.95;
          ctx.stroke();
        }

        // 2. Smooth gold wave particles drifting along wave currents with parallax
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.t = (p.t + p.speed * dt) % 1;

          const baseX = p.t * width;
          const baseY = getWaveY(p.t, timeSec, p.lane, currentNx, currentNy);

          const x = baseX + currentNx * 26 * p.depth;
          const y =
            baseY +
            p.yOffset +
            Math.sin(timeSec * 1.15 + p.twinklePhase) * 9 +
            currentNy * 16 * p.depth;

          // Fade smoothly near horizontal edges so wrapping is invisible
          const edgeFade = Math.sin(Math.PI * p.t);
          const twinkle =
            0.62 + 0.38 * Math.sin(timeSec * 1.7 + p.twinklePhase);
          const alpha = p.alpha * edgeFade * twinkle;

          if (alpha <= 0.01) continue;

          // Soft halo for larger particles
          if (p.radius > 1.45) {
            ctx.beginPath();
            ctx.arc(x, y, p.radius * 3.1, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(215, 189, 138, ${(alpha * 0.2).toFixed(3)})`;
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(x, y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(232, 212, 168, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', resizeCanvas);
      }
      if (!isCoarsePointer) {
        window.removeEventListener('pointermove', handlePointerMove);
        container.removeEventListener('pointerleave', handlePointerLeave);
      }
    };
  }, [animateActive, isHero, showWaves]);

  const gradBrightId = `nx-wave-gold-bright-${uid}`;
  const gradSoftId = `nx-wave-gold-soft-${uid}`;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* B. Layered Ambient Radial Lighting */}
      {showLighting && (
        <>
          <div
            className={`absolute -top-44 left-1/2 h-[440px] w-[760px] -translate-x-1/2 rounded-full blur-[130px] ${
              isHero ? 'bg-gold/12' : 'bg-gold/7'
            } ${animateActive ? 'nx-ambient-drift' : ''}`}
          />
          {isHero && (
            <>
              <div
                ref={spotlightRef}
                className="absolute inset-0 transition-opacity duration-500"
                style={{
                  background:
                    'radial-gradient(620px circle at 64% 38%, rgba(215, 189, 138, 0.095), transparent 68%)',
                }}
              />
              <div className="absolute -bottom-24 left-8 h-72 w-72 rounded-full bg-gold/8 blur-[110px]" />
            </>
          )}
        </>
      )}

      {/* A. Mountain Contour Lines + Subtle Ambient SVG Waves (Parallax Plane 1) */}
      {showWaves && (
        <div
          ref={mountainLayerRef}
          className="absolute -inset-4 will-change-transform"
        >
          <svg
            className={`h-full w-full ${
              isHero ? 'opacity-40' : 'opacity-22'
            }`}
            viewBox="0 0 1440 760"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient
                id={gradBrightId}
                x1="0%"
                y1="20%"
                x2="100%"
                y2="80%"
              >
                <stop offset="0%" stopColor="#B8955A" stopOpacity="0" />
                <stop offset="45%" stopColor="#D7BD8A" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#B8955A" stopOpacity="0" />
              </linearGradient>
              <linearGradient
                id={gradSoftId}
                x1="15%"
                y1="0%"
                x2="85%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#B8955A" stopOpacity="0" />
                <stop offset="50%" stopColor="#B8955A" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#D7BD8A" stopOpacity="0" />
              </linearGradient>
            </defs>

            <g className={animateActive ? 'nx-wave-float-slow' : ''}>
              <path
                d="M-120 510 C 240 340, 560 620, 920 410 C 1180 265, 1360 340, 1560 210"
                stroke={`url(#${gradBrightId})`}
                strokeWidth="1.25"
              />
              {!isHero && (
                <path
                  d="M-80 570 C 300 415, 620 675, 980 475 C 1220 345, 1390 405, 1580 285"
                  stroke={`url(#${gradSoftId})`}
                  strokeWidth="1"
                />
              )}
            </g>

            <g className={animateActive ? 'nx-wave-float-reverse' : ''}>
              <path
                d="M80 -30 C 420 175, 740 70, 1080 260 C 1270 365, 1400 285, 1560 165"
                stroke={`url(#${gradSoftId})`}
                strokeWidth="0.95"
              />
            </g>

            {/* Concept 2 Inspired Abstract Geometric Mountain Ridge Lines */}
            <g opacity={isHero ? '0.68' : '0.48'}>
              <polyline
                points="-40,680 260,460 440,565 760,300 965,455 1190,260 1480,540"
                stroke={`url(#${gradSoftId})`}
                strokeWidth="1.05"
              />
              {isHero && (
                <>
                  <polyline
                    points="140,760 520,420 710,550 1040,185 1295,435 1520,295"
                    stroke={`url(#${gradBrightId})`}
                    strokeWidth="0.9"
                  />
                  <line
                    x1="1040"
                    y1="185"
                    x2="960"
                    y2="760"
                    stroke={`url(#${gradSoftId})`}
                    strokeWidth="0.6"
                  />
                </>
              )}
            </g>
          </svg>
        </div>
      )}

      {/* A2. Smooth Gold Wave + Particle Canvas Layer (Hero Interactive Motion) */}
      {isHero && showWaves && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full opacity-90"
        />
      )}

      {/* C. 3D-Inspired Geometric Orbital Structure (Interactive Parallax Plane 2) */}
      {showGeometric && (
        <div
          className="absolute top-1/2 right-[-120px] hidden -translate-y-1/2 lg:block xl:right-[-40px]"
          style={{perspective: '1100px'}}
        >
          <div
            ref={orbitalLayerRef}
            className="relative h-[480px] w-[480px] will-change-transform"
            style={{transformStyle: 'preserve-3d'}}
          >
            {/* Outer tilted orbital ellipse */}
            <div
              className={`absolute inset-4 rounded-full border border-gold/25 ${
                animateActive ? 'nx-orbit-slow' : ''
              }`}
              style={{transform: 'rotateX(64deg) rotateY(-18deg)'}}
            >
              <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-gold-champagne/80 shadow-[0_0_12px_rgba(215,189,138,0.65)]" />
            </div>

            {/* Secondary counter-tilted ring */}
            <div
              className={`absolute inset-14 rounded-full border border-gold-champagne/20 ${
                animateActive ? 'nx-orbit-reverse' : ''
              }`}
              style={{transform: 'rotateX(58deg) rotateY(28deg)'}}
            >
              <span className="absolute right-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-gold/80" />
            </div>

            {/* Inner layered 3D-inspired architectural pyramid / mountain wireframe */}
            <div
              className={`absolute inset-24 flex items-center justify-center rounded-full border border-border-grey/90 ${
                animateActive ? 'nx-spin-very-slow' : ''
              }`}
            >
              <div className="h-44 w-44 rotate-45 rounded-2xl border border-gold/25" />
              <div className="absolute h-28 w-28 rounded-full border border-gold/30" />
            </div>

            {/* Crisp geometric mountain contour crest centered inside orbital field */}
            <svg
              viewBox="0 0 120 96"
              fill="none"
              className="absolute top-1/2 left-1/2 h-28 w-36 -translate-x-1/2 -translate-y-1/2 opacity-45"
            >
              <polygon
                points="60,12 24,78 96,78"
                stroke="#D7BD8A"
                strokeWidth="1"
              />
              <polygon
                points="28,44 6,78 48,78"
                stroke="#B8955A"
                strokeOpacity="0.7"
                strokeWidth="0.85"
              />
              <polygon
                points="92,44 72,78 114,78"
                stroke="#F5F3EF"
                strokeOpacity="0.55"
                strokeWidth="0.85"
              />
              <line
                x1="60"
                y1="12"
                x2="60"
                y2="78"
                stroke="#D7BD8A"
                strokeOpacity="0.45"
                strokeWidth="0.8"
              />
            </svg>
          </div>
        </div>
      )}

      {/* Subtle bottom gradient blend into next section */}
      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-obsidian/70 to-transparent" />
    </div>
  );
}
