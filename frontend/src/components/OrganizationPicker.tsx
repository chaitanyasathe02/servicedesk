import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { listOrganizations } from '../api/endpoints';
import type { Organization } from '../api/types';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

const PAGE_SIZE = 20;

export function OrganizationPicker() {
  const { selectedOrg, setSelectedOrg } = useOrganization();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Organization[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      listOrganizations({ search: search.trim() || undefined, pageSize: PAGE_SIZE })
        .then((page) => {
          if (cancelled) return;
          setItems(page.items);
          setTotal(page.total);
          setHighlight(0);
          setError(null);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(errorText(err));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, search]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function close() {
    setOpen(false);
    setSearch('');
  }

  function pick(org: Organization) {
    setSelectedOrg(org);
    close();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const org = items[highlight];
      if (org) pick(org);
    }
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50"
      >
        <span className="font-medium">{selectedOrg.name}</span>
        <span aria-hidden="true" className="text-slate-400">
          ▾
        </span>
      </button>

      {open && (
        <div className="absolute right-0 z-10 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <label htmlFor="org-search" className="sr-only">
            Search organizations
          </label>
          <input
            id="org-search"
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={true}
            aria-controls="org-listbox"
            aria-activedescendant={items[highlight] ? `org-option-${items[highlight].id}` : undefined}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organizations"
            className="mb-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
          />
          {error && (
            <p role="alert" className="px-1 py-1 text-sm text-red-700">
              {error}
            </p>
          )}
          {!error && loading && items.length === 0 && (
            <p className="px-1 py-1 text-sm text-slate-500">Loading…</p>
          )}
          {!error && !loading && items.length === 0 && (
            <p className="px-1 py-1 text-sm text-slate-500">No organizations found.</p>
          )}
          <ul
            id="org-listbox"
            role="listbox"
            aria-label="Organizations"
            className="max-h-72 overflow-y-auto"
          >
            {items.map((org, index) => (
              <li
                key={org.id}
                id={`org-option-${org.id}`}
                role="option"
                aria-selected={org.id === selectedOrg.id}
                onMouseEnter={() => setHighlight(index)}
                onClick={() => pick(org)}
                className={`cursor-pointer rounded px-2 py-1.5 text-sm ${
                  index === highlight ? 'bg-indigo-50' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold">{org.name}</span>
                  {org.isParent && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                      Parent
                    </span>
                  )}
                </div>
                {org.mainAdmin ? (
                  <div className="text-xs text-slate-600">
                    {org.mainAdmin.fullName} · {org.mainAdmin.email}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">No admin yet</div>
                )}
              </li>
            ))}
          </ul>
          {total > items.length && (
            <p className="px-1 pt-2 text-xs text-slate-500">
              Showing first {PAGE_SIZE} — type to narrow down
            </p>
          )}
        </div>
      )}
    </div>
  );
}
