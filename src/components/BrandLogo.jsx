import React from 'react';

/**
 * Custom DSA Studio Winter Mark:
 * A minimal Binary-Tree / Graph DAG silhouette shaped like a festive evergreen pine,
 * crowned with a golden root node and crystalline frost edges.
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
          <stop offset="0%" stopColor="#0f2922" />
          <stop offset="55%" stopColor="#0c1f2c" />
          <stop offset="100%" stopColor="#141a29" />
        </linearGradient>
        <linearGradient id={`tree-${id}`} x1="20" y1="10" x2="20" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>

      {/* Rounded obsidian-pine badge */}
      <rect x="2" y="2" width="36" height="36" rx="11" fill={`url(#bg-${id})`} stroke="#34d399" strokeOpacity="0.32" strokeWidth="1.2" />

      {/* Subtle crystalline snowflake rays behind root */}
      <path d="M20 6.5V11M17.5 8.8L22.5 8.8" stroke="#fcd34d" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.7" />

      {/* Binary-Tree / Pine Graph Edges */}
      <path
        d="M20 11.5L13.5 20.5M20 11.5L26.5 20.5M13.5 20.5L9.5 29.5M13.5 20.5L17.5 29.5M26.5 20.5L22.5 29.5M26.5 20.5L30.5 29.5M10 29.5H30"
        stroke={`url(#tree-${id})`}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Trunk base edge */}
      <path d="M20 29.5V33.5" stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round" />

      {/* Golden Root Star Node */}
      <circle cx="20" cy="10.5" r="2.6" fill="#fbbf24" />

      {/* Level-1 Branch Nodes (Evergreen Emerald) */}
      <circle cx="13.5" cy="20.5" r="2.2" fill="#34d399" />
      <circle cx="26.5" cy="20.5" r="2.2" fill="#34d399" />

      {/* Level-2 Leaf Ornament Nodes (Crimson Berry & Ice Cyan) */}
      <circle cx="9.5" cy="29.5" r="2" fill="#fb7185" />
      <circle cx="17.5" cy="29.5" r="2" fill="#38bdf8" />
      <circle cx="22.5" cy="29.5" r="2" fill="#38bdf8" />
      <circle cx="30.5" cy="29.5" r="2" fill="#fb7185" />
    </svg>
  );
}
