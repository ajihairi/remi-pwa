// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const { createServerClientMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => createServerClientMock(...args),
}));

import { middleware } from './middleware';

type CookieToSet = {
  name: string;
  value: string;
  options: Record<string, unknown>;
};

type CookiesOptions = {
  cookies: {
    getAll(): { name: string; value: string }[];
    setAll(cookies: CookieToSet[]): void;
  };
};

function requestFor(path: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`);
}

function mockSupabaseUser(
  user: { id: string; is_anonymous?: boolean } | null,
  options: { refreshedCookies?: CookieToSet[] } = {},
) {
  createServerClientMock.mockImplementation(
    (_url: string, _key: string, clientOptions: CookiesOptions) => ({
      auth: {
        getUser: async () => {
          if (options.refreshedCookies?.length) {
            clientOptions.cookies.setAll(options.refreshedCookies);
          }
          return { data: { user }, error: null };
        },
      },
    }),
  );
}

function expectPassThrough(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(response.headers.get('location')).toBeNull();
}

describe('middleware', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    createServerClientMock.mockReset();
    mockSupabaseUser(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('pass-through for session-less visitors', () => {
    it.each(['/', '/login', '/join/abc123', '/offline'])(
      'lets session-less visitor through guest route %s',
      async (path) => {
        const response = await middleware(requestFor(path));

        expectPassThrough(response);
        expect(createServerClientMock).toHaveBeenCalledTimes(1);
      },
    );

    it.each(['/game/new', '/game/123', '/community', '/leaderboard', '/history'])(
      'lets session-less visitor through %s (no redirect)',
      async (path) => {
        const response = await middleware(requestFor(path));

        expectPassThrough(response);
        expect(createServerClientMock).toHaveBeenCalledTimes(1);
      },
    );

    it('passes session-less /game/new?mode=online through with query intact', async () => {
      const response = await middleware(requestFor('/game/new?mode=online'));

      expectPassThrough(response);
      expect(response.headers.get('location')).toBeNull();
    });
  });

  describe('pass-through for existing sessions', () => {
    it('lets anonymous session through /game/new without redirect', async () => {
      mockSupabaseUser({ id: 'anon-1', is_anonymous: true });

      const response = await middleware(requestFor('/game/new'));

      expectPassThrough(response);
    });

    it('lets anonymous session through /community and /leaderboard', async () => {
      mockSupabaseUser({ id: 'anon-1', is_anonymous: true });

      expectPassThrough(await middleware(requestFor('/community')));
      expectPassThrough(await middleware(requestFor('/leaderboard')));
    });

    it('lets registered session through /game/new without redirect', async () => {
      mockSupabaseUser({ id: 'user-1', is_anonymous: false });

      const response = await middleware(requestFor('/game/new'));

      expectPassThrough(response);
    });
  });

  describe('cookie refresh', () => {
    it('forwards refreshed session cookies onto the response', async () => {
      mockSupabaseUser(
        { id: 'anon-1', is_anonymous: true },
        {
          refreshedCookies: [
            {
              name: 'sb-access-token',
              value: 'refreshed-token',
              options: { path: '/', httpOnly: true, sameSite: 'lax' },
            },
          ],
        },
      );

      const response = await middleware(requestFor('/game/new'));

      expectPassThrough(response);
      const setCookie = response.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('sb-access-token=refreshed-token');
      expect(setCookie).toContain('Path=/');
    });

    it('passes through without calling Supabase when env is missing', async () => {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '');

      const response = await middleware(requestFor('/game/new'));

      expectPassThrough(response);
      expect(createServerClientMock).not.toHaveBeenCalled();
    });
  });
});
