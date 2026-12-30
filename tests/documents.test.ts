import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { loadDocument } from '../src/core/documents.js';
import { makePdf } from './pdf-fixture.js';

const pdf = async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as any;

describe('loadDocument', () => {
  it('reads DOCX paragraphs and decodes entities', async () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Research &amp; </w:t></w:r><w:r><w:t xml:space="preserve">development</w:t></w:r></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p></w:body></w:document>';
    const doc = await loadDocument('a.docx', zipSync({ 'word/document.xml': strToU8(xml) }), pdf);
    expect(doc.passages.map((p) => p.text)).toEqual(['Research & development', 'Second']);
  });
  it('reads PDF text and records the page', async () => {
    const doc = await loadDocument('a.pdf', makePdf(['First page text', 'Revenue was 42 percent']), pdf);
    expect(doc.passages[1]).toMatchObject({ locator: 'page 2', text: 'Revenue was 42 percent' });
  });
  it.each([
    ['x.exe', 'abc', /unsupported/],
    ['x.txt', '', /empty/],
    ['x.txt', '   \n ', /no readable text/],
    ['x.docx', 'not a zip', /valid \.docx/],
    ['x.pdf', 'not a pdf', /could not be read/],
  ])('explains why %s is rejected', async (name, body, message) => {
    await expect(loadDocument(name, strToU8(body), pdf)).rejects.toThrow(message);
  });
});
