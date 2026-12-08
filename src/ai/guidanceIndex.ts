/**
 * Local Supporting Guidance Document Indexer & BM25 Retriever (Section 7).
 *
 * Indexes companion reference documents (PDF, DOCX, HTML, TXT, Markdown)
 * into section-tagged page chunks with extracted question/section IDs and retrieves
 * the most relevant excerpts locally with exact document, page, and section citations.
 */
import type { GuidanceChunk, GuidanceDocument, GuidanceSourceFormat } from '../types';
import { makeId } from '../state/projectStore';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'you', 'are', 'can',
  'have', 'has', 'not', 'but', 'all', 'any', 'must', 'will', 'when', 'where', 'what',
  'into', 'about', 'only', 'also', 'may', 'should', 'they', 'their', 'them', 'been',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Extracts normalized structural form references like "1.2", "section 2", "part a",
 * "question 4", or "box 3b" from a field label or guidance section.
 */
export function extractQuestionIdentifiers(text: string): string[] {
  const found = new Set<string>();
  const lower = text.toLowerCase();

  // Dotted question numbers like 1.1, 2.3, 10.4 (avoid matching dates like 14.05.1952)
  for (const m of lower.matchAll(/(?:^|[\s(])(\d{1,2}\.\d{1,2})(?![.\d])/g)) {
    found.add(m[1]);
  }
  // Section / Part / Chapter / Question / Box numbers
  for (const m of lower.matchAll(/\b(section|part|chapter|question|q|box)\s*([0-9]+[a-z]?|[a-z])(?=\b|[:.)\s-])/g)) {
    const kind = m[1] === 'q' ? 'question' : m[1];
    found.add(`${kind} ${m[2]}`);
  }

  return Array.from(found);
}

/**
 * Splits a document's pages into logical section/question chunks, detecting headings
 * like "Section 1: ...", "1.2 Date of birth", "Part A — ...", or Markdown "# Heading".
 */
export function chunkGuidancePages(
  docId: string,
  docName: string,
  pages: Array<{ pageNumber: number; text: string }>
): GuidanceChunk[] {
  const chunks: GuidanceChunk[] = [];
  let activeHeading = 'General Guidance';

  for (const page of pages) {
    const normalized = page.text.replace(/\r\n/g, '\n').trim();
    if (!normalized) continue;

    // Split around Section / Part / Markdown / numbered sub-question headings
    const segments = normalized.split(
      /(?=(?:^|\n)(?:#{1,4}\s+|(?:Section|Part|Chapter|Question)\s+[0-9A-Z]+[:.\s-]|\d{1,2}\.\d{1,2}\s+))|(?=\s(?:Section|Part|Chapter)\s+[0-9A-Z]+[:.\s-])/gi
    );

    for (const rawSeg of segments) {
      const seg = rawSeg.trim();
      if (!seg) continue;

      const mdMatch = seg.match(/^#{1,4}\s+([^\n]{2,90})/);
      const headingMatch =
        mdMatch ??
        seg.match(/^((?:Section|Part|Chapter|Question)\s+[0-9A-Z]+[^\n.]{0,75})/i) ??
        seg.match(/^(\d{1,2}\.\d{1,2}\s+[^\n.]{2,70})/);

      if (headingMatch) {
        activeHeading = headingMatch[1].replace(/^#+\s*/, '').trim();
      }

      const maxLen = 850;
      const pushChunk = (body: string) => {
        const questionIds = extractQuestionIdentifiers(`${activeHeading} ${body}`);
        chunks.push({
          id: makeId('gchk'),
          docId,
          docName,
          pageNumber: page.pageNumber,
          sectionHeading: activeHeading,
          questionIds,
          text: body,
        });
      };

      if (seg.length <= maxLen) {
        pushChunk(seg);
      } else {
        for (let start = 0; start < seg.length; start += 700) {
          const slice = seg.slice(start, start + maxLen).trim();
          if (slice.length > 20) {
            pushChunk(slice);
          }
        }
      }
    }
  }

  return chunks;
}

export function createGuidanceDocumentFromPages(
  name: string,
  pages: Array<{ pageNumber: number; text: string }>,
  sourceFormat: GuidanceSourceFormat = 'pdf'
): GuidanceDocument {
  const id = makeId('gdoc');
  return {
    id,
    name,
    sourceFormat,
    pageCount: pages.length,
    addedAt: new Date().toISOString(),
    chunks: chunkGuidancePages(id, name, pages),
  };
}

export interface RetrievedGuidance {
  chunk: GuidanceChunk;
  score: number;
}

/**
 * Local BM25 retrieval across all loaded guidance documents.
 */
export function retrieveRelevantGuidance(
  query: string,
  docs: GuidanceDocument[],
  topK = 4
): RetrievedGuidance[] {
  const allChunks = docs.flatMap((d) => d.chunks);
  if (allChunks.length === 0) return [];

  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) return [];

  const N = allChunks.length;
  const chunkTokens = allChunks.map((c) => tokenize(`${c.sectionHeading} ${c.text}`));
  const avgLen =
    chunkTokens.reduce((acc, toks) => acc + toks.length, 0) / Math.max(1, N);

  const df = new Map<string, number>();
  for (const toks of chunkTokens) {
    const unique = new Set(toks);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const k1 = 1.5;
  const b = 0.75;
  const scored: RetrievedGuidance[] = [];

  for (let i = 0; i < allChunks.length; i++) {
    const toks = chunkTokens[i];
    if (toks.length === 0) continue;

    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);

    let score = 0;
    for (const qTerm of queryTerms) {
      const freq = tf.get(qTerm) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(qTerm) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + b * (toks.length / Math.max(1, avgLen)));
      score += idf * ((freq * (k1 + 1)) / denom);
    }

    if (score > 0) {
      scored.push({ chunk: allChunks[i], score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
