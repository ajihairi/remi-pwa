'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { ensureSession } from '@/lib/auth/session';
import {
  addRosterPlayer,
  claimRosterEntry,
  createCommunity,
  joinCommunityByCode,
  linkRosterToMember,
  listCommunityData,
  listMyCommunities,
  removeRosterPlayer,
  renameRosterPlayer,
  MAX_COMMUNITY_NAME_LENGTH,
  type Community,
  type CommunityData,
} from '@/lib/community/service';
import { RosterList } from './RosterList';

type Phase = 'loading' | 'error' | 'ready';

const inputBaseClass =
  'min-h-12 w-full rounded-xl border-2 bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70';

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none';

const cardClass =
  'rounded-3xl border-2 border-ink bg-white/70 p-4 shadow-[4px_4px_0_0_#1A1612]';

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Terjadi kesalahan. Coba lagi.';
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
    >
      <span aria-hidden="true" className="mt-0.5 text-card-red">
        ●
      </span>
      <span>{message}</span>
    </p>
  );
}

export function CommunityPanel() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [initError, setInitError] = useState<string | null>(null);
  const [initReloadToken, setInitReloadToken] = useState(0);

  const [userId, setUserId] = useState<string | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [data, setData] = useState<CommunityData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataReloadToken, setDataReloadToken] = useState(0);

  const [createName, setCreateName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCanShare(
      typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    );

    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setPhase('loading');
      setInitError(null);

      try {
        const client = createClient();
        const session = await ensureSession(client);
        if (cancelled) return;

        const list = await listMyCommunities(client);
        if (cancelled) return;

        setUserId(session.userId);
        setIsRegistered(!session.isAnonymous);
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
      setData(null);
      setDataLoading(false);
      setDataError(null);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setDataError(null);

    const client = createClient();
    listCommunityData(client, selectedId)
      .then((next) => {
        if (!cancelled) setData(next);
      })
      .catch((error) => {
        if (!cancelled) {
          setData(null);
          setDataError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [phase, isRegistered, selectedId, dataReloadToken]);

  const selected =
    communities.find((community) => community.id === selectedId) ?? null;
  const isOwner = Boolean(selected && userId && selected.owner_id === userId);

  async function refreshData() {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    const client = createClient();
    const next = await listCommunityData(client, selectedId);
    setData(next);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;

    setCreateError(null);
    setStatusMessage(null);
    setActionError(null);

    const trimmed = createName.trim();
    if (!trimmed) {
      setCreateError('Nama komunitas wajib diisi.');
      return;
    }
    if (trimmed.length > MAX_COMMUNITY_NAME_LENGTH) {
      setCreateError(
        `Nama komunitas maksimal ${MAX_COMMUNITY_NAME_LENGTH} karakter.`,
      );
      return;
    }

    setCreating(true);
    try {
      const client = createClient();
      const created = await createCommunity(client, trimmed);
      const list = await listMyCommunities(client);
      setCommunities(list);
      setSelectedId(created.id);
      setCreateName('');
      setDataReloadToken((token) => token + 1);
      setStatusMessage(`Komunitas "${created.name}" berhasil dibuat.`);
    } catch (error) {
      setCreateError(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joining) return;

    setJoinError(null);
    setStatusMessage(null);
    setActionError(null);

    const trimmed = joinCode.trim();
    if (!trimmed) {
      setJoinError('Kode undangan wajib diisi.');
      return;
    }

    setJoining(true);
    try {
      const client = createClient();
      const joined = await joinCommunityByCode(client, trimmed);
      const list = await listMyCommunities(client);
      setCommunities(list);
      setSelectedId(joined.id);
      setJoinCode('');
      setDataReloadToken((token) => token + 1);
      setStatusMessage(`Berhasil bergabung ke komunitas "${joined.name}".`);
    } catch (error) {
      setJoinError(errorMessage(error));
    } finally {
      setJoining(false);
    }
  }

  async function handleCopyInvite() {
    if (!selected) return;
    setActionError(null);

    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(selected.invite_code);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError(
        `Gagal menyalin otomatis. Salin kode secara manual: ${selected.invite_code}`,
      );
    }
  }

  async function handleShareInvite() {
    if (!selected) return;
    setActionError(null);

    try {
      await navigator.share({
        title: `Komunitas ${selected.name}`,
        text: `Gabung ke komunitas ${selected.name} di Remi dengan kode undangan ${selected.invite_code}.`,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setActionError('Gagal membagikan kode undangan.');
    }
  }

  async function handleAddRoster(displayName: string) {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    setActionError(null);
    await addRosterPlayer(createClient(), selectedId, displayName);
    await refreshData();
  }

  async function handleRenameRoster(rosterId: string, displayName: string) {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    setActionError(null);
    await renameRosterPlayer(createClient(), rosterId, displayName);
    await refreshData();
    setStatusMessage('Nama pemain roster diperbarui.');
  }

  async function handleRemoveRoster(rosterId: string) {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    setActionError(null);
    await removeRosterPlayer(createClient(), rosterId);
    await refreshData();
    setStatusMessage('Pemain roster dihapus.');
  }

  async function handleLinkRoster(rosterId: string, targetUserId: string) {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    setActionError(null);
    await linkRosterToMember(createClient(), rosterId, targetUserId);
    await refreshData();
    setStatusMessage('Pemain roster berhasil ditautkan ke anggota.');
  }

  async function handleClaimRoster(rosterId: string) {
    if (!selectedId) throw new Error('Komunitas belum dipilih.');
    setActionError(null);
    await claimRosterEntry(createClient(), rosterId);
    await refreshData();
    setStatusMessage('Pemain roster berhasil diklaim untuk akun kamu.');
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
            Komunitas
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Buat komunitas, kelola roster pemain, dan tautkan pemain ke akun
            anggota.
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
              {initError ?? 'Gagal memuat komunitas. Coba lagi.'}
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
            aria-labelledby="community-guest-heading"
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
              id="community-guest-heading"
              className="font-display text-2xl font-bold leading-tight tracking-tight text-ink"
            >
              Masuk untuk mengelola komunitas
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Akun tamu tidak dapat membuat komunitas, bergabung dengan kode
              undangan, atau mengubah roster. Masuk atau daftar dengan email
              untuk melanjutkan.
            </p>
            <Link
              href="/login?next=%2Fcommunity"
              className={`${primaryButtonClass} mt-4`}
            >
              Masuk atau Daftar
            </Link>
            <p className="mt-3 text-center text-xs leading-relaxed text-muted">
              Tamu tetap bisa main lokal tanpa akun.
            </p>
          </section>
        ) : (
          <>
            {statusMessage ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-5 rounded-2xl border-2 border-gold bg-gold/15 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
              >
                {statusMessage}
              </div>
            ) : null}

            {actionError ? (
              <div
                role="alert"
                className="mt-5 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
              >
                {actionError}
              </div>
            ) : null}

            {selected ? (
              <>
                <section
                  aria-labelledby="active-community-heading"
                  className={`${cardClass} mt-5`}
                >
                  {communities.length > 1 ? (
                    <>
                      <label
                        htmlFor="community-switcher"
                        id="active-community-heading"
                        className="mb-1.5 block text-sm font-bold text-ink"
                      >
                        Komunitas aktif
                      </label>
                      <select
                        id="community-switcher"
                        value={selected.id}
                        onChange={(event) => {
                          setSelectedId(event.target.value);
                          setStatusMessage(null);
                          setActionError(null);
                        }}
                        className="min-h-12 w-full rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-base font-bold text-ink shadow-[2px_2px_0_0_#1A1612]"
                      >
                        {communities.map((community) => (
                          <option key={community.id} value={community.id}>
                            {community.name}
                            {community.owner_id === userId ? ' (Pemilik)' : ''}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
                        Komunitas aktif
                      </p>
                      <h2
                        id="active-community-heading"
                        className="mt-1 break-words font-display text-2xl font-bold leading-tight text-ink"
                      >
                        {selected.name}
                      </h2>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border-2 border-ink px-2.5 py-0.5 font-mono text-[11px] font-bold text-ink ${
                        isOwner ? 'bg-gold' : 'bg-paper'
                      }`}
                    >
                      {isOwner ? 'Pemilik' : 'Anggota'}
                    </span>
                    {communities.length > 1 ? (
                      <span className="text-xs text-muted">
                        {communities.length} komunitas
                      </span>
                    ) : null}
                  </div>
                </section>

                <section
                  aria-labelledby="invite-code-heading"
                  className="mt-4 rounded-3xl border-2 border-ink bg-felt p-4 text-paper shadow-[4px_4px_0_0_#1A1612]"
                >
                  <p
                    id="invite-code-heading"
                    className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-paper/70"
                  >
                    Kode undangan
                  </p>
                  <p className="mt-2 break-all font-mono text-3xl font-bold leading-none tracking-[0.18em] text-paper">
                    {selected.invite_code}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-gold px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
                    >
                      <span aria-live="polite">
                        {copied ? 'Tersalin!' : 'Salin kode'}
                      </span>
                    </button>
                    {canShare ? (
                      <button
                        type="button"
                        onClick={handleShareInvite}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-paper px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none"
                      >
                        Bagikan
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-paper/75">
                    Bagikan kode ini agar teman bisa bergabung lewat halaman
                    Komunitas.
                  </p>
                </section>

                {dataLoading ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`${cardClass} mt-5 flex min-h-24 items-center justify-center gap-2 text-sm font-semibold text-muted`}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none"
                    />
                    Memuat roster...
                  </div>
                ) : dataError ? (
                  <div
                    role="alert"
                    className="mt-5 rounded-3xl border-2 border-card-red bg-card-red/10 p-4 shadow-[4px_4px_0_0_#1A1612]"
                  >
                    <p className="text-sm font-semibold leading-relaxed text-ink">
                      {dataError}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDataReloadToken((token) => token + 1)}
                      className={`${secondaryButtonClass} mt-3`}
                    >
                      Coba lagi
                    </button>
                  </div>
                ) : data ? (
                  <>
                    <RosterList
                      roster={data.roster}
                      members={data.members}
                      isOwner={isOwner}
                      currentUserId={userId}
                      onAdd={handleAddRoster}
                      onRename={handleRenameRoster}
                      onRemove={handleRemoveRoster}
                      onLink={handleLinkRoster}
                      onClaim={handleClaimRoster}
                    />

                    <section
                      aria-labelledby="members-heading"
                      className={`${cardClass} mt-5`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2
                          id="members-heading"
                          className="font-display text-xl font-bold tracking-tight text-ink"
                        >
                          Anggota
                        </h2>
                        <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 font-mono text-xs font-bold text-ink">
                          {data.members.length}
                        </span>
                      </div>
                      {data.members.length === 0 ? (
                        <p className="mt-3 rounded-2xl border-2 border-dashed border-ink/40 bg-paper px-3.5 py-3 text-sm font-semibold text-muted">
                          Belum ada anggota komunitas.
                        </p>
                      ) : (
                        <ul className="mt-3 flex flex-col gap-2">
                          {data.members.map((member) => (
                            <li
                              key={member.user_id}
                              className="flex min-w-0 items-center gap-3 rounded-2xl border-2 border-ink bg-paper px-3 py-2.5"
                            >
                              <span
                                aria-hidden="true"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-gold font-display text-base font-bold text-ink"
                              >
                                {member.display_name.slice(0, 1).toUpperCase()}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-ink">
                                  {member.display_name}
                                  {member.user_id === userId ? ' (Kamu)' : ''}
                                </span>
                                <span className="mt-0.5 block font-mono text-[11px] text-muted">
                                  {member.role === 'owner'
                                    ? 'Pemilik'
                                    : 'Anggota'}{' '}
                                  · {member.user_id.slice(0, 8)}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                ) : null}
              </>
            ) : (
              <section className="mt-5 rounded-3xl border-2 border-dashed border-ink/40 bg-white/60 p-4">
                <p className="text-sm font-semibold leading-relaxed text-muted">
                  Belum ada komunitas. Buat komunitas baru atau gabung dengan
                  kode undangan di bawah.
                </p>
              </section>
            )}

            <section
              aria-labelledby="community-actions-heading"
              className="mt-6 flex flex-col gap-4"
            >
              <h2
                id="community-actions-heading"
                className="font-display text-xl font-bold tracking-tight text-ink"
              >
                {selected ? 'Komunitas lain' : 'Mulai komunitas'}
              </h2>

              <form
                onSubmit={handleCreate}
                noValidate
                className={cardClass}
              >
                <h3 className="font-display text-lg font-bold tracking-tight text-ink">
                  Buat komunitas
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Kamu akan menjadi pemilik komunitas dan bisa mengelola roster
                  pemain.
                </p>
                <label
                  htmlFor="community-create-name"
                  className="mb-1.5 mt-3 block text-sm font-bold text-ink"
                >
                  Nama komunitas
                </label>
                <input
                  id="community-create-name"
                  name="communityName"
                  type="text"
                  autoComplete="organization"
                  maxLength={MAX_COMMUNITY_NAME_LENGTH}
                  placeholder="Kopjan Rumah"
                  value={createName}
                  onChange={(event) => setCreateName(event.target.value)}
                  disabled={creating}
                  aria-invalid={createError ? true : undefined}
                  aria-describedby={
                    createError ? 'community-create-error' : undefined
                  }
                  className={`${inputBaseClass} ${
                    createError ? 'border-card-red' : 'border-ink'
                  }`}
                />
                {createError ? (
                  <FieldError
                    id="community-create-error"
                    message={createError}
                  />
                ) : null}
                <button
                  type="submit"
                  disabled={creating}
                  aria-busy={creating}
                  className={`${primaryButtonClass} mt-3`}
                >
                  {creating ? 'Membuat...' : 'Buat Komunitas'}
                </button>
              </form>

              <form onSubmit={handleJoin} noValidate className={cardClass}>
                <h3 className="font-display text-lg font-bold tracking-tight text-ink">
                  Gabung dengan kode
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Masukkan kode undangan dari pemilik komunitas.
                </p>
                <label
                  htmlFor="community-join-code"
                  className="mb-1.5 mt-3 block text-sm font-bold text-ink"
                >
                  Kode undangan
                </label>
                <input
                  id="community-join-code"
                  name="inviteCode"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={16}
                  placeholder="KOPJAN01"
                  value={joinCode}
                  onChange={(event) =>
                    setJoinCode(event.target.value.toUpperCase())
                  }
                  disabled={joining}
                  aria-invalid={joinError ? true : undefined}
                  aria-describedby={
                    joinError ? 'community-join-error' : undefined
                  }
                  className={`${inputBaseClass} font-mono uppercase tracking-[0.18em] ${
                    joinError ? 'border-card-red' : 'border-ink'
                  }`}
                />
                {joinError ? (
                  <FieldError id="community-join-error" message={joinError} />
                ) : null}
                <button
                  type="submit"
                  disabled={joining}
                  aria-busy={joining}
                  className={`${primaryButtonClass} mt-3`}
                >
                  {joining ? 'Bergabung...' : 'Gabung Komunitas'}
                </button>
              </form>
            </section>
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
