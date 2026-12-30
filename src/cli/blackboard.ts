import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { LABEL } from '../core/export.js';
import type { Report, SourceDoc } from '../core/types.js';

export interface BlackboardResult {
  id: string;
  entries: number;
  html: string;
}

/**
 * Record a verification run on a local IRYS Blackboard (@iqidis/blackboard-mcp).
 * The server runs on this machine over stdio; it makes no model or network calls.
 */
export async function publishToBlackboard(report: Report, sources: SourceDoc[], cwd: string): Promise<BlackboardResult> {
  const require = createRequire(import.meta.url);
  const server = join(dirname(require.resolve('@iqidis/blackboard-mcp')), 'index.js');
  const client = new Client({ name: 'tieout', version: '0.1.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], cwd, stderr: 'ignore',
    env: { ...getDefaultEnvironment(), BLACKBOARD_MCP_OUTPUT: 'json' },
  }));

  // With BLACKBOARD_MCP_OUTPUT=json every reply is one JSON text block.
  const call = async (name: string, args: Record<string, unknown>): Promise<any> => {
    const res: any = await client.callTool({ name, arguments: args });
    const text: string = res.content?.[0]?.text ?? '';
    let value: any;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error(`Blackboard ${name} failed: ${text || 'no response'}`);
    }
    if (res.isError || value.error) throw new Error(`Blackboard ${name} failed: ${value.error ?? text}`);
    return value;
  };

  try {
    const { blackboard_id: id } = await call('bb_create', { task: 'TieOut: trace quotes and figures in a draft to its sources' });
    const docIds = new Map<string, string>();
    for (const s of sources) {
      const added = await call('bb_add_document', { blackboard_id: id, name: s.name, text: s.passages.map((p) => p.text).join('\n\n') });
      docIds.set(s.name, added.doc_id);
    }
    const entries = report.findings.map((f) => ({
      type: f.status === 'missing' ? 'gap' : 'observation',
      label: `${LABEL[f.status]}: ${f.claim.text}`.slice(0, 60),
      content: `${f.claim.sentence} - ${f.reason}`,
      source: f.passage ? { document: docIds.get(f.passage.doc)!, section: f.passage.locator, evidence: f.passage.text.slice(0, 200) } : undefined,
      // Fixed scores describing how mechanical the match was, not the truth of the claim.
      confidence: f.status === 'match' ? 0.9 : f.status === 'check' ? 0.5 : 0.2,
      tags: ['tieout', f.status],
      opens_questions: f.status === 'match' ? [] : [`Resolve "${f.claim.text}": ${f.reason}`],
    }));
    if (entries.length) await call('bb_add_entries', { blackboard_id: id, entries });
    const out = await call('bb_export', { blackboard_id: id });
    return { id, entries: entries.length, html: resolve(cwd, out.path) };
  } finally {
    await client.close();
  }
}
