/**
 * Multi-Format Local Importer for Accompanying Government / Legal Guidance Documents.
 *
 * Supports 100% local parsing (zero cloud uploads) for:
 *  - PDF (.pdf) — with automatic local Tesseract OCR fallback for scanned booklets
 *  - Word (.docx) — local ZIP + word/document.xml parser via fflate
 *  - HTML (.html / .htm) — safely strips scripts/styles and preserves headings
 *  - Plain Text & Markdown (.txt / .md)
 */
import { unzipSync, strFromU8 } from 'fflate';
import type { GuidanceDocument } from '../types';
import { createGuidanceDocumentFromPages } from '../ai/guidanceIndex';
import { extractPageText, loadPdfDocument } from '../pdf/renderer';
import { pageLikelyNeedsOcr, runLocalOcrOnPage } from '../detection/ocr';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/**
 * Parses a Word .docx binary locally by extracting word/document.xml
 * and preserving Heading styles and paragraph breaks.
 */
export function importGuidanceFromDocxBytes(name: string, bytes: Uint8Array): GuidanceDocument {
  let archive: Record<string, Uint8Array>;
  try {
    archive = unzipSync(bytes);
  } catch {
    throw new Error(`"${name}" is not a valid Word (.docx) archive.`);
  }

  const docXmlBytes = archive['word/document.xml'];
  if (!docXmlBytes) {
    throw new Error(`"${name}" does not contain word/document.xml.`);
  }

  const xml = strFromU8(docXmlBytes);
  const paragraphs: string[] = [];

  // Iterate over each <w:p ...>...</w:p> paragraph element
  const pMatches = xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi);
  for (const match of pMatches) {
    const inner = match[1];
    const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|Title)[^"]*"/i.test(inner);
    const runs: string[] = [];
    for (const tMatch of inner.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)) {
      runs.push(decodeXmlEntities(tMatch[1]));
    }
    const line = runs.join('').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    paragraphs.push(isHeading ? `## ${line}` : line);
  }

  if (paragraphs.length === 0) {
    throw new Error(`No readable text was found inside "${name}".`);
  }

  // Group paragraphs into logical ~2500-char pages for clear page/section references
  const pages: Array<{ pageNumber: number; text: string }> = [];
  let buffer = '';
  let pageNumber = 1;
  for (const para of paragraphs) {
    if (buffer.length + para.length > 2500 && buffer.length > 0) {
      pages.push({ pageNumber, text: buffer.trim() });
      pageNumber++;
      buffer = '';
    }
    buffer += (buffer ? '\n' : '') + para;
  }
  if (buffer.trim()) {
    pages.push({ pageNumber, text: buffer.trim() });
  }

  return createGuidanceDocumentFromPages(name, pages, 'docx');
}

/**
 * Safely parses a saved HTML guidance page, stripping scripts, styles, and navigation chrome.
 */
export function importGuidanceFromHtml(name: string, htmlText: string): GuidanceDocument {
  // Strip executable and non-content tags before any DOM parsing
  const stripped = htmlText
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');

  const lines: string[] = [];
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(stripped, 'text/html');
    const root = doc.querySelector('main, article, [role="main"]') ?? doc.body;
    const elements = root.querySelectorAll('h1, h2, h3, h4, p, li, dt, dd');
    elements.forEach((el) => {
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!txt) return;
      if (/^H[1-4]$/.test(el.tagName)) {
        lines.push(`## ${txt}`);
      } else {
        lines.push(txt);
      }
    });
  }

  const combined =
    lines.length > 0
      ? lines.join('\n')
      : decodeXmlEntities(stripped.replace(/<[^>]+>/g, '\n')).replace(/\n{2,}/g, '\n').trim();

  if (!combined) {
    throw new Error(`No readable guidance text found in "${name}".`);
  }

  return createGuidanceDocumentFromPages(name, [{ pageNumber: 1, text: combined }], 'html');
}

/**
 * Parses Plain Text (.txt) or Markdown (.md) guidance notes.
 */
export function importGuidanceFromPlainText(
  name: string,
  text: string,
  format: 'txt' | 'md' = 'txt'
): GuidanceDocument {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) {
    throw new Error(`"${name}" appears to be empty.`);
  }
  return createGuidanceDocumentFromPages(name, [{ pageNumber: 1, text: clean }], format);
}

/**
 * Parses a PDF guidance booklet locally with optional automatic Tesseract OCR for scanned pages.
 */
