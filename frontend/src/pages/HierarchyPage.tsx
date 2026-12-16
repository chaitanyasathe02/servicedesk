import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ApiError } from '../api/client';
import { getHierarchy, setReportingPersons } from '../api/endpoints';
import type { HierarchyUser } from '../api/types';
import { APPROVER_LABELS, isSuperAdmin, roleLabel, useAuth } from '../auth/AuthContext';
import { PersonChips, REPORTING_HINT } from '../components/ReportingPersonsField';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { Input, Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

type View = 'tree' | 'table';

interface TreeNode {
  user: HierarchyUser;
  // True when this person is already shown in full under another reporting person.
  linked: boolean;
  // Where the full card is (only set on linked nodes).
  alsoUnder: string | null;
  children: TreeNode[];
}

const byName = (a: HierarchyUser, b: HierarchyUser) => a.fullName.localeCompare(b.fullName);

/** Wraps matches of the search text in a highlight. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-yellow-200 px-0.5 text-slate-900">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** Editor for one person's reporting persons: chips, an Add select, the hint, Save and Cancel. */
function ReportingPersonsEditor({
  user,
  candidates,
  saving,
  error,
  onSave,
  onCancel,
}: {
  user: HierarchyUser;
  candidates: HierarchyUser[];
  saving: boolean;
  error: string | null;
  onSave: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(user.reportingPersons);
  const chosen = new Set(draft.map((p) => p.id));
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4">
      <h3 className="text-sm font-semibold text-slate-900">Reporting persons for {user.fullName}</h3>
      <PersonChips people={draft} disabled={saving} onRemove={(id) => setDraft(draft.filter((p) => p.id !== id))} />
      <div>
        <label htmlFor={`rp-${user.id}`} className="sr-only">
          Add a reporting person for {user.fullName}
        </label>
        <Select
          id={`rp-${user.id}`}
          value=""
          disabled={saving}
          className="max-w-xs"
          onChange={(e) => {
            const person = candidates.find((c) => c.id === e.target.value);
            if (person) setDraft([...draft, { id: person.id, fullName: person.fullName }]);
          }}
        >
          <option value="">Add…</option>
          {candidates
            .filter((c) => !chosen.has(c.id))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
        </Select>
      </div>
      <p className="text-xs text-slate-500">{REPORTING_HINT}</p>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button size="sm" loading={saving} onClick={() => onSave(draft.map((p) => p.id))}>
          Save
        </Button>
        <Button size="sm" variant="secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** Super Admin only: who reports to whom in the selected organization, editable in one place. */
export function HierarchyPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [items, setItems] = useState<HierarchyUser[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>('tree');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    setEditingId(null);
    setSaveError(null);
    void load();
  }, [load]);

  const model = useMemo(() => {
    const list = [...(items ?? [])].sort(byName);
    const kids = new Map<string, HierarchyUser[]>();
    list.forEach((u) => u.reportingPersons.forEach((p) => kids.set(p.id, [...(kids.get(p.id) ?? []), u])));

    // Everyone below a person, at any depth (cycle-safe).
    const below = (id: string): Set<string> => {
      const out = new Set<string>();
      const stack = [id];
      while (stack.length) {
        (kids.get(stack.pop() as string) ?? []).forEach((k) => {
          if (!out.has(k.id)) {
            out.add(k.id);
            stack.push(k.id);
          }
        });
      }
      return out;
    };

    const seen = new Set<string>();
    const build = (u: HierarchyUser): TreeNode => {
      seen.add(u.id);
      const children = (kids.get(u.id) ?? []).map((k) =>
        seen.has(k.id)
          ? { user: k, linked: true, alsoUnder: null, children: [] }
          : build(k),
      );
      return { user: u, linked: false, alsoUnder: null, children };
    };

    const top = list.filter((u) => u.reportingPersons.length === 0);
    const roots = top.filter((u) => kids.has(u.id)).map(build);
    // Anyone not reached (their reporting persons are outside this list) is shown as a root so nobody is lost.
    list.filter((u) => !seen.has(u.id) && u.reportingPersons.length > 0).forEach((u) => {
      if (!seen.has(u.id)) roots.push(build(u));
    });

    // Label linked cards with where the full card is.
    const home = new Map<string, string>();
    const walk = (n: TreeNode, parentName: string | null) => {
      if (!n.linked && parentName) home.set(n.user.id, parentName);
      n.children.forEach((c) => walk(c, n.user.fullName));
    };
    roots.forEach((r) => walk(r, null));
    const label = (n: TreeNode): TreeNode => ({
      ...n,
      alsoUnder: n.linked ? (home.get(n.user.id) ?? null) : null,
      children: n.children.map(label),
    });

    return {
      list,
      kids,
      below,
      roots: roots.map(label),
      loose: top.filter((u) => !kids.has(u.id)),
    };
  }, [items]);

  if (!user) return null;
  if (!isSuperAdmin(user)) return <Navigate to="/" replace />;

  const q = query.trim().toLowerCase();
  const matches = (u: HierarchyUser) => !q || u.fullName.toLowerCase().includes(q);
  const subtreeMatches = (n: TreeNode): boolean => matches(n.user) || (!n.linked && n.children.some(subtreeMatches));
  const prune = (nodes: TreeNode[]): TreeNode[] =>
    nodes.filter(subtreeMatches).map((n) => (n.linked ? n : { ...n, children: prune(n.children) }));

  function startEdit(id: string) {
    setEditingId(id);
    setSaveError(null);
  }

  async function save(target: HierarchyUser, ids: string[]) {
    setSaving(true);
    setSaveError(null);
    try {
      await setReportingPersons(target.id, ids);
      await load();
      setEditingId(null);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.messages.join(' ') : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function renderEditor(u: HierarchyUser): ReactNode {
    if (editingId !== u.id) return null;
    const excluded = model.below(u.id);
    const candidates = model.list.filter(
      (o) => o.id !== u.id && o.isActive && o.role !== 'REFILLER' && !excluded.has(o.id),
    );
    return (
      <ReportingPersonsEditor
        key={u.id}
        user={u}
        candidates={candidates}
        saving={saving}
        error={saveError}
        onSave={(ids) => void save(u, ids)}
        onCancel={() => setEditingId(null)}
      />
    );
  }

  const reportsToText = (u: HierarchyUser) =>
    u.reportingPersons.length === 0 ? 'Top of chain' : u.reportingPersons.map((p) => p.fullName).join(', ');

  function renderBadges(u: HierarchyUser) {
    return (
      <>
        <Badge tone="slate">{roleLabel(u.role, selectedOrg.isParent)}</Badge>
        {u.isCustomerSupport && <Badge tone="orange">Customer Support</Badge>}
        {u.approverTitle && <Badge tone="blue">{APPROVER_LABELS[u.approverTitle]}</Badge>}
        {!u.isActive && <Badge tone="slate">Inactive</Badge>}
      </>
    );
  }

  function renderEditButton(u: HierarchyUser) {
    if (u.role === 'DIRECTOR') return null;
    return (
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Edit reporting persons for ${u.fullName}`}
        disabled={editingId === u.id}
        onClick={() => startEdit(u.id)}
      >
        Edit
      </Button>
    );
  }

  function renderCard(node: TreeNode, isRoot: boolean, dimmed: boolean) {
    const u = node.user;
    const reports = model.kids.get(u.id)?.length ?? 0;
    return (
      <div
        className={`rounded-xl border p-3.5 ${
          node.linked ? 'border-dashed border-slate-300 bg-slate-50/60' : 'border-slate-200 bg-white shadow-sm'
        } ${dimmed ? 'opacity-50' : ''}`}
      >
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-60">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-medium ${u.isActive ? 'text-slate-900' : 'text-slate-500'}`}>
                <Highlight text={u.fullName} query={query} />
              </span>
              {renderBadges(u)}
              {node.linked && (
                <span className="text-xs italic text-slate-500">
                  (also under {node.alsoUnder ?? 'another person'})
                </span>
              )}
            </div>
            <div className="truncate text-xs text-slate-500">{u.email}</div>
            <div className="mt-1 text-xs text-slate-600">
              <span className="font-medium">Reports to:</span> {isRoot ? 'Top of chain' : reportsToText(u)}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {reports > 0 && (
              <span className="text-xs font-medium text-violet-700">{reports} report to them</span>
            )}
            {!node.linked && renderEditButton(u)}
          </div>
        </div>
        {!node.linked && renderEditor(u)}
      </div>
    );
  }

  // File-tree look: a vertical line down the left of each group of children, and a short horizontal stub into each card.
  function renderNodes(nodes: TreeNode[], depth: number) {
    return (
      <ul className={depth === 0 ? 'space-y-3' : ''}>
        {nodes.map((n, i) => {
          const last = i === nodes.length - 1;
          return (
            <li key={`${n.user.id}-${n.linked ? 'l' : 'f'}`} className={depth === 0 ? '' : 'relative pt-3 pl-8'}>
              {depth > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute left-3 top-0 w-px bg-slate-300"
                    style={{ height: last ? '2.5rem' : '100%' }}
                  />
                  <span aria-hidden="true" className="absolute left-3 top-10 h-px w-5 bg-slate-300" />
                </>
              )}
              {renderCard(n, depth === 0, !!q && !matches(n.user))}
              {n.children.length > 0 && renderNodes(n.children, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  const visibleRoots = prune(model.roots);
  const visibleLoose = model.loose.filter(matches);
  const tableRows = model.list.filter(matches);

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="Hierarchy"
        subtitle={`Who reports to whom at ${selectedOrg.name}.`}
        actions={
          <SegmentedControl
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'tree', label: 'Tree' },
              { value: 'table', label: 'Table' },
            ]}
          />
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Lines show who reports to whom. Escalations and approvals go upward.</p>
        <div className="relative w-full sm:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            aria-label="Search people by name"
            placeholder="Search by name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>
      {loadError && <Alert variant="error">{loadError}</Alert>}
      {!items && !loadError && <LoadingBlock />}
      {items && view === 'tree' && (
        <>
          <Card>
            <CardTitle>Reporting chain</CardTitle>
            {model.roots.length === 0 ? (
              <p className="text-sm text-slate-600">No chain yet. Use Edit on a person below to add a reporting person.</p>
            ) : visibleRoots.length === 0 ? (
              <p className="text-sm text-slate-600">No one in the chain matches "{query}".</p>
            ) : (
              renderNodes(visibleRoots, 0)
            )}
          </Card>
          <Card>
            <CardTitle>Not in the chain</CardTitle>
            <p className="mb-3 text-sm text-slate-600">
              These people have no reporting person and nobody reports to them yet, so escalations from them have nowhere to go.
            </p>
            {model.loose.length === 0 ? (
              <p className="text-sm text-slate-600">Everyone is in the chain.</p>
            ) : visibleLoose.length === 0 ? (
              <p className="text-sm text-slate-600">No one here matches "{query}".</p>
            ) : (
              <ul className="space-y-3">
                {visibleLoose.map((u) => (
                  <li key={u.id}>{renderCard({ user: u, linked: false, alsoUnder: null, children: [] }, true, false)}</li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
      {items && view === 'table' && (
        <Table>
          <Thead>
            <tr>
              <Th>Person</Th>
              <Th>Reports to</Th>
              <Th>People who report to them</Th>
              <Th className="w-24">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </Thead>
          <tbody>
            {tableRows.length === 0 && (
              <tr>
                <Td colSpan={4} className="text-slate-600">
                  No one matches "{query}".
                </Td>
              </tr>
            )}
            {tableRows.map((u) => {
              const reports = model.kids.get(u.id) ?? [];
              return (
                <Fragment key={u.id}>
                  <Tr>
                    <Td>
                      <div className="font-medium text-slate-900">
                        <Highlight text={u.fullName} query={query} />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">{renderBadges(u)}</div>
                    </Td>
                    <Td className={u.reportingPersons.length === 0 ? 'text-slate-500' : 'text-slate-800'}>
                      {reportsToText(u)}
                    </Td>
                    <Td className={reports.length === 0 ? 'text-slate-500' : 'text-slate-800'}>
                      {reports.length === 0 ? 'Nobody' : reports.map((r) => r.fullName).join(', ')}
                    </Td>
                    <Td>{renderEditButton(u)}</Td>
                  </Tr>
                  {editingId === u.id && (
                    <tr className="border-b border-slate-100">
                      <td colSpan={4} className="px-4 pb-4">
                        {renderEditor(u)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </Table>
      )}
    </section>
  );
}
