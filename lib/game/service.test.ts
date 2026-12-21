import { describe, it, expect, vi } from 'vitest';
import {
  HOST_FALLBACK_NAME,
  createGame,
  createJoinCode,
  createRematchGame,
  getProfileDisplayName,
  listCommunityRosterForSetup,
  type GameClient,
  type GameSetupInput,
} from './service';
import type { CommunityPlayer } from '@/lib/community/service';

type ErrorLike = { message: string; code?: string } | null;
type Result = { data: unknown; error: ErrorLike };
type RecordedCall = { table: string; method: string; args: unknown[] };
type TableSpec = Result | ((ops: RecordedCall[]) => Result);

function createFakeClient(
  options: {
    session?: { user: { id: string; is_anonymous?: boolean } } | null;
    tables?: Record<string, TableSpec>;
    rpcResults?: Record<string, Result>;
  } = {},
) {
  const calls: RecordedCall[] = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  const getSession = vi.fn(async () => ({
    data: {
      session:
        options.session === undefined
          ? { user: { id: 'host-1', is_anonymous: false } }
          : options.session,
    },
    error: null,
  }));

  const signInAnonymously = vi.fn(async () => ({
    data: {
      user: { id: 'anon-1', is_anonymous: true },
      session: { user: { id: 'anon-1', is_anonymous: true } },
    },
    error: null,
  }));

  function resolveTable(table: string, ops: RecordedCall[]): Result {
    const spec = options.tables?.[table];
    if (!spec) return { data: null, error: null };
    return typeof spec === 'function' ? spec(ops) : spec;
  }

  function from(table: string): any {
    const ops: RecordedCall[] = [];
    const builder: Record<string, any> = {};

    for (const method of [
      'insert',
      'update',
      'delete',
      'select',
      'eq',
      'order',
      'in',
    ]) {
      builder[method] = (...args: unknown[]) => {
        const call: RecordedCall = { table, method, args };
        ops.push(call);
        calls.push(call);
        return builder;
      };
    }

    builder.single = () => {
      const call: RecordedCall = { table, method: 'single', args: [] };
      ops.push(call);
      calls.push(call);
      return Promise.resolve(resolveTable(table, ops));
    };

    builder.maybeSingle = () => {
      const call: RecordedCall = { table, method: 'maybeSingle', args: [] };
      ops.push(call);
      calls.push(call);
      return Promise.resolve(resolveTable(table, ops));
    };

    builder.then = (
      onFulfilled?: (value: Result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(resolveTable(table, ops)).then(onFulfilled, onRejected);

    return builder;
  }

  const rpc = vi.fn(
    async (fn: string, args: Record<string, unknown>): Promise<Result> => {
      rpcCalls.push({ fn, args });
      return options.rpcResults?.[fn] ?? { data: null, error: null };
    },
  );

  const client = {
    auth: { getSession, signInAnonymously },
    from,
    rpc,
  } as unknown as GameClient;

  return { client, calls, getSession, signInAnonymously, rpcCalls, rpc };
}

function callsFor(calls: RecordedCall[], table: string, method: string) {
  return calls.filter((call) => call.table === table && call.method === method);
}

function payloadFor<T>(calls: RecordedCall[], table: string, method: string): T {
  const call = callsFor(calls, table, method)[0];
  expect(call).toBeDefined();
  return call.args[0] as T;
}

function baseInput(overrides: Partial<GameSetupInput> = {}): GameSetupInput {
  return {
    mode: 'local',
    hostPlaying: true,
    hostDisplayName: 'Budi',
    hostUserId: 'host-1',
    players: [
      { seat: 1, displayName: 'Budi' },
      { seat: 2, displayName: 'Siti' },
    ],
    scoreMode: 'free',
    targetScore: 500,
    communityId: null,
    ...overrides,
  };
}

describe('createJoinCode', () => {
  it('generates 6 uppercase unambiguous characters', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = createJoinCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      expect(code).toHaveLength(6);
      expect(code).not.toMatch(/[01OI]/);
    }
  });

  it('varies between calls', () => {
    const codes = new Set(Array.from({ length: 30 }, () => createJoinCode()));
    expect(codes.size).toBeGreaterThan(1);
  });
});

