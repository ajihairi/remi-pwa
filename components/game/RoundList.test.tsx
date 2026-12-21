import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RoundList } from './RoundList';
import type { GamePlayer, Round, RoundScore } from '@/lib/game/queries';

const players: GamePlayer[] = [
  {
    id: 'gp-1',
    game_id: 'game-1',
    seat: 1,
    display_name: 'Ayu',
    community_player_id: null,
    user_id: null,
    is_host: false,
  },
  {
    id: 'gp-2',
    game_id: 'game-1',
    seat: 2,
    display_name: 'Budi',
    community_player_id: null,
    user_id: null,
    is_host: false,
  },
];

const rounds: Round[] = [
  {
    id: 'r-1',
    game_id: 'game-1',
    round_number: 1,
    created_by: null,
    created_at: '2026-12-21T00:00:00.000Z',
  },
];

const scores: RoundScore[] = [
  { round_id: 'r-1', game_player_id: 'gp-1', score: 150 },
  { round_id: 'r-1', game_player_id: 'gp-2', score: 200 },
];

afterEach(() => cleanup());

describe('RoundList Peuncit markers', () => {
  it('shows a Peuncit badge and strikes through the score for reset players', () => {
    render(
      <RoundList
        players={players}
        rounds={rounds}
        scores={scores}
        resets={[
          { round_id: 'r-1', game_player_id: 'gp-1', reset_amount: 150 },
        ]}
      />,
    );

    expect(screen.getByText('Peuncit → 0')).toBeInTheDocument();
    const resetScore = screen.getByText('150');
    expect(resetScore.className).toContain('line-through');
    expect(screen.getByText('200').className).not.toContain('line-through');
  });

  it('does not show Peuncit markers without reset events', () => {
    render(<RoundList players={players} rounds={rounds} scores={scores} />);
    expect(screen.queryByText('Peuncit → 0')).not.toBeInTheDocument();
  });
});
