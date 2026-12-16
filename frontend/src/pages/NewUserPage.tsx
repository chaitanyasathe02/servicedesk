import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { APPROVER_LABELS, canSetApprover, canSetCustomerSupport, creatableRoles, isSuperAdmin, roleLabel, useAuth } from '../auth/AuthContext';
import { createUser } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { ApproverTitle, UserRole } from '../api/types';
import { Alert } from '../components/ui/Alert';
import { Button, buttonClasses } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Field, Input, Select } from '../components/ui/Field';
import { ReportingPersonsField } from '../components/ReportingPersonsField';
import type { PersonRef } from '../components/ReportingPersonsField';
import { PageHeader } from '../components/ui/PageHeader';
import { useOrganization } from '../org/OrganizationContext';
import { PERSON_NAME_HINT, PERSON_NAME_HTML_PATTERN } from '../utils/validation';

export function NewUserPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('STAFF');
  const [isCustomerSupport, setIsCustomerSupport] = useState(false);
  const [approverTitle, setApproverTitle] = useState<ApproverTitle | ''>('');
  const [reportingPersons, setReportingPersons] = useState<PersonRef[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;
  const roles = creatableRoles(user, selectedOrg);
  if (roles.length === 0) {
    return (
      <section className="mx-auto max-w-xl">
        <PageHeader title="New user" />
        <Alert variant="info">
          {user.role === 'DIRECTOR'
            ? 'The Director only grants Super Admin access. Select 24buy7 in the organization picker to do that.'
            : "You can't create users in this organization."}
        </Alert>
      </section>
    );
  }
  // Keep the chosen role valid when the allowed list changes (e.g. the Director only has ADMIN).
  const effectiveRole = roles.includes(role) ? role : roles[0];
  const showSupport = canSetCustomerSupport(user, selectedOrg.isParent, effectiveRole);
  const showApprover = canSetApprover(user, selectedOrg.isParent, effectiveRole);
  const showReportsTo = isSuperAdmin(user) && effectiveRole !== 'REFILLER' && effectiveRole !== 'DIRECTOR';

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
        ...(showSupport && isCustomerSupport ? { isCustomerSupport: true } : {}),
        ...(showApprover && approverTitle ? { approverTitle } : {}),
        ...(showReportsTo && reportingPersons.length > 0 ? { reportingPersonIds: reportingPersons.map((p) => p.id) } : {}),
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
    <section className="mx-auto max-w-xl">
      <PageHeader title="New user" subtitle={`Create a login at ${selectedOrg.name}`} />
      <Card>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Field id="fullName" label="Full name">
            <Input id="fullName" required autoFocus maxLength={255} pattern={PERSON_NAME_HTML_PATTERN} title={PERSON_NAME_HINT} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field id="email" label="Email">
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field id="password" label="Password" hint="At least 8 characters.">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="password-hint"
            />
          </Field>
          <Field id="role" label="Role">
            <Select id="role" value={effectiveRole} onChange={(e) => setRole(e.target.value as UserRole)}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r, selectedOrg.isParent)}
                </option>
              ))}
            </Select>
          </Field>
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
          {showReportsTo && <ReportingPersonsField organizationId={selectedOrg.id} value={reportingPersons} onChange={setReportingPersons} />}
          <p className="text-sm text-slate-600">
            Organization: <span className="font-medium text-slate-900">{selectedOrg.name}</span>
          </p>

          <Alert variant="error" messages={errors} />

          <div className="flex items-center gap-3">
            <Button type="submit" loading={submitting}>
              {submitting ? 'Creating…' : 'Create user'}
            </Button>
            <Link to="/users" className={buttonClasses('ghost')}>
              Cancel
            </Link>
          </div>
        </form>
      </Card>
    </section>
  );
}
