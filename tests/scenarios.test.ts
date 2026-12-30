import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fromText, loadDocument, uniqueName } from '../src/core/documents.js';
import { toMarkdown } from '../src/core/export.js';
import { verify } from '../src/core/verify.js';
import { makePdf } from './pdf-fixture.js';

const pdf = async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as any;
const run = (source: string, draft: string) => verify(draft, [fromText('s.txt', source)]);
const statuses = (source: string, draft: string) => run(source, draft).findings.map((f) => f.status);

describe('quotations', () => {
  const source = 'Staff must not reheat bread a second time, the manager wrote.';
  it.each([
    ['exact', '"Staff must not reheat bread a second time"'],
    ['punctuation', '"Staff must not reheat bread, a second time!"'],
    ['case', '"STAFF MUST NOT REHEAT BREAD A SECOND TIME"'],
    ['line break and spacing', '"Staff must not   reheat\nbread a second time"'],
    ['single quotes', "He said 'must not reheat bread a second time' today."],
  ])('finds a quote despite %s', (_, draft) => expect(statuses(source, draft)).toEqual(['match']));

  it.each([
    ['missing negation', '"Staff must reheat bread a second time"'],
    ['changed modal', '"Staff may not reheat bread a second time"'],
  ])('asks for review on %s', (_, draft) => expect(statuses(source, draft)).toEqual(['check']));

  it('catches a negation left just outside the quotation marks', () => {
    const [f] = run('We will not raise the fee this year.', 'The firm wrote it will "raise the fee this year".').findings;
    expect(f).toMatchObject({ status: 'check' });
    expect(f!.reason).toContain('"not"');
  });
  it.each([
    ['before', 'after', 'Payment is due before the goods arrive.'],
    ['increased', 'decreased', 'Exports increased sharply during the year.'],
    ['all', 'only', 'The rule covers all registered firms.'],
  ])('flags %s changed to %s', (a, b, text) => expect(statuses(text, `"${text.replace(a, b)}"`)).toEqual(['check']));
});

describe('figures are compared in context', () => {
  it.each([
    ['wrong value', 'The group has 12 outlets.', 'The group has 14 outlets.', 'missing'],
    ['wrong subject', 'Chennai had 500 customers. Bengaluru had 800 customers.', 'Bengaluru had 500 customers.', 'check'],
    ['wrong subject in one sentence', 'Chennai had 500 customers and Bengaluru had 800 customers.', 'Bengaluru had 500 customers.', 'check'],
    ['wrong year', 'Revenue was ₹5 crore in 2024. Revenue was ₹7 crore in 2025.', 'Revenue was ₹5 crore in 2025.', 'check'],
    ['wrong quarter', 'Sales were 40 units in Q1.', 'Sales were 40 units in Q3.', 'check'],
    ['currency', 'The fee was $500.', 'The fee was ₹500.', 'check'],
    ['unit', 'The pipe is 5 km long.', 'The pipe is 5 miles long.', 'check'],
    ['percentage points', 'The rate rose by 2 percentage points.', 'The rate rose by 2%.', 'check'],
    ['percentage', 'Waste was 8% of production.', 'Waste was 9% of production.', 'missing'],
    ['sign', 'Profit changed by -5% this year.', 'Profit changed by 5% this year.', 'check'],
    ['direction', 'Exports decreased by 12% this year.', 'Exports increased by 12% this year.', 'check'],
    ['limit', 'At least 30 firms replied.', 'Up to 30 firms replied.', 'check'],
    ['swapped group', '40% of rural households have internet. 70% of urban households have internet.', '40% of urban households have internet.', 'check'],
    ['dropped "only"', 'Only 30% of households have a connection.', '30% of households have a connection.', 'check'],
  ])('%s', (_, source, draft, want) => expect(statuses(source, draft)).toEqual([want]));

  it('checks both ends of a range', () => {
    expect(statuses('Prices rose 10 to 15% last year.', 'Prices rose 10 to 15% last year.')).toEqual(['match', 'match']);
    expect(statuses('Prices rose 10 to 15% last year.', 'Prices rose 10 to 20% last year.')).not.toContain('match');
  });
  it('reads numbers written in words', () => {
    expect(statuses('The firm employs 15 workers.', 'The firm employs fifteen workers.')).toEqual(['match']);
    expect(statuses('The firm employs 15 workers.', 'The firm employs fifty workers.')).toEqual(['missing']);
    expect(run('It trained 205 teachers.', 'It trained two hundred and five teachers.').findings[0]).toMatchObject({ status: 'match', claim: { text: 'two hundred and five' } });
    expect(run('Nothing here.', 'One of the teachers left.').findings).toEqual([]);
  });
  it.each([
    ['Chennai had 800 customers.', 'There were 800 customers in Chennai.'],
    ['Sales fell by 12% in the north.', 'The north saw a 12% drop in sales.'],
    ['Last year prices rose between 10 and 15%.', 'Prices rose 10 to 15% last year.'],
  ])('does not raise a false alarm: %s', (source, draft) => {
    expect(new Set(statuses(source, draft))).toEqual(new Set(['match']));
  });
});

