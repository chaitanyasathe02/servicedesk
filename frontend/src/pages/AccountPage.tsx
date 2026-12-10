import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { updateUser } from '../api/endpoints';
import { ApiError } from '../api/client';

const inputClass = 'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm';
const buttonClass =
  'rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50';

function messagesOf(err: unknown): string[] {
  return err instanceof ApiError ? err.messages : ['Something went wrong. Please try again.'];
}

function Errors({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-red-600">
      {messages.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}

export function AccountPage() {
  const { user, login, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [nameErrors, setNameErrors] = useState<string[]>([]);
  const [nameSaved, setNameSaved] = useState(false);
  const [nameBusy, setNameBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwErrors, setPwErrors] = useState<string[]>([]);
  const [pwSaved, setPwSaved] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  if (!user) return null;

  async function handleName(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setNameErrors([]);
    setNameSaved(false);
    const trimmed = fullName.trim();
    if (trimmed === user.fullName) {
      setNameErrors(['Nothing to save: the name is unchanged.']);
      return;
    }
    setNameBusy(true);
    try {
      await updateUser(user.id, { fullName: trimmed });
      await refreshUser();
      setNameSaved(true);
    } catch (err) {
      setNameErrors(messagesOf(err));
    } finally {
      setNameBusy(false);
    }
  }

  async function handlePassword(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setPwErrors([]);
    setPwSaved(false);
    if (newPassword !== confirm) {
      setPwErrors(['New passwords do not match.']);
      return;
    }
    setPwBusy(true);
    try {
      await updateUser(user.id, { password: newPassword, currentPassword });
    } catch (err) {
      setPwErrors(messagesOf(err));
      setPwBusy(false);
      return;
    }
    // The change revokes every refresh token, including this session, so sign in again silently.
    try {
      await login(user.email, newPassword);
    } catch {
      navigate('/login', { replace: true });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirm('');
    setPwSaved(true);
    setPwBusy(false);
  }

  return (
    <section className="max-w-md space-y-6">
      <h1 className="text-lg font-semibold">My account</h1>

      <dl className="space-y-1 rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-700">
        <div>
          <dt className="inline font-medium">Email: </dt>
          <dd className="inline">{user.email}</dd>
        </div>
        <div>
          <dt className="inline font-medium">Role: </dt>
          <dd className="inline">{user.role}</dd>
        </div>
        <div>
          <dt className="inline font-medium">Organization: </dt>
          <dd className="inline">{user.organization.name}</dd>
        </div>
      </dl>

      <form
        onSubmit={(e) => void handleName(e)}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
      >
        <h2 className="font-medium">Change name</h2>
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
        <Errors messages={nameErrors} />
        {nameSaved && (
          <p role="status" className="text-sm text-green-700">
            Saved
          </p>
        )}
        <button type="submit" disabled={nameBusy} className={buttonClass}>
          {nameBusy ? 'Saving...' : 'Save'}
        </button>
      </form>

      <form
        onSubmit={(e) => void handlePassword(e)}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
      >
        <h2 className="font-medium">Change password</h2>
        <div>
          <label htmlFor="currentPassword" className="mb-1 block text-sm font-medium">
            Current password
          </label>
          <input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="newPassword" className="mb-1 block text-sm font-medium">
            New password
          </label>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
        </div>
        <div>
          <label htmlFor="confirmPassword" className="mb-1 block text-sm font-medium">
            Confirm new password
          </label>
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={inputClass}
          />
        </div>
        <Errors messages={pwErrors} />
        {pwSaved && (
          <p role="status" className="text-sm text-green-700">
            Password changed
          </p>
        )}
        <button type="submit" disabled={pwBusy} className={buttonClass}>
          {pwBusy ? 'Changing...' : 'Change password'}
        </button>
      </form>
    </section>
  );
}
