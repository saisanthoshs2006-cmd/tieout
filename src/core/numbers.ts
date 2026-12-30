import type { NumberValue } from './types.js';

const SCALES: Record<string, number> = {
  thousand: 1e3, k: 1e3,
  lakh: 1e5, lakhs: 1e5, lac: 1e5,
  million: 1e6, mn: 1e6, m: 1e6,
  crore: 1e7, crores: 1e7, cr: 1e7,
  billion: 1e9, bn: 1e9, b: 1e9,
  trillion: 1e12, tn: 1e12,
};

const CURRENCY: Record<string, string> = {
  '₹': 'INR', rs: 'INR', 'rs.': 'INR', inr: 'INR', $: 'USD', 'us$': 'USD', usd: 'USD', '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP',
};

// Groups: 1 currency, 2 digits, 3 percent, 4 scale words (may be compound: "lakh crore").
const PATTERN =
  /(?<![\p{L}\p{N}_.])(₹|US\$|\$|€|£|(?:Rs\.?|INR|USD|EUR|GBP)(?=\s?\d))?\s?(\d+(?:,\d+)*(?:\.\d+)?)(?![\p{L}_]*\d)(?:\s?(%|per\s?cent\b|percent\b)|((?:[\s-]?(?:thousand|lakhs?|lac|million|mn|crores?|cr|billion|bn|trillion|tn)\b){1,2})|(k|m|b)\b)?/giu;

function decimals(digits: string): number {
  return digits.includes('.') ? digits.split('.')[1]!.length : 0;
}

/**
 * Extract figures and convert them to one comparable value, so that
 * "₹30 lakh crore" and "Rs 30,00,000 crore" are recognised as the same amount.
 */
export function extractNumbers(text: string): NumberValue[] {
  const found: NumberValue[] = [];
  for (const m of text.matchAll(PATTERN)) {
    const [whole, cur, digits, pct, scaleWords, shortScale] = m;
    let start = m.index;
    let end = m.index + whole.length;
    const lead = whole.length - whole.trimStart().length;
    start += lead;

    const base = Number(digits!.replace(/,/g, ''));
    if (!Number.isFinite(base)) continue;

    let factor = 1;
    for (const w of (scaleWords ?? '').toLowerCase().match(/[a-z]+/g) ?? []) factor *= SCALES[w] ?? 1;
    // A bare "m"/"b" is only a scale next to a currency ("$5m"), never "5 m" of cable.
    if (shortScale) {
      if (cur || shortScale.toLowerCase() === 'k') factor *= SCALES[shortScale.toLowerCase()]!;
      else end -= shortScale.length;
    }
    // Part of a name or range label ("COVID-19", "FY2025-26"), an ordinal or unit suffix, or a date.
    if (!cur && /(\p{L}|(19|20)\d\d)-$/u.test(text.slice(Math.max(0, start - 5), start))) continue;
    if (!pct && !scaleWords && /^\p{L}/u.test(text.slice(end))) continue;
    if (!cur && !pct && !scaleWords && /^\s(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(text.slice(end))) continue;

    const scaled = Boolean(scaleWords) || factor !== 1;
    const kind = pct ? 'percent' : cur ? 'money' : 'count';

    // Skip list markers ("1. Do this") and plain calendar years.
    const lineStart = text.slice(text.lastIndexOf('\n', start) + 1, start);
    if (kind === 'count' && /^\s*$/.test(lineStart) && /^[.)]\s/.test(text.slice(end))) continue;
    if (kind === 'count' && !scaled && /^(19|20)\d\d$/.test(digits!)) continue;

    found.push({
      kind,
      value: base * factor,
      currency: cur ? CURRENCY[cur.toLowerCase()] : undefined,
      tolerance: 0.5 * 10 ** -decimals(digits!) * factor,
      raw: text.slice(start, end),
      start,
      end,
    });
  }
  return found;
}
