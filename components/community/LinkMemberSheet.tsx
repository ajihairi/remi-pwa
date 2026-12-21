'use client';

import { useEffect, useRef, useState } from 'react';
import type { CommunityMember, CommunityPlayer } from '@/lib/community/service';

interface LinkMemberSheetProps {
  player: CommunityPlayer;
  members: CommunityMember[];
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (userId: string) => void;
}

export function LinkMemberSheet({
  player,
  members,
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: LinkMemberSheetProps) {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  onCloseRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busyRef.current) {
        onCloseRef.current();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    panelRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const selectedMember = members.find((m) => m.user_id === selectedUserId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-3 pb-safe"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-member-title"
        aria-describedby="link-member-desc"
        tabIndex={-1}
        className="mb-0 w-full max-w-md rounded-t-3xl border-2 border-b-0 border-ink bg-paper p-5 pb-6 shadow-[0_-4px_0_0_#1A1612] outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
              Tautkan roster
            </p>
            <h2
              id="link-member-title"
              className="mt-1 break-words font-display text-2xl font-bold leading-tight text-ink"
            >
              {player.display_name}
            </h2>
            <p id="link-member-desc" className="mt-1.5 text-xs leading-relaxed text-muted">
              Pilih anggota komunitas yang akan ditautkan ke pemain roster ini.
              Hanya anggota yang sudah bergabung yang bisa dipilih.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Tutup"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-white text-xl font-bold leading-none text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div
          aria-hidden="true"
          className="my-4 h-2 w-full rounded-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, var(--card-red) 0 7px, transparent 7px 14px)',
          }}
        />

        {error ? (
          <div
            role="alert"
            className="mb-3 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
          >
            {error}
          </div>
        ) : null}

        {members.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 bg-white/60 px-3.5 py-4 text-sm font-semibold text-muted">
            Belum ada anggota komunitas. Bagikan kode undangan agar anggota bisa
            bergabung lebih dulu.
          </p>
        ) : (
          <div
            role="group"
            aria-label="Anggota komunitas"
            className="flex max-h-[45dvh] flex-col gap-2 overflow-y-auto pr-0.5"
          >
            {members.map((member) => {
              const checked = selectedUserId === member.user_id;
              return (
                <button
                  key={member.user_id}
                  type="button"
                  aria-pressed={checked}
                  disabled={busy}
                  onClick={() => setSelectedUserId(member.user_id)}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2.5 text-left transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-70 motion-reduce:transition-none ${
                    checked
                      ? 'border-ink bg-felt text-paper shadow-none'
                      : 'border-ink bg-white text-ink shadow-[2px_2px_0_0_#1A1612]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-base font-bold ${
                      checked ? 'bg-gold text-ink' : 'bg-paper text-ink'
                    }`}
                  >
                    {member.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold">
                      {member.display_name}
                    </span>
                    <span
                      className={`mt-0.5 block font-mono text-[11px] ${
                        checked ? 'text-paper/75' : 'text-muted'
                      }`}
                    >
                      {member.role === 'owner' ? 'Pemilik' : 'Anggota'} ·{' '}
                      {member.user_id.slice(0, 8)}
                    </span>
                  </span>
                  {checked ? (
                    <span aria-hidden="true" className="shrink-0 text-lg font-bold">
                      ✓
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={!selectedMember || busy}
            aria-busy={busy}
            onClick={() => {
              if (selectedMember) onConfirm(selectedMember.user_id);
            }}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none"
          >
            {busy
              ? 'Menautkan...'
              : selectedMember
                ? `Tautkan ke ${selectedMember.display_name}`
                : 'Pilih anggota'}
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
