/** The round-trip mark: one coin out, the same coin back. */
export function Logo({ size = 28, ink = "#1636E8", fg = "#fff" }: { size?: number; ink?: string; fg?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="13" fill={ink} />
      <path d="M 8 15.5a6 6 0 0 0 11.3 2.2M 20 12.5A6 6 0 0 0 8.7 10.3" stroke={fg} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M 19.6 20.6l-.3-2.9 2.9-.4M 8.4 7.4l.3 2.9-2.9.4" stroke={fg} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
