import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ensureSession } from '@/lib/auth/session';
import { getGameBundle, type GameBundle } from '@/lib/game/queries';
import { createRematchGame } from '@/lib/game/service';
import { ScoreBoard } from './ScoreBoard';

const mocks = vi.hoisted(() => ({ push: vi.fn(), rpc: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname?: string };
    children?: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ rpc: mocks.rpc }),
}));

vi.mock('@/lib/auth/session', () => ({
  ensureSession: vi.fn(),
}));

vi.mock('@/lib/hooks/useGameRealtime', () => ({
  useGameRealtime: vi.fn(),
}));

vi.mock('@/lib/game/queries', () => ({
  GameNotFoundError: class GameNotFoundError extends Error {},
  getGameBundle: vi.fn(),
  finishGame: vi.fn(),
  startOnlineGame: vi.fn(),
  submitRound: vi.fn(),
  undoLastRound: vi.fn(),
}));

vi.mock('@/lib/game/service', () => ({
  createRematchGame: vi.fn(),
}));

function baseBundle(overrides: Partial<GameBundle> = {}): GameBundle {
  return {
    game: {
      id: 'game-1',
      host_user_id: 'host-1',
      community_id: null,
      mode: 'local',
      status: 'finished',
      score_mode: 'free',
      target_score: 500,
      join_code: null,
      host_playing: true,
      max_players: 2,
      peuncit_enabled: true,
      started_at: '2026-12-21T00:00:00.000Z',
      finished_at: '2026-12-21T00:10:00.000Z',
      created_at: '2026-12-21T00:00:00.000Z',
    },
    players: [
      {
        id: 'gp-1',
        game_id: 'game-1',
        seat: 1,
        display_name: 'Ayu',
        community_player_id: null,
        user_id: 'host-1',
        is_host: true,
      },
      {
        id: 'gp-2',
        game_id: 'game-1',
        seat: 2,
        display_name: 'Budi',
        community_player_id: null,
        user_id: null,
        is_host: false,
      },
    ],
    rounds: [
      {
        id: 'r-1',
        game_id: 'game-1',
        round_number: 1,
        created_by: 'host-1',
        created_at: '2026-12-21T00:01:00.000Z',
      },
    ],
    scores: [
      { round_id: 'r-1', game_player_id: 'gp-1', score: 150 },
      { round_id: 'r-1', game_player_id: 'gp-2', score: 500 },
    ],
    resets: [
      { round_id: 'r-1', game_player_id: 'gp-1', reset_amount: 150 },
    ],
    results: [
      {
        game_id: 'game-1',
        game_player_id: 'gp-2',
        community_player_id: null,
        total_score: 500,
        rank: 1,
        is_winner: true,
        is_shared_win: false,
      },
      {
        game_id: 'game-1',
        game_player_id: 'gp-1',
        community_player_id: null,
        total_score: 0,
        rank: 2,
        is_winner: false,
        is_shared_win: false,
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ensureSession).mockResolvedValue({
    userId: 'host-1',
    isAnonymous: false,
  });
  vi.mocked(createRematchGame).mockResolvedValue({
    id: 'game-next',
  } as Awaited<ReturnType<typeof createRematchGame>>);
});

afterEach(() => cleanup());

describe('ScoreBoard Peuncit and rematch', () => {
  it('shows Peuncit badge, reset notice, and struck round score', async () => {
    vi.mocked(getGameBundle).mockResolvedValue(
      baseBundle({
        game: {
          ...baseBundle().game,
          status: 'active',
          finished_at: null,
        },
        results: [],
      }),
    );

    render(<ScoreBoard gameId="game-1" />);

    expect(await screen.findByText(/disalip dan direset ke 0/)).toBeInTheDocument();
    expect(screen.getByText('Peuncit → 0')).toBeInTheDocument();
    expect(screen.getByText('Peuncit ≥100')).toBeInTheDocument();
  });

  it('host can start the next game with the same players from finished view', async () => {
    vi.mocked(getGameBundle).mockResolvedValue(baseBundle());
    const user = userEvent.setup();

    render(<ScoreBoard gameId="game-1" />);

    const rematchButton = await screen.findByRole('button', {
      name: 'Game selanjutnya — pemain sama',
    });
    await user.click(rematchButton);

    await waitFor(() =>
      expect(createRematchGame).toHaveBeenCalledWith(expect.anything(), 'game-1'),
    );
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/game/game-next'),
    );
  });
});
