import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RoundInputSheet } from './RoundInputSheet';

const players = [
  { id: 'gp-1', seat: 1, display_name: 'Ayu' },
  { id: 'gp-2', seat: 2, display_name: 'Budi' },
];

afterEach(() => cleanup());

describe('RoundInputSheet previous round score hints', () => {
  it('shows the previous round score for each player when entering the next round', () => {
    render(
      <RoundInputSheet
        players={players}
        scoreMode="free"
        roundNumber={2}
        previousRoundNumber={1}
        previousScores={{ 'gp-1': 120, 'gp-2': -5 }}
        saving={false}
        serverError={null}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Round 1: 120')).toBeInTheDocument();
    expect(screen.getByText('Round 1: -5')).toBeInTheDocument();
  });

  it('shows seat labels on round 1 when there is no previous round', () => {
    render(
      <RoundInputSheet
        players={players}
        scoreMode="free"
        roundNumber={1}
        saving={false}
        serverError={null}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Kursi 1')).toBeInTheDocument();
    expect(screen.getByText('Kursi 2')).toBeInTheDocument();
  });
});
