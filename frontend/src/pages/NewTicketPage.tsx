import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { isMaster, useAuth } from '../auth/AuthContext';
import { createTicket, listMachines } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { Machine } from '../api/types';
import { Alert } from '../components/ui/Alert';
import { Button, buttonClasses } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Combobox } from '../components/ui/Combobox';
import { Field, Input, Textarea } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { useOrganization } from '../org/OrganizationContext';
import {
  isValidPhone,
  normalizePhone,
  PERSON_NAME_HINT,
  PERSON_NAME_HTML_PATTERN,
  PHONE_HINT,
  phoneInputFilter,
} from '../utils/validation';

const MACHINE_LIMIT = 100;

export function NewTicketPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [machine, setMachine] = useState<Machine | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;
  if (user.role === 'DIRECTOR') return <Navigate to="/tickets" replace />;
  const master = isMaster(user);

  async function fetchMachines(search: string): Promise<Machine[]> {
    const page = await listMachines({ organizationId: selectedOrg.id, pageSize: MACHINE_LIMIT });
    const needle = search.toLowerCase();
    return page.items.filter((m) =>
      [m.machineCode, m.displayName, m.location].some((field) => field.toLowerCase().includes(needle)),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    if (customerPhone.trim() && !isValidPhone(customerPhone)) {
      setErrors([`Customer phone: ${PHONE_HINT}`]);
      return;
    }
    setSubmitting(true);
    try {
      const ticket = await createTicket({
        title: title.trim(),
        description: description.trim(),
        machineCode: machine?.machineCode,
        customerName: customerName.trim() || undefined,
        customerPhone: normalizePhone(customerPhone) || undefined,
        organizationId: master ? selectedOrg.id : undefined,
      });
      navigate(`/tickets/${ticket.id}`);
    } catch (err) {
      setErrors(err instanceof ApiError ? err.messages : ['Could not create the ticket. Please try again.']);
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-2xl">
      <PageHeader
        title="New ticket"
        subtitle={`Raised in ${master ? selectedOrg.name : user.organization.name}. You own it until a transfer is accepted.`}
      />
      <Card>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <Field id="title" label="Title">
            <Input id="title" required autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field id="description" label="Description">
            <Textarea
              id="description"
              required
              rows={5}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field id="machineCode" label="Machine" optional hint="Search by machine code, name or location.">
            <Combobox
              id="machineCode"
              value={machine}
              onChange={setMachine}
              onClear={() => setMachine(null)}
              fetchOptions={fetchMachines}
              reloadKey={selectedOrg.id}
              getKey={(m) => m.machineCode}
              getLabel={(m) => `${m.machineCode} · ${m.displayName}`}
              placeholder="Search machines"
              emptyText="No matching machines"
              renderOption={(m) => (
                <>
                  <div>
                    <span className="font-bold">{m.machineCode}</span>
                    <span className="ml-2 text-slate-600">{m.displayName}</span>
                  </div>
                  <div className="truncate text-xs text-slate-500">{m.location}</div>
                </>
              )}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="customerName" label="Customer name" optional>
              <Input id="customerName" maxLength={255} pattern={PERSON_NAME_HTML_PATTERN} title={PERSON_NAME_HINT} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </Field>
            <Field id="customerPhone" label="Customer phone" optional hint={PHONE_HINT}>
              <Input
                id="customerPhone"
                type="tel"
                inputMode="tel"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(phoneInputFilter(e.target.value))}
              />
            </Field>
          </div>

          <Alert variant="error" messages={errors} />

          <div className="flex items-center gap-3">
            <Button type="submit" loading={submitting}>
              {submitting ? 'Creating…' : 'Create ticket'}
            </Button>
            <Link to="/tickets" className={buttonClasses('ghost')}>
              Cancel
            </Link>
          </div>
        </form>
      </Card>
    </section>
  );
}
