import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, UserPlus, Users } from 'lucide-react';
import { APPROVER_LABELS, canEditUser, creatableRoles, isMaster, roleLabel, useAuth } from '../auth/AuthContext';
import { listUsers } from '../api/endpoints';
import type { Paginated, PublicUser } from '../api/types';
import { Pagination } from '../components/Pagination';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { buttonClasses } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { useOrganization } from '../org/OrganizationContext';
import { errorText, initials } from '../utils/format';

const PAGE_SIZE = 50;

type Scope = 'all' | 'selected';

export function UsersPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [result, setResult] = useState<Paginated<PublicUser> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  // The Director and Super Admin start with every organization's logins; others only have their own.
  const master = user ? isMaster(user) : false;
  const [scope, setScope] = useState<Scope>('all');
  const showAll = master && scope === 'all';

  useEffect(() => {
    setPage(1);
  }, [selectedOrg.id, showAll]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listUsers({ organizationId: showAll ? undefined : selectedOrg.id, page, pageSize: PAGE_SIZE })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrg.id, showAll, page]);

  if (!user) return null;
  const canCreate = creatableRoles(user, selectedOrg).length > 0;
  const newUserLink = (
    <Link to="/users/new" className={buttonClasses('primary')}>
      <UserPlus aria-hidden="true" className="h-4 w-4" />
      New user
    </Link>
  );

  return (
    <section>
      <PageHeader
        title="Users"
        subtitle={showAll ? 'People with a login in every organization' : `People with a login at ${selectedOrg.name}`}
        actions={canCreate ? newUserLink : undefined}
      />

      {master && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <SegmentedControl<Scope>
            label="Organizations shown"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'all', label: 'All organizations', badge: showAll && result ? result.total : undefined },
              { value: 'selected', label: selectedOrg.name },
            ]}
          />
          {!showAll && <span className="text-xs text-slate-500">Change the organization with the picker at the top.</span>}
        </div>
      )}

      {error && <Alert variant="error">{error}</Alert>}
      {!error && result === null && <LoadingBlock />}
      {!error && result?.items.length === 0 && (
        <EmptyState
          icon={Users}
          message="No users yet"
          detail="Create a login to give someone access."
          action={canCreate ? newUserLink : undefined}
        />
      )}
      {!error && result && result.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                {showAll && <Th>Organization</Th>}
                <Th>Role</Th>
                <Th>Reporting person</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </Thead>
            <tbody>
              {result.items.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700"
                      >
                        {initials(u.fullName)}
                      </span>
                      <span className="max-w-56 truncate font-medium" title={u.fullName}>
                        {u.fullName}
                      </span>
                    </div>
                  </Td>
                  <Td>
                    <span className="block max-w-64 truncate text-slate-600" title={u.email}>
                      {u.email}
                    </span>
                  </Td>
                  {showAll && (
                    <Td>
                      <span className="block max-w-48 truncate text-slate-600" title={u.organization.name}>
                        {u.organization.name}
                      </span>
                    </Td>
                  )}
                  <Td>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge tone="slate">{roleLabel(u.role, u.organization.isParent)}</Badge>
                      {u.isCustomerSupport && <Badge tone="orange">Customer Support</Badge>}
                      {u.approverTitle && <Badge tone="blue">{APPROVER_LABELS[u.approverTitle]}</Badge>}
                    </div>
                  </Td>
                  <Td>
                    <span className="block max-w-48 truncate text-slate-600">{u.reportingPersons.length > 0 ? u.reportingPersons.map((p) => p.fullName).join(', ') : '—'}</span>
                  </Td>
                  <Td>
                    <Badge tone={u.isActive ? 'green' : 'slate'}>{u.isActive ? 'Active' : 'Inactive'}</Badge>
                  </Td>
                  <Td className="text-right">
                    {u.id === user.id ? (
                      <Link to="/account" className="font-medium text-violet-700 hover:underline">
                        My account
                      </Link>
                    ) : (
                      canEditUser(user, u) && (
                        <Link
                          to={`/users/${u.id}/edit`}
                          className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          Edit
                        </Link>
                      )
                    )}
                  </Td>
                </Tr>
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
