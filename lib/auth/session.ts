export interface AuthUserLike {
  id: string;
  is_anonymous?: boolean;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

export interface AuthErrorLike {
  message: string;
}

export interface AuthClientLike {
  auth: {
    getSession(): Promise<{
      data: { session: { user: AuthUserLike } | null };
      error: AuthErrorLike | null;
    }>;
    signInAnonymously(): Promise<{
      data: { user: AuthUserLike | null; session?: unknown };
      error: AuthErrorLike | null;
    }>;
    signInWithPassword(credentials: { email: string; password: string }): Promise<{
      data: { user: AuthUserLike | null; session?: unknown };
      error: AuthErrorLike | null;
    }>;
    signUp(credentials: {
      email: string;
      password: string;
      options?: { data?: Record<string, unknown> };
    }): Promise<{
      data: { user: AuthUserLike | null; session?: unknown };
      error: AuthErrorLike | null;
    }>;
    signOut(): Promise<{ error: AuthErrorLike | null }>;
  };
}

export interface SessionInfo {
  userId: string;
  isAnonymous: boolean;
}

export type AuthActionResult =
  | { ok: true; userId: string; needsEmailConfirmation: boolean }
  | { ok: false; error: string };

export type AuthSignOutResult = { ok: true } | { ok: false; error: string };

export type AuthMode = 'signin' | 'signup';

export type AuthField = 'email' | 'password' | 'displayName';

export type AuthFormErrors = Partial<Record<AuthField, string>>;

export interface AuthFormInput {
  mode: AuthMode;
  email: string;
  password: string;
  displayName?: string;
}

export type AuthFormValidation =
  | { ok: true; email: string; password: string; displayName: string | undefined }
  | { ok: false; errors: AuthFormErrors };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;
const MAX_DISPLAY_NAME_LENGTH = 40;

/**
 * Returns the current session user, creating an anonymous session if none
 * exists. Used by pages so every client has a stable `auth.uid` for RLS.
 */
export async function ensureSession(client: AuthClientLike): Promise<SessionInfo> {
  const { data, error } = await client.auth.getSession();

  if (error) {
    throw new Error(error.message || 'Gagal memeriksa sesi.');
  }

  const existingUser = data.session?.user;
  if (existingUser) {
    return {
      userId: existingUser.id,
      isAnonymous: existingUser.is_anonymous === true,
    };
  }

  const { data: anonData, error: anonError } = await client.auth.signInAnonymously();

  if (anonError) {
    throw new Error(anonError.message || 'Gagal membuat sesi tamu.');
  }

  if (!anonData.user) {
    throw new Error('Gagal membuat sesi tamu: pengguna anonymous tidak tersedia.');
  }

  return {
    userId: anonData.user.id,
    isAnonymous: anonData.user.is_anonymous !== false,
  };
}

export async function signInWithPassword(
  client: AuthClientLike,
  email: string,
  password: string,
): Promise<AuthActionResult> {
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { ok: false, error: error.message || 'Gagal masuk.' };
  }

  if (!data.user) {
    return { ok: false, error: 'Gagal masuk: pengguna tidak tersedia.' };
  }

  return { ok: true, userId: data.user.id, needsEmailConfirmation: false };
}

export async function signUpWithPassword(
  client: AuthClientLike,
  email: string,
  password: string,
  displayName: string,
): Promise<AuthActionResult> {
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { display_name: displayName.trim() } },
  });

  if (error) {
    return { ok: false, error: error.message || 'Gagal mendaftar.' };
  }

  if (!data.user) {
    return { ok: false, error: 'Gagal mendaftar: pengguna tidak tersedia.' };
  }

  return {
    ok: true,
    userId: data.user.id,
    needsEmailConfirmation: !data.session,
  };
}

export async function signOut(client: AuthClientLike): Promise<AuthSignOutResult> {
  const { error } = await client.auth.signOut();

  if (error) {
    return { ok: false, error: error.message || 'Gagal keluar.' };
  }

  return { ok: true };
}

export function validateAuthForm(input: AuthFormInput): AuthFormValidation {
  const errors: AuthFormErrors = {};
  const email = input.email.trim();
  const displayName =
    input.mode === 'signup' ? (input.displayName ?? '').trim() : undefined;

  if (!email) {
    errors.email = 'Email wajib diisi.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Format email tidak valid.';
  }

  if (!input.password) {
    errors.password = 'Kata sandi wajib diisi.';
  } else if (input.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }

  if (input.mode === 'signup') {
    if (!displayName) {
      errors.displayName = 'Nama wajib diisi.';
    } else if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
      errors.displayName = `Nama maksimal ${MAX_DISPLAY_NAME_LENGTH} karakter.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, email, password: input.password, displayName };
}