describe('documents, coverage and report', () => {
  it('searches several sources and names the right one, with page numbers', async () => {
    const a = fromText('a.txt', 'The group has 12 outlets.');
    const b = await loadDocument('b.pdf', makePdf(['Cover', 'Monthly waste was 8 percent of production']), pdf);
    const xml = '<w:document><w:p><w:r><w:t>Rent for all outlets is ₹2,50,000.</w:t></w:r></w:p></w:document>';
    const c = await loadDocument('c.docx', zipSync({ 'word/document.xml': strToU8(xml) }), pdf);
    const report = verify('The group has 12 outlets. Monthly waste was 8% of production. Rent for all outlets is Rs 2.5 lakh.', [a, b, c]);
    expect(report.findings.map((f) => [f.status, f.passage!.doc, f.passage!.locator])).toEqual([
      ['match', 'a.txt', 'paragraph 1'], ['match', 'b.pdf', 'page 2'], ['match', 'c.docx', 'paragraph 1'],
    ]);
  });
  it('keeps two files with the same name apart', () => {
    expect(uniqueName('a.txt', new Set(['a.txt', 'a (2).txt']))).toBe('a (3).txt');
  });
  it('rejects empty and corrupted documents with a message', async () => {
    await expect(loadDocument('e.txt', new Uint8Array(), pdf)).rejects.toThrow(/empty/);
    await expect(loadDocument('c.pdf', strToU8('%PDF-1.4 broken'), pdf)).rejects.toThrow(/could not be read/);
    await expect(loadDocument('c.docx', strToU8('PK broken'), pdf)).rejects.toThrow(/valid \.docx/);
  });
  it('handles a large source', () => {
    const big = Array.from({ length: 4000 }, (_, i) => `District ${i} recorded ${1000 + i} applications from traders.`).join('\n\n');
    expect(statuses(big, 'District 3999 recorded 4999 applications from traders.').at(-1)).toBe('match');
  }, 30_000);
  it('says what was not examined and never counts it as verified', () => {
    const report = run('The group has 12 outlets.', '# Notes\n\nThe group has 12 outlets. Its service is the best in town.');
    expect(report.coverage).toEqual({ sentences: 2, examined: 1, unexamined: ['Its service is the best in town.'] });
  });
  it('writes a report with evidence, coverage and limits, without live HTML', () => {
    const report = run('Waste was 8% of production.', 'Waste was 8% of production <img src=x>. ![a](http://x.test)');
    const md = toMarkdown(report, { c1: 'fix' }, { draft: 'd.md', sources: ['s.txt'] });
    for (const part of ['d.md', 's.txt', 'paragraph 1', 'Evidence:', 'Not examined', 'Limitations', 'Needs fix']) expect(md).toContain(part);
    expect(md).not.toMatch(/(?<!\\)<img/);
    expect(md).not.toMatch(/(?<!\\)!\[/);
  });
});

describe('sentence boundaries', () => {
  it('breaks before a figure but not after an abbreviation', () => {
    expect(run('x', 'Fees rose. 70% paid. The fee was Rs. 500.').coverage.sentences).toBe(3);
  });
});
