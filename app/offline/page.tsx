'use client';

import Link from 'next/link';

export default function OfflinePage() {
  return (
    <main className="min-h-dvh-safe bg-paper px-5 pb-8 pt-4 text-ink">
      <div className="mx-auto flex min-h-[70dvh] w-full max-w-md flex-col items-center justify-center text-center">
        <div
          aria-hidden="true"
          className="flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-ink bg-felt text-4xl text-card-red shadow-[4px_4px_0_0_#1A1612]"
        >
          ♥
        </div>
        <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-[0.22em] text-muted">
          Koneksi terputus
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink">
          Kamu sedang offline.
        </h1>
        <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-muted">
          Meja belum bisa dimuat tanpa internet. Periksa koneksi Wi-Fi atau
          datamu, lalu coba lagi.
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-5 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
        >
          Coba Lagi
        </button>
        <Link
          href="/"
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-ink bg-white px-4 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
        >
          Ke Beranda
        </Link>
      </div>
    </main>
  );
}
