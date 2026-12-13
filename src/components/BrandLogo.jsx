import React from 'react';

/**
 * Clean minimal DSA-Pine icon: Pastel Pine Green + Cranberry Red + Champagne Gold in Light Mode,
 * and Aqua Splash (#80C9CB) + Coral + Gold in Dark Mode.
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
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        className="fill-[#FFFFFF] dark:fill-[#1C2223] stroke-[#7DC49D] dark:stroke-[#80C9CB]"
        strokeOpacity="0.65"
        strokeWidth="1.2"
      />
      <path
        d="M20 11.5L13.5 20.5M20 11.5L26.5 20.5M13.5 20.5L9.5 29.5M13.5 20.5L17.5 29.5M26.5 20.5L22.5 29.5M26.5 20.5L30.5 29.5M10 29.5H30M20 29.5V33.5"
        className="stroke-[#25734E] dark:stroke-[#80C9CB]"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Festive Gold Star Apex */}
      <path
        d="M20 6.5L21 9.1L23.6 10L21 10.9L20 13.5L19 10.9L16.4 10L19 9.1L20 6.5Z"
        className="fill-[#D9B15A] dark:fill-[#E6C77A]"
      />
      {/* Tree Ornaments */}
      <circle cx="13.5" cy="20.5" r="2.2" className="fill-[#DF6B74] dark:fill-[#DF7E84]" />
      <circle cx="26.5" cy="20.5" r="2.2" className="fill-[#7DC49D] dark:fill-[#80C9CB]" />
      <circle cx="9.5" cy="29.5" r="1.9" className="fill-[#D9B15A] dark:fill-[#F7F8F6]" />
      <circle cx="17.5" cy="29.5" r="1.9" className="fill-[#7DC49D] dark:fill-[#80C9CB]" />
      <circle cx="22.5" cy="29.5" r="1.9" className="fill-[#DF6B74] dark:fill-[#E6C77A]" />
      <circle cx="30.5" cy="29.5" r="1.9" className="fill-[#25734E] dark:fill-[#F7F8F6]" />
    </svg>
  );
}
