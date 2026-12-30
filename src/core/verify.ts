import { extractClaims } from './claims.js';
import { extractNumbers } from './numbers.js';
import { keywords, splitSentences, words } from './text.js';
import type { Claim, Finding, NumberValue, Passage, Report, SourceDoc, Status } from './types.js';

interface Indexed {
  passage: Passage;
  words: string[];
  joined: string;
  /** Figures with the keywords of the sentence that holds them. */
  numbers: { n: NumberValue; keys: Set<string> }[];
}

function index(sources: SourceDoc[]): Indexed[] {
  return sources.flatMap((d) =>
    d.passages.map((passage) => {
      const w = words(passage.text);
      const numbers = splitSentences(passage.text).flatMap((s) => {
        const keys = keywords(s.text);
        return extractNumbers(s.text).map((n) => ({ n, keys }));
      });
      return { passage, words: w, joined: ` ${w.join(' ')} `, numbers };
    }),
  );
}

/** Words that flip or bound a meaning; losing or adding one is called out by name. */
const CRITICAL = new Set(['not', 'no', 'never', 'only', 'may', 'might', 'could', 'some', 'all', 'without', 'except', 'unless', "don't", "doesn't", "isn't", "aren't", "won't", "cannot", "can't"]);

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

const sameUnit = (a: NumberValue, b: NumberValue) => a.kind === b.kind && (a.kind !== 'money' || a.currency === b.currency);

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const k of a) if (b.has(k)) n++;
  return n;
}

function verifyNumber(claim: Claim, idx: Indexed[]): Finding {
  const n = claim.number!;
  const context = keywords(claim.sentence);
  type Hit = { item: Indexed; other: NumberValue; score: number; rank: number };
  let best: Hit | undefined;
  /** The source sentence that reads most like this one but carries a different figure. */
  let rival: Hit | undefined;

  for (const item of idx) {
    for (const { n: other, keys } of item.numbers) {
      const score = overlap(context, keys);
      const equal = Math.abs(n.value - other.value) <= Math.max(1e-9, Math.abs(n.value) * 1e-9);
      // Rounding: the source is more precise and falls inside the draft figure's last digit.
      const rounded = !equal && other.tolerance < n.tolerance && Math.abs(n.value - other.value) <= n.tolerance;
      if (!equal && !rounded) {
        if (sameUnit(n, other) && score >= 2 && (!rival || score > rival.score)) rival = { item, other, score, rank: 0 };
        continue;
      }
      const unit = sameUnit(n, other);
      // A count may be a currency amount whose symbol was left out, but a percent never is.
      if (!unit && (n.kind === 'percent' || other.kind === 'percent' || (n.kind === 'money' && other.kind === 'money'))) continue;
      const rank = (equal ? 3 : 2) + (unit ? 1 : 0) + Math.min(score, 8) * 0.5;
      if (!best || rank > best.rank) best = { item, other, score, rank };
    }
  }

  const hint = rival && rival.score > (best?.score ?? 0) ? ` A closer source sentence says "${rival.other.raw}".` : '';
  if (!best) {
    const reason = `This figure does not appear in the supplied sources. It may be calculated, converted or invented.${hint}`;
    return { claim, status: 'missing', reason, passage: rival?.item.passage, closest: rival?.other.raw };
  }

  const { item, other, score } = best;
  const base = { claim, passage: item.passage, closest: other.raw };
  const check = (reason: string): Finding => ({ ...base, status: 'check', reason: reason + hint, ...(hint ? { passage: rival!.item.passage } : {}) });
  if (!sameUnit(n, other)) return check(`Same value found as "${other.raw}", but the unit differs.`);
  if (Math.abs(n.value - other.value) > Math.abs(n.value) * 1e-9) return check(`Looks rounded from "${other.raw}". Confirm the rounding is fair.`);
  const needed = Math.min(2, Math.max(1, context.size - 1));
  if (score < needed || hint) return check('The figure exists, but the surrounding words differ. It may describe something else.');
  return { ...base, status: 'match', reason: `Figure found near related wording (${score} shared terms).` };
}

export function verify(draft: string, sources: SourceDoc[]): Report {
  const idx = index(sources);
  const findings = extractClaims(draft).map((c) => (c.type === 'quote' ? verifyQuote(c, idx) : verifyNumber(c, idx)));
  const counts: Record<Status, number> = { match: 0, check: 0, missing: 0 };
  for (const f of findings) counts[f.status]++;
  return { findings, counts };
}
