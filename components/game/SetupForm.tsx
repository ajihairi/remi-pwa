'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ensureSession } from '@/lib/auth/session';
import { listMyCommunities, type Community, type CommunityPlayer } from '@/lib/community/service';
import { isValidTargetScore } from '@/lib/scoring/score';
import type { ScoreMode } from '@/lib/scoring/types';
import {
  createGame,
  getProfileDisplayName,
  listCommunityRosterForSetup,
} from '@/lib/game/service';
import {
  HOST_FALLBACK_NAME,
  resolveSeatCommunityPlayerId,
  validateGameSetup,
  type GameMode,
  type GameSetupInput,
} from '@/lib/game/validation';
import { PlayerCountControl } from './PlayerCountControl';
import { TargetSelector, type TargetChoice } from './TargetSelector';

type Phase = 'loading' | 'error' | 'ready';

const inputBaseClass =
  'min-h-12 w-full min-w-0 rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:bg-paper disabled:opacity-80';

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none';

const cardClass =
  'rounded-3xl border-2 border-ink bg-white/70 p-4 shadow-[4px_4px_0_0_#1A1612]';

const selectedToggleClass =
  'min-h-12 min-w-0 rounded-xl border-2 border-ink px-2 py-2 text-sm font-bold shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none bg-felt text-paper';

const unselectedToggleClass =
  'min-h-12 min-w-0 rounded-xl border-2 border-ink px-2 py-2 text-sm font-bold shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none bg-white text-ink hover:bg-paper';

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Terjadi kesalahan. Coba lagi.';
}

