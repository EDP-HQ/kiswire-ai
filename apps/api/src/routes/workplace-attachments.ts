import { basename, extname } from 'node:path';
import { PDFParse } from 'pdf-parse';
import * as XLSX from 'xlsx';
import { fromBuffer } from 'yauzl';

export const attachmentLimit = 4 * 1024 * 1024;
const textLimit = 3600;
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const ole = Buffer.from('d0cf11e0a1b11ae1', 'hex');

export class AttachmentError extends Error {
  constructor(readonly filename: string) { super('Unsupported, unreadable, or oversized attachment'); }
}

async function checkWorkbookArchive(buffer: Buffer) {
  await new Promise<void>((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      let bytes = 0;
      zip.once('error', reject);
      zip.once('end', resolve);
      zip.on('entry', entry => {
        bytes += entry.uncompressedSize;
        if (zip.entryCount > 512 || bytes > 24 * 1024 * 1024) {
          zip.close();
          reject(new Error('Workbook exceeds archive limits'));
        } else zip.readEntry();
      });
      zip.readEntry();
    });
  });
}

async function readWorkbook(buffer: Buffer, extension: string) {
  if (extension === '.xlsx') await checkWorkbookArchive(buffer);
  else if (!buffer.subarray(0, ole.length).equals(ole)) throw new Error('Invalid XLS file');
  const workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: 70, cellFormula: false, bookVBA: false });
  const excerpts: string[] = [];
  let length = 0;
  for (const name of workbook.SheetNames.slice(0, 5)) {
    const worksheet = workbook.Sheets[name];
    if (!worksheet?.['!ref']) continue;
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    range.e.c = Math.min(range.e.c, range.s.c + 19);
    range.e.r = Math.min(range.e.r, range.s.r + 69);
    const rows = XLSX.utils.sheet_to_json<string[]>(worksheet, { header: 1, raw: false, range, blankrows: false });
    const text = [`Sheet: ${name}`, ...rows.map(row => row.map(cell => String(cell ?? '').slice(0, 160)).join(' | '))].join('\n');
    excerpts.push(text.slice(0, Math.max(0, textLimit - length)));
    length += text.length;
    if (length >= textLimit) break;
  }
  return excerpts.join('\n').trim();
}

async function readPdf(buffer: Buffer) {
  if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error('Invalid PDF header');
  const parser = new PDFParse({ data: buffer, isEvalSupported: false, stopAtErrors: true });
  try {
    const result = await parser.getText({ first: 15 });
    return result.pages.map(page => page.text).join('\n').trim().slice(0, textLimit);
  } finally {
    await parser.destroy();
  }
}

export type ReadAttachment = { name: string; text: string } | { name: string; image: string };

export async function readAttachment(input: unknown): Promise<ReadAttachment> {
  const { name: suppliedName, data } = (input ?? {}) as { name?: unknown; data?: unknown };
  const name = typeof suppliedName === 'string'
    ? basename(suppliedName.replace(/\\/g, '/')).replace(/[\x00-\x1f]/g, '').slice(0, 160)
    : '';
  if (!name || typeof data !== 'string' || data.length > Math.ceil(attachmentLimit / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new AttachmentError(name);

  const buffer = Buffer.from(data, 'base64');
  if (!buffer.length || buffer.length > attachmentLimit) throw new AttachmentError(name);
  const extension = extname(name).toLowerCase();
  try {
    if (['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
      const image = buffer.subarray(0, png.length).equals(png) ||
        buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ||
        (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
      if (!image) throw new AttachmentError(name);
      return { name, image: data };
    }
    const text = extension === '.pdf' ? await readPdf(buffer) :
      extension === '.xls' || extension === '.xlsx' ? await readWorkbook(buffer, extension) : '';
    if (text) return { name, text };
  } catch { /* Return a filename and a generic error without exposing document contents. */ }
  throw new AttachmentError(name);
}
