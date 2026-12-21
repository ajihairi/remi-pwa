import type { SupabaseClient } from '@supabase/supabase-js';
import { ensureSession } from '@/lib/auth/session';
import type { CommunityPlayer } from '@/lib/community/service';
import type { ScoreMode } from '@/lib/scoring/types';
import { GameRpcError, mapRpcError } from './rounds';
import {
  HOST_FALLBACK_NAME,
  validateGameSetup,
  type GameMode,
  type GameSetupInput,
} from './validation';

export { HOST_FALLBACK_NAME };
export type { GameMode, GameSetupInput };

export type GameClient = Pick<SupabaseClient, 'from' | 'auth' | 'rpc'>;

export type GameStatus = 'lobby' | 'active' | 'finished' | 'abandoned';

export interface Game {
  id: string;
  host_user_id: string;
  community_id: string | null;
  mode: GameMode;
  status: GameStatus;
  score_mode: ScoreMode;
  target_score: number;
  join_code: string | null;
  host_playing: boolean;
  max_players: number;
  peuncit_enabled?: boolean;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface GamePlayerRow {
  game_id: string;
  seat: number;
  display_name: string;
  community_player_id: string | null;
  user_id: string | null;
  is_host: boolean;
}

type QueryError = { message?: string | null; code?: string | null } | null;

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_CODE_LENGTH = 6;

function randomChars(length: number, alphabet: string): string {
  const values = new Uint32Array(length);
  const cryptoApi =
    typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(values);
  } else {
    for (let i = 0; i < length; i += 1) {
      values[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }

  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[values[i] % alphabet.length];
  }
  return out;
}

export function createJoinCode(): string {
  return randomChars(JOIN_CODE_LENGTH, JOIN_CODE_ALPHABET);
}

function mapWriteError(error: QueryError, fallback: string): Error {
  if (error?.code === '42501') {
    return new Error(
      'Kamu tidak dapat membuat game untuk komunitas ini.',
    );
  }
  if (error?.message && /row-level security/i.test(error.message)) {
    return new Error(
      'Kamu tidak dapat membuat game untuk komunitas ini.',
    );
  }
  return new Error(error?.message || fallback);
}

export async function getProfileDisplayName(
  client: GameClient,
  userId: string,
): Promise<string> {
  const { data, error } = await client
    .from('profiles')
    .select('display_name')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return HOST_FALLBACK_NAME;
  }

  const raw = (data as { display_name?: unknown }).display_name;
  const name = typeof raw === 'string' ? raw.trim() : '';
  return name || HOST_FALLBACK_NAME;
}

export async function listCommunityRosterForSetup(
  client: GameClient,
  communityId: string,
): Promise<CommunityPlayer[]> {
  const trimmed = communityId.trim();
  if (!trimmed) return [];

  const { data, error } = await client
    .from('community_players')
    .select('*')
    .eq('community_id', trimmed)
    .order('display_name', { ascending: true });

  if (error) {
    throw new Error(error.message || 'Gagal memuat roster komunitas.');
  }

  return (data ?? []) as CommunityPlayer[];
}

export async function createGame(
  client: GameClient,
  input: GameSetupInput,
): Promise<Game> {
  const session = await ensureSession(client);

  let hostDisplayName = (input.hostDisplayName ?? '').trim();
  if (input.hostPlaying && !hostDisplayName) {
    hostDisplayName = await getProfileDisplayName(client, session.userId);
  }

  const resolvedInput: GameSetupInput = {
    ...input,
    hostUserId: session.userId,
    hostDisplayName: hostDisplayName || HOST_FALLBACK_NAME,
  };

  const validation = validateGameSetup(resolvedInput);
  if (!validation.ok) {
    throw new Error(validation.errors.join(' '));
  }

  const sortedPlayers = [...resolvedInput.players].sort(
    (a, b) => a.seat - b.seat,
  );
  const resolvedHostName = resolvedInput.hostDisplayName || HOST_FALLBACK_NAME;
  const communityId = (resolvedInput.communityId ?? '').trim() || null;
  const isOnline = resolvedInput.mode === 'online';
  const now = new Date().toISOString();

  const gamesPayload = {
    host_user_id: session.userId,
    community_id: communityId,
    mode: resolvedInput.mode,
    status: isOnline ? 'lobby' : 'active',
    score_mode: resolvedInput.scoreMode,
    target_score: resolvedInput.targetScore,
    join_code: isOnline ? createJoinCode() : null,
    host_playing: resolvedInput.hostPlaying,
    max_players: sortedPlayers.length,
    peuncit_enabled: Boolean(resolvedInput.peuncitEnabled),
    started_at: isOnline ? null : now,
  };

  const { data: gameData, error: gameError } = await client
    .from('games')
    .insert(gamesPayload)
    .select()
    .single();

  if (gameError) {
    throw mapWriteError(gameError, 'Gagal membuat game.');
  }
  if (!gameData) {
    throw new Error('Gagal membuat game: data tidak tersedia.');
  }

  const game = gameData as Game;

  // Online host-not-playing lobbies may start with every seat open; only
  // insert rows for seats that already have a name (or the playing host seat).
  const playerRows: GamePlayerRow[] = sortedPlayers
    .filter((player) => {
      const isHostSeat = resolvedInput.hostPlaying && player.seat === 1;
      return isHostSeat || player.displayName.trim().length > 0;
    })
    .map((player) => {
      const isHostSeat = resolvedInput.hostPlaying && player.seat === 1;
      return {
        game_id: game.id,
        seat: player.seat,
        display_name: isHostSeat ? resolvedHostName : player.displayName.trim(),
        community_player_id: communityId
          ? (player.communityPlayerId ?? null)
          : null,
        user_id: isHostSeat ? session.userId : null,
        is_host: isHostSeat,
      };
    });

  if (playerRows.length > 0) {
    const { error: playersError } = await client
      .from('game_players')
      .insert(playerRows);

    if (playersError) {
      // Best-effort cleanup so a failed setup does not leave an empty game.
      try {
        await client.from('games').delete().eq('id', game.id);
      } catch {
        // Ignore cleanup failures.
      }
      throw mapWriteError(playersError, 'Gagal menambahkan pemain.');
    }
  }

  return game;
}

/**
 * Creates the next game with the same players, seat order, roster mappings,
 * community, and settings (Peuncit included), with fresh scores and a new
 * join code/lobby for online games. Only the previous host may call this.
 */
export async function createRematchGame(
  client: GameClient,
  previousGameId: string,
): Promise<Game> {
  await ensureSession(client);
  const trimmedId = (previousGameId ?? '').trim();
  if (!trimmedId) {
    throw new Error('Game tidak ditemukan.');
  }

  const { data, error } = await client.rpc('rematch_game', {
    p_game_id: trimmedId,
  });

  if (error) {
    const mapped = mapRpcError(error.message || error.code || '');
    throw new GameRpcError(mapped.code, mapped.message);
  }
  if (!data) {
    throw new Error('Gagal membuat game selanjutnya.');
  }

  return data as Game;
}
