import { isValidTargetScore } from '../scoring/score';
import type { ScoreMode } from '../scoring/types';

export type GameMode = 'local' | 'online';

export const HOST_FALLBACK_NAME = 'Pemilik';
export const MAX_PLAYER_NAME_LENGTH = 40;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export interface GameSetupPlayerInput {
  seat: number;
  displayName: string;
  communityPlayerId?: string | null;
}

export interface GameSetupInput {
  mode: GameMode;
  hostPlaying: boolean;
  hostDisplayName?: string | null;
  hostUserId?: string | null;
  players: GameSetupPlayerInput[];
  scoreMode: ScoreMode;
  targetScore: number;
  communityId?: string | null;
  peuncitEnabled?: boolean;
}

export type GameSetupValidation =
  | { ok: true }
  | { ok: false; errors: string[] };

export interface SeatCommunityMappingInput {
  seat: number;
  hostPlaying: boolean;
  hostDisplayName?: string | null;
  communityId?: string | null;
  roster: Array<{ id: string; display_name: string }>;
  mapping: Record<number, string>;
}

const VALID_SCORE_MODES: readonly ScoreMode[] = ['free', 'step5'];

/**
 * Resolves the roster id safely for a seat. The locked host seat (seat 1 when
 * hostPlaying) may only link to a roster entry whose name matches the host
 * display name, so game_players display_name and community_player_id never
 * disagree. Non-host seats may map to any roster entry.
 */
export function resolveSeatCommunityPlayerId(
  input: SeatCommunityMappingInput,
): string | null {
  const communityId = (input.communityId ?? '').trim();
  if (!communityId) return null;

  const rosterId = input.mapping[input.seat];
  if (!rosterId) return null;

  const entry = input.roster.find((item) => item.id === rosterId);
  if (!entry) return null;

  if (input.seat === 1 && input.hostPlaying) {
    const hostName = (
      (input.hostDisplayName ?? '').trim() || HOST_FALLBACK_NAME
    ).toLowerCase();
    const rosterName = entry.display_name.trim().toLowerCase();
    return rosterName && rosterName === hostName ? rosterId : null;
  }

  return rosterId;
}

export function validateGameSetup(input: GameSetupInput): GameSetupValidation {
  const errors: string[] = [];

  if (input.mode !== 'local' && input.mode !== 'online') {
    errors.push('Mode permainan tidak valid.');
  }

  const players = Array.isArray(input.players) ? input.players : [];

  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    errors.push(
      `Jumlah pemain harus ${MIN_PLAYERS}–${MAX_PLAYERS} orang.`,
    );
  }

  // Seats must be unique and contiguous starting at 1.
  const seats = players.map((player) => player.seat);
  const seatsValid =
    seats.length === players.length &&
    seats.every(
      (seat, index) =>
        Number.isInteger(seat) && seat >= 1 && seat <= players.length,
    ) &&
    new Set(seats).size === seats.length;

  if (!seatsValid) {
    errors.push('Nomor kursi pemain tidak valid.');
  }

  const hostName =
    (input.hostDisplayName ?? '').trim() || HOST_FALLBACK_NAME;

  if (input.hostPlaying) {
    const hostSeat = players.find((player) => player.seat === 1);
    if (!hostSeat) {
      errors.push('Kursi 1 khusus untuk host yang ikut main.');
    } else if (
      hostSeat.displayName.trim().toLowerCase() !== hostName.toLowerCase()
    ) {
      errors.push('Kursi 1 khusus untuk host yang ikut main.');
    }
  }

  const seenNames = new Set<string>();
  let duplicateReported = false;

  for (const player of players) {
    const name = (player.displayName ?? '').trim();
    const isLockedHostSeat = input.hostPlaying && player.seat === 1;
    if (!name) {
      // Online rooms may keep non-host seats open for joiners; local games
      // require every seat to be named before starting.
      if (input.mode === 'online' && !isLockedHostSeat) {
        continue;
      }
      errors.push(
        `Nama pemain kursi ${player.seat ?? '?'} wajib diisi.`,
      );
      continue;
    }
    if (name.length > MAX_PLAYER_NAME_LENGTH) {
      errors.push(
        `Nama pemain maksimal ${MAX_PLAYER_NAME_LENGTH} karakter.`,
      );
    }
    const normalized = name.toLowerCase();
    if (seenNames.has(normalized)) {
      if (!duplicateReported) {
        errors.push('Nama pemain harus unik.');
        duplicateReported = true;
      }
    } else {
      seenNames.add(normalized);
    }
  }

  if (!VALID_SCORE_MODES.includes(input.scoreMode)) {
    errors.push('Mode skor tidak valid.');
  }

  if (!isValidTargetScore(input.targetScore)) {
    errors.push('Target skor harus kelipatan 500 dan lebih dari 0.');
  }

  if (input.mode === 'online') {
    const hostUserId = (input.hostUserId ?? '').trim();
    if (!hostUserId) {
      errors.push('Sesi host diperlukan untuk membuat game online.');
    }
  }

  const communityId = (input.communityId ?? '').trim();
  if (
    !communityId &&
    players.some((player) => Boolean(player.communityPlayerId))
  ) {
    errors.push('Pemetaan roster memerlukan komunitas yang dipilih.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true };
}
