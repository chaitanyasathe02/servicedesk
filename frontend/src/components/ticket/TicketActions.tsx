import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  acceptTransfer,
  createTransfer,
  listTransferCandidates,
  reopenTicket,
  rejectTransfer,
  resolveTicket,
  resumeTicket,
  startTicket,
  waitTicket,
  withdrawTransfer,
} from '../../api/endpoints';
import type { TicketDetail, TransferCandidate, WaitingReason } from '../../api/types';
import { WAITING_REASON_LABELS } from '../../utils/tickets';
import { errorText, titleCase } from '../../utils/format';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import type { ButtonVariant } from '../ui/Button';
import { Card, CardTitle } from '../ui/Card';
import { Combobox } from '../ui/Combobox';
import { ConfirmButton } from '../ui/ConfirmButton';
import { Field, Select, Textarea } from '../ui/Field';
import { SegmentedControl } from '../ui/SegmentedControl';

type Form = 'wait' | 'resolve' | 'transfer' | 'reject' | 'reopen';
type Run = (fn: () => Promise<TicketDetail>, message: string) => Promise<void>;

const INITIAL_CANDIDATES = 5;

interface Props {
  ticket: TicketDetail;
  onChanged: (updated: TicketDetail, message: string) => void;
}

interface Confirmation {
  title: string;
  message: string;
  confirmLabel?: string;
}

interface ActionButton {
  label: string;
  variant: ButtonVariant;
  onClick: () => void;
  confirm?: Confirmation;
}

function FormBox({ children, onSubmit }: { children: ReactNode; onSubmit: (e: FormEvent) => void }) {
  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      {children}
    </form>
  );
}

