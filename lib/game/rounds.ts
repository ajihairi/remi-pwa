import { validateScoreInput } from '@/lib/scoring/score';
import type { ScoreMode } from '@/lib/scoring/types';

export interface RoundPlayer {
  id: string;
  seat: number;
  display_name: string;
}

export interface RoundPayloadScore {
  game_player_id: string;
  score: number;
}

export type BuildRoundPayloadResult =
  | { ok: true; payload: RoundPayloadScore[] }
  | {
      ok: false;
      errors: Record<string, string>;
      generalError: string | null;
    };

const SCORE_ERRORS: Record<string, string> = {
  'Score is required': 'Skor wajib diisi.',
  'Score must be a whole number': 'Skor harus bilangan bulat.',
  'Score is out of range': 'Skor di luar jangkauan.',
  'Score must be a multiple of 5': 'Skor harus kelipatan 5.',
};

/**
 * Validates raw round inputs for every seat and builds the RPC payload.
 * Players are always emitted in seat order so every seat is included.
 */
export function buildRoundPayload(
  players: RoundPlayer[],
  rawInputs: Record<string, string | undefined>,
  scoreMode: ScoreMode,
): BuildRoundPayloadResult {
  if (!players || players.length === 0) {
    return {
      ok: false,
      errors: {},
      generalError: 'Tidak ada pemain untuk dicatat skornya.',
    };
  }

  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const errors: Record<string, string> = {};
  const payload: RoundPayloadScore[] = [];

  for (const player of sortedPlayers) {
    const raw = rawInputs?.[player.id] ?? '';
    const validation = validateScoreInput(raw, scoreMode);

    if (!validation.ok) {
      errors[player.id] =
        SCORE_ERRORS[validation.error] ?? validation.error;
      continue;
    }

    payload.push({ game_player_id: player.id, score: validation.value });
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, generalError: null };
  }

  return { ok: true, payload };
}

export function adjustScoreInput(
  raw: string,
  direction: 1 | -1,
  scoreMode: ScoreMode,
): string {
  const trimmed = raw.trim();
  const step = scoreMode === 'step5' ? 5 : 1;
  const base = /^-?\d+$/.test(trimmed) ? Number(trimmed) : 0;
  const next = base + direction * step;
  return String(Object.is(next, -0) ? 0 : next);
}

export interface PlayerScoreLike {
  game_player_id: string;
  score: number;
}

export function calculatePlayerTotals(
  players: Array<{ id: string; seat: number }>,
  scores: PlayerScoreLike[],
): Record<string, number> {
  const totals: Record<string, number> = {};

  for (const player of players) {
    totals[player.id] = 0;
  }

  for (const entry of scores) {
    if (Object.prototype.hasOwnProperty.call(totals, entry.game_player_id)) {
      totals[entry.game_player_id] += entry.score;
    }
  }

  return totals;
}

export interface PlayerResetLike {
  game_player_id: string;
  reset_amount: number;
}

/**
 * Effective totals subtract stored Peuncit reset amounts from the raw sum of
 * round scores. Each stored reset_amount already includes all earlier scores
 * and resets up to that round, so simple subtraction is exact.
 */
export function calculateEffectivePlayerTotals(
  players: Array<{ id: string; seat: number }>,
  scores: PlayerScoreLike[],
  resets: PlayerResetLike[] = [],
): Record<string, number> {
  const totals = calculatePlayerTotals(players, scores);

  for (const reset of resets) {
    if (Object.prototype.hasOwnProperty.call(totals, reset.game_player_id)) {
      totals[reset.game_player_id] -= reset.reset_amount;
    }
  }

  return totals;
}

export interface StandingRoundLike {
  id: string;
  round_number: number;
}

export interface RoundScoreWithId extends PlayerScoreLike {
  round_id: string;
}

export interface RoundResetWithId extends PlayerResetLike {
  round_id: string;
}

export interface RoundStanding {
  totals: Record<string, number>;
  orderedPlayerIds: string[];
}

/**
 * Computes effective standings after each round (scores minus Peuncit resets
 * up to and including that round), with players ordered by total descending,
 * then seat ascending. Used to order players inside each round card by the
 * standings at that point in the game.
 */
