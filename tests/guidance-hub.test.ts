import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  createSamplePoaGuidanceDoc,
  importGuidanceFromDocxBytes,
  importGuidanceFromHtml,
  importGuidanceFromPlainText,
} from '../src/guidance/importers';
import { matchGuidanceForField, searchGuidanceChunks } from '../src/guidance/matcher';
import { extractQuestionIdentifiers } from '../src/ai/guidanceIndex';
import type { OverlayField } from '../src/types';

function makeTestField(label: string, extra: Partial<OverlayField> = {}): OverlayField {
  return {
    id: 'f1',
    pageIndex: 0,
    kind: 'text',
    rect: { x: 40, y: 40, width: 200, height: 24 },
    label,
    value: '',
    fontSize: 12,
    autoFit: true,
    fontFamily: 'helvetica',
    textAlign: 'left',
    color: '#000',
    source: 'geometry',
    category: 'general',
    ...extra,
  };
}

describe('Feature 2 — Connected Guidance Importers & Smart Field Matching', () => {
  it('parses local Word (.docx) archives preserving headings and paragraphs', () => {
    const wordXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Section 1: Applicant Identity</w:t></w:r></w:p>
          <w:p><w:r><w:t>1.2 Enter your date of birth in DDMMYYYY format.</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Section 4: Witness Rules</w:t></w:r></w:p>
          <w:p><w:r><w:t>Witnesses must be 18 or older &amp; sign in black ink.</w:t></w:r></w:p>
        </w:body>
      </w:document>`;

    const docxBytes = zipSync({ 'word/document.xml': strToU8(wordXml) });
    const doc = importGuidanceFromDocxBytes('Gov-How-To-Fill.docx', docxBytes);

    expect(doc.sourceFormat).toBe('docx');
    expect(doc.chunks.length).toBeGreaterThanOrEqual(2);
    const allText = doc.chunks.map((c) => c.text).join(' ');
    expect(allText).toContain('18 or older & sign in black ink');
  });

  it('safely strips scripts and styles when importing HTML guidance pages', () => {
    const html = `<!doctype html><html><head><style>body{color:red}</style><script>alert("xss")</script></head>
      <body><main><h2>Section 2: Choosing Attorneys</h2><p>Tick only one option in Section 2.</p></main></body></html>`;

    const doc = importGuidanceFromHtml('gov-help.html', html);
    expect(doc.sourceFormat).toBe('html');
    const joined = doc.chunks.map((c) => c.text).join(' ');
    expect(joined).toContain('Tick only one option');
    expect(joined).not.toContain('alert("xss")');
    expect(joined).not.toContain('color:red');
  });

  it('extracts structured question/section IDs and auto-matches fields offline', () => {
    expect(extractQuestionIdentifiers('1.2 Date of birth (DDMMYYYY)')).toContain('1.2');
    expect(extractQuestionIdentifiers('Section 4: Donor signature')).toContain('section 4');

    const guide = createSamplePoaGuidanceDoc();
    const dobField = makeTestField('1.2 Date of birth (DDMMYYYY)', { kind: 'comb', category: 'date' });
    const matches = matchGuidanceForField(dobField, [guide], 2);

    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].matchReason).toMatch(/1\.2/);
    expect(matches[0].chunk.text).toContain('14051952');

    // Manual pinning always takes top priority
    const witnessChunk = guide.chunks.find((c) => c.text.includes('independent witness'));
    expect(witnessChunk).toBeDefined();
    const pinnedMatches = matchGuidanceForField(
      makeTestField('Custom Box', { linkedGuidanceChunkIds: [witnessChunk!.id] }),
      [guide],
      2
    );
    expect(pinnedMatches[0].pinned).toBe(true);
    expect(pinnedMatches[0].chunk.id).toBe(witnessChunk!.id);
  });

  it('parses Markdown guidance and searches across connected documents', () => {
    const md = importGuidanceFromPlainText(
      'notes.md',
      '# Part A: Eligibility\nApplicants must be aged 18 or over.\n## Part B: Postcode\nUse uppercase letters.',
      'md'
    );
    expect(md.sourceFormat).toBe('md');
    const hits = searchGuidanceChunks('uppercase', [md], 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].text).toContain('uppercase');
  });
});
