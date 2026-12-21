import type { SupabaseClient } from '@supabase/supabase-js';
import { calculatePlayerTotals } from '@/lib/game/rounds';
import type {
  GamePlayer,
  GameResult,
  Round,
  RoundScore,
} from '@/lib/game/queries';
import type { Game, GameMode, GameStatus } from '@/lib/game/service';

export type LeaderboardServiceClient = Pick<SupabaseClient, 'from' | 'auth'>;

export interface LeaderboardRow {
  community_id: string;
  community_player_id: string;
  display_name: string;
  user_id: string | null;
  games_played: number;
  wins: number;
  total_points: number;
  rank_position: number;
}

export interface LeaderboardEntry extends LeaderboardRow {
  rank: number;
}

export interface GameSummaryPlayer {
  gamePlayerId: string;
  displayName: string;
  seat: number;
  totalScore: number;
  rank: number;
  isWinner: boolean;
  isSharedWin: boolean;
}

export interface GameSummary {
  id: string;
  mode: GameMode;
  status: GameStatus;
  communityId: string | null;
  communityName: string | null;
  targetScore: number;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  players: GameSummaryPlayer[];
  winnerNames: string[];
  isSharedWin: boolean;
}

export type HistoryGameRow = Game & {
  communities?:
    | { name?: string | null }
    | Array<{ name?: string | null }>
    | null;
};

export interface BuildGameSummaryInput {
  game: HistoryGameRow;
  players: GamePlayer[];
  results: GameResult[];
  scores: RoundScore[];
}

const HISTORY_STATUSES = ['active', 'finished'] as const;

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function toCount(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.trunc(numeric);
}

// Points may be negative (round scores allow negatives), so only invalid
// numbers are normalized; magnitude sign is preserved for sorting/display.
function toSignedCount(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.trunc(numeric);
}

function toValidRank(value: unknown): number | null {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < 1) return null;
  return numeric;
}

function compareLeaderboardFallback(a: LeaderboardRow, b: LeaderboardRow): number {
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (b.total_points !== a.total_points) {
    return b.total_points - a.total_points;
  }
  if (b.games_played !== a.games_played) {
    return b.games_played - a.games_played;
  }
  return a.display_name.localeCompare(b.display_name);
}

/**
 * Normalizes leaderboard rows and enforces deterministic order. Uses the
 * view's rank_position when every row has a unique valid rank; otherwise
 * falls back to wins, points, games played, then display name.
 */
export function formatLeaderboardRows(
  rows: LeaderboardRow[],
): LeaderboardEntry[] {
  const normalized = (rows ?? []).map((row) => ({
    ...row,
    games_played: toCount(row.games_played),
    wins: toCount(row.wins),
    total_points: toSignedCount(row.total_points),
  }));

  const ranks = normalized.map((row) => toValidRank(row.rank_position));
  const hasUniqueViewRanks =
    normalized.length > 0 &&
    ranks.every((rank) => rank !== null) &&
    new Set(ranks).size === normalized.length;

  const sorted = [...normalized].sort((a, b) => {
    if (hasUniqueViewRanks) {
      return toValidRank(a.rank_position)! - toValidRank(b.rank_position)!;
    }
    return compareLeaderboardFallback(a, b);
  });

  return sorted.map((row, index) => {
    const rank = hasUniqueViewRanks
      ? toValidRank(row.rank_position)!
      : index + 1;
    return {
      ...row,
      rank_position: rank,
      rank,
    };
  });
}

function timestampOf(game: GameSummary): number {
  const raw = game.finishedAt ?? game.startedAt ?? game.createdAt;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Returns a new array sorted newest first. Prefers finished_at, then
 * started_at, then created_at, with stable id tie-breaker.
 */
export function sortHistory(games: GameSummary[]): GameSummary[] {
  return [...(games ?? [])].sort((a, b) => {
    const delta = timestampOf(b) - timestampOf(a);
    if (delta !== 0) return delta;
    const createdDelta = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (!Number.isNaN(createdDelta) && createdDelta !== 0) return createdDelta;
    return a.id.localeCompare(b.id);
  });
}

export const DEFAULT_HISTORY_TIME_ZONE = 'Asia/Jakarta';

function getDatePartsInTimeZone(
  date: Date,
  timeZone: string,
): { day: number; monthIndex: number; year: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(date);
    const day = Number(parts.find((part) => part.type === 'day')?.value);
    const month = Number(parts.find((part) => part.type === 'month')?.value);
    const year = Number(parts.find((part) => part.type === 'year')?.value);
    if (
      Number.isInteger(day) &&
      Number.isInteger(month) &&
      Number.isInteger(year)
    ) {
      return { day, monthIndex: month - 1, year };
    }
  } catch {
    // Fall through to UTC for an invalid timezone.
  }
  return {
    day: date.getUTCDate(),
    monthIndex: date.getUTCMonth(),
    year: date.getUTCFullYear(),
  };
}

