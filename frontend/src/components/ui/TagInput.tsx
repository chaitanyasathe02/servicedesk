import { X } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button } from './Button';
import { Input } from './Field';

interface TagInputProps {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
  /** Applied to the text as it is typed. */
  filter: (value: string) => string;
  max: number;
  /** Name used in labels, e.g. "POS ID". */
  itemName: string;
}

/** Type a value, press Enter or comma (or Add) to turn it into a chip; x removes a chip. */
export function TagInput({ id, values, onChange, filter, max, itemName }: TagInputProps) {
  const [draft, setDraft] = useState('');
  const full = values.length >= max;

  function commit() {
    const value = draft.trim();
    if (!value) return;
    if (!full && !values.some((v) => v.toLowerCase() === value.toLowerCase())) {
      onChange([...values, value]);
    }
    setDraft('');
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && draft === '' && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  return (
    <div>
      {values.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={`${itemName}s added`}>
          {values.map((value) => (
            <li
              key={value}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1 text-xs font-medium text-slate-700"
            >
              {value}
              <button
                type="button"
                aria-label={`Remove ${itemName} ${value}`}
                onClick={() => onChange(values.filter((v) => v !== value))}
                className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X aria-hidden="true" className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          maxLength={64}
          disabled={full}
          aria-describedby={`${id}-hint`}
          placeholder={full ? `Maximum of ${max} reached` : `Type a ${itemName} and press Enter`}
          onChange={(e) => setDraft(filter(e.target.value))}
          onKeyDown={handleKeyDown}
        />
        <Button type="button" variant="secondary" onClick={commit} disabled={full || draft.trim() === ''}>
          Add
        </Button>
      </div>
    </div>
  );
}
