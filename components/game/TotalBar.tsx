'use client';

import { playerColor } from './playerColor';

interface TotalBarPlayer {
  id: string;
  seat: number;
  display_name: string;
}

interface TotalBarProps {
  players: TotalBarPlayer[];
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

export function TotalBar({
  players,
  totals,
  targetScore,
  winnerIds = [],
}: TotalBarProps) {
  const sortedPlayers = [...players].sort(
    (a, b) =>
      (totals[b.id] ?? 0) - (totals[a.id] ?? 0) || a.seat - b.seat,
  );
  const winners = new Set(winnerIds);

  if (sortedPlayers.length === 0) return null;

  return (
    <section
      aria-label="Total skor pemain"
      className="sticky z-20 border-y-2 border-ink bg-paper/95 px-4 py-1.5 backdrop-blur"
      style={{ top: 'calc(env(safe-area-inset-top) + 3.875rem)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[9px] font-bold uppercase tracking-[0.22em] text-muted">
          Total
        </h2>
        <span className="font-mono text-[9px] font-semibold text-muted">
          Target {targetScore}
        </span>
      </div>
      <div
        className="mt-1 grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${sortedPlayers.length}, minmax(0, 1fr))`,
        }}
      >
        {sortedPlayers.map((player) => {
          const total = totals[player.id] ?? 0;
          const color = playerColor(player.seat);
          const pct = progressPercent(total, targetScore);
          const isWinner = winners.has(player.id);

          return (
            <div
              key={player.id}
              className={`min-w-0 rounded-lg border-2 px-1.5 py-1 ${
                isWinner
                  ? 'border-gold bg-gold/15'
                  : 'border-ink/25 bg-white/80'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 truncate text-[10px] font-bold leading-tight text-ink"
                  title={player.display_name}
                >
                  {player.display_name}
                </span>
              </div>
              <p
                className="mt-0.5 font-mono text-sm font-bold leading-none tabular-nums text-ink"
                aria-label={`Total ${player.display_name}: ${total} dari target ${targetScore}`}
              >
                {total}
              </p>
              <div
                aria-hidden="true"
                className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink/10"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${color.bar}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
