import type { NumberValue } from './types.js';

/**
 * What a piece of text says about a figure: who, when, which direction.
 * These are word-list rules. They catch common swaps; they do not understand language.
 */
export interface Facets {
  names: Set<string>;
  periods: Map<string, Set<string>>;
  direction: Set<'up' | 'down'>;
  negated: boolean;
  only: boolean;
  text: string;
  bound: Set<'at least' | 'at most'>;
}

const MONTHS = 'january february march april june july august september october november december'.split(' ');
const NOT_NAMES = new Set(
  ('a an the this that these those it its their our his her in on at of for by from to with and or but as if of so after before during since until only also however overall about around ' +
    'approximately nearly almost over under more less than each every all some most many few no not there here they we he she i you total average monthly annual yearly daily weekly ' +
    'rs inr usd eur gbp fy q1 q2 q3 q4 h1 h2 lakh crore million billion may monday tuesday wednesday thursday friday saturday sunday ' + MONTHS.join(' ')).split(' '),
);
/** Groups that are often swapped for one another when a figure is copied wrongly. */
const OPPOSITES = [
  ['rural', 'urban'], ['men', 'women'], ['male', 'female'], ['small', 'large'], ['imports?', 'exports?'], ['domestic', 'foreign'],
  ['public', 'private'], ['north\\w*', 'south\\w*'], ['east\\w*', 'west\\w*'], ['gross', 'net'], ['weekly|week', 'monthly|month'], ['monthly', 'yearly|annual\\w*'],
].map((pair) => pair.map((w) => new RegExp(`\\b(?:${w})\\b`, 'i')) as [RegExp, RegExp]);

