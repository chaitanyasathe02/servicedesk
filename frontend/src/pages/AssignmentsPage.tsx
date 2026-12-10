import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { canManageUsers, useAuth } from '../auth/AuthContext';
import { endAssignment, listAssignments } from '../api/endpoints';
import type { Assignment, Paginated } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { Pagination } from '../components/Pagination';
import { useOrganization } from '../org/OrganizationContext';
import { errorText, formatDate } from '../utils/format';

const PAGE_SIZE = 50;

export function AssignmentsPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [result, setResult] = useState<Paginated<Assignment> | null>(null);
  const [page, setPage] = useState(1);
  const [includeEnded, setIncludeEnded] = useState(false);
  const [machineCode, setMachineCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setResult(
        await listAssignments({
          organizationId: selectedOrg.id,
          includeEnded,
          machineCode: machineCode.trim() || undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
      );
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [selectedOrg.id, includeEnded, machineCode, page]);

  useEffect(() => {
    setPage(1);
  }, [selectedOrg.id, includeEnded, machineCode]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (!user) return null;
  const canManage = canManageUsers(user);

  async function onEnd(a: Assignment) {
    if (!window.confirm(`End assignment of ${a.refillerName} to machine ${a.machineCode}?`)) return;
    setActionError(null);
    try {
      await endAssignment(a.id);
      await load();
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Assignments</h1>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="machine-filter" className="sr-only">
            Machine code
          </label>
          <input
            id="machine-filter"
            type="text"
            value={machineCode}
            onChange={(e) => setMachineCode(e.target.value)}
            placeholder="Filter by machine code"
            className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          />
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={includeEnded}
              onChange={(e) => setIncludeEnded(e.target.checked)}
            />
            Show ended
          </label>
        </div>
      </div>

      {error && <ErrorMessage message={error} />}
      {actionError && <ErrorMessage message={actionError} />}
      {!error && result === null && <p className="text-slate-500">Loading…</p>}
      {!error && result?.items.length === 0 && <p className="text-slate-500">No assignments found.</p>}
      {!error && result && result.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Refiller</th>
                  <th className="px-3 py-2 font-medium">Machine</th>
                  <th className="px-3 py-2 font-medium">Assigned</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  {canManage && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {result.items.map((a) => (
                  <tr
                    key={a.id}
                    className={`border-b border-slate-100 last:border-0 ${a.endedAt ? 'text-slate-400' : ''}`}
                  >
                    <td className="px-3 py-2">
                      <div>{a.refillerName}</div>
                      <div className="text-xs text-slate-500">{a.refillerEmail}</div>
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        to={`/machines/${encodeURIComponent(a.machineCode)}`}
                        className="font-medium text-indigo-700 hover:underline"
                      >
                        {a.machineCode}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{formatDate(a.assignedAt)}</td>
                    <td className="px-3 py-2">
                      {a.endedAt ? (
                        `Ended ${formatDate(a.endedAt)}`
                      ) : (
                        <span className="rounded bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                          Active
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-3 py-2 text-right">
                        {!a.endedAt && (
                          <button
                            type="button"
                            onClick={() => void onEnd(a)}
                            className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100"
                          >
                            End
                          </button>
                        )}
                      </td>
                    )}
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
