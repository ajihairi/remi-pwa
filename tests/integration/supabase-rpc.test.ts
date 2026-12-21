// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const hasEnv = Boolean(SUPABASE_URL && SUPABASE_KEY);

type Session = {
  client: SupabaseClient;
  userId: string;
};

function anonClient(): SupabaseClient {
  return createClient(SUPABASE_URL!, SUPABASE_KEY!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function signInAnon(): Promise<Session> {
  const client = anonClient();
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user) {
    throw new Error(`anonymous sign-in failed: ${error?.message ?? 'no user returned'}`);
  }
  return { client, userId: data.user.id };
}

const runId = randomUUID().replace(/-/g, '').slice(0, 8);
const suffix = () => randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
const joinCode = `T${suffix()}`;
const inviteCode = `INV${suffix()}`;

const TIMEOUT = 30000;

const describeIf = hasEnv ? describe : describe.skip;

describeIf('Supabase RPCs and RLS (integration)', () => {
  let A: Session;
  let B: Session;
  let C: Session;
  let D: Session;
  let E: Session;
  let F: Session;

  let gameId: string;
  let hostPlayerId: string;
  let bPlayerId: string;
  let dPlayerId: string;
  let ePlayerId: string;

  let communityId: string;
  let rosterAId: string;
  let rosterBId: string;
  let rosterUnlinkedId: string;

  beforeAll(async () => {
    [A, B, C, D, E, F] = await Promise.all([
      signInAnon(),
      signInAnon(),
      signInAnon(),
      signInAnon(),
      signInAnon(),
      signInAnon(),
    ]);

    // A creates an online step5 game in lobby with host occupying seat 1.
    const { data: game, error: gameError } = await A.client
      .from('games')
      .insert({
        host_user_id: A.userId,
        mode: 'online',
        status: 'lobby',
        score_mode: 'step5',
        target_score: 1000,
        join_code: joinCode,
        host_playing: true,
      })
      .select()
      .single();
    if (gameError || !game) {
      throw new Error(`create game failed: ${gameError?.message ?? 'no row'}`);
    }
    gameId = game.id;

    const { data: hostPlayer, error: hostPlayerError } = await A.client
      .from('game_players')
      .insert({
        game_id: gameId,
        seat: 1,
        display_name: `Host-${runId}`,
        user_id: A.userId,
        is_host: true,
      })
      .select()
      .single();
    if (hostPlayerError || !hostPlayer) {
      throw new Error(`create host player failed: ${hostPlayerError?.message ?? 'no row'}`);
    }
    hostPlayerId = hostPlayer.id;

    // A creates a community, owner membership and three roster entries.
    const { data: community, error: communityError } = await A.client
      .from('communities')
      .insert({
        name: `Community ${runId}`,
        slug: `community-${runId}`,
        owner_id: A.userId,
        invite_code: inviteCode,
      })
      .select()
      .single();
    if (communityError || !community) {
      throw new Error(`create community failed: ${communityError?.message ?? 'no row'}`);
    }
    communityId = community.id;

    const { error: memberError } = await A.client.from('community_members').insert({
      community_id: communityId,
      user_id: A.userId,
      role: 'owner',
    });
    if (memberError) {
      throw new Error(`create owner membership failed: ${memberError.message}`);
    }

    const { data: rosterRows, error: rosterError } = await A.client
      .from('community_players')
      .insert([
        { community_id: communityId, display_name: `RosterA-${runId}` },
        { community_id: communityId, display_name: `RosterB-${runId}` },
        { community_id: communityId, display_name: `Unlinked-${runId}` },
      ])
      .select();
    if (rosterError || !rosterRows || rosterRows.length !== 3) {
      throw new Error(`create roster failed: ${rosterError?.message ?? 'no rows'}`);
    }
    const byName = (name: string) => rosterRows.find((r: { display_name: string }) => r.display_name === name)!.id;
    rosterAId = byName(`RosterA-${runId}`);
    rosterBId = byName(`RosterB-${runId}`);
    rosterUnlinkedId = byName(`Unlinked-${runId}`);
  }, 60000);

  it(
    'validates join input: blank name and unknown code rejected',
    async () => {
      const blank = await B.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: '   ',
      });
      expect(blank.error?.message).toContain('name_required');

      const unknown = await F.client.rpc('join_game_by_code', {
        p_join_code: 'NOPE999',
        p_display_name: 'Ghost',
      });
      expect(unknown.error?.message).toContain('game_not_found');
    },
    TIMEOUT
  );

  it(
    'B joins lobby by code and duplicate join returns the same seat',
    async () => {
      const { data: bPlayer, error } = await B.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: ` PlayerB-${runId} `,
      });
      expect(error).toBeNull();
      expect(bPlayer).toBeTruthy();
      expect(bPlayer.seat).toBe(2);
      expect(bPlayer.user_id).toBe(B.userId);
      expect(bPlayer.display_name).toBe(`PlayerB-${runId}`);
      bPlayerId = bPlayer.id;

      const duplicate = await B.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: `PlayerB-${runId}`,
      });
      expect(duplicate.error).toBeNull();
      expect(duplicate.data.id).toBe(bPlayerId);
      expect(duplicate.data.seat).toBe(2);
    },
    TIMEOUT
  );

  it(
    'fills lobby and rejects 5th joiner with game_full',
    async () => {
      const dJoin = await D.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: `PlayerD-${runId}`,
      });
      expect(dJoin.error).toBeNull();
      expect(dJoin.data.seat).toBe(3);
      dPlayerId = dJoin.data.id;

      const eJoin = await E.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: `PlayerE-${runId}`,
      });
      expect(eJoin.error).toBeNull();
      expect(eJoin.data.seat).toBe(4);
      ePlayerId = eJoin.data.id;

      const fJoin = await F.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: `PlayerF-${runId}`,
      });
      expect(fJoin.error?.message).toContain('game_full');
    },
    TIMEOUT
  );

  it(
    'start_game is host-only; join after start rejected game_not_lobby',
    async () => {
      const nonHost = await B.client.rpc('start_game', { p_game_id: gameId });
      expect(nonHost.error?.message).toContain('not_host');

      const started = await A.client.rpc('start_game', { p_game_id: gameId });
      expect(started.error).toBeNull();
      expect(started.data.status).toBe('active');
      expect(started.data.started_at).toBeTruthy();

      const lateJoin = await F.client.rpc('join_game_by_code', {
        p_join_code: joinCode,
        p_display_name: `LateF-${runId}`,
      });
      expect(lateJoin.error?.message).toContain('game_not_lobby');
    },
    TIMEOUT
  );

  it(
    'non-host submit_round rejected not_host',
    async () => {
      const result = await B.client.rpc('submit_round', {
        p_game_id: gameId,
        p_scores: [],
        p_expected_round: 1,
      });
      expect(result.error?.message).toContain('not_host');
    },
    TIMEOUT
  );

  it(
    'step5 score 12 rejected invalid_score and missing player rejected incomplete_scores',
    async () => {
      const invalid = await A.client.rpc('submit_round', {
        p_game_id: gameId,
        p_scores: [
          { game_player_id: hostPlayerId, score: 12 },
          { game_player_id: bPlayerId, score: 100 },
          { game_player_id: dPlayerId, score: 95 },
          { game_player_id: ePlayerId, score: 80 },
        ],
        p_expected_round: 1,
      });
      expect(invalid.error?.message).toContain('invalid_score');

      const incomplete = await A.client.rpc('submit_round', {
        p_game_id: gameId,
        p_scores: [
          { game_player_id: hostPlayerId, score: 125 },
          { game_player_id: bPlayerId, score: 100 },
          { game_player_id: dPlayerId, score: 95 },
        ],
        p_expected_round: 1,
      });
      expect(incomplete.error?.message).toContain('incomplete_scores');

      // Failed validations must not create a round.
      const rounds = await A.client.from('rounds').select('id').eq('game_id', gameId);
      expect(rounds.error).toBeNull();
      expect(rounds.data).toHaveLength(0);
    },
    TIMEOUT
  );

  it(
    'host submits round 1; double submit with same expectedRound rejected stale_round',
    async () => {
      const scores = [
        { game_player_id: hostPlayerId, score: 125 },
        { game_player_id: bPlayerId, score: 100 },
        { game_player_id: dPlayerId, score: 95 },
        { game_player_id: ePlayerId, score: 80 },
      ];

      const first = await A.client.rpc('submit_round', {
        p_game_id: gameId,
        p_scores: scores,
        p_expected_round: 1,
      });
      expect(first.error).toBeNull();
      expect(first.data.round_number).toBe(1);
      expect(first.data.game_id).toBe(gameId);

      const second = await A.client.rpc('submit_round', {
        p_game_id: gameId,
        p_scores: scores,
        p_expected_round: 1,
      });
      expect(second.error?.message).toContain('stale_round');

      const rounds = await A.client.from('rounds').select('id, round_number').eq('game_id', gameId);
      expect(rounds.data).toHaveLength(1);
    },
    TIMEOUT
  );

  it(
    'unrelated session C cannot see game, players, rounds, scores, or results',
    async () => {
      const aGames = await A.client.from('games').select('id').eq('id', gameId);
      expect(aGames.data).toHaveLength(1);

      const cGames = await C.client.from('games').select('id').eq('id', gameId);
      expect(cGames.error).toBeNull();
      expect(cGames.data).toEqual([]);

      const cPlayers = await C.client.from('game_players').select('id').eq('game_id', gameId);
      expect(cPlayers.error).toBeNull();
      expect(cPlayers.data).toEqual([]);

      const cRounds = await C.client.from('rounds').select('id').eq('game_id', gameId);
      expect(cRounds.error).toBeNull();
      expect(cRounds.data).toEqual([]);

      const cScores = await C.client.from('round_scores').select('round_id');
      expect(cScores.error).toBeNull();
      expect(cScores.data).toEqual([]);

      const cResults = await C.client.from('game_results').select('game_id').eq('game_id', gameId);
      expect(cResults.error).toBeNull();
      expect(cResults.data).toEqual([]);

      const cCommunities = await C.client.from('communities').select('id').eq('id', communityId);
      expect(cCommunities.data).toEqual([]);
    },
    TIMEOUT
  );

  it(
    'join_community_by_code and link_roster_entry reject non-members',
    async () => {
      const joined = await B.client.rpc('join_community_by_code', {
        p_invite_code: inviteCode,
      });
      expect(joined.error).toBeNull();
      expect(joined.data.id).toBe(communityId);

      // Idempotent re-join.
      const joinedAgain = await B.client.rpc('join_community_by_code', {
        p_invite_code: inviteCode,
      });
      expect(joinedAgain.error).toBeNull();
      expect(joinedAgain.data.id).toBe(communityId);

      // F is authenticated but not a member of this community.
      const rejected = await A.client.rpc('link_roster_entry', {
        p_roster_id: rosterUnlinkedId,
        p_user_id: F.userId,
      });
      expect(rejected.error?.message).toContain('not_community_member');

      // Non-owner B cannot link roster entries either.
      const nonOwner = await B.client.rpc('link_roster_entry', {
        p_roster_id: rosterUnlinkedId,
        p_user_id: B.userId,
      });
      expect(nonOwner.error?.message).toContain('not_community_owner');

      // Owner can link roster entries to community members.
      const linkA = await A.client.rpc('link_roster_entry', {
        p_roster_id: rosterAId,
        p_user_id: A.userId,
      });
      expect(linkA.error).toBeNull();
      expect(linkA.data.user_id).toBe(A.userId);

      const linkB = await A.client.rpc('link_roster_entry', {
        p_roster_id: rosterBId,
        p_user_id: B.userId,
      });
      expect(linkB.error).toBeNull();
      expect(linkB.data.user_id).toBe(B.userId);
    },
    TIMEOUT
  );

  it(
    'create_community RPC rejects anonymous callers atomically',
    async () => {
      const slug = `anon-community-${runId}-${suffix().toLowerCase()}`;
      const result = await A.client.rpc('create_community', {
        p_name: `Anon Community ${runId}`,
        p_slug: slug,
        p_invite_code: `ANON${suffix()}`,
      });
      expect(result.error?.message).toContain('registered_account_required');

      // No orphan community or owner membership row was left behind.
      const check = await A.client.from('communities').select('id').eq('slug', slug);
      expect(check.error).toBeNull();
      expect(check.data).toEqual([]);

      const blank = await A.client.rpc('create_community', {
        p_name: '   ',
        p_slug: slug,
        p_invite_code: `ANON${suffix()}`,
      });
      expect(blank.error?.message).toContain('registered_account_required');
    },
    TIMEOUT
  );

  it(
    'direct round/result writes are blocked and leaderboard is isolated to members',
    async () => {
      // Direct write to rounds denied by missing privilege/policy.
      const directRound = await A.client.from('rounds').insert({
        game_id: gameId,
        round_number: 99,
      });
      expect(directRound.error).toBeTruthy();

      // Shared-win/tie flow on a second community-linked active game.
      const { data: g2, error: g2Error } = await A.client
        .from('games')
        .insert({
          host_user_id: A.userId,
          community_id: communityId,
          mode: 'local',
          status: 'active',
          score_mode: 'free',
          target_score: 500,
          host_playing: true,
        })
        .select()
        .single();
      expect(g2Error).toBeNull();
      const g2Id = g2.id;

      const { data: g2p1, error: p1Error } = await A.client
        .from('game_players')
        .insert({
          game_id: g2Id,
          seat: 1,
          display_name: `RosterA-${runId}`,
          community_player_id: rosterAId,
          user_id: A.userId,
          is_host: true,
        })
        .select()
        .single();
      expect(p1Error).toBeNull();

      const { data: g2p2, error: p2Error } = await A.client
        .from('game_players')
        .insert({
          game_id: g2Id,
          seat: 2,
          display_name: `RosterB-${runId}`,
          community_player_id: rosterBId,
        })
        .select()
        .single();
      expect(p2Error).toBeNull();

      const round = await A.client.rpc('submit_round', {
        p_game_id: g2Id,
        p_scores: [
          { game_player_id: g2p1.id, score: 500 },
          { game_player_id: g2p2.id, score: 500 },
        ],
        p_expected_round: 1,
      });
      expect(round.error).toBeNull();

      // Undo last round then resubmit the same round number.
      const undo = await A.client.rpc('undo_last_round', { p_game_id: g2Id });
      expect(undo.error).toBeNull();
      const afterUndo = await A.client.from('rounds').select('id').eq('game_id', g2Id);
      expect(afterUndo.data).toHaveLength(0);

      const resubmit = await A.client.rpc('submit_round', {
        p_game_id: g2Id,
        p_scores: [
          { game_player_id: g2p1.id, score: 500 },
          { game_player_id: g2p2.id, score: 500 },
        ],
        p_expected_round: 1,
      });
      expect(resubmit.error).toBeNull();
      expect(resubmit.data.round_number).toBe(1);

      const tieWithoutDecision = await A.client.rpc('finish_game', {
        p_game_id: g2Id,
        p_shared_win: false,
      });
      expect(tieWithoutDecision.error?.message).toContain('tie_requires_decision');

      const shared = await A.client.rpc('finish_game', {
        p_game_id: g2Id,
        p_shared_win: true,
      });
      expect(shared.error).toBeNull();
      expect(shared.data).toHaveLength(2);
      for (const row of shared.data) {
        expect(row.is_winner).toBe(true);
        expect(row.is_shared_win).toBe(true);
        expect(row.total_score).toBe(500);
      }

      const finishedGame = await A.client.from('games').select('status').eq('id', g2Id).single();
      expect(finishedGame.data?.status).toBe('finished');

      // Leaderboard visible to community members (A and B), hidden from C.
      const boardA = await A.client
        .from('community_leaderboard')
        .select('*')
        .eq('community_id', communityId);
      expect(boardA.error).toBeNull();
      const rowA = boardA.data?.find((r: { community_player_id: string }) => r.community_player_id === rosterAId);
      const rowB = boardA.data?.find((r: { community_player_id: string }) => r.community_player_id === rosterBId);
      expect(rowA).toBeTruthy();
      expect(rowB).toBeTruthy();
      expect(rowA.games_played).toBe(1);
      expect(rowA.wins).toBe(1);
      expect(rowA.total_points).toBe(500);
      expect(rowB.games_played).toBe(1);
      expect(rowB.wins).toBe(1);
      expect(rowB.total_points).toBe(500);
      expect(Math.min(rowA.rank_position, rowB.rank_position)).toBe(1);
      expect(Math.max(rowA.rank_position, rowB.rank_position)).toBe(2);

      const boardB = await B.client
        .from('community_leaderboard')
        .select('community_player_id')
        .eq('community_id', communityId);
      expect(boardB.error).toBeNull();
      expect(boardB.data?.length).toBeGreaterThanOrEqual(2);

      const boardC = await C.client
        .from('community_leaderboard')
        .select('*')
        .eq('community_id', communityId);
      expect(boardC.error).toBeNull();
      expect(boardC.data).toEqual([]);

      const cG2 = await C.client.from('games').select('id').eq('id', g2Id);
      expect(cG2.data).toEqual([]);
      const cResults = await C.client
        .from('game_results')
        .select('game_id')
        .eq('game_id', g2Id);
      expect(cResults.data).toEqual([]);
    },
    TIMEOUT
  );

  it(
    'online lobby respects max_players: open seat join succeeds and extra join rejects game_full',
    async () => {
      const host = await signInAnon();
      const joiner = await signInAnon();
      const extra = await signInAnon();
      const code = suffix();

      const { data: game, error: gameError } = await host.client
        .from('games')
        .insert({
          host_user_id: host.userId,
          mode: 'online',
          status: 'lobby',
          score_mode: 'free',
          target_score: 500,
          join_code: code,
          host_playing: true,
          max_players: 2,
        })
        .select()
        .single();
      expect(gameError).toBeNull();
      expect(game?.max_players).toBe(2);

      const { data: hostRow, error: hostRowError } = await host.client
        .from('game_players')
        .insert({
          game_id: game.id,
          seat: 1,
          display_name: `Host-${runId}`,
          user_id: host.userId,
          is_host: true,
        })
        .select()
        .single();
      expect(hostRowError).toBeNull();
      expect(hostRow).toBeTruthy();

      const joined = await joiner.client.rpc('join_game_by_code', {
        p_join_code: code,
        p_display_name: `Joiner-${runId}`,
      });
      expect(joined.error).toBeNull();
      expect(joined.data.seat).toBe(2);

      const blocked = await extra.client.rpc('join_game_by_code', {
        p_join_code: code,
        p_display_name: `Extra-${runId}`,
      });
      expect(blocked.error?.message).toContain('game_full');

      const started = await host.client.rpc('start_game', {
        p_game_id: game.id,
      });
      expect(started.error).toBeNull();
      expect(started.data.status).toBe('active');
    },
    TIMEOUT
  );

  it(
    'peuncit resets overtaken players >=100, undo restores, and finish uses effective totals',
    async () => {
      const host = await signInAnon();
      const { data: game, error: gameError } = await host.client
        .from('games')
        .insert({
          host_user_id: host.userId,
          mode: 'local',
          status: 'active',
          score_mode: 'free',
          target_score: 500,
          host_playing: true,
          max_players: 4,
          peuncit_enabled: true,
        })
        .select()
        .single();
      expect(gameError).toBeNull();
      const gid = game.id;

      const { data: players, error: playersError } = await host.client
        .from('game_players')
        .insert([
          {
            game_id: gid,
            seat: 1,
            display_name: `P1-${runId}`,
            user_id: host.userId,
            is_host: true,
          },
          { game_id: gid, seat: 2, display_name: `P2-${runId}`, is_host: false },
          { game_id: gid, seat: 3, display_name: `P3-${runId}`, is_host: false },
          { game_id: gid, seat: 4, display_name: `P4-${runId}`, is_host: false },
        ])
        .select()
        .order('seat');
      expect(playersError).toBeNull();
      const [p1, p2, p3, p4] = players as Array<{ id: string }>;

      // Round 1: A105, B85, C-40, D110 (nobody was >=100 before R1).
      const r1 = await host.client.rpc('submit_round', {
        p_game_id: gid,
        p_scores: [
          { game_player_id: p1.id, score: 105 },
          { game_player_id: p2.id, score: 85 },
          { game_player_id: p3.id, score: -40 },
          { game_player_id: p4.id, score: 110 },
        ],
        p_expected_round: 1,
      });
      expect(r1.error).toBeNull();

      // Round 2: A+20=125, B+20=105, C+225=185, D+35=145.
      // C overtakes A/B/D, but only A (105) and D (110) were >=100 before R2.
      const r2 = await host.client.rpc('submit_round', {
        p_game_id: gid,
        p_scores: [
          { game_player_id: p1.id, score: 20 },
          { game_player_id: p2.id, score: 20 },
          { game_player_id: p3.id, score: 225 },
          { game_player_id: p4.id, score: 35 },
        ],
        p_expected_round: 2,
      });
      expect(r2.error).toBeNull();

      const resetRows = await host.client
        .from('round_resets')
        .select('round_id, game_player_id, reset_amount')
        .eq('round_id', r2.data.id);
      expect(resetRows.error).toBeNull();
      expect(resetRows.data).toHaveLength(2);
      const resetByPlayer = new Map(
        (resetRows.data ?? []).map((row: { game_player_id: string; reset_amount: number }) => [
          row.game_player_id,
          row.reset_amount,
        ]),
      );
      expect(resetByPlayer.get(p1.id)).toBe(125);
      expect(resetByPlayer.get(p4.id)).toBe(145);
      expect(resetByPlayer.get(p2.id)).toBeUndefined();
      expect(resetByPlayer.get(p3.id)).toBeUndefined();

      // Undo round 2 cascades reset rows; resubmitting applies them again.
      const undone = await host.client.rpc('undo_last_round', { p_game_id: gid });
      expect(undone.error).toBeNull();
      const afterUndo = await host.client
        .from('round_resets')
        .select('*')
        .eq('round_id', r2.data.id);
      expect(afterUndo.data).toEqual([]);

      const r2Again = await host.client.rpc('submit_round', {
        p_game_id: gid,
        p_scores: [
          { game_player_id: p1.id, score: 20 },
          { game_player_id: p2.id, score: 20 },
          { game_player_id: p3.id, score: 225 },
          { game_player_id: p4.id, score: 35 },
        ],
        p_expected_round: 2,
      });
      expect(r2Again.error).toBeNull();

      // Round 3: C 185 -> 500 wins; A/B/D stay at 0/105/0.
      const r3 = await host.client.rpc('submit_round', {
        p_game_id: gid,
        p_scores: [
          { game_player_id: p1.id, score: 0 },
          { game_player_id: p2.id, score: 0 },
          { game_player_id: p3.id, score: 315 },
          { game_player_id: p4.id, score: 0 },
        ],
        p_expected_round: 3,
      });
      expect(r3.error).toBeNull();

      const finished = await host.client.rpc('finish_game', {
        p_game_id: gid,
        p_shared_win: false,
      });
      expect(finished.error).toBeNull();
      const finishedRows = (finished.data ?? []) as Array<{
        game_player_id: string;
        total_score: number;
        is_winner: boolean;
      }>;
      const resultByPlayer = new Map<
        string,
        { game_player_id: string; total_score: number; is_winner: boolean }
      >(finishedRows.map((row) => [row.game_player_id, row]));
      expect(resultByPlayer.get(p1.id)?.total_score).toBe(0);
      expect(resultByPlayer.get(p2.id)?.total_score).toBe(105);
      expect(resultByPlayer.get(p3.id)?.total_score).toBe(500);
      expect(resultByPlayer.get(p4.id)?.total_score).toBe(0);
      expect(resultByPlayer.get(p3.id)?.is_winner).toBe(true);

      // Rematch: same players/settings, fresh scores, Peuncit stays on.
      const rematch = await host.client.rpc('rematch_game', { p_game_id: gid });
      expect(rematch.error).toBeNull();
      expect(rematch.data.id).not.toBe(gid);
      expect(rematch.data.status).toBe('active');
      expect(rematch.data.peuncit_enabled).toBe(true);
      expect(rematch.data.target_score).toBe(500);
      expect(rematch.data.max_players).toBe(4);

      const rematchPlayers = await host.client
        .from('game_players')
        .select('seat, display_name')
        .eq('game_id', rematch.data.id)
        .order('seat');
      expect(rematchPlayers.error).toBeNull();
      expect(rematchPlayers.data?.map((p: { display_name: string }) => p.display_name)).toEqual([
        `P1-${runId}`,
        `P2-${runId}`,
        `P3-${runId}`,
        `P4-${runId}`,
      ]);

      const rematchRounds = await host.client
        .from('rounds')
        .select('id')
        .eq('game_id', rematch.data.id);
      expect(rematchRounds.data).toEqual([]);

      const activeRematch = await host.client.rpc('rematch_game', {
        p_game_id: rematch.data.id,
      });
      expect(activeRematch.error?.message).toContain('game_not_finished');

      const nonHostRematch = await B.client.rpc('rematch_game', {
        p_game_id: gid,
      });
      expect(nonHostRematch.error?.message).toContain('not_host');
    },
    TIMEOUT
  );
});
