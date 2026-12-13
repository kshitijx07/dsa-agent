import React, { useEffect, useState } from 'react';

/**
 * Tactile 3D clay figurine & ornament SVGs with radial volumetric shading,
 * rim highlights, CSS preserve-3d motion, and subtle cursor parallax.
 */
export function ClaySantaWithSnowball({ size = 96, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`drop-shadow-[0_14px_22px_rgba(0,0,0,0.35)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="clayRed" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FF6B6B" />
          <stop offset="60%" stopColor="#D9383A" />
          <stop offset="100%" stopColor="#8F1D22" />
        </radialGradient>
        <radialGradient id="claySkin" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFE1C8" />
          <stop offset="70%" stopColor="#F5B994" />
          <stop offset="100%" stopColor="#D48D6A" />
        </radialGradient>
        <radialGradient id="clayWhite" cx="32%" cy="28%" r="75%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#E6EFF2" />
          <stop offset="100%" stopColor="#B8C8CE" />
        </radialGradient>
        <radialGradient id="snowSphere" cx="32%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#E9F2F5" />
          <stop offset="88%" stopColor="#C1D4DA" />
          <stop offset="100%" stopColor="#9AB3BC" />
        </radialGradient>
      </defs>

      {/* Contact AO shadow */}
      <ellipse cx="68" cy="118" rx="52" ry="8" fill="rgba(0,0,0,0.28)" />

      {/* Santa Legs / Boots */}
      <ellipse cx="36" cy="108" rx="11" ry="7" fill="#F2F6F8" />
      <ellipse cx="52" cy="111" rx="11" ry="7" fill="#E4ECEF" />
      <rect x="28" y="88" width="14" height="20" rx="7" fill="url(#clayRed)" />
      <rect x="44" y="90" width="14" height="20" rx="7" fill="url(#clayRed)" />

      {/* Santa Torso */}
      <rect x="24" y="54" width="40" height="44" rx="19" fill="url(#clayRed)" />
      <rect x="24" y="77" width="40" height="7" rx="3" fill="#232B2C" />
      <rect x="41" y="75.5" width="9" height="10" rx="2.5" fill="#E6C77A" />

      {/* Santa Head & Beard */}
      <circle cx="44" cy="40" r="16" fill="url(#claySkin)" />
      <path d="M27 42 C27 62, 61 62, 61 42 C55 46, 33 46, 27 42 Z" fill="url(#clayWhite)" />
      {/* Glasses */}
      <circle cx="38" cy="39" r="4.5" stroke="#222" strokeWidth="1.8" fill="rgba(255,255,255,0.25)" />
      <circle cx="50" cy="39" r="4.5" stroke="#222" strokeWidth="1.8" fill="rgba(255,255,255,0.25)" />
      <line x1="42.5" y1="39" x2="45.5" y2="39" stroke="#222" strokeWidth="1.8" />
      <circle cx="44" cy="43" r="2.6" fill="#E88B72" />

      {/* Hat + Pom-Pom */}
      <path d="M27 32 C29 14, 53 12, 60 28 Z" fill="url(#clayRed)" />
      <rect x="25" y="29" width="37" height="8" rx="4" fill="url(#clayWhite)" />
      <circle cx="62" cy="24" r="5.5" fill="url(#clayWhite)" />

      {/* Giant 3D Snowball being pushed */}
      <g className="clay-3d-roll" style={{ transformOrigin: '94px 80px' }}>
        <circle cx="94" cy="80" r="34" fill="url(#snowSphere)" />
        <ellipse cx="82" cy="64" rx="10" ry="6" transform="rotate(-24 82 64)" fill="rgba(255,255,255,0.65)" />
      </g>

      {/* Santa Arm & Mitten pressing snowball */}
      <path d="M49 62 C61 60, 66 64, 70 71" stroke="url(#clayRed)" strokeWidth="11" strokeLinecap="round" />
      <circle cx="71" cy="71" r="6" fill="url(#clayWhite)" />
    </svg>
  );
}

export function ClayGiftBox3D({ size = 72, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 110 110"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`drop-shadow-[0_14px_20px_rgba(0,0,0,0.32)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="giftFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F45D63" />
          <stop offset="100%" stopColor="#B82931" />
        </linearGradient>
        <linearGradient id="giftSide" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#D63B42" />
          <stop offset="100%" stopColor="#851920" />
        </linearGradient>
        <linearGradient id="giftTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF7A7F" />
          <stop offset="100%" stopColor="#E04349" />
        </linearGradient>
        <radialGradient id="ribbonSilk" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#DFECEF" />
          <stop offset="100%" stopColor="#A9C1C8" />
        </radialGradient>
      </defs>

      <ellipse cx="55" cy="99" rx="34" ry="6" fill="rgba(0,0,0,0.26)" />

      {/* 3D Isometric Cube Faces */}
      <polygon points="55,44 90,32 90,82 55,95" fill="url(#giftSide)" />
      <polygon points="20,32 55,44 55,95 20,82" fill="url(#giftFront)" />
      {/* Lid overhang */}
      <polygon points="16,28 55,16 94,28 55,41" fill="url(#giftTop)" />
      <polygon points="16,28 55,41 55,50 16,37" fill="#EF4E54" />
      <polygon points="55,41 94,28 94,37 55,50" fill="#B92A32" />

      {/* Snow dots decoration */}
      <circle cx="31" cy="60" r="2.2" fill="rgba(255,255,255,0.65)" />
      <circle cx="43" cy="76" r="2.2" fill="rgba(255,255,255,0.65)" />
      <circle cx="72" cy="56" r="2.1" fill="rgba(255,255,255,0.5)" />
      <circle cx="80" cy="74" r="2.1" fill="rgba(255,255,255,0.5)" />

      {/* 3D Silk Ribbon Straps */}
      <polygon points="34,34 42,37 42,90 34,87" fill="url(#ribbonSilk)" />
      <polygon points="69,36 77,33 77,87 69,90" fill="url(#ribbonSilk)" />
      <polygon points="33,22 76,34 70,36 27,24" fill="url(#ribbonSilk)" />
      <polygon points="36,35 79,22 73,20 30,33" fill="url(#ribbonSilk)" />

      {/* Bow Loops */}
      <path d="M55 24 C42 9, 28 16, 42 25 Z" fill="url(#ribbonSilk)" />
      <path d="M55 24 C68 9, 82 16, 68 25 Z" fill="url(#ribbonSilk)" />
      <circle cx="55" cy="24" r="4.8" fill="#80C9CB" />
    </svg>
  );
}

export function ClayHollyCandyCandle({ variant = 'candy', size = 56, className = '' }) {
  if (variant === 'candle') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`drop-shadow-[0_12px_18px_rgba(0,0,0,0.3)] ${className}`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="goldStand" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFE28A" />
            <stop offset="65%" stopColor="#E6B23A" />
            <stop offset="100%" stopColor="#A67414" />
          </radialGradient>
          <radialGradient id="waxBody" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor="#E4EDF0" />
            <stop offset="100%" stopColor="#B8C7CD" />
          </radialGradient>
        </defs>
        <ellipse cx="40" cy="88" rx="22" ry="5" fill="rgba(0,0,0,0.25)" />
        {/* Warm glow */}
        <circle cx="40" cy="22" r="18" fill="#E6C77A" fillOpacity="0.22" />
        {/* Flame */}
        <path
          d="M40 8 C46 18, 46 26, 40 28 C34 26, 34 18, 40 8 Z"
          fill="#FF7B54"
          className="clay-3d-flame"
        />
        <path d="M40 15 C43 20, 43 25, 40 26 C37 25, 37 20, 40 15 Z" fill="#FFE680" />
        {/* Wax Cylinder */}
        <rect x="29" y="30" width="22" height="32" rx="6" fill="url(#waxBody)" />
        {/* Holder Dish */}
        <rect x="22" y="60" width="36" height="8" rx="4" fill="url(#goldStand)" />
        <rect x="34" y="66" width="12" height="14" rx="4" fill="url(#goldStand)" />
        <rect x="24" y="78" width="32" height="8" rx="4" fill="url(#goldStand)" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`drop-shadow-[0_12px_18px_rgba(0,0,0,0.28)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="candyGloss" cx="32%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#80C9CB" />
          <stop offset="100%" stopColor="#29777A" />
        </radialGradient>
      </defs>
      <rect x="38" y="54" width="4" height="34" rx="2" fill="#DCE7EA" />
      <circle cx="40" cy="34" r="24" fill="url(#candyGloss)" />
      <path d="M40 34 C40 22, 54 22, 52 34 C50 48, 26 46, 26 32 C26 16, 52 14, 58 28" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" fill="none" opacity="0.88" />
      <ellipse cx="32" cy="24" rx="7" ry="4" transform="rotate(-25 32 24)" fill="rgba(255,255,255,0.6)" />
    </svg>
  );
}

/**
 * Ambient 3D floating Christmas figurines reacting smoothly to pointer parallax.
 */
export default function Holiday3DScene({ variant = 'ambient' }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e) => {
      const nx = (e.clientX / (window.innerWidth || 1) - 0.5) * 2;
      const ny = (e.clientY / (window.innerHeight || 1) - 0.5) * 2;
      setTilt({ x: nx, y: ny });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  if (variant === 'hero') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none hidden md:flex items-center justify-center gap-12 select-none"
        style={{ perspective: '1000px' }}
      >
        <div
          className="transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${tilt.x * -14}px, ${tilt.y * -10}px, 0) rotateY(${tilt.x * 10}deg) rotateX(${tilt.y * -8}deg)`,
          }}
        >
          <div className="clay-3d-float">
            <ClaySantaWithSnowball size={94} />
          </div>
        </div>

        <div
          className="transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${tilt.x * 16}px, ${tilt.y * -12}px, 0) rotateY(${tilt.x * 12}deg) rotateX(${tilt.y * -8}deg)`,
          }}
        >
          <div className="clay-3d-gift">
            <ClayGiftBox3D size={78} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden hidden lg:block select-none"
      style={{ perspective: '1200px' }}
    >
      {/* Floating 3D Aqua-Swirl Candy Ornament (Upper Left Periphery) */}
      <div
        className="absolute top-24 left-6 opacity-80 transition-transform duration-500 ease-out"
        style={{
          transform: `translate3d(${tilt.x * -12}px, ${tilt.y * -8}px, 0) rotateY(${tilt.x * 12}deg)`,
        }}
      >
        <div className="clay-3d-float" style={{ animationDelay: '-1.5s' }}>
          <ClayHollyCandyCandle variant="candy" size={50} />
        </div>
      </div>

      {/* Floating 3D Glowing Holiday Candle (Upper Right Periphery) */}
      <div
        className="absolute top-24 right-7 opacity-85 transition-transform duration-500 ease-out"
        style={{
          transform: `translate3d(${tilt.x * 14}px, ${tilt.y * -10}px, 0) rotateY(${tilt.x * 10}deg)`,
        }}
      >
        <div className="clay-3d-gift" style={{ animationDelay: '-3.2s' }}>
          <ClayHollyCandyCandle variant="candle" size={52} />
        </div>
      </div>
    </div>
  );
}