describe('createGame', () => {
  it('inserts a local active game with host session and player rows', async () => {
    const { client, calls, getSession } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: {
              id: 'game-1',
              created_at: '2026-12-21T00:00:00.000Z',
              finished_at: null,
              ...payload,
            },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    const created = await createGame(client, baseInput());

    expect(getSession).toHaveBeenCalledTimes(1);
    expect(created.id).toBe('game-1');

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(Object.keys(gamePayload).sort()).toEqual(
      [
        'community_id',
        'host_playing',
        'host_user_id',
        'join_code',
        'max_players',
        'mode',
        'peuncit_enabled',
        'score_mode',
        'started_at',
        'status',
        'target_score',
      ].sort(),
    );
    expect(gamePayload).toMatchObject({
      host_user_id: 'host-1',
      community_id: null,
      mode: 'local',
      status: 'active',
      score_mode: 'free',
      target_score: 500,
      join_code: null,
      host_playing: true,
      max_players: 2,
      peuncit_enabled: false,
    });
    expect(typeof gamePayload.started_at).toBe('string');
    expect(Number.isNaN(Date.parse(String(gamePayload.started_at)))).toBe(false);

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows).toHaveLength(2);
    for (const row of playerRows) {
      expect(Object.keys(row).sort()).toEqual(
        [
          'community_player_id',
          'display_name',
          'game_id',
          'is_host',
          'seat',
          'user_id',
        ].sort(),
      );
    }
    expect(playerRows[0]).toEqual({
      game_id: 'game-1',
      seat: 1,
      display_name: 'Budi',
      community_player_id: null,
      user_id: 'host-1',
      is_host: true,
    });
    expect(playerRows[1]).toEqual({
      game_id: 'game-1',
      seat: 2,
      display_name: 'Siti',
      community_player_id: null,
      user_id: null,
      is_host: false,
    });
  });

  it('persists peuncit_enabled when the Peuncit rule is turned on', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: {
              id: 'game-peuncit',
              created_at: '2026-12-21T00:00:00.000Z',
              ...payload,
            },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(client, baseInput({ peuncitEnabled: true }));

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.peuncit_enabled).toBe(true);
  });

  it('inserts an online lobby game with 6-char join code and null started_at', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: {
              id: 'game-2',
              created_at: '2026-12-21T00:00:00.000Z',
              finished_at: null,
              ...payload,
            },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(client, baseInput({ mode: 'online' }));

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.mode).toBe('online');
    expect(gamePayload.status).toBe('lobby');
    expect(gamePayload.max_players).toBe(2);
    expect(gamePayload.started_at).toBeNull();
    expect(String(gamePayload.join_code)).toMatch(
      /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
    );
  });

  it('inserts only filled seats and persists max_players for an online lobby with open seats', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-open', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(
      client,
      baseInput({
        mode: 'online',
        hostPlaying: false,
        players: [
          { seat: 1, displayName: 'Andi' },
          { seat: 2, displayName: '' },
          { seat: 3, displayName: 'Citra' },
        ],
      }),
    );

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.mode).toBe('online');
    expect(gamePayload.status).toBe('lobby');
    expect(gamePayload.max_players).toBe(3);

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows).toHaveLength(2);
    expect(playerRows.map((row) => row.seat)).toEqual([1, 3]);
    expect(playerRows.map((row) => row.display_name)).toEqual(['Andi', 'Citra']);
    expect(playerRows.every((row) => row.user_id === null)).toBe(true);
  });

  it('skips game_players insert when all online seats are open', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-all-open', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
      },
    });

    const created = await createGame(
      client,
      baseInput({
        mode: 'online',
        hostPlaying: false,
        players: [
          { seat: 1, displayName: '' },
          { seat: 2, displayName: '   ' },
        ],
      }),
    );

    expect(created.id).toBe('game-all-open');
    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.max_players).toBe(2);
    expect(callsFor(calls, 'game_players', 'insert')).toHaveLength(0);
  });

  it('makes all seats manual when host is not playing', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-3', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(
      client,
      baseInput({
        hostPlaying: false,
        players: [
          { seat: 1, displayName: 'Andi' },
          { seat: 2, displayName: 'Rina' },
        ],
      }),
    );

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.host_playing).toBe(false);
    expect(gamePayload.host_user_id).toBe('host-1');

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows.map((row) => row.display_name)).toEqual(['Andi', 'Rina']);
    expect(playerRows.every((row) => row.is_host === false)).toBe(true);
    expect(playerRows.every((row) => row.user_id === null)).toBe(true);
  });

  it('creates an anonymous session when none exists and uses it as host', async () => {
    const { client, calls, signInAnonymously } = createFakeClient({
      session: null,
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-4', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(client, baseInput());

    expect(signInAnonymously).toHaveBeenCalledTimes(1);
    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.host_user_id).toBe('anon-1');
    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows[0].user_id).toBe('anon-1');
  });

  it('maps optional community and per-player roster ids', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-5', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(
      client,
      baseInput({
        communityId: 'comm-1',
        players: [
          { seat: 1, displayName: 'Budi', communityPlayerId: 'roster-host' },
          { seat: 2, displayName: 'Siti', communityPlayerId: 'roster-siti' },
          { seat: 3, displayName: 'Tamu', communityPlayerId: null },
        ],
      }),
    );

    const gamePayload = payloadFor<Record<string, unknown>>(
      calls,
      'games',
      'insert',
    );
    expect(gamePayload.community_id).toBe('comm-1');

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows.map((row) => row.community_player_id)).toEqual([
      'roster-host',
      'roster-siti',
      null,
    ]);
  });

  it('drops community_player_id when no community is selected', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-6', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await expect(
      createGame(
        client,
        baseInput({
          communityId: null,
          players: [
            { seat: 1, displayName: 'Budi', communityPlayerId: null },
            { seat: 2, displayName: 'Siti', communityPlayerId: null },
          ],
        }),
      ),
    ).resolves.toMatchObject({ id: 'game-6' });

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows.every((row) => row.community_player_id === null)).toBe(
      true,
    );
  });

  it('resolves host display name from profiles when not supplied', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        profiles: {
          data: { display_name: 'Budi Profil' },
          error: null,
        },
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-7', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(
      client,
      baseInput({
        hostDisplayName: undefined,
        players: [
          { seat: 1, displayName: 'Budi Profil' },
          { seat: 2, displayName: 'Siti' },
        ],
      }),
    );

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows[0].display_name).toBe('Budi Profil');
  });

  it('falls back to default host name when profile lookup returns nothing', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        profiles: { data: null, error: null },
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-8', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: null },
      },
    });

    await createGame(
      client,
      baseInput({
        hostDisplayName: undefined,
        players: [
          { seat: 1, displayName: HOST_FALLBACK_NAME },
          { seat: 2, displayName: 'Siti' },
        ],
      }),
    );

    const playerRows = payloadFor<Array<Record<string, unknown>>>(
      calls,
      'game_players',
      'insert',
    );
    expect(playerRows[0].display_name).toBe(HOST_FALLBACK_NAME);
  });

  it('rejects invalid setup before inserting anything', async () => {
    const { client, calls } = createFakeClient();

    await expect(
      createGame(
        client,
        baseInput({
          players: [
            { seat: 1, displayName: 'Budi' },
            { seat: 2, displayName: 'Siti' },
          ],
          targetScore: 750,
        }),
      ),
    ).rejects.toThrow();

    expect(callsFor(calls, 'games', 'insert')).toHaveLength(0);
    expect(callsFor(calls, 'game_players', 'insert')).toHaveLength(0);
  });

  it('throws when games insert fails', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: {
          data: null,
          error: { message: 'permission denied', code: '42501' },
        },
      },
    });

    await expect(createGame(client, baseInput())).rejects.toThrow();
    expect(callsFor(calls, 'game_players', 'insert')).toHaveLength(0);
  });

  it('throws when game_players insert fails', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (ops) => {
          const payload = payloadFor<Record<string, unknown>>(ops, 'games', 'insert');
          return {
            data: { id: 'game-9', created_at: '2026-12-21T00:00:00.000Z', ...payload },
            error: null,
          };
        },
        game_players: { data: null, error: { message: 'insert failed' } },
      },
    });

    await expect(createGame(client, baseInput())).rejects.toThrow(/insert failed/);
    expect(callsFor(calls, 'games', 'delete')).toHaveLength(1);
  });
});

