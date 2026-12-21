import type { SupabaseClient } from '@supabase/supabase-js';

export type CommunityClient = Pick<SupabaseClient, 'from' | 'rpc' | 'auth'>;

export interface Community {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  invite_code: string;
  created_at: string;
}

export interface CommunityMember {
  community_id: string;
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  display_name: string;
}

export interface CommunityPlayer {
  id: string;
  community_id: string;
  display_name: string;
  user_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface CommunityData {
  members: CommunityMember[];
  roster: CommunityPlayer[];
}

export interface RosterNameValidation {
  ok: boolean;
  error?: string;
}

export const MAX_ROSTER_NAME_LENGTH = 40;
export const MAX_COMMUNITY_NAME_LENGTH = 60;

const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SLUG_SUFFIX_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const INVITE_CODE_LENGTH = 8;
const SLUG_SUFFIX_LENGTH = 6;

type QueryError = { message?: string | null; code?: string | null } | null;

function randomChars(length: number, alphabet: string): string {
  const values = new Uint32Array(length);
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(values);
  } else {
    for (let i = 0; i < length; i += 1) {
      values[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }

  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[values[i] % alphabet.length];
  }
  return out;
}

export function slugifyCommunityName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  return base || 'komunitas';
}

function validateRosterNameRaw(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Nama pemain wajib diisi.';
  if (trimmed.length > MAX_ROSTER_NAME_LENGTH) {
    return `Nama pemain maksimal ${MAX_ROSTER_NAME_LENGTH} karakter.`;
  }
  return null;
}

export function validateRosterName(
  existingNames: string[],
  name: string,
): RosterNameValidation {
  const trimmed = name.trim();
  const baseError = validateRosterNameRaw(name);
  if (baseError) return { ok: false, error: baseError };

  const normalized = trimmed.toLowerCase();
  const duplicate = existingNames.some(
    (existing) => existing.trim().toLowerCase() === normalized,
  );
  if (duplicate) {
    return { ok: false, error: 'Nama pemain sudah ada di roster.' };
  }

  return { ok: true };
}

function mapRpcError(error: QueryError, fallback: string): Error {
  const message = error?.message ?? '';
  switch (message) {
    case 'not_authenticated':
      return new Error('Masuk terlebih dahulu untuk melanjutkan.');
    case 'registered_account_required':
      return new Error(
        'Akun terdaftar diperlukan untuk mengelola komunitas.',
      );
    case 'community_not_found':
      return new Error('Komunitas tidak ditemukan. Periksa kode undangan.');
    case 'community_name_required':
      return new Error('Nama komunitas wajib diisi.');
    case 'community_name_too_long':
      return new Error(
        `Nama komunitas maksimal ${MAX_COMMUNITY_NAME_LENGTH} karakter.`,
      );
    case 'invalid_slug':
    case 'invalid_invite_code':
      return new Error('Gagal membuat komunitas. Coba lagi.');
    case 'roster_not_found':
      return new Error('Pemain roster tidak ditemukan.');
    case 'not_community_owner':
      return new Error('Hanya pemilik komunitas yang dapat menautkan roster.');
    case 'not_community_member':
      return new Error('Akun tujuan harus menjadi anggota komunitas ini.');
    case 'already_claimed':
      return new Error('Pemain roster sudah ditautkan ke akun lain.');
    default:
      return new Error(message || fallback);
  }
}

function mapRosterWriteError(error: QueryError, fallback: string): Error {
  if (error?.code === '23505') {
    return new Error('Nama pemain sudah ada di roster.');
  }
  if (error?.code === '23503') {
    return new Error('Pemain sudah dipakai di game dan tidak dapat dihapus.');
  }
  return new Error(error?.message || fallback);
}

async function getRegisteredUserId(client: CommunityClient): Promise<string> {
  const { data, error } = await client.auth.getUser();

  if (error) {
    throw new Error(error.message || 'Gagal memeriksa sesi.');
  }

  const user = data.user;
  if (!user) {
    throw new Error('Sesi tidak ditemukan. Masuk terlebih dahulu.');
  }
  if (user.is_anonymous === true) {
    throw new Error('Akun terdaftar diperlukan untuk mengelola komunitas.');
  }

  return user.id;
}

export async function createCommunity(
  client: CommunityClient,
  name: string,
): Promise<Community> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Nama komunitas wajib diisi.');
  }
  if (trimmed.length > MAX_COMMUNITY_NAME_LENGTH) {
    throw new Error(
      `Nama komunitas maksimal ${MAX_COMMUNITY_NAME_LENGTH} karakter.`,
    );
  }

  await getRegisteredUserId(client);
  const slug = `${slugifyCommunityName(trimmed)}-${randomChars(
    SLUG_SUFFIX_LENGTH,
    SLUG_SUFFIX_ALPHABET,
  )}`;
  const inviteCode = randomChars(INVITE_CODE_LENGTH, INVITE_CODE_ALPHABET);

  const { data: community, error } = await client.rpc('create_community', {
    p_name: trimmed,
    p_slug: slug,
    p_invite_code: inviteCode,
  });

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        'Gagal membuat komunitas karena bentrok. Coba lagi.',
      );
    }
    throw mapRpcError(error, 'Gagal membuat komunitas.');
  }
  if (!community) {
    throw new Error('Gagal membuat komunitas: data tidak tersedia.');
  }

  return community as Community;
}