function FormButtons({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {children}
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

interface TextFormProps {
  id: string;
  label: string;
  submitLabel: string;
  maxLength: number;
  busy: boolean;
  variant?: ButtonVariant;
  confirm?: Confirmation;
  onSubmit: (text: string) => void;
  onCancel: () => void;
}

/** One required text field plus a submit button; an optional confirmation step before submitting. */
function TextForm({ id, label, submitLabel, maxLength, busy, variant = 'primary', confirm, onSubmit, onCancel }: TextFormProps) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  return (
    <FormBox
      onSubmit={(e) => {
        e.preventDefault();
        if (!confirm && trimmed) onSubmit(trimmed);
      }}
    >
      <Field id={id} label={label}>
        <Textarea
          id={id}
          required
          autoFocus
          rows={2}
          maxLength={maxLength}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <FormButtons onCancel={onCancel}>
        {confirm ? (
          <ConfirmButton
            label={submitLabel}
            variant={variant}
            disabled={!trimmed}
            loading={busy}
            title={confirm.title}
            message={confirm.message}
            confirmLabel={confirm.confirmLabel}
            onConfirm={() => onSubmit(trimmed)}
          />
        ) : (
          <Button type="submit" variant={variant} loading={busy} disabled={!trimmed}>
            {submitLabel}
          </Button>
        )}
      </FormButtons>
    </FormBox>
  );
}

function WaitForm({ ticket, busy, run, onCancel }: { ticket: TicketDetail; busy: boolean; run: Run; onCancel: () => void }) {
  const [reason, setReason] = useState<WaitingReason>('PART');
  const [note, setNote] = useState('');
  return (
    <FormBox
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => waitTicket(ticket.id, reason, note.trim() || undefined), 'Ticket put on hold.');
      }}
    >
      <Field id="wait-reason" label="Waiting for">
        <Select id="wait-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value as WaitingReason)}>
          {(Object.keys(WAITING_REASON_LABELS) as WaitingReason[]).map((key) => (
            <option key={key} value={key}>
              {WAITING_REASON_LABELS[key]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="wait-note" label="Note" optional>
        <Textarea id="wait-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormButtons onCancel={onCancel}>
        <Button type="submit" loading={busy}>
          Put on hold
        </Button>
      </FormButtons>
    </FormBox>
  );
}

const MODE_OPTIONS = [
  { value: 'transfer', label: 'Transfer' },
  { value: 'escalate', label: 'Escalate to senior' },
] as const;

const MODE_HELP: Record<'transfer' | 'escalate', string> = {
  transfer: 'Hand this ticket to a colleague. They must accept it before they become the owner.',
  escalate: 'Send this ticket to someone more senior. They must accept it before they become the owner.',
};

function TransferForm({ ticket, busy, run, onCancel }: { ticket: TicketDetail; busy: boolean; run: Run; onCancel: () => void }) {
  const [mode, setMode] = useState<'transfer' | 'escalate'>('transfer');
  const [person, setPerson] = useState<TransferCandidate | null>(null);
  const [note, setNote] = useState('');
  const isEscalation = mode === 'escalate';

  async function fetchCandidates(search: string): Promise<TransferCandidate[]> {
    const { items } = await listTransferCandidates(ticket.id, { search, isEscalation });
    return search ? items : items.slice(0, INITIAL_CANDIDATES);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!person) return;
    void run(
      () => createTransfer(ticket.id, { toUserId: person.id, note: note.trim() || undefined, isEscalation }),
      `${isEscalation ? 'Escalation' : 'Transfer'} proposed to ${person.fullName}. They need to accept it.`,
    );
  }

  return (
    <FormBox onSubmit={submit}>
      <div>
        <SegmentedControl
          label="Transfer type"
          options={[...MODE_OPTIONS]}
          value={mode}
          onChange={(next) => {
            setMode(next);
            setPerson(null);
          }}
        />
        <p className="mt-2 text-sm text-slate-600">{MODE_HELP[mode]}</p>
      </div>
      <Field id="transfer-person" label={isEscalation ? 'Escalate to' : 'Transfer to'}>
        <Combobox
          id="transfer-person"
          autoFocus
          value={person}
          onChange={setPerson}
          fetchOptions={fetchCandidates}
          reloadKey={mode}
          getKey={(c) => c.id}
          getLabel={(c) => c.fullName}
          placeholder="Search by name or email"
          emptyText="No matching people"
          renderOption={(c) => (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-bold">{c.fullName}</span>
                <span className="text-slate-600">
                  {c.organization.isParent && c.role === 'ADMIN' ? 'Super Admin' : titleCase(c.role)} · {c.organization.name}
                </span>
              </div>
              <div className="truncate text-xs text-slate-500">{c.email}</div>
            </>
          )}
        />
      </Field>
      <Field id="transfer-note" label="Note" hint="Required if you received this ticket yourself.">
        <Textarea
          id="transfer-note"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-describedby="transfer-note-hint"
        />
      </Field>
      <FormButtons onCancel={onCancel}>
        <Button type="submit" loading={busy} disabled={!person}>
          {isEscalation ? 'Escalate' : 'Propose transfer'}
        </Button>
      </FormButtons>
    </FormBox>
  );
}

export function TicketActions({ ticket, onChanged }: Props) {
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowed = new Set(ticket.allowedActions);
  const pendingId = ticket.pendingTransfer?.id;

  function open(next: Form) {
    setForm(next);
    setError(null);
  }

  function close() {
    setForm(null);
  }

  const run: Run = async (fn, message) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn(), message);
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const buttons: Array<ActionButton | false> = [
    allowed.has('start') && {
      label: 'Start work',
      variant: 'primary',
      onClick: () => void run(() => startTicket(ticket.id), 'Work started.'),
    },
    allowed.has('resume') && {
      label: 'Resume',
      variant: 'primary',
      onClick: () => void run(() => resumeTicket(ticket.id), 'Work resumed.'),
    },
    allowed.has('wait') && { label: 'Put on hold', variant: 'secondary', onClick: () => open('wait') },
    allowed.has('resolve') && { label: 'Resolve', variant: 'secondary', onClick: () => open('resolve') },
    allowed.has('transfer') && { label: 'Transfer or escalate', variant: 'secondary', onClick: () => open('transfer') },
    allowed.has('reopen') && { label: 'Reopen', variant: 'secondary', onClick: () => open('reopen') },
    !!pendingId &&
      allowed.has('accept') && {
        label: 'Accept transfer',
        variant: 'primary',
        onClick: () => void run(() => acceptTransfer(ticket.id, pendingId), 'Transfer accepted. You now own this ticket.'),
      },
    !!pendingId && allowed.has('reject') && { label: 'Reject transfer', variant: 'secondary', onClick: () => open('reject') },
    !!pendingId &&
      allowed.has('withdraw') && {
        label: 'Withdraw transfer',
        variant: 'secondary',
        onClick: () => void run(() => withdrawTransfer(ticket.id, pendingId), 'Transfer withdrawn. You remain the owner.'),
        confirm: {
          title: 'Withdraw this transfer?',
          message: 'The proposal is cancelled and you remain the owner of the ticket.',
          confirmLabel: 'Withdraw',
        },
      },
  ];
  const visible = buttons.filter((b): b is ActionButton => b !== false);
  if (visible.length === 0) return null;

  return (
    <Card>
      <CardTitle>Actions</CardTitle>
      <div className="flex flex-wrap gap-2">
        {visible.map((b) =>
          b.confirm ? (
            <ConfirmButton
              key={b.label}
              label={b.label}
              variant={b.variant}
              disabled={busy}
              title={b.confirm.title}
              message={b.confirm.message}
              confirmLabel={b.confirm.confirmLabel}
              onConfirm={b.onClick}
            />
          ) : (
            <Button key={b.label} variant={b.variant} disabled={busy} onClick={b.onClick}>
              {b.label}
            </Button>
          ),
        )}
      </div>
      {error && (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      {form === 'wait' && <WaitForm ticket={ticket} busy={busy} run={run} onCancel={close} />}
      {form === 'resolve' && (
        <TextForm
          id="resolve-outcome"
          label="Outcome (one line)"
          submitLabel="Resolve"
          maxLength={500}
          busy={busy}
          confirm={{
            title: 'Resolve this ticket?',
            message: 'The ticket will be marked resolved with your outcome. Only you can reopen it afterwards.',
          }}
          onSubmit={(text) => void run(() => resolveTicket(ticket.id, text), 'Ticket resolved.')}
          onCancel={close}
        />
      )}
      {form === 'reopen' && (
        <TextForm
          id="reopen-reason"
          label="Reason for reopening"
          submitLabel="Reopen"
          maxLength={500}
          busy={busy}
          onSubmit={(text) => void run(() => reopenTicket(ticket.id, text), 'Ticket reopened.')}
          onCancel={close}
        />
      )}
      {form === 'reject' && pendingId && (
        <TextForm
          id="reject-reason"
          label="Reason for rejecting"
          submitLabel="Reject transfer"
          variant="danger"
          maxLength={500}
          busy={busy}
          confirm={{
            title: 'Reject this transfer?',
            message: `The ticket goes back to ${ticket.pendingTransfer?.fromUser.fullName ?? 'the sender'} with your reason.`,
            confirmLabel: 'Reject',
          }}
          onSubmit={(text) => void run(() => rejectTransfer(ticket.id, pendingId, text), 'Transfer rejected.')}
          onCancel={close}
        />
      )}
      {form === 'transfer' && <TransferForm ticket={ticket} busy={busy} run={run} onCancel={close} />}
    </Card>
  );
}
