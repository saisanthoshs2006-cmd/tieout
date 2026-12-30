import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const cli = resolve('dist/cli/cli/main.js');
const [draft, source] = [resolve('examples/draft.md'), resolve('examples/source.md')];
const dir = mkdtempSync(join(tmpdir(), 'tieout-'));
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('command line', () => {
  it('exits 1 when a claim is not found and writes a report', () => {
    const r = run(draft, '-s', source, '-o', 'r.md');
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('1 not found');
    expect(readFileSync(join(dir, 'r.md'), 'utf8')).toContain('# TieOut verification report');
  });
  it('exits 2 with a plain message for a missing file or bad option', () => {
    expect(run(draft, '-s', 'nope.txt')).toMatchObject({ status: 2 });
    expect(run(draft, '-s', 'nope.txt').stderr).toContain('ENOENT');
    expect(run('--wat').status).toBe(2);
    expect(run(draft).stderr).toContain('Usage');
  });
  it('records the run on a real IRYS Blackboard server', () => {
    const r = run(draft, '-s', source, '--blackboard', '--json');
    const report = JSON.parse(r.stdout);
    const id = /Blackboard (\w+):/.exec(r.stderr)![1]!;
    const state = JSON.parse(readFileSync(join(dir, '.blackboard', id, 'state.json'), 'utf8'));
    expect(state.entries).toHaveLength(report.findings.length);
    expect(state.documents).toHaveLength(1);
    expect(state.entries.filter((e: any) => e.type === 'gap')).toHaveLength(report.counts.missing);
  });
  it('prints help', () => {
    expect(execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf8' })).toContain('--blackboard');
  });
});
