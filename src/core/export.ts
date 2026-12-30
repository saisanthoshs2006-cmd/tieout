import type { Finding, Report } from './types.js';

export type Decision = 'confirmed' | 'fix';

export const LABEL = { match: 'Found', check: 'Check', missing: 'Not found' } as const;

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ');

export function toMarkdown(report: Report, decisions: Record<string, Decision> = {}): string {
  const { counts, findings } = report;
  const row = (f: Finding) => {
    const where = f.passage ? `${f.passage.doc}, ${f.passage.locator}` : '-';
    const d = decisions[f.claim.id];
    return `| ${LABEL[f.status]} | ${cell(f.claim.text)} | ${cell(where)} | ${cell(f.reason)} | ${d === 'confirmed' ? 'Confirmed' : d === 'fix' ? 'Needs fix' : ''} |`;
  };
  return [
    '# TieOut report',
    '',
    `${counts.match} found, ${counts.check} to check, ${counts.missing} not found.`,
    '',
    '"Found" means the wording or figure appears in a supplied source. It does not mean the claim is true or the source is right.',
    '',
    '| Result | Claim | Source | Why | Reviewer |',
    '| --- | --- | --- | --- | --- |',
    ...findings.map(row),
    '',
  ].join('\n');
}
