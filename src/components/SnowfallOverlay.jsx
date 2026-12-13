import React, { useEffect, useRef } from 'react';

export default function SnowfallOverlay({ enabled = true, darkMode = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animationId;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const flakeCount = Math.min(62, Math.max(30, Math.floor(width / 26)));
    const flakes = Array.from({ length: flakeCount }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.1 + Math.random() * 2.2,
      vy: 0.35 + Math.random() * 0.72,
      vx: (Math.random() - 0.5) * 0.32,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.45,
      star: idx % 10 === 0,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.phase += 0.012;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * 0.22;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        else if (f.x < -6) f.x = width + 6;

        if (f.star) {
          const twinkle = 0.55 + 0.45 * Math.sin(f.phase * 2.2);
          ctx.fillStyle = darkMode
            ? `rgba(230, 199, 122, ${0.42 * twinkle})`
            : `rgba(41, 119, 122, ${0.32 * twinkle})`;
          ctx.fillRect(f.x - 0.7, f.y - 3, 1.4, 6);
          ctx.fillRect(f.x - 3, f.y - 0.7, 6, 1.4);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        const aqua = f.r > 2.2;
        ctx.fillStyle = darkMode
          ? aqua
            ? `rgba(128, 201, 203, ${Math.min(0.55, f.alpha)})`
            : `rgba(247, 248, 246, ${f.alpha * 0.75})`
          : `rgba(128, 201, 203, ${Math.min(0.5, f.alpha)})`;
        ctx.fill();
      }
      animationId = requestAnimationFrame(render);
    };

    animationId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
    };
  }, [enabled, darkMode]);

  if (!enabled) return null;

  return (
    <>
      {/* Subtle Winter Aurora Borealis Ambient Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="aurora-layer absolute -top-28 -left-24 w-[44rem] h-[24rem] rounded-full blur-3xl"
          style={{
            background: darkMode
              ? 'radial-gradient(circle, rgba(128,201,203,0.14) 0%, rgba(67,153,142,0.08) 45%, transparent 72%)'
              : 'radial-gradient(circle, rgba(128,201,203,0.22) 0%, rgba(128,201,203,0.06) 55%, transparent 75%)',
          }}
        />
        <div
          className="aurora-layer absolute -top-20 right-[-8rem] w-[38rem] h-[22rem] rounded-full blur-3xl"
          style={{
            animationDelay: '-8s',
            background: darkMode
              ? 'radial-gradient(circle, rgba(79,168,156,0.12) 0%, rgba(230,199,122,0.06) 45%, transparent 72%)'
              : 'radial-gradient(circle, rgba(230,199,122,0.12) 0%, rgba(128,201,203,0.12) 50%, transparent 75%)',
          }}
        />
      </div>

      {/* Gentle Snowfall + Twinkling Winter Starlight */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30"
      />
    </>
  );
}
