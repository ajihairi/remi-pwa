'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
  glyph: string;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Beranda',
    glyph: '♥',
    isActive: (pathname) => pathname === '/',
  },
  {
    href: '/leaderboard',
    label: 'Klasemen',
    glyph: '♠',
    isActive: (pathname) => pathname.startsWith('/leaderboard'),
  },
  {
    href: '/history',
    label: 'Riwayat',
    glyph: '♦',
    isActive: (pathname) => pathname.startsWith('/history'),
  },
  {
    href: '/community',
    label: 'Komunitas',
    glyph: '♣',
    isActive: (pathname) =>
      pathname.startsWith('/community') || pathname.startsWith('/login'),
  },
];

export function AppNav() {
  const pathname = usePathname() ?? '/';

  // In-game screens have their own fixed bottom bars; avoid overlapping them.
  if (pathname.startsWith('/game')) {
    return null;
  }

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-paper/95 px-safe pb-safe backdrop-blur"
    >
      <ul className="mx-auto grid w-full max-w-md grid-cols-4 gap-1 px-2 py-1.5">
        {NAV_ITEMS.map((item) => {
          const active = item.isActive(pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[11px] font-bold leading-none transition active:scale-[0.97] motion-reduce:transition-none ${
                  active
                    ? 'bg-felt text-paper shadow-[2px_2px_0_0_#1A1612]'
                    : 'text-muted hover:bg-ink/5 hover:text-ink'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`text-base leading-none ${
                    active ? 'text-paper' : 'text-card-red'
                  }`}
                >
                  {item.glyph}
                </span>
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
