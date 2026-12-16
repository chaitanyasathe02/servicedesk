import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { getOverview, listOrganizations } from '../api/endpoints';
import type { Organization, Overview, OverviewTransferRow, WaitingReason } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { StatusBadge } from '../components/StatusBadge';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { errorText, formatDate, formatInr } from '../utils/format';
import { WAITING_REASON_LABELS } from '../utils/tickets';

type Tone = 'default' | 'red';

function Tile({ label, value, tone = 'default', hint }: { label: string; value: number; tone?: Tone; hint?: ReactNode }) {
  const red = tone === 'red';
  return (
    <div
      className={`rounded-2xl border p-5 shadow-sm ${red ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}
    >
      <p className={`text-xs font-medium uppercase tracking-wide ${red ? 'text-red-700' : 'text-slate-500'}`}>{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${red ? 'text-red-700' : 'text-slate-900'}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function TicketLink({ id, number, title }: { id: string; number: string; title: string }) {
  return (
    <Link to={`/tickets/${id}`} className="block min-w-0 hover:underline">
      <span className="font-medium text-violet-700">{number}</span>
      <span className="ml-2 text-slate-800">{title}</span>
    </Link>
  );
}

function hoursText(hours: number): string {
  return `${hours.toFixed(1)} h`;
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center text-sm text-slate-500">
      {text}
    </div>
  );
}

function TransferTable({ rows, danger }: { rows: OverviewTransferRow[]; danger?: boolean }) {
  return (
    <Table>
      <Thead>
        <tr>
          <Th>Ticket</Th>
          <Th>Organization</Th>
          <Th>From</Th>
          <Th>Waiting for</Th>
          <Th>Sent</Th>
          <Th className="text-right">Working hours waited</Th>
        </tr>
      </Thead>
      <tbody>
        {rows.map((row) => (
          <Tr key={row.ticketId}>
            <Td>
              <TicketLink id={row.ticketId} number={row.number} title={row.title} />
            </Td>
            <Td>{row.organization.name}</Td>
            <Td>{row.from.fullName}</Td>
            <Td>{row.to}</Td>
            <Td className="whitespace-nowrap text-slate-500">{formatDate(row.createdAt)}</Td>
            <Td className={`whitespace-nowrap text-right font-medium ${danger ? 'text-red-700' : 'text-slate-900'}`}>
              {hoursText(row.workingHoursWaited)}
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

export function OverviewPage() {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const allowed = user?.organization.isParent === true && (user.role === 'ADMIN' || user.role === 'DIRECTOR');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getOverview(organizationId || undefined));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  useEffect(() => {
    if (!allowed) return;
    listOrganizations({ pageSize: 100 })
      .then((page) => setOrganizations(page.items))
      .catch(() => setOrganizations([]));
  }, [allowed]);

  if (!user) return null;
  if (!allowed) return <Navigate to="/tickets" replace />;

  const reasons = data
    ? (Object.keys(data.byStatus.waitingByReason) as WaitingReason[]).filter((r) => data.byStatus.waitingByReason[r] > 0)
    : [];

  return (
    <section className="space-y-8">
      <PageHeader
        title="Overview"
        subtitle={data ? `As of ${formatDate(data.generatedAt)}` : 'Open work across all organizations'}
        actions={
          <>
            <label htmlFor="overview-org" className="sr-only">
              Organization
            </label>
            <select
              id="overview-org"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 sm:w-72"
            >
              <option value="">All organizations</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
            <Button variant="secondary" loading={loading} onClick={() => void load()}>
              {!loading && <RefreshCw aria-hidden="true" className="h-4 w-4" />}
              Refresh
            </Button>
          </>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}
      {!data && !error && <LoadingBlock />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Tile label="Open" value={data.byStatus.open} />
            <Tile label="In progress" value={data.byStatus.inProgress} />
            <Tile
              label="Waiting"
              value={data.byStatus.waiting}
              hint={reasons.length ? reasons.map((r) => `${WAITING_REASON_LABELS[r]} ${data.byStatus.waitingByReason[r]}`).join(' · ') : undefined}
            />
            <Tile
              label="Not picked up"
              value={data.notPickedUp.length}
              tone={data.notPickedUp.length > 0 ? 'red' : 'default'}
              hint={`Over ${data.thresholdHours} working h`}
            />
            <Tile label="Pending escalations" value={data.pendingEscalations.length} />
          </div>

          <Section title="Open tickets by organization">
            {data.byOrganization.length === 0 ? (
              <Empty text="No open tickets." />
            ) : (
              <Table>
                <Thead>
                  <tr>
                    <Th>Organization</Th>
                    <Th className="text-right">Open</Th>
                    <Th className="text-right">In progress</Th>
                    <Th className="text-right">Waiting</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </Thead>
                <tbody>
                  {data.byOrganization.map((org) => (
                    <Tr key={org.organizationId}>
                      <Td className="font-medium text-slate-900">{org.name}</Td>
                      <Td className="text-right">{org.open}</Td>
                      <Td className="text-right">{org.inProgress}</Td>
                      <Td className="text-right">{org.waiting}</Td>
                      <Td className="text-right font-semibold text-slate-900">{org.total}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>

          <Section
            title="Not picked up"
            subtitle={`Transfers nobody has accepted after ${data.thresholdHours} working hours, longest first`}
          >
            {data.notPickedUp.length === 0 ? (
              <Empty text="Nothing is waiting too long." />
            ) : (
              <TransferTable rows={data.notPickedUp} danger />
            )}
          </Section>

          <Section title="Pending escalations" subtitle="Escalations waiting for the person to accept or reject">
            {data.pendingEscalations.length === 0 ? (
              <Empty text="No pending escalations." />
            ) : (
              <TransferTable rows={data.pendingEscalations} />
            )}
          </Section>

          <Section title="Oldest open tickets" subtitle="The 10 oldest tickets not yet resolved">
            {data.oldestOpen.length === 0 ? (
              <Empty text="No open tickets." />
            ) : (
              <Table>
                <Thead>
                  <tr>
                    <Th>Ticket</Th>
                    <Th>Organization</Th>
                    <Th>Owner</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Age</Th>
                  </tr>
                </Thead>
                <tbody>
                  {data.oldestOpen.map((t) => (
                    <Tr key={t.ticketId}>
                      <Td>
                        <TicketLink id={t.ticketId} number={t.number} title={t.title} />
                      </Td>
                      <Td>{t.organization.name}</Td>
                      <Td>{t.owner.fullName}</Td>
                      <Td>
                        <StatusBadge status={t.status} />
                      </Td>
                      <Td className="whitespace-nowrap text-right">{t.ageDays} {t.ageDays === 1 ? 'day' : 'days'}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>

          <Card>
            <CardTitle>Approvals waiting for you</CardTitle>
            {data.approvalsWaiting.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing is waiting for your answer.</p>
            ) : (
              <Table>
                <Thead>
                  <tr>
                    <Th>Ticket</Th>
                    <Th>Request</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Requested by</Th>
                    <Th>Waiting since</Th>
                    <Th className="text-right">Working hours waited</Th>
                  </tr>
                </Thead>
                <tbody>
                  {data.approvalsWaiting.map((row) => (
                    <Tr key={row.requestId}>
                      <Td>
                        <TicketLink id={row.ticketId} number={row.number} title={row.title} />
                      </Td>
                      <Td>{row.description}</Td>
                      <Td className="whitespace-nowrap text-right">{row.amount !== null ? formatInr(row.amount) : '—'}</Td>
                      <Td>{row.requestedBy.fullName}</Td>
                      <Td className="whitespace-nowrap">{formatDate(row.createdAt)}</Td>
                      <Td className="text-right">{row.workingHoursWaited}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
