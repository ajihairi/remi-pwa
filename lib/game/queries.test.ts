import { describe, expect, it, vi } from 'vitest';
import { GameRpcError } from './rounds';
import {
  GameNotFoundError,
  finishGame,
  getGameBundle,
  startOnlineGame,
  submitRound,
  undoLastRound,
  type GameDataClient,
  type GamePlayer,
  type GameResult,
  type Round,
  type RoundScore,
} from './queries';
import type { Game } from './service';

type ErrorLike = { message?: string; code?: string } | null;
type Result = { data: unknown; error: ErrorLike };
type RecordedCall = { table: string; method: string; args: unknown[] };

function createFakeClient(options: {
  session?: { user: { id: string } } | null;
  sessionError?: ErrorLike;
  tables?: Record<string, Result>;
  rpcResults?: Record<string, Result>;
} = {}) {
  const calls: RecordedCall[] = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  const getSession = vi.fn(async () => {
    if (options.sessionError) {
      return { data: { session: null }, error: options.sessionError };
    }
    const session =
      options.session === undefined
        ? { user: { id: 'user-1' } }
        : options.session;
    return { data: { session }, error: null };
  });

  const rpc = vi.fn(
    async (fn: string, args: Record<string, unknown>): Promise<Result> => {
      rpcCalls.push({ fn, args });
      return options.rpcResults?.[fn] ?? { data: null, error: null };
    },
  );

  function from(table: string): any {
    const builder: Record<string, any> = {};

    for (const method of ['select', 'eq', 'order', 'in']) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return builder;
      };
    }

    builder.maybeSingle = () => {
      calls.push({ table, method: 'maybeSingle', args: [] });
      return Promise.resolve(
        options.tables?.[table] ?? { data: null, error: null },
      );
    };

    builder.then = (
      onFulfilled?: (value: Result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) =>
      Promise.resolve(
        options.tables?.[table] ?? { data: null, error: null },
      ).then(onFulfilled, onRejected);

    return builder;
  }

  const client = {
    auth: { getSession },
    from,
    rpc,
  } as unknown as GameDataClient;

  return { client, calls, rpcCalls, rpc };
}

const game: Game = {
  id: 'game-1',
  host_user_id: 'user-1',
  community_id: null,
  mode: 'online',
  status: 'active',
  score_mode: 'free',
  target_score: 500,
  join_code: 'ABC234',
  host_playing: true,
  max_players: 4,
  started_at: '2026-12-21T00:00:00.000Z',
  finished_at: null,
  created_at: '2026-12-21T00:00:00.000Z',
};

const players: GamePlayer[] = [
  {
    id: 'gp-1',
    game_id: 'game-1',
    seat: 1,
    display_name: 'Budi',
    community_player_id: null,
    user_id: 'user-1',
    is_host: true,
  },
  {
    id: 'gp-2',
    game_id: 'game-1',
    seat: 2,
    display_name: 'Siti',
    community_player_id: null,
    user_id: 'user-2',
    is_host: false,
  },
];

const rounds: Round[] = [
  {
    id: 'r-1',
    game_id: 'game-1',
    round_number: 1,
    created_by: 'user-1',
    created_at: '2026-12-21T00:01:00.000Z',
  },
  {
    id: 'r-2',
    game_id: 'game-1',
    round_number: 2,
    created_by: 'user-1',
    created_at: '2026-12-21T00:02:00.000Z',
  },
];

const scores: RoundScore[] = [
  { round_id: 'r-1', game_player_id: 'gp-1', score: 10 },
  { round_id: 'r-1', game_player_id: 'gp-2', score: 20 },
];

const results: GameResult[] = [
  {
    game_id: 'game-1',
    game_player_id: 'gp-2',
    community_player_id: null,
    total_score: 520,
    rank: 1,
    is_winner: true,
    is_shared_win: false,
  },
];

