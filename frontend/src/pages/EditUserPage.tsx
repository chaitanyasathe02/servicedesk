import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { APPROVER_LABELS, canSetApprover, canSetCustomerSupport, editPermissions, isSuperAdmin, roleLabel, useAuth } from '../auth/AuthContext';
import { getUser, listOrganizations, updateUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { ApproverTitle, OrgRef, PublicUser, UpdateUserInput, UserRole } from '../api/types';
import { Alert } from '../components/ui/Alert';
import { Button, buttonClasses } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { Combobox } from '../components/ui/Combobox';
import { ConfirmDialog } from '../components/ui/ConfirmButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Input, Select } from '../components/ui/Field';
import { ReportingPersonsField } from '../components/ReportingPersonsField';
import type { PersonRef } from '../components/ReportingPersonsField';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { errorText } from '../utils/format';
import { PERSON_NAME_HINT, PERSON_NAME_HTML_PATTERN } from '../utils/validation';

async function fetchOrganizations(search: string): Promise<OrgRef[]> {
  return (await listOrganizations({ search: search || undefined, pageSize: 20 })).items;
}

function messagesOf(err: unknown): string[] {
  if (err instanceof ApiError) return err.messages;
  return ['Could not save. Please try again.'];
}

export function EditUserPage() {
  const { user } = useAuth();
  const { id = '' } = useParams();
  const [target, setTarget] = useState<PublicUser | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTarget(await getUser(id));
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 404) setNotFound(true);
      else setLoadError(errorText(err));
    }
  }, [id]);

  useEffect(() => {
    setTarget(null);
    setNotFound(false);
    setLoadError(null);
    void load();
  }, [load]);

  if (!user) return null;
  if (id === user.id) return <Navigate to="/account" replace />;
  if (notFound) {
    return (
      <EmptyState
        icon={UserX}
        message="User not found"
        action={
          <Link to="/users" className={buttonClasses('secondary')}>
            Back to users
          </Link>
        }
      />
    );
  }
  if (loadError) return <Alert variant="error">{loadError}</Alert>;
  if (!target) return <LoadingBlock />;

  return <EditUserForm actor={user} target={target} onSaved={load} />;
}

