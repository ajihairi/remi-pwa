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

  it('does not peuncit players who were below 100 before the round even if they cross 100 now', () => {
    // A=170, B=210 are overtaken by D=250 but both were below 100 before R2.
    const result = applyPeuncitRound(
      { 1: 50, 2: 10, 3: 20, 4: 0 },
      { 1: 120, 2: 200, 3: 30, 4: 250 },
    );
    expect(result.candidateTotals).toEqual({ 1: 170, 2: 210, 3: 50, 4: 250 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 170, 2: 210, 3: 50, 4: 250 });
  });

  it('treats exactly 100 from the previous round as eligible for peuncit', () => {
    const result = applyPeuncitRound(
      { 1: 100, 2: 50 },
      { 1: 0, 2: 100 },
    );
    expect(result.candidateTotals).toEqual({ 1: 100, 2: 150 });
    expect(result.resetSeats).toEqual([1]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 150 });
  });

  it('does not peuncit a player below 100 from the previous round even if overtaken and above 100 now', () => {
    // The earlier B=80 -> 105 example: B was below 100 before R2, so safe.
    const result = applyPeuncitRound(
      { 1: 75, 2: 80, 3: 50, 4: 50 },
      { 1: 50, 2: 25, 3: -25, 4: -40 },
    );
    expect(result.candidateTotals).toEqual({ 1: 125, 2: 105, 3: 25, 4: 10 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 125, 2: 105, 3: 25, 4: 10 });
  });

  it('does not peuncit below 100 previous total even if overtaken', () => {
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
      { 1: 100, 2: 100 },
      { 1: 0, 2: 100 },
    );
    expect(result.candidateTotals).toEqual({ 1: 100, 2: 200 });
    expect(result.resetSeats).toEqual([]);
    expect(result.finalTotals).toEqual({ 1: 100, 2: 200 });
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

  it('resets A and D (both >=100 before R2) but not B (85 before R2) in the screenshot scenario', () => {
    // Round 1: D110, A105, B85, C-40.
    // Round 2 additions: A20, B20, C225, D35.
    // Candidates: A125, B105, C185, D145. C overtakes A, B, D.
    // Only A (105) and D (110) were >=100 before the round -> reset A and D.
    const result = applyPeuncitRound(
      { 1: 105, 2: 85, 3: -40, 4: 110 },
      { 1: 20, 2: 20, 3: 225, 4: 35 },
    );
    expect(result.candidateTotals).toEqual({ 1: 125, 2: 105, 3: 185, 4: 145 });
    expect(result.resetSeats).toEqual([1, 4]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 105, 3: 185, 4: 0 });
  });

  it('can peuncit a previously >=100 player even when their current candidate falls below 100', () => {
    const result = applyPeuncitRound(
      { 1: 120, 2: 80 },
      { 1: -50, 2: 40 },
    );
    expect(result.candidateTotals).toEqual({ 1: 70, 2: 120 });
    expect(result.resetSeats).toEqual([1]);
    expect(result.finalTotals).toEqual({ 1: 0, 2: 120 });
  });

  it('resets B and C from round 3 onwards when D overtakes players already >=100 (R1 B25 C25 D20 A15 not eligible yet)', () => {
    // R1: A15 B25 C25 D20. R2 additions A86 B90 C100 D200 -> candidates A101 B115 C125 D220.
    // Nobody was >=100 before R2, so no peuncit yet.
    const r2 = applyPeuncitRound(
      { 1: 15, 2: 25, 3: 25, 4: 20 },
      { 1: 86, 2: 90, 3: 100, 4: 200 },
    );
    expect(r2.resetSeats).toEqual([]);
    expect(r2.finalTotals).toEqual({ 1: 101, 2: 115, 3: 125, 4: 220 });
    // In R3 B/C (>=100 before R3) can be peuncit if overtaken.
    const r3 = applyPeuncitRound(r2.finalTotals, { 1: 0, 2: 0, 3: 0, 4: 0 });
    expect(r3.resetSeats).toEqual([]);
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
