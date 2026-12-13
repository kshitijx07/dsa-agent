import React, { useEffect, useRef } from 'react';
import Holiday3DScene from './Holiday3DScene';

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

    const flakeCount = Math.min(68, Math.max(32, Math.floor(width / 24)));
    const flakes = Array.from({ length: flakeCount }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.0 + Math.random() * 2.2,
      vy: 0.36 + Math.random() * 0.72,
      vx: (Math.random() - 0.5) * 0.34,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.48,
      star: idx % 11 === 0,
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
          const twinkle = 0.55 + 0.45 * Math.sin(f.phase * 2.1);
          ctx.fillStyle = darkMode
            ? `rgba(230, 199, 122, ${0.42 * twinkle})`
            : `rgba(41, 119, 122, ${0.3 * twinkle})`;
          ctx.fillRect(f.x - 0.65, f.y - 2.8, 1.3, 5.6);
          ctx.fillRect(f.x - 2.8, f.y - 0.65, 5.6, 1.3);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        const aqua = f.r > 2.2;
        ctx.fillStyle = darkMode
          ? aqua
            ? `rgba(128, 201, 203, ${Math.min(0.55, f.alpha)})`
            : `rgba(247, 248, 246, ${f.alpha * 0.78})`
          : `rgba(128, 201, 203, ${Math.min(0.52, f.alpha)})`;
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
      {/* Polar Aurora Borealis Curtains across Upper Horizon */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {/* Primary Vertical Aurora Curtain */}
        <div
          className="aurora-curtain absolute -top-12 left-[-8%] w-[116%] h-[38vh] blur-3xl"
          style={{
            background: darkMode
              ? 'linear-gradient(105deg, transparent 5%, rgba(69,196,158,0.16) 24%, rgba(128,201,203,0.20) 46%, rgba(94,168,200,0.14) 68%, rgba(154,128,203,0.09) 85%, transparent 96%)'
              : 'linear-gradient(105deg, transparent 5%, rgba(69,196,158,0.12) 26%, rgba(128,201,203,0.22) 52%, rgba(94,168,200,0.12) 78%, transparent 96%)',
            maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 15%, rgba(0,0,0,0) 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 15%, rgba(0,0,0,0) 100%)',
          }}
        />
        {/* Secondary Shimmering Polar Ribbon */}
        <div
          className="aurora-shimmer absolute top-4 right-[-10%] w-[90%] h-[28vh] blur-2xl"
          style={{
            background: darkMode
              ? 'radial-gradient(ellipse at 65% 20%, rgba(128,201,203,0.18) 0%, rgba(79,168,156,0.10) 45%, transparent 75%)'
              : 'radial-gradient(ellipse at 65% 20%, rgba(128,201,203,0.18) 0%, rgba(230,199,122,0.09) 45%, transparent 75%)',
          }}
        />
      </div>

      {/* Bottom Polar Snowbank Deposit + Embedded Mini Pine & Gift Silhouettes */}
      <div aria-hidden="true" className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 overflow-hidden">
        <svg
          viewBox="0 0 1440 44"
          preserveAspectRatio="none"
          className="w-full h-7 sm:h-9 block"
        >
          {/* Back subtle ice drift */}
          <path
            d="M0,26 Q140,12 290,24 T590,22 T900,26 T1210,16 T1440,24 L1440,44 L0,44 Z"
            fill={darkMode ? 'rgba(128, 201, 203, 0.14)' : 'rgba(128, 201, 203, 0.25)'}
          />
          {/* Front soft snow deposit bank */}
          <path
            d="M0,32 Q95,21 210,30 T440,29 T710,33 T980,24 T1240,31 T1440,26 L1440,44 L0,44 Z"
            fill={darkMode ? '#DDEAF0' : '#FFFFFF'}
            fillOpacity={darkMode ? '0.88' : '0.92'}
          />
          {/* Embedded miniature winter pine silhouette on bottom-left snowbank */}
          <g transform="translate(34, 8)" opacity={darkMode ? '0.82' : '0.75'}>
            <polygon points="8,0 1,12 15,12" fill="#4FA89C" />
            <polygon points="8,6 0,18 16,18" fill="#3C8D82" />
            <circle cx="8" cy="0" r="1.4" fill="#E6C77A" />
          </g>
          {/* Second tiny frosted pine */}
          <g transform="translate(54, 13)" opacity={darkMode ? '0.68' : '0.62'}>
            <polygon points="6,0 1,9 11,9" fill="#63B3A8" />
            <polygon points="6,4 0,13 12,13" fill="#4FA89C" />
          </g>
          {/* Embedded tiny gift silhouette + glowing warm lantern dot on bottom-right snowbank */}
          <g transform="translate(1378, 12)" opacity={darkMode ? '0.85' : '0.8'}>
            <rect x="0" y="4" width="12" height="10" rx="1.5" fill="#DF7E84" />
            <rect x="5" y="4" width="2" height="10" fill="#E6C77A" />
            <rect x="0" y="8" width="12" height="2" fill="#E6C77A" />
            <circle cx="4.2" cy="2.5" r="1.4" fill="none" stroke="#E6C77A" strokeWidth="1.2" />
            <circle cx="7.8" cy="2.5" r="1.4" fill="none" stroke="#E6C77A" strokeWidth="1.2" />
          </g>
          <circle cx="1364" cy="22" r="2.2" fill="#E6C77A" opacity="0.85" />
          <circle cx="1364" cy="22" r="5" fill="#E6C77A" opacity="0.22" />
        </svg>
      </div>

      {/* Ambient Interactive 3D Floating Holiday Artifacts */}
      <Holiday3DScene variant="ambient" />

      {/* Falling Snow + Polar Star Sparkles */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30"
      />
    </>
  );
}
