import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { DocumentError, fromText, loadDocument, MAX_FILE_BYTES, uniqueName } from '../core/documents.js';
import { coverageLine, LABEL, toMarkdown, type Decision } from '../core/export.js';
import { verify } from '../core/verify.js';
import type { Finding, Report, SourceDoc, Status } from '../core/types.js';
import exampleDraft from '../../examples/draft.md?raw';
import exampleSource from '../../examples/source.md?raw';

const MAX_DRAFT = 100_000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const draft = $<HTMLTextAreaElement>('draft');

const sources = new Map<string, SourceDoc>();
let report: Report | undefined;
let checkedText = '';
let decisions: Record<string, Decision> = {};
let filter: Status | undefined;
let selected: string | undefined;

const pdf = async () => {
  const lib = await import('pdfjs-dist');
  lib.GlobalWorkerOptions.workerSrc = workerUrl;
  return lib;
};

/** All user content is inserted as text nodes, never as HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function say(text: string, error = false) {
  const m = $('message');
  m.textContent = text;
  m.className = error ? 'error' : '';
}

function invalidate() {
  if (!report) return;
  report = undefined;
  $('results').hidden = true;
  say('Inputs changed. Check the draft again.');
}

function drawSources() {
  $('sources').replaceChildren(
    ...[...sources.values()].map((s) =>
      el('li', {}, el('span', {}, `${s.name} `, el('small', {}, `${s.passages.length} passages`)),
        el('button', { type: 'button', textContent: 'Remove', onclick: () => { sources.delete(s.name); drawSources(); invalidate(); } }))),
  );
}

async function addFiles(files: Iterable<File>) {
  const errors: string[] = [];
  const run = $<HTMLButtonElement>('run');
  run.disabled = true;
  for (const file of files) {
    say(`Reading ${file.name}…`);
    try {
      if (file.size > MAX_FILE_BYTES) throw new DocumentError(`${file.name}: larger than 20 MB.`);
      const name = uniqueName(file.name, new Set(sources.keys()));
      sources.set(name, await loadDocument(name, new Uint8Array(await file.arrayBuffer()), pdf));
    } catch (e) {
      if (!(e instanceof DocumentError)) console.error(e);
      errors.push(e instanceof DocumentError ? e.message : `${file.name}: could not be read.`);
    }
  }
  run.disabled = false;
  drawSources();
  invalidate();
  say(errors.length ? errors.join(' ') : `${sources.size} source${sources.size === 1 ? '' : 's'} ready.`, errors.length > 0);
}

function check() {
  if (!draft.value.trim()) return say('Paste a draft first.', true);
  if (draft.value.length > MAX_DRAFT) return say('The draft is over 100,000 characters. Check it in parts.', true);
  if (!sources.size) return say('Add at least one source document.', true);
  checkedText = draft.value.replace(/\r\n/g, '\n');
  report = verify(checkedText, [...sources.values()]);
  decisions = {};
  filter = selected = undefined;
  $('results').hidden = false;
  say(report.findings.length ? `Checked ${report.findings.length} claims.` : 'Nothing to check: no figures or quotes of 4 or more words were found.', !report.findings.length);
  draw();
}

function select(id: string) {
  selected = id;
  draw();
  document.querySelector(`li[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}

function drawPassage(f: Finding | undefined) {
  const box = $('passage');
  if (!f) return box.replaceChildren('Select a claim to see its source.');
  if (!f.passage) return box.replaceChildren('No matching passage. Verify this claim yourself or add the source it came from.');
  const text = f.passage.text;
  // Highlight the matched wording when it can be located verbatim.
  const lower = text.toLowerCase();
  const needle = [f.evidence, f.closest, f.claim.text].find((n) => n && n.length > 3 && lower.includes(n.toLowerCase())) ?? f.evidence ?? '';
  const at = needle ? lower.indexOf(needle.toLowerCase()) : -1;
  const mark = el('strong', {}, text.slice(at, at + needle.length));
  box.replaceChildren(
    el('small', {}, `${f.passage.doc}, ${f.passage.locator}\n\n`),
    ...(at < 0 ? [text] : [text.slice(0, at), mark, text.slice(at + needle.length)]),
  );
  if (at >= 0) box.scrollTop = Math.max(0, mark.offsetTop - box.offsetTop - 60);
}

function draw() {
  if (!report) return;
  const { findings, counts } = report;

  $('summary').replaceChildren(
    ...(['match', 'check', 'missing'] as const).map((s) =>
      el('button', {
        type: 'button', className: s, textContent: `${counts[s]} ${LABEL[s].toLowerCase()}`,
        ariaPressed: String(filter === s),
        onclick: () => { filter = filter === s ? undefined : s; draw(); },
      })),
  );

  $('coverage').textContent = coverageLine(report);
  $('unexamined').hidden = !report.coverage.unexamined.length;
  $('unexamined-count').textContent = `Show what was not examined (${report.coverage.unexamined.length})`;
  $('unexamined-list').replaceChildren(...report.coverage.unexamined.map((s) => el('li', {}, s)));

  const parts: (Node | string)[] = [];
  let pos = 0;
  for (const f of findings) {
    const { start, end, id } = f.claim;
    if (start < pos) continue;
    parts.push(checkedText.slice(pos, start), el('mark', {
      className: `${f.status}${selected === id ? ' selected' : ''}`,
      textContent: checkedText.slice(start, end), tabIndex: 0, title: LABEL[f.status],
      onclick: () => select(id),
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') select(id); },
    }));
    pos = end;
  }
  const marked = $('marked');
  const scroll = marked.scrollTop;
  marked.replaceChildren(...parts, checkedText.slice(pos));
  marked.scrollTop = scroll;

  const list = $('findings');
  const listScroll = list.scrollTop;
  list.replaceChildren(
    ...findings.filter((f) => !filter || f.status === filter).map((f) => {
      const id = f.claim.id;
      const review = (d: Decision, text: string) => el('button', {
        type: 'button', textContent: text, ariaPressed: String(decisions[id] === d),
        onclick: () => { if (decisions[id] === d) delete decisions[id]; else decisions[id] = d; draw(); },
      });
      const li = el('li', { className: selected === id ? 'selected' : '' },
        el('button', { type: 'button', className: 'pick', onclick: () => select(id) },
          el('span', { className: `tag ${f.status}` }, LABEL[f.status]), f.claim.text),
        el('p', { className: 'why' }, f.reason),
        el('div', { className: 'review' }, review('confirmed', 'Confirmed'), review('fix', 'Needs fix')));
      li.dataset.id = id;
      return li;
    }),
  );
  list.scrollTop = listScroll;
  drawPassage(findings.find((f) => f.claim.id === selected));
}

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('run').onclick = check;
$('example').onclick = () => {
  draft.value = exampleDraft;
  sources.clear();
  sources.set('example-source.md', fromText('example-source.md', exampleSource));
  drawSources();
  check();
};
$('clear').onclick = () => {
  draft.value = '';
  sources.clear();
  report = undefined;
  $('results').hidden = true;
  drawSources();
  say('Cleared.');
};
draft.oninput = invalidate;
$<HTMLInputElement>('files').onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  await addFiles([...input.files!]);
  input.value = '';
};
const drop = $('drop');
for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  drop.addEventListener(type, (e) => {
    e.preventDefault();
    drop.classList.toggle('over', type === 'dragover');
    if (type === 'drop') void addFiles([...(e as DragEvent).dataTransfer!.files]);
  });
}
$('export-md').onclick = () => report && download('tieout-report.md', 'text/markdown', toMarkdown(report, decisions, { sources: [...sources.keys()] }));
$('export-json').onclick = () => report && download('tieout-report.json', 'application/json', JSON.stringify({ ...report, decisions }, null, 2));
