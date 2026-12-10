import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { canManageUsers, useAuth } from '../auth/AuthContext';
import { createAssignment, endAssignment, listAssignments, listUsers } from '../api/endpoints';
import type { Assignment, Machine, PublicUser } from '../api/types';
import { errorText, formatDate } from '../utils/format';
import { ErrorMessage } from './ErrorMessage';

export function MachineRefillers({ machine }: { machine: Machine }) {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [candidates, setCandidates] = useState<PublicUser[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canManage = user ? canManageUsers(user) : false;
  const code = machine.machineCode;

  const load = useCallback(async () => {
    try {
      setAssignments(
        (
          await listAssignments({
            organizationId: machine.organizationId,
            machineCode: code,
            includeEnded: showHistory,
            pageSize: 100,
          })
        ).items,
      );
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [code, machine.organizationId, showHistory]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canManage) return;
    listUsers({ organizationId: machine.organizationId, role: 'REFILLER', pageSize: 100 })
      .then((page) => setCandidates(page.items))
      .catch((err: unknown) => setError(errorText(err)));
  }, [canManage, machine.organizationId]);

  // Active assignments are needed to exclude refillers even when history is shown.
  const activeIds = new Set(
    (assignments ?? []).filter((a) => a.endedAt === null).map((a) => a.refillerId),
  );
  const eligible = candidates.filter((u) => u.isActive && !activeIds.has(u.id));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setSelected('');
      await load();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function onAssign(e: FormEvent) {
    e.preventDefault();
    if (selected) void run(() => createAssignment(selected, code));
  }

  function onEnd(a: Assignment) {
    if (window.confirm(`End assignment of ${a.refillerName} to machine ${code}?`)) {
      void run(() => endAssignment(a.id));
    }
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Refillers</h2>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showHistory}
            onChange={(e) => setShowHistory(e.target.checked)}
          />
          Show history
        </label>
      </div>

      {error && <ErrorMessage message={error} />}
      {actionError && <ErrorMessage message={actionError} />}
      {!error && assignments === null && <p className="text-slate-500">Loading…</p>}
      {!error && assignments?.length === 0 && <p className="text-slate-500">No refillers assigned.</p>}
      {!error && assignments && assignments.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Email</th>
                <th className="px-3 py-2 font-medium">Assigned</th>
                {showHistory && <th className="px-3 py-2 font-medium">Ended</th>}
                {canManage && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => (
                <tr
                  key={a.id}
                  className={`border-b border-slate-100 last:border-0 ${a.endedAt ? 'text-slate-400' : ''}`}
                >
                  <td className="px-3 py-2">{a.refillerName}</td>
                  <td className="px-3 py-2">{a.refillerEmail}</td>
                  <td className="px-3 py-2">{formatDate(a.assignedAt)}</td>
                  {showHistory && (
                    <td className="px-3 py-2">{a.endedAt ? formatDate(a.endedAt) : ''}</td>
                  )}
                  {canManage && (
                    <td className="px-3 py-2 text-right">
                      {!a.endedAt && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onEnd(a)}
                          className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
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
      )}

      {canManage && assignments !== null && (
        <div className="mt-3">
          {eligible.length === 0 ? (
            <p className="text-sm text-slate-500">No eligible refillers to assign.</p>
          ) : (
            <form onSubmit={onAssign} className="flex flex-wrap items-center gap-2">
              <label htmlFor="assign-refiller" className="sr-only">
                Refiller
              </label>
              <select
                id="assign-refiller"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
              >
                <option value="">Select refiller…</option>
                {eligible.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!selected || busy}
                className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Assign
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}