function EditUserForm({
  actor,
  target,
  onSaved,
}: {
  actor: PublicUser;
  target: PublicUser;
  onSaved: () => Promise<void>;
}) {
  const { refreshUser } = useAuth();
  // The organization the user will be in after saving (a move is possible for the Director and Super Admin).
  const [org, setOrg] = useState<OrgRef>(target.organization);
  const moving = org.id !== target.organization.id;
  const perms = editPermissions(actor, target, org.isParent);
  const canChangeRole = perms.roles.length > 1;
  const nothing =
    !perms.fullName && !perms.password && !perms.isActive && !perms.email && !perms.organization && !canChangeRole;

  const [fullName, setFullName] = useState(target.fullName);
  const [email, setEmail] = useState(target.email);
  const [role, setRole] = useState<UserRole>(target.role);
  const [isActive, setIsActive] = useState(target.isActive);
  const [isCustomerSupport, setIsCustomerSupport] = useState(target.isCustomerSupport);
  const showSupport = canSetCustomerSupport(actor, org.isParent, role);
  const [approverTitle, setApproverTitle] = useState<ApproverTitle | ''>(target.approverTitle ?? '');
  const showApprover = canSetApprover(actor, org.isParent, role);
  const [reportingPersons, setReportingPersons] = useState<PersonRef[]>(target.reportingPersons);
  // Super Admin only; hidden while moving organization (the server clears the chain on a move).
  const showReportsTo = isSuperAdmin(actor) && !moving && role !== 'REFILLER' && role !== 'DIRECTOR';
  const emailChanged = email.trim().toLowerCase() !== target.email.toLowerCase();
  // Leaving 24buy7 clears Customer Support and the approver title on the server; nothing to send.
  const leavingParent = moving && target.organization.isParent && !org.isParent;

  function changeOrganization(next: OrgRef) {
    setOrg(next);
    // Keep the role valid for the new organization (for example, an ADMIN in 24buy7 means Super Admin).
    const roles = editPermissions(actor, target, next.isParent).roles;
    if (!roles.includes(role)) setRole(roles.includes('STAFF') ? 'STAFF' : roles[0]);
  }
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deactivateInput, setDeactivateInput] = useState<UpdateUserInput | null>(null);

  async function save(input: UpdateUserInput) {
    setErrors([]);
    setSaved(false);
    setSubmitting(true);
    try {
      await updateUser(target.id, input);
      await onSaved();
      // Keep the signed-in user's name, role and organization in the shell up to date.
      if (target.id === actor.id) await refreshUser();
      setPassword('');
      setSaved(true);
    } catch (err) {
      setErrors(messagesOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const input: UpdateUserInput = {};
    if (perms.fullName && fullName.trim() !== target.fullName) input.fullName = fullName.trim();
    if (perms.email && emailChanged) input.email = email.trim();
    if (perms.organization && moving) input.organizationId = org.id;
    if (canChangeRole && role !== target.role) input.role = role;
    if (perms.isActive && isActive !== target.isActive) input.isActive = isActive;
    if (showSupport && isCustomerSupport !== target.isCustomerSupport) input.isCustomerSupport = isCustomerSupport;
    // Only a Super Admin clears these when a role change rules them out; a move out of 24buy7 clears them anyway.
    const clearsDuties = isSuperAdmin(actor) && !leavingParent && role !== target.role;
    // Moving someone to a role that cannot be on Customer Support clears the duty.
    if (clearsDuties && !showSupport && target.isCustomerSupport) input.isCustomerSupport = false;
    if (showApprover && approverTitle !== (target.approverTitle ?? '')) input.approverTitle = approverTitle || null;
    // Moving someone to a role that cannot be an approver clears the title.
    if (clearsDuties && !showApprover && target.approverTitle) input.approverTitle = null;
    const sameIds = (a: PersonRef[], b: PersonRef[]) => a.length === b.length && a.every((p) => b.some((q) => q.id === p.id));
    if (showReportsTo && !sameIds(reportingPersons, target.reportingPersons)) {
      input.reportingPersonIds = reportingPersons.map((p) => p.id);
    }
    if (perms.password && password !== '') input.password = password;
    if (input.email !== undefined && input.password === undefined) {
      setSaved(false);
      setErrors(['Set a new password when changing the email.']);
      return;
    }
    if (Object.keys(input).length === 0) {
      setSaved(false);
      setErrors(['Nothing to save: no changes were made.']);
      return;
    }
    if (input.isActive === false) {
      setDeactivateInput(input);
      return;
    }
    void save(input);
  }

  const feedback = (
    <>
      <Alert variant="error" messages={errors} />
      {saved && <Alert variant="success">Changes saved.</Alert>}
    </>
  );

  return (
    <section className="mx-auto max-w-xl">
      <PageHeader title="Edit user" subtitle={target.fullName} />
      <Card className="space-y-5">
        <dl className="divide-y divide-slate-100 text-sm">
          {[
            ['Email', target.email],
            ['Organization', target.organization.name],
            ['Role', roleLabel(target.role, target.organization.isParent)],
            ['Reporting persons', target.reportingPersons.map((p) => p.fullName).join(', ') || 'Nobody'],
          ].map(([label, value]) => (
            <div key={label} className="flex gap-3 py-2">
              <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
              <dd className="min-w-0 truncate font-medium text-slate-900" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

        {nothing && <Alert variant="info">You can view this user but not change them.</Alert>}

        {!nothing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {perms.fullName && (
              <Field id="fullName" label="Full name">
                <Input id="fullName" required autoFocus maxLength={255} pattern={PERSON_NAME_HTML_PATTERN} title={PERSON_NAME_HINT} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </Field>
            )}
            {perms.email && (
              <Field id="email" label="Email (login)" hint="Changing it needs a new password below. The user is signed out at once.">
                <Input
                  id="email"
                  type="email"
                  required
                  maxLength={255}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby="email-hint"
                />
              </Field>
            )}
            {perms.organization && (
              <Field
                id="organization"
                label="Organization"
                hint="Only possible when the user has no open tickets or waiting transfers. Leaving 24buy7 removes Customer Support and the approver title."
              >
                <Combobox<OrgRef>
                  id="organization"
                  value={org}
                  onChange={changeOrganization}
                  fetchOptions={fetchOrganizations}
                  getKey={(o) => o.id}
                  getLabel={(o) => o.name}
                  placeholder="Choose organization"
                  emptyText="No organizations found"
                  renderOption={(o) => (
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold">{o.name}</span>
                      {o.isParent && <Badge tone="slate">Parent</Badge>}
                    </span>
                  )}
                />
              </Field>
            )}
            {canChangeRole && (
              <Field id="role" label="Role">
                <Select id="role" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  {perms.roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r, org.isParent)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {perms.isActive && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-violet-600"
                />
                Active (can sign in)
              </label>
            )}
            {showSupport && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isCustomerSupport}
                  onChange={(e) => setIsCustomerSupport(e.target.checked)}
                  className="h-4 w-4 accent-violet-600"
                />
                Customer Support (receives tickets sent to the support team)
              </label>
            )}
            {showApprover && (
              <Field id="approverTitle" label="Approver" optional hint="Lets others ask this person for approval.">
              <Select
                id="approverTitle"
                value={approverTitle}
                onChange={(e) => setApproverTitle(e.target.value as ApproverTitle | '')}
              >
                <option value="">None</option>
                {(Object.keys(APPROVER_LABELS) as ApproverTitle[]).map((t) => (
                  <option key={t} value={t}>
                    {APPROVER_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            )}
            {showReportsTo && (
              <ReportingPersonsField organizationId={org.id} excludeUserId={target.id} value={reportingPersons} onChange={setReportingPersons} />
            )}
            {perms.password && (
              <Field
                id="password"
                label={emailChanged ? 'New password' : 'Reset password'}
                optional={!emailChanged}
                hint={
                  emailChanged
                    ? 'Required with a new email. Give it to the user; the old email and password stop working.'
                    : 'The user will be signed out everywhere.'
                }
              >
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required={emailChanged}
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="password-hint"
                />
              </Field>
            )}
            {feedback}
            <Button type="submit" loading={submitting}>
              {submitting ? 'Saving…' : 'Save'}
            </Button>
          </form>
        )}

        <Link to="/users" className="block text-sm text-slate-600 hover:text-slate-900">
          ← Back to users
        </Link>
      </Card>

      {deactivateInput && (
        <ConfirmDialog
          title="Deactivate this user?"
          message={`${target.fullName} will no longer be able to sign in.`}
          confirmLabel="Deactivate"
          danger
          onCancel={() => setDeactivateInput(null)}
          onConfirm={() => {
            const input = deactivateInput;
            setDeactivateInput(null);
            void save(input);
          }}
        />
      )}
    </section>
  );
}
