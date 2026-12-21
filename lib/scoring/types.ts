export type ScoreMode = 'free' | 'step5';

export type PlayerSlot = {
  seat: number;
  displayName: string;
};

export type RoundInput = {
  roundNumber: number;
  scores: { seat: number; score: number }[];
};

export type ValidationResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export type FinishResult = {
  finished: boolean;
  winners: number[];
  isTie: boolean;
};

export type PeuncitRoundResult = {
  candidateTotals: Record<number, number>;
  resetSeats: number[];
  finalTotals: Record<number, number>;
};
