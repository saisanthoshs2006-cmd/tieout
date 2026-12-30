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
const PATTERN_DIGITS =
  /(?<![\p{L}\p{N}_.])(₹|US\$|\$|€|£|(?:Rs\.?|INR|USD|EUR|GBP)(?=\s?\d))?\s?(\d+(?:,\d+)*(?:\.\d+)?)(?![\p{L}_]*\d)(?:\s?(%(?:\s?points?\b)?|per\s?cent\b|percent(?:age[\s-]points?)?\b)|((?:[\s-]?(?:thousand|lakhs?|lac|million|mn|crores?|cr|billion|bn|trillion|tn)\b){1,2})|(k|m|b)\b)?/giu;

const UNITS: Record<string, string> = {
  km: 'km', kilometre: 'km', kilometer: 'km', mile: 'mile', m: 'm', metre: 'm', meter: 'm', cm: 'cm', mm: 'mm', ft: 'ft', feet: 'ft', foot: 'ft', inch: 'inch', inche: 'inch',
  kg: 'kg', kilogram: 'kg', g: 'g', gram: 'g', tonne: 'tonne', ton: 'tonne', quintal: 'quintal', lb: 'lb', pound: 'lb',
  litre: 'litre', liter: 'litre', ml: 'ml', gallon: 'gallon', acre: 'acre', hectare: 'hectare',
  mw: 'mw', gw: 'gw', kw: 'kw', gb: 'gb', mb: 'mb', tb: 'tb',
  second: 'second', minute: 'minute', hour: 'hour', day: 'day', week: 'week', month: 'month', year: 'year',
};

const MONEY_WORDS: Record<string, string> = { rupees: 'INR', rupee: 'INR', dollars: 'USD', dollar: 'USD', euros: 'EUR', euro: 'EUR' };

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const NUMBER_WORD = `(?:${[...Object.keys(SMALL), 'hundred'].join('|')})`;
const SCALE_WORD = '(?:thousand|lakhs?|million|crores?|billion|trillion)';
const WORDS_PATTERN = new RegExp(`\\b${NUMBER_WORD}(?:(?:[\\s-]|\\sand\\s)(?:${NUMBER_WORD}|${SCALE_WORD}))*\\b`, 'gi');

/** "two hundred and five" -> 205. Returns undefined for lists such as "five six". */
function wordValue(phrase: string): number | undefined {
  let total = 0;
  let current = 0;
  let last: 'unit' | 'tens' | undefined;
  for (const w of phrase.toLowerCase().split(/[\s-]+/)) {
    if (w === 'and') continue;
    if (w in SMALL) {
      const v = SMALL[w]!;
      if (last === 'unit' || (last === 'tens' && v >= 10)) return undefined;
      current += v;
      last = v >= 20 ? 'tens' : 'unit';
    } else {
      if (w === 'hundred') current = (current || 1) * 100;
      else { total += (current || 1) * SCALES[w]!; current = 0; }
      last = undefined;
    }
  }
  return total + current;
}

/** Spelled-out numbers are rewritten as digits, keeping a map back to the original text. */
function digitise(text: string): { text: string; spans: { from: number; to: number; start: number; end: number }[] } {
  const spans: { from: number; to: number; start: number; end: number }[] = [];
  let out = '';
  let done = 0;
  for (const m of text.matchAll(WORDS_PATTERN)) {
    // "one" on its own is usually a pronoun ("one of the firms").
    if (m[0].toLowerCase() === 'one') continue;
    const value = wordValue(m[0]);
    if (value === undefined) continue;
    out += text.slice(done, m.index);
    const digits = String(value);
    spans.push({ from: out.length, to: out.length + digits.length, start: m.index, end: m.index + m[0].length });
    out += digits;
    done = m.index + m[0].length;
  }
  return { text: out + text.slice(done), spans };
}

function decimals(digits: string): number {
  return digits.includes('.') ? digits.split('.')[1]!.length : 0;
}

/** "10 to 15%", "Rs 5-7 crore", "between 3 and 5 km": share the unit and mark both ends. */
function linkRanges(text: string, found: NumberValue[]): void {
  for (let i = 0; i + 1 < found.length; i++) {
    const a = found[i]!;
    const b = found[i + 1]!;
    const gap = text.slice(a.end, b.start).trim().toLowerCase();
    const between = gap === 'and' && /\bbetween\s*(\D{0,4})$/i.test(text.slice(0, a.start));
    if (!between && !/^(to|-|\u2013|\u2014)$/.test(gap)) continue;
    if (a.kind === 'count' && b.kind !== 'count') {
      a.kind = b.kind;
      a.currency = b.currency;
    }
    // "5 to 7 crore": the scale written once applies to both ends.
    const scale = /(thousand|lakh|million|crore|cr|billion|bn|trillion)s?\b/i.exec(b.raw);
    if (scale && !/[a-z]{2,}\s*$/i.test(a.raw)) {
      const f = SCALES[scale[1]!.toLowerCase()]!;
      a.value *= f;
      a.tolerance *= f;
    }
    a.unit ??= b.unit;
    a.range = b.range = [a.value, b.value];
  }
}

/**
 * Extract figures and convert them to one comparable value, so that
 * "₹30 lakh crore" and "Rs 30,00,000 crore" are recognised as the same amount.
 */
export function extractNumbers(original: string): NumberValue[] {
  const { text, spans } = digitise(original);
  const found: NumberValue[] = [];
  for (const m of text.matchAll(PATTERN_DIGITS)) {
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
    const after = text.slice(end);
    const nextWord = /^[\s-]?([a-z]+)\b/i.exec(after)?.[1]?.toLowerCase() ?? '';
    const moneyWord = cur ? undefined : MONEY_WORDS[nextWord];
    const kind = pct ? 'percent' : cur || moneyWord ? 'money' : 'count';
    const unit = pct && /point/i.test(pct) ? 'pp' : kind === 'count' ? (UNITS[nextWord] ?? UNITS[nextWord.replace(/s$/, '')]) : undefined;

    // Skip list markers ("1. Do this") and plain calendar years.
    const lineStart = text.slice(text.lastIndexOf('\n', start) + 1, start);
    if (kind === 'count' && /^\s*$/.test(lineStart) && /^[.)]\s/.test(after)) continue;
    if (kind === 'count' && !scaled && /^(19|20)\d\d$/.test(digits!)) continue;

    // A minus sign counts only when it is not a range or name hyphen.
    const negative = /(^|[\s(:=])[-\u2212]$/.test(text.slice(Math.max(0, start - 2), start));
    if (negative) start -= 1;

    found.push({
      kind,
      value: (negative ? -1 : 1) * base * factor,
      currency: cur ? CURRENCY[cur.toLowerCase()] : moneyWord,
      tolerance: 0.5 * 10 ** -decimals(digits!) * factor,
      raw: text.slice(start, end),
      start,
      end,
      unit,
    });
  }

  linkRanges(text, found);

  // Point every result back at the text as it was written.
  for (const n of found) {
    const move = (at: number, isEnd: boolean) => {
      let shift = 0;
      for (const s of spans) {
        if (isEnd ? at >= s.to : at >= s.to) shift = s.end - s.to;
        else if (isEnd ? at > s.from : at >= s.from) return isEnd ? s.end : s.start;
      }
      return at + shift;
    };
    n.start = move(n.start, false);
    n.end = move(n.end, true);
    n.raw = original.slice(n.start, n.end);
  }
  return found;
}
