import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Building2, Plus } from 'lucide-react';
import { ApiError } from '../api/client';
import { createOrganization, listOrganizations } from '../api/endpoints';
import type { Organization, Paginated } from '../api/types';
import { isSuperAdmin, useAuth } from '../auth/AuthContext';
import { Pagination } from '../components/Pagination';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, Input } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { errorText } from '../utils/format';
import { PERSON_NAME_HINT, PERSON_NAME_HTML_PATTERN } from '../utils/validation';

const PAGE_SIZE = 50;

function messagesOf(err: unknown): string[] {
  if (err instanceof ApiError) return err.messages;
  return ['Could not save. Please try again.'];
}

/** Super Admin only: every organization with its main admin, and creating a new one with its first admin. */
export function OrganizationsPage() {
  const { user } = useAuth();
  const [result, setResult] = useState<Paginated<Organization> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Organization | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listOrganizations({ page, pageSize: PAGE_SIZE })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [page, reloadKey]);

  if (!user) return null;
  if (!isSuperAdmin(user)) return <Navigate to="/" replace />;

  return (
    <section>
      <PageHeader
        title="Organizations"
        subtitle="Companies using ServiceDesk and their main admin"
        actions={
          !creating && (
            <Button
              onClick={() => {
                setCreating(true);
                setCreated(null);
              }}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              New organization
            </Button>
          )
        }
      />

      {created && (
        <div className="mb-4">
          <Alert variant="success">
            {created.name} created. {created.mainAdmin?.fullName} can now log in as {created.mainAdmin?.email}.
          </Alert>
        </div>
      )}

      {creating && (
        <NewOrganizationForm
          onCancel={() => setCreating(false)}
          onCreated={(org) => {
            setCreating(false);
            setCreated(org);
            setPage(1);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {error && <Alert variant="error">{error}</Alert>}
      {!error && result === null && <LoadingBlock />}
      {!error && result?.items.length === 0 && <EmptyState icon={Building2} message="No organizations yet" />}
      {!error && result && result.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Organization</Th>
                <Th>Main admin</Th>
                <Th>Admins and managers</Th>
              </tr>
            </Thead>
            <tbody>
              {result.items.map((org) => (
                <Tr key={org.id}>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="max-w-64 truncate font-medium" title={org.name}>
                        {org.name}
                      </span>
                      {org.isParent && <Badge tone="slate">Parent</Badge>}
                    </span>
                  </Td>
                  <Td>
                    {org.mainAdmin ? (
                      <span className="block max-w-72 truncate text-slate-600" title={org.mainAdmin.email}>
                        {org.mainAdmin.fullName} · {org.mainAdmin.email}
                      </span>
                    ) : (
                      <Badge tone="orange">No admin yet</Badge>
                    )}
                  </Td>
                  <Td className="text-slate-600">{org.admins.length}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}

function NewOrganizationForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (org: Organization) => void;
}) {
  const [name, setName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    setSubmitting(true);
    try {
      onCreated(
        await createOrganization({
          name: name.trim(),
          firstAdmin: { fullName: fullName.trim(), email: email.trim(), password },
        }),
      );
    } catch (err) {
      setErrors(messagesOf(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mb-6">
      <CardTitle>New organization</CardTitle>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <Field id="org-name" label="Organization name">
          <Input id="org-name" required autoFocus maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 text-sm font-medium text-slate-700">
            First admin (manages this organization&apos;s users and tickets)
          </p>
          <div className="space-y-4">
            <Field id="admin-name" label="Full name">
              <Input
                id="admin-name"
                required
                maxLength={255}
                pattern={PERSON_NAME_HTML_PATTERN}
                title={PERSON_NAME_HINT}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </Field>
            <Field id="admin-email" label="Email (login)">
              <Input
                id="admin-email"
                type="email"
                required
                maxLength={255}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field id="admin-password" label="Password" hint="At least 8 characters. Give it to the admin.">
              <Input
                id="admin-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby="admin-password-hint"
              />
            </Field>
          </div>
        </div>
        <Alert variant="error" messages={errors} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={submitting}>
            Create organization and admin
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
