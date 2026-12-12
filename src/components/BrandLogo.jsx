import React from 'react';

/**
 * Custom DSA Studio Winter Mark tuned with PANTONE 14-4812 Aqua Splash (#5BC2C7).
 */
export default function BrandLogo({ size = 28, className = '' }) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg-${id}`} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0b1b32" />
          <stop offset="60%" stopColor="#102935" />
          <stop offset="100%" stopColor="#091511" />
        </linearGradient>
        <linearGradient id={`tree-${id}`} x1="20" y1="10" x2="20" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5bc2c7" />
          <stop offset="100%" stopColor="#93e2e5" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="36" height="36" rx="11" fill={`url(#bg-${id})`} stroke="#5bc2c7" strokeOpacity="0.4" strokeWidth="1.2" />

      <path d="M20 6.5V11M17.5 8.8L22.5 8.8" stroke="#fcd34d" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.8" />

      <path
        d="M20 11.5L13.5 20.5M20 11.5L26.5 20.5M13.5 20.5L9.5 29.5M13.5 20.5L17.5 29.5M26.5 20.5L22.5 29.5M26.5 20.5L30.5 29.5M10 29.5H30"
        stroke={`url(#tree-${id})`}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path d="M20 29.5V33.5" stroke="#d8c7ae" strokeWidth="1.8" strokeLinecap="round" />

      <circle cx="20" cy="10.5" r="2.6" fill="#fcd34d" />
      <circle cx="13.5" cy="20.5" r="2.2" fill="#5bc2c7" />
      <circle cx="26.5" cy="20.5" r="2.2" fill="#5bc2c7" />

      <circle cx="9.5" cy="29.5" r="2" fill="#e07a5f" />
      <circle cx="17.5" cy="29.5" r="2" fill="#5bc2c7" />
      <circle cx="22.5" cy="29.5" r="2" fill="#5bc2c7" />
      <circle cx="30.5" cy="29.5" r="2" fill="#e07a5f" />
    </svg>
  );
}
