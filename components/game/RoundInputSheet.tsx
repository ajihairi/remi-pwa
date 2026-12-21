'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { ScoreMode } from '@/lib/scoring/types';
import {
  adjustScoreInput,
  buildRoundPayload,
  type RoundPayloadScore,
  type RoundPlayer,
} from '@/lib/game/rounds';
import { playerColor } from './playerColor';
import { useModalDialog } from './useModalDialog';

interface RoundInputSheetProps {
  players: RoundPlayer[];
  scoreMode: ScoreMode;
  roundNumber: number;
  previousRoundNumber?: number | null;
  previousScores?: Record<string, number>;
  currentTotals?: Record<string, number>;
  saving: boolean;
  serverError: string | null;
  onSubmit: (payload: RoundPayloadScore[]) => void;
  onClose: () => void;
}

const primaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none';

const secondaryButtonClass =
  'inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-white px-4 py-3 text-base font-bold text-ink shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none';

const stepperButtonClass =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-white font-mono text-lg font-bold leading-none text-ink shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none';

export function RoundInputSheet({
  players,
  scoreMode,
  roundNumber,
  previousRoundNumber = null,
  previousScores = {},
  currentTotals = {},
  saving,
  serverError,
  onSubmit,
  onClose,
}: RoundInputSheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [rawInputs, setRawInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(players.map((player) => [player.id, ''])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  useModalDialog(panelRef, onClose, saving, true);

  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);

  function setValue(playerId: string, value: string) {
    setRawInputs((previous) => ({ ...previous, [playerId]: value }));
    setErrors((previous) => {
      if (!previous[playerId]) return previous;
      const next = { ...previous };
      delete next[playerId];
      return next;
    });
    setGeneralError(null);
  }

  function handleStep(player: RoundPlayer, direction: 1 | -1) {
    if (saving) return;
    const current = rawInputs[player.id] ?? '';
    setValue(player.id, adjustScoreInput(current, direction, scoreMode));
  }

  function toggleSign(player: RoundPlayer) {
    if (saving) return;
    const current = (rawInputs[player.id] ?? '').trim();
    if (current === '' || current === '-') {
      setValue(player.id, '');
      return;
    }
    if (current.startsWith('-')) {
      setValue(player.id, current.slice(1));
    } else {
      setValue(player.id, `-${current}`);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const result = buildRoundPayload(sortedPlayers, rawInputs, scoreMode);
    if (!result.ok) {
      setErrors(result.errors);
      setGeneralError(result.generalError);
      const firstInvalid = sortedPlayers.find(
        (player) => result.errors[player.id],
      );
      if (firstInvalid) {
        const input = document.getElementById(
          `round-score-${firstInvalid.id}`,
        );
        if (input instanceof HTMLInputElement) input.focus();
      }
      return;
    }

    setErrors({});
    setGeneralError(null);
    onSubmit(result.payload);
  }

  return (
    <div
      className="remi-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-3 pb-safe"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <style>{`
        @keyframes remi-sheet-rise {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes remi-backdrop-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .remi-sheet-panel {
          animation: remi-sheet-rise 240ms cubic-bezier(0.22, 0.8, 0.3, 1) both;
        }
        .remi-sheet-backdrop {
          animation: remi-backdrop-in 160ms ease-out both;
        }
        @media (prefers-reduced-motion: reduce) {
          .remi-sheet-panel, .remi-sheet-backdrop { animation: none; }
        }
      `}</style>

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="round-sheet-title"
        aria-describedby="round-sheet-desc"
        tabIndex={-1}
        className="remi-sheet-panel max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-2 border-b-0 border-ink bg-paper p-5 pb-6 shadow-[0_-4px_0_0_#1A1612] outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
              Input skor
            </p>
            <h2
              id="round-sheet-title"
              className="mt-1 font-display text-2xl font-bold leading-tight text-ink"
            >
              Round {roundNumber}
            </h2>
            <p
              id="round-sheet-desc"
              className="mt-1.5 text-xs leading-relaxed text-muted"
            >
              {scoreMode === 'step5'
                ? 'Mode kelipatan 5: isi skor kelipatan 5, termasuk 0 dan angka negatif.'
                : 'Mode bebas: isi angka bulat apa saja, termasuk 0 dan angka negatif.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup input round"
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

        {serverError || generalError ? (
          <div
            role="alert"
            className="mb-3 rounded-2xl border-2 border-card-red bg-card-red/10 px-3.5 py-2.5 text-sm font-semibold leading-snug text-ink"
          >
            {serverError ?? generalError}
          </div>
        ) : null}

        <section
          aria-labelledby="sheet-standings-heading"
          className="mb-4 rounded-2xl border-2 border-ink bg-white/75 p-3 shadow-[2px_2px_0_0_#1A1612]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3
              id="sheet-standings-heading"
              className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted"
            >
              Klasemen total saat ini
            </h3>
          </div>
          <ol className="mt-2 flex flex-col gap-1">
            {[...sortedPlayers]
              .sort(
                (a, b) =>
                  (currentTotals[b.id] ?? 0) - (currentTotals[a.id] ?? 0) ||
                  a.seat - b.seat,
              )
              .map((player, index) => {
                const color = playerColor(player.seat);
                return (
                  <li
                    key={player.id}
                    className="flex min-w-0 items-center gap-2 text-xs"
                  >
                    <span className="w-4 shrink-0 text-center font-mono text-[10px] font-bold text-muted">
                      {index + 1}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full border border-ink ${color.dot}`}
                    />
                    <span
                      className="min-w-0 flex-1 truncate font-semibold text-ink"
                      title={player.display_name}
                    >
                      {player.display_name}
                    </span>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink">
                      {currentTotals[player.id] ?? 0}
                    </span>
                  </li>
                );
              })}
          </ol>
        </section>

        <form onSubmit={handleSubmit} noValidate>
          <div className="flex flex-col gap-4">
            {sortedPlayers.map((player) => {
              const inputId = `round-score-${player.id}`;
              const errorId = `round-score-error-${player.id}`;
              const error = errors[player.id];
              const color = playerColor(player.seat);

              return (
                <div key={player.id} className="min-w-0">
                  <label
                    htmlFor={inputId}
                    className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                    />
                    <span className="min-w-0 truncate" title={player.display_name}>
                      {player.display_name}
                    </span>
                    {previousRoundNumber !== null ? (
                      <span className="ml-auto shrink-0 rounded-full border border-ink/30 bg-paper px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-ink">
                        Round {previousRoundNumber}: {previousScores[player.id] ?? 0}
                      </span>
                    ) : (
                      <span className="ml-auto shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                        Kursi {player.seat}
                      </span>
                    )}
                  </label>

                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleStep(player, -1)}
                      disabled={saving}
                      aria-label={`Kurangi skor ${player.display_name}`}
                      className={stepperButtonClass}
                    >
                      <span aria-hidden="true">−</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSign(player)}
                      disabled={saving}
                      aria-label={`Balik tanda skor ${player.display_name}`}
                      className={stepperButtonClass}
                    >
                      <span aria-hidden="true">±</span>
                    </button>
                    <input
                      id={inputId}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      enterKeyHint="done"
                      placeholder="0"
                      value={rawInputs[player.id] ?? ''}
                      disabled={saving}
                      onChange={(event) =>
                        setValue(player.id, event.target.value)
                      }
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? errorId : undefined}
                      className={`min-h-12 min-w-0 flex-1 rounded-xl border-2 bg-white px-3 py-2.5 text-center font-mono text-lg font-semibold text-ink placeholder:text-muted/60 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:bg-paper disabled:opacity-80 ${
                        error ? 'border-card-red' : 'border-ink'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => handleStep(player, 1)}
                      disabled={saving}
                      aria-label={`Tambah skor ${player.display_name}`}
                      className={stepperButtonClass}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  </div>

                  {error ? (
                    <p
                      id={errorId}
                      className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
                    >
                      <span aria-hidden="true" className="mt-0.5 text-card-red">
                        ●
                      </span>
                      <span>{error}</span>
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="submit"
              disabled={saving}
              aria-busy={saving}
              className={primaryButtonClass}
            >
              {saving ? (
                <>
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                  />
                  Menyimpan...
                </>
              ) : (
                'Simpan Round'
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className={secondaryButtonClass}
            >
              Batal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
