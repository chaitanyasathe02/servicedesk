import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { answerApproval } from '../../api/endpoints';
import type { Approval, ApprovalStatus, ApprovalStep, TicketDetail } from '../../api/types';
import { errorText, formatDate, formatInr } from '../../utils/format';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import type { BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardTitle } from '../ui/Card';
import { ConfirmButton } from '../ui/ConfirmButton';
import { Field, Select, Textarea } from '../ui/Field';
import { FormBox, FormButtons, TextForm } from './TicketActions';
import type { Run } from './TicketActions';

const STATUS_TEXT: Record<ApprovalStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Waiting', tone: 'amber' },
  APPROVED: { label: 'Approved', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
};

function stepText(step: ApprovalStep): string {
  const note = step.note ? `: ${step.note}` : '';
  const to = step.toUser?.fullName ?? '';
  switch (step.action) {
    case 'REQUESTED':
      return `${step.actor.fullName} asked ${to}${note}`;
    case 'FORWARDED':
      return `${step.actor.fullName} sent it up to ${to}${note}`;
    case 'APPROVED':
      return `${step.actor.fullName} approved${note}`;
    case 'REJECTED':
      return `${step.actor.fullName} rejected${note}`;
    case 'CANCELLED':
      return `${step.actor.fullName} cancelled it${note}`;
    default:
      return `Verbal approval from ${to}, recorded by ${step.actor.fullName}${note}`;
  }
}

// Open requests first (oldest first), then decided ones (newest first).
function ordered(approvals: Approval[]): Approval[] {
  const open = approvals.filter((a) => a.status === 'PENDING');
  const done = approvals.filter((a) => a.status !== 'PENDING').reverse();
  return [...open, ...done];
}

type Mode = 'approve' | 'reject' | 'forward' | 'cancel';

function ForwardForm({
  approval,
  busy,
  onSend,
  onCancel,
}: {
  approval: Approval;
  busy: boolean;
  onSend: (toUserId: string, note: string) => void;
  onCancel: () => void;
}) {
  const [toUserId, setToUserId] = useState(approval.forwardTargets.length === 1 ? approval.forwardTargets[0].id : '');
  const [note, setNote] = useState('');
  const person = approval.forwardTargets.find((t) => t.id === toUserId);
  const trimmed = note.trim();
  return (
    <FormBox onSubmit={(e) => e.preventDefault()}>
      <Field id={`fw-to-${approval.id}`} label="Send up to">
        <Select id={`fw-to-${approval.id}`} autoFocus value={toUserId} onChange={(e) => setToUserId(e.target.value)}>
          {approval.forwardTargets.length !== 1 && <option value="">Choose a person</option>}
          {approval.forwardTargets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.fullName}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`fw-note-${approval.id}`} label="Note">
        <Textarea id={`fw-note-${approval.id}`} required rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormButtons onCancel={onCancel}>
        <ConfirmButton
          label="Send up"
          variant="primary"
          disabled={!person || !trimmed}
          loading={busy}
          title={`Send up to ${person?.fullName ?? ''}?`}
          message="They become the approver for this request. You can no longer answer it."
          confirmLabel="Send up"
          onConfirm={() => person && onSend(person.id, trimmed)}
        />
      </FormButtons>
    </FormBox>
  );
}

