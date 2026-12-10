import React from "react";

export function AccordMark({
  className = "",
  size = 44,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 110 110"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rounded organic squircle container inspired by ctrl.xyz */}
      <path
        d="M107.877 93.0896C107.028 100.259 100.246 107.024 93.0896 107.877C67.6993 110.709 42.3048 110.709 16.9104 107.877C9.74553 107.028 2.98467 100.254 2.1272 93.0896C-0.709066 67.6993 -0.709066 42.3048 2.1272 16.9104C2.9723 9.74965 9.74553 2.97643 16.9104 2.1272C42.3048 -0.709066 67.6993 -0.709066 93.0896 2.1272C100.25 2.97643 107.024 9.74965 107.877 16.9104C110.709 42.3048 110.709 67.6993 107.877 93.0896Z"
        fill="#001405"
      />
      {/* Left/Top Agreed Channel (80% released instantly) */}
      <rect x="20" y="22" width="52" height="22" rx="7" fill="#FFFFFF" />
      <rect x="20" y="52" width="38" height="16" rx="6" fill="#05C92F" />
      {/* Right/Bottom Ring-Fenced Dispute Block (20% isolated) */}
      <rect x="64" y="52" width="26" height="36" rx="8" fill="#FBE74E" />
      <rect x="20" y="74" width="38" height="14" rx="6" fill="#9DC4F5" />
    </svg>
  );
}

export function ThreeCirclesBadge() {
  return (
    <svg
      width="48"
      height="25"
      viewBox="0 0 56 29"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle
        cx="14.472"
        cy="14.473"
        r="13.472"
        fill="#FBE74E"
        stroke="#001405"
        strokeWidth="2"
      />
      <circle
        cx="27.472"
        cy="14.473"
        r="13.472"
        fill="#FFCADC"
        stroke="#001405"
        strokeWidth="2"
      />
      <circle
        cx="41.472"
        cy="14.473"
        r="13.472"
        fill="#9DC4F5"
        stroke="#001405"
        strokeWidth="2"
      />
    </svg>
  );
}
