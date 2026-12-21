'use client';

import type {
  GamePlayer,
  Round,
  RoundReset,
  RoundScore,
} from '@/lib/game/queries';
import { calculateStandingsByRound } from '@/lib/game/rounds';
import { playerColor } from './playerColor';

interface RoundListProps {
  players: GamePlayer[];
  rounds: Round[];
  scores: RoundScore[];
  resets?: RoundReset[];
}

export function RoundList({
  players,
  rounds,
  scores,
  resets = [],
}: RoundListProps) {
  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const sortedRounds = [...rounds].sort(
    (a, b) => a.round_number - b.round_number,
  );

  const scoreMap = new Map<string, Map<string, number>>();
  for (const entry of scores) {
    let perRound = scoreMap.get(entry.round_id);
    if (!perRound) {
      perRound = new Map<string, number>();
      scoreMap.set(entry.round_id, perRound);
    }
    perRound.set(entry.game_player_id, entry.score);
  }

  const resetByRound = new Map<string, Set<string>>();
  for (const reset of resets) {
    let perRound = resetByRound.get(reset.round_id);
    if (!perRound) {
      perRound = new Set<string>();
      resetByRound.set(reset.round_id, perRound);
    }
    perRound.add(reset.game_player_id);
  }

  const standingsByRound = calculateStandingsByRound(
    sortedPlayers,
    sortedRounds,
    scores,
    resets,
  );
  const playerById = new Map(sortedPlayers.map((player) => [player.id, player]));

  const latestRoundId = sortedRounds.length
    ? sortedRounds[sortedRounds.length - 1].id
    : null;

  return (
    <section aria-labelledby="rounds-heading" className="mt-5 px-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2
          id="rounds-heading"
          className="font-display text-xl font-bold tracking-tight text-ink"
        >
          Riwayat Round
        </h2>
        <span className="shrink-0 font-mono text-xs font-semibold text-muted">
          {sortedRounds.length} round
        </span>
      </div>

      {sortedRounds.length === 0 ? (
        <div className="mt-3 rounded-3xl border-2 border-dashed border-ink/40 bg-white/60 px-4 py-8 text-center">
          <p className="font-display text-lg font-bold text-ink">
            Belum ada round
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Tekan tombol + Round untuk mencatat skor putaran pertama.
          </p>
        </div>
      ) : (
        <ol className="mt-3 flex flex-col gap-3">
          {sortedRounds.map((round) => {
            const perPlayer = scoreMap.get(round.id);
            const roundResets = resetByRound.get(round.id);
            const orderedPlayers = (
              standingsByRound.get(round.id)?.orderedPlayerIds ?? []
            )
              .map((id) => playerById.get(id))
              .filter((player): player is GamePlayer => Boolean(player));

            return (
              <li
                key={round.id}
                className="min-w-0 rounded-2xl border-2 border-ink bg-white/80 p-3 shadow-[3px_3px_0_0_#1A1612]"
              >
                <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-ink/15 pb-2">
                  <h3 className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-muted">
                    Round {round.round_number}
                  </h3>
                  {round.id === latestRoundId ? (
                    <span className="shrink-0 rounded-full border border-ink bg-paper px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-ink">
                      Terakhir
                    </span>
                  ) : null}
                </div>

                <ul className="mt-2 flex flex-col gap-1.5">
                  {orderedPlayers.map((player, index) => {
                    const value = perPlayer?.get(player.id);
                    const color = playerColor(player.seat);
                    const wasPeuncit = Boolean(roundResets?.has(player.id));

                    return (
                      <li
                        key={player.id}
                        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
                      >
                        <span className="w-4 shrink-0 text-center font-mono text-[10px] font-bold text-muted">
                          {index + 1}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`h-2.5 w-2.5 shrink-0 rounded-full border border-ink ${color.dot}`}
                        />
                        <span
                          className="min-w-0 flex-1 truncate text-sm font-semibold text-ink"
                          title={player.display_name}
                        >
                          {player.display_name}
                        </span>
                        {wasPeuncit ? (
                          <span className="shrink-0 rounded-full border border-card-red bg-card-red/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-ink">
                            Peuncit → 0
                          </span>
                        ) : null}
                        <span
                          className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                            wasPeuncit
                              ? 'text-muted line-through'
                              : 'text-ink'
                          }`}
                        >
                          {value === undefined ? '–' : value}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