describe('getGameBundle', () => {
  it('requires an authenticated session before querying anything', async () => {
    const { client, calls } = createFakeClient({ session: null });

    await expect(getGameBundle(client, 'game-1')).rejects.toThrow(/sesi/i);
    expect(calls).toHaveLength(0);
  });

  it('throws GameNotFoundError when the game is missing or inaccessible', async () => {
    const missing = createFakeClient({
      tables: { games: { data: null, error: null } },
    });
    await expect(getGameBundle(missing.client, 'game-1')).rejects.toBeInstanceOf(
      GameNotFoundError,
    );

    const badUuid = createFakeClient({
      tables: {
        games: {
          data: null,
          error: { message: 'invalid input syntax for type uuid', code: '22P02' },
        },
      },
    });
    await expect(getGameBundle(badUuid.client, 'nope')).rejects.toBeInstanceOf(
      GameNotFoundError,
    );
  });

  it('loads game, seat-ordered players, ordered rounds, scores, and results', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: { data: game, error: null },
        game_players: { data: players, error: null },
        rounds: { data: rounds, error: null },
        round_scores: { data: scores, error: null },
        round_resets: { data: [], error: null },
        game_results: { data: results, error: null },
      },
    });

    const bundle = await getGameBundle(client, 'game-1');

    expect(bundle).toEqual({
      game,
      players,
      rounds,
      scores,
      resets: [],
      results,
    });

    const orderCalls = calls.filter((call) => call.method === 'order');
    expect(
      orderCalls.find((call) => call.table === 'game_players')?.args,
    ).toEqual(['seat', { ascending: true }]);
    expect(orderCalls.find((call) => call.table === 'rounds')?.args).toEqual([
      'round_number',
      { ascending: true },
    ]);

    const inCall = calls.find(
      (call) => call.table === 'round_scores' && call.method === 'in',
    );
    expect(inCall?.args).toEqual(['round_id', ['r-1', 'r-2']]);
    const resetsInCall = calls.find(
      (call) => call.table === 'round_resets' && call.method === 'in',
    );
    expect(resetsInCall?.args).toEqual(['round_id', ['r-1', 'r-2']]);
  });

  it('loads peuncit reset events for the game rounds', async () => {
    const resets = [
      { round_id: 'r-2', game_player_id: 'gp-1', reset_amount: 170 },
      { round_id: 'r-2', game_player_id: 'gp-2', reset_amount: 210 },
    ];
    const { client } = createFakeClient({
      tables: {
        games: { data: game, error: null },
        game_players: { data: players, error: null },
        rounds: { data: rounds, error: null },
        round_scores: { data: scores, error: null },
        round_resets: { data: resets, error: null },
        game_results: { data: results, error: null },
      },
    });

    const bundle = await getGameBundle(client, 'game-1');
    expect(bundle.resets).toEqual(resets);
  });

  it('skips the round_scores query when there are no rounds', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: { data: game, error: null },
        game_players: { data: players, error: null },
        rounds: { data: [], error: null },
        game_results: { data: [], error: null },
      },
    });

    const bundle = await getGameBundle(client, 'game-1');
    expect(bundle.scores).toEqual([]);
    expect(
      calls.filter((call) => call.table === 'round_scores'),
    ).toHaveLength(0);
  });
});

describe('game RPC wrappers', () => {
  it('submitRound sends the expected RPC payload and returns the new round', async () => {
    const newRound: Round = {
      id: 'r-3',
      game_id: 'game-1',
      round_number: 3,
      created_by: 'user-1',
      created_at: '2026-12-21T00:03:00.000Z',
    };
    const { client, rpcCalls } = createFakeClient({
      rpcResults: { submit_round: { data: newRound, error: null } },
    });

    const round = await submitRound(
      client,
      'game-1',
      [
        { gamePlayerId: 'gp-1', score: 125 },
        { gamePlayerId: 'gp-2', score: -5 },
      ],
      3,
    );

    expect(round).toEqual(newRound);
    expect(rpcCalls).toEqual([
      {
        fn: 'submit_round',
        args: {
          p_game_id: 'game-1',
          p_scores: [
            { game_player_id: 'gp-1', score: 125 },
            { game_player_id: 'gp-2', score: -5 },
          ],
          p_expected_round: 3,
        },
      },
    ]);
  });

  it('maps stale_round RPC errors to a GameRpcError with friendly message', async () => {
    const { client } = createFakeClient({
      rpcResults: {
        submit_round: { data: null, error: { message: 'stale_round' } },
      },
    });

    const error = await submitRound(
      client,
      'game-1',
      [{ gamePlayerId: 'gp-1', score: 10 }],
      1,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(GameRpcError);
    expect((error as GameRpcError).code).toBe('stale_round');
    expect((error as GameRpcError).message).not.toBe('stale_round');
  });

  it('undoLastRound calls the RPC and surfaces host/active errors', async () => {
    const ok = createFakeClient({
      rpcResults: { undo_last_round: { data: null, error: null } },
    });
    await undoLastRound(ok.client, 'game-1');
    expect(ok.rpcCalls).toEqual([
      { fn: 'undo_last_round', args: { p_game_id: 'game-1' } },
    ]);

    const denied = createFakeClient({
      rpcResults: {
        undo_last_round: { data: null, error: { message: 'not_host' } },
      },
    });
    await expect(undoLastRound(denied.client, 'game-1')).rejects.toMatchObject({
      name: 'GameRpcError',
      code: 'not_host',
    });
  });

  it('finishGame passes shared win flag and returns results', async () => {
    const { client, rpcCalls } = createFakeClient({
      rpcResults: { finish_game: { data: results, error: null } },
    });

    const finished = await finishGame(client, 'game-1', true);

    expect(finished).toEqual(results);
    expect(rpcCalls).toEqual([
      {
        fn: 'finish_game',
        args: { p_game_id: 'game-1', p_shared_win: true },
      },
    ]);
  });

  it('finishGame maps tie and target errors', async () => {
    const tie = createFakeClient({
      rpcResults: {
        finish_game: {
          data: null,
          error: { message: 'tie_requires_decision' },
        },
      },
    });
    await expect(finishGame(tie.client, 'game-1', false)).rejects.toMatchObject({
      code: 'tie_requires_decision',
    });

    const target = createFakeClient({
      rpcResults: {
        finish_game: { data: null, error: { message: 'target_not_reached' } },
      },
    });
    await expect(
      finishGame(target.client, 'game-1', false),
    ).rejects.toMatchObject({ code: 'target_not_reached' });
  });

  it('startOnlineGame calls start_game and returns the updated game', async () => {
    const started = { ...game, status: 'active' as const };
    const { client, rpcCalls } = createFakeClient({
      rpcResults: { start_game: { data: started, error: null } },
    });

    const result = await startOnlineGame(client, 'game-1');
    expect(result).toEqual(started);
    expect(rpcCalls).toEqual([
      { fn: 'start_game', args: { p_game_id: 'game-1' } },
    ]);
  });
});
