import { ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TicketDetail } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDate } from '../../utils/format';
import { teamLabel, TYPE_LABELS, WAITING_REASON_LABELS } from '../../utils/tickets';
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
  const { user } = useAuth();
  const viewerIsSender = user?.id === pending?.fromUser.id;
  const byDirector = pending?.fromUser.role === 'DIRECTOR';
  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-slate-500">{ticket.number}</span>
        <StatusBadge status={ticket.status} />
        {pending && <Badge tone="orange">Transfer pending</Badge>}
      </div>
      <h1 className="break-words text-2xl font-semibold text-slate-900">{ticket.title}</h1>
      <p className="whitespace-pre-wrap break-words text-slate-700">{ticket.description}</p>

      {pending && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            byDirector ? 'border-slate-700 bg-slate-800 text-white' : 'border-orange-200 bg-orange-50 text-orange-900'
          }`}
        >
          {byDirector && (
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
              Transferred by Director
            </p>
          )}
          {pending.toTeam ? (
            <p>
              {viewerIsSender
                ? `Sent to ${teamLabel(pending.toTeam, ticket.organization.name)} — waiting to be picked up`
                : `Sent to ${teamLabel(pending.toTeam, ticket.organization.name)} by ${pending.fromUser.fullName}, waiting to be picked up`}
            </p>
          ) : (
            <p>
              {pending.isEscalation ? 'Escalation' : 'Transfer'} from {pending.fromUser.fullName} to{' '}
              {pending.toUser?.fullName}
            </p>
          )}
          {pending.note && <p className="mt-1 whitespace-pre-wrap">Note: {pending.note}</p>}
        </div>
      )}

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
