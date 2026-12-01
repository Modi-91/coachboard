import { cn } from '../cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}

/** Radio group styled as a segmented control (keyboard: arrows via native radios). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="border-border bg-surface-2 grid auto-cols-fr grid-flow-col gap-1 rounded-xl border p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'has-[:focus-visible]:outline-focus flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors has-[:focus-visible]:outline-2',
              option.value === value ? 'bg-accent text-on-accent' : 'text-muted hover:text-text',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={label}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
