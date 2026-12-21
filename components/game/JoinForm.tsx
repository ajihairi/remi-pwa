'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ensureSession } from '@/lib/auth/session';
import {
  joinGameByCode,
  mapJoinError,
  validateJoinName,
} from '@/lib/game/join';
import { GameRpcError } from '@/lib/game/rounds';
import { createClient } from '@/lib/supabase/client';

const inputBaseClass =
  'min-h-12 w-full rounded-xl border-2 bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70';

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

export function JoinForm({ code }: { code: string }) {
  const router = useRouter();
  const normalizedCode = (code ?? '').trim().toUpperCase();

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const nameId = useId();
  const nameErrorId = useId();
  const nameHintId = useId();

  // Warm up the session (anonymous if needed) so joining is ready by the time
  // the user submits. Failures are surfaced again when the form is submitted.
  useEffect(() => {
    try {
      void ensureSession(createClient()).catch(() => {});
    } catch {
      // Configuration errors are handled on submit.
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setSubmitError(null);

    const validation = validateJoinName(name);
    if (!validation.ok) {
      setNameError(validation.error ?? 'Nama wajib diisi.');
      return;
    }
    setNameError(null);

    if (!normalizedCode) {
      setSubmitError(mapJoinError('game_not_found').message);
      return;
    }

    setLoading(true);

    try {
      const client = createClient();
      await ensureSession(client);
      const player = await joinGameByCode(client, normalizedCode, name);
      router.push(`/game/${player.game_id}`);
    } catch (error) {
      setSubmitError(
        error instanceof GameRpcError
          ? error.message
          : error instanceof Error && error.message
            ? error.message
            : 'Gagal bergabung ke game. Coba lagi.',
      );
      setLoading(false);
    }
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

        <section className="mt-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-muted">
            Meja Remi
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink">
            Gabung ke meja.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Masukkan namamu untuk mengambil kursi di lobby. Tidak perlu daftar —
            kamu bisa bergabung sebagai tamu.
          </p>
        </section>

        <section
          aria-label="Kode gabung"
          className="mt-6 rounded-3xl border-2 border-ink bg-felt px-4 py-3 text-center text-paper shadow-[4px_4px_0_0_#1A1612]"
        >
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-paper/80">
            Kode gabung
          </p>
          <p
            className="mt-1 break-all font-mono text-3xl font-bold tracking-[0.28em] text-paper"
            aria-label={`Kode gabung ${normalizedCode || 'belum tersedia'}`}
          >
            {normalizedCode || '—'}
          </p>
        </section>

        <form
          noValidate
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="mt-5 rounded-3xl border-2 border-ink bg-white/70 p-5 shadow-[5px_5px_0_0_#1A1612]"
        >
          <div
            aria-hidden="true"
            className="mb-5 h-2 w-full rounded-full"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, var(--card-red) 0 7px, transparent 7px 14px)',
            }}
          />

          <label
            htmlFor={nameId}
            className="block text-sm font-bold text-ink"
          >
            Nama pemain
          </label>
          <input
            id={nameId}
            name="displayName"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setNameError(null);
              if (submitError) setSubmitError(null);
            }}
            maxLength={40}
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="go"
            placeholder="Contoh: Budi"
            disabled={loading}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? nameErrorId : nameHintId}
            className={`${inputBaseClass} mt-2 ${
              nameError ? 'border-card-red' : 'border-ink'
            }`}
          />

          {nameError ? (
            <p
              id={nameErrorId}
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
            >
              <span aria-hidden="true" className="mt-0.5 text-card-red">
                ●
              </span>
              <span>{nameError}</span>
            </p>
          ) : (
            <p id={nameHintId} className="mt-1.5 text-xs leading-relaxed text-muted">
              1–40 karakter. Nama ini tampil di papan skor.
            </p>
          )}

          {submitError ? (
            <div
              role="alert"
              className="mt-4 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
            >
              {submitError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className={`${primaryButtonClass} mt-5`}
          >
            {loading ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                />
                Bergabung...
              </>
            ) : (
              'Gabung ke Lobby'
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
