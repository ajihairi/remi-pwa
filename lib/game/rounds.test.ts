import { describe, expect, it } from 'vitest';
import {
  adjustScoreInput,
  buildRoundPayload,
  calculateEffectivePlayerTotals,
  calculatePlayerTotals,
  calculateStandingsByRound,
  getSeatTotals,
  mapRpcError,
  type RoundPlayer,
} from './rounds';

const twoPlayers: RoundPlayer[] = [
  { id: 'gp-1', seat: 1, display_name: 'Budi' },
  { id: 'gp-2', seat: 2, display_name: 'Siti' },
];

const fourPlayersUnsorted: RoundPlayer[] = [
  { id: 'gp-4', seat: 4, display_name: 'Dewi' },
  { id: 'gp-2', seat: 2, display_name: 'Siti' },
  { id: 'gp-1', seat: 1, display_name: 'Budi' },
  { id: 'gp-3', seat: 3, display_name: 'Andi' },
];

describe('buildRoundPayload', () => {
  it('accepts integers including zero and negative in free mode', () => {
    const result = buildRoundPayload(
      twoPlayers,
      { 'gp-1': '0', 'gp-2': '-25' },
      'free',
    );

    expect(result).toEqual({
      ok: true,
      payload: [
        { game_player_id: 'gp-1', score: 0 },
        { game_player_id: 'gp-2', score: -25 },
      ],
    });
  });

  it('accepts multiples of 5 in step5 mode, including zero and negative', () => {
    const result = buildRoundPayload(
      fourPlayersUnsorted,
      { 'gp-1': '0', 'gp-2': '-5', 'gp-3': '15', 'gp-4': ' 100 ' },
      'step5',
    );

    expect(result).toEqual({
      ok: true,
      payload: [
        { game_player_id: 'gp-1', score: 0 },
        { game_player_id: 'gp-2', score: -5 },
        { game_player_id: 'gp-3', score: 15 },
        { game_player_id: 'gp-4', score: 100 },
      ],
    });
  });

  it('rejects 12 in step5 mode with an inline error for that player only', () => {
    const result = buildRoundPayload(
      twoPlayers,
      { 'gp-1': '12', 'gp-2': '15' },
      'step5',
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors['gp-1']).toMatch(/kelipatan 5/i);
    expect(result.errors['gp-2']).toBeUndefined();
    expect(result.generalError).toBeNull();
  });

  it('accepts 12 in free mode', () => {
    const result = buildRoundPayload(
      twoPlayers,
      { 'gp-1': '12', 'gp-2': '-3' },
      'free',
    );

    expect(result).toEqual({
      ok: true,
      payload: [
        { game_player_id: 'gp-1', score: 12 },
        { game_player_id: 'gp-2', score: -3 },
      ],
    });
  });

  it('rejects missing and blank scores for every missing seat', () => {
    const result = buildRoundPayload(
      fourPlayersUnsorted,
      { 'gp-1': '10', 'gp-2': '   ' },
      'free',
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors['gp-1']).toBeUndefined();
    expect(result.errors['gp-2']).toMatch(/wajib diisi/i);
    expect(result.errors['gp-3']).toMatch(/wajib diisi/i);
    expect(result.errors['gp-4']).toMatch(/wajib diisi/i);
    expect(Object.keys(result.errors).sort()).toEqual([
      'gp-2',
      'gp-3',
      'gp-4',
    ]);
  });

  it('rejects fractional and non-numeric input', () => {
    const result = buildRoundPayload(
      twoPlayers,
      { 'gp-1': '12.5', 'gp-2': 'abc' },
      'free',
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors['gp-1']).toMatch(/bilangan bulat/i);
    expect(result.errors['gp-2']).toMatch(/bilangan bulat/i);
  });

  it('includes all seats and maps game_player_id in seat order', () => {
    const result = buildRoundPayload(
      fourPlayersUnsorted,
      { 'gp-1': '100', 'gp-2': '95', 'gp-3': '80', 'gp-4': '125' },
      'free',
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toHaveLength(4);
    expect(result.payload).toEqual([
      { game_player_id: 'gp-1', score: 100 },
      { game_player_id: 'gp-2', score: 95 },
      { game_player_id: 'gp-3', score: 80 },
      { game_player_id: 'gp-4', score: 125 },
    ]);
  });

  it('rejects when there are no players to submit', () => {
    const result = buildRoundPayload([], {}, 'free');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({});
    expect(result.generalError).toBeTruthy();
  });
});

describe('adjustScoreInput', () => {
  it('steps by 1 in free mode', () => {
    expect(adjustScoreInput('10', 1, 'free')).toBe('11');
    expect(adjustScoreInput('10', -1, 'free')).toBe('9');
  });

  it('steps by 5 in step5 mode', () => {
    expect(adjustScoreInput('10', 1, 'step5')).toBe('15');
    expect(adjustScoreInput('10', -1, 'step5')).toBe('5');
    expect(adjustScoreInput('-5', 1, 'step5')).toBe('0');
  });

  it('starts from zero when input is blank or not an integer', () => {
    expect(adjustScoreInput('', 1, 'free')).toBe('1');
    expect(adjustScoreInput('', -1, 'step5')).toBe('-5');
    expect(adjustScoreInput('abc', 1, 'step5')).toBe('5');
  });
});

describe('calculateEffectivePlayerTotals', () => {
  it('subtracts stored reset amounts from raw score sums', () => {
    const totals = calculateEffectivePlayerTotals(
      fourPlayersUnsorted,
      [
        { game_player_id: 'gp-1', score: 50 },
        { game_player_id: 'gp-2', score: 10 },
        { game_player_id: 'gp-3', score: 20 },
        { game_player_id: 'gp-4', score: 0 },
        { game_player_id: 'gp-1', score: 120 },
        { game_player_id: 'gp-2', score: 200 },
        { game_player_id: 'gp-3', score: 30 },
        { game_player_id: 'gp-4', score: 250 },
      ],
      [
        { game_player_id: 'gp-1', reset_amount: 170 },
        { game_player_id: 'gp-2', reset_amount: 210 },
      ],
    );

    expect(totals).toEqual({
      'gp-1': 0,
      'gp-2': 0,
      'gp-3': 50,
      'gp-4': 250,
    });
  });

  it('supports multiple resets for the same player and ignores unknown ids', () => {
    const totals = calculateEffectivePlayerTotals(
      fourPlayersUnsorted,
      [
        { game_player_id: 'gp-1', score: 150 },
        { game_player_id: 'gp-1', score: 120 },
      ],
      [
        { game_player_id: 'gp-1', reset_amount: 150 },
        { game_player_id: 'gp-1', reset_amount: 120 },
        { game_player_id: 'unknown', reset_amount: 999 },
      ],
    );
    expect(totals['gp-1']).toBe(0);
    expect(totals['gp-2']).toBe(0);
  });
});

describe('calculateStandingsByRound', () => {
  it('orders players by effective standings after each round and applies resets', () => {
    const players = [
      { id: 'A', seat: 1 },
      { id: 'B', seat: 2 },
      { id: 'C', seat: 3 },
      { id: 'D', seat: 4 },
    ];
    const rounds = [
      { id: 'r1', round_number: 1 },
      { id: 'r2', round_number: 2 },
    ];
    const scores = [
      { round_id: 'r1', game_player_id: 'A', score: 50 },
      { round_id: 'r1', game_player_id: 'B', score: 10 },
      { round_id: 'r1', game_player_id: 'C', score: 20 },
      { round_id: 'r1', game_player_id: 'D', score: 0 },
      { round_id: 'r2', game_player_id: 'A', score: 120 },
      { round_id: 'r2', game_player_id: 'B', score: 200 },
      { round_id: 'r2', game_player_id: 'C', score: 30 },
      { round_id: 'r2', game_player_id: 'D', score: 250 },
    ];
    const resets = [
      { round_id: 'r2', game_player_id: 'A', reset_amount: 170 },
      { round_id: 'r2', game_player_id: 'B', reset_amount: 210 },
    ];

    const standings = calculateStandingsByRound(players, rounds, scores, resets);

    expect(standings.get('r1')?.totals).toEqual({
      A: 50,
      B: 10,
      C: 20,
      D: 0,
    });
    expect(standings.get('r1')?.orderedPlayerIds).toEqual(['A', 'C', 'B', 'D']);
    expect(standings.get('r2')?.totals).toEqual({
      A: 0,
      B: 0,
      C: 50,
      D: 250,
    });
    expect(standings.get('r2')?.orderedPlayerIds).toEqual(['D', 'C', 'A', 'B']);
  });

  it('breaks total ties by seat ascending', () => {
    const players = [
      { id: 'C', seat: 3 },
      { id: 'A', seat: 1 },
      { id: 'B', seat: 2 },
    ];
    const standings = calculateStandingsByRound(
      players,
      [{ id: 'r1', round_number: 1 }],
      [
        { round_id: 'r1', game_player_id: 'A', score: 25 },
        { round_id: 'r1', game_player_id: 'B', score: 25 },
        { round_id: 'r1', game_player_id: 'C', score: 25 },
      ],
    );
    expect(standings.get('r1')?.orderedPlayerIds).toEqual(['A', 'B', 'C']);
  });
});

describe('calculatePlayerTotals and getSeatTotals', () => {
  it('sums scores per player including negatives and keeps zero for no scores', () => {
    const totals = calculatePlayerTotals(fourPlayersUnsorted, [
      { game_player_id: 'gp-1', score: 100 },
      { game_player_id: 'gp-2', score: -5 },
      { game_player_id: 'gp-1', score: 25 },
      { game_player_id: 'gp-2', score: 10 },
    ]);

    expect(totals).toEqual({
      'gp-1': 125,
      'gp-2': 5,
      'gp-3': 0,
      'gp-4': 0,
    });
  });

  it('maps player totals to seat totals for detectFinish', () => {
    const totals = { 'gp-1': 125, 'gp-2': 5, 'gp-3': 0, 'gp-4': 500 };
    expect(getSeatTotals(fourPlayersUnsorted, totals)).toEqual({
      1: 125,
      2: 5,
      3: 0,
      4: 500,
    });
  });
});

describe('mapRpcError', () => {
  it('maps known RPC error codes to friendly Indonesian messages', () => {
    const stale = mapRpcError('stale_round');
    expect(stale.code).toBe('stale_round');
    expect(stale.message).not.toBe('stale_round');
    expect(stale.message).toMatch(/round/i);

    const target = mapRpcError('target_not_reached');
    expect(target.code).toBe('target_not_reached');
    expect(target.message).toMatch(/target/i);

    const tie = mapRpcError('tie_requires_decision');
    expect(tie.code).toBe('tie_requires_decision');
    expect(tie.message).toMatch(/seri/i);

    expect(mapRpcError('not_host').message).toMatch(/host/i);
  });

  it('detects known codes inside prefixed error messages', () => {
    const mapped = mapRpcError('ERROR: stale_round happened');
    expect(mapped.code).toBe('stale_round');
  });

  it('falls back to the raw message for unknown errors and a generic message when empty', () => {
    expect(mapRpcError('boom')).toEqual({ code: 'unknown', message: 'boom' });
    expect(mapRpcError('').code).toBe('unknown');
    expect(mapRpcError(null).message).toBeTruthy();
  });
});
