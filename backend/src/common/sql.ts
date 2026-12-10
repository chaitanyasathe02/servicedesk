// Escape LIKE wildcards so a search for "50%" matches the literal text.
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
