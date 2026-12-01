/** CoachBoard logo (same drawing as public/icons/favicon.svg). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden>
      <rect width="512" height="512" rx="112" fill="#0E1116" />
      <circle cx="256" cy="256" r="168" fill="#FF7A1A" />
      <g fill="none" stroke="#0E1116" strokeWidth="18" strokeLinecap="round">
        <circle cx="256" cy="256" r="168" />
        <path d="M256 88v336" />
        <path d="M88 256h336" />
        <path d="M137 137c48 40 72 80 72 119s-24 79-72 119" />
        <path d="M375 137c-48 40-72 80-72 119s24 79 72 119" />
      </g>
    </svg>
  );
}
