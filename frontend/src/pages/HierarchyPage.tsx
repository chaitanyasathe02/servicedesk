import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getHierarchy, setReportsTo } from '../api/endpoints';
import type { HierarchyUser } from '../api/types';
import { APPROVER_LABELS, isSuperAdmin, roleLabel, useAuth } from '../auth/AuthContext';
import { REPORTING_HINT } from '../components/ReportsToField';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Card, CardTitle } from '../components/ui/Card';
import { Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

interface Row {
  user: HierarchyUser;
  depth: number;
}

// Depth-first walk so each person appears under their reporting person. Cycles cannot exist (the server refuses them).
function flatten(roots: HierarchyUser[], children: Map<string, HierarchyUser[]>): Row[] {
  const rows: Row[] = [];
  const visit = (user: HierarchyUser, depth: number, seen: Set<string>) => {
    if (seen.has(user.id)) return;
    seen.add(user.id);
    rows.push({ user, depth });
    (children.get(user.id) ?? []).forEach((child) => visit(child, depth + 1, seen));
  };
  roots.forEach((root) => visit(root, 0, new Set()));
  return rows;
}

/** Super Admin only: who reports to whom in the selected organization, editable in one place. */
export function HierarchyPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [items, setItems] = useState<HierarchyUser[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await getHierarchy(selectedOrg.id)).items);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err));
    }
  }, [selectedOrg.id]);

  useEffect(() => {
    setItems(null);
    setRowErrors({});
    void load();
  }, [load]);

  const { treeRows, loose, byId } = useMemo(() => {
    const list = items ?? [];
    const lookup = new Map(list.map((u) => [u.id, u]));
    const kids = new Map<string, HierarchyUser[]>();
    list.forEach((u) => {
      if (u.reportsTo) kids.set(u.reportsTo.id, [...(kids.get(u.reportsTo.id) ?? []), u]);
    });
    // A reporting person outside this list (should not happen) is treated as no reporting person.
    const top = list.filter((u) => !u.reportsTo || !lookup.has(u.reportsTo.id));
    return {
      byId: lookup,
      treeRows: flatten(
        top.filter((u) => kids.has(u.id)),
        kids,
      ),
      loose: top.filter((u) => !kids.has(u.id)),
    };
  }, [items]);

  if (!user) return null;
  if (!isSuperAdmin(user)) return <Navigate to="/" replace />;

  async function change(target: HierarchyUser, reportsToId: string) {
    setSavingId(target.id);
    setRowErrors((prev) => ({ ...prev, [target.id]: '' }));
    try {
      await setReportsTo(target.id, reportsToId || null);
      await load();
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [target.id]: err instanceof ApiError ? err.messages.join(' ') : 'Could not save. Please try again.',
      }));
    } finally {
      setSavingId(null);
    }
  }

  function renderRow({ user: u, depth }: Row) {
    const managerInactive = u.reportsTo !== null && byId.get(u.reportsTo.id)?.isActive === false;
    const options = (items ?? []).filter((o) => o.id !== u.id && (o.isActive || o.id === u.reportsTo?.id));
    return (
      <li key={u.id} className="py-3" style={{ paddingLeft: `${depth * 1.5}rem` }}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-medium ${u.isActive ? 'text-slate-900' : 'text-slate-500'}`}>{u.fullName}</span>
              <Badge tone="slate">{roleLabel(u.role, selectedOrg.isParent)}</Badge>
              {u.isCustomerSupport && <Badge tone="orange">Customer Support</Badge>}
              {u.approverTitle && <Badge tone="blue">{APPROVER_LABELS[u.approverTitle]}</Badge>}
              {!u.isActive && <Badge tone="slate">Inactive</Badge>}
              {managerInactive && <Badge tone="amber">Reporting person is inactive</Badge>}
            </div>
            <div className="truncate text-xs text-slate-500">{u.email}</div>
          </div>
          {u.role !== 'DIRECTOR' && (
            <div className="w-60">
              <label htmlFor={`rp-${u.id}`} className="sr-only">
                Reporting person for {u.fullName}
              </label>
              <Select
                id={`rp-${u.id}`}
                value={u.reportsTo?.id ?? ''}
                disabled={savingId === u.id}
                onChange={(e) => void change(u, e.target.value)}
              >
                <option value="">— nobody —</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.fullName}
                    {o.isActive ? '' : ' (inactive)'}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
        {rowErrors[u.id] && <p className="mt-1 text-sm text-red-600">{rowErrors[u.id]}</p>}
      </li>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Hierarchy" subtitle={`Who reports to whom at ${selectedOrg.name}. ${REPORTING_HINT}`} />
      {loadError && <Alert variant="error">{loadError}</Alert>}
      {!items && !loadError && <LoadingBlock />}
      {items && (
        <>
          <Card>
            <CardTitle>Reporting chain</CardTitle>
            {treeRows.length === 0 ? (
              <p className="text-sm text-slate-600">No chain yet. Choose a reporting person for someone below.</p>
            ) : (
              <ul className="divide-y divide-slate-100">{treeRows.map(renderRow)}</ul>
            )}
          </Card>
          <Card>
            <CardTitle>Not in the chain</CardTitle>
            {loose.length === 0 ? (
              <p className="text-sm text-slate-600">Everyone is in the chain.</p>
            ) : (
              <ul className="divide-y divide-slate-100">{loose.map((u) => renderRow({ user: u, depth: 0 }))}</ul>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
