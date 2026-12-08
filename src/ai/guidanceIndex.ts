/**
 * Local Supporting Guidance Document Indexer & BM25 Retriever (Section 7).
 *
 * Indexes companion reference PDFs (e.g., official government guidance booklets)
 * into section-tagged page chunks and retrieves the most relevant excerpts locally
 * with exact document name, page number, and section heading citations.
 */
import type { GuidanceChunk, GuidanceDocument } from '../types';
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
 * Splits a page's text into logical section chunks, detecting headings like
 * "Section 1: ...", "Part A — ...", or numbered headings.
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

    // Split around Section / Part headings while preserving them
    const segments = normalized.split(/(?=(?:^|\n|\s)(?:Section|Part|Chapter)\s+[0-9A-Z]+[:.\s-])/gi);

    for (const rawSeg of segments) {
      const seg = rawSeg.trim();
      if (!seg) continue;

      const headingMatch = seg.match(/^((?:Section|Part|Chapter)\s+[0-9A-Z]+[^\n.]{0,70})/i);
      if (headingMatch) {
        activeHeading = headingMatch[1].trim();
      }

      // Break very long sections into ~850-character overlapping windows
      const maxLen = 850;
      if (seg.length <= maxLen) {
        chunks.push({
          id: makeId('gchk'),
          docId,
          docName,
          pageNumber: page.pageNumber,
          sectionHeading: activeHeading,
          text: seg,
        });
      } else {
        for (let start = 0; start < seg.length; start += 700) {
          const slice = seg.slice(start, start + maxLen).trim();
          if (slice.length > 20) {
            chunks.push({
              id: makeId('gchk'),
              docId,
              docName,
              pageNumber: page.pageNumber,
              sectionHeading: activeHeading,
              text: slice,
            });
          }
        }
      }
    }
  }

  return chunks;
}

export function createGuidanceDocumentFromPages(
  name: string,
  pages: Array<{ pageNumber: number; text: string }>
): GuidanceDocument {
  const id = makeId('gdoc');
  return {
    id,
    name,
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

  // Document frequency per term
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
