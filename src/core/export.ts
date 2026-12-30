import type { Finding, Report } from './types.js';

export type Decision = 'confirmed' | 'fix';

export const LABEL = { match: 'Found', check: 'Check', missing: 'Not found' } as const;

export const LIMITS = [
  '"Found" means the wording or figure appears in a supplied source. It does not mean the claim is true or the source is right.',
  'Only quotes of 4 or more words and figures are examined. Other statements are not checked at all.',
  'Subject, period, unit and direction are compared with word-list rules. They miss things: read the evidence yourself.',
  'Text inside images, scanned pages, and PDF tables whose layout is lost cannot be read reliably.',
  'The rules are written for English.',
];

export function coverageLine(report: Report): string {
  const { sentences, examined } = report.coverage;
  return `Examined ${report.findings.length} claim${report.findings.length === 1 ? '' : 's'} in ${examined} of ${sentences} sentence${sentences === 1 ? '' : 's'}. ${sentences - examined} not examined.`;
}

/** Draft and source text is untrusted, so stop it turning into Markdown links, images or HTML. */
const safe = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#!]/g, '\\$&');

export function toMarkdown(report: Report, decisions: Record<string, Decision> = {}, meta: { draft?: string; sources?: string[] } = {}): string {
  const { counts, findings, coverage } = report;
  const entry = (f: Finding) => {
    const d = decisions[f.claim.id];
    return [
      `### ${findings.indexOf(f) + 1}. ${LABEL[f.status]}: ${safe(f.claim.text)}`,
      '',
      `- **In your draft:** ${safe(f.claim.sentence)}`,
      `- **Why:** ${safe(f.reason)}`,
      ...(f.passage ? [`- **Source:** ${safe(f.passage.doc)}, ${f.passage.locator}`, `- **Evidence:** ${safe(f.evidence ?? f.closest ?? f.passage.text.slice(0, 500))}`] : ['- **Source:** no matching passage']),
      ...(d ? [`- **Reviewer:** ${d === 'confirmed' ? 'Confirmed' : 'Needs fix'}`] : []),
      '',
    ].join('\n');
  };
  const group = (title: string, status: Finding['status']) => {
    const list = findings.filter((f) => f.status === status);
    return list.length ? [`## ${title}`, '', ...list.map(entry)] : [];
  };
  return [
    '# TieOut verification report',
    '',
    'A source match does not mean the claim is true.',
    '',
    `- **Draft:** ${safe(meta.draft ?? 'pasted text')}`,
    `- **Sources:** ${meta.sources?.length ? meta.sources.map(safe).join(', ') : 'not recorded'}`,
    `- **Result:** ${counts.match} found, ${counts.check} to check, ${counts.missing} not found`,
    `- **Coverage:** ${coverageLine(report)}`,
    '',
    ...group('Not found in the sources', 'missing'),
    ...group('Needs your review', 'check'),
    ...group('Found in the sources', 'match'),
    ...(coverage.unexamined.length ? ['## Not examined', '', 'TieOut checked nothing in these sentences:', '', ...coverage.unexamined.map((s) => `- ${safe(s)}`), ''] : []),
    '## Limitations',
    '',
    ...LIMITS.map((l) => `- ${l}`),
    '',
  ].join('\n');
}
