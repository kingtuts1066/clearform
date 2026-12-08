/**
 * Offline Field-to-Guidance Matcher (Feature 2).
 *
 * Automatically connects each form field to its most relevant accompanying instructions
 * by combining:
 *  1. User-pinned guidance chunks (explicit manual links)
 *  2. Exact question / section ID matches ("1.2", "Section 2", "Part A")
 *  3. Local BM25 keyword relevance
 *
 * Runs 100% offline with zero AI required.
 */
import type { GuidanceChunk, GuidanceDocument, OverlayField } from '../types';
import { extractQuestionIdentifiers, retrieveRelevantGuidance } from '../ai/guidanceIndex';

export interface MatchedGuidanceItem {
  chunk: GuidanceChunk;
  score: number;
  pinned: boolean;
  matchReason: string;
}

export function matchGuidanceForField(
  field: OverlayField | undefined,
  docs: GuidanceDocument[],
  limit = 3
): MatchedGuidanceItem[] {
  if (!field || docs.length === 0) return [];

  const allChunks = docs.flatMap((d) => d.chunks);
  if (allChunks.length === 0) return [];

  const chunkById = new Map<string, GuidanceChunk>(allChunks.map((c) => [c.id, c]));
  const results = new Map<string, MatchedGuidanceItem>();

  // 1. Manually pinned chunks always appear first
  for (const pinnedId of field.linkedGuidanceChunkIds ?? []) {
    const chunk = chunkById.get(pinnedId);
    if (chunk) {
      results.set(chunk.id, {
        chunk,
        score: 1000,
        pinned: true,
        matchReason: 'Pinned to this field',
      });
    }
  }

  // 2. Exact structural question / section ID matches (e.g., "1.2", "section 4")
  const fieldIds = extractQuestionIdentifiers(`${field.label} ${field.questionText ?? ''}`);
  if (fieldIds.length > 0) {
    for (const chunk of allChunks) {
      const chunkIds =
        chunk.questionIds && chunk.questionIds.length > 0
          ? chunk.questionIds
          : extractQuestionIdentifiers(`${chunk.sectionHeading} ${chunk.text}`);

      const matchedIds = fieldIds.filter((id) => chunkIds.includes(id));
      if (matchedIds.length > 0) {
        const headingLower = chunk.sectionHeading.toLowerCase();
        const headingBoost = matchedIds.some((id) => headingLower.includes(id)) ? 45 : 20;
        const score = 100 + matchedIds.length * 30 + headingBoost;
        const existing = results.get(chunk.id);
        if (!existing || (!existing.pinned && score > existing.score)) {
          results.set(chunk.id, {
            chunk,
            score,
            pinned: false,
            matchReason: `Matches ${matchedIds[0].toUpperCase()}`,
          });
        }
      }
    }
  }

  // 3. Local BM25 keyword retrieval
  const bm25Hits = retrieveRelevantGuidance(
    `${field.label} ${field.questionText ?? ''} ${field.category}`,
    docs,
    limit + 3
  );

  for (const hit of bm25Hits) {
    const existing = results.get(hit.chunk.id);
    if (existing) {
      // Boost exact ID match slightly with BM25 lexical relevance
      if (!existing.pinned) {
        existing.score += hit.score;
      }
    } else {
      results.set(hit.chunk.id, {
        chunk: hit.chunk,
        score: hit.score,
        pinned: false,
        matchReason: 'Related guidance',
      });
    }
  }

  return Array.from(results.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Full-text search across all connected guidance documents for the Documentation Reader.
 */
export function searchGuidanceChunks(
  query: string,
  docs: GuidanceDocument[],
  limit = 15
): GuidanceChunk[] {
  const q = query.trim();
  if (!q) return docs.flatMap((d) => d.chunks).slice(0, limit);

  const lower = q.toLowerCase();
  const direct = docs
    .flatMap((d) => d.chunks)
    .filter(
      (c) =>
        c.sectionHeading.toLowerCase().includes(lower) ||
        c.text.toLowerCase().includes(lower) ||
        c.docName.toLowerCase().includes(lower)
    );

  const bm25 = retrieveRelevantGuidance(q, docs, limit).map((h) => h.chunk);
  const seen = new Set<string>();
  const merged: GuidanceChunk[] = [];
  for (const c of [...direct, ...bm25]) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      merged.push(c);
    }
  }
  return merged.slice(0, limit);
}
