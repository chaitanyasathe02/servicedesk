import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { listUsers } from '../api/endpoints';
import type { PublicUser } from '../api/types';
import { Field, Select } from './ui/Field';

export const REPORTING_HINT =
  "These people receive this profile's escalations and approval requests. The owner picks one each time.";

export interface PersonRef {
  id: string;
  fullName: string;
}

/** Removable chips for a list of people. */
export function PersonChips({
  people,
  onRemove,
  disabled = false,
}: {
  people: PersonRef[];
  onRemove: (id: string) => void;
  disabled?: boolean;
}) {
  if (people.length === 0) return <span className="text-sm text-slate-500">Nobody</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {people.map((p) => (
        <li key={p.id} className="inline-flex items-center gap-1 rounded-full bg-violet-100 py-0.5 pl-2.5 pr-1 text-xs font-medium text-violet-800">
          {p.fullName}
          <button
            type="button"
            disabled={disabled}
            aria-label={`Remove ${p.fullName}`}
            onClick={() => onRemove(p.id)}
            className="rounded-full p-0.5 hover:bg-violet-200 disabled:opacity-50"
          >
            <X aria-hidden="true" className="h-3 w-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  organizationId: string;
  // The user being edited (cannot report to themself); absent when creating.
  excludeUserId?: string;
  value: PersonRef[];
  onChange: (people: PersonRef[]) => void;
}

/** "Reporting persons": chips plus an Add select. Super Admin only; the caller decides when to show it. */
export function ReportingPersonsField({ organizationId, excludeUserId, value, onChange }: Props) {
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

  const chosen = new Set(value.map((p) => p.id));
  return (
    <Field id="reportingPersons" label="Reporting persons" optional hint={REPORTING_HINT}>
      <div className="space-y-2">
        <PersonChips people={value} onRemove={(id) => onChange(value.filter((p) => p.id !== id))} />
        <Select
          id="reportingPersons"
          value=""
          aria-label="Add a reporting person"
          onChange={(e) => {
            const person = people.find((p) => p.id === e.target.value);
            if (person) onChange([...value, { id: person.id, fullName: person.fullName }]);
          }}
        >
          <option value="">Add a reporting person…</option>
          {people
            .filter((p) => !chosen.has(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
        </Select>
      </div>
    </Field>
  );
}