describe('createRematchGame', () => {
  it('creates the next game via rematch_game RPC and returns the new game', async () => {
    const nextGame = {
      id: 'game-next',
      host_user_id: 'host-1',
      community_id: 'comm-1',
      mode: 'local',
      status: 'active',
      score_mode: 'step5',
      target_score: 1000,
      join_code: null,
      host_playing: true,
      max_players: 3,
      peuncit_enabled: true,
      started_at: '2026-12-21T00:00:00.000Z',
      finished_at: null,
      created_at: '2026-12-21T00:00:00.000Z',
    };
    const { client, rpcCalls } = createFakeClient({
      rpcResults: { rematch_game: { data: nextGame, error: null } },
    });

    const result = await createRematchGame(client, 'game-old');

    expect(result).toEqual(nextGame);
    expect(rpcCalls).toEqual([
      { fn: 'rematch_game', args: { p_game_id: 'game-old' } },
    ]);
  });

  it('maps rematch RPC errors to friendly GameRpcError messages', async () => {
    const { client } = createFakeClient({
      rpcResults: {
        rematch_game: { data: null, error: { message: 'game_not_finished' } },
      },
    });

    await expect(createRematchGame(client, 'game-old')).rejects.toMatchObject({
      code: 'game_not_finished',
      message: expect.stringMatching(/selesai/i),
    });
  });

  it('rejects a blank previous game id without calling RPC', async () => {
    const { client, rpcCalls } = createFakeClient();
    await expect(createRematchGame(client, '   ')).rejects.toThrow(/tidak ditemukan/i);
    expect(rpcCalls).toHaveLength(0);
  });
});

