import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, UserPlus, Users } from 'lucide-react';
import { APPROVER_LABELS, canEditUser, creatableRoles, roleLabel, useAuth } from '../auth/AuthContext';
import { listUsers } from '../api/endpoints';
import type { Paginated, PublicUser } from '../api/types';
import { Pagination } from '../components/Pagination';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { buttonClasses } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { useOrganization } from '../org/OrganizationContext';
import { errorText, initials } from '../utils/format';

const PAGE_SIZE = 50;

export function UsersPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [result, setResult] = useState<Paginated<PublicUser> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [selectedOrg.id]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listUsers({ organizationId: selectedOrg.id, page, pageSize: PAGE_SIZE })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrg.id, page]);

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
        subtitle={`People with a login at ${selectedOrg.name}`}
        actions={canCreate ? newUserLink : undefined}
      />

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
                <Th>Role</Th>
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
                  <Td>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge tone="slate">{roleLabel(u.role, u.organization.isParent)}</Badge>
                      {u.isCustomerSupport && <Badge tone="orange">Customer Support</Badge>}
                      {u.approverTitle && <Badge tone="blue">{APPROVER_LABELS[u.approverTitle]}</Badge>}
                    </div>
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
