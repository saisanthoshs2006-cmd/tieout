import { extractClaims } from './claims.js';
import { clauses, conflicts, facets, lowercaseWords, type Facets } from './context.js';
import { extractNumbers } from './numbers.js';
import { keywords, splitSentences, words } from './text.js';
import type { Claim, Coverage, Finding, NumberValue, Passage, Report, SourceDoc, Status } from './types.js';

interface Figure {
  n: NumberValue;
  keys: Set<string>;
  sentence: string;
  context: { clause: Facets; whole: Facets };
}

interface Indexed {
  passage: Passage;
  words: string[];
  joined: string;
  numbers: Figure[];
}

/** Each figure in a sentence, with what the words around it say. */
function figures(sentence: string, lower: Set<string>): Figure[] {
  const numbers = extractNumbers(sentence);
  if (!numbers.length) return [];
  const keys = keywords(sentence);
  const whole = facets(sentence, lower);
  const near = clauses(sentence, numbers);
  return numbers.map((n, i) => ({ n, keys, sentence: sentence.trim(), context: { clause: facets(near[i]!.trim(), lower), whole } }));
}

function index(sources: SourceDoc[], lower: Set<string>): Indexed[] {
  return sources.flatMap((d) =>
    d.passages.map((passage) => {
      const w = words(passage.text);
      const numbers = splitSentences(passage.text).flatMap((s) => figures(s.text, lower));
      return { passage, words: w, joined: ` ${w.join(' ')} `, numbers };
    }),
  );
}

/** Words that flip or bound a meaning; losing or adding one is called out by name. */
const CRITICAL = new Set(['must', 'shall', 'should', 'can', 'will', 'would', 'before', 'after', 'increase', 'increased', 'decrease', 'decreased', 'rose', 'fell', 'rise', 'fall', 'more', 'less', 'above', 'below', 'up', 'down', 'always', 'any', 'none', 'neither', 'nor', 'most', 'few', 'many', 'least', 'not', 'no', 'never', 'only', 'may', 'might', 'could', 'some', 'all', 'without', 'except', 'unless', "don't", "doesn't", "isn't", "aren't", "won't", "cannot", "can't"]);

