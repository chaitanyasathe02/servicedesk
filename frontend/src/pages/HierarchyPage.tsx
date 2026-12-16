import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getHierarchy, setReportingPersons } from '../api/endpoints';
import type { HierarchyUser } from '../api/types';
import { APPROVER_LABELS, isSuperAdmin, roleLabel, useAuth } from '../auth/AuthContext';
import { PersonChips, REPORTING_HINT } from '../components/ReportingPersonsField';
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
  // The other reporting persons (this row is shown under the first one reached).
  alsoReportsTo: string[];
}

// Depth-first from the top (people with nobody above them). A person with several reporting persons is shown
// once, under the first one reached, and the others are noted as "also reports to".
function flatten(roots: HierarchyUser[], children: Map<string, HierarchyUser[]>): Row[] {
  const rows: Row[] = [];
  const seen = new Set<string>();
  const visit = (user: HierarchyUser, depth: number, parentId: string | null) => {
    if (seen.has(user.id)) return;
    seen.add(user.id);
    rows.push({
      user,
      depth,
      alsoReportsTo: user.reportingPersons.filter((p) => p.id !== parentId).map((p) => p.fullName),
    });
    (children.get(user.id) ?? []).forEach((child) => visit(child, depth + 1, user.id));
  };
  roots.forEach((root) => visit(root, 0, null));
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
    list.forEach((u) =>
      u.reportingPersons.forEach((p) => kids.set(p.id, [...(kids.get(p.id) ?? []), u])),
    );
    const top = list.filter((u) => u.reportingPersons.length === 0);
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

  async function save(target: HierarchyUser, ids: string[]) {
    setSavingId(target.id);
    setRowErrors((prev) => ({ ...prev, [target.id]: '' }));
    try {
      await setReportingPersons(target.id, ids);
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

  function renderRow({ user: u, depth, alsoReportsTo }: Row) {
    const inactiveNames = u.reportingPersons.filter((p) => byId.get(p.id)?.isActive === false).map((p) => p.fullName);
    const chosen = new Set(u.reportingPersons.map((p) => p.id));
    const options = (items ?? []).filter((o) => o.id !== u.id && o.isActive && !chosen.has(o.id));
    return (
      <li key={u.id} className="py-3" style={{ paddingLeft: `${depth * 1.5}rem` }}>
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-medium ${u.isActive ? 'text-slate-900' : 'text-slate-500'}`}>{u.fullName}</span>
              <Badge tone="slate">{roleLabel(u.role, selectedOrg.isParent)}</Badge>
              {u.isCustomerSupport && <Badge tone="orange">Customer Support</Badge>}
              {u.approverTitle && <Badge tone="blue">{APPROVER_LABELS[u.approverTitle]}</Badge>}
              {!u.isActive && <Badge tone="slate">Inactive</Badge>}
              {inactiveNames.length > 0 && <Badge tone="amber">Inactive: {inactiveNames.join(', ')}</Badge>}
            </div>
            <div className="truncate text-xs text-slate-500">{u.email}</div>
            {alsoReportsTo.length > 0 && (
              <div className="text-xs text-slate-500">(also reports to {alsoReportsTo.join(', ')})</div>
            )}
          </div>
          {u.role !== 'DIRECTOR' && (
            <div className="w-72 space-y-2">
              <PersonChips
                people={u.reportingPersons}
                disabled={savingId === u.id}
                onRemove={(id) =>
                  void save(
                    u,
                    u.reportingPersons.filter((p) => p.id !== id).map((p) => p.id),
                  )
                }
              />
              <label htmlFor={`rp-${u.id}`} className="sr-only">
                Add a reporting person for {u.fullName}
              </label>
              <Select
                id={`rp-${u.id}`}
                value=""
                disabled={savingId === u.id}
                onChange={(e) => e.target.value && void save(u, [...u.reportingPersons.map((p) => p.id), e.target.value])}
              >
                <option value="">Add…</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.fullName}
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
              <p className="text-sm text-slate-600">No chain yet. Add a reporting person for someone below.</p>
            ) : (
              <ul className="divide-y divide-slate-100">{treeRows.map(renderRow)}</ul>
            )}
          </Card>
          <Card>
            <CardTitle>Not in the chain</CardTitle>
            {loose.length === 0 ? (
              <p className="text-sm text-slate-600">Everyone is in the chain.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {loose.map((u) => renderRow({ user: u, depth: 0, alsoReportsTo: [] }))}
              </ul>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
