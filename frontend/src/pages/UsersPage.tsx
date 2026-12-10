import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { canEditUser, creatableRoles, roleLabel, useAuth } from '../auth/AuthContext';
import { listUsers } from '../api/endpoints';
import type { Paginated, PublicUser } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { Pagination } from '../components/Pagination';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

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

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Users</h1>
        {creatableRoles(user, selectedOrg).length > 0 && (
          <Link
            to="/users/new"
            className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
          >
            New user
          </Link>
        )}
      </div>

      {error && <ErrorMessage message={error} />}
      {!error && result === null && <p className="text-slate-500">Loading…</p>}
      {!error && result?.items.length === 0 && <p className="text-slate-500">No users found.</p>}
      {!error && result && result.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Role</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2">{u.fullName}</td>
                    <td className="px-3 py-2">{u.email}</td>
                    <td className="px-3 py-2">{roleLabel(u.role, u.organization.isParent)}</td>
                    <td className="px-3 py-2">
                      <span className={u.isActive ? 'text-green-700' : 'text-slate-400'}>
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {u.id === user.id ? (
                        <Link to="/account" className="text-indigo-700 hover:underline">
                          My account
                        </Link>
                      ) : (
                        canEditUser(user, u) && (
                          <Link to={`/users/${u.id}/edit`} className="text-indigo-700 hover:underline">
                            Edit
                          </Link>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
