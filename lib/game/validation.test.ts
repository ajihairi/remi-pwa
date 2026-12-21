import { describe, it, expect } from 'vitest';
import {
  resolveSeatCommunityPlayerId,
  validateGameSetup,
  type GameSetupInput,
  type GameSetupPlayerInput,
} from './validation';

function players(count: number, names?: string[]): GameSetupPlayerInput[] {
  return Array.from({ length: count }, (_, index) => ({
    seat: index + 1,
    displayName: names?.[index] ?? `Pemain ${index + 1}`,
  }));
}

function baseInput(overrides: Partial<GameSetupInput> = {}): GameSetupInput {
  return {
    mode: 'local',
    hostPlaying: false,
    hostDisplayName: 'Budi',
    hostUserId: 'user-1',
    players: players(2, ['Budi', 'Siti']),
    scoreMode: 'free',
    targetScore: 500,
    communityId: null,
    ...overrides,
  };
}

describe('validateGameSetup', () => {
  describe('player count', () => {
    it('rejects 1 player', () => {
      const result = validateGameSetup(
        baseInput({ hostPlaying: false, players: players(1) }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
    });

    it('rejects 5 players', () => {
      const result = validateGameSetup(
        baseInput({
          hostPlaying: false,
          players: players(5, ['A', 'B', 'C', 'D', 'E']),
        }),
      );
      expect(result.ok).toBe(false);
    });

    it('accepts 2, 3, and 4 players', () => {
      for (const count of [2, 3, 4]) {
        const result = validateGameSetup(
          baseInput({
            hostPlaying: false,
            players: players(count, ['A', 'B', 'C', 'D'].slice(0, count)),
          }),
        );
        expect(result).toEqual({ ok: true });
      }
    });

    it('rejects non-contiguous or duplicate seats', () => {
      const result = validateGameSetup(
        baseInput({
          players: [
            { seat: 1, displayName: 'A' },
            { seat: 3, displayName: 'B' },
          ],
        }),
      );
      expect(result.ok).toBe(false);
    });
  });

  describe('display names', () => {
    it('rejects empty and whitespace-only names', () => {
      expect(
        validateGameSetup(
          baseInput({ players: players(2, ['Budi', '   ']) }),
        ).ok,
      ).toBe(false);
      expect(
        validateGameSetup(baseInput({ players: players(2, ['', 'Siti']) })).ok,
      ).toBe(false);
    });

    it('rejects names longer than 40 characters', () => {
      expect(
        validateGameSetup(
          baseInput({ players: players(2, ['x'.repeat(41), 'Siti']) }),
        ).ok,
      ).toBe(false);
      expect(
        validateGameSetup(
          baseInput({ players: players(2, ['x'.repeat(40), 'Siti']) }),
        ).ok,
      ).toBe(true);
    });

    it('rejects duplicate names case-insensitively after trimming', () => {
      expect(
        validateGameSetup(
          baseInput({ players: players(2, ['Budi', ' budi ']) }),
        ).ok,
      ).toBe(false);
    });
  });

  describe('host playing', () => {
    it('requires host to occupy seat 1 when hostPlaying is true', () => {
      const result = validateGameSetup(
        baseInput({
          hostPlaying: true,
          hostDisplayName: 'Budi',
          players: players(2, ['Siti', 'Andi']),
        }),
      );
      expect(result.ok).toBe(false);
    });

    it('accepts host name at seat 1 plus manual remaining seats', () => {
      const result = validateGameSetup(
        baseInput({
          hostPlaying: true,
          hostDisplayName: 'Budi',
          players: players(3, ['Budi', 'Siti', 'Andi']),
        }),
      );
      expect(result).toEqual({ ok: true });
    });

    it('allows any manual names in all seats when host is scorekeeper only', () => {
      const result = validateGameSetup(
        baseInput({
          hostPlaying: false,
          players: players(2, ['Pemain A', 'Pemain B']),
        }),
      );
      expect(result).toEqual({ ok: true });
    });

    it('uses fallback host name when hostDisplayName is blank', () => {
      const result = validateGameSetup(
        baseInput({
          hostPlaying: true,
          hostDisplayName: '  ',
          players: players(2, ['Pemilik', 'Siti']),
        }),
      );
      expect(result).toEqual({ ok: true });
    });
  });

  describe('online open seats', () => {
    it('accepts blank non-host seats in online mode', () => {
      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: true,
            hostDisplayName: 'Budi',
            players: [
              { seat: 1, displayName: 'Budi' },
              { seat: 2, displayName: '' },
            ],
          }),
        ),
      ).toEqual({ ok: true });

      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: false,
            players: [
              { seat: 1, displayName: '' },
              { seat: 2, displayName: '   ' },
            ],
          }),
        ),
      ).toEqual({ ok: true });
    });

    it('accepts partially filled online seats and still validates filled names', () => {
      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: true,
            hostDisplayName: 'Budi',
            players: [
              { seat: 1, displayName: 'Budi' },
              { seat: 2, displayName: '' },
              { seat: 3, displayName: 'Siti' },
            ],
          }),
        ),
      ).toEqual({ ok: true });

      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: false,
            players: [
              { seat: 1, displayName: 'Andi' },
              { seat: 2, displayName: ' andi ' },
            ],
          }),
        ).ok,
      ).toBe(false);

      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: false,
            players: [
              { seat: 1, displayName: 'x'.repeat(41) },
              { seat: 2, displayName: '' },
            ],
          }),
        ).ok,
      ).toBe(false);
    });

    it('rejects blank seats in local mode and requires host name when host plays', () => {
      expect(
        validateGameSetup(
          baseInput({
            mode: 'local',
            hostPlaying: false,
            players: [
              { seat: 1, displayName: 'Andi' },
              { seat: 2, displayName: '' },
            ],
          }),
        ).ok,
      ).toBe(false);

      expect(
        validateGameSetup(
          baseInput({
            mode: 'online',
            hostPlaying: true,
            hostDisplayName: 'Budi',
            players: [
              { seat: 1, displayName: '' },
              { seat: 2, displayName: '' },
            ],
          }),
        ).ok,
      ).toBe(false);
    });
  });

  describe('score mode and target', () => {
    it('accepts free and step5 score modes', () => {
      expect(validateGameSetup(baseInput({ scoreMode: 'free' })).ok).toBe(true);
      expect(validateGameSetup(baseInput({ scoreMode: 'step5' })).ok).toBe(
        true,
      );
    });

    it('rejects unknown score mode', () => {
      expect(
        validateGameSetup(
          baseInput({ scoreMode: 'invalid' as unknown as 'free' }),
        ).ok,
      ).toBe(false);
    });

    it('rejects target 750', () => {
      expect(validateGameSetup(baseInput({ targetScore: 750 })).ok).toBe(false);
    });

    it('rejects target 0 and negative targets', () => {
      expect(validateGameSetup(baseInput({ targetScore: 0 })).ok).toBe(false);
      expect(validateGameSetup(baseInput({ targetScore: -500 })).ok).toBe(
        false,
      );
    });

    it('accepts target multiples of 500', () => {
      for (const targetScore of [500, 1000, 1500, 2000]) {
        expect(validateGameSetup(baseInput({ targetScore }))).toEqual({
          ok: true,
        });
      }
    });
  });

  describe('mode and host session', () => {
    it('rejects online setup without a host session', () => {
      const result = validateGameSetup(
        baseInput({ mode: 'online', hostUserId: null }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.some((error) => /sesi/i.test(error))).toBe(true);
      }
    });

    it('accepts online setup with a host session', () => {
      const result = validateGameSetup(
        baseInput({ mode: 'online', hostUserId: 'user-1' }),
      );
      expect(result).toEqual({ ok: true });
    });

    it('accepts local setup without host session', () => {
      const result = validateGameSetup(
        baseInput({ mode: 'local', hostUserId: null }),
      );
      expect(result).toEqual({ ok: true });
    });

    it('rejects unknown mode', () => {
      expect(
        validateGameSetup(baseInput({ mode: 'solo' as unknown as 'local' })).ok,
      ).toBe(false);
    });
  });

  describe('community roster mapping', () => {
    it('rejects roster mapping without selected community', () => {
      const result = validateGameSetup(
        baseInput({
          communityId: null,
          players: [
            { seat: 1, displayName: 'Budi', communityPlayerId: 'roster-1' },
            { seat: 2, displayName: 'Siti' },
          ],
        }),
      );
      expect(result.ok).toBe(false);
    });

    it('accepts roster mapping and guest names when community selected', () => {
      const result = validateGameSetup(
        baseInput({
          communityId: 'comm-1',
          players: [
            { seat: 1, displayName: 'Budi', communityPlayerId: 'roster-1' },
            { seat: 2, displayName: 'Tamu' },
          ],
        }),
      );
      expect(result).toEqual({ ok: true });
    });
  });
});