/**
 * Formats a history timestamp as an Indonesian date in the app's local
 * timezone (WIB / Asia/Jakarta by default) so late-night UTC timestamps do
 * not display on the previous day.
 */
export function formatHistoryDate(
  iso: string | null | undefined,
  timeZone: string = DEFAULT_HISTORY_TIME_ZONE,
): string {
  if (!iso) return 'Tanggal tidak tersedia';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';

  const { day, monthIndex, year } = getDatePartsInTimeZone(date, timeZone);
  const month = MONTH_NAMES[monthIndex] ?? '';
  return `${day} ${month} ${year}`;
}

function extractCommunityName(game: HistoryGameRow): string | null {
  const relation = game.communities;
  const row = Array.isArray(relation) ? relation[0] : relation;
  const name = typeof row?.name === 'string' ? row.name.trim() : '';
  return name || null;
}

/**
 * Pure builder for a history summary. Finished games trust stored
 * game_results (so shared winners each keep their winner flag); games
 * without results or active games derive totals from round scores.
 */
export function buildGameSummary({
  game,
  players,
  results,
  scores,
}: BuildGameSummaryInput): GameSummary {
  const sortedPlayers = [...(players ?? [])].sort((a, b) => a.seat - b.seat);
  const resultByPlayer = new Map<string, GameResult>();
  for (const result of results ?? []) {
    resultByPlayer.set(result.game_player_id, result);
  }

  const totals = calculatePlayerTotals(sortedPlayers, scores ?? []);

  const playersByTotal = [...sortedPlayers].sort((a, b) => {
    const diff = (totals[b.id] ?? 0) - (totals[a.id] ?? 0);
    return diff !== 0 ? diff : a.seat - b.seat;
  });

  const fallbackRanks = new Map<string, number>();
  let previousTotal: number | null = null;
  let currentRank = 1;
  playersByTotal.forEach((player, index) => {
    const total = totals[player.id] ?? 0;
    if (previousTotal === null || total !== previousTotal) {
      currentRank = index + 1;
      previousTotal = total;
    }
    fallbackRanks.set(player.id, currentRank);
  });

  const maxTotal =
    playersByTotal.length > 0 ? totals[playersByTotal[0].id] ?? 0 : 0;
  const fallbackWinners = sortedPlayers.filter(
    (player) => (totals[player.id] ?? 0) === maxTotal,
  );
  const fallbackSharedWin =
    game.status === 'finished' && fallbackWinners.length > 1;

  const summaryPlayers: GameSummaryPlayer[] = sortedPlayers.map((player) => {
    const stored = resultByPlayer.get(player.id);
    if (stored) {
      return {
        gamePlayerId: player.id,
        displayName: player.display_name,
        seat: player.seat,
        totalScore: stored.total_score,
        rank: stored.rank,
        isWinner: stored.is_winner,
        isSharedWin: stored.is_shared_win,
      };
    }

    const totalScore = totals[player.id] ?? 0;
    const isWinner =
      game.status === 'finished' &&
      sortedPlayers.length > 0 &&
      totalScore === maxTotal;

    return {
      gamePlayerId: player.id,
      displayName: player.display_name,
      seat: player.seat,
      totalScore,
      rank: fallbackRanks.get(player.id) ?? 1,
      isWinner,
      isSharedWin: isWinner && fallbackSharedWin,
    };
  });

  const winnerNames = summaryPlayers
    .filter((player) => player.isWinner)
    .map((player) => player.displayName);
  const isSharedWin =
    winnerNames.length > 1 ||
    summaryPlayers.some((player) => player.isWinner && player.isSharedWin);

  return {
    id: game.id,
    mode: game.mode,
    status: game.status,
    communityId: game.community_id,
    communityName: extractCommunityName(game),
    targetScore: game.target_score,
    startedAt: game.started_at,
    finishedAt: game.finished_at,
    createdAt: game.created_at,
    players: summaryPlayers,
    winnerNames,
    isSharedWin,
  };
}

