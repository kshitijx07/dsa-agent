import React, { useEffect, useState } from 'react';
import { acquirePointerParallax } from '../utils/pointerParallax';

/**
 * Pointer parallax for the ambient 3D clay ornaments. The position lives in the CSS variables
 * --tilt-x / --tilt-y (see utils/pointerParallax.js), so mouse movement causes no React re-render.
 */
function usePointerParallax() {
  useEffect(() => acquirePointerParallax(), []);
}

/**
 * Reactive Light vs Dark class observer so custom 3D Christmas clay artifacts
 * display Pastel Green / Cranberry Red / Gold in Light Mode and Aqua Splash in Dark Mode.
 */
function useIsDarkMode() {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const el = document.documentElement;
    const update = () => setIsDark(el.classList.contains('dark'));
    update();
    const obs = new MutationObserver(update);
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  return isDark;
}

/**
 * Theme palette helper: keeps Dark Mode on Aqua Splash (#80C9CB) and
 * gives Light Mode its own Pastel Christmas scheme (#7DC49D Pine, #DF6B74 Cranberry, #D9B15A Gold).
 */
function getThemePalette(isDark) {
  if (isDark) {
    return {
      accentLight: '#80C9CB',
      accentDeep: '#29777A',
      coral: '#D9383A',
      coralLight: '#FF6B6B',
      coralDeep: '#8F1D22',
      gold: '#E6C77A',
      pine: '#2E8C7F',
      shadowFilter: 'drop-shadow-[0_12px_18px_rgba(0,0,0,0.32)]',
    };
  }
  return {
    accentLight: '#7DC49D',
    accentDeep: '#25734E',
    coral: '#DF6B74',
    coralLight: '#F48F96',
    coralDeep: '#B3434D',
    gold: '#D9B15A',
    pine: '#3E9468',
    shadowFilter: 'drop-shadow-[0_10px_16px_rgba(24,36,30,0.16)]',
  };
}

export function ClaySantaWithSnowball({ size = 96, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${p.shadowFilter} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="clayRed" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={p.coralLight} />
          <stop offset="60%" stopColor={p.coral} />
          <stop offset="100%" stopColor={p.coralDeep} />
        </radialGradient>
        <radialGradient id="claySkin" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFE1C8" />
          <stop offset="70%" stopColor="#F5B994" />
          <stop offset="100%" stopColor="#D48D6A" />
        </radialGradient>
        <radialGradient id="clayWhite" cx="32%" cy="28%" r="75%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#EBF2EE" />
          <stop offset="100%" stopColor="#C1CFC8" />
        </radialGradient>
        <radialGradient id="snowSphere" cx="32%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#EEF5F2" />
          <stop offset="88%" stopColor="#C8DBD3" />
          <stop offset="100%" stopColor="#A2BDB2" />
        </radialGradient>
      </defs>

      <ellipse cx="68" cy="118" rx="52" ry="8" fill={isDark ? 'rgba(0,0,0,0.28)' : 'rgba(24,36,30,0.14)'} />

      {/* Santa Legs / Boots */}
      <ellipse cx="36" cy="108" rx="11" ry="7" fill="#F2F6F8" />
      <ellipse cx="52" cy="111" rx="11" ry="7" fill="#E4ECEF" />
      <rect x="28" y="88" width="14" height="20" rx="7" fill="url(#clayRed)" />
      <rect x="44" y="90" width="14" height="20" rx="7" fill="url(#clayRed)" />

      {/* Santa Torso */}
      <rect x="24" y="54" width="40" height="44" rx="19" fill="url(#clayRed)" />
      <rect x="24" y="77" width="40" height="7" rx="3" fill={isDark ? '#232B2C' : '#23362B'} />
      <rect x="41" y="75.5" width="9" height="10" rx="2.5" fill={p.gold} />

      {/* Santa Head & Beard */}
      <circle cx="44" cy="40" r="16" fill="url(#claySkin)" />
      <path d="M27 42 C27 62, 61 62, 61 42 C55 46, 33 46, 27 42 Z" fill="url(#clayWhite)" />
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
        <ellipse cx="82" cy="64" rx="10" ry="6" transform="rotate(-24 82 64)" fill="rgba(255,255,255,0.72)" />
      </g>

      {/* Santa Arm & Mitten pressing snowball */}
      <path d="M49 62 C61 60, 66 64, 70 71" stroke="url(#clayRed)" strokeWidth="11" strokeLinecap="round" />
      <circle cx="71" cy="71" r="6" fill="url(#clayWhite)" />
    </svg>
  );
}

