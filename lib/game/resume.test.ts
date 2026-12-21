import { describe, expect, it } from 'vitest';
import { listResumableGames, type ResumeClient } from './resume';

type Result = { data: unknown; error: { message: string } | null };
type Call = { table: string; method: string; args: unknown[] };

function createFakeClient(options: {
  tables: Record<string, Result | ((calls: Call[]) => Result)>;
}) {
  const calls: Call[] = [];
  function from(table: string): any {
    const builder: Record<string, any> = {};
    for (const method of ['select', 'eq', 'in', 'order']) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return builder;
      };
    }
    builder.then = (
      onFulfilled?: (value: Result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => {
      const spec = options.tables[table];
      const result =
        typeof spec === 'function'
          ? spec(calls)
          : spec ?? { data: [], error: null };
      return Promise.resolve(result).then(onFulfilled, onRejected);
    };
    return builder;
  }
  return { client: { from } as unknown as ResumeClient, calls };
}

const hostGame = {
  id: 'game-host',
  mode: 'local',
  status: 'active',
  score_mode: 'free',
  target_score: 500,
  join_code: null,
  peuncit_enabled: true,
  host_playing: true,
  max_players: 2,
  created_at: '2026-12-21T10:00:00.000Z',
};

const joinedGame = {
  id: 'game-joined',
  mode: 'online',
  status: 'lobby',
  score_mode: 'step5',
  target_score: 1000,
  join_code: 'ABC234',
  peuncit_enabled: false,
  host_playing: true,
  max_players: 3,
  created_at: '2026-12-21T11:00:00.000Z',
};

describe('listResumableGames', () => {
  it('returns hosted and joined active/lobby games with players sorted by status then newest', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: (allCalls) => {
          const idCall = allCalls.find(
            (call) =>
              call.table === 'games' &&
              call.method === 'in' &&
              call.args[0] === 'id',
          );
          if (
            idCall &&
            Array.isArray(idCall.args[1]) &&
            (idCall.args[1] as string[]).includes('game-joined')
          ) {
            return { data: [joinedGame], error: null };
          }
          return { data: [hostGame], error: null };
        },
        game_players: (allCalls) => {
          const selectCalls = allCalls.filter(
            (call) => call.table === 'game_players' && call.method === 'select',
          );
          const last = selectCalls[selectCalls.length - 1];
          if (last?.args[0] === 'game_id') {
            return { data: [{ game_id: 'game-joined' }], error: null };
          }
          if (last?.args[0] === 'game_id, seat, display_name') {
            return {
              data: [
                { game_id: 'game-host', seat: 1, display_name: 'Ayu' },
                { game_id: 'game-host', seat: 2, display_name: 'Budi' },
                { game_id: 'game-joined', seat: 1, display_name: 'Ayu' },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      },
    });

    const games = await listResumableGames(client, 'user-1');

    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({
      id: 'game-host',
      status: 'active',
      peuncit_enabled: true,
      players: ['Ayu', 'Budi'],
    });
    expect(games[1]).toMatchObject({
      id: 'game-joined',
      status: 'lobby',
      join_code: 'ABC234',
      players: ['Ayu'],
    });
    const statusFilter = calls.find(
      (call) =>
        call.table === 'games' &&
        call.method === 'in' &&
        call.args[0] === 'status',
    );
    expect(statusFilter?.args[1]).toEqual(['active', 'lobby']);
  });

  it('caps the resumable list at 3 games, active first then newest', async () => {
    const games = [
      { ...hostGame, id: 'g1', status: 'active', created_at: '2026-12-21T10:00:00.000Z' },
      { ...hostGame, id: 'g2', status: 'active', created_at: '2026-12-21T12:00:00.000Z' },
      { ...hostGame, id: 'g3', status: 'lobby', created_at: '2026-12-21T13:00:00.000Z' },
      { ...hostGame, id: 'g4', status: 'active', created_at: '2026-12-21T11:00:00.000Z' },
    ];
    const { client } = createFakeClient({
      tables: {
        games: { data: games, error: null },
        game_players: { data: [], error: null },
      },
    });

    const resumable = await listResumableGames(client, 'user-1');
    expect(resumable.map((game) => game.id)).toEqual(['g2', 'g4', 'g1']);
  });

  it('returns an empty list for blank user id without querying', async () => {
    const { client, calls } = createFakeClient({ tables: {} });
    await expect(listResumableGames(client, '   ')).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('throws a friendly error when the games query fails', async () => {
    const { client } = createFakeClient({
      tables: {
        games: { data: null, error: { message: 'boom' } },
        game_players: { data: [], error: null },
      },
    });
    await expect(listResumableGames(client, 'user-1')).rejects.toThrow(/boom/);
  });
});
