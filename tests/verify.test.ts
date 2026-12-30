import { describe, expect, it } from 'vitest';
import { extractClaims } from '../src/core/claims.js';
import { fromText } from '../src/core/documents.js';
import { toMarkdown } from '../src/core/export.js';
import { verify } from '../src/core/verify.js';

const source = fromText('s.md', [
  'Digital tools do not replace skilled workers in small firms.',
  'The survey covered 2,097 MSMEs across the country.',
  'Credit was the top challenge for 22% of firms. Separately, 18% of firms exported goods.',
  'The credit gap is about ₹30 lakh crore.',
  'Adoption was 61.7% among exporters.',
].join('\n\n'));
const check = (draft: string) => verify(draft, [source]).findings[0]!;

describe('quotes', () => {
  it('matches exact wording despite curly quotes, case and punctuation', () => {
    expect(check('“digital tools do not replace skilled workers”').status).toBe('match');
  });
  it('calls out a dropped "not"', () => {
    const f = check('"Digital tools do replace skilled workers in small firms"');
    expect(f.status).toBe('check');
    expect(f.reason).toContain('"not"');
  });
  it('asks for review when words are omitted with an ellipsis', () => {
    expect(check('"Digital tools do not ... workers in small firms"').status).toBe('check');
  });
  it('rejects a quote that is not in the sources', () => {
    expect(check('"Every firm will adopt automation next year"').status).toBe('missing');
  });
  it('ignores short quoted terms', () => {
    expect(extractClaims('The "wrong bottleneck" idea')).toHaveLength(0);
  });
});

describe('figures', () => {
  it('matches a figure used in the same context', () => {
    expect(check('The survey covered 2,097 MSMEs.').status).toBe('match');
  });
  it('matches across number systems', () => {
    expect(check('The credit gap is Rs 30 trillion.').status).toBe('match');
  });
  it('flags rounding', () => {
    expect(check('Adoption among exporters was 62%.').reason).toContain('61.7%');
  });
  it('flags a real figure attached to the wrong subject', () => {
    const f = check('Credit was the top challenge for 18% of firms.');
    expect(f.status).toBe('check');
    expect(f.reason).toContain('22%');
  });
  it('reports a figure that is in no source', () => {
    expect(check('Sales rose 47% last quarter.').status).toBe('missing');
  });
  it('does not match a percentage to a plain count', () => {
    expect(check('About 2,097% growth was seen.').status).toBe('missing');
  });
});

describe('report', () => {
  it('counts results and states the limits in the export', () => {
    const report = verify('The survey covered 2,097 MSMEs. Sales rose 47%.', [source]);
    expect(report.counts).toEqual({ match: 1, check: 0, missing: 1 });
    expect(toMarkdown(report, { c2: 'fix' })).toMatch(/does not mean the claim is true[\s\S]*Needs fix/i);
  });
  it('escapes pipes so claims cannot break the table', () => {
    expect(toMarkdown(verify('"one two | three four five"', [source]))).toContain('\\|');
  });
});
