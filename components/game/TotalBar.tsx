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
  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const winners = new Set(winnerIds);

  if (sortedPlayers.length === 0) return null;

  return (
    <section
      aria-label="Total skor pemain"
      className="sticky top-0 z-20 border-y-2 border-ink bg-paper/95 px-4 py-2 backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
          Total
        </h2>
        <span className="font-mono text-[10px] font-semibold text-muted">
          Target {targetScore}
        </span>
      </div>
      <div
        className="mt-1.5 grid gap-1.5"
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
              className={`min-w-0 rounded-xl border-2 px-2 py-1.5 ${
                isWinner
                  ? 'border-gold bg-gold/15'
                  : 'border-ink/25 bg-white/80'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                />
                <span
                  className="min-w-0 truncate text-[11px] font-bold leading-tight text-ink"
                  title={player.display_name}
                >
                  {player.display_name}
                </span>
              </div>
              <p
                className="mt-1 font-mono text-base font-bold leading-none tabular-nums text-ink"
                aria-label={`Total ${player.display_name}: ${total} dari target ${targetScore}`}
              >
                {total}
              </p>
              <div
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink/10"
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
