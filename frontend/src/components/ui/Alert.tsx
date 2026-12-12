import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export type AlertVariant = 'success' | 'error' | 'info';

const STYLES: Record<AlertVariant, { box: string; icon: typeof Info }> = {
  success: { box: 'border-green-200 bg-green-50 text-green-800', icon: CheckCircle2 },
  error: { box: 'border-red-200 bg-red-50 text-red-800', icon: AlertCircle },
  info: { box: 'border-violet-200 bg-violet-50 text-violet-900', icon: Info },
};

interface AlertProps {
  variant: AlertVariant;
  children?: ReactNode;
  /** Several messages render as a list; an empty list renders nothing. */
  messages?: string[];
}

export function Alert({ variant, children, messages }: AlertProps) {
  if (messages && messages.length === 0) return null;
  const { box, icon: Icon } = STYLES[variant];
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${box}`}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {messages && messages.length > 1 ? (
          <ul className="list-disc space-y-1 pl-4">
            {messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        ) : (
          (messages?.[0] ?? children)
        )}
      </div>
    </div>
  );
}
