import { describe, expect, it, vi } from 'vitest';
import {
  buildGameSummary,
  formatHistoryDate,
  formatLeaderboardRows,
  getLeaderboard,
  getMyHistory,
  sortHistory,
  type GameSummary,
  type HistoryGameRow,
  type LeaderboardRow,
  type LeaderboardServiceClient,
} from './service';

type ErrorLike = { message?: string; code?: string } | null;
type Result = { data: unknown; error: ErrorLike };
type RecordedCall = { table: string; method: string; args: unknown[] };
type TableSpec = Result | ((ops: RecordedCall[]) => Result);

function createFakeClient(
  options: {
    session?: { user: { id: string } } | null;
    sessionError?: ErrorLike;
    tables?: Record<string, TableSpec>;
  } = {},
) {
  const calls: RecordedCall[] = [];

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

  function resolveTable(table: string, ops: RecordedCall[]): Result {
    const spec = options.tables?.[table];
    if (!spec) return { data: null, error: null };
    return typeof spec === 'function' ? spec(ops) : spec;
  }

  function from(table: string): any {
    const ops: RecordedCall[] = [];
    const builder: Record<string, any> = {};

    for (const method of ['select', 'eq', 'in', 'order']) {
      builder[method] = (...args: unknown[]) => {
        const call: RecordedCall = { table, method, args };
        ops.push(call);
        calls.push(call);
        return builder;
      };
    }

    builder.then = (
      onFulfilled?: (value: Result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(resolveTable(table, ops)).then(onFulfilled, onRejected);

    return builder;
  }

  const client = {
    auth: { getSession },
    from,
  } as unknown as LeaderboardServiceClient;

  return { client, calls, getSession };
}

function callsFor(calls: RecordedCall[], table: string, method: string) {
  return calls.filter((call) => call.table === table && call.method === method);
}

const leaderboardRows: LeaderboardRow[] = [
  {
    community_id: 'comm-1',
    community_player_id: 'cp-1',
    display_name: 'Budi',
    user_id: 'user-1',
    games_played: 4,
    wins: 3,
    total_points: 1200,
    rank_position: 1,
  },
  {
    community_id: 'comm-1',
    community_player_id: 'cp-2',
    display_name: 'Siti',
    user_id: null,
    games_played: 3,
    wins: 1,
    total_points: 800,
    rank_position: 2,
  },
];

const finishedGame: HistoryGameRow = {
  id: 'game-finished',
  host_user_id: 'user-1',
  community_id: 'comm-1',
  mode: 'local',
  status: 'finished',
  score_mode: 'free',
  target_score: 500,
  join_code: null,
  host_playing: true,
  max_players: 2,
  started_at: '2026-12-20T10:00:00.000Z',
  finished_at: '2026-12-20T11:00:00.000Z',
  created_at: '2026-12-20T09:00:00.000Z',
  communities: { name: 'Kopjan Rumah' },
};

const activeGame: HistoryGameRow = {
  id: 'game-active',
  host_user_id: 'user-1',
  community_id: 'comm-1',
  mode: 'online',
  status: 'active',
  score_mode: 'free',
  target_score: 500,
  join_code: 'ABC234',
  host_playing: true,
  max_players: 4,
  started_at: '2026-12-21T10:00:00.000Z',
  finished_at: null,
  created_at: '2026-12-21T09:00:00.000Z',
  communities: [{ name: 'Kopjan Rumah' }],
};

const finishedPlayers = [
  {
    id: 'gp-1',
    game_id: 'game-finished',
    seat: 1,
    display_name: 'Budi',
    community_player_id: 'cp-1',
    user_id: 'user-1',
    is_host: true,
  },
  {
    id: 'gp-2',
    game_id: 'game-finished',
    seat: 2,
    display_name: 'Siti',
    community_player_id: 'cp-2',
    user_id: null,
    is_host: false,
  },
];

const activePlayers = [
  {
    id: 'gp-3',
    game_id: 'game-active',
    seat: 1,
    display_name: 'Budi',
    community_player_id: 'cp-1',
    user_id: 'user-1',
    is_host: true,
  },
  {
    id: 'gp-4',
    game_id: 'game-active',
    seat: 2,
    display_name: 'Andi',
    community_player_id: null,
    user_id: null,
    is_host: false,
  },
];

const finishedResults = [
  {
    game_id: 'game-finished',
    game_player_id: 'gp-1',
    community_player_id: 'cp-1',
    total_score: 510,
    rank: 1,
    is_winner: true,
    is_shared_win: true,
  },
  {
    game_id: 'game-finished',
    game_player_id: 'gp-2',
    community_player_id: 'cp-2',
    total_score: 510,
    rank: 1,
    is_winner: true,
    is_shared_win: true,
  },
];

describe('formatLeaderboardRows', () => {
  it('returns empty list for empty input', () => {
    expect(formatLeaderboardRows([])).toEqual([]);
  });

  it('orders by view rank_position when all rows have unique valid ranks', () => {
    const formatted = formatLeaderboardRows([
      { ...leaderboardRows[1], rank_position: 2 },
      { ...leaderboardRows[0], rank_position: 1 },
    ]);

    expect(formatted.map((row) => row.display_name)).toEqual(['Budi', 'Siti']);
    expect(formatted.map((row) => row.rank)).toEqual([1, 2]);
    expect(formatted.map((row) => row.rank_position)).toEqual([1, 2]);
  });

  it('falls back to wins, points, games, then name when rank_position missing', () => {
    const rows: LeaderboardRow[] = [
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-a',
        display_name: 'Budi',
        games_played: 2,
        wins: 1,
        total_points: 500,
        rank_position: 0,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-b',
        display_name: 'Siti',
        games_played: 2,
        wins: 2,
        total_points: 300,
        rank_position: Number.NaN,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-c',
        display_name: 'Andi',
        games_played: 5,
        wins: 1,
        total_points: 500,
        rank_position: 0,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-d',
        display_name: 'Citra',
        games_played: 1,
        wins: 1,
        total_points: 600,
        rank_position: 0,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-e',
        display_name: 'Dewi',
        games_played: 2,
        wins: 1,
        total_points: 500,
        rank_position: 0,
      },
    ];

    const formatted = formatLeaderboardRows(rows);

    expect(formatted.map((row) => row.display_name)).toEqual([
      'Siti',
      'Citra',
      'Andi',
      'Budi',
      'Dewi',
    ]);
    expect(formatted.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(formatted.map((row) => row.rank_position)).toEqual([1, 2, 3, 4, 5]);
  });

  it('falls back when rank_position values are duplicated', () => {
    const formatted = formatLeaderboardRows([
      { ...leaderboardRows[0], display_name: 'Budi', rank_position: 1, wins: 1 },
      {
        ...leaderboardRows[1],
        display_name: 'Siti',
        rank_position: 1,
        wins: 2,
      },
    ]);

    expect(formatted.map((row) => row.display_name)).toEqual(['Siti', 'Budi']);
    expect(formatted.map((row) => row.rank_position)).toEqual([1, 2]);
  });

  it('preserves negative total_points while normalizing invalid counts', () => {
    const formatted = formatLeaderboardRows([
      {
        ...leaderboardRows[0],
        games_played: -1,
        wins: Number.NaN,
        total_points: -50,
        rank_position: 1,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-negative-nan',
        display_name: 'NaN Points',
        games_played: 1,
        wins: 0,
        total_points: Number.NaN,
        rank_position: 2,
      },
    ]);

    expect(formatted[0].games_played).toBe(0);
    expect(formatted[0].wins).toBe(0);
    expect(formatted[0].total_points).toBe(-50);
    expect(formatted[1].total_points).toBe(0);
  });

  it('sorts negative total_points below positive points on fallback', () => {
    const formatted = formatLeaderboardRows([
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-negative',
        display_name: 'Minus',
        wins: 1,
        total_points: -100,
        games_played: 2,
        rank_position: Number.NaN,
      },
      {
        ...leaderboardRows[0],
        community_player_id: 'cp-positive',
        display_name: 'Plus',
        wins: 1,
        total_points: 100,
        games_played: 2,
        rank_position: Number.NaN,
      },
    ]);

    expect(formatted.map((row) => row.display_name)).toEqual(['Plus', 'Minus']);
    expect(formatted.map((row) => row.total_points)).toEqual([100, -100]);
  });
});

describe('formatHistoryDate', () => {
  it('formats ISO timestamps with Indonesian month abbreviations', () => {
    expect(formatHistoryDate('2026-12-21T12:00:00.000Z')).toBe('21 Des 2026');
    expect(formatHistoryDate('2026-05-03T12:00:00.000Z')).toBe('3 Mei 2026');
  });

  it('uses Asia/Jakarta local date for WIB early-morning timestamps', () => {
    // 17:30 UTC = 00:30 WIB on 21 Dec, not 20 Dec.
    expect(formatHistoryDate('2026-12-20T17:30:00.000Z')).toBe('21 Des 2026');
    // 16:59:59 UTC = 23:59:59 WIB on 20 Dec.
    expect(formatHistoryDate('2026-12-20T16:59:59.000Z')).toBe('20 Des 2026');
  });

  it('accepts an explicit timezone for deterministic formatting', () => {
    expect(formatHistoryDate('2026-12-20T17:30:00.000Z', 'UTC')).toBe(
      '20 Des 2026',
    );
    expect(formatHistoryDate('2026-12-20T17:30:00.000Z', 'Asia/Jakarta')).toBe(
      '21 Des 2026',
    );
  });

  it('returns fallback for empty or invalid dates', () => {
    expect(formatHistoryDate(null)).toBe('Tanggal tidak tersedia');
    expect(formatHistoryDate('not-a-date')).toBe('Tanggal tidak tersedia');
  });
});

describe('sortHistory', () => {
  function summary(id: string, overrides: Partial<GameSummary> = {}): GameSummary {
    return {
      id,
      mode: 'local',
      status: 'finished',
      communityId: null,
      communityName: null,
      targetScore: 500,
      startedAt: '2026-12-20T10:00:00.000Z',
      finishedAt: '2026-12-20T11:00:00.000Z',
      createdAt: '2026-12-20T09:00:00.000Z',
      players: [],
      winnerNames: [],
      isSharedWin: false,
      ...overrides,
    };
  }

  it('sorts newest first using finished_at, started_at, then created_at', () => {
    const input = [
      summary('old-finished', {
        finishedAt: '2026-12-18T11:00:00.000Z',
        startedAt: '2026-12-18T10:00:00.000Z',
        createdAt: '2026-12-18T09:00:00.000Z',
      }),
      summary('new-finished', {
        finishedAt: '2026-12-21T11:00:00.000Z',
        startedAt: '2026-12-21T07:00:00.000Z',
        createdAt: '2026-12-21T06:00:00.000Z',
      }),
      summary('active', {
        status: 'active',
        finishedAt: null,
        startedAt: '2026-12-20T12:00:00.000Z',
        createdAt: '2026-12-20T08:00:00.000Z',
      }),
      summary('created-only', {
        finishedAt: null,
        startedAt: null,
        createdAt: '2026-12-19T12:00:00.000Z',
      }),
    ];

    const sorted = sortHistory(input);

    expect(sorted.map((game) => game.id)).toEqual([
      'new-finished',
      'active',
      'created-only',
      'old-finished',
    ]);
    expect(input.map((game) => game.id)).toEqual([
      'old-finished',
      'new-finished',
      'active',
      'created-only',
    ]);
  });

  it('handles empty list', () => {
    expect(sortHistory([])).toEqual([]);
  });
});

describe('buildGameSummary', () => {
  it('uses finished results and counts shared wins for each winner', () => {
    const summary = buildGameSummary({
      game: finishedGame,
      players: finishedPlayers,
      results: finishedResults,
      scores: [],
    });

    expect(summary.id).toBe('game-finished');
    expect(summary.communityName).toBe('Kopjan Rumah');
    expect(summary.status).toBe('finished');
    expect(summary.winnerNames).toEqual(['Budi', 'Siti']);
    expect(summary.isSharedWin).toBe(true);
    expect(summary.players).toEqual([
      {
        gamePlayerId: 'gp-1',
        displayName: 'Budi',
        seat: 1,
        totalScore: 510,
        rank: 1,
        isWinner: true,
        isSharedWin: true,
      },
      {
        gamePlayerId: 'gp-2',
        displayName: 'Siti',
        seat: 2,
        totalScore: 510,
        rank: 1,
        isWinner: true,
        isSharedWin: true,
      },
    ]);
  });

  it('computes active totals from round scores and marks no winner', () => {
    const summary = buildGameSummary({
      game: activeGame,
      players: activePlayers,
      results: [],
      scores: [
        { round_id: 'r-1', game_player_id: 'gp-3', score: 35 },
        { round_id: 'r-1', game_player_id: 'gp-4', score: 10 },
        { round_id: 'r-2', game_player_id: 'gp-3', score: 50 },
        { round_id: 'r-2', game_player_id: 'gp-4', score: 20 },
      ],
    });

    expect(summary.communityName).toBe('Kopjan Rumah');
    expect(summary.status).toBe('active');
    expect(summary.winnerNames).toEqual([]);
    expect(summary.isSharedWin).toBe(false);
    expect(summary.players).toEqual([
      {
        gamePlayerId: 'gp-3',
        displayName: 'Budi',
        seat: 1,
        totalScore: 85,
        rank: 1,
        isWinner: false,
        isSharedWin: false,
      },
      {
        gamePlayerId: 'gp-4',
        displayName: 'Andi',
        seat: 2,
        totalScore: 30,
        rank: 2,
        isWinner: false,
        isSharedWin: false,
      },
    ]);
  });

  it('computes finished totals from scores when results are unavailable', () => {
    const summary = buildGameSummary({
      game: { ...finishedGame, target_score: 100 },
      players: finishedPlayers,
      results: [],
      scores: [
        { round_id: 'r-1', game_player_id: 'gp-1', score: 120 },
        { round_id: 'r-1', game_player_id: 'gp-2', score: 80 },
      ],
    });

    expect(summary.winnerNames).toEqual(['Budi']);
    expect(summary.players[0]).toMatchObject({
      totalScore: 120,
      rank: 1,
      isWinner: true,
    });
    expect(summary.players[1]).toMatchObject({
      totalScore: 80,
      rank: 2,
      isWinner: false,
    });
  });

  it('handles game without community', () => {
    const summary = buildGameSummary({
      game: { ...activeGame, community_id: null, communities: null },
      players: activePlayers,
      results: [],
      scores: [],
    });

    expect(summary.communityId).toBeNull();
    expect(summary.communityName).toBeNull();
  });
});

describe('getLeaderboard', () => {
  it('queries community_leaderboard ordered by rank_position', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        community_leaderboard: { data: leaderboardRows, error: null },
      },
    });

    const rows = await getLeaderboard(client, 'comm-1');

    expect(rows).toEqual(leaderboardRows);
    expect(callsFor(calls, 'community_leaderboard', 'select')).toEqual([
      { table: 'community_leaderboard', method: 'select', args: ['*'] },
    ]);
    expect(callsFor(calls, 'community_leaderboard', 'eq')).toEqual([
      {
        table: 'community_leaderboard',
        method: 'eq',
        args: ['community_id', 'comm-1'],
      },
    ]);
    expect(callsFor(calls, 'community_leaderboard', 'order')).toEqual([
      {
        table: 'community_leaderboard',
        method: 'order',
        args: ['rank_position', { ascending: true }],
      },
    ]);
  });

  it('returns empty list when no rows', async () => {
    const { client } = createFakeClient({
      tables: { community_leaderboard: { data: null, error: null } },
    });

    await expect(getLeaderboard(client, 'comm-1')).resolves.toEqual([]);
  });

  it('throws friendly error on query failure', async () => {
    const { client } = createFakeClient({
      tables: {
        community_leaderboard: {
          data: null,
          error: { message: 'permission denied' },
        },
      },
    });

    await expect(getLeaderboard(client, 'comm-1')).rejects.toThrow(
      'permission denied',
    );
  });

  it('rejects empty community id without querying', async () => {
    const { client, calls } = createFakeClient();

    await expect(getLeaderboard(client, '  ')).rejects.toThrow(
      'Komunitas belum dipilih.',
    );
    expect(calls).toEqual([]);
  });
});

