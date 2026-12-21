'use client';

import { playerColor } from './playerColor';

interface StandingsPanelPlayer {
  id: string;
  seat: number;
  display_name: string;
}

interface StandingsPanelProps {
  players: StandingsPanelPlayer[];
  totals: Record<string, number>;
  targetScore: number;
  winnerIds?: string[];
}

function progressPercent(total: number, targetScore: number): number {
  if (targetScore <= 0) return 0;
  const raw = (total / targetScore) * 100;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function StandingsPanel({
  players,
  totals,
  targetScore,
  winnerIds = [],
}: StandingsPanelProps) {
  const sortedPlayers = [...players].sort(
    (a, b) =>
      (totals[b.id] ?? 0) - (totals[a.id] ?? 0) || a.seat - b.seat,
  );
  const winners = new Set(winnerIds);

  if (sortedPlayers.length === 0) return null;

  return (
    <section
      aria-labelledby="standings-heading"
      className="mt-5 px-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2
          id="standings-heading"
          className="font-display text-xl font-bold tracking-tight text-ink"
        >
          Klasemen Total
        </h2>
        <span className="shrink-0 font-mono text-xs font-semibold text-muted">
          Target {targetScore}
        </span>
      </div>

      <ol className="mt-3 flex flex-col gap-2">
        {sortedPlayers.map((player, index) => {
          const total = totals[player.id] ?? 0;
          const color = playerColor(player.seat);
          const pct = progressPercent(total, targetScore);
          const isWinner = winners.has(player.id);

          return (
            <li
              key={player.id}
              className={`min-w-0 rounded-2xl border-2 px-3 py-2.5 shadow-[3px_3px_0_0_#1A1612] ${
                isWinner
                  ? 'border-gold bg-gold/20'
                  : 'border-ink bg-white/85'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper font-mono text-xs font-bold text-ink">
                  {index + 1}
                </span>
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 flex-1 truncate text-sm font-bold text-ink"
                  title={player.display_name}
                >
                  {player.display_name}
                </span>
                <span className="shrink-0 font-mono text-lg font-bold tabular-nums text-ink">
                  {total}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/10"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${color.bar}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
