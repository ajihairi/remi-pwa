'use client';

import { useEffect, useId, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdSlot } from '@/components/ads/AdSlot';
import { ensureSession, signOut, type SessionInfo } from '@/lib/auth/session';
import { listMyCommunities, type Community } from '@/lib/community/service';
import { listResumableGames, type ResumableGame } from '@/lib/game/resume';
import { createClient } from '@/lib/supabase/client';

type SessionPhase = 'loading' | 'ready' | 'error';

function dealDelay(index: number): CSSProperties {
  return { '--deal-delay': `${index * 70}ms` } as CSSProperties;
}

const pillClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border-2 border-ink bg-white/70 px-2.5 text-[11px] font-bold leading-none text-ink';

const linkPillClass =
  'inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-ink px-3.5 text-xs font-bold leading-none shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none';

export default function HomePage() {
  const router = useRouter();
  const [phase, setPhase] = useState<SessionPhase>('loading');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [resumableGames, setResumableGames] = useState<ResumableGame[]>([]);
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const codeId = useId();
  const codeHintId = useId();
  const codeErrorId = useId();
  const joinPanelId = useId();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const client = createClient();
        const info = await ensureSession(client);
        if (cancelled) return;

        setSession(info);

        try {
          const mine = await listMyCommunities(client);
          if (!cancelled) setCommunities(mine);
        } catch {
          if (!cancelled) setCommunities([]);
        }

        try {
          const active = await listResumableGames(client, info.userId);
          if (!cancelled) setResumableGames(active);
        } catch {
          if (!cancelled) setResumableGames([]);
        }

        if (!cancelled) setPhase('ready');
      } catch {
        if (!cancelled) setPhase('error');
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const isGuest =
    phase === 'error' || (phase === 'ready' && session?.isAnonymous === true);
  const isRegistered = phase === 'ready' && session?.isAnonymous === false;

  const statusLabel =
    phase === 'loading'
      ? 'Memuat…'
      : isRegistered
        ? 'Akun'
        : 'Tamu';

  const adSlot = process.env.NEXT_PUBLIC_ADSENSE_SLOT ?? '';

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);

    try {
      const client = createClient();
      const result = await signOut(client);
      if (!result.ok) {
        setSignOutError(result.error);
        setSigningOut(false);
        return;
      }
      window.location.assign('/login');
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : 'Gagal keluar. Coba lagi.',
      );
      setSigningOut(false);
    }
  }

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      setJoinError('Kode gabung wajib diisi.');
      return;
    }
    setJoinError(null);
    router.push(`/join/${encodeURIComponent(normalized)}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col px-5 pb-6 pt-4 text-ink">
      <div
        className="sticky z-40 -mx-5 -mt-4 border-b-2 border-ink/10 bg-paper/95 px-5 pb-2 pt-4 backdrop-blur"
        style={{ top: 'env(safe-area-inset-top)' }}
      >
      <header className="remi-deal flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          aria-label="Remi Score Keeper — Beranda"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl font-display text-2xl font-bold leading-none tracking-tight"
        >
          <span aria-hidden="true" className="text-card-red">
            ♥
          </span>
          <span>Remi</span>
          <span aria-hidden="true" className="text-felt">
            ♣
          </span>
        </Link>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <span className={pillClass} aria-live="polite">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                phase === 'loading'
                  ? 'animate-pulse bg-muted/50 motion-reduce:animate-none'
                  : isRegistered
                    ? 'bg-felt'
                    : 'bg-gold'
              }`}
            />
            {statusLabel}
          </span>

          {phase === 'ready' ? (
            <Link
              href="/community"
              className={`${linkPillClass} bg-felt text-paper`}
            >
              <span aria-hidden="true" className="text-gold">
                ♣
              </span>
              {communities.length > 0
                ? `${communities.length} komunitas`
                : 'Komunitas'}
            </Link>
          ) : null}

          {isGuest ? (
            <Link
              href="/login?next=/"
              className={`${linkPillClass} bg-ink text-paper`}
            >
              Masuk
            </Link>
          ) : null}

          {isRegistered ? (
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              disabled={signingOut}
              aria-busy={signingOut}
              className={`${linkPillClass} bg-paper text-ink disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {signingOut ? 'Keluar...' : 'Keluar'}
            </button>
          ) : null}
        </div>
      </header>
      </div>

      {signOutError ? (
        <p
          role="alert"
          className="mt-2 rounded-xl border-2 border-card-red bg-card-red/10 px-3 py-2 text-xs font-semibold text-ink"
        >
          {signOutError}
        </p>
      ) : null}

      <section
        aria-labelledby="home-hero-title"
        style={dealDelay(1)}
        className="remi-deal relative mt-5 overflow-hidden rounded-3xl border-2 border-ink bg-felt px-5 pb-5 pt-5 text-paper shadow-[5px_5px_0_0_#1A1612]"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-5 -top-6 text-[7.5rem] leading-none text-paper/10"
        >
          ♥
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-8 -left-4 text-[6rem] leading-none text-paper/10"
        >
          ♣
        </span>

        <div className="relative">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-gold">
            Pencatat Skor Remi
          </p>
          <h1
            id="home-hero-title"
            className="mt-2 font-display text-4xl font-bold leading-[1.04] tracking-tight"
          >
            Meja Remi,
            <br />
            skor tanpa ribet.
          </h1>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-paper/80">
            Catat tiap ronde, hitung total otomatis, dan tentukan pemenang di
            satu meja — sendiri atau bareng komunitas.
          </p>

          <Link
            href="/game/new"
            className="mt-5 inline-flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 border-ink bg-gold px-5 text-base font-bold text-ink shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
          >
            <span className="flex items-center gap-2">
              <span aria-hidden="true">♥</span>
              Buat Game
            </span>
            <span aria-hidden="true" className="font-mono text-sm">
              →
            </span>
          </Link>
        </div>
      </section>

      {phase === 'ready' && resumableGames.length > 0 ? (
        <section
          aria-labelledby="resume-heading"
          style={dealDelay(2)}
          className="remi-deal mt-4 rounded-3xl border-2 border-ink bg-gold/25 p-4 shadow-[4px_4px_0_0_#1A1612]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="resume-heading"
              className="font-display text-lg font-bold leading-tight text-ink"
            >
              Lanjutkan Game
            </h2>
            <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-ink">
              {resumableGames.length} aktif
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Game yang belum selesai tetap tersimpan — lanjutkan dari round
            terakhir.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {resumableGames.map((game) => (
              <Link
                key={game.id}
                href={`/game/${game.id}`}
                className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-2xl border-2 border-ink bg-white px-3.5 py-2.5 text-left shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-ink">
                      {game.status === 'lobby'
                        ? 'Lobby online'
                        : game.mode === 'online'
                          ? 'Online'
                          : 'Local'}
                    </span>
                    <span className="rounded-full border border-ink/40 bg-paper px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                      Target {game.target_score}
                    </span>
                    {game.peuncit_enabled ? (
                      <span className="rounded-full border border-card-red bg-card-red/10 px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                        Peuncit
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block truncate text-sm font-bold text-ink">
                    {game.players.length > 0
                      ? game.players.join(', ')
                      : 'Belum ada pemain'}
                  </span>
                  {game.join_code ? (
                    <span className="mt-0.5 block font-mono text-[10px] font-semibold text-muted">
                      Kode {game.join_code}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-mono text-xs font-bold text-felt">
                  Lanjut →
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section
        style={dealDelay(2)}
        className="remi-deal mt-4 rounded-3xl border-2 border-ink bg-white/75 p-4 shadow-[4px_4px_0_0_#1A1612]"
      >
        <button
          type="button"
          onClick={() => setJoinOpen((open) => !open)}
          aria-expanded={joinOpen}
          aria-controls={joinPanelId}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl text-left"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-felt text-lg text-paper"
            >
              ♣
            </span>
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-tight">
                Gabung Game
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-muted">
                Punya kode undangan? Ambil kursi di meja teman.
              </span>
            </span>
          </span>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper font-mono text-base font-bold"
          >
            {joinOpen ? '−' : '+'}
          </span>
        </button>

        <form
          id={joinPanelId}
          noValidate
          hidden={!joinOpen}
          onSubmit={handleJoinSubmit}
          className="mt-3 border-t-2 border-dashed border-ink/20 pt-3"
        >
          <label htmlFor={codeId} className="block text-sm font-bold text-ink">
            Kode gabung
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id={codeId}
              name="code"
              type="text"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                if (joinError) setJoinError(null);
              }}
              maxLength={16}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="Contoh: ABCD2345"
              aria-invalid={joinError ? true : undefined}
              aria-describedby={joinError ? codeErrorId : codeHintId}
              className={`min-h-12 min-w-0 flex-1 rounded-xl border-2 bg-white px-3.5 py-2.5 font-mono text-base uppercase tracking-[0.14em] text-ink placeholder:font-sans placeholder:tracking-normal placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70 motion-reduce:transition-none ${
                joinError ? 'border-card-red' : 'border-ink'
              }`}
            />
            <button
              type="submit"
              className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-felt px-4 text-sm font-bold text-paper shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
            >
              Lanjut
            </button>
          </div>
          {joinError ? (
            <p
              id={codeErrorId}
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
            >
              <span aria-hidden="true" className="mt-0.5 text-card-red">
                ●
              </span>
              <span>{joinError}</span>
            </p>
          ) : (
            <p id={codeHintId} className="mt-1.5 text-xs leading-relaxed text-muted">
              Masukkan kode dari teman atau layar lobby.
            </p>
          )}
        </form>
      </section>

      <section
        aria-label="Jelajahi Remi"
        style={dealDelay(3)}
        className="remi-deal mt-4 grid grid-cols-2 gap-3"
      >
        <Link
          href="/leaderboard"
          className="flex min-h-[9.5rem] flex-col rounded-3xl border-2 border-ink bg-white/75 p-4 shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-gold text-lg text-ink"
          >
            ♠
          </span>
          <span className="mt-2.5 block font-display text-lg font-bold leading-tight">
            Klasemen
          </span>
          <span className="mt-0.5 block text-xs leading-snug text-muted">
            Peringkat pemain komunitas.
          </span>
          <span className="mt-auto pt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-felt">
            Lihat →
          </span>
        </Link>

        <Link
          href="/history"
          className="flex min-h-[9.5rem] flex-col rounded-3xl border-2 border-ink bg-white/75 p-4 shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-card-red text-lg text-white"
          >
            ♦
          </span>
          <span className="mt-2.5 block font-display text-lg font-bold leading-tight">
            Riwayat
          </span>
          <span className="mt-0.5 block text-xs leading-snug text-muted">
            Game yang pernah dimainkan.
          </span>
          <span className="mt-auto pt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-felt">
            Lihat →
          </span>
        </Link>
      </section>

      <div style={dealDelay(4)} className="remi-deal mt-5 empty:hidden">
        <AdSlot slot={adSlot} />
      </div>

      <footer className="mt-auto pt-6 text-center">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">
          Remi Score Keeper · Meja kartu, skor rapi
        </p>
      </footer>
    </main>
  );
}
