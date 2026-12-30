import { extractNumbers } from './numbers.js';
import { splitSentences, words } from './text.js';
import type { Claim } from './types.js';

// Double quotes may wrap onto the next line but not across a blank line.
// Single quotes must hug the words, so apostrophes ("the traders' app") are not quotes.
const QUOTE = /"((?:[^"\n]|\n(?!\s*\n))+)"|“((?:[^”\n]|\n(?!\s*\n))+)”|(?<![\p{L}\p{N}])['‘](?=\S)((?:[^\n]){3,400}?)(?<=\S)['’](?![\p{L}\p{N}])/gu;

/** A quote needs at least this many words; shorter ones are usually names or terms. */
export const MIN_QUOTE_WORDS = 4;

export function extractClaims(draft: string): Claim[] {
  const sentences = splitSentences(draft);
  const sentenceAt = (i: number) =>
    [...sentences].reverse().find((s) => s.start <= i)?.text.trim() ?? '';

  const claims: Omit<Claim, 'id'>[] = [];
  const quoted: [number, number][] = [];

  for (const m of draft.matchAll(QUOTE)) {
    const body = m[1] ?? m[2] ?? m[3]!;
    if (words(body).length < MIN_QUOTE_WORDS) continue;
    const start = m.index;
    const end = start + m[0].length;
    quoted.push([start, end]);
    claims.push({ type: 'quote', text: body, start, end, sentence: sentenceAt(start) });
  }

  // Ignore digits inside links and footnote markers such as [3].
  const masked = draft.replace(/https?:\/\/\S+|\[\d+\]/g, (s) => ' '.repeat(s.length));
  for (const n of extractNumbers(masked)) {
    if (quoted.some(([a, b]) => n.start >= a && n.end <= b)) continue;
    claims.push({ type: 'number', text: n.raw, start: n.start, end: n.end, sentence: sentenceAt(n.start), number: n });
  }

  return claims.sort((a, b) => a.start - b.start).map((c, i) => ({ ...c, id: `c${i + 1}` }));
}
