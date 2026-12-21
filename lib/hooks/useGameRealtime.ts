'use client';

import { useEffect, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

type RealtimeClientLike = Pick<SupabaseClient, 'channel' | 'removeChannel'>;

/**
 * Subscribes to live scoreboard changes for a game. Calls `onChange` on any
 * change to the game, its players, rounds, results, or round scores, and
 * cleans up the channel on unmount. Pass a null gameId to stay idle.
 */
export function useGameRealtime(
  gameId: string | null | undefined,
  onChange: () => void,
  clientOverride?: RealtimeClientLike,
) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!gameId) return;

    const client = clientOverride ?? createClient();
    const notify = () => onChangeRef.current();

    const channel = client
      .channel(`game:${gameId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'games',
          filter: `id=eq.${gameId}`,
        },
        notify,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_players',
          filter: `game_id=eq.${gameId}`,
        },
        notify,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rounds',
          filter: `game_id=eq.${gameId}`,
        },
        notify,
      )
      // round_scores has no game_id column, so subscribe without a row filter;
      // RLS still scopes delivered rows and the refresh refetches the bundle.
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'round_scores',
        },
        notify,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_results',
          filter: `game_id=eq.${gameId}`,
        },
        notify,
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [gameId, clientOverride]);
}