describe('getMyHistory', () => {
  it('fetches accessible active/finished games with players, results and active totals', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: { data: [activeGame, finishedGame], error: null },
        game_players: {
          data: [...finishedPlayers, ...activePlayers],
          error: null,
        },
        game_results: { data: finishedResults, error: null },
        rounds: {
          data: [
            {
              id: 'r-1',
              game_id: 'game-active',
              round_number: 1,
              created_by: 'user-1',
              created_at: '2026-12-21T10:05:00.000Z',
            },
          ],
          error: null,
        },
        round_scores: {
          data: [
            { round_id: 'r-1', game_player_id: 'gp-3', score: 35 },
            { round_id: 'r-1', game_player_id: 'gp-4', score: 10 },
          ],
          error: null,
        },
      },
    });

    const history = await getMyHistory(client);

    expect(history.map((game) => game.id)).toEqual([
      'game-active',
      'game-finished',
    ]);
    expect(history[0].players).toEqual([
      {
        gamePlayerId: 'gp-3',
        displayName: 'Budi',
        seat: 1,
        totalScore: 35,
        rank: 1,
        isWinner: false,
        isSharedWin: false,
      },
      {
        gamePlayerId: 'gp-4',
        displayName: 'Andi',
        seat: 2,
        totalScore: 10,
        rank: 2,
        isWinner: false,
        isSharedWin: false,
      },
    ]);
    expect(history[1].winnerNames).toEqual(['Budi', 'Siti']);

    expect(callsFor(calls, 'games', 'select')).toEqual([
      {
        table: 'games',
        method: 'select',
        args: ['*, communities(name)'],
      },
    ]);
    expect(callsFor(calls, 'games', 'in')).toEqual([
      {
        table: 'games',
        method: 'in',
        args: ['status', ['active', 'finished']],
      },
    ]);
    expect(callsFor(calls, 'games', 'order')).toEqual([
      {
        table: 'games',
        method: 'order',
        args: ['created_at', { ascending: false }],
      },
    ]);
    expect(callsFor(calls, 'games', 'eq')).toEqual([]);

    expect(callsFor(calls, 'game_players', 'in')).toEqual([
      {
        table: 'game_players',
        method: 'in',
        args: ['game_id', ['game-active', 'game-finished']],
      },
    ]);
    expect(callsFor(calls, 'game_players', 'order')).toEqual([
      {
        table: 'game_players',
        method: 'order',
        args: ['seat', { ascending: true }],
      },
    ]);
    expect(callsFor(calls, 'game_results', 'in')).toEqual([
      {
        table: 'game_results',
        method: 'in',
        args: ['game_id', ['game-active', 'game-finished']],
      },
    ]);
    expect(callsFor(calls, 'rounds', 'in')).toEqual([
      {
        table: 'rounds',
        method: 'in',
        args: ['game_id', ['game-active']],
      },
    ]);
    expect(callsFor(calls, 'round_scores', 'in')).toEqual([
      {
        table: 'round_scores',
        method: 'in',
        args: ['round_id', ['r-1']],
      },
    ]);
  });

  it('filters by community when provided', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: { data: [finishedGame], error: null },
        game_players: { data: finishedPlayers, error: null },
        game_results: { data: finishedResults, error: null },
      },
    });

    const history = await getMyHistory(client, 'comm-1');

    expect(history).toHaveLength(1);
    expect(callsFor(calls, 'games', 'eq')).toEqual([
      {
        table: 'games',
        method: 'eq',
        args: ['community_id', 'comm-1'],
      },
    ]);
    expect(callsFor(calls, 'rounds', 'in')).toEqual([]);
    expect(callsFor(calls, 'round_scores', 'in')).toEqual([]);
  });

  it('returns empty list and skips child queries when no games', async () => {
    const { client, calls } = createFakeClient({
      tables: { games: { data: [], error: null } },
    });

    await expect(getMyHistory(client)).resolves.toEqual([]);
    expect(callsFor(calls, 'game_players', 'in')).toEqual([]);
    expect(callsFor(calls, 'game_results', 'in')).toEqual([]);
    expect(callsFor(calls, 'rounds', 'in')).toEqual([]);
  });

  it('skips round_scores query when active games have no rounds', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        games: { data: [activeGame], error: null },
        game_players: { data: activePlayers, error: null },
        game_results: { data: [], error: null },
        rounds: { data: [], error: null },
      },
    });

    const history = await getMyHistory(client);

    expect(history[0].players[0].totalScore).toBe(0);
    expect(callsFor(calls, 'round_scores', 'in')).toEqual([]);
  });

  it('throws when no session exists', async () => {
    const { client, calls } = createFakeClient({ session: null });

    await expect(getMyHistory(client)).rejects.toThrow(
      'Sesi diperlukan untuk melihat riwayat game.',
    );
    expect(calls).toEqual([]);
  });

  it('throws when session lookup fails', async () => {
    const { client } = createFakeClient({
      sessionError: { message: 'network down' },
    });

    await expect(getMyHistory(client)).rejects.toThrow('network down');
  });

  it('throws on games query failure', async () => {
    const { client } = createFakeClient({
      tables: { games: { data: null, error: { message: 'games failed' } } },
    });

    await expect(getMyHistory(client)).rejects.toThrow('games failed');
  });

  it('throws on players query failure', async () => {
    const { client } = createFakeClient({
      tables: {
        games: { data: [finishedGame], error: null },
        game_players: {
          data: null,
          error: { message: 'players failed' },
        },
      },
    });

    await expect(getMyHistory(client)).rejects.toThrow('players failed');
  });

  it('throws on results query failure', async () => {
    const { client } = createFakeClient({
      tables: {
        games: { data: [activeGame], error: null },
        game_players: { data: activePlayers, error: null },
        game_results: {
          data: null,
          error: { message: 'results failed' },
        },
      },
    });

    await expect(getMyHistory(client)).rejects.toThrow('results failed');
  });

  it('throws on rounds query failure', async () => {
    const { client } = createFakeClient({
      tables: {
        games: { data: [activeGame], error: null },
        game_players: { data: activePlayers, error: null },
        game_results: { data: [], error: null },
        rounds: { data: null, error: { message: 'rounds failed' } },
      },
    });

    await expect(getMyHistory(client)).rejects.toThrow('rounds failed');
  });

  it('throws on round_scores query failure', async () => {
    const { client } = createFakeClient({
      tables: {
        games: { data: [activeGame], error: null },
        game_players: { data: activePlayers, error: null },
        game_results: { data: [], error: null },
        rounds: {
          data: [
            {
              id: 'r-1',
              game_id: 'game-active',
              round_number: 1,
              created_by: 'user-1',
              created_at: '2026-12-21T10:05:00.000Z',
            },
          ],
          error: null,
        },
        round_scores: {
          data: null,
          error: { message: 'scores failed' },
        },
      },
    });

    await expect(getMyHistory(client)).rejects.toThrow('scores failed');
  });
});
