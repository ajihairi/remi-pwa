'use client';

import { useState, type FormEvent } from 'react';
import {
  validateRosterName,
  type CommunityMember,
  type CommunityPlayer,
} from '@/lib/community/service';
import { LinkMemberSheet } from './LinkMemberSheet';

interface RosterListProps {
  roster: CommunityPlayer[];
  members: CommunityMember[];
  isOwner: boolean;
  currentUserId: string | null;
  onAdd: (displayName: string) => Promise<void>;
  onRename: (rosterId: string, displayName: string) => Promise<void>;
  onRemove: (rosterId: string) => Promise<void>;
  onLink: (rosterId: string, userId: string) => Promise<void>;
  onClaim: (rosterId: string) => Promise<void>;
}

const inputBaseClass =
  'min-h-12 w-full rounded-xl border-2 bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70';

const primaryButtonClass =
  'inline-flex min-h-12 items-center justify-center rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[3px_3px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[2px_2px_0_0_#1A1612] motion-reduce:transition-none';

const dangerButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-card-red px-3.5 py-2 text-sm font-bold text-white shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[2px_2px_0_0_#1A1612] motion-reduce:transition-none';

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Terjadi kesalahan. Coba lagi.';
}

export function RosterList({
  roster,
  members,
  isOwner,
  currentUserId,
  onAdd,
  onRename,
  onRemove,
  onLink,
  onClaim,
}: RosterListProps) {
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [rowError, setRowError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const [linkingPlayer, setLinkingPlayer] = useState<CommunityPlayer | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  const existingNames = roster.map((player) => player.display_name);

  function memberLabel(userId: string): string {
    const member = members.find((item) => item.user_id === userId);
    return member ? member.display_name : 'anggota komunitas';
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;

    setAddError(null);
    setRowError(null);

    const validation = validateRosterName(existingNames, newName);
    if (!validation.ok) {
      setAddError(validation.error ?? 'Nama pemain tidak valid.');
      return;
    }

    setAdding(true);
    try {
      await onAdd(newName.trim());
      setNewName('');
    } catch (error) {
      setAddError(errorMessage(error));
    } finally {
      setAdding(false);
    }
  }

  function startEdit(player: CommunityPlayer) {
    setEditingId(player.id);
    setEditName(player.display_name);
    setEditError(null);
    setRowError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName('');
    setEditError(null);
  }

  async function handleRename(
    event: FormEvent<HTMLFormElement>,
    player: CommunityPlayer,
  ) {
    event.preventDefault();
    if (savingEdit) return;

    setEditError(null);
    const others = roster
      .filter((item) => item.id !== player.id)
      .map((item) => item.display_name);
    const validation = validateRosterName(others, editName);
    if (!validation.ok) {
      setEditError(validation.error ?? 'Nama pemain tidak valid.');
      return;
    }

    setSavingEdit(true);
    try {
      await onRename(player.id, editName.trim());
      setEditingId(null);
      setEditName('');
    } catch (error) {
      setEditError(errorMessage(error));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRemove(player: CommunityPlayer) {
    if (removingId) return;
    setRowError(null);

    const confirmed = window.confirm(
      `Hapus ${player.display_name} dari roster komunitas?`,
    );
    if (!confirmed) return;

    setRemovingId(player.id);
    try {
      await onRemove(player.id);
      if (editingId === player.id) cancelEdit();
    } catch (error) {
      setRowError(errorMessage(error));
    } finally {
      setRemovingId(null);
    }
  }

  async function handleClaim(player: CommunityPlayer) {
    if (claimingId) return;
    setRowError(null);
    setClaimingId(player.id);
    try {
      await onClaim(player.id);
    } catch (error) {
      setRowError(errorMessage(error));
    } finally {
      setClaimingId(null);
    }
  }

  function openLinkSheet(player: CommunityPlayer) {
    setLinkError(null);
    setRowError(null);
    setLinkingPlayer(player);
  }

  async function handleConfirmLink(userId: string) {
    if (!linkingPlayer || linking) return;
    const player = linkingPlayer;
    setLinking(true);
    setLinkError(null);
    try {
      await onLink(player.id, userId);
      setLinkingPlayer(null);
    } catch (error) {
      setLinkError(errorMessage(error));
    } finally {
      setLinking(false);
    }
  }

  const busyRow = Boolean(removingId || claimingId);

  return (
    <section
      aria-labelledby="roster-heading"
      className="mt-5 rounded-3xl border-2 border-ink bg-white/70 p-4 shadow-[4px_4px_0_0_#1A1612]"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="roster-heading"
          className="font-display text-xl font-bold tracking-tight text-ink"
        >
          Roster pemain
        </h2>
        <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 font-mono text-xs font-bold text-ink">
          {roster.length}
        </span>
      </div>

      {!isOwner ? (
        <p className="mt-2 rounded-2xl border-2 border-dashed border-ink/40 bg-paper px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-muted">
          Hanya pemilik komunitas yang dapat menambah atau mengubah roster. Kamu
          tetap bisa mengklaim pemain roster yang belum tertaut.
        </p>
      ) : null}

      {isOwner ? (
        <form onSubmit={handleAdd} noValidate className="mt-4">
          <label
            htmlFor="roster-add-name"
            className="mb-1.5 block text-sm font-bold text-ink"
          >
            Tambah pemain
          </label>
          <div className="flex flex-col gap-2">
            <input
              id="roster-add-name"
              name="rosterName"
              type="text"
              autoComplete="off"
              maxLength={40}
              placeholder="Nama pemain"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              disabled={adding}
              aria-invalid={addError ? true : undefined}
              aria-describedby={addError ? 'roster-add-error' : undefined}
              className={`${inputBaseClass} ${
                addError ? 'border-card-red' : 'border-ink'
              }`}
            />
            <button
              type="submit"
              disabled={adding}
              aria-busy={adding}
              className={primaryButtonClass}
            >
              {adding ? 'Menambahkan...' : 'Tambah ke Roster'}
            </button>
          </div>
          {addError ? (
            <p
              id="roster-add-error"
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
            >
              <span aria-hidden="true" className="mt-0.5 text-card-red">
                ●
              </span>
              <span>{addError}</span>
            </p>
          ) : null}
        </form>
      ) : null}

      {rowError ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
        >
          {rowError}
        </div>
      ) : null}

      {roster.length === 0 ? (
        <p className="mt-4 rounded-2xl border-2 border-dashed border-ink/40 bg-paper px-3.5 py-4 text-sm font-semibold leading-relaxed text-muted">
          Roster masih kosong. Tambahkan nama pemain untuk mulai mencatat skor
          komunitas.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {roster.map((player) => {
            const isEditing = editingId === player.id;
            const isMine = player.user_id !== null && player.user_id === currentUserId;
            const linkedLabel = isMine
              ? 'Akun kamu'
              : player.user_id
                ? `Tertaut ke ${memberLabel(player.user_id)}`
                : 'Belum tertaut ke akun';

            return (
              <li
                key={player.id}
                className="rounded-2xl border-2 border-ink bg-white p-3.5 shadow-[3px_3px_0_0_#1A1612]"
              >
                {isEditing ? (
                  <form
                    onSubmit={(event) => handleRename(event, player)}
                    noValidate
                  >
                    <label
                      htmlFor={`roster-edit-${player.id}`}
                      className="mb-1.5 block text-sm font-bold text-ink"
                    >
                      Ganti nama pemain
                    </label>
                    <input
                      id={`roster-edit-${player.id}`}
                      type="text"
                      autoComplete="off"
                      maxLength={40}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      disabled={savingEdit}
                      aria-invalid={editError ? true : undefined}
                      aria-describedby={
                        editError ? `roster-edit-error-${player.id}` : undefined
                      }
                      className={`${inputBaseClass} ${
                        editError ? 'border-card-red' : 'border-ink'
                      }`}
                    />
                    {editError ? (
                      <p
                        id={`roster-edit-error-${player.id}`}
                        role="alert"
                        className="mt-1.5 text-sm font-semibold leading-snug text-card-red"
                      >
                        {editError}
                      </p>
                    ) : null}
                    <div className="mt-3 flex gap-2">
                      <button
                        type="submit"
                        disabled={savingEdit}
                        aria-busy={savingEdit}
                        className={`${primaryButtonClass} flex-1`}
                      >
                        {savingEdit ? 'Menyimpan...' : 'Simpan'}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={savingEdit}
                        className={`${secondaryButtonClass} flex-1`}
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-base font-bold leading-snug text-ink">
                          {player.display_name}
                        </p>
                        <p
                          className={`mt-1 break-words text-xs font-semibold ${
                            isMine ? 'text-felt' : 'text-muted'
                          }`}
                        >
                          {linkedLabel}
                        </p>
                      </div>
                      {isMine ? (
                        <span className="shrink-0 rounded-full border-2 border-ink bg-felt px-2.5 py-0.5 font-mono text-[11px] font-bold text-paper">
                          Kamu
                        </span>
                      ) : player.user_id ? (
                        <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                          Tertaut
                        </span>
                      ) : null}
                    </div>

                    {!player.user_id || isOwner ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {!player.user_id && currentUserId ? (
                          <button
                            type="button"
                            onClick={() => handleClaim(player)}
                            disabled={busyRow}
                            aria-busy={claimingId === player.id}
                            className={primaryButtonClass}
                          >
                            {claimingId === player.id
                              ? 'Mengklaim...'
                              : 'Ini saya'}
                          </button>
                        ) : null}
                        {isOwner && !player.user_id ? (
                          <button
                            type="button"
                            onClick={() => openLinkSheet(player)}
                            disabled={busyRow}
                            className={secondaryButtonClass}
                          >
                            Tautkan ke anggota
                          </button>
                        ) : null}
                        {isOwner ? (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(player)}
                              disabled={busyRow}
                              className={secondaryButtonClass}
                            >
                              Ganti nama
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemove(player)}
                              disabled={busyRow}
                              aria-busy={removingId === player.id}
                              className={dangerButtonClass}
                            >
                              {removingId === player.id ? 'Menghapus...' : 'Hapus'}
                            </button>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {linkingPlayer ? (
        <LinkMemberSheet
          player={linkingPlayer}
          members={members}
          busy={linking}
          error={linkError}
          onClose={() => {
            if (linking) return;
            setLinkingPlayer(null);
            setLinkError(null);
          }}
          onConfirm={handleConfirmLink}
        />
      ) : null}
    </section>
  );
}
