import { useEffect, useRef } from 'react';

export default function CircuitCanvas({ theme = 'dark' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isLight = theme === 'light';
    let width = window.innerWidth;
    let height = window.innerHeight;
    let particles = [];
    let rafId = null;
    let startTimer = null;
    const pointer = { x: -9999, y: -9999, active: false };
    const MAX_DIST_SQ = 125 * 125;

    function setupCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(28, Math.max(12, Math.floor((width * height) / 48000)));
      particles = Array.from({ length: targetCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.34,
        vy: (Math.random() - 0.5) * 0.34,
        r: Math.random() * 1.4 + 0.7,
        isGold: idx % 3 === 0,
      }));
    }

    function drawFrame() {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!prefersReducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > width) p.vx *= -1;
          if (p.y < 0 || p.y > height) p.vy *= -1;
        }

        let boost = 0;
        if (pointer.active) {
          const pdx = p.x - pointer.x;
          const pdy = p.y - pointer.y;
          const pDistSq = pdx * pdx + pdy * pdy;
          if (pDistSq < 170 * 170) {
            boost = 1 - Math.sqrt(pDistSq) / 170;
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + boost * 1.2, 0, Math.PI * 2);
        if (boost > 0.1) {
          ctx.fillStyle = `rgba(245, 158, 11, ${0.55 + boost * 0.4})`;
        } else if (p.isGold) {
          ctx.fillStyle = isLight ? 'rgba(217, 119, 6, 0.35)' : 'rgba(245, 158, 11, 0.42)';
        } else {
          ctx.fillStyle = isLight ? 'rgba(8, 145, 178, 0.35)' : 'rgba(34, 211, 238, 0.45)';
        }
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < MAX_DIST_SQ) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            const alpha = 0.14 * (1 - Math.sqrt(distSq) / 125);
            ctx.strokeStyle = isLight
              ? `rgba(14, 116, 144, ${alpha})`
              : `rgba(34, 211, 238, ${alpha})`;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
        }
      }

      if (!prefersReducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    function handleResize() {
      setupCanvas();
      if (prefersReducedMotion) drawFrame();
    }

    function handleVisibility() {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && !prefersReducedMotion && !rafId) {
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    function handleMouseMove(e) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    }

    function handleMouseLeave() {
      pointer.active = false;
    }

    // Defer canvas init slightly so Hero paints immediately
    startTimer = setTimeout(() => {
      setupCanvas();
      drawFrame();
    }, 50);

    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      if (startTimer) clearTimeout(startTimer);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [theme]);

  return <canvas ref={canvasRef} className="bg-circuit-canvas" aria-hidden="true" />;
}