export function ClayGiftBox3D({ size = 72, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 110 110"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${p.shadowFilter} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="giftFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isDark ? '#F45D63' : '#F0838B'} />
          <stop offset="100%" stopColor={p.coralDeep} />
        </linearGradient>
        <linearGradient id="giftSide" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.coral} />
          <stop offset="100%" stopColor={isDark ? '#851920' : '#96323C'} />
        </linearGradient>
        <linearGradient id="giftTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isDark ? '#FF7A7F' : '#F89EA4'} />
          <stop offset="100%" stopColor={p.coral} />
        </linearGradient>
        <radialGradient id="ribbonSilk" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor={isDark ? '#DFECEF' : '#BCE5CE'} />
          <stop offset="100%" stopColor={isDark ? '#A9C1C8' : '#7DC49D'} />
        </radialGradient>
      </defs>

      <ellipse cx="55" cy="99" rx="34" ry="6" fill={isDark ? 'rgba(0,0,0,0.26)' : 'rgba(24,36,30,0.14)'} />

      {/* 3D Isometric Cube Faces */}
      <polygon points="55,44 90,32 90,82 55,95" fill="url(#giftSide)" />
      <polygon points="20,32 55,44 55,95 20,82" fill="url(#giftFront)" />
      <polygon points="16,28 55,16 94,28 55,41" fill="url(#giftTop)" />
      <polygon points="16,28 55,41 55,50 16,37" fill={p.coral} />
      <polygon points="55,41 94,28 94,37 55,50" fill={p.coralDeep} />

      {/* Snow dots decoration */}
      <circle cx="31" cy="60" r="2.2" fill="rgba(255,255,255,0.72)" />
      <circle cx="43" cy="76" r="2.2" fill="rgba(255,255,255,0.72)" />
      <circle cx="72" cy="56" r="2.1" fill="rgba(255,255,255,0.58)" />
      <circle cx="80" cy="74" r="2.1" fill="rgba(255,255,255,0.58)" />

      {/* 3D Silk Ribbon Straps */}
      <polygon points="34,34 42,37 42,90 34,87" fill="url(#ribbonSilk)" />
      <polygon points="69,36 77,33 77,87 69,90" fill="url(#ribbonSilk)" />
      <polygon points="33,22 76,34 70,36 27,24" fill="url(#ribbonSilk)" />
      <polygon points="36,35 79,22 73,20 30,33" fill="url(#ribbonSilk)" />

      {/* Bow Loops */}
      <path d="M55 24 C42 9, 28 16, 42 25 Z" fill="url(#ribbonSilk)" />
      <path d="M55 24 C68 9, 82 16, 68 25 Z" fill="url(#ribbonSilk)" />
      <circle cx="55" cy="24" r="4.8" fill={p.accentLight} />
    </svg>
  );
}

