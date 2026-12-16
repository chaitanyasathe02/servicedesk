import { useState } from 'react';
import { recordVerbalApproval, requestApproval } from '../../api/endpoints';
import type { TicketDetail } from '../../api/types';
import { Button } from '../ui/Button';
import { Field, Input, Select, Textarea } from '../ui/Field';
import { FormBox, FormButtons } from './TicketActions';
import type { Run } from './TicketActions';

interface Props {
  ticket: TicketDetail;
  busy: boolean;
  run: Run;
  onCancel: () => void;
}

/** One form to ask a reporting person for approval, or to record that they already approved by word of mouth. */
export function ApprovalRequestForm({ ticket, busy, run, onCancel }: Props) {
  const targets = ticket.approvalTargets;
  const [approverId, setApproverId] = useState(targets.length === 1 ? targets[0].id : '');
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [verbal, setVerbal] = useState(false);
  const trimmed = text.trim();
  const amountValue = amount.trim() === '' ? null : Number(amount);
  const amountOk = verbal || amountValue === null || (Number.isFinite(amountValue) && amountValue > 0 && /^\d+(\.\d{1,2})?$/.test(amount.trim()));
  const person = targets.find((t) => t.id === approverId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!person || !trimmed || !amountOk) return;
    if (verbal) {
      void run(() => recordVerbalApproval(ticket.id, person.id, trimmed), `Verbal approval from ${person.fullName} recorded.`);
    } else {
      void run(
        () => requestApproval(ticket.id, { approverId: person.id, description: trimmed, ...(amountValue !== null ? { amount: amountValue } : {}) }),
        `Approval requested from ${person.fullName}.`,
      );
    }
  }

  return (
    <FormBox onSubmit={submit}>
      <Field id="approval-to" label={verbal ? 'Who approved' : 'Send to'}>
        <Select id="approval-to" autoFocus value={approverId} onChange={(e) => setApproverId(e.target.value)}>
          {targets.length !== 1 && <option value="">Choose a person</option>}
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.fullName}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="approval-text" label={verbal ? 'Note' : 'What needs approval'}>
        <Textarea id="approval-text" required rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {!verbal && (
        <Field id="approval-amount" label="Amount (₹)" optional hint="Fill only if this is about money">
          <Input
            id="approval-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={!amountOk}
            aria-describedby="approval-amount-hint"
          />
        </Field>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={verbal}
          onChange={(e) => setVerbal(e.target.checked)}
          className="h-4 w-4 accent-violet-600"
        />
        Record verbal approval instead (they already said yes)
      </label>
      <FormButtons onCancel={onCancel}>
        <Button type="submit" loading={busy} disabled={!person || !trimmed || !amountOk}>
          {verbal ? 'Record approval' : 'Send request'}
        </Button>
      </FormButtons>
    </FormBox>
  );
}
