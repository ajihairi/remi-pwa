import { describe, it, expect, vi } from 'vitest';
import {
  addRosterPlayer,
  claimRosterEntry,
  createCommunity,
  joinCommunityByCode,
  linkRosterToMember,
  listCommunityData,
  listMyCommunities,
  removeRosterPlayer,
  renameRosterPlayer,
  validateRosterName,
  type Community,
  type CommunityClient,
  type CommunityMember,
  type CommunityPlayer,
} from './service';

type ErrorLike = { message: string; code?: string } | null;
type Result = { data: unknown; error: ErrorLike };
type RecordedCall = { table: string; method: string; args: unknown[] };
type TableSpec = Result | ((ops: RecordedCall[]) => Result);
type RpcSpec = Result | ((args: Record<string, unknown>) => Result);

const community: Community = {
  id: 'comm-1',
  name: 'Kopjan Rumah',
  slug: 'kopjan-rumah-abc123',
  owner_id: 'user-1',
  invite_code: 'KOPJAN01',
  created_at: '2026-12-21T00:00:00.000Z',
};

const rosterPlayer: CommunityPlayer = {
  id: 'roster-1',
  community_id: 'comm-1',
  display_name: 'Budi',
  user_id: null,
  created_by: 'user-1',
  created_at: '2026-12-21T00:00:00.000Z',
};

