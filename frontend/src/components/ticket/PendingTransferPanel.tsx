import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { acceptTransfer, rejectTransfer, withdrawTransfer } from '../../api/endpoints';
import type { TicketDetail } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { errorText } from '../../utils/format';
import { teamLabel } from '../../utils/tickets';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';
import { TextForm } from './TicketActions';
import type { Run } from './TicketActions';

interface Props {
  ticket: TicketDetail;
  onChanged: (updated: TicketDetail, message: string) => void;
}

/** Shown at the top of the ticket page while a transfer is pending: what it is, and Accept, Reject or Withdraw. */
export function PendingTransferPanel({ ticket, onChanged }: Props) {
  const { user } = useAuth();
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = ticket.pendingTransfer;
  if (!pending) return null;
  const pendingId = pending.id;

  const allowed = new Set(ticket.allowedActions);
  const viewerIsSender = user?.id === pending.fromUser.id;
  const byDirector = pending.fromUser.role === 'DIRECTOR';

  const run: Run = async (fn, message) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn(), message);
      setRejecting(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const hasButtons = allowed.has('accept') || allowed.has('reject') || allowed.has('withdraw');

  return (
    <div
      className={`rounded-2xl border p-5 text-sm shadow-sm ${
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
          {pending.isEscalation ? 'Escalation' : 'Transfer'} from {pending.fromUser.fullName} to {pending.toUser?.fullName}
        </p>
      )}
      {pending.note && <p className="mt-1 whitespace-pre-wrap">Note: {pending.note}</p>}

      {hasButtons && (
        <div className="mt-4 flex flex-wrap gap-2">
          {allowed.has('accept') && (
            <Button
              disabled={busy}
              onClick={() =>
                void run(() => acceptTransfer(ticket.id, pendingId), 'Transfer accepted. You now own this ticket.')
              }
            >
              Accept transfer
            </Button>
          )}
          {allowed.has('reject') && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setRejecting(true);
                setError(null);
              }}
            >
              Reject transfer
            </Button>
          )}
          {allowed.has('withdraw') && (
            <ConfirmButton
              label="Withdraw transfer"
              variant="secondary"
              disabled={busy}
              title="Withdraw this transfer?"
              message="The proposal is cancelled and you remain the owner of the ticket."
              confirmLabel="Withdraw"
              onConfirm={() =>
                void run(() => withdrawTransfer(ticket.id, pendingId), 'Transfer withdrawn. You remain the owner.')
              }
            />
          )}
        </div>
      )}
      {error && (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      {rejecting && allowed.has('reject') && (
        <div className="text-slate-900">
          <TextForm
            id="reject-reason"
            label="Reason for rejecting"
            submitLabel="Reject transfer"
            variant="danger"
            maxLength={500}
            busy={busy}
            confirm={{
              title: 'Reject this transfer?',
              message: `The ticket goes back to ${pending.fromUser.fullName} with your reason.`,
              confirmLabel: 'Reject',
            }}
            onSubmit={(text) => void run(() => rejectTransfer(ticket.id, pendingId, text), 'Transfer rejected.')}
            onCancel={() => setRejecting(false)}
          />
        </div>
      )}
    </div>
  );
}