const UP = /\b(increas\w*|rose|rise[sn]?|rising|grew|grow\w*|gain\w*|up|higher|improv\w*|surg\w*|jump\w*|profit\w*)\b/i;
const DOWN = /\b(decreas\w*|fell|fall\w*|declin\w*|drop\w*|down|lower|reduc\w*|shr[au]nk\w*|loss\w*|lost)\b/i;
const NEGATION = /\b(not|no|never|neither|nor|without|cannot)\b|n['’]t\b/i;

export function facets(text: string, lowercased: Set<string>): Facets {
  const names = new Set<string>();
  const tokens = text.match(/[\p{L}][\p{L}\p{N}'’&.-]*/gu) ?? [];
  tokens.forEach((token, i) => {
    if (!/^\p{Lu}/u.test(token)) return;
    const word = token.toLowerCase().replace(/(['’]s)?[.'’-]*$/u, '');
    if (NOT_NAMES.has(word)) return;
    // A capital at the start proves little if the same word is also written in lower case.
    if (i === 0 && lowercased.has(word)) return;
    names.add(word);
  });

  const periods = new Map<string, Set<string>>();
  const add = (type: string, value: string) => periods.set(type, (periods.get(type) ?? new Set()).add(value));
  const t = text.toLowerCase();
  for (const m of t.matchAll(/\b(?:fy\s?)?((?:19|20)\d\d)(?:\s?[-–/]\s?(\d\d))?\b/g)) {
    // "Rs 2,000" and "2000 units" are amounts, not years.
    const before = t.slice(0, m.index);
    if (/(₹|\$|rs\.?|inr)\s*$/.test(before) || /^\s?(units|people|customers|firms|%|lakh|crore|million)/.test(t.slice(m.index + m[0].length))) continue;
    add('year', m[2] ? `${m[1]}-${m[2]}` : m[1]!);
  }
  for (const m of t.matchAll(/\b(q[1-4]|h[12])\b/g)) add('quarter', m[1]!);
  for (const m of t.matchAll(new RegExp(`\\b(${MONTHS.join('|')})\\b`, 'g'))) add('month', m[1]!);
  for (const m of text.matchAll(/\b(?:in|of|by|since|until|during|\d{1,2})\s+(May)\b/g)) add('month', m[1]!.toLowerCase());
  for (const m of t.matchAll(/\b(last|this|next|previous|current)\s+(year|quarter|month|week)\b/g)) add(`relative ${m[2]}`, m[1] === 'previous' ? 'last' : m[1] === 'current' ? 'this' : m[1]!);

  const direction = new Set<'up' | 'down'>();
  if (UP.test(text.replace(/\bup to\b/gi, ''))) direction.add('up');
  if (DOWN.test(text)) direction.add('down');

  const bound = new Set<'at least' | 'at most'>();
  // A limit only counts when it sits directly before a figure: "more than 30", not "closed for more than a week".
  const limit = (words: string) => new RegExp(`\\b(?:${words})\\s+(?:₹\\s?|\\$\\s?|rs\\.?\\s?|inr\\s?)?\\d`, 'i').test(text);
  if (limit('at least|more than|over|above|minimum of|no less than|exceed\\w*')) bound.add('at least');
  if (limit('at most|up to|less than|fewer than|under|below|maximum of|no more than')) bound.add('at most');

  return { text, only: /\bonly\b/i.test(text), names, periods, direction, negated: NEGATION.test(text.replace(/\bno (less|more) than\b/gi, '')), bound };
}

/**
 * Give each figure its own stretch of the sentence, so that in
 * "Chennai had 500 customers and Bengaluru had 800" the 500 belongs to Chennai.
 */
export function clauses(sentence: string, numbers: NumberValue[]): string[] {
  const cuts = [0];
  for (let i = 0; i + 1 < numbers.length; i++) {
    const a = numbers[i]!;
    const b = numbers[i + 1]!;
    if (a.range && b.range) { cuts.push(-1); continue; }
    const gap = sentence.slice(a.end, b.start);
    const breaks = [...gap.matchAll(/;|,\s|\s(?:and|but|while|whereas|whilst|versus|vs\.?|compared)\s/gi)];
    const last = breaks.at(-1);
    cuts.push(last ? a.end + last.index : -1);
  }
  cuts.push(sentence.length);
  return numbers.map((_, i) => {
    let from = i;
    while (from > 0 && cuts[from]! < 0) from--;
    let to = i + 1;
    while (to < numbers.length && cuts[to]! < 0) to++;
    return sentence.slice(cuts[from]!, cuts[to]!);
  });
}

const disjoint = <T>(a: Set<T>, b: Set<T>) => a.size > 0 && b.size > 0 && ![...a].some((x) => b.has(x));
const list = (s: Set<string>) => [...s].join(', ');

/**
 * Reasons why two figures that are equal may still be saying different things.
 * `clause` is the text nearest the figure; `whole` is its sentence, used when the clause is silent.
 */
export function conflicts(draft: { clause: Facets; whole: Facets }, source: { clause: Facets; whole: Facets }): string[] {
  const out: string[] = [];
  const names = (f: { clause: Facets; whole: Facets }) => (f.clause.names.size ? f.clause.names : f.whole.names);
  const d = names(draft);
  const s = names(source);
  const onlyDraft = new Set([...d].filter((x) => !s.has(x)));
  const onlySource = new Set([...s].filter((x) => !d.has(x)));
  if (onlyDraft.size && onlySource.size) out.push(`Different subject or place: the draft says "${list(onlyDraft)}", the source says "${list(onlySource)}".`);

  const periodTypes = new Set([...draft.clause.periods.keys(), ...draft.whole.periods.keys()]);
  for (const type of periodTypes) {
    const want = draft.clause.periods.get(type) ?? draft.whole.periods.get(type)!;
    const have = source.clause.periods.get(type) ?? source.whole.periods.get(type);
    if (!have) out.push(`The draft gives a ${type.replace('relative ', '')} (${list(want)}) that the source sentence does not state.`);
    else if (disjoint(want, have)) out.push(`Different period: the draft says ${list(want)}, the source says ${list(have)}.`);
  }

  const [a, b] = [draft.clause, source.clause];
  for (const [x, y] of OPPOSITES) {
    for (const [p, q] of [[x, y], [y, x]] as const) {
      if (p.test(a.text) && !q.test(a.text) && q.test(b.text) && !p.test(b.text)) out.push(`Different group or measure: "${p.exec(a.text)![0]}" in the draft, "${q.exec(b.text)![0]}" in the source.`);
    }
  }
  if (a.only !== b.only) out.push('"Only" appears on one side and not the other.');
  if (a.direction.size === 1 && b.direction.size === 1 && disjoint(a.direction, b.direction)) out.push('Opposite direction: one says a rise or gain, the other a fall or loss.');
  if (a.negated !== b.negated) out.push('One sentence has a negation ("not", "no", "never") and the other does not.');
  if ([...a.bound].sort().join() !== [...b.bound].sort().join()) out.push('A limit differs (such as "at least", "up to" or "more than").');
  return out;
}

/** Words written in lower case anywhere, used to tell names from ordinary sentence starts. */
export function lowercaseWords(texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/(?<![\p{L}\p{N}])\p{Ll}[\p{L}\p{N}]*/gu)) out.add(m[0]);
  return out;
}
