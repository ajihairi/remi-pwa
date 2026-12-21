export interface PlayerColorTokens {
  dot: string;
  bar: string;
}

const PLAYER_COLORS: PlayerColorTokens[] = [
  { dot: 'bg-card-red', bar: 'bg-card-red' },
  { dot: 'bg-felt', bar: 'bg-felt' },
  { dot: 'bg-gold', bar: 'bg-gold' },
  { dot: 'bg-ink', bar: 'bg-ink' },
];

export function playerColor(seat: number): PlayerColorTokens {
  const index =
    Number.isInteger(seat) && seat > 0 ? (seat - 1) % PLAYER_COLORS.length : 0;
  return PLAYER_COLORS[index];
}