describe('resolveSeatCommunityPlayerId', () => {
  const roster = [
    { id: 'roster-budi', display_name: 'Budi' },
    { id: 'roster-siti', display_name: 'Siti' },
  ];

  function resolve(
    overrides: Partial<Parameters<typeof resolveSeatCommunityPlayerId>[0]> = {},
  ) {
    return resolveSeatCommunityPlayerId({
      seat: 1,
      hostPlaying: true,
      hostDisplayName: 'Budi',
      communityId: 'comm-1',
      roster,
      mapping: {},
      ...overrides,
    });
  }

  it('returns null when no community or no mapping selected', () => {
    expect(resolve({ mapping: { 1: 'roster-budi' }, communityId: null })).toBeNull();
    expect(resolve({ mapping: {} })).toBeNull();
  });

  it('drops mismatched roster mapping for the locked host seat', () => {
    expect(resolve({ mapping: { 1: 'roster-siti' } })).toBeNull();
  });

  it('keeps roster mapping for host seat when roster name matches host name', () => {
    expect(
      resolve({
        hostDisplayName: '  budi  ',
        mapping: { 1: 'roster-budi' },
      }),
    ).toBe('roster-budi');
  });

  it('drops unknown roster ids', () => {
    expect(resolve({ mapping: { 1: 'roster-missing' } })).toBeNull();
  });

  it('allows arbitrary roster mapping for seat 1 when host is not playing', () => {
    expect(
      resolve({
        hostPlaying: false,
        mapping: { 1: 'roster-siti' },
      }),
    ).toBe('roster-siti');
  });

  it('allows arbitrary roster mapping for non-host seats', () => {
    expect(
      resolve({
        seat: 2,
        mapping: { 2: 'roster-siti' },
      }),
    ).toBe('roster-siti');
  });
});
