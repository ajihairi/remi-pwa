'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ensureSession } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/client';
import { detectFinish, getNextRoundNumber } from '@/lib/scoring/score';
import {
  GameNotFoundError,
  finishGame,
  getGameBundle,
  startOnlineGame,
  submitRound,
  undoLastRound,
  type GameBundle,
  type GamePlayer,
} from '@/lib/game/queries';
import {
  GameRpcError,
  calculatePlayerTotals,
  getSeatTotals,
  type RoundPayloadScore,
} from '@/lib/game/rounds';
import { useGameRealtime } from '@/lib/hooks/useGameRealtime';
import { GameHeader, type SyncState } from './GameHeader';
import { TotalBar } from './TotalBar';
import { RoundList } from './RoundList';
import { RoundInputSheet } from './RoundInputSheet';
import { TieDialog } from './TieDialog';
import { playerColor } from './playerColor';
import { useModalDialog } from './useModalDialog';

type Phase = 'loading' | 'ready' | 'error' | 'not-found';
type CopiedKind = 'code' | 'link' | null;

interface ResultRow {
  playerId: string;
  name: string;
  seat: number;
  total: number;
  rank: number;
  isWinner: boolean;
  isSharedWin: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Terjadi kesalahan. Coba lagi.';
}

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[2px_2px_0_0_#1A1612] motion-reduce:transition-none';

const dangerButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-card-red px-4 py-3 text-base font-bold text-white shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel: string;
  tone?: 'primary' | 'danger';
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel,
  tone = 'primary',
  busy,
  error,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useModalDialog(panelRef, onClose, busy, false);

  return (
    <div
      className="remi-confirm-backdrop fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-3 pb-safe"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <style>{`
        @keyframes remi-confirm-rise {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes remi-confirm-backdrop-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .remi-confirm-panel {
          animation: remi-confirm-rise 220ms cubic-bezier(0.22, 0.8, 0.3, 1) both;
        }
        .remi-confirm-backdrop {
          animation: remi-confirm-backdrop-in 150ms ease-out both;
        }
        @media (prefers-reduced-motion: reduce) {
          .remi-confirm-panel, .remi-confirm-backdrop { animation: none; }
        }
      `}</style>

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="remi-confirm-panel max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-2 border-b-0 border-ink bg-paper p-5 pb-6 shadow-[0_-4px_0_0_#1A1612] outline-none"
      >
        <h2
          id={titleId}
          className="break-words font-display text-2xl font-bold leading-tight text-ink"
        >
          {title}
        </h2>
        <p id={descId} className="mt-2 text-sm leading-relaxed text-muted">
          {description}
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy}
            className={tone === 'danger' ? dangerButtonClass : primaryButtonClass}
          >
            {busy ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                />
                {busyLabel}
              </>
            ) : (
              confirmLabel
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-white px-4 py-3 text-base font-bold text-ink shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}

interface LobbyCardProps {
  joinCode: string | null;
  players: GamePlayer[];
  isHost: boolean;
  starting: boolean;
  copied: CopiedKind;
  onStart: () => void;
  onCopyCode: () => void;
  onShare: () => void;
}

function LobbyCard({
  joinCode,
  players,
  isHost,
  starting,
  copied,
  onStart,
  onCopyCode,
  onShare,
}: LobbyCardProps) {
  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const canStart = sortedPlayers.length >= 2 && sortedPlayers.length <= 4;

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
          aria-label={joinCode ? `Kode gabung ${joinCode}` : 'Kode gabung belum tersedia'}
        >
          {joinCode ?? '—'}
        </p>
      </div>

      {joinCode ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCopyCode}
            className={`${secondaryButtonClass} min-h-12 text-base`}
          >
            Salin kode
          </button>
          <button
            type="button"
            onClick={onShare}
            className={`${secondaryButtonClass} min-h-12 text-base`}
          >
            Bagikan
          </button>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-center text-xs font-semibold text-felt">
        {copied === 'code'
          ? 'Kode disalin!'
          : copied === 'link'
            ? 'Tautan undangan disalin!'
            : ''}
      </p>

      <div className="mt-3">
        <p className="text-sm font-bold text-ink">
          Pemain di lobby ({sortedPlayers.length}/4)
        </p>
        {sortedPlayers.length === 0 ? (
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Belum ada pemain terdaftar.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {sortedPlayers.map((player) => {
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
                  <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                    Kursi {player.seat}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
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
              Minimal 2 pemain dan maksimal 4 pemain untuk memulai game.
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

interface FinishedSummaryProps {
  rows: ResultRow[];
  targetScore: number;
}

function FinishedSummary({ rows, targetScore }: FinishedSummaryProps) {
  const winners = rows.filter((row) => row.isWinner);
  const winnerNames = winners.map((row) => row.name);
  const shared = winners.length > 1 || winners.some((row) => row.isSharedWin);
  const heading =
    winnerNames.length === 0
      ? 'Game selesai'
      : shared
        ? `Menang bersama: ${winnerNames.join(' & ')}`
        : `Pemenang: ${winnerNames[0]}`;

  return (
    <section
      aria-labelledby="winner-heading"
      className="mx-4 mt-4 rounded-3xl border-2 border-ink bg-gold/25 p-4 shadow-[4px_4px_0_0_#1A1612]"
    >
      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
        Hasil akhir
      </p>
      <h2
        id="winner-heading"
        className="mt-1 break-words font-display text-2xl font-bold leading-tight text-ink"
      >
        {heading}
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Target {targetScore} tercapai.
      </p>

      <ol className="mt-3 flex flex-col gap-2">
        {rows.map((row) => {
          const color = playerColor(row.seat);
          return (
            <li
              key={row.playerId}
              className="min-w-0 rounded-2xl border-2 border-ink bg-white/85 px-3 py-2 shadow-[2px_2px_0_0_#1A1612]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper font-mono text-sm font-bold text-ink">
                  {row.rank}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                    />
                    <span
                      className="min-w-0 truncate text-sm font-bold text-ink"
                      title={row.name}
                    >
                      {row.name}
                    </span>
                  </div>
                  {row.isWinner ? (
                    <span className="mt-1 inline-block rounded-full border border-ink bg-gold px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink">
                      {row.isSharedWin ? 'Pemenang bersama' : 'Pemenang'}
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 font-mono text-base font-bold tabular-nums text-ink">
                  {row.total}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ScoreBoard({ gameId }: { gameId: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [bundle, setBundle] = useState<GameBundle | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('online');
  const [actionError, setActionError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [tieOpen, setTieOpen] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const [undoOpen, setUndoOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState<CopiedKind>(null);

  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const finishingRef = useRef(false);
  const undoingRef = useRef(false);
  const startingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase('loading');
      setLoadError(null);
      setActionError(null);

      try {
        const client = createClient();
        const session = await ensureSession(client);
        if (cancelled) return;
        setUserId(session.userId);

        const loaded = await getGameBundle(client, gameId);
        if (cancelled) return;

        setBundle(loaded);
        setSyncState('online');
        setPhase('ready');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof GameNotFoundError) {
          setPhase('not-found');
        } else {
          setLoadError(errorMessage(error));
          setPhase('error');
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [gameId, reloadToken]);

  useEffect(
    () => () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const refreshBundle = useCallback(async (): Promise<GameBundle> => {
    const client = createClient();
    const next = await getGameBundle(client, gameId);
    setBundle(next);
    setSyncState('online');
    return next;
  }, [gameId]);

  const scheduleRealtimeRefresh = useCallback(() => {
    setSyncState('syncing');
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      refreshBundle().catch(() => {
        setSyncState('offline');
      });
    }, 200);
  }, [refreshBundle]);

  useGameRealtime(phase === 'ready' ? gameId : null, scheduleRealtimeRefresh);

  const players = useMemo(
    () => (bundle ? [...bundle.players].sort((a, b) => a.seat - b.seat) : []),
    [bundle],
  );
  const rounds = useMemo(
    () =>
      bundle
        ? [...bundle.rounds].sort((a, b) => a.round_number - b.round_number)
        : [],
    [bundle],
  );
  const scores = useMemo(() => bundle?.scores ?? [], [bundle]);
  const totals = useMemo(
    () => calculatePlayerTotals(players, scores),
    [players, scores],
  );
  const seatTotals = useMemo(
    () => getSeatTotals(players, totals),
    [players, totals],
  );
  const targetScore = bundle?.game.target_score ?? 0;
  const finish = useMemo(
    () => detectFinish(seatTotals, targetScore),
    [seatTotals, targetScore],
  );
  const nextRoundNumber = useMemo(
    () =>
      getNextRoundNumber(
        rounds.map((round) => ({
          roundNumber: round.round_number,
          scores: [],
        })),
      ),
    [rounds],
  );

  const currentGame = bundle?.game ?? null;
  const isHost = Boolean(
    userId && currentGame && currentGame.host_user_id === userId,
  );
  const isActive = currentGame?.status === 'active';

  const tieLeaders = useMemo(() => {
    if (players.length === 0) return [];
    const top = Math.max(...players.map((player) => totals[player.id] ?? 0));
    return players
      .filter((player) => (totals[player.id] ?? 0) === top)
      .map((player) => ({
        id: player.id,
        seat: player.seat,
        display_name: player.display_name,
        total: totals[player.id] ?? 0,
      }));
  }, [players, totals]);

  const resultRows = useMemo<ResultRow[]>(() => {
    if (!bundle || bundle.game.status !== 'finished') return [];

    const playerById = new Map(players.map((player) => [player.id, player]));

    if (bundle.results.length > 0) {
      return [...bundle.results]
        .map((result) => {
          const player = playerById.get(result.game_player_id);
          return {
            playerId: result.game_player_id,
            name: player?.display_name ?? 'Pemain',
            seat: player?.seat ?? 1,
            total: result.total_score,
            rank: result.rank,
            isWinner: result.is_winner,
            isSharedWin: result.is_shared_win,
          };
        })
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            b.total - a.total ||
            a.seat - b.seat ||
            a.playerId.localeCompare(b.playerId),
        );
    }

    const sorted = [...players].sort(
      (a, b) => (totals[b.id] ?? 0) - (totals[a.id] ?? 0) || a.seat - b.seat,
    );

    return sorted.map((player) => {
      const total = totals[player.id] ?? 0;
      const rank =
        1 + sorted.filter((other) => (totals[other.id] ?? 0) > total).length;
      const isWinner = finish.finished && finish.winners.includes(player.seat);
      return {
        playerId: player.id,
        name: player.display_name,
        seat: player.seat,
        total,
        rank,
        isWinner,
        isSharedWin: isWinner && finish.isTie,
      };
    });
  }, [bundle, players, totals, finish]);

  const winnerIds = useMemo(
    () => resultRows.filter((row) => row.isWinner).map((row) => row.playerId),
    [resultRows],
  );

  function flashCopied(kind: CopiedKind) {
    setCopied(kind);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(null), 2500);
  }

  async function handleCopyCode() {
    const code = bundle?.game.join_code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      flashCopied('code');
    } catch {
      setActionError('Gagal menyalin kode. Salin kode secara manual.');
    }
  }

  async function handleShare() {
    const code = bundle?.game.join_code;
    if (!code) return;
    const url = `${window.location.origin}/join/${code}`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Remi Score Keeper',
          text: `Gabung game Remi dengan kode ${code}`,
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
      setActionError('Gagal membagikan tautan. Salin kode secara manual.');
    }
  }

  async function handleStartGame() {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setActionError(null);
    let started = false;

    try {
      const client = createClient();
      await startOnlineGame(client, gameId);
      started = true;
      await refreshBundle();
    } catch (error) {
      if (started) {
        setActionError(
          'Game dimulai, tetapi data gagal dimuat ulang. Muat ulang halaman bila perlu.',
        );
        try {
          await refreshBundle();
        } catch {
          // Keep the message above; realtime will retry on the next event.
        }
      } else {
        setActionError(errorMessage(error));
      }
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }

  function openRoundSheet() {
    if (!isHost || !isActive) return;
    setSheetError(null);
    setActionError(null);
    setSheetOpen(true);
  }

  async function handleSubmitRound(payload: RoundPayloadScore[]) {
    if (
      savingRef.current ||
      !bundle ||
      !isHost ||
      bundle.game.status !== 'active'
    ) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSheetError(null);
    setActionError(null);
    let submitted = false;

    try {
      const client = createClient();
      await submitRound(
        client,
        gameId,
        payload.map((entry) => ({
          gamePlayerId: entry.game_player_id,
          score: entry.score,
        })),
        nextRoundNumber,
      );
      submitted = true;
      setSheetOpen(false);

      const refreshed = await refreshBundle();
      const refreshedPlayers = [...refreshed.players].sort(
        (a, b) => a.seat - b.seat,
      );
      const refreshedTotals = calculatePlayerTotals(
        refreshedPlayers,
        refreshed.scores,
      );
      const refreshedSeatTotals = getSeatTotals(
        refreshedPlayers,
        refreshedTotals,
      );
      const refreshedFinish = detectFinish(
        refreshedSeatTotals,
        refreshed.game.target_score,
      );

      if (refreshed.game.status === 'active' && refreshedFinish.finished) {
        setFinishError(null);
        if (refreshedFinish.isTie) {
          setTieOpen(true);
        } else {
          setConfirmFinishOpen(true);
        }
      }
    } catch (error) {
      if (
        !submitted &&
        error instanceof GameRpcError &&
        error.code === 'stale_round'
      ) {
        setSheetOpen(false);
        setActionError(error.message);
        try {
          await refreshBundle();
        } catch {
          // Realtime will retry; the stale message stays visible.
        }
      } else if (submitted) {
        setActionError(
          'Round tersimpan, tetapi papan skor gagal dimuat ulang. Data akan disegarkan otomatis.',
        );
      } else {
        setSheetError(errorMessage(error));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleEndGameClick() {
    if (!isHost || !bundle || bundle.game.status !== 'active') return;
    setFinishError(null);
    setActionError(null);

    if (!finish.finished) {
      setActionError(
        'Target skor belum tercapai. Lanjutkan round sampai ada pemain mencapai target.',
      );
      return;
    }

    if (finish.isTie) {
      setTieOpen(true);
    } else {
      setConfirmFinishOpen(true);
    }
  }

  function handleExtraRound() {
    setTieOpen(false);
    setFinishError(null);
    setSheetError(null);
    setActionError(null);
    setSheetOpen(true);
  }

  async function handleFinish(sharedWin: boolean) {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setFinishing(true);
    setFinishError(null);
    setActionError(null);
    let completed = false;

    try {
      const client = createClient();
      await finishGame(client, gameId, sharedWin);
      completed = true;
      setTieOpen(false);
      setConfirmFinishOpen(false);
      await refreshBundle();
    } catch (error) {
      if (completed) {
        setActionError(
          'Game selesai, tetapi hasil gagal dimuat ulang. Muat ulang halaman bila perlu.',
        );
        try {
          await refreshBundle();
        } catch {
          // Keep message; realtime can refresh when the connection recovers.
        }
      } else if (
        error instanceof GameRpcError &&
        error.code === 'tie_requires_decision'
      ) {
        setConfirmFinishOpen(false);
        setTieOpen(true);
        setFinishError(error.message);
      } else if (
        error instanceof GameRpcError &&
        error.code === 'target_not_reached'
      ) {
        setConfirmFinishOpen(false);
        setTieOpen(false);
        setActionError(error.message);
        try {
          await refreshBundle();
        } catch {
          // Keep the message.
        }
      } else {
        setFinishError(errorMessage(error));
      }
    } finally {
      finishingRef.current = false;
      setFinishing(false);
    }
  }

  function openUndoDialog() {
    if (!isHost || !isActive || rounds.length === 0) return;
    setUndoError(null);
    setActionError(null);
    setUndoOpen(true);
  }

  async function handleUndo() {
    if (undoingRef.current) return;
    undoingRef.current = true;
    setUndoing(true);
    setUndoError(null);
    setActionError(null);
    let completed = false;

    try {
      const client = createClient();
      await undoLastRound(client, gameId);
      completed = true;
      setUndoOpen(false);
      await refreshBundle();
    } catch (error) {
      if (completed) {
        setUndoOpen(false);
        setActionError(
          'Round terakhir dibatalkan, tetapi papan skor gagal dimuat ulang.',
        );
        try {
          await refreshBundle();
        } catch {
          // Keep message.
        }
      } else {
        setUndoError(errorMessage(error));
      }
    } finally {
      undoingRef.current = false;
      setUndoing(false);
    }
  }

  if (phase === 'loading') {
    return (
      <main className="min-h-dvh-safe bg-paper px-safe pt-safe text-ink">
        <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col justify-center px-5">
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-3xl border-2 border-ink bg-white/70 p-4 text-sm font-semibold text-muted shadow-[4px_4px_0_0_#1A1612]"
          >
            <span
              aria-hidden="true"
              className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
            />
            Memuat papan skor...
          </div>
        </div>
      </main>
    );
  }

  if (phase === 'error') {
    return (
      <main className="min-h-dvh-safe bg-paper px-safe pt-safe text-ink">
        <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col justify-center gap-3 px-5">
          <div
            role="alert"
            className="rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
          >
            <p className="font-display text-xl font-bold text-ink">
              Gagal memuat papan skor
            </p>
            <p className="mt-1 text-sm font-semibold leading-relaxed text-ink">
              {loadError ?? 'Terjadi kesalahan. Coba lagi.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setReloadToken((token) => token + 1)}
                className={secondaryButtonClass}
              >
                Coba lagi
              </button>
              <Link href="/" className={secondaryButtonClass}>
                Beranda
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (phase === 'not-found' || !bundle) {
    return (
      <main className="min-h-dvh-safe bg-paper px-safe pt-safe text-ink">
        <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col justify-center gap-3 px-5">
          <div className="rounded-3xl border-2 border-ink bg-white/80 p-5 text-center shadow-[4px_4px_0_0_#1A1612]">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
              404
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold leading-tight text-ink">
              Game tidak ditemukan
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Game ini tidak ada, sudah dihapus, atau akunmu tidak memiliki
              akses ke meja ini.
            </p>
            <Link
              href="/"
              className={`${primaryButtonClass} mt-4 text-base no-underline`}
            >
              Kembali ke beranda
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const game = bundle.game;
  const lastRoundNumber =
    rounds.length > 0 ? rounds[rounds.length - 1].round_number : null;
  const leaderNames = tieLeaders.map((leader) => leader.display_name).join(', ');

  return (
    <main className="min-h-dvh-safe bg-paper px-safe pt-safe text-ink">
      <div className="mx-auto w-full max-w-md pb-36">
        <GameHeader game={game} isHost={isHost} syncState={syncState} />

        {actionError ? (
          <div
            role="alert"
            className="mx-4 mb-3 flex items-start justify-between gap-2 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink shadow-[2px_2px_0_0_#1A1612]"
          >
            <span className="min-w-0 break-words">{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Tutup pesan"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-white text-lg font-bold leading-none text-ink"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        ) : null}

        {game.status === 'lobby' ? (
          <LobbyCard
            joinCode={game.join_code}
            players={players}
            isHost={isHost}
            starting={starting}
            copied={copied}
            onStart={() => {
              void handleStartGame();
            }}
            onCopyCode={() => {
              void handleCopyCode();
            }}
            onShare={() => {
              void handleShare();
            }}
          />
        ) : game.status === 'abandoned' ? (
          <div className="mx-4 mt-2 rounded-3xl border-2 border-dashed border-ink/40 bg-white/60 p-4 text-sm font-semibold leading-relaxed text-muted">
            Game ini sudah dibatalkan dan tidak dapat dilanjutkan.
          </div>
        ) : (
          <>
            <TotalBar
              players={players}
              totals={totals}
              targetScore={targetScore}
              winnerIds={winnerIds}
            />

            {!isHost && game.status === 'active' ? (
              <p className="mx-4 mt-3 rounded-2xl border-2 border-dashed border-ink/40 bg-white/60 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-muted">
                Kamu hanya bisa melihat papan skor. Skor diperbarui otomatis
                oleh host.
              </p>
            ) : null}

            {game.status === 'finished' ? (
              <FinishedSummary rows={resultRows} targetScore={targetScore} />
            ) : null}

            <RoundList players={players} rounds={rounds} scores={bundle.scores} />

            {isHost && game.status === 'active' ? (
              <section
                aria-labelledby="host-actions-heading"
                className="mx-4 mt-6 rounded-3xl border-2 border-ink bg-white/75 p-4 shadow-[4px_4px_0_0_#1A1612]"
              >
                <h2
                  id="host-actions-heading"
                  className="font-display text-lg font-bold tracking-tight text-ink"
                >
                  Kontrol host
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Hanya host yang bisa mencatat skor, membatalkan round, atau
                  menyelesaikan game.
                </p>

                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openUndoDialog}
                    disabled={rounds.length === 0}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-white px-4 py-3 text-base font-bold text-ink shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[3px_3px_0_0_#1A1612] motion-reduce:transition-none"
                  >
                    Batalkan round terakhir
                  </button>
                  <button
                    type="button"
                    onClick={handleEndGameClick}
                    disabled={!finish.finished || finishing}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-ink px-4 py-3 text-base font-bold text-paper shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[3px_3px_0_0_#1A1612] motion-reduce:transition-none"
                  >
                    Selesai
                  </button>
                  {finish.finished ? (
                    <p className="text-xs font-semibold leading-relaxed text-felt">
                      {finish.isTie
                        ? 'Target tercapai dengan skor seri — tekan Selesai untuk memilih hasil.'
                        : `Target tercapai — ${leaderNames || 'pemain teratas'} siap dinyatakan menang.`}
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted">
                      Tombol Selesai aktif setelah ada pemain mencapai target{' '}
                      {targetScore}.
                    </p>
                  )}
                  {rounds.length === 0 ? (
                    <p className="text-xs leading-relaxed text-muted">
                      Belum ada round untuk dibatalkan.
                    </p>
                  ) : null}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>

      {isHost && game.status === 'active' ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md px-4 pb-safe">
          <div className="flex justify-end py-4">
            <button
              type="button"
              onClick={openRoundSheet}
              disabled={saving}
              className="pointer-events-auto inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full border-2 border-ink bg-felt px-5 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none"
            >
              <span aria-hidden="true" className="font-mono text-lg leading-none">
                +
              </span>
              Round
            </button>
          </div>
        </div>
      ) : null}

      {sheetOpen && game.status === 'active' ? (
        <RoundInputSheet
          players={players}
          scoreMode={game.score_mode}
          roundNumber={nextRoundNumber}
          saving={saving}
          serverError={sheetError}
          onSubmit={(payload) => {
            void handleSubmitRound(payload);
          }}
          onClose={() => {
            if (!saving) setSheetOpen(false);
          }}
        />
      ) : null}

      {tieOpen && game.status === 'active' ? (
        <TieDialog
          leaders={tieLeaders}
          busy={finishing}
          error={finishError}
          onFinishShared={() => {
            void handleFinish(true);
          }}
          onExtraRound={handleExtraRound}
          onClose={() => {
            if (!finishing) {
              setTieOpen(false);
              setFinishError(null);
            }
          }}
        />
      ) : null}

      {confirmFinishOpen && game.status === 'active' ? (
        <ConfirmDialog
          title="Selesaikan game?"
          description={`${
            leaderNames ? `${leaderNames} memiliki skor tertinggi. ` : ''
          }Setelah game selesai, skor tidak dapat diubah lagi.`}
          confirmLabel="Ya, selesaikan"
          busyLabel="Menyelesaikan..."
          busy={finishing}
          error={finishError}
          onConfirm={() => {
            void handleFinish(false);
          }}
          onClose={() => {
            if (!finishing) {
              setConfirmFinishOpen(false);
              setFinishError(null);
            }
          }}
        />
      ) : null}

      {undoOpen && game.status === 'active' && lastRoundNumber !== null ? (
        <ConfirmDialog
          title={`Batalkan Round ${lastRoundNumber}?`}
          description="Skor round terakhir akan dihapus dari papan skor. Round lain tidak berubah."
          confirmLabel="Batalkan round"
          busyLabel="Membatalkan..."
          tone="danger"
          busy={undoing}
          error={undoError}
          onConfirm={() => {
            void handleUndo();
          }}
          onClose={() => {
            if (!undoing) {
              setUndoOpen(false);
              setUndoError(null);
            }
          }}
        />
      ) : null}
    </main>
  );
}
