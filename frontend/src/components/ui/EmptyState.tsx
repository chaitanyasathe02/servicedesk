import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  message: string;
  detail?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, message, detail, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-violet-50 text-violet-600">
        <Icon aria-hidden="true" className="h-6 w-6" />
      </span>
      <p className="font-medium text-slate-900">{message}</p>
      {detail && <p className="mt-1 max-w-sm text-sm text-slate-500">{detail}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
