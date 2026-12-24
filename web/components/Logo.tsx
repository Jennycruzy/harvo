/** The Harvo mark: a smiling coin with one arrow out and one arrow back. `plain` leaves out its square, for a cobalt ground. */
export function Logo({ size = 36, plain = false }: { size?: number; plain?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1000 1000" aria-hidden="true">
      {plain ? null : <rect width="1000" height="1000" rx="220" fill="#1636E8"/>}
      <path d="M175.8 382.0A345 345 0 0 1 771.9 287.6" stroke="#FFFFFF" strokeWidth="84" fill="none" strokeLinecap="round"/>
      <polygon points="697.6,340.0 838.6,225.8 841.6,452.0" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="22" strokeLinejoin="round"/>
      <path d="M824.2 618.0A345 345 0 0 1 228.1 712.4" stroke="#FF6B4A" strokeWidth="84" fill="none" strokeLinecap="round"/>
      <polygon points="302.4,660.0 161.4,774.2 158.4,548.0" fill="#FF6B4A" stroke="#FF6B4A" strokeWidth="22" strokeLinejoin="round"/>
      <circle cx="500" cy="500" r="205" fill="#fff"/>
      <rect x="418" y="418" width="44" height="92" rx="22" fill="#0B1A6E"/>
      <rect x="538" y="418" width="44" height="92" rx="22" fill="#0B1A6E"/>
      <path d="M412 556Q500 640 588 556" stroke="#0B1A6E" strokeWidth="30" fill="none" strokeLinecap="round"/>
    </svg>
  );
}
