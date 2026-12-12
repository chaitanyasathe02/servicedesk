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
