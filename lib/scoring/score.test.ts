import { describe, it, expect } from 'vitest';
import {
  PEUNCIT_THRESHOLD,
  applyPeuncitRound,
  validateScoreInput,
  isValidTargetScore,
  calculateTotals,
  detectFinish,
  getNextRoundNumber,
} from './score';
import type { PlayerSlot, RoundInput } from './types';

describe('validateScoreInput', () => {
  describe('free mode', () => {
    it('accepts "120"', () => {
      expect(validateScoreInput('120', 'free')).toEqual({ ok: true, value: 120 });
    });

    it('accepts "-5"', () => {
      expect(validateScoreInput('-5', 'free')).toEqual({ ok: true, value: -5 });
    });

    it('accepts "0"', () => {
      expect(validateScoreInput('0', 'free')).toEqual({ ok: true, value: 0 });
    });

    it('rejects ""', () => {
      const result = validateScoreInput('', 'free');
      expect(result.ok).toBe(false);
    });

    it('rejects "3.5"', () => {
      const result = validateScoreInput('3.5', 'free');
      expect(result.ok).toBe(false);
    });

    it('rejects "abc"', () => {
      const result = validateScoreInput('abc', 'free');
      expect(result.ok).toBe(false);
    });

    it('trims surrounding whitespace', () => {
      expect(validateScoreInput('  25  ', 'free')).toEqual({ ok: true, value: 25 });
    });
  });

  describe('step5 mode', () => {
    it('accepts "0"', () => {
      expect(validateScoreInput('0', 'step5')).toEqual({ ok: true, value: 0 });
    });

    it('accepts "5"', () => {
      expect(validateScoreInput('5', 'step5')).toEqual({ ok: true, value: 5 });
    });

    it('accepts "-10"', () => {
      expect(validateScoreInput('-10', 'step5')).toEqual({ ok: true, value: -10 });
    });

    it('accepts "120"', () => {
      expect(validateScoreInput('120', 'step5')).toEqual({ ok: true, value: 120 });
    });

    it('rejects "12"', () => {
      const result = validateScoreInput('12', 'step5');
      expect(result.ok).toBe(false);
    });

    it('rejects "3"', () => {
      const result = validateScoreInput('3', 'step5');
      expect(result.ok).toBe(false);
    });

    it('rejects "5.5"', () => {
      const result = validateScoreInput('5.5', 'step5');
      expect(result.ok).toBe(false);
    });

    it('rejects ""', () => {
      const result = validateScoreInput('', 'step5');
      expect(result.ok).toBe(false);
    });
  });
});

describe('isValidTargetScore', () => {
  it('accepts 500, 1000, 1500', () => {
    expect(isValidTargetScore(500)).toBe(true);
    expect(isValidTargetScore(1000)).toBe(true);
    expect(isValidTargetScore(1500)).toBe(true);
  });

  it('rejects 0, -500, 750, 500.5', () => {
    expect(isValidTargetScore(0)).toBe(false);
    expect(isValidTargetScore(-500)).toBe(false);
    expect(isValidTargetScore(750)).toBe(false);
    expect(isValidTargetScore(500.5)).toBe(false);
  });
});

const players: PlayerSlot[] = [
  { seat: 1, displayName: 'Alice' },
  { seat: 2, displayName: 'Bob' },
  { seat: 3, displayName: 'Cara' },
  { seat: 4, displayName: 'Dan' },
];

describe('calculateTotals', () => {
  it('returns zero totals for every player when there are no rounds', () => {
    expect(calculateTotals(players, [])).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0 });
  });

  it('sums scores per seat across rounds', () => {
    const rounds: RoundInput[] = [
      { roundNumber: 1, scores: [{ seat: 1, score: 10 }, { seat: 2, score: 20 }] },
      { roundNumber: 2, scores: [{ seat: 1, score: -5 }, { seat: 2, score: 30 }] },
    ];
    expect(calculateTotals(players, rounds)).toEqual({ 1: 5, 2: 50, 3: 0, 4: 0 });
  });

  it('allows negative round scores in totals', () => {
    const rounds: RoundInput[] = [
      { roundNumber: 1, scores: [{ seat: 1, score: -25 }, { seat: 2, score: 5 }] },
    ];
    expect(calculateTotals(players, rounds)).toEqual({ 1: -25, 2: 5, 3: 0, 4: 0 });
  });
});

describe('detectFinish', () => {
  it('not finished when all totals below target', () => {
    expect(detectFinish({ 1: 300, 2: 250 }, 500)).toEqual({
      finished: false,
      winners: [],
      isTie: false,
    });
  });

  it('single winner at or over target with highest total', () => {
    expect(detectFinish({ 1: 520, 2: 480, 3: 600, 4: 100 }, 500)).toEqual({
      finished: true,
      winners: [3],
      isTie: false,
    });
  });

  it('single winner exactly at target', () => {
    expect(detectFinish({ 1: 500, 2: 400 }, 500)).toEqual({
      finished: true,
      winners: [1],
      isTie: false,
    });
  });

  it('supports up to 4 seats and picks highest', () => {
    expect(detectFinish({ 1: 100, 2: 700, 3: 300, 4: 550 }, 500)).toEqual({
      finished: true,
      winners: [2],
      isTie: false,
    });
  });

  it('tie returns all top-seat winners with isTie true', () => {
    expect(detectFinish({ 1: 600, 2: 600, 3: 550, 4: 100 }, 500)).toEqual({
      finished: true,
      winners: [1, 2],
      isTie: true,
    });
  });

  it('tie at highest total when another seat merely meets target', () => {
    expect(detectFinish({ 1: 500, 2: 700, 3: 700 }, 500)).toEqual({
      finished: true,
      winners: [2, 3],
      isTie: true,
    });
  });

  it('not finished for empty totals', () => {
    expect(detectFinish({}, 500)).toEqual({
      finished: false,
      winners: [],
      isTie: false,
    });
  });
});

