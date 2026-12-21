'use client';

import { useEffect, useRef, useState } from 'react';
import type { GamePlayer } from '@/lib/game/queries';
import { playerColor } from './playerColor';

type CopiedKind = 'code' | 'link' | null;

const SEATS = [1, 2, 3, 4] as const;
const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[2px_2px_0_0_#1A1612] motion-reduce:transition-none';

export interface LobbyProps {
  joinCode: string | null;
  players: GamePlayer[];
  isHost: boolean;
  starting: boolean;
  maxPlayers?: number;
  onStart: () => void;
}

/**
 * Online lobby panel: join code with copy/share actions, seat slots capped to
 * the game's max_players, host start control, and a waiting state for joiners.
 * Seat updates and the transition to the active scoreboard are driven by the
 * parent via realtime.
 */
export function Lobby({
  joinCode,
  players,
  isHost,
  starting,
  maxPlayers = 4,
  onStart,
}: LobbyProps) {
  const [copied, setCopied] = useState<CopiedKind>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const playerBySeat = new Map(sortedPlayers.map((player) => [player.seat, player]));
  const seatCount = Number.isFinite(maxPlayers)
    ? Math.min(4, Math.max(2, Math.trunc(maxPlayers)))
    : 4;
  const seats = SEATS.slice(0, seatCount);
  const canStart = sortedPlayers.length >= 2 && sortedPlayers.length <= seatCount;

  function flashCopied(kind: CopiedKind) {
    setCopyError(null);
    setCopied(kind);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(null), 2500);
  }

  async function handleCopyCode() {
    if (!joinCode) return;
    try {
      await navigator.clipboard.writeText(joinCode);
      flashCopied('code');
    } catch {
      setCopyError('Gagal menyalin kode. Salin kode secara manual.');
    }
  }

  async function handleShare() {
    if (!joinCode) return;
    const url = `${window.location.origin}/join/${joinCode}`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Remi Score Keeper',
          text: `Gabung game Remi dengan kode ${joinCode}`,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      flashCopied('link');
    } catch {
      setCopyError('Gagal membagikan tautan. Salin kode secara manual.');
    }
  }

  return (
    <section
      aria-labelledby="lobby-heading"
      className="mx-4 mt-2 rounded-3xl border-2 border-ink bg-white/80 p-4 shadow-[4px_4px_0_0_#1A1612]"
    >
      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
        Lobby online
      </p>
      <h2
        id="lobby-heading"
        className="mt-1 font-display text-2xl font-bold leading-tight text-ink"
      >
        Undang pemain lain
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        Bagikan kode 6 karakter di bawah. Pemain lain bergabung lewat tautan
        undangan sebelum host memulai game.
      </p>

      <div className="mt-4 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-center text-paper shadow-[3px_3px_0_0_#1A1612]">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-paper/80">
          Kode gabung
        </p>
        <p
          className="mt-1 font-mono text-3xl font-bold tracking-[0.28em] text-paper"
          aria-label={
            joinCode ? `Kode gabung ${joinCode}` : 'Kode gabung belum tersedia'
          }
        >
          {joinCode ?? '—'}
        </p>
      </div>

      {joinCode ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              void handleCopyCode();
            }}
            className={`${secondaryButtonClass} min-h-12 text-base`}
          >
            Salin kode
          </button>
          <button
            type="button"
            onClick={() => {
              void handleShare();
            }}
            className={`${secondaryButtonClass} min-h-12 text-base`}
          >
            Bagikan
          </button>
        </div>
      ) : null}

      {copyError ? (
        <p
          role="alert"
          className="mt-2 rounded-xl border-2 border-card-red bg-card-red/10 px-3 py-2 text-center text-xs font-semibold leading-snug text-ink"
        >
          {copyError}
        </p>
      ) : null}

      <p
        role="status"
        aria-live="polite"
        className="mt-2 min-h-5 text-center text-xs font-semibold text-felt"
      >
        {copied === 'code'
          ? 'Kode disalin!'
          : copied === 'link'
            ? 'Tautan undangan disalin!'
            : ''}
      </p>

      <div className="mt-3">
        <p className="text-sm font-bold text-ink">
          Pemain di lobby ({sortedPlayers.length}/{seatCount})
        </p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {seats.map((seat) => {
            const player = playerBySeat.get(seat);

            if (!player) {
              return (
                <li
                  key={`seat-${seat}`}
                  className="flex min-w-0 items-center gap-2 rounded-xl border-2 border-dashed border-ink/30 bg-paper/60 px-3 py-2"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-ink/40 font-mono text-[10px] font-bold text-muted"
                  >
                    {seat}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-muted">
                    Kursi {seat} kosong
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                    Menunggu
                  </span>
                </li>
              );
            }

            const color = playerColor(player.seat);
            return (
              <li
                key={player.id}
                className="flex min-w-0 items-center gap-2 rounded-xl border-2 border-ink/20 bg-paper px-3 py-2"
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 flex-1 truncate text-sm font-semibold text-ink"
                  title={player.display_name}
                >
                  {player.display_name}
                </span>
                {player.is_host ? (
                  <span className="shrink-0 rounded-full border border-ink bg-gold px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-ink">
                    Host
                  </span>
                ) : null}
                <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                  Kursi {player.seat}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {isHost ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={onStart}
            disabled={!canStart || starting}
            aria-busy={starting}
            className={primaryButtonClass}
          >
            {starting ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                />
                Memulai...
              </>
            ) : (
              'Mulai Game'
            )}
          </button>
          {!canStart ? (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Minimal 2 pemain dan maksimal {seatCount} pemain untuk memulai
              game.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border-2 border-dashed border-ink/40 bg-paper px-3.5 py-2.5 text-center text-xs font-semibold leading-relaxed text-muted">
          Menunggu host memulai game. Papan skor akan terbuka otomatis.
        </p>
      )}
    </section>
  );
}
