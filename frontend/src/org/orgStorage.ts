const KEY = 'sd_org';

export function readStoredOrgId(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function storeOrgId(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Storage may be unavailable (private mode); the choice just won't persist.
  }
}

export function clearStoredOrgId(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