describe('applyPeuncitRound', () => {
  it('uses threshold 100', () => {
    expect(PEUNCIT_THRESHOLD).toBe(100);
  });

  it('resets overtaken players at or above 100 (A=170, B=210 by D=250)', () => {
    const result = applyPeuncitRound(
      { 1: 50, 2: 10, 3: 20, 4: 0 },
      { 1: 120, 2: 200, 3: 30, 4: 250 },
    );
    expect(result.candidateTotals).toEqual({ 1: 170, 2: 210, 3: 50, 4: 250 });
    expect(result.resetSeats).toEqual([1, 2]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 0, 3: 50, 4: 250 });
  });

  it('treats exactly 100 as eligible for peuncit', () => {
    const result = applyPeuncitRound(
      { 1: 50, 2: 10 },
      { 1: 50, 2: 100 },
    );
    expect(result.candidateTotals).toEqual({ 1: 100, 2: 110 });
    expect(result.resetSeats).toEqual([1]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 110 });
  });

  it('does not peuncit below 100 even if overtaken', () => {
    const result = applyPeuncitRound(
      { 1: 60, 2: 10 },
      { 1: 30, 2: 100 },
    );
    expect(result.candidateTotals).toEqual({ 1: 90, 2: 110 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 90, 2: 110 });
  });

  it('does not peuncit on an exact tie (200 vs 200)', () => {
    const result = applyPeuncitRound(
      { 1: 100, 2: 50 },
      { 1: 100, 2: 150 },
    );
    expect(result.candidateTotals).toEqual({ 1: 200, 2: 200 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 200, 2: 200 });
  });

  it('requires the overtaker to have been strictly behind before the round', () => {
    const result = applyPeuncitRound(
      { 1: 50, 2: 50 },
      { 1: 100, 2: 200 },
    );
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 150, 2: 250 });
  });

  it('resets multiple victims simultaneously when a low player overtakes them', () => {
    const result = applyPeuncitRound(
      { 1: 150, 2: 160, 3: 50, 4: 180 },
      { 1: 10, 2: 10, 3: 300, 4: 10 },
    );
    // Candidate: A160 B170 C350 D190. Before: D180 > B160 > A150 > C50.
    // C overtakes D, B, A; A, B, D all end >=100 and below C -> reset.
    expect(result.candidateTotals).toEqual({ 1: 160, 2: 170, 3: 350, 4: 190 });
    expect(result.resetSeats).toEqual([1, 2, 4]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 0, 3: 350, 4: 0 });
  });

  it('does not reset players who remain ahead of everyone', () => {
    const result = applyPeuncitRound(
      { 1: 200, 2: 150, 3: 50 },
      { 1: 10, 2: 10, 3: 20 },
    );
    expect(result.candidateTotals).toEqual({ 1: 210, 2: 160, 3: 70 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 210, 2: 160, 3: 70 });
  });

  it('matches the B-overtaken-by-A example (B=80 -> +25=105 reset by A 75 -> +50=125)', () => {
    // Round 1 standings: B80, A75, C50, D50.
    // Round 2 scores: A+50, B+25, C-25, D-40 -> candidates A125, B105, C25, D10.
    // A overtakes B; B is >=100 and was ahead before -> B resets to 0.
    const result = applyPeuncitRound(
      { 1: 75, 2: 80, 3: 50, 4: 50 },
      { 1: 50, 2: 25, 3: -25, 4: -40 },
    );
    expect(result.candidateTotals).toEqual({ 1: 125, 2: 105, 3: 25, 4: 10 });
    expect(result.resetSeats).toEqual([2]);
    expect(result.finalTotals).toEqual({ 1: 125, 2: 0, 3: 25, 4: 10 });
  });

  it('resets B and C when D jumps from 20 to 220 and overtakes them (R1 B25 C25 D20 A15)', () => {
    // Round 1: A15, B25, C25, D20. Round 2 additions: A86, B90, C100, D200.
    // Candidates: A101, B115, C125, D220. D was behind B/C before and is ahead
    // after -> B and C reset. D was already ahead of A before -> A not reset.
    const result = applyPeuncitRound(
      { 1: 15, 2: 25, 3: 25, 4: 20 },
      { 1: 86, 2: 90, 3: 100, 4: 200 },
    );
    expect(result.candidateTotals).toEqual({ 1: 101, 2: 115, 3: 125, 4: 220 });
    expect(result.resetSeats).toEqual([2, 3]);
    expect(result.finalTotals).toEqual({ 1: 101, 2: 0, 3: 0, 4: 220 });
  });

  it('skips peuncit when no one reaches threshold', () => {
    const result = applyPeuncitRound(
      { 1: 40, 2: 10 },
      { 1: 10, 2: 40 },
    );
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 50, 2: 50 });
  });
});

describe('getNextRoundNumber', () => {
  it('returns 1 for empty rounds', () => {
    expect(getNextRoundNumber([])).toBe(1);
  });

  it('returns max round number + 1', () => {
    const rounds: RoundInput[] = [
      { roundNumber: 1, scores: [] },
      { roundNumber: 3, scores: [] },
      { roundNumber: 2, scores: [] },
    ];
    expect(getNextRoundNumber(rounds)).toBe(4);
  });
});