/** Longest common subsequence, returning the matched index pairs. */
function lcs(a: string[], b: string[]): [number, number][] {
  const t = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; }
    else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const NEGATIONS = new Set(['not', 'no', 'never', 'cannot', "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "won't", "can't", "shouldn't", "mustn't"]);

/** A quote can be word for word and still drop the "not" that came just before it. */
function cutNegation(claim: Claim, item: Indexed): string | undefined {
  const quote = words(claim.text);
  for (const sentence of splitSentences(item.passage.text)) {
    const w = words(sentence.text);
    const at = w.findIndex((_, i) => quote.every((q, j) => w[i + j] === q));
    if (at < 0) continue;
    const before = w.slice(Math.max(0, at - 4), at).filter((x) => NEGATIONS.has(x));
    const said = new Set(words(claim.sentence));
    if (before.length && !before.some((x) => said.has(x))) return before[0];
  }
  return undefined;
}

function verifyQuote(claim: Claim, idx: Indexed[]): Finding {
  // "..." marks an omission: each fragment must appear, in order, in one passage.
  const fragments = claim.text.split(/\.{3}|…|\[\.\.\.\]/).map(words).filter((f) => f.length);
  for (const item of idx) {
    let from = 0;
    const ok = fragments.every((f) => {
      const at = item.joined.indexOf(` ${f.join(' ')} `, from);
      if (at < 0) return false;
      from = at + f.join(' ').length + 1;
      return true;
    });
    if (ok) {
      const lost = fragments.length === 1 ? cutNegation(claim, item) : undefined;
      if (lost) return { claim, status: 'check', reason: `The words are in the source, but "${lost}" comes just before them there and is missing from your sentence.`, passage: item.passage };
      return fragments.length > 1
        ? { claim, status: 'check', reason: 'All parts found, but words are omitted. Read the passage to confirm the meaning is unchanged.', passage: item.passage }
        : { claim, status: 'match', reason: 'Exact wording found (ignoring case and punctuation).', passage: item.passage };
    }
  }

  const q = words(claim.text).slice(0, 200);
  let best: { item: Indexed; score: number; pairs: [number, number][]; offset: number; window: string[] } | undefined;
  const wanted = new Set(q);
  // A quote close enough to report (score >= 0.7) keeps some adjacent word pairs
  // and more than half its words. Skip everything that cannot, before the costly step.
  const pairsWanted = q.slice(1).map((w, i) => ` ${q[i]} ${w} `);
  const minPairs = Math.max(1, Math.floor(q.length / 6));
  const minWords = Math.ceil(q.length * 0.53);
  for (const item of idx) {
    let shared = 0;
    for (const p of pairsWanted) if (item.joined.includes(p) && ++shared >= minPairs) break;
    if (shared < minPairs) continue;
    const size = q.length + Math.ceil(q.length * 0.35) + 1;
    const step = Math.max(1, Math.floor(q.length / 4));
    for (let offset = 0; offset < item.words.length; offset += step) {
      const window = item.words.slice(offset, offset + size);
      let hits = 0;
      for (const w of window) if (wanted.has(w)) hits++;
      if (hits < minWords) continue;
      const pairs = lcs(q, window);
      if (!pairs.length) continue;
      const span = pairs.at(-1)![1] - pairs[0]![1] + 1;
      const score = (2 * pairs.length) / (q.length + span);
      if (!best || score > best.score) best = { item, score, pairs, offset, window };
    }
  }

  if (best && best.score >= 0.7) {
    const first = best.pairs[0]!;
    const last = best.pairs.at(-1)!;
    const span = best.window.slice(first[1], last[1] + 1);
    const inQuote = new Set(best.pairs.map((p) => p[0]));
    const inSpan = new Set(best.pairs.map((p) => p[1] - first[1]));
    const added = q.filter((_, i) => !inQuote.has(i));
    const dropped = span.filter((_, i) => !inSpan.has(i));
    const critical = [...added, ...dropped].filter((w) => CRITICAL.has(w));
    const parts = [
      critical.length ? `Meaning may be changed: check "${[...new Set(critical)].join('", "')}".` : 'Quote differs from the source.',
      added.length ? `In draft, not in source: ${added.join(', ')}.` : '',
      dropped.length ? `In source, not in draft: ${dropped.join(', ')}.` : '',
    ];
    return { claim, status: 'check', reason: parts.filter(Boolean).join(' '), passage: best.item.passage, closest: span.join(' ') };
  }
  return { claim, status: 'missing', reason: 'No similar wording found in the supplied sources.' };
}

const sameUnit = (a: NumberValue, b: NumberValue) => a.kind === b.kind && a.currency === b.currency && (a.unit === b.unit || !a.unit || !b.unit);

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const k of a) if (b.has(k)) n++;
  return n;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(a) * 1e-9);

function unitProblem(a: NumberValue, b: NumberValue): string | undefined {
  if (a.currency !== b.currency && a.kind === 'money' && b.kind === 'money') return `the currency differs (${a.currency} and ${b.currency})`;
  if (a.kind !== b.kind) return 'one is money and the other is not';
  if (a.unit === 'pp' || b.unit === 'pp') return a.unit === b.unit ? undefined : 'percent and percentage points are different measures';
  if (a.unit && b.unit && a.unit !== b.unit) return `the unit differs (${a.unit} and ${b.unit})`;
  return undefined;
}

