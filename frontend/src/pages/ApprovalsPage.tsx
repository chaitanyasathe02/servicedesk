import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { listApprovals } from '../api/endpoints';
import type { ApprovalListItem, ApprovalStatus, ApprovalView, Paginated } from '../api/types';
import { Pagination } from '../components/Pagination';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import type { BadgeTone } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { errorText, formatDate, formatInr, formatRelative } from '../utils/format';

const PAGE_SIZE = 20;
const VIEWS: Array<{ value: ApprovalView; label: string }> = [
  { value: 'waiting', label: 'Waiting for me' },
  { value: 'sent', label: 'Sent by me' },
  { value: 'decided', label: 'Decided' },
];
const EMPTY_TEXT: Record<ApprovalView, string> = {
  waiting: 'Nothing is waiting for your answer.',
  sent: 'You have not asked anyone for approval.',
  decided: 'No decided requests yet.',
};
const STATUS: Record<ApprovalStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Waiting', tone: 'amber' },
  APPROVED: { label: 'Approved', tone: 'green' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
};

/** Approvals asked of me, asked by me, and decided. */
export function ApprovalsPage() {
  const [view, setView] = useState<ApprovalView>('waiting');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<ApprovalListItem> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    listApprovals({ view, page, pageSize: PAGE_SIZE })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [view, page]);

  return (
    <section className="space-y-5">
      <PageHeader title="Approvals" subtitle="Requests that follow your reporting persons." />
      <SegmentedControl
        label="Approvals view"
        options={VIEWS}
        value={view}
        onChange={(next) => {
          setView(next);
          setPage(1);
        }}
      />
      {error && <Alert variant="error">{error}</Alert>}
      {!data && !error && <LoadingBlock />}
      {data && data.items.length === 0 && <EmptyState icon={ClipboardCheck} message={EMPTY_TEXT[view]} />}
      {data && data.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Ticket</Th>
                <Th>Request</Th>
                <Th className="text-right">Amount</Th>
                <Th>Requested by</Th>
                <Th>{view === 'waiting' ? 'Waiting since' : 'Status'}</Th>
              </tr>
            </Thead>
            <tbody>
              {data.items.map((a) => (
                <Tr key={a.id}>
                  <Td>
                    <Link to={`/tickets/${a.ticket.id}`} className="font-medium text-violet-700 hover:underline">
                      <span className="font-mono text-xs">{a.ticket.number}</span>
                    </Link>
                    <div className="max-w-56 truncate text-xs text-slate-600" title={a.ticket.title}>
                      {a.ticket.title}
                    </div>
                  </Td>
                  <Td>
                    <span className="block max-w-sm truncate" title={a.description}>
                      {a.description}
                    </span>
                    {a.isVerbal && <span className="text-xs text-slate-500">Verbal</span>}
                  </Td>
                  <Td className="whitespace-nowrap text-right">{a.amount !== null ? formatInr(a.amount) : '—'}</Td>
                  <Td>{a.requestedBy.fullName}</Td>
                  <Td className="whitespace-nowrap">
                    {view === 'waiting' ? (
                      <span title={formatDate(a.createdAt)}>{formatRelative(a.createdAt)}</span>
                    ) : (
                      <>
                        <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>
                        <div className="text-xs text-slate-500">{formatDate(a.decidedAt ?? a.createdAt)}</div>
                      </>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}
