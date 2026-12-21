import type {
  FinishResult,
  PeuncitRoundResult,
  PlayerSlot,
  RoundInput,
  ScoreMode,
  ValidationResult,
} from './types';

const INTEGER_PATTERN = /^-?\d+$/;

export const PEUNCIT_THRESHOLD = 100;

/**
 * Applies the Peuncit (overtake reset) rule for one round.
 *
 * A player is eligible to be peuncit only when their previous effective
 * total (after the prior round) was already at least `threshold` (100).
 * They are reset when another player was strictly behind them before the
 * round but is strictly ahead after it (exact ties are not overtaking).
 * All victims reset to 0 simultaneously; the overtaker keeps their score
 * unless they were also overtaken by someone else.
 */
export function applyPeuncitRound(
  previousTotals: Record<number, number>,
  roundScores: Record<number, number>,
  threshold: number = PEUNCIT_THRESHOLD,
): PeuncitRoundResult {
  const seats = Array.from(
    new Set([
      ...Object.keys(previousTotals).map(Number),
      ...Object.keys(roundScores).map(Number),
    ]),
  )
    .filter((seat) => Number.isFinite(seat))
    .sort((a, b) => a - b);

  const candidateTotals: Record<number, number> = {};
  const previousNormalized: Record<number, number> = {};

  for (const seat of seats) {
    const previous = previousTotals[seat] ?? 0;
    previousNormalized[seat] = previous;
    candidateTotals[seat] = previous + (roundScores[seat] ?? 0);
  }

  const resetSeats = seats.filter((seat) => {
    if (previousNormalized[seat] < threshold) return false;

    return seats.some(
      (other) =>
        other !== seat &&
        previousNormalized[other] < previousNormalized[seat] &&
        candidateTotals[other] > candidateTotals[seat],
    );
  });

  const finalTotals: Record<number, number> = {};
  const resetSet = new Set(resetSeats);
  for (const seat of seats) {
    finalTotals[seat] = resetSet.has(seat) ? 0 : candidateTotals[seat];
  }

  return { candidateTotals, resetSeats, finalTotals };
}

export function validateScoreInput(
  raw: string,
  mode: ScoreMode,
): ValidationResult {
  const trimmed = raw.trim();

  if (trimmed === '') {
    return { ok: false, error: 'Score is required' };
  }

  if (!INTEGER_PATTERN.test(trimmed)) {
    return { ok: false, error: 'Score must be a whole number' };
  }

  const value = Number(trimmed);

  if (!Number.isSafeInteger(value)) {
    return { ok: false, error: 'Score is out of range' };
  }

  if (mode === 'step5' && value % 5 !== 0) {
    return { ok: false, error: 'Score must be a multiple of 5' };
  }

  return { ok: true, value };
}

export function isValidTargetScore(n: number): boolean {
  return Number.isInteger(n) && n > 0 && n % 500 === 0;
}

export function calculateTotals(
  players: PlayerSlot[],
  rounds: RoundInput[],
): Record<number, number> {
  const totals: Record<number, number> = {};

  for (const player of players) {
    totals[player.seat] = 0;
  }

  for (const round of rounds) {
    for (const entry of round.scores) {
      totals[entry.seat] = (totals[entry.seat] ?? 0) + entry.score;
    }
  }

  return totals;
}

export function detectFinish(
  totals: Record<number, number>,
  targetScore: number,
): FinishResult {
  const seats = Object.keys(totals).map(Number);

  if (seats.length === 0) {
    return { finished: false, winners: [], isTie: false };
  }

  const highest = Math.max(...seats.map((seat) => totals[seat]));

  if (highest < targetScore) {
    return { finished: false, winners: [], isTie: false };
  }

  const winners = seats
    .filter((seat) => totals[seat] === highest)
    .sort((a, b) => a - b);

  return {
    finished: true,
    winners,
    isTie: winners.length > 1,
  };
}

export function getNextRoundNumber(rounds: RoundInput[]): number {
  if (rounds.length === 0) {
    return 1;
  }

  return Math.max(...rounds.map((round) => round.roundNumber)) + 1;
}
