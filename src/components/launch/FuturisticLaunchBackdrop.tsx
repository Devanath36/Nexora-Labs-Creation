import {useEffect, useRef, useState} from 'react';
import {useReducedMotion} from 'motion/react';

interface NeuralNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  depth: number;
  pulsePhase: number;
}

interface FuturisticLaunchBackdropProps {
  variant?: 'fullpage' | 'contained';
  className?: string;
}

function createNeuralNodes(
  count: number,
  width: number,
  height: number
): NeuralNode[] {
  const nodes: NeuralNode[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic seeded starting distribution so frame 0 looks balanced immediately
    const angle = (i * 137.508 * Math.PI) / 180;
    const rx = ((i * 29 + 11) % 97) / 97;
    const ry = ((i * 43 + 17) % 89) / 89;
    const depth = 0.45 + ((i * 19) % 10) * 0.065;
    const speed = 0.14 + depth * 0.18;

    nodes.push({
      x: rx * width,
      y: ry * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 1.15 + (i % 3) * 0.55,
      depth,
      pulsePhase: i * 0.72,
    });
  }
  return nodes;
}

/**
 * Lightweight futuristic backdrop for Coming Soon & Launch Countdown:
 * 1. Canvas AI Neural Network (connected glowing gold nodes + pointer depth parallax)
 * 2. Perspective Digital Grid floor
 * 3. Architectural Circuit-board SVG traces + scan illumination
 * 4. Obsidian radial spotlight & edge vignette
 */
