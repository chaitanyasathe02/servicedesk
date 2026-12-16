import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, TicketX } from 'lucide-react';
import { ApiError } from '../api/client';
import { getTicket } from '../api/endpoints';
import type { TicketDetail } from '../api/types';
import { useApprovalsCount } from '../components/ApprovalsCountContext';
import { useIncomingCount } from '../components/IncomingCountContext';
import { ApprovalsSection } from '../components/ticket/ApprovalsSection';
import { PendingTransferPanel } from '../components/ticket/PendingTransferPanel';
import { TicketActions } from '../components/ticket/TicketActions';
import { TicketComments } from '../components/ticket/TicketComments';
import { TicketHistory } from '../components/ticket/TicketHistory';
import { TicketInfo } from '../components/ticket/TicketInfo';
import { Alert } from '../components/ui/Alert';
import { buttonClasses } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingBlock } from '../components/ui/Spinner';
import { errorText } from '../utils/format';

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { refreshIncoming } = useIncomingCount();
  const { refreshApprovals } = useApprovalsCount();
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setTicket(null);
    setError(null);
    setNotice(null);
    getTicket(id)
      .then((data) => {
        if (!cancelled) setTicket(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError && err.statusCode === 404
            ? 'Ticket not found or not visible to you.'
            : errorText(err),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Every action returns the fresh ticket; the incoming badge may have changed too.
  const handleChanged = useCallback(
    (updated: TicketDetail, message: string) => {
      setTicket(updated);
      setNotice(message);
      refreshIncoming();
      refreshApprovals();
    },
    [refreshIncoming, refreshApprovals],
  );

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <Link to="/tickets" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Back to tickets
      </Link>
      {error && (
        <EmptyState
          icon={TicketX}
          message={error}
          action={
            <Link to="/tickets" className={buttonClasses('secondary')}>
              Back to tickets
            </Link>
          }
        />
      )}
      {!error && ticket === null && <LoadingBlock />}
      {ticket && (
        <>
          {notice && <Alert variant="success">{notice}</Alert>}
          <PendingTransferPanel ticket={ticket} onChanged={handleChanged} />
          <TicketActions ticket={ticket} onChanged={handleChanged} />
          <ApprovalsSection ticket={ticket} onChanged={handleChanged} />
          <TicketInfo ticket={ticket} />
          <TicketComments ticket={ticket} onChanged={handleChanged} />
          <TicketHistory ticket={ticket} />
        </>
      )}
    </section>
  );
}
