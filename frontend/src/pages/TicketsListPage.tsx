import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Inbox, PlusCircle, Search, ShieldCheck, Ticket } from 'lucide-react';
import { isMaster, useAuth } from '../auth/AuthContext';
import { listTickets } from '../api/endpoints';
import type { Paginated, TicketListItem, TicketStatus, TicketType, TicketView } from '../api/types';
import { useIncomingCount } from '../components/IncomingCountContext';
import { useCanSeeAllTickets } from '../components/useCanSeeAllTickets';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/StatusBadge';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { buttonClasses } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { useOrganization } from '../org/OrganizationContext';
import { errorText, formatDate, formatRelative } from '../utils/format';
import { STATUS_LABELS, teamLabel, TYPE_LABELS, WAITING_REASON_LABELS } from '../utils/tickets';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const TYPES = Object.keys(TYPE_LABELS) as TicketType[];
const STATUSES = Object.keys(STATUS_LABELS) as TicketStatus[];
const VIEW_PATHS: Record<TicketView, string> = { mine: '/tickets', incoming: '/tickets/incoming', all: '/tickets/all' };

const VIEW_TEXT: Record<TicketView, { heading: string; hint: string; empty: string }> = {
  mine: {
    heading: 'My tickets',
    hint: 'Tickets you own',
    empty: 'You do not own any tickets',
  },
  incoming: {
    heading: 'Incoming',
    hint: 'Transfers waiting for you to accept or reject',
    empty: 'No transfers are waiting for you',
  },
  all: {
    heading: 'All tickets',
    hint: 'Every ticket you are allowed to see',
    empty: 'No tickets found',
  },
};

function TicketRow({ ticket, view }: { ticket: TicketListItem; view: TicketView }) {
  const navigate = useNavigate();
  const transfer = ticket.pendingTransfer;
  const fromDirector = view === 'incoming' && transfer?.fromUser.role === 'DIRECTOR';

  return (
    <Tr onClick={() => navigate(`/tickets/${ticket.id}`)} className={`cursor-pointer ${fromDirector ? 'bg-amber-50' : ''}`}>
      <Td className="font-mono text-xs">
        <Link to={`/tickets/${ticket.id}`} className="font-medium text-violet-700 hover:underline">
          {ticket.number}
        </Link>
      </Td>
      <Td>
        <div className="flex items-center gap-2">
          <span className="max-w-md truncate font-medium text-slate-900" title={ticket.title}>
            {ticket.title}
          </span>
          <Badge tone={ticket.type === 'MACHINE' ? 'blue' : 'slate'}>{TYPE_LABELS[ticket.type]}</Badge>
        </div>
        {ticket.machineCode && <div className="text-xs text-slate-500">Machine {ticket.machineCode}</div>}
        {transfer && view !== 'incoming' && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge tone="orange">Transfer pending → {transfer.toUser?.fullName ?? (transfer.toTeam ? teamLabel(transfer.toTeam, ticket.organization.name) : '')}</Badge>
            {transfer.isEscalation && <Badge tone="red">Escalation</Badge>}
          </div>
        )}
        {transfer && view === 'incoming' && (
          <div className="mt-1 space-y-1 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-1">
              <span>From {transfer.fromUser.fullName}</span>
              {transfer.toTeam && <Badge tone="orange">{teamLabel(transfer.toTeam, ticket.organization.name)}</Badge>}
              {fromDirector && (
                <Badge tone="dark">
                  <ShieldCheck aria-hidden="true" className="h-3 w-3" />
                  Transferred by Director
                </Badge>
              )}
              {transfer.isEscalation && <Badge tone="red">Escalation</Badge>}
            </div>
            {transfer.note && (
              <div className="max-w-xs truncate" title={transfer.note}>
                {transfer.note}
              </div>
            )}
          </div>
        )}
      </Td>
      <Td>
        <StatusBadge status={ticket.status} />
        {ticket.status === 'WAITING' && ticket.waitingReason && (
          <div className="mt-1 text-xs text-slate-500">{WAITING_REASON_LABELS[ticket.waitingReason]}</div>
        )}
      </Td>
      <Td>{ticket.owner.fullName}</Td>
      <Td>{ticket.organization.name}</Td>
      <Td className="whitespace-nowrap text-slate-600">
        <span title={formatDate(ticket.updatedAt)}>{formatRelative(ticket.updatedAt)}</span>
      </Td>
    </Tr>
  );
}

