import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { APPROVER_LABELS, canSetApprover, canSetCustomerSupport, editPermissions, roleLabel, useAuth } from '../auth/AuthContext';
import { getUser, updateUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { ApproverTitle, PublicUser, UpdateUserInput, UserRole } from '../api/types';
import { Alert } from '../components/ui/Alert';
import { Button, buttonClasses } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmButton, ConfirmDialog } from '../components/ui/ConfirmButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Input, Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { errorText } from '../utils/format';
import { PERSON_NAME_HINT, PERSON_NAME_HTML_PATTERN } from '../utils/validation';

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
  const perms = editPermissions(actor, target);
  const canChangeRole = perms.roles.length > 1;
  const promotionOnly = !perms.fullName && !perms.password && !perms.isActive && canChangeRole;
  const nothing = !perms.fullName && !perms.password && !perms.isActive && !canChangeRole;

  const [fullName, setFullName] = useState(target.fullName);
  const [role, setRole] = useState<UserRole>(target.role);
  const [isActive, setIsActive] = useState(target.isActive);
  const [isCustomerSupport, setIsCustomerSupport] = useState(target.isCustomerSupport);
  const showSupport = canSetCustomerSupport(actor, target.organization.isParent, role);
  const [approverTitle, setApproverTitle] = useState<ApproverTitle | ''>(target.approverTitle ?? '');
  const showApprover = canSetApprover(actor, target.organization.isParent, role);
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
    if (canChangeRole && role !== target.role) input.role = role;
    if (perms.isActive && isActive !== target.isActive) input.isActive = isActive;
    if (showSupport && isCustomerSupport !== target.isCustomerSupport) input.isCustomerSupport = isCustomerSupport;
    // Moving someone to a role that cannot be on Customer Support clears the duty.
    if (!showSupport && target.isCustomerSupport && role !== target.role) input.isCustomerSupport = false;
    if (showApprover && approverTitle !== (target.approverTitle ?? '')) input.approverTitle = approverTitle || null;
    // Moving someone to a role that cannot be an approver clears the title.
    if (!showApprover && target.approverTitle && role !== target.role) input.approverTitle = null;
    if (perms.password && password !== '') input.password = password;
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

        {promotionOnly && (
          <>
            <ConfirmButton
              label="Promote to Super Admin"
              title="Promote to Super Admin?"
              message={`${target.fullName} will get full admin access across all organizations.`}
              variant="primary"
              loading={submitting}
              onConfirm={() => void save({ role: 'ADMIN' })}
            />
            {feedback}
          </>
        )}

        {!nothing && !promotionOnly && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {perms.fullName && (
              <Field id="fullName" label="Full name">
                <Input id="fullName" required autoFocus maxLength={255} pattern={PERSON_NAME_HTML_PATTERN} title={PERSON_NAME_HINT} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </Field>
            )}
            {canChangeRole && (
              <Field id="role" label="Role">
                <Select id="role" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  {perms.roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r, target.organization.isParent)}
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
            {perms.password && (
              <Field id="password" label="Reset password" optional hint="The user will be signed out everywhere.">
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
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
