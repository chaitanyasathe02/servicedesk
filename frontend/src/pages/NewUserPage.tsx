import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { creatableRoles, roleLabel, useAuth } from '../auth/AuthContext';
import { createUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { UserRole } from '../api/types';
import { useOrganization } from '../org/OrganizationContext';

const inputClass = 'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm';

export function NewUserPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('STAFF');
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;
  const roles = creatableRoles(user, selectedOrg);
  if (roles.length === 0) {
    return (
      <p className="text-slate-700">
        {user.role === 'DIRECTOR'
          ? 'The Director only grants Super Admin access. Select 24buy7 in the organization picker to do that.'
          : "You can't create users in this organization."}
      </p>
    );
  }
  // Keep the chosen role valid when the allowed list changes (e.g. the Director only has ADMIN).
  const effectiveRole = roles.includes(role) ? role : roles[0];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    setSubmitting(true);
    try {
      await createUser({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        role: effectiveRole,
        organizationId: selectedOrg.id,
      });
      navigate('/users');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.statusCode === 403 ? ["You can't create this user: " + err.message] : err.messages);
      } else {
        setErrors(['Could not create the user. Please try again.']);
      }
      setSubmitting(false);
    }
  }

  return (
    <section className="max-w-md">
      <h1 className="mb-4 text-lg font-semibold">New user</h1>
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
      >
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
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            aria-describedby="password-hint"
          />
          <p id="password-hint" className="mt-1 text-xs text-slate-500">
            At least 8 characters.
          </p>
        </div>
        <div>
          <label htmlFor="role" className="mb-1 block text-sm font-medium">
            Role
          </label>
          <select
            id="role"
            value={effectiveRole}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className={inputClass}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r, selectedOrg.isParent)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <p className="text-sm text-slate-700">Organization: {selectedOrg.name}</p>
        </div>

        {errors.length > 0 && (
          <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-red-600">
            {errors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Creating…' : 'Create user'}
          </button>
          <Link to="/users" className="text-sm text-slate-600 hover:text-slate-900">
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}
