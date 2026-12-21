import type {
  FinishResult,
  PlayerSlot,
  RoundInput,
  ScoreMode,
  ValidationResult,
} from './types';

const INTEGER_PATTERN = /^-?\d+$/;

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