export async function importGuidanceFromPdfBytes(
  name: string,
  bytes: Uint8Array,
  options: { enableOcrFallback?: boolean; onStatus?: (msg: string) => void } = {}
): Promise<GuidanceDocument> {
  const handle = await loadPdfDocument(bytes);
  const pages: Array<{ pageNumber: number; text: string }> = [];
  try {
    for (let i = 0; i < handle.pageCount; i++) {
      options.onStatus?.(`Indexing guidance PDF page ${i + 1} of ${handle.pageCount}…`);
      let pageData = await extractPageText(handle.proxy, i, handle.geometries[i]);
      if (options.enableOcrFallback && pageLikelyNeedsOcr(pageData)) {
        options.onStatus?.(`Running local OCR on scanned guidance page ${i + 1}…`);
        pageData = await runLocalOcrOnPage(handle.proxy, i, handle.geometries[i], 'eng');
      }
      pages.push({ pageNumber: i + 1, text: pageData.fullText });
    }
  } finally {
    await handle.destroy();
  }
  return createGuidanceDocumentFromPages(name, pages, 'pdf');
}

/**
 * Unified local importer for any supported guidance file (.pdf, .docx, .html, .htm, .txt, .md).
 */
export async function importGuidanceFile(
  file: File,
  options: { enableOcrFallback?: boolean; onStatus?: (msg: string) => void } = {}
): Promise<GuidanceDocument> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return importGuidanceFromPdfBytes(file.name, bytes, options);
  }
  if (ext === 'docx') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return importGuidanceFromDocxBytes(file.name, bytes);
  }
  if (ext === 'html' || ext === 'htm') {
    return importGuidanceFromHtml(file.name, await file.text());
  }
  if (ext === 'md' || ext === 'markdown') {
    return importGuidanceFromPlainText(file.name, await file.text(), 'md');
  }
  if (ext === 'txt') {
    return importGuidanceFromPlainText(file.name, await file.text(), 'txt');
  }
  throw new Error(
    `Unsupported guidance format ".${ext}". Supported formats: PDF, Word (.docx), HTML, Markdown (.md), and Text (.txt).`
  );
}

/**
 * Built-in synthetic official-style guidance booklet matching ClearForm's Practice POA Form,
 * allowing users to immediately playtest Connected Documentation offline.
 */
export function createSamplePoaGuidanceDoc(): GuidanceDocument {
  return createGuidanceDocumentFromPages(
    'How-to-Fill-In-Practice-POA-Guide.txt',
    [
      {
        pageNumber: 1,
        text: `Section 1: The Donor (the person making the Power of Attorney)
1.1 Full legal name of donor
Write your full legal name exactly as it appears on official identification such as your passport or driving licence. Do not use nicknames or initials.

1.2 Date of birth (DDMMYYYY)
Enter one digit in each box: two digits for the day, two digits for the month, and four digits for the year. For example, 14 May 1952 is entered as 14051952.

1.3 Current residential address
Provide your permanent home address including house number or name, street, town or city, and county. Do not use a PO Box address.

1.4 Postcode
Write your UK postcode in capital letters, one character per box. Leave unused boxes at the end blank.

Section 2: When can your attorneys make decisions?
You must tick ONLY ONE of the two boxes in Section 2.
- Tick "As soon as the LPA is registered (with my consent)" if you want your attorneys to be able to help with practical tasks like banking while you still have mental capacity, always with your permission.
- Tick "Only when I do not have mental capacity" if you want your attorneys to act strictly after a medical or legal assessment shows you can no longer make decisions yourself.`,
      },
      {
        pageNumber: 2,
        text: `Section 3: Preferences and instructions (optional)
You can leave Section 3 blank if you do not have specific wishes.
- Preferences are wishes you would like your attorneys to keep in mind (for example, preferring ethical investments or keeping a pet at home).
- Instructions are strict rules your attorneys must legally follow. Keep instructions clear and avoid wording that contradicts the rest of the form.

Section 4: Donor signature and witness declaration
IMPORTANT — Physical ink signatures only:
- All signatures in Section 4 must be written by hand in black ink on the printed paper form. Typed, stamped, or pasted signatures will cause the form to be rejected.
- Sign and date in the correct order: the Donor signs Section 4 first, in the physical presence of an independent witness aged 18 or over.
- The witness must NOT be one of the attorneys named in the document, and must sign and print their details immediately after watching the donor sign.`,
      },
    ],
    'txt'
  );
}
