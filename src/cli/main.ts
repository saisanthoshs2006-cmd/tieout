#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { DocumentError, loadDocument, uniqueName } from '../core/documents.js';
import { coverageLine, LABEL, toMarkdown } from '../core/export.js';
import { verify } from '../core/verify.js';
import type { SourceDoc } from '../core/types.js';

const HELP = `Usage: tieout <draft.md> --source <file> [--source <file>...] [options]

Options:
  -s, --source <file>   .txt, .md, .pdf or .docx (repeatable)
      --json            print the report as JSON
  -o, --out <file>      write a Markdown report
      --blackboard      record the run on a local IRYS Blackboard (.blackboard/)
      --strict          also fail on "check" results
  -h, --help

Exit code: 0 all clear, 1 something was not found, 2 usage or file error.`;

const pdf = async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as any;

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      source: { type: 'string', short: 's', multiple: true },
      json: { type: 'boolean' },
      out: { type: 'string', short: 'o' },
      blackboard: { type: 'boolean' },
      strict: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) { console.log(HELP); return 0; }
  if (positionals.length !== 1 || !values.source?.length) { console.error(HELP); return 2; }

  const draft = await readFile(positionals[0]!, 'utf8');
  const sources: SourceDoc[] = [];
  for (const path of values.source) sources.push(await loadDocument(uniqueName(basename(path), new Set(sources.map((d) => d.name))), new Uint8Array(await readFile(path)), pdf));
  const report = verify(draft, sources);

  if (values.json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const f of report.findings) {
      const where = f.passage ? ` [${f.passage.doc}, ${f.passage.locator}]` : '';
      console.log(`${LABEL[f.status].padEnd(9)}  ${f.claim.text}${where}\n           ${f.reason}`);
    }
    console.log(`\n${report.counts.match} found, ${report.counts.check} to check, ${report.counts.missing} not found.`);
    console.log(coverageLine(report));
    if (!report.findings.length) console.log('No quotes (4+ words) or figures were detected in the draft.');
  }
  if (values.out) await writeFile(values.out, toMarkdown(report, {}, { draft: basename(positionals[0]!), sources: sources.map((d) => d.name) }));
  if (values.blackboard) {
    const { publishToBlackboard } = await import('./blackboard.js');
    const bb = await publishToBlackboard(report, sources, process.cwd());
    console.error(`Blackboard ${bb.id}: ${bb.entries} entries. Visualisation: ${bb.html}`);
  }
  return report.counts.missing || (values.strict && report.counts.check) ? 1 : 0;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => {
    const known = e instanceof DocumentError || e?.code === 'ENOENT' || String(e?.code).startsWith('ERR_PARSE_ARGS');
    console.error(known ? e.message : e);
    process.exitCode = 2;
  },
);
