import React, { useId } from 'react';

/**
 * CollectFlow brand: the "CF" mark (a deep-blue C linked into a teal F) and the
 * "Collect" + "Flow" wordmark. Colours:
 *   navy  #0F1E3D  (text, app-icon background)
 *   blue  #1B4F8C → #1E78B4  (the C)
 *   teal  #0E9FB5 → #19C9B0  (the F, "Flow", buttons)
 */
export const BRAND = {
  navy: '#0F1E3D',
  blueFrom: '#1B4F8C',
  blueTo: '#1E78B4',
  tealFrom: '#0E9FB5',
  tealTo: '#19C9B0',
};

/** The CF mark on its own. */
export function BrandMark({ className = 'w-10 h-10', title = 'CollectFlow' }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title}>
      <defs>
        <linearGradient id={`c${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BRAND.blueFrom} />
          <stop offset="1" stopColor={BRAND.blueTo} />
        </linearGradient>
        <linearGradient id={`f${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor={BRAND.tealFrom} />
          <stop offset="1" stopColor={BRAND.tealTo} />
        </linearGradient>
      </defs>
      {/* C: an open ring whose lower end runs into the F */}
      <path d="M37.3 22.2 A16.5 16.5 0 1 0 39.5 44.2" fill="none" stroke={`url(#c${id})`} strokeWidth="9" strokeLinecap="butt" />
      {/* F: stem with a swept top bar and a slanted middle bar */}
      <path
        d="M37 55 V27 C37 17.6 43.4 11.5 53 11.5 H61 L57.6 19.8 H51.2 C47.6 19.8 45.6 21.8 45.6 25.4 V30 H57 L53.7 37.8 H45.6 V55 Z"
        fill={`url(#f${id})`}
      />
    </svg>
  );
}

/** Mark on the navy rounded square, as in the app icon. */
export function BrandIcon({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-[28%] bg-[#0F1E3D] shadow-md shadow-slate-900/20 ${className}`}>
      <BrandMark className="w-[72%] h-[72%]" />
    </span>
  );
}

/**
 * Mark + "CollectFlow" wordmark.
 * tone="dark" is for dark backgrounds (white "Collect").
 */
export function Logo({
  size = 'md',
  tone = 'light',
  tagline,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
  tagline?: string;
  className?: string;
}) {
  const s = {
    sm: { mark: 'w-7 h-7', text: 'text-base', tag: 'text-[10px]' },
    md: { mark: 'w-9 h-9', text: 'text-xl', tag: 'text-[11px]' },
    lg: { mark: 'w-11 h-11', text: 'text-2xl', tag: 'text-xs' },
  }[size];
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <BrandMark className={`${s.mark} flex-shrink-0`} />
      <span className="flex flex-col leading-none">
        <span className={`${s.text} font-extrabold tracking-tight whitespace-nowrap`}>
          <span className={tone === 'dark' ? 'text-white' : 'text-[#0F1E3D]'}>Collect</span>
          <span className="bg-gradient-to-r from-[#0E9FB5] to-[#19C9B0] bg-clip-text text-transparent">Flow</span>
        </span>
        {tagline && <span className={`${s.tag} mt-1 font-medium ${tone === 'dark' ? 'text-slate-400' : 'text-slate-500'}`}>{tagline}</span>}
      </span>
    </span>
  );
}
