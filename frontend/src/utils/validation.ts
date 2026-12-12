// Mirrors backend/src/common/validation.ts. The backend is the real check; these give early feedback.

// For the HTML `pattern` attribute (browsers compile it with the `v` flag, so `-` is escaped).
export const PERSON_NAME_HTML_PATTERN = "\\p{L}[\\p{L}\\p{M} .'\\-]*";
export const PERSON_NAME_HINT = 'Letters, spaces, dots, apostrophes and hyphens only.';

const PHONE_PATTERN = /^\+?\d{10,15}$/;
export const PHONE_HINT = '10 to 15 digits, optionally starting with +. Spaces and hyphens are fine.';

/** Drops anything a phone number cannot contain, so letters never appear in the box. */
export function phoneInputFilter(value: string): string {
  return value.replace(/[^\d+\s\-.()]/g, '');
}

/** Same normalisation as the backend: "+91 98200-12345" becomes "+919820012345". */
export function normalizePhone(value: string): string {
  return value.trim().replace(/[\s\-.()]/g, '');
}

export function isValidPhone(value: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(value));
}

// POS IDs: letters, digits, hyphens and underscores, 1 to 64 characters, at most 10 per ticket.
export const MAX_POS_IDS = 10;
export const POS_ID_HINT = 'Letters, digits, hyphens and underscores only (up to 64 characters).';

/** Drops anything a POS ID cannot contain, so other characters never appear in the box. */
export function posIdInputFilter(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}
