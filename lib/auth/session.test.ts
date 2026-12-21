import { describe, it, expect, vi } from 'vitest';
import {
  ensureSession,
  signInWithPassword,
  signUpWithPassword,
  signOut,
  validateAuthForm,
  type AuthClientLike,
  type AuthUserLike,
} from './session';

type FakeOptions = {
  sessionUser?: AuthUserLike | null;
  sessionError?: { message: string } | null;
  anonUser?: AuthUserLike | null;
  anonError?: { message: string } | null;
  signInUser?: AuthUserLike | null;
  signInSession?: unknown | null;
  signInError?: { message: string } | null;
  signUpUser?: AuthUserLike | null;
  signUpSession?: unknown | null;
  signUpError?: { message: string } | null;
  signOutError?: { message: string } | null;
};

function createFakeClient(options: FakeOptions = {}) {
  const getSession = vi.fn(async () => ({
    data: {
      session: options.sessionUser ? { user: options.sessionUser } : null,
    },
    error: options.sessionError ?? null,
  }));

  const signInAnonymously = vi.fn(async () => ({
    data: {
      user: options.anonUser === undefined ? { id: 'anon-new', is_anonymous: true } : options.anonUser,
      session: null,
    },
    error: options.anonError ?? null,
  }));

  const signInWithPasswordMock = vi.fn(async () => ({
    data: {
      user: options.signInUser === undefined ? { id: 'user-1', is_anonymous: false } : options.signInUser,
      session: options.signInSession === undefined ? { access_token: 'token' } : options.signInSession,
    },
    error: options.signInError ?? null,
  }));

  const signUpMock = vi.fn(async () => ({
    data: {
      user: options.signUpUser === undefined ? { id: 'user-new', is_anonymous: false } : options.signUpUser,
      session:
        options.signUpSession === undefined ? { access_token: 'token' } : options.signUpSession,
    },
    error: options.signUpError ?? null,
  }));

  const signOutMock = vi.fn(async () => ({
    error: options.signOutError ?? null,
  }));

  const client: AuthClientLike = {
    auth: {
      getSession,
      signInAnonymously,
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
      signOut: signOutMock,
    },
  };

  return {
    client,
    mocks: {
      getSession,
      signInAnonymously,
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
      signOut: signOutMock,
    },
  };
}

describe('ensureSession', () => {
  it('returns existing registered user without creating anonymous session', async () => {
    const { client, mocks } = createFakeClient({
      sessionUser: { id: 'user-1', is_anonymous: false },
    });

    await expect(ensureSession(client)).resolves.toEqual({
      userId: 'user-1',
      isAnonymous: false,
    });
    expect(mocks.getSession).toHaveBeenCalledTimes(1);
    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });

  it('returns existing anonymous user without signing in again', async () => {
    const { client, mocks } = createFakeClient({
      sessionUser: { id: 'anon-existing', is_anonymous: true },
    });

    await expect(ensureSession(client)).resolves.toEqual({
      userId: 'anon-existing',
      isAnonymous: true,
    });
    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });

  it('treats missing is_anonymous flag as false', async () => {
    const { client } = createFakeClient({
      sessionUser: { id: 'user-legacy' },
    });

    await expect(ensureSession(client)).resolves.toEqual({
      userId: 'user-legacy',
      isAnonymous: false,
    });
  });

  it('creates anonymous session when no session exists', async () => {
    const { client, mocks } = createFakeClient({
      sessionUser: null,
      anonUser: { id: 'anon-created', is_anonymous: true },
    });

    await expect(ensureSession(client)).resolves.toEqual({
      userId: 'anon-created',
      isAnonymous: true,
    });
    expect(mocks.getSession).toHaveBeenCalledTimes(1);
    expect(mocks.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('throws when anonymous sign-in returns an error', async () => {
    const { client } = createFakeClient({
      sessionUser: null,
      anonError: { message: 'Anonymous sign-ins are disabled' },
    });

    await expect(ensureSession(client)).rejects.toThrow('Anonymous sign-ins are disabled');
  });

  it('throws when anonymous sign-in returns no user', async () => {
    const { client } = createFakeClient({
      sessionUser: null,
      anonUser: null,
    });

    await expect(ensureSession(client)).rejects.toThrow(/anonymous/i);
  });

  it('throws when getSession returns an error', async () => {
    const { client, mocks } = createFakeClient({
      sessionError: { message: 'storage failure' },
    });

    await expect(ensureSession(client)).rejects.toThrow('storage failure');
    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });
});

describe('signInWithPassword', () => {
  it('trims email and forwards password', async () => {
    const { client, mocks } = createFakeClient({
      signInUser: { id: 'user-42', is_anonymous: false },
    });

    await expect(
      signInWithPassword(client, '  host@example.com  ', 'secret1'),
    ).resolves.toEqual({ ok: true, userId: 'user-42', needsEmailConfirmation: false });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'host@example.com',
      password: 'secret1',
    });
  });

  it('returns error result on invalid credentials', async () => {
    const { client } = createFakeClient({
      signInError: { message: 'Invalid login credentials' },
      signInUser: null,
    });

    await expect(signInWithPassword(client, 'host@example.com', 'wrong-pass')).resolves.toEqual({
      ok: false,
      error: 'Invalid login credentials',
    });
  });
});

describe('signUpWithPassword', () => {
  it('passes display_name metadata to signUp', async () => {
    const { client, mocks } = createFakeClient({
      signUpUser: { id: 'user-new', is_anonymous: false },
      signUpSession: { access_token: 'token' },
    });

    await expect(
      signUpWithPassword(client, '  new@example.com ', 'secret1', '  Budi  '),
    ).resolves.toEqual({ ok: true, userId: 'user-new', needsEmailConfirmation: false });
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'secret1',
      options: { data: { display_name: 'Budi' } },
    });
  });

  it('reports needsEmailConfirmation when signUp returns no session', async () => {
    const { client } = createFakeClient({
      signUpUser: { id: 'user-pending', is_anonymous: false },
      signUpSession: null,
    });

    await expect(
      signUpWithPassword(client, 'new@example.com', 'secret1', 'Budi'),
    ).resolves.toEqual({ ok: true, userId: 'user-pending', needsEmailConfirmation: true });
  });

  it('returns error result on failed signUp', async () => {
    const { client } = createFakeClient({
      signUpError: { message: 'User already registered' },
      signUpUser: null,
    });

    await expect(
      signUpWithPassword(client, 'new@example.com', 'secret1', 'Budi'),
    ).resolves.toEqual({ ok: false, error: 'User already registered' });
  });
});