export async function joinCommunityByCode(
  client: CommunityClient,
  code: string,
): Promise<Community> {
  const trimmed = code.trim();
  if (!trimmed) {
    throw new Error('Kode undangan wajib diisi.');
  }

  await getRegisteredUserId(client);

  const { data, error } = await client.rpc('join_community_by_code', {
    p_invite_code: trimmed.toUpperCase(),
  });

  if (error) {
    throw mapRpcError(error, 'Gagal bergabung ke komunitas.');
  }
  if (!data) {
    throw new Error('Gagal bergabung ke komunitas: data tidak tersedia.');
  }

  return data as Community;
}

export async function addRosterPlayer(
  client: CommunityClient,
  communityId: string,
  displayName: string,
): Promise<CommunityPlayer> {
  const nameError = validateRosterNameRaw(displayName);
  if (nameError) throw new Error(nameError);

  await getRegisteredUserId(client);

  const { data, error } = await client
    .from('community_players')
    .insert({
      community_id: communityId,
      display_name: displayName.trim(),
    })
    .select()
    .single();

  if (error) {
    throw mapRosterWriteError(error, 'Gagal menambahkan pemain roster.');
  }
  if (!data) {
    throw new Error('Gagal menambahkan pemain roster: data tidak tersedia.');
  }

  return data as CommunityPlayer;
}

export async function renameRosterPlayer(
  client: CommunityClient,
  rosterId: string,
  displayName: string,
): Promise<CommunityPlayer> {
  const nameError = validateRosterNameRaw(displayName);
  if (nameError) throw new Error(nameError);

  await getRegisteredUserId(client);

  const { data, error } = await client
    .from('community_players')
    .update({ display_name: displayName.trim() })
    .eq('id', rosterId)
    .select()
    .single();

  if (error) {
    throw mapRosterWriteError(error, 'Gagal mengganti nama pemain roster.');
  }
  if (!data) {
    throw new Error('Gagal mengganti nama pemain roster: data tidak tersedia.');
  }

  return data as CommunityPlayer;
}

export async function removeRosterPlayer(
  client: CommunityClient,
  rosterId: string,
): Promise<void> {
  await getRegisteredUserId(client);

  const { error } = await client
    .from('community_players')
    .delete()
    .eq('id', rosterId);

  if (error) {
    throw mapRosterWriteError(error, 'Gagal menghapus pemain roster.');
  }
}

export async function linkRosterToMember(
  client: CommunityClient,
  rosterId: string,
  userId: string,
): Promise<CommunityPlayer> {
  await getRegisteredUserId(client);

  const { data, error } = await client.rpc('link_roster_entry', {
    p_roster_id: rosterId,
    p_user_id: userId,
  });

  if (error) {
    throw mapRpcError(error, 'Gagal menautkan pemain roster.');
  }
  if (!data) {
    throw new Error('Gagal menautkan pemain roster: data tidak tersedia.');
  }

  return data as CommunityPlayer;
}

export async function claimRosterEntry(
  client: CommunityClient,
  rosterId: string,
): Promise<CommunityPlayer> {
  await getRegisteredUserId(client);

  const { data, error } = await client.rpc('claim_roster_entry', {
    p_roster_id: rosterId,
  });

  if (error) {
    throw mapRpcError(error, 'Gagal mengklaim pemain roster.');
  }
  if (!data) {
    throw new Error('Gagal mengklaim pemain roster: data tidak tersedia.');
  }

  return data as CommunityPlayer;
}

export async function listMyCommunities(
  client: CommunityClient,
): Promise<Community[]> {
  const { data, error } = await client
    .from('communities')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message || 'Gagal memuat daftar komunitas.');
  }

  return (data ?? []) as Community[];
}

type RawMemberRow = {
  community_id: string;
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  profiles?:
    | { display_name?: string | null }
    | Array<{ display_name?: string | null }>
    | null;
};

function extractProfileName(profiles: RawMemberRow['profiles']): string {
  const profile = Array.isArray(profiles) ? profiles[0] : profiles;
  const name = profile?.display_name?.trim();
  return name || 'Player';
}

export async function listCommunityData(
  client: CommunityClient,
  communityId: string,
): Promise<CommunityData> {
  const [membersResult, rosterResult] = await Promise.all([
    client
      .from('community_members')
      .select('community_id, user_id, role, joined_at, profiles(display_name)')
      .eq('community_id', communityId)
      .order('joined_at', { ascending: true }),
    client
      .from('community_players')
      .select('*')
      .eq('community_id', communityId)
      .order('display_name', { ascending: true }),
  ]);

  if (membersResult.error) {
    throw new Error(
      membersResult.error.message || 'Gagal memuat anggota komunitas.',
    );
  }
  if (rosterResult.error) {
    throw new Error(rosterResult.error.message || 'Gagal memuat roster.');
  }

  const members = ((membersResult.data ?? []) as RawMemberRow[]).map((row) => ({
    community_id: row.community_id,
    user_id: row.user_id,
    role: row.role,
    joined_at: row.joined_at,
    display_name: extractProfileName(row.profiles),
  }));

  return {
    members,
    roster: (rosterResult.data ?? []) as CommunityPlayer[],
  };
}
