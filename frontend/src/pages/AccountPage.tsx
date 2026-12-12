import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { roleLabel, useAuth } from '../auth/AuthContext';
import { updateUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { Field, Input } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { PERSON_NAME_HINT, PERSON_NAME_HTML_PATTERN } from '../utils/validation';

function messagesOf(err: unknown): string[] {
  return err instanceof ApiError ? err.messages : ['Something went wrong. Please try again.'];
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 truncate font-medium text-slate-900" title={value}>
        {value}
      </dd>
    </div>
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
    <section className="mx-auto max-w-xl space-y-6">
      <PageHeader title="My account" subtitle="Your sign-in details and password" />

      <Card>
        <dl className="divide-y divide-slate-100">
          <InfoRow label="Email" value={user.email} />
          <InfoRow label="Role" value={roleLabel(user.role, user.organization.isParent)} />
          <InfoRow label="Organization" value={user.organization.name} />
        </dl>
      </Card>

      <Card>
        <form onSubmit={(e) => void handleName(e)} className="space-y-4">
          <CardTitle>Change name</CardTitle>
          <Field id="fullName" label="Full name">
            <Input id="fullName" required maxLength={255} pattern={PERSON_NAME_HTML_PATTERN} title={PERSON_NAME_HINT} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Alert variant="error" messages={nameErrors} />
          {nameSaved && <Alert variant="success">Name saved.</Alert>}
          <Button type="submit" loading={nameBusy}>
            {nameBusy ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Card>

      <Card>
        <form onSubmit={(e) => void handlePassword(e)} className="space-y-4">
          <CardTitle>Change password</CardTitle>
          <Field id="currentPassword" label="Current password">
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </Field>
          <Field id="newPassword" label="New password" hint="At least 8 characters.">
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-describedby="newPassword-hint"
            />
          </Field>
          <Field id="confirmPassword" label="Confirm new password">
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <Alert variant="error" messages={pwErrors} />
          {pwSaved && <Alert variant="success">Password changed.</Alert>}
          <Button type="submit" loading={pwBusy}>
            {pwBusy ? 'Changing…' : 'Change password'}
          </Button>
        </form>
      </Card>
    </section>
  );
}
