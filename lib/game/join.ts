import type { SupabaseClient } from '@supabase/supabase-js';
import { GameRpcError } from './rounds';

export type JoinClient = Pick<SupabaseClient, 'rpc'>;

export interface JoinedPlayer {
  id: string;
  game_id: string;
  seat: number;
  display_name: string;
  community_player_id: string | null;
  user_id: string | null;
  is_host: boolean;
}

export interface JoinNameValidation {
  ok: boolean;
  error?: string;
}

export interface MappedJoinError {
  code: string;
  message: string;
}

const MAX_JOIN_NAME_LENGTH = 40;

const JOIN_ERROR_MESSAGES: Record<string, string> = {
  not_authenticated:
    'Sesi kamu berakhir. Muat ulang halaman lalu coba lagi.',
  game_not_found:
    'Game tidak ditemukan. Periksa kembali kode gabung lalu coba lagi.',
  game_not_lobby:
    'Game sudah dimulai atau tidak lagi berada di lobby, jadi tidak bisa diikuti.',
  game_full: 'Lobby sudah penuh (maksimal 4 pemain).',
  name_required: 'Nama wajib diisi.',
};

const JOIN_ERROR_CODES = Object.keys(JOIN_ERROR_MESSAGES);

type JoinErrorInput =
  | string
  | { message?: string | null; code?: string | null }
  | null
  | undefined;

/**
 * Validates the display name entered on the join page. Names are trimmed and
 * must be 1–40 characters.
 */
export function validateJoinName(name: unknown): JoinNameValidation {
  const trimmed = typeof name === 'string' ? name.trim() : '';

  if (!trimmed) {
    return { ok: false, error: 'Nama wajib diisi.' };
  }

  if (trimmed.length > MAX_JOIN_NAME_LENGTH) {
    return {
      ok: false,
      error: `Nama maksimal ${MAX_JOIN_NAME_LENGTH} karakter.`,
    };
  }

  return { ok: true };
}

/**
 * Maps Supabase RPC errors raised by `join_game_by_code` (which carry
 * snake_case codes in the error message) to friendly Indonesian messages.
 */
export function mapJoinError(error: JoinErrorInput): MappedJoinError {
  const raw =
    typeof error === 'string'
      ? error.trim()
      : (error?.message || error?.code || '').trim();

  for (const code of JOIN_ERROR_CODES) {
    if (raw === code || raw.includes(code)) {
      return { code, message: JOIN_ERROR_MESSAGES[code] };
    }
  }

  return {
    code: 'unknown',
    message: raw || 'Gagal bergabung ke game. Coba lagi.',
  };
}

/**
 * Joins an online game lobby using its 6-character join code.
 *
 * The `join_game_by_code` RPC is idempotent: if the current auth user already
 * has a seat in the game, the RPC returns that existing seat instead of
 * creating a duplicate, and this function simply returns it.
 */
export async function joinGameByCode(
  client: JoinClient,
  code: string,
  displayName: string,
): Promise<JoinedPlayer> {
  const normalizedCode = (code ?? '').trim().toUpperCase();
  const trimmedName = (displayName ?? '').trim();

  const { data, error } = await client.rpc('join_game_by_code', {
    p_join_code: normalizedCode,
    p_display_name: trimmedName,
  });

  if (error) {
    const mapped = mapJoinError(error);
    throw new GameRpcError(mapped.code, mapped.message);
  }

  if (!data) {
    throw new GameRpcError(
      'unknown',
      'Gagal bergabung ke game. Coba lagi.',
    );
  }

  return data as JoinedPlayer;
}