export function TicketsListPage({ view }: { view: TicketView }) {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const { count: incomingCount } = useIncomingCount();
  const canSeeAll = useCanSeeAllTickets();
  const navigate = useNavigate();
  const [result, setResult] = useState<Paginated<TicketListItem> | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<TicketStatus | ''>('');
  const [type, setType] = useState<TicketType | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const organizationId = view === 'all' && user && isMaster(user) ? selectedOrg.id : undefined;

  useEffect(() => {
    setPage(1);
    setStatus('');
    setType('');
    setSearchInput('');
    setSearch('');
  }, [view]);

  useEffect(() => {
    setPage(1);
  }, [organizationId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listTickets({
      view,
      status: status || undefined,
      type: type || undefined,
      search: search || undefined,
      organizationId,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [view, status, type, search, organizationId, page]);

  if (!user) return null;
  const text = VIEW_TEXT[view];
  const canCreate = user.role !== 'DIRECTOR';
  const filtering = status !== '' || type !== '' || search !== '';
  const newTicketLink = (
    <Link to="/tickets/new" className={buttonClasses('primary')}>
      <PlusCircle aria-hidden="true" className="h-4 w-4" />
      New ticket
    </Link>
  );

  return (
    <section>
      <PageHeader title={text.heading} subtitle={text.hint} actions={canCreate ? newTicketLink : undefined} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {user?.role !== 'REFILLER' && (
        <SegmentedControl
          label="Ticket view"
          value={view}
          onChange={(next) => navigate(VIEW_PATHS[next])}
          options={[
            { value: 'mine', label: 'Mine' },
            {
              value: 'incoming',
              label: 'Incoming',
              badge:
                incomingCount > 0 ? (
                  <span className="rounded-full bg-violet-600 px-1.5 text-xs font-semibold text-white">
                    {incomingCount}
                  </span>
                ) : undefined,
            },
            ...(canSeeAll ? [{ value: 'all' as const, label: 'All' }] : []),
          ]}
        />
        )}
        <SegmentedControl
          label="Status filter"
          value={status}
          onChange={setStatus}
          options={[{ value: '', label: 'Any status' }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))]}
        />
        <SegmentedControl
          label="Type filter"
          value={type}
          onChange={setType}
          options={[{ value: '', label: 'Any type' }, ...TYPES.map((v) => ({ value: v, label: TYPE_LABELS[v] }))]}
        />
      </div>

      <div className="relative mb-5 max-w-sm">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          type="search"
          aria-label="Search by number, title, machine code or POS ID"
          placeholder="Search number, title, machine code or POS ID"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="pl-9"
        />
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {!error && result === null && <LoadingBlock />}
      {!error && result?.items.length === 0 && (
        <EmptyState
          icon={view === 'incoming' ? Inbox : Ticket}
          message={filtering ? 'No tickets match your filters' : text.empty}
          detail={
            filtering
              ? 'Try a different status, type or search.'
              : view === 'mine' && canCreate
                ? 'Create a ticket when work leaves your hands.'
                : undefined
          }
          action={view === 'mine' && canCreate && !filtering ? newTicketLink : undefined}
        />
      )}
      {!error && result && result.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Number</Th>
                <Th>Title</Th>
                <Th>Status</Th>
                <Th>Owner</Th>
                <Th>Organization</Th>
                <Th>Updated</Th>
              </tr>
            </Thead>
            <tbody>
              {result.items.map((t) => (
                <TicketRow key={t.id} ticket={t} view={view} />
              ))}
            </tbody>
          </Table>
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