export function SetupForm() {
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>('loading');
  const [initError, setInitError] = useState<string | null>(null);
  const [initReloadToken, setInitReloadToken] = useState(0);

  const [userId, setUserId] = useState<string | null>(null);
  const [hostName, setHostName] = useState(HOST_FALLBACK_NAME);
  const [isRegistered, setIsRegistered] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);

  const [mode, setMode] = useState<GameMode>('local');
  const [hostPlaying, setHostPlaying] = useState(true);
  const [playerCount, setPlayerCount] = useState(2);
  const [names, setNames] = useState<string[]>(['', '', '', '']);
  const [scoreMode, setScoreMode] = useState<ScoreMode>('free');
  const [targetChoice, setTargetChoice] = useState<TargetChoice>('500');
  const [customTarget, setCustomTarget] = useState('');
  const [peuncitEnabled, setPeuncitEnabled] = useState(false);

  const [communityId, setCommunityId] = useState('');
  const [roster, setRoster] = useState<CommunityPlayer[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<number, string>>({});

  const [errors, setErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase('loading');
      setInitError(null);

      try {
        const client = createClient();
        const session = await ensureSession(client);
        if (cancelled) return;

        const profileName = await getProfileDisplayName(client, session.userId);
        if (cancelled) return;

        setUserId(session.userId);
        setHostName(profileName);
        setIsRegistered(!session.isAnonymous);

        if (!session.isAnonymous) {
          const list = await listMyCommunities(client);
          if (cancelled) return;
          setCommunities(list);
        } else {
          setCommunities([]);
        }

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
    if (!communityId) {
      setRoster([]);
      setRosterError(null);
      setRosterLoading(false);
      setMapping({});
      return;
    }

    let cancelled = false;
    setRosterLoading(true);
    setRosterError(null);
    setMapping({});

    const client = createClient();
    listCommunityRosterForSetup(client, communityId)
      .then((list) => {
        if (!cancelled) setRoster(list);
      })
      .catch((error) => {
        if (!cancelled) {
          setRoster([]);
          setRosterError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setRosterLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [communityId]);

  // When the host plays and exactly one roster entry matches the host name
  // case-insensitively, preselect it so the host counts on the community
  // leaderboard. An explicit "Tidak ditautkan" ("") is preserved.
  useEffect(() => {
    if (!communityId || !hostPlaying || rosterLoading || rosterError) return;
    if (mapping[1] !== undefined || roster.length === 0) return;
    const normalizedHost = hostName.trim().toLowerCase();
    const matches = roster.filter(
      (entry) => entry.display_name.trim().toLowerCase() === normalizedHost,
    );
    if (matches.length !== 1) return;
    const matchId = matches[0].id;
    setMapping((previous) =>
      previous[1] !== undefined ? previous : { ...previous, 1: matchId },
    );
  }, [
    communityId,
    hostPlaying,
    hostName,
    mapping,
    roster,
    rosterLoading,
    rosterError,
  ]);

  const isOnline = mode === 'online';
  const hostRosterMatches = roster.filter(
    (entry) =>
      entry.display_name.trim().toLowerCase() ===
      hostName.trim().toLowerCase(),
  );
  const parsedCustomTarget = Number(customTarget.trim());
  const targetScore =
    targetChoice === 'custom'
      ? parsedCustomTarget
      : Number(targetChoice);
  const customTargetError =
    targetChoice === 'custom' &&
    customTarget.trim() !== '' &&
    !isValidTargetScore(parsedCustomTarget)
      ? 'Target harus kelipatan 500, misalnya 1500.'
      : null;

  function updateName(seat: number, value: string) {
    setNames((previous) => {
      const next = [...previous];
      next[seat - 1] = value;
      return next;
    });
  }

  function handleHostPlayingChange(next: boolean) {
    setHostPlaying(next);
    if (next) {
      // Drop a seat-1 roster mapping that does not match the host's name.
      setMapping((previous) => {
        const selected = previous[1];
        if (!selected) return previous;
        const entry = roster.find((item) => item.id === selected);
        const normalizedHost = hostName.trim().toLowerCase();
        if (
          entry &&
          entry.display_name.trim().toLowerCase() === normalizedHost
        ) {
          return previous;
        }
        const rest = { ...previous };
        delete rest[1];
        return rest;
      });
    }
    if (!next && !(names[0] ?? '').trim()) {
      updateName(1, hostName);
    }
  }

  function handleMappingChange(seat: number, rosterId: string) {
    setMapping((previous) => ({ ...previous, [seat]: rosterId }));
    if (rosterId && !(seat === 1 && hostPlaying)) {
      const player = roster.find((entry) => entry.id === rosterId);
      if (player) updateName(seat, player.display_name);
    }
  }

  function handleCommunityChange(nextId: string) {
    setCommunityId(nextId);
    setRoster([]);
    setMapping({});
    setErrors([]);
  }

  function buildInput(): GameSetupInput {
    const players = Array.from({ length: playerCount }, (_, index) => {
      const seat = index + 1;
      const displayName =
        seat === 1 && hostPlaying ? hostName : (names[seat - 1] ?? '');
      return {
        seat,
        displayName,
        communityPlayerId: resolveSeatCommunityPlayerId({
          seat,
          hostPlaying,
          hostDisplayName: hostName,
          communityId,
          roster,
          mapping,
        }),
      };
    });

    return {
      mode,
      hostPlaying,
      hostDisplayName: hostName,
      hostUserId: userId,
      players,
      scoreMode,
      targetScore,
      communityId: communityId || null,
      peuncitEnabled,
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitError(null);
    const input = buildInput();
    const result = validateGameSetup(input);

    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    setErrors([]);
    setSubmitting(true);

    try {
      const client = createClient();
      const game = await createGame(client, input);
      router.push(`/game/${game.id}`);
    } catch (error) {
      setSubmitError(errorMessage(error));
      setSubmitting(false);
    }
  }

  const showCommunitySection =
    phase === 'ready' && isRegistered && communities.length > 0;

  return (
    <main className="min-h-dvh-safe bg-paper px-safe pt-safe text-ink">
      <style>{`
        @keyframes setup-deal-rise {
          from { opacity: 0; transform: translateY(14px) rotate(-0.4deg); }
          to { opacity: 1; transform: translateY(0) rotate(0); }
        }
        .setup-deal {
          animation: setup-deal-rise 420ms cubic-bezier(0.22, 0.8, 0.3, 1) both;
        }
        @media (prefers-reduced-motion: reduce) {
          .setup-deal { animation: none; }
        }
      `}</style>

      <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col px-5 pb-36 pt-4">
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
            Buat Game
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Atur kursi, mode skor, dan target sebelum kartu dibagikan.
          </p>
          <div
            aria-hidden="true"
            className="mt-4 h-2 w-full rounded-full"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, var(--card-red) 0 7px, transparent 7px 14px)',
            }}
          />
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
            Menyiapkan meja...
          </div>
        ) : phase === 'error' ? (
          <div
            role="alert"
            className="mt-6 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
          >
            <p className="text-sm font-semibold leading-relaxed text-ink">
              {initError ?? 'Gagal menyiapkan meja. Coba lagi.'}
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
          <form
            id="game-setup-form"
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 flex flex-col gap-4"
          >
            <section
              aria-labelledby="mode-heading"
              className={`${cardClass} setup-deal`}
            >
              <h2
                id="mode-heading"
                className="font-display text-xl font-bold tracking-tight text-ink"
              >
                Mode main
              </h2>
              <div
                role="group"
                aria-label="Mode permainan"
                className="mt-3 grid grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  aria-pressed={!isOnline}
                  onClick={() => setMode('local')}
                  className={
                    !isOnline ? selectedToggleClass : unselectedToggleClass
                  }
                >
                  Local
                </button>
                <button
                  type="button"
                  aria-pressed={isOnline}
                  onClick={() => setMode('online')}
                  className={
                    isOnline ? selectedToggleClass : unselectedToggleClass
                  }
                >
                  Online
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-muted">
                {isOnline
                  ? 'Ruang online dimulai di lobby dengan kode 6 karakter. Pemain lain bergabung lewat kode tersebut.'
                  : 'Pass-and-play di satu perangkat. Game langsung aktif setelah dimulai.'}
              </p>
            </section>

            {showCommunitySection ? (
              <section
                aria-labelledby="community-heading"
                className={`${cardClass} setup-deal`}
                style={{ animationDelay: '60ms' }}
              >
                <h2
                  id="community-heading"
                  className="font-display text-xl font-bold tracking-tight text-ink"
                >
                  Komunitas{' '}
                  <span className="font-sans text-sm font-semibold text-muted">
                    (opsional)
                  </span>
                </h2>
                <label
                  htmlFor="community-select"
                  className="mb-1.5 mt-3 block text-sm font-bold text-ink"
                >
                  Pilih komunitas
                </label>
                <select
                  id="community-select"
                  value={communityId}
                  disabled={submitting}
                  onChange={(event) => handleCommunityChange(event.target.value)}
                  className={`${inputBaseClass} font-bold`}
                >
                  <option value="">Tanpa komunitas</option>
                  {communities.map((community) => (
                    <option key={community.id} value={community.id}>
                      {community.name}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Hanya komunitas yang kamu ikuti. Pemain tetap bisa diisi
                  sebagai tamu tanpa roster.
                </p>
                {communityId && rosterLoading ? (
                  <p
                    role="status"
                    aria-live="polite"
                    className="mt-2.5 text-xs font-semibold text-muted"
                  >
                    Memuat roster komunitas...
                  </p>
                ) : null}
                {communityId && rosterError ? (
                  <p
                    role="alert"
                    className="mt-2.5 text-sm font-semibold leading-snug text-card-red"
                  >
                    {rosterError}
                  </p>
                ) : null}
                {communityId && !rosterLoading && !rosterError ? (
                  roster.length > 0 ? (
                    <p className="mt-2.5 text-xs font-semibold text-felt">
                      {roster.length} pemain roster tersedia untuk dipetakan.
                    </p>
                  ) : (
                    <p className="mt-2.5 text-xs leading-relaxed text-muted">
                      Roster komunitas masih kosong. Semua pemain akan dicatat
                      sebagai tamu.
                    </p>
                  )
                ) : null}
              </section>
            ) : null}

            <section
              aria-labelledby="players-heading"
              className={`${cardClass} setup-deal`}
              style={{ animationDelay: '120ms' }}
            >
              <h2
                id="players-heading"
                className="font-display text-xl font-bold tracking-tight text-ink"
              >
                Pemain
              </h2>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border-2 border-ink bg-paper px-3 py-2.5">
                <div className="min-w-0">
                  <p id="host-playing-label" className="text-sm font-bold text-ink">
                    Host ikut main?
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-muted">
                    {hostPlaying
                      ? 'Kamu duduk di kursi 1.'
                      : isOnline
                        ? 'Kamu hanya mencatat skor; kursi bisa dibiarkan kosong untuk pemain yang join lewat kode.'
                        : 'Kamu hanya mencatat skor; semua kursi diisi nama manual.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hostPlaying}
                  aria-labelledby="host-playing-label"
                  disabled={submitting}
                  onClick={() => handleHostPlayingChange(!hostPlaying)}
                  className="relative inline-flex h-12 w-16 shrink-0 items-center rounded-full border-2 border-ink bg-white p-1 shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-9 w-9 rounded-full border-2 border-ink transition-transform motion-reduce:transition-none ${
                      hostPlaying
                        ? 'translate-x-4 bg-felt'
                        : 'translate-x-0 bg-paper'
                    }`}
                  />
                </button>
              </div>

              <p className="mb-1.5 mt-4 text-sm font-bold text-ink">
                Jumlah pemain
                <span className="ml-1 font-normal text-muted">
                  (total kursi)
                </span>
              </p>
              <PlayerCountControl
                value={playerCount}
                onChange={setPlayerCount}
                disabled={submitting}
              />

              <div className="mt-4 flex flex-col gap-3">
                {Array.from({ length: playerCount }, (_, index) => {
                  const seat = index + 1;
                  const isLockedHost = seat === 1 && hostPlaying;
                  const rosterId = mapping[seat] ?? '';
                  const inputId = `player-name-${seat}`;
                  const mapped = Boolean(communityId && rosterId);
                  const value = isLockedHost
                    ? hostName
                    : (names[seat - 1] ?? '');
                  const lockedHostRosterId = hostRosterMatches.some(
                    (entry) => entry.id === rosterId,
                  )
                    ? rosterId
                    : '';

                  return (
                    <div key={seat}>
                      <label
                        htmlFor={inputId}
                        className="mb-1.5 flex items-center gap-2 text-sm font-bold text-ink"
                      >
                        <span>{isLockedHost ? 'Kamu' : `Pemain ${seat}`}</span>
                        <span
                          className={`rounded-full border-2 border-ink px-2 py-0.5 font-mono text-[10px] font-bold ${
                            isLockedHost ? 'bg-gold text-ink' : 'bg-paper text-muted'
                          }`}
                        >
                          Kursi {seat}
                        </span>
                        {isLockedHost ? (
                          <span className="sr-only">(Host)</span>
                        ) : null}
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        autoComplete="off"
                        placeholder={
                          isLockedHost
                            ? hostName
                            : isOnline
                              ? 'Kosong — diisi saat join'
                              : 'Nama pemain'
                        }
                        value={value}
                        disabled={submitting || isLockedHost || mapped}
                        onChange={(event) => updateName(seat, event.target.value)}
                        className={inputBaseClass}
                      />
                      {isLockedHost ? (
                        <p className="mt-1 text-xs leading-snug text-muted">
                          Nama host diambil dari profilmu dan tidak dapat
                          diubah di sini.
                        </p>
                      ) : isOnline ? (
                        <p className="mt-1 text-xs leading-snug text-muted">
                          Biarkan kosong untuk kursi terbuka; pemain lain
                          dapat bergabung lewat kode.
                        </p>
                      ) : null}

                      {isLockedHost &&
                      communityId &&
                      !rosterLoading &&
                      !rosterError &&
                      roster.length > 0 ? (
                        <div className="mt-2">
                          <label
                            htmlFor={`roster-map-${seat}`}
                            className="mb-1 block text-xs font-bold text-muted"
                          >
                            Petakan ke roster kursi {seat} (opsional)
                          </label>
                          <select
                            id={`roster-map-${seat}`}
                            value={lockedHostRosterId}
                            disabled={submitting || hostRosterMatches.length === 0}
                            onChange={(event) =>
                              handleMappingChange(seat, event.target.value)
                            }
                            className={`${inputBaseClass} font-semibold`}
                          >
                            <option value="">Tidak ditautkan</option>
                            {hostRosterMatches.map((player) => (
                              <option key={player.id} value={player.id}>
                                {player.display_name}
                              </option>
                            ))}
                          </select>
                          <p className="mt-1 text-xs leading-snug text-muted">
                            {hostRosterMatches.length === 0
                              ? 'Belum ada nama roster yang cocok dengan nama host.'
                              : 'Hanya roster dengan nama yang sama dengan host yang dapat ditautkan.'}
                          </p>
                        </div>
                      ) : null}

                      {!isLockedHost &&
                      communityId &&
                      !rosterLoading &&
                      !rosterError &&
                      roster.length > 0 ? (
                        <div className="mt-2">
                          <label
                            htmlFor={`roster-map-${seat}`}
                            className="mb-1 block text-xs font-bold text-muted"
                          >
                            Petakan ke roster kursi {seat} (opsional)
                          </label>
                          <select
                            id={`roster-map-${seat}`}
                            value={rosterId}
                            disabled={submitting}
                            onChange={(event) =>
                              handleMappingChange(seat, event.target.value)
                            }
                            className={`${inputBaseClass} font-semibold`}
                          >
                            <option value="">Tamu (nama manual)</option>
                            {roster.map((player) => (
                              <option key={player.id} value={player.id}>
                                {player.display_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            <section
              aria-labelledby="score-heading"
              className={`${cardClass} setup-deal`}
              style={{ animationDelay: '180ms' }}
            >
              <h2
                id="score-heading"
                className="font-display text-xl font-bold tracking-tight text-ink"
              >
                Skor
              </h2>

              <p className="mb-1.5 mt-3 text-sm font-bold text-ink">
                Cara input skor
              </p>
              <div
                role="group"
                aria-label="Mode skor"
                className="grid grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  aria-pressed={scoreMode === 'free'}
                  disabled={submitting}
                  onClick={() => setScoreMode('free')}
                  className={`${
                    scoreMode === 'free'
                      ? selectedToggleClass
                      : unselectedToggleClass
                  } flex-col`}
                >
                  <span className="block">Bebas</span>
                  <span className="mt-0.5 block text-[11px] font-semibold opacity-80">
                    Angka bulat apa saja
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={scoreMode === 'step5'}
                  disabled={submitting}
                  onClick={() => setScoreMode('step5')}
                  className={`${
                    scoreMode === 'step5'
                      ? selectedToggleClass
                      : unselectedToggleClass
                  } flex-col`}
                >
                  <span className="block">Kelipatan 5</span>
                  <span className="mt-0.5 block text-[11px] font-semibold opacity-80">
                    Hanya 0, 5, -5, ...
                  </span>
                </button>
              </div>

              <p className="mb-1.5 mt-4 text-sm font-bold text-ink">
                Target skor
              </p>
              <TargetSelector
                choice={targetChoice}
                customValue={customTarget}
                onChoiceChange={(choice) => {
                  setTargetChoice(choice);
                  setErrors([]);
                }}
                onCustomChange={(value) => {
                  setCustomTarget(value);
                  setErrors([]);
                }}
                error={customTargetError}
                disabled={submitting}
              />
            </section>

            <section
              aria-labelledby="peuncit-heading"
              className={`${cardClass} setup-deal`}
              style={{ animationDelay: '240ms' }}
            >
              <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-ink bg-paper px-3 py-2.5">
                <div className="min-w-0">
                  <p id="peuncit-label" className="text-sm font-bold text-ink">
                    Aturan Peuncit
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-muted">
                    Pemain yang totalnya sudah ≥100 di round sebelumnya lalu disalip (lebih tinggi, bukan seri) direset ke 0.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={peuncitEnabled}
                  aria-labelledby="peuncit-label"
                  disabled={submitting}
                  onClick={() => setPeuncitEnabled((value) => !value)}
                  className="relative inline-flex h-12 w-16 shrink-0 items-center rounded-full border-2 border-ink bg-white p-1 shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-9 w-9 rounded-full border-2 border-ink transition-transform motion-reduce:transition-none ${
                      peuncitEnabled
                        ? 'translate-x-4 bg-card-red'
                        : 'translate-x-0 bg-paper'
                    }`}
                  />
                </button>
              </div>
            </section>

            {errors.length > 0 ? (
              <div
                role="alert"
                className="rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-3 shadow-[2px_2px_0_0_#1A1612]"
              >
                <p className="text-sm font-bold text-ink">
                  Periksa pengaturan meja:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm font-semibold leading-snug text-ink">
                  {errors.map((message, index) => (
                    <li key={`${index}-${message}`}>{message}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {submitError ? (
              <div
                role="alert"
                className="rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-3 text-sm font-semibold leading-snug text-ink shadow-[2px_2px_0_0_#1A1612]"
              >
                {submitError}
              </div>
            ) : null}

            {!isRegistered && phase === 'ready' ? (
              <p className="text-center text-xs leading-relaxed text-muted">
                Main lokal bisa tanpa akun. Ingin memakai komunitas?{' '}
                <Link
                  href="/login?next=%2Fgame%2Fnew"
                  className="inline-flex min-h-11 items-center font-bold text-felt underline decoration-2 underline-offset-2"
                >
                  Masuk atau daftar
                </Link>
                .
              </p>
            ) : null}
          </form>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-ink bg-paper/95 px-safe pb-safe backdrop-blur">
        <div className="mx-auto w-full max-w-md px-5 py-3">
          <button
            type="submit"
            form="game-setup-form"
            disabled={phase !== 'ready' || submitting}
            aria-busy={submitting}
            className={primaryButtonClass}
          >
            {submitting ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                />
                Menyiapkan meja...
              </>
            ) : (
              'Mulai'
            )}
          </button>
        </div>
      </div>
    </main>
  );
}
