import { describe, expect, it, vi } from 'vitest';
import {
  joinGameByCode,
  mapJoinError,
  validateJoinName,
} from './join';
import { GameRpcError } from './rounds';

type RpcResult = {
  data: unknown;
  error: { message?: string | null; code?: string | null } | null;
};

function createFakeClient(result: RpcResult) {
  const rpc = vi.fn(async () => result);
  const client = { rpc } as unknown as Parameters<typeof joinGameByCode>[0];
  return { client, rpc };
}

const existingSeat = {
  id: 'gp-existing',
  game_id: 'game-1',
  seat: 2,
  display_name: 'Siti',
  community_player_id: null,
  user_id: 'user-2',
  is_host: false,
};

describe('validateJoinName', () => {
  it('accepts a trimmed name between 1 and 40 characters', () => {
    expect(validateJoinName('  Budi  ')).toEqual({ ok: true });
    expect(validateJoinName('A')).toEqual({ ok: true });
    expect(validateJoinName('x'.repeat(40))).toEqual({ ok: true });
  });

  it('rejects blank or whitespace-only names with an Indonesian message', () => {
    const empty = validateJoinName('');
    expect(empty.ok).toBe(false);
    expect(empty.error).toMatch(/wajib diisi/i);

    const spaces = validateJoinName('   ');
    expect(spaces.ok).toBe(false);
    expect(spaces.error).toMatch(/wajib diisi/i);
  });

  it('rejects names longer than 40 characters after trimming', () => {
    const tooLong = validateJoinName(`  ${'x'.repeat(41)}  `);
    expect(tooLong.ok).toBe(false);
    expect(tooLong.error).toMatch(/maksimal 40 karakter/i);
  });

  it('handles nullish or non-string input safely', () => {
    expect(validateJoinName(undefined).ok).toBe(false);
    expect(validateJoinName(null).ok).toBe(false);
  });
});

describe('mapJoinError', () => {
  it.each([
    ['game_not_found', /tidak ditemukan/i],
    ['game_not_lobby', /lobby|dimulai/i],
    ['game_full', /penuh/i],
    ['name_required', /nama/i],
    ['not_authenticated', /sesi/i],
  ])('maps %s to a friendly Indonesian message', (code, pattern) => {
    const mapped = mapJoinError({ message: code });
    expect(mapped.code).toBe(code);
    expect(mapped.message).not.toBe(code);
    expect(mapped.message).toMatch(pattern);
  });

  it('detects known codes inside prefixed database error messages', () => {
    const mapped = mapJoinError('ERROR: game_full happened');
    expect(mapped.code).toBe('game_full');
    expect(mapped.message).toMatch(/penuh/i);
  });

  it('accepts a plain string message', () => {
    expect(mapJoinError('game_not_found')).toEqual(
      mapJoinError({ message: 'game_not_found' }),
    );
  });

  it('falls back to the error code when the message is empty', () => {
    const mapped = mapJoinError({ message: '', code: 'game_full' });
    expect(mapped.code).toBe('game_full');
    expect(mapped.message).toMatch(/penuh/i);
  });

  it('falls back to the raw message for unknown errors and generic text when empty', () => {
    expect(mapJoinError('boom')).toEqual({ code: 'unknown', message: 'boom' });
    expect(mapJoinError('').code).toBe('unknown');
    expect(mapJoinError(null).message).toBeTruthy();
  });
});

describe('joinGameByCode', () => {
  it('calls join_game_by_code with normalized code and trimmed name and returns the seat', async () => {
    const { client, rpc } = createFakeClient({
      data: existingSeat,
      error: null,
    });

    const result = await joinGameByCode(client, ' abc234 ', '  Budi  ');

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('join_game_by_code', {
      p_join_code: 'ABC234',
      p_display_name: 'Budi',
    });
    expect(result).toEqual(existingSeat);
    expect(result.game_id).toBe('game-1');
    expect(result.seat).toBe(2);
  });

  it('returns the existing seat when the same user joins again (duplicate join)', async () => {
    const { client, rpc } = createFakeClient({
      data: existingSeat,
      error: null,
    });

    const first = await joinGameByCode(client, 'ABC234', 'Siti');
    const second = await joinGameByCode(client, 'ABC234', 'Siti Lagi');

    expect(first).toEqual(existingSeat);
    expect(second).toEqual(existingSeat);
    expect(second.id).toBe(existingSeat.id);
    expect(second.seat).toBe(existingSeat.seat);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it.each([
    'game_not_found',
    'game_not_lobby',
    'game_full',
    'name_required',
    'not_authenticated',
  ])('throws a mapped GameRpcError for %s', async (code) => {
    const { client } = createFakeClient({
      data: null,
      error: { message: code, code: null },
    });

    await expect(joinGameByCode(client, 'ABC234', 'Budi')).rejects.toMatchObject({
      name: 'GameRpcError',
      code,
      message: mapJoinError(code).message,
    });

    try {
      await joinGameByCode(client, 'ABC234', 'Budi');
    } catch (error) {
      expect(error).toBeInstanceOf(GameRpcError);
    }
  });

  it('throws when the RPC returns no player data', async () => {
    const { client } = createFakeClient({ data: null, error: null });

    await expect(joinGameByCode(client, 'ABC234', 'Budi')).rejects.toBeInstanceOf(
      Error,
    );
  });
});
