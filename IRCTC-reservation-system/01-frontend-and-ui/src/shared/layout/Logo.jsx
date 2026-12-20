// Emblem artwork is original to this project (not the official IRCTC or Indian
// Railways marks): it only stands in for them in the same places and colours.
export function LogoMark({ size = 58 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#fff" />
      <circle cx="32" cy="32" r="29" fill="#213d77" />
      <path d="M8 38a26 26 0 0 0 48 0" fill="none" stroke="#fb792b" strokeWidth="4" strokeLinecap="round" />
      <path d="M22 37V22a6 6 0 0 1 6-6h8a6 6 0 0 1 6 6v15a3 3 0 0 1-3 3H25a3 3 0 0 1-3-3Z" fill="#fff" />
      <rect x="25" y="20.5" width="14" height="8" rx="1.5" fill="#213d77" />
      <circle cx="27.2" cy="34" r="1.9" fill="#fb792b" />
      <circle cx="36.8" cy="34" r="1.9" fill="#fb792b" />
      <path d="M25.5 45l3-4.5M38.5 45l-3-4.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

// Stand-in for the round railway emblem at the left of the header.
export function RailwaysEmblem({ size = 54 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#2d3a8c" />
      <circle cx="32" cy="32" r="30" fill="none" stroke="#dfe5ff" strokeWidth="0.8" />
      <circle cx="32" cy="32" r="21" fill="#fff" />
      <circle cx="32" cy="32" r="25.5" fill="none" stroke="#fff" strokeWidth="1.3" strokeDasharray="1.6 2.4" />
      <path d="M22 40V27a5 5 0 0 1 5-5h10a5 5 0 0 1 5 5v13Z" fill="#2d3a8c" />
      <rect x="25" y="25" width="14" height="6" rx="1" fill="#fff" />
      <circle cx="27" cy="36" r="1.7" fill="#fff" />
      <circle cx="37" cy="36" r="1.7" fill="#fff" />
      <path d="M19 43h26M24 43l-3 4M40 43l3 4" stroke="#2d3a8c" strokeWidth="2" strokeLinecap="round" />
      <path d="M32 14.5l1.4 2.8h-2.8Z" fill="#2d3a8c" />
    </svg>
  );
}

// The mark with the name set under it, as at the right edge of the header.
export function LogoStack({ size = 58 }) {
  return (
    <span className="brand-stack">
      <LogoMark size={size} />
      <span className="brand-stack-name">IRCTC</span>
    </span>
  );
}

export default function Logo({ compact = false }) {
  return (
    <span className={`brand ${compact ? 'is-compact' : ''}`}>
      <LogoMark size={compact ? 40 : 58} />
      <span className="brand-text">
        <span className="brand-name">IRCTC</span>
        <span className="brand-tagline">Next Generation eTicketing</span>
      </span>
    </span>
  );
}
