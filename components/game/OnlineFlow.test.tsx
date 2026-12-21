import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ensureSession } from '@/lib/auth/session';
import { listMyCommunities } from '@/lib/community/service';
import {
  createGame,
  getProfileDisplayName,
  listCommunityRosterForSetup,
} from '@/lib/game/service';
import type { GamePlayer } from '@/lib/game/queries';
import { SetupForm } from './SetupForm';
import { JoinForm } from './JoinForm';
import { Lobby } from './Lobby';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  rpc: vi.fn(),
}));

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

vi.mock('@/lib/community/service', () => ({
  listMyCommunities: vi.fn(),
}));

vi.mock('@/lib/game/service', () => ({
  createGame: vi.fn(),
  getProfileDisplayName: vi.fn(),
  listCommunityRosterForSetup: vi.fn(),
}));

function player(overrides: Partial<GamePlayer>): GamePlayer {
  return {
    id: 'gp-1',
    game_id: 'game-1',
    seat: 1,
    display_name: 'Budi',
    community_player_id: null,
    user_id: 'host-1',
    is_host: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ensureSession).mockResolvedValue({
    userId: 'host-1',
    isAnonymous: false,
  });
  vi.mocked(getProfileDisplayName).mockResolvedValue('Budi');
  vi.mocked(listMyCommunities).mockResolvedValue([]);
  vi.mocked(listCommunityRosterForSetup).mockResolvedValue([]);
  vi.mocked(createGame).mockResolvedValue({
    id: 'game-1',
  } as Awaited<ReturnType<typeof createGame>>);
  mocks.rpc.mockResolvedValue({
    data: player({
      id: 'gp-2',
      seat: 2,
      display_name: 'Siti',
      user_id: 'joiner-1',
      is_host: false,
    }),
    error: null,
  });
});

afterEach(() => {
  cleanup();
});

describe('online create → join → lobby start flow (UI components)', () => {
  it('creates an online game with an open seat, joins by code, and starts once 2 seats fill', async () => {
    const user = userEvent.setup();

    // 1. Host creates online game with seat 2 open.
    const setup = render(<SetupForm />);
    await user.click(await screen.findByRole('button', { name: 'Online' }));
    expect(
      screen.getByPlaceholderText('Kosong — diisi saat join'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
    const createInput = vi.mocked(createGame).mock.calls[0][1];
    expect(createInput.mode).toBe('online');
    expect(createInput.players.map((seat) => seat.displayName)).toEqual([
      'Budi',
      '',
    ]);
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/game/game-1'),
    );
    setup.unmount();

    // 2. Joiner claims the open seat via code.
    vi.mocked(ensureSession).mockResolvedValue({
      userId: 'joiner-1',
      isAnonymous: true,
    });
    const join = render(<JoinForm code="abc234" />);
    await user.type(screen.getByLabelText('Nama pemain'), 'Siti');
    await user.click(screen.getByRole('button', { name: 'Gabung ke Lobby' }));

    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith('join_game_by_code', {
        p_join_code: 'ABC234',
        p_display_name: 'Siti',
      }),
    );
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/game/game-1'),
    );
    join.unmount();

    // 3. Lobby shows only max_players seats and enables start at 2 filled.
    const onStart = vi.fn();
    const hostOnly = [player({})];
    const lobby = render(
      <Lobby
        joinCode="ABC234"
        players={hostOnly}
        isHost
        starting={false}
        maxPlayers={2}
        onStart={onStart}
      />,
    );

    expect(screen.getByText(/Pemain di lobby \(1\/2\)/)).toBeInTheDocument();
    expect(screen.getByText('Kursi 2 kosong')).toBeInTheDocument();
    expect(screen.queryByText('Kursi 3 kosong')).toBeNull();
    const startButton = screen.getByRole('button', { name: 'Mulai Game' });
    expect(startButton).toBeDisabled();
    expect(
      screen.getByText(
        'Minimal 2 pemain dan maksimal 2 pemain untuk memulai game.',
      ),
    ).toBeInTheDocument();

    lobby.rerender(
      <Lobby
        joinCode="ABC234"
        players={[
          ...hostOnly,
          player({
            id: 'gp-2',
            seat: 2,
            display_name: 'Siti',
            user_id: 'joiner-1',
            is_host: false,
          }),
        ]}
        isHost
        starting={false}
        maxPlayers={2}
        onStart={onStart}
      />,
    );

    expect(screen.getByText(/Pemain di lobby \(2\/2\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mulai Game' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Mulai Game' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
