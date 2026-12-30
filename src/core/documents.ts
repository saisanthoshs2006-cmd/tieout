import { strFromU8, unzipSync } from 'fflate';
import { normalise } from './text.js';
import type { Passage, SourceDoc } from './types.js';

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const SUPPORTED = ['.txt', '.md', '.pdf', '.docx'];

export class DocumentError extends Error {}

/** Minimal subset of pdf.js so the browser and Node builds can each supply their own. */
export interface PdfLib {
  getDocument(src: { data: Uint8Array; useSystemFonts?: boolean }): { promise: Promise<any> };
}

function build(name: string, blocks: { text: string; page?: number }[]): SourceDoc {
  const passages: Passage[] = [];
  const perPage = new Map<number, number>();
  for (const block of blocks) {
    const text = normalise(block.text);
    if (!text) continue;
    const key = block.page ?? 0;
    const n = (perPage.get(key) ?? 0) + 1;
    perPage.set(key, n);
    passages.push({
      id: `${name}#${passages.length + 1}`,
      doc: name,
      locator: block.page ? `page ${block.page}` : `paragraph ${n}`,
      text,
    });
  }
  if (!passages.length) throw new DocumentError(`${name}: no readable text. Scanned PDFs need OCR first.`);
  return { name, passages };
}

/** Two files can share a name; keep both rather than letting one replace the other. */
export function uniqueName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.');
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
  return out;
}

export function fromText(name: string, text: string): SourceDoc {
  return build(name, text.split(/\r?\n\s*\r?\n/).map((t) => ({ text: t })));
}

function fromDocx(name: string, data: Uint8Array): SourceDoc {
  let xml: string;
  try {
    const files = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' && f.originalSize < 4 * MAX_FILE_BYTES });
    xml = strFromU8(files['word/document.xml']!);
  } catch {
    throw new DocumentError(`${name}: not a valid .docx file.`);
  }
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const paragraphs = xml.split('</w:p>').map((p) =>
    [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br)\/>/g)]
      .map((m) => m[1] ?? ' ')
      .join('')
      .replace(/&(#x?[0-9a-f]+|\w+);/gi, (s, e: string) =>
        e.startsWith('#') ? String.fromCodePoint(Number(e[1] === 'x' ? `0${e.slice(1)}` : e.slice(1))) : (entities[e] ?? s)),
  );
  return build(name, paragraphs.map((text) => ({ text })));
}

async function fromPdf(name: string, data: Uint8Array, pdf: PdfLib): Promise<SourceDoc> {
  let doc: any;
  try {
    // pdf.js takes ownership of the buffer, so hand it a copy.
    doc = await pdf.getDocument({ data: data.slice(), useSystemFonts: true }).promise;
  } catch (e) {
    const locked = (e as Error).name === 'PasswordException';
    throw new DocumentError(`${name}: ${locked ? 'is password protected.' : 'could not be read as a PDF.'}`);
  }
  const blocks: { text: string; page: number }[] = [];
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent();
    // One passage per page: PDF files carry no reliable paragraph structure.
    const text = content.items.map((i: any) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('');
    blocks.push({ text, page });
  }
  return build(name, blocks);
}

export async function loadDocument(name: string, data: Uint8Array, pdf: () => Promise<PdfLib>): Promise<SourceDoc> {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
  if (!SUPPORTED.includes(ext)) throw new DocumentError(`${name}: unsupported type. Use ${SUPPORTED.join(', ')}.`);
  if (!data.length) throw new DocumentError(`${name}: file is empty.`);
  if (data.length > MAX_FILE_BYTES) throw new DocumentError(`${name}: larger than 20 MB.`);
  if (ext === '.pdf') return fromPdf(name, data, await pdf());
  if (ext === '.docx') return fromDocx(name, data);
  return fromText(name, new TextDecoder().decode(data));
}
