import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { listMachines } from '../api/endpoints';
import type { Machine, Paginated } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { Pagination } from '../components/Pagination';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

const PAGE_SIZE = 50;

export function MachinesPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [result, setResult] = useState<Paginated<Machine> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [selectedOrg.id]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listMachines({ organizationId: selectedOrg.id, page, pageSize: PAGE_SIZE })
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
  const emptyText = user.role === 'REFILLER' ? 'No machines are assigned to you.' : 'No machines.';

  return (
    <section>
      <h1 className="mb-4 text-lg font-semibold">Machines</h1>
      {error && <ErrorMessage message={error} />}
      {!error && result === null && <p className="text-slate-500">Loading…</p>}
      {!error && result?.items.length === 0 && <p className="text-slate-500">{emptyText}</p>}
      {!error && result && result.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Location</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((m) => (
                  <tr key={m.machineCode} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2">
                      <Link
                        to={`/machines/${encodeURIComponent(m.machineCode)}`}
                        className="font-medium text-indigo-700 hover:underline"
                      >
                        {m.machineCode}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{m.displayName}</td>
                    <td className="px-3 py-2">{m.location}</td>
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