export function ClayHollyCandyCandle({ variant = 'candy', size = 56, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  if (variant === 'candle') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${p.shadowFilter} ${className}`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="goldStand" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFE28A" />
            <stop offset="65%" stopColor={p.gold} />
            <stop offset="100%" stopColor="#A67414" />
          </radialGradient>
          <radialGradient id="waxBody" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor={isDark ? '#E4EDF0' : '#FBECEE'} />
            <stop offset="100%" stopColor={isDark ? '#B8C7CD' : '#DF6B74'} />
          </radialGradient>
        </defs>
        <ellipse cx="40" cy="88" rx="22" ry="5" fill={isDark ? 'rgba(0,0,0,0.25)' : 'rgba(24,36,30,0.12)'} />
        <circle cx="40" cy="22" r="18" fill={p.gold} fillOpacity="0.25" />
        <path d="M40 8 C46 18, 46 26, 40 28 C34 26, 34 18, 40 8 Z" fill="#FF7B54" className="clay-3d-flame" />
        <path d="M40 15 C43 20, 43 25, 40 26 C37 25, 37 20, 40 15 Z" fill="#FFE680" />
        <rect x="29" y="30" width="22" height="32" rx="6" fill="url(#waxBody)" />
        {/* Light Mode Holly Leaf accent at candle base */}
        {!isDark && (
          <g>
            <ellipse cx="26" cy="59" rx="5" ry="2.5" transform="rotate(-25 26 59)" fill="#7DC49D" />
            <ellipse cx="54" cy="59" rx="5" ry="2.5" transform="rotate(25 54 59)" fill="#7DC49D" />
            <circle cx="40" cy="59" r="2.2" fill="#DF6B74" />
          </g>
        )}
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
      className={`${p.shadowFilter} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="candyGloss" cx="32%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor={isDark ? '#80C9CB' : '#DF6B74'} />
          <stop offset="100%" stopColor={isDark ? '#29777A' : '#B3434D'} />
        </radialGradient>
      </defs>
      <rect x="38" y="54" width="4" height="34" rx="2" fill={isDark ? '#DCE7EA' : '#D5E0D8'} />
      <circle cx="40" cy="34" r="24" fill="url(#candyGloss)" />
      <path d="M40 34 C40 22, 54 22, 52 34 C50 48, 26 46, 26 32 C26 16, 52 14, 58 28" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" fill="none" opacity="0.92" />
      <ellipse cx="32" cy="24" rx="7" ry="4" transform="rotate(-25 32 24)" fill="rgba(255,255,255,0.65)" />
    </svg>
  );
}

export function ClaySnowmanSled3D({ size = 64, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 96 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="smBodySnow" cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#EDF4F0" />
          <stop offset="100%" stopColor="#BACAC2" />
        </radialGradient>
        <linearGradient id="smWoodSled" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C98856" />
          <stop offset="100%" stopColor="#7C4B28" />
        </linearGradient>
      </defs>
      <path d="M16 66 L76 66 C82 66 86 60 82 56" stroke="#A6B7BC" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="18" y="57" width="54" height="7" rx="3.5" fill="url(#smWoodSled)" />
      <circle cx="44" cy="44" r="15" fill="url(#smBodySnow)" />
      <circle cx="44" cy="25" r="11" fill="url(#smBodySnow)" />
      <rect x="33" y="32" width="22" height="5.5" rx="2.75" fill={p.accentLight} />
      <path d="M51 35 L63 40" stroke={p.accentLight} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M33 21 C34 11, 54 11, 55 21 Z" fill={p.coral} />
      <circle cx="44" cy="11" r="3.5" fill="#FFFFFF" />
      <polygon points="34,25 27,27 34,28.5" fill="#FF8C42" />
      <circle cx="40" cy="23" r="1.4" fill="#1E2728" />
    </svg>
  );
}

export function ClaySnowflakeBauble3D({ size = 50, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 82" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="baubleAqua" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor={isDark ? '#80C9CB' : '#DF6B74'} />
          <stop offset="100%" stopColor={isDark ? '#29777A' : '#B3434D'} />
        </radialGradient>
      </defs>
      <circle cx="36" cy="9" r="3" stroke={p.gold} strokeWidth="2" />
      <rect x="30" y="12" width="12" height="6" rx="2" fill={p.gold} />
      <circle cx="36" cy="44" r="26" fill="url(#baubleAqua)" />
      <g stroke="rgba(255,255,255,0.85)" strokeWidth="2.2" strokeLinecap="round">
        <line x1="36" y1="30" x2="36" y2="58" />
        <line x1="24" y1="37" x2="48" y2="51" />
        <line x1="48" y1="37" x2="24" y2="51" />
      </g>
      <ellipse cx="27" cy="31" rx="6" ry="3.5" transform="rotate(-25 27 31)" fill="rgba(255,255,255,0.65)" />
    </svg>
  );
}

