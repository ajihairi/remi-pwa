import type { SupabaseClient } from '@supabase/supabase-js';
import { GameRpcError, mapRpcError } from './rounds';
import type { Game } from './service';

export type GameDataClient = Pick<SupabaseClient, 'from' | 'auth' | 'rpc'>;

export interface GamePlayer {
  id: string;
  game_id: string;
  seat: number;
  display_name: string;
  community_player_id: string | null;
  user_id: string | null;
  is_host: boolean;
  joined_at?: string;
  created_at?: string;
}

export interface Round {
  id: string;
  game_id: string;
  round_number: number;
  created_by: string | null;
  created_at: string;
}

export interface RoundScore {
  round_id: string;
  game_player_id: string;
  score: number;
}

export interface RoundReset {
  round_id: string;
  game_player_id: string;
  reset_amount: number;
  created_at?: string;
}

export interface GameResult {
  game_id: string;
  game_player_id: string;
  community_player_id: string | null;
  total_score: number;
  rank: number;
  is_winner: boolean;
  is_shared_win: boolean;
}

export interface GameBundle {
  game: Game;
  players: GamePlayer[];
  rounds: Round[];
  scores: RoundScore[];
  resets: RoundReset[];
  results: GameResult[];
}

export interface SubmitRoundScore {
  gamePlayerId: string;
  score: number;
}

export class GameNotFoundError extends Error {
  constructor(
    message = 'Game tidak ditemukan atau kamu tidak punya akses ke game ini.',
  ) {
    super(message);
    this.name = 'GameNotFoundError';
  }
}

type RpcErrorLike = { message?: string | null; code?: string | null } | null;

function toRpcError(error: RpcErrorLike): GameRpcError {
  const rawMessage = (error?.message ?? '').trim();
  const mapped = mapRpcError(rawMessage || error?.code || '');
  return new GameRpcError(mapped.code, mapped.message);
}

export async function getGameBundle(
  client: GameDataClient,
  gameId: string,
): Promise<GameBundle> {
  const trimmedId = (gameId ?? '').trim();
  if (!trimmedId) {
    throw new GameNotFoundError();
  }

  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();
  if (sessionError) {
    throw new Error(sessionError.message || 'Gagal memeriksa sesi.');
  }
  if (!sessionData.session?.user) {
    throw new Error('Sesi diperlukan untuk melihat game ini.');
  }

  const { data: gameData, error: gameError } = await client
    .from('games')
    .select('*')
    .eq('id', trimmedId)
    .maybeSingle();

  if (gameError) {
    if (gameError.code === '22P02') {
      throw new GameNotFoundError();
    }
    throw new Error(gameError.message || 'Gagal memuat game.');
  }
  if (!gameData) {
    throw new GameNotFoundError();
  }

  const [playersResult, roundsResult, resultsResult] = await Promise.all([
    client
      .from('game_players')
      .select('*')
      .eq('game_id', trimmedId)
      .order('seat', { ascending: true }),
    client
      .from('rounds')
      .select('*')
      .eq('game_id', trimmedId)
      .order('round_number', { ascending: true }),
    client.from('game_results').select('*').eq('game_id', trimmedId),
  ]);

  if (playersResult.error) {
    throw new Error(
      playersResult.error.message || 'Gagal memuat daftar pemain.',
    );
  }
  if (roundsResult.error) {
    throw new Error(roundsResult.error.message || 'Gagal memuat round.');
  }
  if (resultsResult.error) {
    throw new Error(
      resultsResult.error.message || 'Gagal memuat hasil game.',
    );
  }

  const players = (playersResult.data ?? []) as GamePlayer[];
  const rounds = (roundsResult.data ?? []) as Round[];
  const results = (resultsResult.data ?? []) as GameResult[];

  let scores: RoundScore[] = [];
  let resets: RoundReset[] = [];
  const roundIds = rounds.map((round) => round.id);
  if (roundIds.length > 0) {
    const [scoreResult, resetResult] = await Promise.all([
      client.from('round_scores').select('*').in('round_id', roundIds),
      client.from('round_resets').select('*').in('round_id', roundIds),
    ]);

    if (scoreResult.error) {
      throw new Error(
        scoreResult.error.message || 'Gagal memuat skor round.',
      );
    }
    if (resetResult.error) {
      throw new Error(
        resetResult.error.message || 'Gagal memuat reset peuncit.',
      );
    }
    scores = (scoreResult.data ?? []) as RoundScore[];
    resets = (resetResult.data ?? []) as RoundReset[];
  }

  return {
    game: gameData as Game,
    players,
    rounds,
    scores,
    resets,
    results,
  };
}

export async function submitRound(
  client: GameDataClient,
  gameId: string,
  scores: SubmitRoundScore[],
  expectedRound: number,
): Promise<Round> {
  const payload = scores.map((entry) => ({
    game_player_id: entry.gamePlayerId,
    score: entry.score,
  }));

  const { data, error } = await client.rpc('submit_round', {
    p_game_id: gameId,
    p_scores: payload,
    p_expected_round: expectedRound,
  });

  if (error) {
    throw toRpcError(error);
  }

  return data as Round;
}

export async function undoLastRound(
  client: GameDataClient,
  gameId: string,
): Promise<void> {
  const { error } = await client.rpc('undo_last_round', {
    p_game_id: gameId,
  });

  if (error) {
    throw toRpcError(error);
  }
}

export async function finishGame(
  client: GameDataClient,
  gameId: string,
  sharedWin: boolean,
): Promise<GameResult[]> {
  const { data, error } = await client.rpc('finish_game', {
    p_game_id: gameId,
    p_shared_win: sharedWin,
  });

  if (error) {
    throw toRpcError(error);
  }

  return (data ?? []) as GameResult[];
}

export async function startOnlineGame(
  client: GameDataClient,
  gameId: string,
): Promise<Game> {
  const { data, error } = await client.rpc('start_game', {
    p_game_id: gameId,
  });

  if (error) {
    throw toRpcError(error);
  }

  return data as Game;
}
