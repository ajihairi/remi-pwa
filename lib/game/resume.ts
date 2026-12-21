import type { SupabaseClient } from '@supabase/supabase-js';
import type { GameMode, GameStatus } from './service';

export type ResumeClient = Pick<SupabaseClient, 'from'>;

export interface ResumableGame {
  id: string;
  mode: GameMode;
  status: Extract<GameStatus, 'active' | 'lobby'>;
  score_mode: 'free' | 'step5';
  target_score: number;
  join_code: string | null;
  peuncit_enabled: boolean;
  host_playing: boolean;
  max_players: number;
  created_at: string;
  players: string[];
}

type GameRow = {
  id: string;
  mode: GameMode;
  status: string;
  score_mode: 'free' | 'step5';
  target_score: number;
  join_code: string | null;
  peuncit_enabled?: boolean;
  host_playing: boolean;
  max_players: number;
  created_at: string;
};

type PlayerRow = {
  game_id: string;
  seat: number;
  display_name: string;
};

const RESUMABLE_STATUSES = ['active', 'lobby'] as const;

export const MAX_RESUMABLE_GAMES = 3;

/**
 * Lists in-progress games the current user can continue: games they host
 * plus games they joined as a participant. RLS still scopes every query.
 */
export async function listResumableGames(
  client: ResumeClient,
  userId: string,
): Promise<ResumableGame[]> {
  const uid = (userId ?? '').trim();
  if (!uid) return [];

  const [hostResult, participationResult] = await Promise.all([
    client
      .from('games')
      .select('*')
      .eq('host_user_id', uid)
      .in('status', [...RESUMABLE_STATUSES])
      .order('created_at', { ascending: false }),
    client.from('game_players').select('game_id').eq('user_id', uid),
  ]);

  if (hostResult.error) {
    throw new Error(
      hostResult.error.message || 'Gagal memuat game yang bisa dilanjutkan.',
    );
  }
  if (participationResult.error) {
    throw new Error(
      participationResult.error.message ||
        'Gagal memuat keikutsertaan game.',
    );
  }

  const gamesById = new Map<string, GameRow>();
  for (const row of (hostResult.data ?? []) as GameRow[]) {
    gamesById.set(row.id, row);
  }

  const participantGameIds = Array.from(
    new Set(
      ((participationResult.data ?? []) as Array<{ game_id: string }>)
        .map((row) => row.game_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ).filter((id) => !gamesById.has(id));

  if (participantGameIds.length > 0) {
    const { data, error } = await client
      .from('games')
      .select('*')
      .in('id', participantGameIds)
      .in('status', [...RESUMABLE_STATUSES])
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(
        error.message || 'Gagal memuat game yang bisa dilanjutkan.',
      );
    }
    for (const row of (data ?? []) as GameRow[]) {
      gamesById.set(row.id, row);
    }
  }

  const gameIds = Array.from(gamesById.keys());
  if (gameIds.length === 0) return [];

  const { data: playerData, error: playerError } = await client
    .from('game_players')
    .select('game_id, seat, display_name')
    .in('game_id', gameIds)
    .order('seat', { ascending: true });

  if (playerError) {
    throw new Error(
      playerError.message || 'Gagal memuat pemain game.',
    );
  }

  const playersByGame = new Map<string, string[]>();
  for (const row of (playerData ?? []) as PlayerRow[]) {
    const list = playersByGame.get(row.game_id) ?? [];
    list.push(row.display_name);
    playersByGame.set(row.game_id, list);
  }

  return Array.from(gamesById.values())
    .filter(
      (game): game is GameRow & { status: 'active' | 'lobby' } =>
        game.status === 'active' || game.status === 'lobby',
    )
    .map((game) => ({
      id: game.id,
      mode: game.mode,
      status: game.status,
      score_mode: game.score_mode,
      target_score: game.target_score,
      join_code: game.join_code,
      peuncit_enabled: Boolean(game.peuncit_enabled),
      host_playing: game.host_playing,
      max_players: game.max_players,
      created_at: game.created_at,
      players: playersByGame.get(game.id) ?? [],
    }))
    .sort((a, b) => {
      // Active games first, then newest first.
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    })
    .slice(0, MAX_RESUMABLE_GAMES);
}