export function ClayGiftTrain3D({ size = 84, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size * 0.65} viewBox="0 0 120 72" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="trainBodyRed" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor={p.coralLight} />
          <stop offset="65%" stopColor={p.coral} />
          <stop offset="100%" stopColor={p.coralDeep} />
        </radialGradient>
      </defs>
      <circle cx="88" cy="12" r="4" fill={isDark ? 'rgba(230,241,245,0.85)' : 'rgba(125,196,157,0.45)'} />
      <circle cx="79" cy="9" r="5" fill={isDark ? 'rgba(230,241,245,0.65)' : 'rgba(223,107,116,0.35)'} />
      <rect x="10" y="34" width="32" height="19" rx="5" fill={p.accentLight} />
      <rect x="23" y="34" width="6" height="19" fill="#FFFFFF" opacity="0.88" />
      <rect x="15" y="25" width="22" height="10" rx="3" fill={p.coral} />
      <rect x="42" y="47" width="8" height="3.5" rx="1.5" fill={p.gold} />
      <rect x="50" y="29" width="44" height="24" rx="7" fill="url(#trainBodyRed)" />
      <rect x="52" y="18" width="19" height="15" rx="4" fill="url(#trainBodyRed)" />
      <rect x="55" y="21" width="12" height="7" rx="2" fill="#F2F7F4" />
      <rect x="83" y="18" width="8" height="12" rx="3" fill={isDark ? '#252E2F' : '#254132'} />
      <g className="clay-roll-cw" style={{ transformOrigin: '20px 56px' }}>
        <circle cx="20" cy="56" r="6.5" fill="#232B2C" stroke={p.gold} strokeWidth="2" />
        <line x1="20" y1="51" x2="20" y2="61" stroke={p.gold} strokeWidth="1.5" />
      </g>
      <g className="clay-roll-cw" style={{ transformOrigin: '34px 56px' }}>
        <circle cx="34" cy="56" r="6.5" fill="#232B2C" stroke={p.gold} strokeWidth="2" />
        <line x1="34" y1="51" x2="34" y2="61" stroke={p.gold} strokeWidth="1.5" />
      </g>
      <g className="clay-roll-cw" style={{ transformOrigin: '60px 56px' }}>
        <circle cx="60" cy="56" r="7.5" fill="#232B2C" stroke={p.gold} strokeWidth="2.2" />
        <line x1="60" y1="50" x2="60" y2="62" stroke={p.gold} strokeWidth="1.5" />
      </g>
      <g className="clay-roll-cw" style={{ transformOrigin: '84px 56px' }}>
        <circle cx="84" cy="56" r="6.5" fill="#232B2C" stroke={p.gold} strokeWidth="2" />
        <line x1="84" y1="51" x2="84" y2="61" stroke={p.gold} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function ClayGingerbread3D({ size = 48, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="gingerWarm" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#E6A96E" />
          <stop offset="70%" stopColor="#BA753E" />
          <stop offset="100%" stopColor="#7B451D" />
        </radialGradient>
      </defs>
      <path d="M36 6 L43.5 23 L62 25 L48 37.5 L52 56 L36 46.5 L20 56 L24 37.5 L10 25 L28.5 23 Z" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" fill="url(#gingerWarm)" />
      <circle cx="31" cy="31" r="2.2" fill="#1E2728" />
      <circle cx="41" cy="31" r="2.2" fill="#1E2728" />
      <path d="M32 38 Q36 42 40 38" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="36" cy="18" r="2.6" fill={p.accentLight} />
    </svg>
  );
}

export function ClayBellOrnament3D({ size = 48, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 76" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="bellGoldClay" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFF0AD" />
          <stop offset="60%" stopColor={p.gold} />
          <stop offset="100%" stopColor="#A67419" />
        </radialGradient>
      </defs>
      <circle cx="36" cy="9" r="4" fill={p.accentLight} />
      <path d="M22 46 C22 25 27 16 36 16 C45 16 50 25 50 46 L56 54 H16 Z" fill="url(#bellGoldClay)" />
      <circle cx="36" cy="57" r="5" fill={p.coral} />
      <path d="M28 15 C21 9 18 17 27 19 Z" fill={p.coral} />
      <path d="M44 15 C51 9 54 17 45 19 Z" fill={p.coral} />
    </svg>
  );
}

export function ClayCodeStar3D({ size = 44, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="starAquaClay" cx="34%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor={p.accentLight} />
          <stop offset="100%" stopColor={p.accentDeep} />
        </radialGradient>
      </defs>
      <path d="M36 8 L44 25 L63 27 L49 40 L53 59 L36 49 L19 59 L23 40 L9 27 L28 25 Z" fill="url(#starAquaClay)" />
      <circle cx="36" cy="36" r="7" fill={isDark ? '#FFE680' : p.coral} opacity="0.92" />
    </svg>
  );
}

export function ClaySnowGlobe3D({ size = 54, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 76 76" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="globeGlassAqua" cx="32%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="55%" stopColor={isDark ? '#B8E4E6' : '#C8ECD9'} stopOpacity="0.82" />
          <stop offset="100%" stopColor={isDark ? '#4F9699' : '#63B088'} stopOpacity="0.88" />
        </radialGradient>
      </defs>
      <circle cx="38" cy="34" r="24" fill="url(#globeGlassAqua)" />
      <polygon points="38,20 28,42 48,42" fill={p.pine} />
      <circle cx="38" cy="19" r="2.6" fill="#FFE680" />
      <ellipse cx="38" cy="45" rx="18" ry="6" fill="#FFFFFF" opacity="0.9" />
      <rect x="24" y="54" width="28" height="10" rx="5" fill={p.coral} />
      <ellipse cx="29" cy="24" rx="6" ry="3.5" transform="rotate(-26 29 24)" fill="rgba(255,255,255,0.68)" />
    </svg>
  );
}

export function ClayReindeerDrift3D({ size = 76, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size * 0.72} viewBox="0 0 110 76" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="deerClay" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#DDA271" />
          <stop offset="70%" stopColor="#B07242" />
          <stop offset="100%" stopColor="#724421" />
        </radialGradient>
      </defs>
      <path d="M70 46 Q88 38 104 44" stroke={p.accentLight} strokeWidth="3.5" strokeLinecap="round" opacity="0.88" />
      <rect x="34" y="34" width="38" height="18" rx="9" fill="url(#deerClay)" />
      <path d="M39 48 L33 65 M46 49 L44 65 M64 49 L62 65 M69 48 L75 63" stroke="#9D6236" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M38 38 L28 24" stroke="url(#deerClay)" strokeWidth="10" strokeLinecap="round" />
      <ellipse cx="24" cy="24" rx="11" ry="8" fill="url(#deerClay)" />
      <path d="M27 17 L30 7 M30 11 L35 9 M22 17 L19 8" stroke={p.gold} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="13" cy="24" r="3.1" fill={p.coral} />
      <rect x="27" y="29" width="13" height="5" rx="2.5" fill={p.accentLight} />
    </svg>
  );
}

export function ClayMiniPineTree3D({ size = 56, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 80 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="pineTierClay" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor={isDark ? '#6CD4C4' : '#8FD4AF'} />
          <stop offset="65%" stopColor={isDark ? '#2E8C7F' : '#3E9468'} />
          <stop offset="100%" stopColor={isDark ? '#1B564E' : '#25734E'} />
        </radialGradient>
      </defs>
      <rect x="34" y="64" width="12" height="14" rx="3" fill="#8C5230" />
      <rect x="28" y="72" width="24" height="10" rx="4" fill={p.coral} />
      <polygon points="40,34 16,66 64,66" fill="url(#pineTierClay)" />
      <polygon points="40,22 20,50 60,50" fill="url(#pineTierClay)" />
      <polygon points="40,12 24,36 56,36" fill="url(#pineTierClay)" />
      <circle cx="40" cy="10" r="4" fill={p.gold} />
      <circle cx="32" cy="43" r="2.7" fill={p.accentLight} />
      <circle cx="47" cy="57" r="2.9" fill={p.coral} />
    </svg>
  );
}

export function ClayCandyCane3D({ size = 50, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 80" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <path d="M46 28 C46 14 26 14 26 28 L26 68" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="round" />
      <path d="M46 28 C46 14 26 14 26 28 L26 68" stroke={isDark ? '#80C9CB' : '#DF6B74'} strokeWidth="11" strokeLinecap="round" strokeDasharray="8 9" />
      <path d="M44 26 C44 17 28 17 28 28" stroke="rgba(255,255,255,0.65)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function ClaySantaSled3D({ size = 78, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size * 0.72} viewBox="0 0 112 78" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <path d="M18 64 L84 64 C94 64 98 56 92 50" stroke={p.gold} strokeWidth="4" strokeLinecap="round" />
      <path d="M22 44 C22 57 34 60 56 60 L78 60 C84 60 86 50 78 46 L52 46 L42 36 H22 Z" fill={p.coralDeep} />
      <circle cx="34" cy="34" r="10" fill={p.accentLight} />
      <rect x="52" y="30" width="18" height="20" rx="8" fill={p.coral} />
      <circle cx="61" cy="22" r="8" fill="#F5B994" />
      <path d="M53 23 C53 33 69 33 69 23 Z" fill="#FFFFFF" />
      <path d="M52 18 C54 8 66 8 70 16 Z" fill={p.coral} />
      <circle cx="71" cy="15" r="2.8" fill="#FFFFFF" />
    </svg>
  );
}

export function ClaySnowballTrio3D({ size = 56, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 88 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="snowTrioSphere" cx="32%" cy="28%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor={isDark ? '#E6F1F5' : '#EEF5F1'} />
          <stop offset="100%" stopColor={isDark ? '#9AB3BC' : '#ADC4BA'} />
        </radialGradient>
      </defs>
      <circle cx="24" cy="40" r="15" fill="url(#snowTrioSphere)" className="clay-roll-ccw" style={{ transformOrigin: '24px 40px' }} />
      <circle cx="52" cy="44" r="12" fill="url(#snowTrioSphere)" />
      <circle cx="72" cy="47" r="8.5" fill="url(#snowTrioSphere)" />
    </svg>
  );
}

export function ClayStocking3D({ size = 48, className = '', isDark = true }) {
  const p = getThemePalette(isDark);
  return (
    <svg width={size} height={size} viewBox="0 0 72 82" fill="none" xmlns="http://www.w3.org/2000/svg" className={`${p.shadowFilter} ${className}`} aria-hidden="true">
      <path d="M26 22 H48 V48 C48 60 32 68 20 62 C12 58 14 46 26 46 Z" fill={p.coral} />
      <rect x="23" y="14" width="28" height="12" rx="6" fill="#FFFFFF" stroke={isDark ? 'none' : '#D5E0D8'} strokeWidth="1" />
      <circle cx="37" cy="20" r="3.2" fill={p.accentLight} />
    </svg>
  );
}

/**
 * Per-page curated 3D clay artifacts with smooth left <-> right rolling tracks,
 * automatic Light Mode Pastel Christmas colorway, and Dark Mode Aqua Splash colorway.
 */
export function PageHolidayTrack({ page = 'chat' }) {
  usePointerParallax();
  const isDark = useIsDarkMode();

  if (page === 'workspace') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden hidden md:block select-none"
        style={{ perspective: '1100px' }}
      >
        <div className="absolute top-[3.65rem] left-0 clay-track-ltr" style={{ '--track-duration': '32s' }}>
          <ClayGiftTrain3D size={52} isDark={isDark} />
        </div>

        <div className="absolute top-[3.6rem] left-0 clay-track-rtl opacity-85" style={{ '--track-duration': '34s', animationDelay: '-15s' }}>
          <div className="clay-pendulum">
            <ClayBellOrnament3D size={30} isDark={isDark} />
          </div>
        </div>

        <div className="absolute bottom-1.5 left-0 clay-track-rtl" style={{ '--track-duration': '28s', animationDelay: '-6s' }}>
          <div className="clay-roll-ccw" style={{ '--roll-duration': '6.5s' }}>
            <ClayGingerbread3D size={38} isDark={isDark} />
          </div>
        </div>

        <div className="absolute bottom-1.5 left-0 clay-track-ltr" style={{ '--track-duration': '30s', animationDelay: '-14s' }}>
          <div className="clay-roll-cw" style={{ '--roll-duration': '8s' }}>
            <ClayCodeStar3D size={36} isDark={isDark} />
          </div>
        </div>

        <div
          className="absolute bottom-16 left-5 opacity-80 transition-transform duration-500 ease-out hidden 2xl:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * -10px), calc(var(--tilt-y, 0) * 10px), 0)` }}
        >
          <div className="clay-3d-float">
            <ClayCodeStar3D size={42} isDark={isDark} />
          </div>
        </div>
      </div>
    );
  }

  if (page === 'knowledge') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden hidden md:block select-none"
        style={{ perspective: '1100px' }}
      >
        <div className="absolute top-[3.6rem] left-0 clay-track-ltr" style={{ '--track-duration': '30s', animationDelay: '-4s' }}>
          <div className="clay-roll-cw" style={{ '--roll-duration': '9s' }}>
            <ClaySnowGlobe3D size={34} isDark={isDark} />
          </div>
        </div>

        <div className="absolute top-44 left-0 opacity-50 clay-track-rtl" style={{ '--track-duration': '34s', animationDelay: '-12s' }}>
          <ClayReindeerDrift3D size={70} isDark={isDark} />
        </div>

        <div className="absolute bottom-1.5 left-0 clay-track-ltr opacity-95" style={{ '--track-duration': '33s', animationDelay: '-17s' }}>
          <div className="clay-3d-float">
            <ClayMiniPineTree3D size={40} isDark={isDark} />
          </div>
        </div>

        <div className="absolute bottom-1.5 left-0 clay-track-rtl opacity-95" style={{ '--track-duration': '29s', animationDelay: '-5s' }}>
          <div className="clay-3d-gift">
            <ClayCandyCane3D size={38} isDark={isDark} />
          </div>
        </div>

        <div
          className="absolute bottom-14 left-5 opacity-90 transition-transform duration-500 ease-out hidden 2xl:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * -12px), calc(var(--tilt-y, 0) * 8px), 0)` }}
        >
          <div className="clay-3d-float">
            <ClayMiniPineTree3D size={52} isDark={isDark} />
          </div>
        </div>
      </div>
    );
  }

  if (page === 'auth') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden hidden sm:block select-none"
        style={{ perspective: '1100px' }}
      >
        <div className="absolute bottom-3 left-0 clay-track-ltr" style={{ '--track-duration': '26s', animationDelay: '-3s' }}>
          <ClaySantaSled3D size={74} isDark={isDark} />
        </div>

        <div className="absolute bottom-2 left-0 clay-track-rtl" style={{ '--track-duration': '31s', animationDelay: '-11s' }}>
          <ClaySnowballTrio3D size={52} isDark={isDark} />
        </div>

        <div
          className="absolute top-24 left-8 opacity-90 transition-transform duration-500 ease-out hidden md:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * -12px), calc(var(--tilt-y, 0) * -8px), 0)` }}
        >
          <div className="clay-pendulum">
            <ClayStocking3D size={46} isDark={isDark} />
          </div>
        </div>

        <div
          className="absolute top-24 right-8 opacity-90 transition-transform duration-500 ease-out hidden md:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * 12px), calc(var(--tilt-y, 0) * -8px), 0)` }}
        >
          <div className="clay-3d-gift">
            <ClayHollyCandyCandle variant="candle" size={50} isDark={isDark} />
          </div>
        </div>
      </div>
    );
  }

  if (page === 'landing') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden hidden lg:block select-none"
        style={{ perspective: '1200px' }}
      >
        <div className="absolute top-[3.65rem] left-0 opacity-80 clay-track-ltr" style={{ '--track-duration': '36s', animationDelay: '-6s' }}>
          <ClaySantaSled3D size={56} isDark={isDark} />
        </div>

        <div className="absolute bottom-1 left-0 clay-track-rtl opacity-85" style={{ '--track-duration': '30s', animationDelay: '-11s' }}>
          <ClaySnowmanSled3D size={42} isDark={isDark} />
        </div>

        <div
          className="absolute top-28 left-6 opacity-85 transition-transform duration-500 ease-out hidden xl:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * -10px), calc(var(--tilt-y, 0) * -8px), 0) rotateY(calc(var(--tilt-x, 0) * 10deg))` }}
        >
          <div className="clay-3d-float" style={{ animationDelay: '-1.5s' }}>
            <ClaySnowflakeBauble3D size={42} isDark={isDark} />
          </div>
        </div>

        <div
          className="absolute top-28 right-6 opacity-85 transition-transform duration-500 ease-out hidden xl:block"
          style={{ transform: `translate3d(calc(var(--tilt-x, 0) * 10px), calc(var(--tilt-y, 0) * -8px), 0) rotateY(calc(var(--tilt-x, 0) * 10deg))` }}
        >
          <div className="clay-3d-gift" style={{ animationDelay: '-2.2s' }}>
            <ClayMiniPineTree3D size={44} isDark={isDark} />
          </div>
        </div>
      </div>
    );
  }

  // Default: 'chat'
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden hidden lg:block select-none"
      style={{ perspective: '1200px' }}
    >
      <div className="absolute top-20 left-0 opacity-75 clay-track-ltr" style={{ '--track-duration': '34s', animationDelay: '-9s' }}>
        <ClaySantaSled3D size={66} isDark={isDark} />
      </div>

      <div className="absolute bottom-0.5 left-0 z-20 clay-track-rtl" style={{ '--track-duration': '27s', animationDelay: '-4s' }}>
        <ClaySnowmanSled3D size={40} isDark={isDark} />
      </div>

      <div
        className="absolute top-28 left-6 opacity-85 transition-transform duration-500 ease-out"
        style={{ transform: `translate3d(calc(var(--tilt-x, 0) * -12px), calc(var(--tilt-y, 0) * -8px), 0) rotateY(calc(var(--tilt-x, 0) * 12deg))` }}
      >
        <div className="clay-3d-float" style={{ animationDelay: '-1.5s' }}>
          <ClayHollyCandyCandle variant="candy" size={46} isDark={isDark} />
        </div>
      </div>

      <div
        className="absolute top-28 right-7 opacity-90 transition-transform duration-500 ease-out"
        style={{ transform: `translate3d(calc(var(--tilt-x, 0) * 14px), calc(var(--tilt-y, 0) * -10px), 0) rotateY(calc(var(--tilt-x, 0) * 10deg))` }}
      >
        <div className="clay-3d-gift" style={{ animationDelay: '-2.6s' }}>
          <ClaySnowflakeBauble3D size={46} isDark={isDark} />
        </div>
      </div>
    </div>
  );
}

/**
 * Hero 3D floating Christmas figurines reacting smoothly to pointer parallax.
 */
export default function Holiday3DScene({ variant = 'ambient' }) {
  usePointerParallax();
  const isDark = useIsDarkMode();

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
            transform: `translate3d(calc(var(--tilt-x, 0) * -14px), calc(var(--tilt-y, 0) * -10px), 0) rotateY(calc(var(--tilt-x, 0) * 10deg)) rotateX(calc(var(--tilt-y, 0) * -8deg))`,
          }}
        >
          <div className="clay-3d-float">
            <ClaySantaWithSnowball size={94} isDark={isDark} />
          </div>
        </div>

        <div
          className="transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(calc(var(--tilt-x, 0) * 16px), calc(var(--tilt-y, 0) * -12px), 0) rotateY(calc(var(--tilt-x, 0) * 12deg)) rotateX(calc(var(--tilt-y, 0) * -8deg))`,
          }}
        >
          <div className="clay-3d-gift">
            <ClayGiftBox3D size={78} isDark={isDark} />
          </div>
        </div>
      </div>
    );
  }

  return <PageHolidayTrack page="chat" />;
}
