'use client';

import Link from 'next/link';
import type { Game, GameStatus } from '@/lib/game/service';

export type SyncState = 'online' | 'syncing' | 'offline';

interface GameHeaderProps {
  game: Game;
  isHost: boolean;
  syncState: SyncState;
}

const STATUS_LABELS: Record<GameStatus, string> = {
  lobby: 'Lobby',
  active: 'Berlangsung',
  finished: 'Selesai',
  abandoned: 'Dibatalkan',
};

const STATUS_CLASSES: Record<GameStatus, string> = {
  lobby: 'bg-gold text-ink',
  active: 'bg-felt text-paper',
  finished: 'bg-ink text-paper',
  abandoned: 'bg-card-red text-white',
};

export function GameHeader({ game, isHost, syncState }: GameHeaderProps) {
  const syncLabel =
    syncState === 'online'
      ? 'Online'
      : syncState === 'syncing'
        ? 'Menyinkronkan…'
        : 'Sinkronisasi tertunda';

  const syncDotClass =
    syncState === 'online'
      ? 'bg-felt'
      : syncState === 'syncing'
        ? 'bg-gold'
        : 'bg-card-red';

  return (
    <>
      <div
        className="sticky z-40 border-b-2 border-ink/10 bg-paper/95 px-4 py-2 backdrop-blur"
        style={{ top: 'env(safe-area-inset-top)' }}
      >
        <div className="flex items-center justify-between gap-3">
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
        </div>
      </div>

      <header className="px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
            Meja Remi
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold leading-[1.05] tracking-tight text-ink">
            Papan Skor
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border-2 border-ink px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${STATUS_CLASSES[game.status]}`}
            >
              {STATUS_LABELS[game.status]}
            </span>
            <span
              className={`inline-flex items-center rounded-full border-2 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${
                isHost
                  ? 'border-ink bg-white text-ink'
                  : 'border-ink/40 bg-white/60 text-muted'
              }`}
            >
              {isHost ? 'Host' : 'Hanya lihat'}
            </span>
            {game.peuncit_enabled ? (
              <span className="inline-flex items-center rounded-full border-2 border-card-red bg-card-red/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink">
                Peuncit ≥100
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold text-ink"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${syncDotClass} ${
                syncState === 'syncing' ? 'animate-pulse motion-reduce:animate-none' : ''
              }`}
            />
            {syncLabel}
          </span>
          {game.mode === 'online' && game.join_code ? (
            <span className="rounded-full border-2 border-ink bg-paper px-2.5 py-1 font-mono text-[10px] font-bold tracking-[0.12em] text-ink">
              Kode {game.join_code}
            </span>
          ) : null}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border-2 border-ink bg-white px-3 py-2 shadow-[2px_2px_0_0_#1A1612]">
          <dt className="font-semibold text-muted">Target</dt>
          <dd className="font-mono text-sm font-bold tabular-nums text-ink">
            {game.target_score}
          </dd>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border-2 border-ink bg-white px-3 py-2 shadow-[2px_2px_0_0_#1A1612]">
          <dt className="font-semibold text-muted">Mode skor</dt>
          <dd className="truncate text-sm font-bold text-ink">
            {game.score_mode === 'step5' ? 'Kelipatan 5' : 'Bebas'}
          </dd>
        </div>
      </dl>
      </header>
    </>
  );
}