describe('listCommunityRosterForSetup', () => {
  const roster: CommunityPlayer[] = [
    {
      id: 'roster-1',
      community_id: 'comm-1',
      display_name: 'Budi',
      user_id: null,
      created_by: 'host-1',
      created_at: '2026-12-21T00:00:00.000Z',
    },
  ];

  it('queries community_players filtered by community and ordered by name', async () => {
    const { client, calls } = createFakeClient({
      tables: { community_players: { data: roster, error: null } },
    });

    const result = await listCommunityRosterForSetup(client, 'comm-1');

    expect(result).toEqual(roster);
    expect(payloadFor(calls, 'community_players', 'eq')).toBe('community_id');
    expect(callsFor(calls, 'community_players', 'eq')[0].args).toEqual([
      'community_id',
      'comm-1',
    ]);
    expect(callsFor(calls, 'community_players', 'order')[0].args).toEqual([
      'display_name',
      { ascending: true },
    ]);
  });

  it('throws a friendly error when roster query fails', async () => {
    const { client } = createFakeClient({
      tables: {
        community_players: { data: null, error: { message: 'boom' } },
      },
    });

    await expect(
      listCommunityRosterForSetup(client, 'comm-1'),
    ).rejects.toThrow(/boom/);
  });
});

describe('getProfileDisplayName', () => {
  it('returns trimmed profile display name', async () => {
    const { client } = createFakeClient({
      tables: { profiles: { data: { display_name: '  Budi  ' }, error: null } },
    });
    await expect(getProfileDisplayName(client, 'host-1')).resolves.toBe('Budi');
  });

  it('falls back when profile missing or blank', async () => {
    const missing = createFakeClient({
      tables: { profiles: { data: null, error: null } },
    });
    await expect(
      getProfileDisplayName(missing.client, 'host-1'),
    ).resolves.toBe(HOST_FALLBACK_NAME);

    const blank = createFakeClient({
      tables: { profiles: { data: { display_name: '   ' }, error: null } },
    });
    await expect(
      getProfileDisplayName(blank.client, 'host-1'),
    ).resolves.toBe(HOST_FALLBACK_NAME);
  });
});
