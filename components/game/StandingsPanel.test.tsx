import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StandingsPanel } from './StandingsPanel';

const players = [
  { id: 'gp-1', seat: 1, display_name: 'Ayu' },
  { id: 'gp-2', seat: 2, display_name: 'Budi' },
  { id: 'gp-3', seat: 3, display_name: 'Citra' },
];

afterEach(() => cleanup());

describe('StandingsPanel', () => {
  it('sorts players by total descending and breaks ties by seat', () => {
    render(
      <StandingsPanel
        players={players}
        totals={{ 'gp-1': 100, 'gp-2': 250, 'gp-3': 100 }}
        targetScore={500}
      />,
    );

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Budi');
    expect(items[0]).toHaveTextContent('250');
    expect(items[1]).toHaveTextContent('Ayu');
    expect(items[2]).toHaveTextContent('Citra');
  });
});
