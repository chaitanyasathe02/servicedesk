import { useEffect, useState } from 'react';
import { listUsers } from '../api/endpoints';
import type { PublicUser } from '../api/types';
import { Field, Select } from './ui/Field';

export const REPORTING_HINT = "This person receives this profile's escalations and approval requests.";

interface Props {
  organizationId: string;
  // The user being edited (cannot report to themself); absent when creating.
  excludeUserId?: string;
  value: string;
  onChange: (userId: string) => void;
}

// "Reports to": who this user escalates tickets to. Super Admin only; the caller decides when to show it.
export function ReportsToField({ organizationId, excludeUserId, value, onChange }: Props) {
  const [people, setPeople] = useState<PublicUser[]>([]);

  useEffect(() => {
    let current = true;
    listUsers({ organizationId, pageSize: 100 })
      .then((page) => {
        if (current) setPeople(page.items.filter((p) => p.isActive && p.role !== 'REFILLER' && p.id !== excludeUserId));
      })
      .catch(() => {
        if (current) setPeople([]);
      });
    return () => {
      current = false;
    };
  }, [organizationId, excludeUserId]);

  return (
    <Field id="reportsTo" label="Reporting person" optional hint={REPORTING_HINT}>
      <Select id="reportsTo" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— nobody —</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.fullName}
          </option>
        ))}
      </Select>
    </Field>
  );
}
