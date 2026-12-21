'use client';

import { useRef } from 'react';
import { playerColor } from './playerColor';
import { useModalDialog } from './useModalDialog';

interface TieLeader {
  id: string;
  seat: number;
  display_name: string;
  total: number;
}

interface TieDialogProps {
  leaders: TieLeader[];
  busy: boolean;
  error: string | null;
  onFinishShared: () => void;
  onExtraRound: () => void;
  onClose: () => void;
}

export function TieDialog({
  leaders,
  busy,
  error,
  onFinishShared,
  onExtraRound,
  onClose,
}: TieDialogProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useModalDialog(panelRef, onClose, busy, false);

  const sortedLeaders = [...leaders].sort((a, b) => a.seat - b.seat);

  return (
    <div
      className="remi-tie-backdrop fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-3 pb-safe"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <style>{`
        @keyframes remi-tie-rise {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes remi-tie-backdrop-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .remi-tie-panel {
          animation: remi-tie-rise 240ms cubic-bezier(0.22, 0.8, 0.3, 1) both;
        }
        .remi-tie-backdrop {
          animation: remi-tie-backdrop-in 160ms ease-out both;
        }
        @media (prefers-reduced-motion: reduce) {
          .remi-tie-panel, .remi-tie-backdrop { animation: none; }
        }
      `}</style>

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tie-dialog-title"
        aria-describedby="tie-dialog-desc"
        tabIndex={-1}
        className="remi-tie-panel max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-2 border-b-0 border-ink bg-paper p-5 pb-6 shadow-[0_-4px_0_0_#1A1612] outline-none"
      >
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">
          Skor seri
        </p>
        <h2
          id="tie-dialog-title"
          className="mt-1 font-display text-2xl font-bold leading-tight text-ink"
        >
          Skor seri di puncak
        </h2>
        <p
          id="tie-dialog-desc"
          className="mt-1.5 text-sm leading-relaxed text-muted"
        >
          Beberapa pemain mencapai skor tertinggi yang sama. Pilih selesai
          sebagai menang bersama atau lanjut satu round tambahan.
        </p>

        <div
          aria-hidden="true"
          className="my-4 h-2 w-full rounded-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, var(--gold) 0 7px, transparent 7px 14px)',
          }}
        />

        <ul className="flex flex-col gap-2">
          {sortedLeaders.map((leader) => {
            const color = playerColor(leader.seat);
            return (
              <li
                key={leader.id}
                className="flex min-w-0 items-center gap-2 rounded-2xl border-2 border-ink bg-white/80 px-3 py-2.5 shadow-[2px_2px_0_0_#1A1612]"
              >
                <span
                  aria-hidden="true"
                  className={`h-3 w-3 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 flex-1 truncate text-sm font-bold text-ink"
                  title={leader.display_name}
                >
                  {leader.display_name}
                </span>
                <span className="shrink-0 font-mono text-base font-bold tabular-nums text-ink">
                  {leader.total}
                </span>
              </li>
            );
          })}
        </ul>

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
            onClick={onFinishShared}
            disabled={busy}
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-felt px-4 py-3 text-base font-bold text-paper shadow-[4px_4px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-[4px_4px_0_0_#1A1612] motion-reduce:transition-none"
          >
            {busy ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none"
                />
                Menyelesaikan...
              </>
            ) : (
              'Selesai (shared win)'
            )}
          </button>
          <button
            type="button"
            onClick={onExtraRound}
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-white px-4 py-3 text-base font-bold text-ink shadow-[3px_3px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            Lanjut 1 round extra
          </button>
        </div>
      </div>
    </div>
  );
}
