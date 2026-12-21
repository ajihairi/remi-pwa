'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  signInWithPassword,
  signUpWithPassword,
  signOut,
  validateAuthForm,
  type AuthFormErrors,
  type AuthMode,
} from '@/lib/auth/session';

type SignedInUser = {
  id: string;
  label: string;
};

const fieldBaseClass =
  'min-h-12 w-full rounded-xl border-2 bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70';

function fieldBorderClass(hasError: boolean): string {
  return hasError ? 'border-card-red' : 'border-ink';
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p
      id={id}
      className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
    >
      <span aria-hidden="true" className="mt-0.5 text-card-red">
        ●
      </span>
      <span>{message}</span>
    </p>
  );
}

export function AuthForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [signedInUser, setSignedInUser] = useState<SignedInUser | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function checkExistingSession() {
      try {
        const client = createClient();
        const { data } = await client.auth.getSession();
        const user = data.session?.user;

        if (!cancelled && user && user.is_anonymous !== true) {
          const metaName = user.user_metadata?.display_name;
          const label =
            typeof metaName === 'string' && metaName.trim().length > 0
              ? metaName.trim()
              : (user.email ?? 'Akun Remi');

          setSignedInUser({ id: user.id, label });
        }
      } catch {
        // Missing config or unreadable session: keep the form usable.
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    }

    void checkExistingSession();

    return () => {
      cancelled = true;
    };
  }, []);

  function switchMode(nextMode: AuthMode) {
    if (loading || mode === nextMode) return;
    setMode(nextMode);
    setErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setFormError(null);
    setStatusMessage(null);

    const validation = validateAuthForm({ mode, email, password, displayName });
    if (!validation.ok) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setLoading(true);

    try {
      const client = createClient();
      const result =
        mode === 'signin'
          ? await signInWithPassword(client, validation.email, validation.password)
          : await signUpWithPassword(
              client,
              validation.email,
              validation.password,
              validation.displayName ?? '',
            );

      if (!result.ok) {
        setFormError(result.error);
        return;
      }

      if (result.needsEmailConfirmation) {
        setStatusMessage(
          'Akun dibuat. Cek email kamu untuk konfirmasi, lalu masuk kembali.',
        );
        setMode('signin');
        setPassword('');
        return;
      }

      router.push(nextPath ?? '/');
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Terjadi kesalahan. Coba lagi.',
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    if (loading) return;

    setLoading(true);
    setFormError(null);

    try {
      const client = createClient();
      const result = await signOut(client);

      if (!result.ok) {
        setFormError(result.error);
        return;
      }

      setSignedInUser(null);
      setPassword('');
      setStatusMessage('Kamu sudah keluar dari akun.');
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Terjadi kesalahan. Coba lagi.',
      );
    } finally {
      setLoading(false);
    }
  }

  const heading = signedInUser
    ? 'Kursi kamu siap.'
    : mode === 'signin'
      ? 'Masuk ke meja.'
      : 'Ambil kursi baru.';

  const subheading = signedInUser
    ? 'Akun kamu aktif di perangkat ini.'
    : mode === 'signin'
      ? 'Lanjutkan komunitas dan papan peringkat dari tempat terakhir.'
      : 'Buat akun host untuk menyimpan komunitas dan roster pemain.';

  const passwordDescribedBy =
    [
      errors.password ? 'auth-password-error' : null,
      mode === 'signup' ? 'auth-password-hint' : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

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
            {heading}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">{subheading}</p>
        </section>

        <section className="mt-6 rounded-3xl border-2 border-ink bg-white/70 p-5 shadow-[5px_5px_0_0_#1A1612]">
          <div
            aria-hidden="true"
            className="mb-5 h-2 w-full rounded-full"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, var(--card-red) 0 7px, transparent 7px 14px)',
            }}
          />

          {checkingSession ? (
            <div
              role="status"
              aria-live="polite"
              className="flex min-h-40 flex-col items-center justify-center gap-2 text-sm font-semibold text-muted"
            >
              <span
                aria-hidden="true"
                className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
              />
              Memeriksa sesi...
            </div>
          ) : signedInUser ? (
            <div>
              <div className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-paper px-3.5 py-3">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-gold font-display text-lg font-bold text-ink"
                >
                  {signedInUser.label.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-ink">
                    {signedInUser.label}
                  </p>
                  <p className="truncate font-mono text-xs text-muted">
                    {signedInUser.id.slice(0, 8)}
                  </p>
                </div>
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
                >
                  {formError}
                </div>
              ) : null}

              {statusMessage ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-4 rounded-2xl border-2 border-gold bg-gold/15 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
                >
                  {statusMessage}
                </div>
              ) : null}

              <div className="mt-5 flex flex-col gap-3">
                {nextPath ? (
                  <Link
                    href={nextPath}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
                  >
                    Lanjutkan
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={loading}
                  aria-busy={loading}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-paper px-4 py-3 text-base font-bold text-ink shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-70 motion-reduce:transition-none"
                >
                  {loading ? 'Memproses...' : 'Keluar'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                role="group"
                aria-label="Mode autentikasi"
                className="grid grid-cols-2 gap-1 rounded-full border-2 border-ink bg-paper p-1"
              >
                <button
                  type="button"
                  aria-pressed={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  disabled={loading}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-bold transition disabled:cursor-not-allowed motion-reduce:transition-none ${
                    mode === 'signin'
                      ? 'bg-ink text-paper'
                      : 'text-ink hover:bg-ink/5'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  disabled={loading}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-bold transition disabled:cursor-not-allowed motion-reduce:transition-none ${
                    mode === 'signup'
                      ? 'bg-ink text-paper'
                      : 'text-ink hover:bg-ink/5'
                  }`}
                >
                  Daftar
                </button>
              </div>

              {statusMessage ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-4 rounded-2xl border-2 border-gold bg-gold/15 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
                >
                  {statusMessage}
                </div>
              ) : null}

              {formError ? (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
                >
                  {formError}
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="mt-4">
                <div className="flex flex-col gap-4">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-sm font-bold text-ink"
                    >
                      Email
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="nama@contoh.id"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={loading}
                      aria-invalid={errors.email ? true : undefined}
                      aria-describedby={errors.email ? 'auth-email-error' : undefined}
                      className={`${fieldBaseClass} ${fieldBorderClass(Boolean(errors.email))}`}
                    />
                    {errors.email ? (
                      <FieldError id="auth-email-error" message={errors.email} />
                    ) : null}
                  </div>

                  {mode === 'signup' ? (
                    <div>
                      <label
                        htmlFor="auth-display-name"
                        className="mb-1.5 block text-sm font-bold text-ink"
                      >
                        Nama tampilan
                      </label>
                      <input
                        id="auth-display-name"
                        name="displayName"
                        type="text"
                        autoComplete="name"
                        maxLength={40}
                        placeholder="Budi"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        disabled={loading}
                        aria-invalid={errors.displayName ? true : undefined}
                        aria-describedby={
                          errors.displayName ? 'auth-display-name-error' : undefined
                        }
                        className={`${fieldBaseClass} ${fieldBorderClass(
                          Boolean(errors.displayName),
                        )}`}
                      />
                      {errors.displayName ? (
                        <FieldError
                          id="auth-display-name-error"
                          message={errors.displayName}
                        />
                      ) : null}
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1.5 block text-sm font-bold text-ink"
                    >
                      Kata sandi
                    </label>
                    <input
                      id="auth-password"
                      name="password"
                      type="password"
                      autoComplete={
                        mode === 'signin' ? 'current-password' : 'new-password'
                      }
                      placeholder="••••••"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={loading}
                      aria-invalid={errors.password ? true : undefined}
                      aria-describedby={passwordDescribedBy}
                      className={`${fieldBaseClass} ${fieldBorderClass(
                        Boolean(errors.password),
                      )}`}
                    />
                    {errors.password ? (
                      <FieldError id="auth-password-error" message={errors.password} />
                    ) : null}
                    {mode === 'signup' ? (
                      <p id="auth-password-hint" className="mt-1.5 text-xs text-muted">
                        Minimal 6 karakter.
                      </p>
                    ) : null}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  aria-busy={loading}
                  className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-70 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none"
                >
                  {loading ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                      />
                      Memproses...
                    </>
                  ) : mode === 'signin' ? (
                    'Masuk ke Meja'
                  ) : (
                    'Daftar & Mulai'
                  )}
                </button>
              </form>

              <p className="mt-4 text-center text-xs leading-relaxed text-muted">
                Tamu tetap bisa main lokal tanpa akun. Masuk atau daftar untuk
                komunitas dan papan peringkat.
              </p>
            </>
          )}
        </section>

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
