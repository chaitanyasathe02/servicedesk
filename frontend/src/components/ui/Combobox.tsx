import { ChevronsUpDown, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { errorText } from '../../utils/format';
import { controlClass } from './Field';
import { Spinner } from './Spinner';

const DEBOUNCE_MS = 250;

interface ComboboxProps<T> {
  /** Id of the text input, so an external <Label htmlFor> works. */
  id: string;
  value: T | null;
  onChange: (item: T) => void;
  /** When given, a clear button appears while something is selected (for optional fields). */
  onClear?: () => void;
  /** Called with the trimmed search text ('' when the list opens). The server may do the matching. */
  fetchOptions: (search: string) => Promise<T[]>;
  /** Changing this reloads the options while the list is open (e.g. when a mode switch changes them). */
  reloadKey?: string;
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  renderOption: (item: T) => ReactNode;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

export function Combobox<T>({
  id,
  value,
  onChange,
  onClear,
  fetchOptions,
  reloadKey,
  getKey,
  getLabel,
  renderOption,
  placeholder = 'Search',
  emptyText = 'No matching results',
  disabled,
  autoFocus,
  className = '',
}: ComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fetchRef = useRef(fetchOptions);
  const listId = `${id}-listbox`;

  useEffect(() => {
    fetchRef.current = fetchOptions;
  });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(
      () => {
        fetchRef
          .current(query.trim())
          .then((list) => {
            if (cancelled) return;
            setItems(list);
            setHighlight(0);
            setError(null);
          })
          .catch((err: unknown) => {
            if (!cancelled) setError(errorText(err));
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      },
      query === '' ? 0 : DEBOUNCE_MS,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, reloadKey]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${highlight}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, highlight, id]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  function pick(item: T) {
    onChange(item);
    close();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const item = items[highlight];
      if (item) pick(item);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }

  const selectedKey = value ? getKey(value) : null;

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        id={id}
        ref={inputRef}
        type="text"
        role="combobox"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && items[highlight] ? `${id}-option-${highlight}` : undefined}
        value={open ? query : value ? getLabel(value) : ''}
        placeholder={open ? 'Type to search' : placeholder}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setOpen(true);
          setQuery(e.target.value);
        }}
        className={`${controlClass} pr-9`}
      />
      {onClear && value && !open && !disabled && (
        <button
          type="button"
          aria-label="Clear selection"
          onClick={onClear}
          className="absolute inset-y-0 right-8 flex items-center px-1 text-slate-400 hover:text-slate-700"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-400">
        {open && loading ? <Spinner /> : <ChevronsUpDown aria-hidden="true" className="h-4 w-4" />}
      </span>

      {open && (
        <div className="absolute z-20 mt-1 w-full min-w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          {error && (
            <p role="alert" className="px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {!error && !loading && items.length === 0 && (
            <p className="px-3 py-3 text-sm text-slate-500">{emptyText}</p>
          )}
          {!error && loading && items.length === 0 && (
            <p className="px-3 py-3 text-sm text-slate-500">Loading…</p>
          )}
          <ul id={listId} role="listbox" className={`max-h-64 overflow-y-auto ${loading ? 'opacity-60' : ''}`}>
            {items.map((item, index) => (
              <li
                key={getKey(item)}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={getKey(item) === selectedKey}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlight(index)}
                onClick={() => pick(item)}
                className={`cursor-pointer px-3 py-2.5 text-sm ${
                  index === highlight ? 'bg-violet-50' : ''
                } ${getKey(item) === selectedKey ? 'font-medium' : ''}`}
              >
                {renderOption(item)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