export function calculateStandingsByRound(
  players: Array<{ id: string; seat: number }>,
  rounds: StandingRoundLike[],
  scores: RoundScoreWithId[],
  resets: RoundResetWithId[] = [],
): Map<string, RoundStanding> {
  const sortedPlayers = [...players].sort((a, b) => a.seat - b.seat);
  const sortedRounds = [...rounds].sort(
    (a, b) => a.round_number - b.round_number,
  );
  const totals: Record<string, number> = {};
  for (const player of sortedPlayers) totals[player.id] = 0;

  const scoresByRound = new Map<string, RoundScoreWithId[]>();
  for (const entry of scores) {
    const list = scoresByRound.get(entry.round_id) ?? [];
    list.push(entry);
    scoresByRound.set(entry.round_id, list);
  }
  const resetsByRound = new Map<string, RoundResetWithId[]>();
  for (const reset of resets) {
    const list = resetsByRound.get(reset.round_id) ?? [];
    list.push(reset);
    resetsByRound.set(reset.round_id, list);
  }

  const standings = new Map<string, RoundStanding>();
  for (const round of sortedRounds) {
    for (const entry of scoresByRound.get(round.id) ?? []) {
      if (Object.prototype.hasOwnProperty.call(totals, entry.game_player_id)) {
        totals[entry.game_player_id] += entry.score;
      }
    }
    for (const reset of resetsByRound.get(round.id) ?? []) {
      if (Object.prototype.hasOwnProperty.call(totals, reset.game_player_id)) {
        totals[reset.game_player_id] -= reset.reset_amount;
      }
    }
    const orderedPlayerIds = [...sortedPlayers]
      .sort(
        (a, b) =>
          (totals[b.id] ?? 0) - (totals[a.id] ?? 0) || a.seat - b.seat,
      )
      .map((player) => player.id);
    standings.set(round.id, {
      totals: { ...totals },
      orderedPlayerIds,
    });
  }
  return standings;
}

export function getSeatTotals(
  players: Array<{ id: string; seat: number }>,
  totals: Record<string, number>,
): Record<number, number> {
  const seatTotals: Record<number, number> = {};

  for (const player of players) {
    seatTotals[player.seat] = totals[player.id] ?? 0;
  }

  return seatTotals;
}

export class GameRpcError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GameRpcError';
    this.code = code;
  }
}

const RPC_ERROR_MESSAGES: Record<string, string> = {
  not_authenticated:
    'Sesi kamu berakhir. Muat ulang halaman lalu coba lagi.',
  game_not_found: 'Game tidak ditemukan.',
  not_host: 'Hanya host yang dapat mengubah skor game ini.',
  not_active: 'Game ini sudah tidak aktif.',
  stale_round:
    'Round sudah berubah. Data disegarkan — coba simpan round lagi.',
  invalid_score: 'Skor tidak valid untuk mode skor game ini.',
  incomplete_scores: 'Skor semua pemain wajib diisi.',
  target_not_reached:
    'Target skor belum tercapai. Lanjutkan round sampai ada pemain mencapai target.',
  tie_requires_decision:
    'Skor seri di puncak. Pilih selesai bersama atau lanjut satu round.',
  game_not_lobby: 'Game tidak berada di lobby.',
  invalid_player_count: 'Jumlah pemain harus 2–4 orang untuk memulai game.',
  game_full: 'Lobby sudah penuh.',
  name_required: 'Nama wajib diisi.',
  game_not_finished:
    'Game selanjutnya hanya bisa dibuat setelah game ini selesai.',
  join_code_generation_failed:
    'Gagal membuat kode lobby baru. Coba lagi.',
};

const RPC_ERROR_CODES = Object.keys(RPC_ERROR_MESSAGES);

export interface MappedRpcError {
  code: string;
  message: string;
}

/**
 * Normalizes Supabase RPC errors (which carry snake_case codes in the message)
 * into a stable code plus a friendly Indonesian message.
 */
export function mapRpcError(message: string | null | undefined): MappedRpcError {
  const raw = (message ?? '').trim();

  for (const code of RPC_ERROR_CODES) {
    if (raw === code || raw.includes(code)) {
      return { code, message: RPC_ERROR_MESSAGES[code] };
    }
  }

  return {
    code: 'unknown',
    message: raw || 'Terjadi kesalahan. Coba lagi.',
  };
}