function ApprovalRow({ ticket, approval, onChanged }: { ticket: TicketDetail; approval: Approval; onChanged: (t: TicketDetail, message: string) => void }) {
  const [open, setOpen] = useState(approval.canAnswer || approval.canCancel);
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = STATUS_TEXT[approval.status];

  const run: Run = async (fn, message) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn(), message);
      setMode(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const who =
    approval.status === 'PENDING'
      ? `with ${approval.currentApprover.fullName}`
      : `${approval.status === 'CANCELLED' ? 'cancelled by' : approval.isVerbal ? 'verbal, from' : 'by'} ${(approval.decidedBy ?? approval.currentApprover).fullName}`;
  const date = formatDate(approval.decidedAt ?? approval.createdAt);
  const send = (action: 'approve' | 'reject' | 'cancel', text: string, message: string) =>
    void run(() => answerApproval(ticket.id, approval.id, action, { reason: text }), message);

  return (
    <li className="rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm"
      >
        {open ? <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />}
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="min-w-0 flex-1 basis-48 truncate font-medium text-slate-900">{approval.description}</span>
        {approval.amount !== null && <span className="font-semibold text-slate-900">{formatInr(approval.amount)}</span>}
        <span className="text-slate-600">{who}</span>
        <span className="text-xs text-slate-500">{date}</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-4 py-3">
          {approval.isVerbal && <p className="mb-2 text-xs font-medium text-slate-600">Verbal, recorded by owner</p>}
          <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
            {approval.steps.map((step) => (
              <li key={step.id} className="relative text-sm">
                <span aria-hidden="true" className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-violet-400 ring-4 ring-white" />
                <p className="text-slate-700">{stepText(step)}</p>
                <p className="text-xs text-slate-500">{formatDate(step.createdAt)}</p>
              </li>
            ))}
          </ol>
          {(approval.canAnswer || approval.canCancel) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {approval.canAnswer && (
                <>
                  <Button disabled={busy} onClick={() => setMode('approve')}>
                    Approve
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setMode('reject')}>
                    Reject
                  </Button>
                  {approval.forwardTargets.length > 0 && (
                    <Button variant="secondary" disabled={busy} onClick={() => setMode('forward')}>
                      Send up
                    </Button>
                  )}
                </>
              )}
              {approval.canCancel && (
                <Button variant="ghost" disabled={busy} onClick={() => setMode('cancel')}>
                  Cancel request
                </Button>
              )}
            </div>
          )}
          {error && (
            <div className="mt-3">
              <Alert variant="error">{error}</Alert>
            </div>
          )}
          {mode === 'approve' && (
            <TextForm
              id={`ap-${approval.id}`}
              label="Reason"
              submitLabel="Approve"
              maxLength={1000}
              busy={busy}
              confirm={{ title: 'Approve this request?', message: 'This is final.', confirmLabel: 'Approve' }}
              onSubmit={(text) => send('approve', text, 'Request approved.')}
              onCancel={() => setMode(null)}
            />
          )}
          {mode === 'reject' && (
            <TextForm
              id={`rj-${approval.id}`}
              label="Reason"
              submitLabel="Reject"
              variant="danger"
              maxLength={1000}
              busy={busy}
              confirm={{ title: 'Reject this request?', message: 'This is final.', confirmLabel: 'Reject' }}
              onSubmit={(text) => send('reject', text, 'Request rejected.')}
              onCancel={() => setMode(null)}
            />
          )}
          {mode === 'cancel' && (
            <TextForm
              id={`cn-${approval.id}`}
              label="Reason for cancelling"
              submitLabel="Cancel request"
              maxLength={1000}
              busy={busy}
              confirm={{ title: 'Cancel this request?', message: 'The approver can no longer answer it.', confirmLabel: 'Cancel request' }}
              onSubmit={(text) => send('cancel', text, 'Request cancelled.')}
              onCancel={() => setMode(null)}
            />
          )}
          {mode === 'forward' && (
            <ForwardForm
              approval={approval}
              busy={busy}
              onSend={(toUserId, note) =>
                void run(() => answerApproval(ticket.id, approval.id, 'forward', { toUserId, note }), 'Request sent up.')
              }
              onCancel={() => setMode(null)}
            />
          )}
        </div>
      )}
    </li>
  );
}

/** Every approval request on the ticket as a compact row; a row opens to show its timeline and buttons. */
export function ApprovalsSection({ ticket, onChanged }: { ticket: TicketDetail; onChanged: (t: TicketDetail, message: string) => void }) {
  if (ticket.approvals.length === 0) return null;
  const openCount = ticket.approvals.filter((a) => a.status === 'PENDING').length;
  return (
    <Card>
      <CardTitle>
        Approvals ({ticket.approvals.length}, {openCount} open)
      </CardTitle>
      <ul className="space-y-2">
        {ordered(ticket.approvals).map((approval) => (
          <ApprovalRow key={approval.id} ticket={ticket} approval={approval} onChanged={onChanged} />
        ))}
      </ul>
    </Card>
  );
}
