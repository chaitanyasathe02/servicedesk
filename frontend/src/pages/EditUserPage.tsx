import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { editPermissions, roleLabel, useAuth } from '../auth/AuthContext';
import { getUser, updateUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { PublicUser, UpdateUserInput, UserRole } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { errorText } from '../utils/format';

const inputClass = 'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm';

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
      <p className="text-slate-700">
        User not found.{' '}
        <Link to="/users" className="text-indigo-700 hover:underline">
          Back to users
        </Link>
      </p>
    );
  }
  if (loadError) return <ErrorMessage message={loadError} />;
  if (!target) return <p className="text-slate-500">Loading...</p>;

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
  const perms = editPermissions(actor, target);
  const canChangeRole = perms.roles.length > 1;
  const promotionOnly = !perms.fullName && !perms.password && !perms.isActive && canChangeRole;
  const nothing = !perms.fullName && !perms.password && !perms.isActive && !canChangeRole;

  const [fullName, setFullName] = useState(target.fullName);
  const [role, setRole] = useState<UserRole>(target.role);
  const [isActive, setIsActive] = useState(target.isActive);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function save(input: UpdateUserInput) {
    setErrors([]);
    setSaved(false);
    setSubmitting(true);
    try {
      await updateUser(target.id, input);
      await onSaved();
      setPassword('');
      setSaved(true);
    } catch (err) {
      setErrors(messagesOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const input: UpdateUserInput = {};
    if (perms.fullName && fullName.trim() !== target.fullName) input.fullName = fullName.trim();
    if (canChangeRole && role !== target.role) input.role = role;
    if (perms.isActive && isActive !== target.isActive) input.isActive = isActive;
    if (perms.password && password !== '') input.password = password;
    if (Object.keys(input).length === 0) {
      setSaved(false);
      setErrors(['Nothing to save: no changes were made.']);
      return;
    }
    await save(input);
  }

  async function handlePromote() {
    if (!window.confirm(`Promote ${target.fullName} to Super Admin?`)) return;
    await save({ role: 'ADMIN' });
  }

  const feedback = (
    <>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-red-600">
          {errors.map((msg) => (
            <li key={msg}>{msg}</li>
          ))}
        </ul>
      )}
      {saved && (
        <p role="status" className="text-sm text-green-700">
          Saved
        </p>
      )}
    </>
  );

  return (
    <section className="max-w-md">
      <h1 className="mb-4 text-lg font-semibold">Edit user</h1>
      <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <dl className="space-y-1 text-sm text-slate-700">
          <div>
            <dt className="inline font-medium">Email: </dt>
            <dd className="inline">{target.email}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Organization: </dt>
            <dd className="inline">{target.organization.name}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Role: </dt>
            <dd className="inline">{roleLabel(target.role, target.organization.isParent)}</dd>
          </div>
        </dl>

        {nothing && <p className="text-sm text-slate-700">You can view this user but not change them.</p>}

        {promotionOnly && (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handlePromote()}
              className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Promote to Super Admin
            </button>
            {feedback}
          </>
        )}

        {!nothing && !promotionOnly && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {perms.fullName && (
              <div>
                <label htmlFor="fullName" className="mb-1 block text-sm font-medium">
                  Full name
                </label>
                <input
                  id="fullName"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}
            {canChangeRole && (
              <div>
                <label htmlFor="role" className="mb-1 block text-sm font-medium">
                  Role
                </label>
                <select
                  id="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className={inputClass}
                >
                  {perms.roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r, target.organization.isParent)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {perms.isActive && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active (can sign in)
              </label>
            )}
            {perms.password && (
              <div>
                <label htmlFor="password" className="mb-1 block text-sm font-medium">
                  Reset password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  aria-describedby="password-hint"
                />
                <p id="password-hint" className="mt-1 text-xs text-slate-500">
                  The user will be signed out everywhere.
                </p>
              </div>
            )}
            {feedback}
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save'}
            </button>
          </form>
        )}

        <Link to="/users" className="block text-sm text-slate-600 hover:text-slate-900">
          Back to users
        </Link>
      </div>
    </section>
  );
}
