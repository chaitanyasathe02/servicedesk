import type { TicketDetail } from '../../api/types';
import { formatDate } from '../../utils/format';
import { describeEvent } from '../../utils/tickets';
import { Card, CardTitle } from '../ui/Card';

export function TicketHistory({ ticket }: { ticket: TicketDetail }) {
  return (
    <Card>
      <CardTitle>History</CardTitle>
      <ol className="space-y-4 border-l-2 border-slate-200 pl-4">
        {ticket.events.map((ev) => (
          <li key={ev.id} className="relative text-sm">
            <span
              aria-hidden="true"
              className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-violet-400 ring-4 ring-white"
            />
            <p className="text-slate-700">
              <span className="font-medium text-slate-900">{ev.actor.fullName}</span>{' '}
              {describeEvent(ev.type, ev.details)}
            </p>
            <p className="text-xs text-slate-500">{formatDate(ev.createdAt)}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
