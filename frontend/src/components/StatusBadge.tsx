import type { TicketStatus } from '../api/types';
import { STATUS_LABELS, STATUS_TONES } from '../utils/tickets';
import { Badge } from './ui/Badge';

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}
