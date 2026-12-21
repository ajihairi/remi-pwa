import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ensureSession } from '@/lib/auth/session';
import { listMyCommunities } from '@/lib/community/service';
import {
  createGame,
  getProfileDisplayName,
  listCommunityRosterForSetup,
} from '@/lib/game/service';
import { SetupForm } from './SetupForm';

const routerMocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerMocks.push }),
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
  createClient: () => ({}),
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

const community = {
  id: 'comm-1',
  name: 'Kopjan',
  slug: 'kopjan',
  owner_id: 'host-1',
  invite_code: 'INV12345',
  created_at: '2026-12-21T00:00:00.000Z',
};

const roster = [
  {
    id: 'roster-budi',
    community_id: 'comm-1',
    display_name: 'Budi',
    user_id: null,
    created_by: 'host-1',
    created_at: '2026-12-21T00:00:00.000Z',
  },
  {
    id: 'roster-siti',
    community_id: 'comm-1',
    display_name: 'Siti',
    user_id: null,
    created_by: 'host-1',
    created_at: '2026-12-21T00:00:00.000Z',
  },
];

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
});

afterEach(() => {
  cleanup();
});

describe('SetupForm online open seats', () => {
  it('creates an online lobby with blank non-host seats and shows open-seat placeholder', async () => {
    const user = userEvent.setup();
    render(<SetupForm />);

    await user.click(await screen.findByRole('button', { name: 'Online' }));

    expect(
      screen.getByPlaceholderText('Kosong — diisi saat join'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
    const input = vi.mocked(createGame).mock.calls[0][1];
    expect(input).toMatchObject({
      mode: 'online',
      hostPlaying: true,
      hostDisplayName: 'Budi',
      hostUserId: 'host-1',
    });
    expect(input.players).toEqual([
      { seat: 1, displayName: 'Budi', communityPlayerId: null },
      { seat: 2, displayName: '', communityPlayerId: null },
    ]);
    await waitFor(() =>
      expect(routerMocks.push).toHaveBeenCalledWith('/game/game-1'),
    );
  });

  it('sends peuncitEnabled when the Peuncit switch is turned on', async () => {
    const user = userEvent.setup();
    render(<SetupForm />);

    await screen.findByRole('button', { name: 'Online' });
    await user.type(screen.getByLabelText(/Pemain 2/), 'Siti');
    const peuncitSwitch = screen.getByRole('switch', {
      name: /Aturan Peuncit/i,
    });
    expect(peuncitSwitch).toHaveAttribute('aria-checked', 'false');
    await user.click(peuncitSwitch);
    expect(peuncitSwitch).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
    const input = vi.mocked(createGame).mock.calls[0][1];
    expect(input.peuncitEnabled).toBe(true);
  });

  it('still rejects a blank seat in local mode', async () => {
    const user = userEvent.setup();
    render(<SetupForm />);

    await screen.findByRole('button', { name: 'Online' });
    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/wajib diisi/i),
    );
    expect(createGame).not.toHaveBeenCalled();
  });
});

describe('SetupForm host roster mapping', () => {
  beforeEach(() => {
    vi.mocked(listMyCommunities).mockResolvedValue([community]);
    vi.mocked(listCommunityRosterForSetup).mockResolvedValue(roster);
  });

  async function selectCommunityAndWaitForHostMapping(user: ReturnType<typeof userEvent.setup>) {
    const communitySelect = await screen.findByLabelText('Pilih komunitas');
    await user.selectOptions(communitySelect, 'comm-1');
    const mappingSelect = await screen.findByLabelText(
      'Petakan ke roster kursi 1 (opsional)',
    );
    await waitFor(() => expect(mappingSelect).toHaveValue('roster-budi'));
    return mappingSelect;
  }

  it('filters host roster options to matching names, auto-maps, and submits the host roster id', async () => {
    const user = userEvent.setup();
    render(<SetupForm />);

    const mappingSelect = await selectCommunityAndWaitForHostMapping(user);

    const options = within(mappingSelect)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['Tidak ditautkan', 'Budi']);
    expect(options).not.toContain('Siti');

    await user.type(screen.getByLabelText(/Pemain 2/), 'Siti');
    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
    const input = vi.mocked(createGame).mock.calls[0][1];
    expect(input.players[0]).toEqual({
      seat: 1,
      displayName: 'Budi',
      communityPlayerId: 'roster-budi',
    });
    expect(input.players[1]).toMatchObject({
      seat: 2,
      displayName: 'Siti',
    });
  });

  it('allows explicitly leaving the host unlinked via Tidak ditautkan', async () => {
    const user = userEvent.setup();
    render(<SetupForm />);

    const mappingSelect = await selectCommunityAndWaitForHostMapping(user);
    await user.selectOptions(mappingSelect, '');
    expect(mappingSelect).toHaveValue('');

    await user.type(screen.getByLabelText(/Pemain 2/), 'Siti');
    await user.click(screen.getByRole('button', { name: 'Mulai' }));

    await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
    const input = vi.mocked(createGame).mock.calls[0][1];
    expect(input.players[0]).toEqual({
      seat: 1,
      displayName: 'Budi',
      communityPlayerId: null,
    });
  });

  it('disables host mapping when no roster name matches the host', async () => {
    vi.mocked(listCommunityRosterForSetup).mockResolvedValue([
      roster[1],
    ]);

    const user = userEvent.setup();
    render(<SetupForm />);

    const communitySelect = await screen.findByLabelText('Pilih komunitas');
    await user.selectOptions(communitySelect, 'comm-1');
    const mappingSelect = await screen.findByLabelText(
      'Petakan ke roster kursi 1 (opsional)',
    );

    expect(mappingSelect).toBeDisabled();
    expect(
      within(mappingSelect)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tidak ditautkan']);
    expect(
      screen.getByText(
        'Belum ada nama roster yang cocok dengan nama host.',
      ),
    ).toBeInTheDocument();
  });
});
