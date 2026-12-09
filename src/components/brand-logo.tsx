export function BrandLogo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="assisthl-mark"
          x1="6"
          y1="4"
          x2="58"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#assisthl-mark)" />
      <path
        d="M17 45L28.5 18L36 35.5"
        stroke="#ffffff"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.5 36.5H39.5"
        stroke="#ffffff"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M41 21V45H49"
        stroke="#ccfbf1"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="48.5" cy="18.5" r="3" fill="#99f6e4" />
    </svg>
  );
}
