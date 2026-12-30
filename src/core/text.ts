/** Normalise typography so that copy-paste differences are not reported as edits. */
export function normalise(input: string): string {
  return input
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\u00AD/g, '')
    .replace(/(\p{L})-\r?\n(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function words(input: string): string[] {
  return normalise(input).toLowerCase().match(/[\p{L}\p{N}]+(?:['.,][\p{L}\p{N}]+)*/gu) ?? [];
}

const STOP = new Set(
  'the a an of to in on for and or is are was were be been by with that this these those it its as at from has have had will would can could their there than then about into over under per which who what our we they he she you i not no'.split(' '),
);

/** Very light stemming: enough to equate "firms"/"firm" and "reported"/"report". */
function stem(w: string): string {
  return w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w;
}

export function keywords(input: string): Set<string> {
  return new Set(words(input).filter((w) => !STOP.has(w) && !/^\d/.test(w)).map(stem));
}

export function splitSentences(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  // Lines are treated separately so headings and bullets do not merge.
  let offset = 0;
  for (const line of text.split('\n')) {
    for (const s of segmenter.segment(line)) {
      // The segmenter does not break before a digit: "...have internet. 70% of ...". Abbreviations stay joined.
      let from = 0;
      for (const part of s.segment.split(/(?<=(?<!\b(?:rs|no|vs|approx|fig|cr|st|dr|mr))[.!?]["”']?\s+)(?=[\d₹$])/i)) {
        const previous = out.at(-1);
        // The segmenter itself breaks after "Rs. ", so put such pieces back together.
        if (previous && previous.start >= offset && /\b(?:rs|no|vs|approx|fig|dr|mr)\.\s*$/i.test(previous.text)) previous.text += part;
        else if (part.trim()) out.push({ text: part, start: offset + s.index + from });
        from += part.length;
      }
    }
    offset += line.length + 1;
  }
  return out;
}
