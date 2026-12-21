'use client';

import Link from 'next/link';

/**
 * Sticky top bar shared by inner pages: back button + Remi brand.
 * Sticks below the safe-area inset so the back button stays reachable.
 */
export function PageHeader() {
  return (
    <div
      className="sticky z-40 -mx-5 border-b-2 border-ink/10 bg-paper/95 px-5 py-2 backdrop-blur"
      style={{ top: 'env(safe-area-inset-top)' }}
    >
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-ink bg-paper px-4 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
        >
          <span aria-hidden="true">←</span>
          Beranda
        </Link>
        <span className="flex items-center gap-1 font-display text-lg font-bold tracking-tight">
          <span aria-hidden="true" className="text-card-red">
            ♥
          </span>
          <span>Remi</span>
          <span aria-hidden="true" className="text-felt">
            ♣
          </span>
        </span>
      </header>
    </div>
  );
}
