import { Brackets, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export const MAX_SEARCH_WORDS = 8;

// Escape LIKE wildcards so a search for "50%" matches the literal text.
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Split a search phrase into distinct, lower-cased words (at most MAX_SEARCH_WORDS).
export function parseSearchWords(search: string | undefined): string[] {
  if (!search) {
    return [];
  }
  const words = search.toLowerCase().split(/\s+/).filter((word) => word.length > 0);
  return [...new Set(words)].slice(0, MAX_SEARCH_WORDS);
}

// Word search: every word must appear in at least one of the fields (any order).
// The columns use a case-insensitive utf8mb4 collation, so LIKE ignores case.
// Parameter names are `${paramPrefix}${index}` so they cannot clash with other parameters.
export function applyWordSearch<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  fields: string[],
  search: string | undefined,
  paramPrefix: string,
): void {
  parseSearchWords(search).forEach((word, index) => {
    const param = `${paramPrefix}${index}`;
    qb.andWhere(
      new Brackets((inner) => {
        fields.forEach((field) => {
          inner.orWhere(`${field} LIKE :${param}`, { [param]: `%${escapeLike(word)}%` });
        });
      }),
    );
  });
}