function verifyNumber(claim: Claim, figure: Figure, idx: Indexed[]): Finding {
  const n = claim.number!;
  const context = figure.keys;
  type Hit = { item: Indexed; other: Figure; score: number; rank: number; problems: string[] };
  let best: Hit | undefined;
  /** The source sentence that reads most like this one but carries a different figure. */
  let rival: Hit | undefined;

  for (const item of idx) {
    for (const other of item.numbers) {
      const o = other.n;
      const score = overlap(context, other.keys);
      const equal = close(n.value, o.value);
      // Rounding: the source is more precise and falls inside the draft figure's last digit.
      const rounded = !equal && o.tolerance < n.tolerance && Math.abs(n.value - o.value) <= n.tolerance;
      const signOnly = !equal && close(n.value, -o.value);
      // A count may be an amount whose currency was left out, but a percent is never either.
      const comparable = (n.kind === 'percent') === (o.kind === 'percent');
      if (!(equal || rounded || signOnly) || !comparable) {
        const likeness = score + (conflicts(figure.context, other.context).length ? 0 : 2);
        if (comparable && n.kind === o.kind && score >= 2 && (!rival || likeness > rival.rank)) rival = { item, other, score, rank: likeness, problems: [] };
        continue;
      }
      const problems = conflicts(figure.context, other.context);
      const unit = unitProblem(n, o);
      if (unit) problems.unshift(`Same number as "${o.raw}", but ${unit}.`);
      if (signOnly) problems.unshift(`The sign differs: the source says "${o.raw}".`);
      else if (rounded) problems.push(`Looks rounded from "${o.raw}". Confirm the rounding is fair.`);
      if (n.range || o.range) {
        const same = n.range && o.range && close(n.range[0], o.range[0]) && close(n.range[1], o.range[1]);
        if (!same) problems.unshift(o.range ? 'The source gives a different range, or a range where you give one figure.' : 'The source gives a single figure, not this range.');
      }
      const rank = (equal ? 3 : 2) + (sameUnit(n, o) ? 1 : 0) + Math.min(score, 8) * 0.5 - problems.length * 1.5;
      if (!best || rank > best.rank) best = { item, other, score, rank, problems };
    }
  }

  // Offer the rival only when it fits the sentence better than the figure that was matched.
  const better = rival && (!best || (best.problems.length > 0 && rival.score >= best.score) || rival.score > best.score) ? rival : undefined;
  const hint = better ? ` A closer source sentence says "${better.other.n.raw}".` : '';
  if (!best) {
    const reason = `This figure does not appear in the supplied sources. It may be calculated, converted or invented.${hint}`;
    return { claim, status: 'missing', reason, passage: better?.item.passage, evidence: better?.other.sentence, closest: better?.other.n.raw };
  }

  const { item, other, score, problems } = best;
  const needed = Math.min(2, Math.max(1, context.size - 1));
  if (score < needed || (better && !problems.length)) problems.push('The surrounding words differ. It may describe something else.');
  const shown = better ? { passage: better.item.passage, evidence: better.other.sentence, closest: better.other.n.raw } : { passage: item.passage, evidence: other.sentence, closest: other.n.raw };
  if (problems.length) return { claim, status: 'check', reason: problems.slice(0, 3).join(' ') + hint, ...shown };
  return { claim, status: 'match', reason: `Same figure, with no difference detected in unit, subject or period (${score} shared terms).`, ...shown };
}

/** Say which parts of the draft were never looked at. */
function coverage(draft: string, claims: Claim[]): Coverage {
  const all = splitSentences(draft).filter((s) => !/^\s*#/.test(s.text) && words(s.text).length);
  const unexamined = all
    .filter((s) => !claims.some((c) => c.start < s.start + s.text.length && c.end > s.start))
    .map((s) => s.text.trim());
  return { sentences: all.length, examined: all.length - unexamined.length, unexamined };
}

export function verify(draft: string, sources: SourceDoc[]): Report {
  const lower = lowercaseWords([draft, ...sources.flatMap((d) => d.passages.map((p) => p.text))]);
  const idx = index(sources, lower);
  const claims = extractClaims(draft);
  const sentences = splitSentences(draft);
  const cache = new Map<number, Figure[]>();
  const draftFigure = (claim: Claim): Figure => {
    const s = [...sentences].reverse().find((x) => x.start <= claim.start)!;
    let list = cache.get(s.start);
    if (!list) cache.set(s.start, (list = figures(s.text, lower)));
    const found = list.find((f) => s.start + f.n.start === claim.start);
    if (found) return found;
    const whole = facets(claim.sentence, lower);
    return { n: claim.number!, keys: keywords(claim.sentence), sentence: claim.sentence, context: { clause: whole, whole } };
  };
  const findings = claims.map((c) => (c.type === 'quote' ? verifyQuote(c, idx) : verifyNumber(c, draftFigure(c), idx)));
  const counts: Record<Status, number> = { match: 0, check: 0, missing: 0 };
  for (const f of findings) counts[f.status]++;
  return { findings, counts, coverage: coverage(draft, claims) };
}
