import type { ReactNode } from 'react';

export type BadgeTone = 'violet' | 'blue' | 'amber' | 'green' | 'red' | 'orange' | 'slate' | 'dark';

const TONES: Record<BadgeTone, string> = {
  violet: 'bg-violet-100 text-violet-800',
  blue: 'bg-blue-100 text-blue-800',
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-green-100 text-green-800',
  red: 'bg-red-100 text-red-800',
  orange: 'border border-orange-300 bg-orange-50 text-orange-800',
  slate: 'bg-slate-100 text-slate-700',
  dark: 'bg-slate-800 text-white',
};

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