export async function getLeaderboard(
  client: LeaderboardServiceClient,
  communityId: string,
): Promise<LeaderboardRow[]> {
  const trimmed = (communityId ?? '').trim();
  if (!trimmed) {
    throw new Error('Komunitas belum dipilih.');
  }

  const { data, error } = await client
    .from('community_leaderboard')
    .select('*')
    .eq('community_id', trimmed)
    .order('rank_position', { ascending: true });

  if (error) {
    throw new Error(error.message || 'Gagal memuat klasemen.');
  }

  return (data ?? []) as LeaderboardRow[];
}

export async function getMyHistory(
  client: LeaderboardServiceClient,
  communityId?: string,
): Promise<GameSummary[]> {
  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();
  if (sessionError) {
    throw new Error(sessionError.message || 'Gagal memeriksa sesi.');
  }
  if (!sessionData.session?.user) {
    throw new Error('Sesi diperlukan untuk melihat riwayat game.');
  }

  const trimmedCommunityId = (communityId ?? '').trim();

  const gamesQuery = client
    .from('games')
    .select('*, communities(name)')
    .in('status', [...HISTORY_STATUSES]);

  const filteredQuery = trimmedCommunityId
    ? gamesQuery.eq('community_id', trimmedCommunityId)
    : gamesQuery;

  const { data: gameData, error: gameError } = await filteredQuery.order(
    'created_at',
    { ascending: false },
  );

  if (gameError) {
    throw new Error(gameError.message || 'Gagal memuat riwayat game.');
  }

  const games = (gameData ?? []) as HistoryGameRow[];
  if (games.length === 0) return [];

  const gameIds = games.map((game) => game.id);

  const [playersResult, resultsResult] = await Promise.all([
    client
      .from('game_players')
      .select('*')
      .in('game_id', gameIds)
      .order('seat', { ascending: true }),
    client.from('game_results').select('*').in('game_id', gameIds),
  ]);

  if (playersResult.error) {
    throw new Error(
      playersResult.error.message || 'Gagal memuat pemain game.',
    );
  }
  if (resultsResult.error) {
    throw new Error(
      resultsResult.error.message || 'Gagal memuat hasil game.',
    );
  }

  const allPlayers = (playersResult.data ?? []) as GamePlayer[];
  const allResults = (resultsResult.data ?? []) as GameResult[];

  const gameIdsWithResults = new Set<string>();
  const resultsByGame = new Map<string, GameResult[]>();
  for (const result of allResults) {
    gameIdsWithResults.add(result.game_id);
    const list = resultsByGame.get(result.game_id) ?? [];
    list.push(result);
    resultsByGame.set(result.game_id, list);
  }

  const playersByGame = new Map<string, GamePlayer[]>();
  for (const player of allPlayers) {
    const list = playersByGame.get(player.game_id) ?? [];
    list.push(player);
    playersByGame.set(player.game_id, list);
  }

  const needsScoreTotals = games.filter(
    (game) => game.status === 'active' || !gameIdsWithResults.has(game.id),
  );

  let roundsByGame = new Map<string, Round[]>();
  const scoresByRound = new Map<string, RoundScore[]>();

  if (needsScoreTotals.length > 0) {
    const { data: roundsData, error: roundsError } = await client
      .from('rounds')
      .select('*')
      .in(
        'game_id',
        needsScoreTotals.map((game) => game.id),
      )
      .order('round_number', { ascending: true });

    if (roundsError) {
      throw new Error(roundsError.message || 'Gagal memuat round.');
    }

    const rounds = (roundsData ?? []) as Round[];
    for (const round of rounds) {
      const list = roundsByGame.get(round.game_id) ?? [];
      list.push(round);
      roundsByGame.set(round.game_id, list);
    }

    const roundIds = rounds.map((round) => round.id);
    if (roundIds.length > 0) {
      const { data: scoresData, error: scoresError } = await client
        .from('round_scores')
        .select('*')
        .in('round_id', roundIds);

      if (scoresError) {
        throw new Error(scoresError.message || 'Gagal memuat skor round.');
      }

      for (const score of (scoresData ?? []) as RoundScore[]) {
        const list = scoresByRound.get(score.round_id) ?? [];
        list.push(score);
        scoresByRound.set(score.round_id, list);
      }
    }
  }

  const summaries = games.map((game) => {
    const rounds = roundsByGame.get(game.id) ?? [];
    const gameScores: RoundScore[] = [];
    for (const round of rounds) {
      gameScores.push(...(scoresByRound.get(round.id) ?? []));
    }

    return buildGameSummary({
      game,
      players: playersByGame.get(game.id) ?? [],
      results: resultsByGame.get(game.id) ?? [],
      scores: gameScores,
    });
  });

  return sortHistory(summaries);
}
