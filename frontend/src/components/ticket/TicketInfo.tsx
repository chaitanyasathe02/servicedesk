import type { ReactNode } from 'react';
import type { TicketDetail } from '../../api/types';
import { formatDate } from '../../utils/format';
import { TYPE_LABELS, WAITING_REASON_LABELS } from '../../utils/tickets';
import { StatusBadge } from '../StatusBadge';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <dt className="w-36 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-slate-900">{children}</dd>
    </div>
  );
}

export function TicketInfo({ ticket }: { ticket: TicketDetail }) {
  const pending = ticket.pendingTransfer;
  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-slate-500">{ticket.number}</span>
        <StatusBadge status={ticket.status} />
        {pending && <Badge tone="orange">Transfer pending</Badge>}
      </div>
      <h1 className="break-words text-2xl font-semibold text-slate-900">{ticket.title}</h1>
      <p className="whitespace-pre-wrap break-words text-slate-700">{ticket.description}</p>

      <dl className="divide-y divide-slate-100 border-t border-slate-100">
        <Row label="Owner">
          {ticket.owner.fullName} ({ticket.owner.organization.name})
        </Row>
        <Row label="Created by">
          {ticket.createdBy.fullName} ({ticket.createdBy.organization.name})
        </Row>
        <Row label="Organization">{ticket.organization.name}</Row>
        <Row label="Type">{TYPE_LABELS[ticket.type]}</Row>
        {ticket.machineCode && <Row label="Machine code">{ticket.machineCode}</Row>}
        {ticket.posIds.length > 0 && (
          <Row label="POS IDs">
            <span className="flex flex-wrap gap-1.5">
              {ticket.posIds.map((posId) => (
                <Badge key={posId} tone="slate">
                  {posId}
                </Badge>
              ))}
            </span>
          </Row>
        )}
        {ticket.customerName && <Row label="Customer">{ticket.customerName}</Row>}
        {ticket.customerPhone && <Row label="Customer phone">{ticket.customerPhone}</Row>}
        {ticket.status === 'WAITING' && ticket.waitingReason && (
          <Row label="Waiting for">
            {WAITING_REASON_LABELS[ticket.waitingReason]}
            {ticket.waitingNote ? `: ${ticket.waitingNote}` : ''}
          </Row>
        )}
        {ticket.status === 'RESOLVED' && (
          <>
            <Row label="Outcome">{ticket.outcome}</Row>
            {ticket.resolvedBy && <Row label="Resolved by">{ticket.resolvedBy.fullName}</Row>}
            {ticket.resolvedAt && <Row label="Resolved at">{formatDate(ticket.resolvedAt)}</Row>}
          </>
        )}
        <Row label="Created">{formatDate(ticket.createdAt)}</Row>
        <Row label="Updated">{formatDate(ticket.updatedAt)}</Row>
      </dl>
    </Card>
  );
}
