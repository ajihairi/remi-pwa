'use client';

export type TargetChoice = '500' | '1000' | 'custom';

interface TargetSelectorProps {
  choice: TargetChoice;
  customValue: string;
  onChoiceChange: (choice: TargetChoice) => void;
  onCustomChange: (value: string) => void;
  error?: string | null;
  disabled?: boolean;
}

const PRESET_TARGETS: Array<{ value: TargetChoice; label: string }> = [
  { value: '500', label: '500' },
  { value: '1000', label: '1000' },
  { value: 'custom', label: 'Custom' },
];

export function TargetSelector({
  choice,
  customValue,
  onChoiceChange,
  onCustomChange,
  error = null,
  disabled = false,
}: TargetSelectorProps) {
  return (
    <div>
      <div
        role="group"
        aria-label="Target skor"
        className="grid grid-cols-3 gap-2"
      >
        {PRESET_TARGETS.map((target) => {
          const selected = choice === target.value;
          return (
            <button
              key={target.value}
              type="button"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChoiceChange(target.value)}
              className={`min-h-12 min-w-0 rounded-xl border-2 border-ink px-2 py-2 font-mono text-base font-bold shadow-[2px_2px_0_0_#1A1612] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none ${
                selected
                  ? 'bg-felt text-paper'
                  : 'bg-white text-ink hover:bg-paper'
              }`}
            >
              {target.label}
            </button>
          );
        })}
      </div>

      {choice === 'custom' ? (
        <div className="mt-3">
          <label
            htmlFor="custom-target"
            className="mb-1.5 block text-sm font-bold text-ink"
          >
            Target custom
          </label>
          <input
            id="custom-target"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="1500"
            value={customValue}
            disabled={disabled}
            onChange={(event) => onCustomChange(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={
              error
                ? 'custom-target-help custom-target-error'
                : 'custom-target-help'
            }
            className={`min-h-12 w-full rounded-xl border-2 bg-white px-3.5 py-2.5 font-mono text-base text-ink placeholder:text-muted/70 shadow-[2px_2px_0_0_#1A1612] transition disabled:cursor-not-allowed disabled:opacity-70 ${
              error ? 'border-card-red' : 'border-ink'
            }`}
          />
          <p
            id="custom-target-help"
            className="mt-1.5 text-xs leading-relaxed text-muted"
          >
            Harus kelipatan 500, misalnya 1500 atau 2000.
          </p>
          {error ? (
            <p
              id="custom-target-error"
              role="alert"
              className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-snug text-ink"
            >
              <span aria-hidden="true" className="mt-0.5 text-card-red">
                ●
              </span>
              <span>{error}</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
