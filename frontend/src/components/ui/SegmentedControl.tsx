import type { ReactNode } from 'react';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  /** Small pill after the label, e.g. a count. */
  badge?: ReactNode;
}

interface SegmentedControlProps<V extends string> {
  options: Array<SegmentOption<V>>;
  value: V;
  onChange: (value: V) => void;
  label: string;
}

export function SegmentedControl<V extends string>({ options, value, onChange, label }: SegmentedControlProps<V>) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {o.label}
            {o.badge}
          </button>
        );
      })}
    </div>
  );
}
