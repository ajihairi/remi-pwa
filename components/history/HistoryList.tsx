'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ensureSession } from '@/lib/auth/session';
import { listMyCommunities, type Community } from '@/lib/community/service';
import {
  formatHistoryDate,
  getMyHistory,
  type GameSummary,
} from '@/lib/leaderboard/service';
import { createClient } from '@/lib/supabase/client';
import { playerColor } from '@/components/game/playerColor';

type Phase = 'loading' | 'error' | 'ready';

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

function gameDate(game: GameSummary): string {
  return formatHistoryDate(game.finishedAt ?? game.startedAt ?? game.createdAt);
}

export function HistoryCard({ game }: { game: GameSummary }) {
  const isActive = game.status === 'active';
  const hasWinner = game.winnerNames.length > 0;
  const shared = game.isSharedWin || game.winnerNames.length > 1;
  const heading = isActive
    ? 'Game berlangsung'
    : hasWinner
      ? game.winnerNames.join(' & ')
      : 'Game selesai';

  return (
    <Link
      href={`/game/${game.id}`}
      className="block rounded-3xl border-2 border-ink bg-white/75 p-4 shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
          {gameDate(game)}
        </p>
        {isActive ? (
          <span className="shrink-0 rounded-full border-2 border-ink bg-felt px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-paper">
            Berlangsung
          </span>
        ) : hasWinner ? (
          <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink">
            {shared ? 'Pemenang bersama' : 'Pemenang'}
          </span>
        ) : (
          <span className="shrink-0 rounded-full border-2 border-ink bg-paper px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-muted">
            Selesai
          </span>
        )}
      </div>

      <h2 className="mt-2 break-words font-display text-xl font-bold leading-tight tracking-tight text-ink">
        {heading}
      </h2>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {game.communityName ? (
          <span className="inline-flex max-w-full items-center gap-1 font-semibold text-ink">
            <span aria-hidden="true" className="text-felt">
              ♣
            </span>
            <span className="truncate">{game.communityName}</span>
          </span>
        ) : null}
        <span>{game.mode === 'online' ? 'Online' : 'Lokal'}</span>
        <span aria-hidden="true">·</span>
        <span>Target {game.targetScore}</span>
      </div>

      {game.players.length === 0 ? (
        <p className="mt-3 rounded-2xl border-2 border-dashed border-ink/40 bg-paper px-3 py-2.5 text-xs font-semibold text-muted">
          Belum ada pemain.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1.5">
          {game.players.map((player) => {
            const color = playerColor(player.seat);
            return (
              <li
                key={player.gamePlayerId}
                className={`flex min-w-0 items-center gap-2 rounded-2xl border-2 px-3 py-2 ${
                  player.isWinner
                    ? 'border-ink bg-gold/25'
                    : 'border-ink/15 bg-paper'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 flex-1 truncate text-sm font-bold text-ink"
                  title={player.displayName}
                >
                  {player.displayName}
                </span>
                {player.isWinner ? (
                  <span className="shrink-0 rounded-full border border-ink bg-gold px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.06em] text-ink">
                    {player.isSharedWin ? 'Menang bersama' : 'Menang'}
                  </span>
                ) : null}
                <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-ink">
                  {player.totalScore}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 text-right text-xs font-bold text-felt">
        Lihat detail{' '}
        <span aria-hidden="true">→</span>
      </p>
    </Link>
  );
}

export interface HistoryListProps {
  games: GameSummary[];
}

export function HistoryList({ games }: HistoryListProps) {
  if (games.length === 0) {
    return (
      <section
        aria-labelledby="history-empty-heading"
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
          id="history-empty-heading"
          className="font-display text-xl font-bold leading-tight text-ink"
        >
          Belum ada riwayat game
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Game yang kamu host atau ikuti di komunitas akan muncul di sini
          setelah dimulai.
        </p>
        <Link
          href="/game/new"
          className={`${primaryButtonClass} mt-4 no-underline`}
        >
          Buat game baru
        </Link>
      </section>
    );
  }

  return (
    <ul className="mt-5 flex flex-col gap-3">
      {games.map((game) => (
        <li key={game.id} className="min-w-0">
          <HistoryCard game={game} />
        </li>
      ))}
    </ul>
  );
}

export interface HistoryPanelProps {
  initialCommunityId?: string;
}

export function HistoryPanel({ initialCommunityId = '' }: HistoryPanelProps) {
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>('loading');
  const [initError, setInitError] = useState<string | null>(null);
  const [initReloadToken, setInitReloadToken] = useState(0);

  const [isRegistered, setIsRegistered] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedCommunityId, setSelectedCommunityId] = useState(
    initialCommunityId.trim(),
  );

  const [games, setGames] = useState<GameSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [listReloadToken, setListReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase('loading');
      setInitError(null);

      try {
        const client = createClient();
        const session = await ensureSession(client);
        if (cancelled) return;

        let list: Community[] = [];
        if (!session.isAnonymous) {
          try {
            list = await listMyCommunities(client);
          } catch {
            list = [];
          }
        }
        if (cancelled) return;

        setIsRegistered(!session.isAnonymous);
        setCommunities(list);
        setSelectedCommunityId((previous) => {
          if (previous) return previous;
          return '';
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
    const trimmed = initialCommunityId.trim();
    setSelectedCommunityId((previous) =>
      previous === trimmed ? previous : trimmed,
    );
  }, [initialCommunityId]);

  useEffect(() => {
    if (phase !== 'ready') return;

    let cancelled = false;
    setListLoading(true);
    setListError(null);

    const client = createClient();
    getMyHistory(client, selectedCommunityId || undefined)
      .then((next) => {
        if (cancelled) return;
        setGames(next);
      })
      .catch((error) => {
        if (cancelled) return;
        setGames([]);
        setListError(errorMessage(error));
      })
      .finally(() => {
        if (cancelled) return;
        setListLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [phase, selectedCommunityId, listReloadToken]);

  function handleCommunityChange(value: string) {
    setSelectedCommunityId(value);
    const target = value
      ? `/history?community=${encodeURIComponent(value)}`
      : '/history';
    router.replace(target, { scroll: false });
  }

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
            Riwayat
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Game yang pernah kamu mainkan — buka lagi untuk melihat papan skor
            dan total akhir secara read-only.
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
            Memuat riwayat...
          </div>
        ) : phase === 'error' ? (
          <div
            role="alert"
            className="mt-6 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
          >
            <p className="text-sm font-semibold leading-relaxed text-ink">
              {initError ?? 'Gagal memuat riwayat. Coba lagi.'}
            </p>
            <button
              type="button"
              onClick={() => setInitReloadToken((token) => token + 1)}
              className={`${secondaryButtonClass} mt-3`}
            >
              Coba lagi
            </button>
          </div>
        ) : (
          <>
            {isRegistered && communities.length > 0 ? (
              <section className={`${cardClass} mt-5`}>
                <label
                  htmlFor="history-community-filter"
                  className="mb-1.5 block text-sm font-bold text-ink"
                >
                  Filter komunitas
                </label>
                <select
                  id="history-community-filter"
                  value={selectedCommunityId}
                  onChange={(event) => handleCommunityChange(event.target.value)}
                  className="min-h-12 w-full rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-base font-bold text-ink shadow-[2px_2px_0_0_#1A1612]"
                >
                  <option value="">Semua komunitas</option>
                  {communities.map((community) => (
                    <option key={community.id} value={community.id}>
                      {community.name}
                    </option>
                  ))}
                </select>
              </section>
            ) : null}

            {listLoading ? (
              <div
                role="status"
                aria-live="polite"
                className={`${cardClass} mt-5 flex min-h-28 items-center justify-center gap-2 text-sm font-semibold text-muted`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
                />
                Memuat riwayat...
              </div>
            ) : listError ? (
              <div
                role="alert"
                className="mt-5 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
              >
                <p className="text-sm font-semibold leading-relaxed text-ink">
                  {listError}
                </p>
                <button
                  type="button"
                  onClick={() => setListReloadToken((token) => token + 1)}
                  className={`${secondaryButtonClass} mt-3`}
                >
                  Coba lagi
                </button>
              </div>
            ) : (
              <HistoryList games={games} />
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
