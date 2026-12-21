'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ensureSession } from '@/lib/auth/session';
import { listMyCommunities, type Community } from '@/lib/community/service';
import {
  formatLeaderboardRows,
  getLeaderboard,
  type LeaderboardEntry,
  type LeaderboardRow,
} from '@/lib/leaderboard/service';
import { createClient } from '@/lib/supabase/client';
import { playerColor } from '@/components/game/playerColor';

type Phase = 'loading' | 'error' | 'ready';
type BoardState = 'idle' | 'loading' | 'error' | 'ready';

const cardClass =
  'rounded-3xl border-2 border-ink bg-white/70 p-4 shadow-[4px_4px_0_0_#1A1612]';

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none';

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Terjadi kesalahan. Coba lagi.';
}

function rankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-gold text-ink';
  if (rank === 2) return 'bg-paper text-ink';
  if (rank === 3) return 'bg-felt text-paper';
  return 'bg-white text-muted';
}

export interface LeaderboardTableProps {
  rows: LeaderboardEntry[];
  currentUserId?: string | null;
}

export function LeaderboardTable({
  rows,
  currentUserId = null,
}: LeaderboardTableProps) {
  if (rows.length === 0 || rows.every((row) => row.games_played === 0)) {
    return (
      <section
        aria-labelledby="leaderboard-empty-heading"
        className={`${cardClass} mt-5`}
      >
        <div
          aria-hidden="true"
          className="mb-4 h-2 w-full rounded-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, var(--felt) 0 7px, transparent 7px 14px)',
          }}
        />
        <h2
          id="leaderboard-empty-heading"
          className="font-display text-xl font-bold leading-tight text-ink"
        >
          Belum ada game selesai
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Selesaikan game komunitas untuk mengisi klasemen dengan menang dan
          poin pemain.
        </p>
      </section>
    );
  }

  return (
    <div className="mt-5 overflow-hidden rounded-3xl border-2 border-ink bg-white/75 shadow-[4px_4px_0_0_#1A1612]">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">
          Klasemen pemain komunitas berdasarkan jumlah kemenangan, poin, dan
          game dimainkan.
        </caption>
        <thead className="border-b-2 border-ink bg-felt text-paper">
          <tr>
            <th
              scope="col"
              className="w-11 px-1 py-2.5 text-center font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
            >
              #
            </th>
            <th
              scope="col"
              className="px-2 py-2.5 text-left font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
            >
              Pemain
            </th>
            <th
              scope="col"
              className="w-12 px-1 py-2.5 text-center font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
            >
              Main
            </th>
            <th
              scope="col"
              className="w-14 px-1 py-2.5 text-center font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
            >
              Menang
            </th>
            <th
              scope="col"
              className="w-16 px-2 py-2.5 text-right font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
            >
              Poin
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const isMe = Boolean(currentUserId && row.user_id === currentUserId);
            const color = playerColor(index + 1);
            return (
              <tr
                key={row.community_player_id}
                className={`border-t-2 border-ink/15 ${
                  isMe ? 'bg-gold/20' : ''
                }`}
              >
                <td className="px-1 py-3 text-center">
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-ink font-mono text-xs font-bold tabular-nums ${rankBadgeClass(
                      row.rank,
                    )}`}
                  >
                    {row.rank}
                  </span>
                </td>
                <td className="min-w-0 px-2 py-3">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                    />
                    <span
                      className="min-w-0 truncate text-sm font-bold leading-tight text-ink"
                      title={row.display_name}
                    >
                      {row.display_name}
                    </span>
                  </div>
                  {isMe ? (
                    <span className="mt-1 inline-block rounded-full border border-ink bg-gold px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink">
                      Kamu
                    </span>
                  ) : null}
                </td>
                <td className="px-1 py-3 text-center font-mono text-sm tabular-nums text-ink">
                  {row.games_played}
                </td>
                <td className="px-1 py-3 text-center font-mono text-sm font-bold tabular-nums text-ink">
                  {row.wins}
                </td>
                <td className="px-2 py-3 text-right font-mono text-sm font-bold tabular-nums text-ink">
                  {row.total_points}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function LeaderboardPanel() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [initError, setInitError] = useState<string | null>(null);
  const [initReloadToken, setInitReloadToken] = useState(0);

  const [userId, setUserId] = useState<string | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [boardState, setBoardState] = useState<BoardState>('idle');
  const [boardRows, setBoardRows] = useState<LeaderboardRow[]>([]);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [boardReloadToken, setBoardReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase('loading');
      setInitError(null);

      try {
        const client = createClient();
        const session = await ensureSession(client);
        if (cancelled) return;

        if (session.isAnonymous) {
          setUserId(session.userId);
          setIsRegistered(false);
          setCommunities([]);
          setSelectedId(null);
          setPhase('ready');
          return;
        }

        const list = await listMyCommunities(client);
        if (cancelled) return;

        setUserId(session.userId);
        setIsRegistered(true);
        setCommunities(list);
        setSelectedId((previous) => {
          if (previous && list.some((community) => community.id === previous)) {
            return previous;
          }
          return list[0]?.id ?? null;
        });
        setPhase('ready');
      } catch (error) {
        if (cancelled) return;
        setInitError(errorMessage(error));
        setPhase('error');
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [initReloadToken]);

  useEffect(() => {
    if (phase !== 'ready' || !isRegistered || !selectedId) {
      setBoardState('idle');
      setBoardRows([]);
      setBoardError(null);
      return;
    }

    let cancelled = false;
    setBoardState('loading');
    setBoardError(null);

    const client = createClient();
    getLeaderboard(client, selectedId)
      .then((rows) => {
        if (cancelled) return;
        setBoardRows(rows);
        setBoardState('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setBoardRows([]);
        setBoardError(errorMessage(error));
        setBoardState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [phase, isRegistered, selectedId, boardReloadToken]);

  const selected =
    communities.find((community) => community.id === selectedId) ?? null;

  const entries =
    boardState === 'ready' ? formatLeaderboardRows(boardRows) : [];

  return (
    <main className="min-h-dvh-safe bg-paper px-safe pb-safe pt-safe text-ink">
      <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col px-5 pb-8 pt-4">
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

        <section className="mt-7">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-muted">
            Meja Remi
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink">
            Klasemen
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Peringkat pemain komunitas dari game yang sudah selesai — menang,
            poin, dan jumlah game.
          </p>
        </section>

        {phase === 'loading' ? (
          <div
            role="status"
            aria-live="polite"
            className={`${cardClass} mt-6 flex min-h-40 flex-col items-center justify-center gap-2 text-sm font-semibold text-muted`}
          >
            <span
              aria-hidden="true"
              className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
            />
            Memeriksa sesi...
          </div>
        ) : phase === 'error' ? (
          <div
            role="alert"
            className="mt-6 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
          >
            <p className="text-sm font-semibold leading-relaxed text-ink">
              {initError ?? 'Gagal memuat klasemen. Coba lagi.'}
            </p>
            <button
              type="button"
              onClick={() => setInitReloadToken((token) => token + 1)}
              className={`${secondaryButtonClass} mt-3`}
            >
              Coba lagi
            </button>
          </div>
        ) : !isRegistered ? (
          <section
            aria-labelledby="leaderboard-guest-heading"
            className={`${cardClass} mt-6`}
          >
            <div
              aria-hidden="true"
              className="mb-4 h-2 w-full rounded-full"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, var(--card-red) 0 7px, transparent 7px 14px)',
              }}
            />
            <h2
              id="leaderboard-guest-heading"
              className="font-display text-2xl font-bold leading-tight tracking-tight text-ink"
            >
              Masuk untuk melihat klasemen
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Klasemen hanya tersedia untuk anggota komunitas yang masuk dengan
              akun terdaftar. Masuk atau daftar dengan email untuk melanjutkan.
            </p>
            <Link
              href="/login?next=%2Fleaderboard"
              className={`${primaryButtonClass} mt-4`}
            >
              Masuk atau Daftar
            </Link>
            <p className="mt-3 text-center text-xs leading-relaxed text-muted">
              Tamu tetap bisa main lokal tanpa akun.
            </p>
          </section>
        ) : communities.length === 0 ? (
          <section
            aria-labelledby="leaderboard-no-community-heading"
            className={`${cardClass} mt-6`}
          >
            <h2
              id="leaderboard-no-community-heading"
              className="font-display text-2xl font-bold leading-tight tracking-tight text-ink"
            >
              Belum ada komunitas
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Buat komunitas baru atau gabung dengan kode undangan untuk mulai
              mengumpulkan klasemen.
            </p>
            <Link
              href="/community"
              className={`${primaryButtonClass} mt-4 no-underline`}
            >
              Kelola Komunitas
            </Link>
          </section>
        ) : (
          <>
            {selected ? (
              <section
                aria-labelledby="leaderboard-community-heading"
                className={`${cardClass} mt-5`}
              >
                {communities.length > 1 ? (
                  <>
                    <label
                      htmlFor="leaderboard-community-switcher"
                      id="leaderboard-community-heading"
                      className="mb-1.5 block text-sm font-bold text-ink"
                    >
                      Komunitas
                    </label>
                    <select
                      id="leaderboard-community-switcher"
                      value={selected.id}
                      onChange={(event) => setSelectedId(event.target.value)}
                      className="min-h-12 w-full rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-base font-bold text-ink shadow-[2px_2px_0_0_#1A1612]"
                    >
                      {communities.map((community) => (
                        <option key={community.id} value={community.id}>
                          {community.name}
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
                      Komunitas
                    </p>
                    <h2
                      id="leaderboard-community-heading"
                      className="mt-1 break-words font-display text-2xl font-bold leading-tight text-ink"
                    >
                      {selected.name}
                    </h2>
                  </>
                )}
              </section>
            ) : null}

            {boardState === 'loading' || boardState === 'idle' ? (
              <div
                role="status"
                aria-live="polite"
                className={`${cardClass} mt-5 flex min-h-28 items-center justify-center gap-2 text-sm font-semibold text-muted`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
                />
                Memuat klasemen...
              </div>
            ) : boardState === 'error' ? (
              <div
                role="alert"
                className="mt-5 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
              >
                <p className="text-sm font-semibold leading-relaxed text-ink">
                  {boardError ?? 'Gagal memuat klasemen. Coba lagi.'}
                </p>
                <button
                  type="button"
                  onClick={() => setBoardReloadToken((token) => token + 1)}
                  className={`${secondaryButtonClass} mt-3`}
                >
                  Coba lagi
                </button>
              </div>
            ) : (
              <LeaderboardTable rows={entries} currentUserId={userId} />
            )}
          </>
        )}

        <div
          aria-hidden="true"
          className="mt-auto flex items-center justify-center gap-3 pt-8 font-mono text-sm font-semibold text-muted"
        >
          <span className="text-card-red">♦</span>
          <span>♠</span>
          <span className="text-card-red">♥</span>
          <span className="text-felt">♣</span>
        </div>
      </div>
    </main>
  );
}
