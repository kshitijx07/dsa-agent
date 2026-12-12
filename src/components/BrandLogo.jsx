import React from 'react';

/**
 * Clean minimal DSA-Pine icon in Aqua Splash (#80C9CB) and charcoal slate.
 */
export default function BrandLogo({ size = 28, className = '' }) {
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
      <rect x="2" y="2" width="36" height="36" rx="10" fill="#1C2223" stroke="#80C9CB" strokeOpacity="0.45" strokeWidth="1.2" />
      <path
        d="M20 11L13.5 20.5M20 11L26.5 20.5M13.5 20.5L9.5 29.5M13.5 20.5L17.5 29.5M26.5 20.5L22.5 29.5M26.5 20.5L30.5 29.5M10 29.5H30M20 29.5V33.5"
        stroke="#80C9CB"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="10.5" r="2.5" fill="#80C9CB" />
      <circle cx="13.5" cy="20.5" r="2.1" fill="#80C9CB" />
      <circle cx="26.5" cy="20.5" r="2.1" fill="#80C9CB" />
      <circle cx="9.5" cy="29.5" r="1.9" fill="#F7F8F6" />
      <circle cx="17.5" cy="29.5" r="1.9" fill="#80C9CB" />
      <circle cx="22.5" cy="29.5" r="1.9" fill="#80C9CB" />
      <circle cx="30.5" cy="29.5" r="1.9" fill="#F7F8F6" />
    </svg>
  );
}
