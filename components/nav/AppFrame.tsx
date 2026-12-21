'use client';

import { usePathname } from 'next/navigation';

/**
 * Reserves space for the fixed bottom AppNav only on routes where AppNav is
 * rendered. In-game routes (/game/*) own their bottom bars and need no
 * extra bottom padding.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const showNav = !pathname.startsWith('/game');

  return (
    <div
      className={`min-h-dvh-safe w-full ${
        showNav ? 'pb-[calc(4.5rem_+_env(safe-area-inset-bottom))]' : ''
      }`}
    >
      {children}
    </div>
  );
}
