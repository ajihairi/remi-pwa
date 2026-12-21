import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('shows current standings sorted by total inside the sheet', () => {
    render(
      <RoundInputSheet
        players={players}
        scoreMode="free"
        roundNumber={2}
        currentTotals={{ 'gp-1': 100, 'gp-2': 250 }}
        saving={false}
        serverError={null}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Klasemen total saat ini')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Budi');
    expect(items[0]).toHaveTextContent('250');
    expect(items[1]).toHaveTextContent('Ayu');
    expect(items[1]).toHaveTextContent('100');
  });

  it('toggles the sign of the score with the ± button for negative input', async () => {
    const user = userEvent.setup();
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

    const input = screen.getByRole('textbox', { name: /Ayu/ });
    await user.type(input, '500');
    expect(input).toHaveValue('500');

    const signButton = screen.getByRole('button', {
      name: 'Balik tanda skor Ayu',
    });
    await user.click(signButton);
    expect(input).toHaveValue('-500');
    await user.click(signButton);
    expect(input).toHaveValue('500');
  });
});
