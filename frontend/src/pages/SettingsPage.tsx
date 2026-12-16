import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import {
  getNotPickedUpThreshold,
  getTicketVisibility,
  updateNotPickedUpThreshold,
  updateTicketVisibility,
} from '../api/endpoints';
import type { NotPickedUpThresholdSetting, TicketVisibilitySetting, UserRole } from '../api/types';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { errorText, formatDate } from '../utils/format';

const CHOICES: Array<{ role: UserRole; label: string }> = [
  { role: 'ADMIN', label: 'Admin' },
  { role: 'MANAGER', label: 'Manager' },
  { role: 'STAFF', label: 'Staff' },
];

const checkboxClass = 'h-4 w-4 accent-violet-600';

function NotPickedUpCard() {
  const [setting, setSetting] = useState<NotPickedUpThresholdSetting | null>(null);
  const [hours, setHours] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getNotPickedUpThreshold()
      .then((data) => {
        setSetting(data);
        setHours(String(data.hours));
      })
      .catch((err: unknown) => setError(errorText(err)));
  }, []);

  const value = Number(hours);
  const valid = Number.isInteger(value) && value >= 1 && value <= 72;

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const data = await updateNotPickedUpThreshold(value);
      setSetting(data);
      setHours(String(data.hours));
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="space-y-5">
      <div>
        <CardTitle>Not picked up threshold</CardTitle>
        <p className="-mt-2 text-sm text-slate-600">
          A transfer that nobody has accepted after this many working hours shows as "Not picked up" on the Director overview. Working hours are Monday to Saturday, 10:00 to 19:00 India time.
        </p>
      </div>
      {setting === null && !error && <LoadingBlock />}
      {setting && (
        <>
          <label className="flex items-center gap-3 text-sm text-slate-800">
            <input
              type="number"
              min={1}
              max={72}
              step={1}
              value={hours}
              onChange={(e) => {
                setSaved(false);
                setHours(e.target.value);
              }}
              className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              aria-label="Threshold in working hours"
            />
            working hours (1 to 72)
          </label>
          {setting.updatedAt && (
            <p className="text-xs text-slate-500">
              Last changed {formatDate(setting.updatedAt)}
              {setting.updatedBy ? ` by ${setting.updatedBy.fullName}` : ''}
            </p>
          )}
          <Button loading={saving} disabled={!valid} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      )}
      {saved && <Alert variant="success">Saved. The change applies immediately.</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const [setting, setSetting] = useState<TicketVisibilitySetting | null>(null);
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const superAdmin = user?.organization.isParent === true && user.role === 'ADMIN';

  useEffect(() => {
    if (!superAdmin) return;
    getTicketVisibility()
      .then((data) => {
        setSetting(data);
        setRoles(data.roles);
      })
      .catch((err: unknown) => setError(errorText(err)));
  }, [superAdmin]);

  if (!user) return null;
  if (!superAdmin) return <Navigate to="/tickets" replace />;

  function toggle(role: UserRole) {
    setSaved(false);
    setRoles((current) => (current.includes(role) ? current.filter((r) => r !== role) : [...current, role]));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const data = await updateTicketVisibility(roles);
      setSetting(data);
      setRoles(data.roles);
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Settings" subtitle="Rules that apply across ServiceDesk" />
      <Card className="space-y-5">
        <div>
          <CardTitle>Who can see all tickets</CardTitle>
          <p className="-mt-2 text-sm text-slate-600">
            24buy7 roles that see every ticket in their scope. The Director always does. Refillers never do. In client companies, admins, managers and staff always see all of their own company's tickets.
          </p>
        </div>
        {setting === null && !error && <LoadingBlock />}
        {setting && (
          <>
            <div className="space-y-3">
              <label className="flex items-center gap-3 text-sm text-slate-500">
                <input type="checkbox" checked disabled className={checkboxClass} />
                Director (always)
              </label>
              {CHOICES.map(({ role, label }) => (
                <label key={role} className="flex items-center gap-3 text-sm text-slate-800">
                  <input type="checkbox" checked={roles.includes(role)} onChange={() => toggle(role)} className={checkboxClass} />
                  {label}
                </label>
              ))}
            </div>
            {setting.updatedAt && (
              <p className="text-xs text-slate-500">
                Last changed {formatDate(setting.updatedAt)}
                {setting.updatedBy ? ` by ${setting.updatedBy.fullName}` : ''}
              </p>
            )}
            <Button loading={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </>
        )}
        {saved && <Alert variant="success">Saved. The change applies immediately.</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
      </Card>
      <NotPickedUpCard />
    </section>
  );
}