function createFakeClient(
  options: {
    user?: { id: string; is_anonymous?: boolean } | null;
    getUserError?: { message: string } | null;
    tables?: Record<string, TableSpec>;
    rpc?: Record<string, RpcSpec>;
  } = {},
) {
  const calls: RecordedCall[] = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  const getUser = vi.fn(async () => ({
    data: {
      user:
        options.user === undefined
          ? { id: 'user-1', is_anonymous: false }
          : options.user,
    },
    error: options.getUserError ?? null,
  }));

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args });
    const spec = options.rpc?.[fn];
    if (!spec) {
      return { data: null, error: { message: `unexpected rpc ${fn}` } };
    }
    return typeof spec === 'function' ? spec(args) : spec;
  });

  function resolveTable(table: string, ops: RecordedCall[]): Result {
    const spec = options.tables?.[table];
    if (!spec) return { data: null, error: null };
    return typeof spec === 'function' ? spec(ops) : spec;
  }

  function from(table: string): any {
    const ops: RecordedCall[] = [];
    const builder: Record<string, any> = {};

    for (const method of [
      'insert',
      'update',
      'delete',
      'select',
      'eq',
      'order',
      'in',
    ]) {
      builder[method] = (...args: unknown[]) => {
        const call: RecordedCall = { table, method, args };
        ops.push(call);
        calls.push(call);
        return builder;
      };
    }

    builder.single = () => {
      const call: RecordedCall = { table, method: 'single', args: [] };
      ops.push(call);
      calls.push(call);
      return Promise.resolve(resolveTable(table, ops));
    };

    builder.then = (
      onFulfilled?: (value: Result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(resolveTable(table, ops)).then(onFulfilled, onRejected);

    return builder;
  }

  const client = {
    auth: { getUser },
    from,
    rpc,
  } as unknown as CommunityClient;

  return { client, calls, rpcCalls, getUser };
}

function callsFor(calls: RecordedCall[], table: string, method: string) {
  return calls.filter((call) => call.table === table && call.method === method);
}

describe('validateRosterName', () => {
  it('rejects empty name', () => {
    const result = validateRosterName([], '');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('rejects whitespace-only name', () => {
    const result = validateRosterName([], '   \t  ');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('rejects duplicate name case-insensitively', () => {
    expect(validateRosterName(['Budi', 'Siti'], 'budi').ok).toBe(false);
    expect(validateRosterName(['Budi', 'Siti'], '  BUDI  ').ok).toBe(false);
    expect(validateRosterName(['Budi', 'Siti'], 'SiTi').ok).toBe(false);
  });

  it('rejects names longer than 40 characters', () => {
    const result = validateRosterName([], 'x'.repeat(41));
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('accepts a valid unique name', () => {
    expect(validateRosterName(['Budi'], 'Siti')).toEqual({ ok: true });
  });

  it('accepts a 40 character name', () => {
    expect(validateRosterName([], 'x'.repeat(40)).ok).toBe(true);
  });

  it('treats surrounding whitespace as trimmed when comparing', () => {
    expect(validateRosterName([' Budi '], 'budi')).toEqual({
      ok: false,
      error: expect.any(String),
    });
  });
});

describe('createCommunity', () => {
  it('calls create_community RPC with generated slug and invite code (no direct inserts)', async () => {
    const { client, calls, rpcCalls, getUser } = createFakeClient({
      rpc: {
        create_community: { data: community, error: null },
      },
    });

    const result = await createCommunity(client, '  Kopjan Rumah  ');

    expect(result).toEqual(community);
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].fn).toBe('create_community');
    const args = rpcCalls[0].args;
    expect(args.p_name).toBe('Kopjan Rumah');
    expect(args.p_slug).toMatch(/^kopjan-rumah-[a-z0-9]{6}$/);
    expect(args.p_invite_code).toMatch(/^[A-Z0-9]{8}$/);
  });

  it('rejects empty community name without touching the database', async () => {
    const { client, calls, rpcCalls } = createFakeClient();

    await expect(createCommunity(client, '   ')).rejects.toThrow(/nama/i);
    expect(calls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects anonymous accounts before calling RPC', async () => {
    const { client, calls, rpcCalls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(createCommunity(client, 'Kopjan')).rejects.toThrow(/akun terdaftar/i);
    expect(calls).toHaveLength(0);
    expect(rpcCalls).toHaveLength(0);
  });

  it('maps duplicate slug/code RPC error to friendly retry message', async () => {
    const { client } = createFakeClient({
      rpc: {
        create_community: {
          data: null,
          error: { message: 'duplicate key value', code: '23505' },
        },
      },
    });

    await expect(createCommunity(client, 'Kopjan')).rejects.toThrow(/bentrok/i);
  });

  it('maps RPC validation errors and fallback message', async () => {
    const { client } = createFakeClient({
      rpc: {
        create_community: { data: null, error: { message: 'community_name_too_long' } },
      },
    });
    await expect(createCommunity(client, 'Kopjan')).rejects.toThrow(/maksimal 60/i);

    const fallback = createFakeClient({
      rpc: {
        create_community: { data: null, error: { message: 'unexpected failure' } },
      },
    });
    await expect(createCommunity(fallback.client, 'Kopjan')).rejects.toThrow(
      'unexpected failure',
    );
  });
});

describe('joinCommunityByCode', () => {
  it('calls join_community_by_code RPC with trimmed uppercase code', async () => {
    const { client, rpcCalls } = createFakeClient({
      rpc: {
        join_community_by_code: { data: community, error: null },
      },
    });

    const result = await joinCommunityByCode(client, '  kopjan01  ');

    expect(result).toEqual(community);
    expect(rpcCalls).toEqual([
      { fn: 'join_community_by_code', args: { p_invite_code: 'KOPJAN01' } },
    ]);
  });

  it('rejects blank code without calling RPC', async () => {
    const { client, rpcCalls } = createFakeClient();

    await expect(joinCommunityByCode(client, '   ')).rejects.toThrow(/kode/i);
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects anonymous accounts before calling RPC', async () => {
    const { client, rpcCalls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(joinCommunityByCode(client, 'KOPJAN01')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects missing session before calling RPC', async () => {
    const { client, rpcCalls } = createFakeClient({ user: null });

    await expect(joinCommunityByCode(client, 'KOPJAN01')).rejects.toThrow(/sesi/i);
    expect(rpcCalls).toHaveLength(0);
  });

  it('maps community_not_found error', async () => {
    const { client } = createFakeClient({
      rpc: {
        join_community_by_code: { data: null, error: { message: 'community_not_found' } },
      },
    });

    await expect(joinCommunityByCode(client, 'NOPE1234')).rejects.toThrow(
      /tidak ditemukan/i,
    );
  });
});

describe('addRosterPlayer', () => {
  it('inserts trimmed display name and returns created player', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        community_players: { data: rosterPlayer, error: null },
      },
    });

    const result = await addRosterPlayer(client, 'comm-1', '  Budi  ');

    expect(result).toEqual(rosterPlayer);
    const inserts = callsFor(calls, 'community_players', 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].args[0]).toEqual({
      community_id: 'comm-1',
      display_name: 'Budi',
    });
    expect(callsFor(calls, 'community_players', 'select')).toHaveLength(1);
    expect(callsFor(calls, 'community_players', 'single')).toHaveLength(1);
  });

  it('rejects blank or too-long names without inserting', async () => {
    const { client, calls } = createFakeClient();

    await expect(addRosterPlayer(client, 'comm-1', '   ')).rejects.toThrow(/nama/i);
    await expect(addRosterPlayer(client, 'comm-1', 'x'.repeat(41))).rejects.toThrow(
      /40/,
    );
    expect(calls).toHaveLength(0);
  });

  it('rejects anonymous accounts before inserting', async () => {
    const { client, calls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(addRosterPlayer(client, 'comm-1', 'Budi')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(calls).toHaveLength(0);
  });

  it('maps unique violation to duplicate name message', async () => {
    const { client } = createFakeClient({
      tables: {
        community_players: {
          data: null,
          error: { message: 'duplicate key value violates unique constraint', code: '23505' },
        },
      },
    });

    await expect(addRosterPlayer(client, 'comm-1', 'Budi')).rejects.toThrow(
      /sudah ada/i,
    );
  });
});

describe('renameRosterPlayer', () => {
  it('updates display_name by roster id', async () => {
    const updated = { ...rosterPlayer, display_name: 'Budi Baru' };
    const { client, calls } = createFakeClient({
      tables: {
        community_players: { data: updated, error: null },
      },
    });

    const result = await renameRosterPlayer(client, 'roster-1', '  Budi Baru ');

    expect(result).toEqual(updated);
    const updates = callsFor(calls, 'community_players', 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].args[0]).toEqual({ display_name: 'Budi Baru' });
    const eqs = callsFor(calls, 'community_players', 'eq');
    expect(eqs).toHaveLength(1);
    expect(eqs[0].args).toEqual(['id', 'roster-1']);
    expect(callsFor(calls, 'community_players', 'single')).toHaveLength(1);
  });

  it('rejects empty rename', async () => {
    const { client, calls } = createFakeClient();

    await expect(renameRosterPlayer(client, 'roster-1', '  ')).rejects.toThrow(/nama/i);
    expect(calls).toHaveLength(0);
  });

  it('rejects anonymous accounts before updating', async () => {
    const { client, calls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(renameRosterPlayer(client, 'roster-1', 'Budi')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(calls).toHaveLength(0);
  });
});

describe('removeRosterPlayer', () => {
  it('deletes roster row by id', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        community_players: { data: null, error: null },
      },
    });

    await removeRosterPlayer(client, 'roster-1');

    expect(callsFor(calls, 'community_players', 'delete')).toHaveLength(1);
    const eqs = callsFor(calls, 'community_players', 'eq');
    expect(eqs).toHaveLength(1);
    expect(eqs[0].args).toEqual(['id', 'roster-1']);
  });

  it('rejects anonymous accounts before deleting', async () => {
    const { client, calls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(removeRosterPlayer(client, 'roster-1')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(calls).toHaveLength(0);
  });

  it('throws when delete fails', async () => {
    const { client } = createFakeClient({
      tables: {
        community_players: {
          data: null,
          error: { message: 'violates foreign key constraint', code: '23503' },
        },
      },
    });

    await expect(removeRosterPlayer(client, 'roster-1')).rejects.toThrow(
      /tidak dapat dihapus|dipakai/i,
    );
  });
});

describe('linkRosterToMember', () => {
  it('calls link_roster_entry RPC with roster and user ids', async () => {
    const linked = { ...rosterPlayer, user_id: 'user-2' };
    const { client, rpcCalls } = createFakeClient({
      rpc: {
        link_roster_entry: { data: linked, error: null },
      },
    });

    const result = await linkRosterToMember(client, 'roster-1', 'user-2');

    expect(result).toEqual(linked);
    expect(rpcCalls).toEqual([
      {
        fn: 'link_roster_entry',
        args: { p_roster_id: 'roster-1', p_user_id: 'user-2' },
      },
    ]);
  });

  it('rejects anonymous accounts before calling link RPC', async () => {
    const { client, rpcCalls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(linkRosterToMember(client, 'roster-1', 'user-2')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(rpcCalls).toHaveLength(0);
  });

  it('maps not_community_member error', async () => {
    const { client } = createFakeClient({
      rpc: {
        link_roster_entry: { data: null, error: { message: 'not_community_member' } },
      },
    });

    await expect(linkRosterToMember(client, 'roster-1', 'outsider')).rejects.toThrow(
      /anggota komunitas/i,
    );
  });

  it('maps not_community_owner error', async () => {
    const { client } = createFakeClient({
      rpc: {
        link_roster_entry: { data: null, error: { message: 'not_community_owner' } },
      },
    });

    await expect(linkRosterToMember(client, 'roster-1', 'user-2')).rejects.toThrow(
      /pemilik komunitas/i,
    );
  });
});

describe('claimRosterEntry', () => {
  it('calls claim_roster_entry RPC with roster id', async () => {
    const claimed = { ...rosterPlayer, user_id: 'user-1' };
    const { client, rpcCalls } = createFakeClient({
      rpc: {
        claim_roster_entry: { data: claimed, error: null },
      },
    });

    const result = await claimRosterEntry(client, 'roster-1');

    expect(result).toEqual(claimed);
    expect(rpcCalls).toEqual([
      { fn: 'claim_roster_entry', args: { p_roster_id: 'roster-1' } },
    ]);
  });

  it('rejects anonymous accounts before calling claim RPC', async () => {
    const { client, rpcCalls } = createFakeClient({
      user: { id: 'anon-1', is_anonymous: true },
    });

    await expect(claimRosterEntry(client, 'roster-1')).rejects.toThrow(
      /akun terdaftar/i,
    );
    expect(rpcCalls).toHaveLength(0);
  });

  it('maps already_claimed error', async () => {
    const { client } = createFakeClient({
      rpc: {
        claim_roster_entry: { data: null, error: { message: 'already_claimed' } },
      },
    });

    await expect(claimRosterEntry(client, 'roster-1')).rejects.toThrow(
      /sudah ditautkan/i,
    );
  });

  it('maps not_community_member error', async () => {
    const { client } = createFakeClient({
      rpc: {
        claim_roster_entry: { data: null, error: { message: 'not_community_member' } },
      },
    });

    await expect(claimRosterEntry(client, 'roster-1')).rejects.toThrow(
      /anggota komunitas/i,
    );
  });
});

describe('listMyCommunities', () => {
  it('selects communities ordered by created_at ascending', async () => {
    const { client, calls } = createFakeClient({
      tables: {
        communities: { data: [community], error: null },
      },
    });

    const result = await listMyCommunities(client);

    expect(result).toEqual([community]);
    const selects = callsFor(calls, 'communities', 'select');
    expect(selects).toHaveLength(1);
    expect(selects[0].args[0]).toBe('*');
    const orders = callsFor(calls, 'communities', 'order');
    expect(orders).toHaveLength(1);
    expect(orders[0].args).toEqual(['created_at', { ascending: true }]);
  });

  it('throws when query fails', async () => {
    const { client } = createFakeClient({
      tables: {
        communities: { data: null, error: { message: 'permission denied' } },
      },
    });

    await expect(listMyCommunities(client)).rejects.toThrow('permission denied');
  });
});

describe('listCommunityData', () => {
  it('returns members with profile names and roster for community', async () => {
    const memberRow = {
      community_id: 'comm-1',
      user_id: 'user-1',
      role: 'owner',
      joined_at: '2026-12-21T00:00:00.000Z',
      profiles: { display_name: 'Budi' },
    };
    const memberWithoutProfile = {
      community_id: 'comm-1',
      user_id: 'user-2',
      role: 'member',
      joined_at: '2026-12-21T01:00:00.000Z',
      profiles: null,
    };
    const { client, calls } = createFakeClient({
      tables: {
        community_members: { data: [memberRow, memberWithoutProfile], error: null },
        community_players: { data: [rosterPlayer], error: null },
      },
    });

    const result = await listCommunityData(client, 'comm-1');

    const expectedMembers: CommunityMember[] = [
      {
        community_id: 'comm-1',
        user_id: 'user-1',
        role: 'owner',
        joined_at: '2026-12-21T00:00:00.000Z',
        display_name: 'Budi',
      },
      {
        community_id: 'comm-1',
        user_id: 'user-2',
        role: 'member',
        joined_at: '2026-12-21T01:00:00.000Z',
        display_name: 'Player',
      },
    ];
    expect(result).toEqual({
      members: expectedMembers,
      roster: [rosterPlayer],
    });

    const memberSelects = callsFor(calls, 'community_members', 'select');
    expect(memberSelects).toHaveLength(1);
    expect(String(memberSelects[0].args[0])).toContain('profiles');
    expect(callsFor(calls, 'community_members', 'eq')[0].args).toEqual([
      'community_id',
      'comm-1',
    ]);

    const playerSelects = callsFor(calls, 'community_players', 'select');
    expect(playerSelects).toHaveLength(1);
    expect(playerSelects[0].args[0]).toBe('*');
    expect(callsFor(calls, 'community_players', 'eq')[0].args).toEqual([
      'community_id',
      'comm-1',
    ]);
    expect(callsFor(calls, 'community_players', 'order')[0].args).toEqual([
      'display_name',
      { ascending: true },
    ]);
  });

  it('throws when members or roster query fails', async () => {
    const { client } = createFakeClient({
      tables: {
        community_members: { data: null, error: { message: 'members failed' } },
        community_players: { data: [], error: null },
      },
    });

    await expect(listCommunityData(client, 'comm-1')).rejects.toThrow('members failed');
  });
});
