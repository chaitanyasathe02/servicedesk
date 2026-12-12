import { MAX_SEARCH_WORDS, parseSearchWords } from '../src/common/sql';

describe('parseSearchWords', () => {
  it('returns nothing for empty or blank input', () => {
    expect(parseSearchWords(undefined)).toEqual([]);
    expect(parseSearchWords('')).toEqual([]);
    expect(parseSearchWords('   \t ')).toEqual([]);
  });

  it('trims, splits on any whitespace and lower-cases', () => {
    expect(parseSearchWords('  UI \t test\nSmoke ')).toEqual(['ui', 'test', 'smoke']);
  });

  it('removes duplicates, ignoring case', () => {
    expect(parseSearchWords('coin Coin jam coin')).toEqual(['coin', 'jam']);
  });

  it('keeps only the first 8 distinct words', () => {
    const words = parseSearchWords('a b c d e f g h i j');
    expect(words).toHaveLength(MAX_SEARCH_WORDS);
    expect(words).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });
});