describe('signOut', () => {
  it('calls auth.signOut and returns ok', async () => {
    const { client, mocks } = createFakeClient();

    await expect(signOut(client)).resolves.toEqual({ ok: true });
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it('returns error result when signOut fails', async () => {
    const { client } = createFakeClient({
      signOutError: { message: 'network error' },
    });

    await expect(signOut(client)).resolves.toEqual({ ok: false, error: 'network error' });
  });
});

describe('validateAuthForm', () => {
  it('accepts a valid sign in form and trims email', () => {
    expect(
      validateAuthForm({
        mode: 'signin',
        email: '  host@example.com ',
        password: 'secret1',
      }),
    ).toEqual({
      ok: true,
      email: 'host@example.com',
      password: 'secret1',
      displayName: undefined,
    });
  });

  it('accepts a valid sign up form and trims display name', () => {
    expect(
      validateAuthForm({
        mode: 'signup',
        email: 'new@example.com',
        password: 'secret1',
        displayName: '  Budi Santoso ',
      }),
    ).toEqual({
      ok: true,
      email: 'new@example.com',
      password: 'secret1',
      displayName: 'Budi Santoso',
    });
  });

  it('rejects empty email', () => {
    const result = validateAuthForm({ mode: 'signin', email: '', password: 'secret1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.email).toBeTruthy();
  });

  it('rejects whitespace-only email', () => {
    const result = validateAuthForm({ mode: 'signin', email: '   ', password: 'secret1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.email).toBeTruthy();
  });

  it('rejects malformed email', () => {
    for (const email of ['abc', 'abc@', '@example.com', 'a b@example.com']) {
      const result = validateAuthForm({ mode: 'signin', email, password: 'secret1' });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.email).toBeTruthy();
    }
  });

  it('rejects empty password', () => {
    const result = validateAuthForm({ mode: 'signin', email: 'host@example.com', password: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.password).toBeTruthy();
  });

  it('rejects password shorter than 6 characters', () => {
    for (const password of ['1', '12345', '     ']) {
      const result = validateAuthForm({
        mode: 'signin',
        email: 'host@example.com',
        password,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.password).toBeTruthy();
    }
  });

  it('accepts password of exactly 6 characters', () => {
    const result = validateAuthForm({
      mode: 'signin',
      email: 'host@example.com',
      password: '123456',
    });
    expect(result.ok).toBe(true);
  });

  it('requires display name on sign up', () => {
    const result = validateAuthForm({
      mode: 'signup',
      email: 'new@example.com',
      password: 'secret1',
      displayName: '   ',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.displayName).toBeTruthy();
  });

  it('rejects display name longer than 40 characters on sign up', () => {
    const result = validateAuthForm({
      mode: 'signup',
      email: 'new@example.com',
      password: 'secret1',
      displayName: 'x'.repeat(41),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.displayName).toBeTruthy();
  });

  it('reports all field errors at once', () => {
    const result = validateAuthForm({
      mode: 'signup',
      email: '',
      password: '123',
      displayName: '',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual(
        expect.objectContaining({
          email: expect.any(String),
          password: expect.any(String),
          displayName: expect.any(String),
        }),
      );
    }
  });

  it('does not require display name on sign in', () => {
    const result = validateAuthForm({
      mode: 'signin',
      email: 'host@example.com',
      password: 'secret1',
    });
    expect(result.ok).toBe(true);
  });
});