export function FuturisticLaunchBackdrop({
  variant = 'fullpage',
  className = '',
}: FuturisticLaunchBackdropProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isVisible, setIsVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );
  const [isInView, setIsInView] = useState(true);

  useEffect(() => {
    const onVisibility = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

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

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isMobile =
      typeof window !== 'undefined' && window.innerWidth < 640;
    const isWideDesktop =
      typeof window !== 'undefined' && window.innerWidth >= 1200;
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches;

    let width = container.clientWidth || 1200;
    let height = container.clientHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const nodeCount =
      variant === 'contained'
        ? isMobile
          ? 16
          : 26
        : isMobile
          ? 20
          : isWideDesktop
            ? 52
            : 40;
    const maxDistance =
      variant === 'contained' || !isWideDesktop
        ? isMobile
          ? 115
          : 155
        : 175;
    let nodes = createNeuralNodes(nodeCount, width, height);

    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const resize = () => {
      width = container.clientWidth || window.innerWidth || 1200;
      height = container.clientHeight || window.innerHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (nodes.length === 0) {
        nodes = createNeuralNodes(nodeCount, width, height);
      }
    };

    const drawFrame = (timeSec: number, advance: boolean) => {
      ctx.clearRect(0, 0, width, height);

      if (advance) {
        smoothX += (pointerX - smoothX) * 0.05;
        smoothY += (pointerY - smoothY) * 0.05;
      }

      const pxOffset = smoothX * 16;
      const pyOffset = smoothY * 12;

      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (advance) {
          node.x += node.vx;
          node.y += node.vy;
          if (node.x < -20) node.x = width + 20;
          else if (node.x > width + 20) node.x = -20;
          if (node.y < -20) node.y = height + 20;
          else if (node.y > height + 20) node.y = -20;
        }
      }

      // Draw fine neural connection lines
      ctx.lineWidth = 0.75;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        const ax = a.x + pxOffset * a.depth;
        const ay = a.y + pyOffset * a.depth;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const bx = b.x + pxOffset * b.depth;
          const by = b.y + pyOffset * b.depth;
          const dx = ax - bx;
          const dy = ay - by;
          const distSq = dx * dx + dy * dy;
          if (distSq > maxDistance * maxDistance) continue;

          const dist = Math.sqrt(distSq);
          const alpha = (1 - dist / maxDistance) * 0.2;
          if (alpha <= 0.01) continue;

          ctx.strokeStyle = `rgba(184, 149, 90, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }

      // Draw luminous gold nodes
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const nx = n.x + pxOffset * n.depth;
        const ny = n.y + pyOffset * n.depth;
        const pulse = advance
          ? 0.5 + 0.5 * Math.sin(timeSec * 1.4 + n.pulsePhase)
          : 0.65;
        const nodeAlpha = 0.25 + pulse * 0.4;

        ctx.fillStyle = `rgba(215, 189, 138, ${nodeAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(nx, ny, n.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    resize();

    const handlePointerMove = (e: PointerEvent) => {
      if (isCoarsePointer || prefersReducedMotion) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };

    window.addEventListener('resize', resize);
    if (!isCoarsePointer && !prefersReducedMotion) {
      window.addEventListener('pointermove', handlePointerMove, {passive: true});
    }

    if (prefersReducedMotion || !isVisible || !isInView) {
      drawFrame(0, false);
      return () => {
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', handlePointerMove);
      };
    }

    let rafId = 0;
    const loop = (now: number) => {
      drawFrame(now * 0.001, true);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [prefersReducedMotion, isVisible, isInView, variant]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none overflow-hidden select-none ${
        variant === 'fullpage' ? 'fixed inset-0' : 'absolute inset-0'
      } ${className}`}
    >
      {/* Obsidian ambient radial gold glow */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            variant === 'fullpage'
              ? 'radial-gradient(78% 54% at 50% 4%, rgba(184, 149, 90, 0.17) 0%, rgba(8, 9, 9, 0) 74%), radial-gradient(48% 58% at 10% 52%, rgba(184, 149, 90, 0.08) 0%, rgba(8, 9, 9, 0) 70%), radial-gradient(48% 58% at 90% 52%, rgba(215, 189, 138, 0.08) 0%, rgba(8, 9, 9, 0) 70%), radial-gradient(62% 44% at 50% 96%, rgba(215, 189, 138, 0.11) 0%, rgba(8, 9, 9, 0) 76%)'
              : 'radial-gradient(60% 48% at 50% 6%, rgba(184, 149, 90, 0.16) 0%, rgba(8, 9, 9, 0) 70%), radial-gradient(45% 40% at 50% 96%, rgba(215, 189, 138, 0.09) 0%, rgba(8, 9, 9, 0) 75%)',
        }}
      />

      {/* Perspective Digital Grid Floor */}
      <div className="nx-perspective-grid-wrap">
        <div className="nx-perspective-grid" />
      </div>

      {/* Circuit-board Architectural Gold Traces */}
      <svg
        viewBox="0 0 1440 600"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-35"
        fill="none"
      >
        <g stroke="#B8955A" strokeOpacity="0.22" strokeWidth="1">
          <path d="M20 110 H240 L290 160 H450" />
          <path d="M1420 110 H1200 L1150 160 H990" />
          <path d="M60 480 H280 L325 435 H470" />
          <path d="M1380 480 H1160 L1115 435 H970" />
          <path d="M0 290 H130 L165 255 H255" strokeOpacity="0.16" />
          <path d="M1440 290 H1310 L1275 255 H1185" strokeOpacity="0.16" />
        </g>
        <g fill="#D7BD8A" fillOpacity="0.45">
          <circle cx="240" cy="110" r="2.2" />
          <circle cx="450" cy="160" r="2.5" />
          <circle cx="1200" cy="110" r="2.2" />
          <circle cx="990" cy="160" r="2.5" />
          <circle cx="280" cy="480" r="2.2" />
          <circle cx="470" cy="435" r="2.5" />
          <circle cx="1160" cy="480" r="2.2" />
          <circle cx="970" cy="435" r="2.5" />
          <circle cx="255" cy="255" r="2" fillOpacity="0.34" />
          <circle cx="1185" cy="255" r="2" fillOpacity="0.34" />
        </g>
      </svg>

      {/* AI Neural Network Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle Scanning Beam */}
      <div className="nx-scan-beam" />

      {/* Radial Edge Vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(8, 9, 9, 0.72) 100%)',
        }}
      />
    </div>
  );
}
export default FuturisticLaunchBackdrop;
