'use client';

interface PlayerCountControlProps {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
}

const PLAYER_COUNTS = [2, 3, 4] as const;

export function PlayerCountControl({
  value,
  onChange,
  disabled = false,
}: PlayerCountControlProps) {
  return (
    <div
      role="group"
      aria-label="Jumlah pemain"
      className="grid grid-cols-3 gap-2"
    >
      {PLAYER_COUNTS.map((count) => {
        const selected = value === count;
        return (
          <button
            key={count}
            type="button"
            aria-pressed={selected}
            aria-label={`${count} pemain`}
            disabled={disabled}
            onClick={() => onChange(count)}
            className={`min-h-12 min-w-0 rounded-xl border-2 border-ink px-3 py-2 font-mono text-lg font-bold shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none ${
              selected
                ? 'bg-felt text-paper'
                : 'bg-white text-ink hover:bg-paper'
            }`}
          >
            {count}
          </button>
        );
      })}
    </div>
  );
}
