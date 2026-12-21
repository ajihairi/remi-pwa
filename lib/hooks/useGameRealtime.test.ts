import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGameRealtime } from './useGameRealtime';

type RealtimeOverride = Parameters<typeof useGameRealtime>[2];

function createFakeRealtime() {
  const handlers: Array<{
    type: string;
    config: {
      event?: string;
      schema?: string;
      table?: string;
      filter?: string;
    };
    callback: () => void;
  }> = [];

  const channel = {
    on: vi.fn(
      (
        type: string,
        config: {
          event?: string;
          schema?: string;
          table?: string;
          filter?: string;
        },
        callback: () => void,
      ) => {
        handlers.push({ type, config, callback });
        return channel;
      },
    ),
    subscribe: vi.fn(() => channel),
  };

  const client = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(() => Promise.resolve('ok')),
  };

  return {
    client: client as unknown as RealtimeOverride,
    channel,
    handlers,
    removeChannel: client.removeChannel,
  };
}

describe('useGameRealtime', () => {
  it('does not subscribe when gameId is null', () => {
    const realtime = createFakeRealtime();
    const onChange = vi.fn();

    const { unmount } = renderHook(() =>
      useGameRealtime(null, onChange, realtime.client),
    );

    expect(realtime.channel.on).not.toHaveBeenCalled();
    expect(realtime.channel.subscribe).not.toHaveBeenCalled();
    unmount();
    expect(realtime.removeChannel).not.toHaveBeenCalled();
  });

  it('subscribes to game tables filtered by game id and round scores without a filter', () => {
    const realtime = createFakeRealtime();
    const onChange = vi.fn();

    renderHook(() => useGameRealtime('game-1', onChange, realtime.client));

    expect(realtime.channel.on).toHaveBeenCalled();
    expect(realtime.channel.subscribe).toHaveBeenCalledTimes(1);

    const tables = realtime.handlers.map((handler) => handler.config.table);
    expect(tables).toEqual([
      'games',
      'game_players',
      'rounds',
      'round_scores',
      'game_results',
    ]);

    for (const handler of realtime.handlers) {
      expect(handler.type).toBe('postgres_changes');
      expect(handler.config.event).toBe('*');
      expect(handler.config.schema).toBe('public');
    }

    expect(realtime.handlers[0].config.filter).toBe('id=eq.game-1');
    expect(realtime.handlers[1].config.filter).toBe('game_id=eq.game-1');
    expect(realtime.handlers[2].config.filter).toBe('game_id=eq.game-1');
    expect(realtime.handlers[3].config.filter).toBeUndefined();
    expect(realtime.handlers[4].config.filter).toBe('game_id=eq.game-1');

    for (const handler of realtime.handlers) {
      onChange.mockClear();
      handler.callback();
      expect(onChange).toHaveBeenCalledTimes(1);
    }
  });

  it('uses the latest onChange callback without resubscribing', () => {
    const realtime = createFakeRealtime();
    const first = vi.fn();
    const second = vi.fn();

    const { rerender } = renderHook(
      ({ cb }) => useGameRealtime('game-1', cb, realtime.client),
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });
    expect(realtime.channel.on).toHaveBeenCalledTimes(5);

    realtime.handlers[0].callback();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('removes the channel on unmount and when gameId becomes null', () => {
    const realtime = createFakeRealtime();
    const onChange = vi.fn();

    const { rerender, unmount } = renderHook(
      ({ gameId }) => useGameRealtime(gameId, onChange, realtime.client),
      { initialProps: { gameId: 'game-1' as string | null } },
    );

    rerender({ gameId: null });
    expect(realtime.removeChannel).toHaveBeenCalledTimes(1);
    expect(realtime.removeChannel).toHaveBeenCalledWith(realtime.channel);

    rerender({ gameId: 'game-2' });
    expect(realtime.removeChannel).toHaveBeenCalledTimes(1);

    unmount();
    expect(realtime.removeChannel).toHaveBeenCalledTimes(2);
  });
});
