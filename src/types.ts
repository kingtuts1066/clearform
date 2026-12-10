/**
 * Core domain types for ClearForm — AI-Assisted Accessible PDF Reader & Overwriter.
 */

export type OverlayKind =
  | 'text'
  | 'multiline'
  | 'comb'
  | 'checkbox'
  | 'date'
  | 'signature_marker';

export type CheckboxStyle = 'check' | 'cross' | 'dot';
export type TextAlignment = 'left' | 'center' | 'right';
export type FontFamilyId = 'helvetica' | 'times' | 'courier';
export type FieldSource = 'manual' | 'acroform' | 'geometry' | 'ocr' | 'ai';

export type FieldSemanticCategory =
  | 'name'
  | 'date'
  | 'address'
  | 'postcode'
  | 'phone'
  | 'email'
  | 'checkbox'
  | 'signature'
  | 'witness'
  | 'table_cell'
  | 'general';

export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PageRotation = 0 | 90 | 180 | 270;

export interface PageGeometry {
  pageIndex: number; // 0-based
  mediaBox: PageBox;
  cropBox: PageBox;
  rotation: PageRotation;
  /** Visual upright width in PDF points after applying rotation */
  visualWidth: number;
  /** Visual upright height in PDF points after applying rotation */
  visualHeight: number;
}

/**
 * Overlay rectangle in Visual Page Points (1 pt = 1/72 inch),
 * measured from top-left of the visually upright CropBox.
 * Completely independent of screen DPI, window size, or zoom level.
 */
export interface VisualRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayField {
  id: string;
  pageIndex: number; // 0-based
  kind: OverlayKind;
  rect: VisualRect;
  label: string;
  questionText?: string;
  value: string;
  checked?: boolean;
  checkboxStyle?: CheckboxStyle;
  /** For 'comb' fields (individual character boxes, e.g., DDMMYYYY or postcode) */
  combCount?: number;
  /** Expected date format for 'date' fields */
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD' | 'DDMMYYYY';
  fontSize: number;
  autoFit: boolean;
  fontFamily: FontFamilyId;
  textAlign: TextAlignment;
  color: string;
  required?: boolean;
  source: FieldSource;
  category: FieldSemanticCategory;
  confidence?: number;
  /** Original AcroForm field name if extracted from an interactive PDF */
  acroFieldName?: string;
  /** User-facing guidance or plain-language hint */
  helperHint?: string;
  /** Manually pinned guidance chunk IDs for this field */
  linkedGuidanceChunkIds?: string[];
  locked?: boolean;
  /** For multilingual workflow: original text in user's preferred language */
  sourceLanguageDraft?: string;
}

export interface DocumentTextItem {
  str: string;
  rect: VisualRect;
  fontSize: number;
}

export interface PageTextData {
  pageIndex: number;
  fullText: string;
  items: DocumentTextItem[];
  source: 'pdf' | 'ocr';
}

export type GuidanceSourceFormat = 'pdf' | 'docx' | 'html' | 'txt' | 'md';

export interface GuidanceChunk {
  id: string;
  docId: string;
  docName: string;
  pageNumber: number; // 1-based
  sectionHeading: string;
  /** Structured section/question identifiers detected in this chunk (e.g. "section 1", "1.2", "part a") */
  questionIds?: string[];
  text: string;
}

export interface GuidanceDocument {
  id: string;
  name: string;
  sourceFormat?: GuidanceSourceFormat;
  pageCount: number;
  addedAt: string;
  chunks: GuidanceChunk[];
}

export interface ProjectFile {
  schemaVersion: 1;
  projectId: string;
  documentName: string;
  documentSha256: string;
  pageCount: number;
  createdAt: string;
  updatedAt: string;
  overlays: OverlayField[];
  guidanceDocs: GuidanceDocument[];
  /** Per-page user view rotation override (display only, does not mutate original PDF) */
  viewRotations: Record<number, PageRotation>;
  notes?: string;
}

export type ThemeId = 'light' | 'dark' | 'high-contrast-light' | 'high-contrast-dark';

export interface AiSettings {
  enabled: boolean;
  providerPreset: 'browser-builtin' | 'ollama' | 'lmstudio' | 'llamacpp' | 'wici' | 'custom';
  baseUrl: string;
  model: string;
  /** Model ID used when providerPreset === 'browser-builtin' */
  browserModelId: string;
  contextLength: number;
  apiKey: string;
  allowExternalEndpoint: boolean;
}

export interface SpeechSettings {
  sttEngine: 'local-whisper-http' | 'local-whisper-cli' | 'browser-speech';
  whisperEndpointUrl: string;
  whisperModel: string;
  whisperCliPath: string;
  whisperModelPath: string;
  allowExternalWhisper: boolean;
  ttsEnabled: boolean;
  ttsRate: number; // 0.6 - 1.5
  ttsVoiceName: string;
  dictationLanguage: string; // e.g., 'en', 'es', 'fr', 'ar', 'zh', 'auto'
  documentLanguage: string; // e.g., 'en'
}

export interface AccessibilitySettings {
  theme: ThemeId;
  uiScale: number; // 1.0 to 2.0
  readableFont: 'system' | 'hyperlegible';
  largeTargets: boolean;
  confirmDestructive: boolean;
  tremorNudgeStepPt: number;
  reduceMotion: boolean;
  disclaimerAccepted: boolean;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  source: 'deterministic' | 'ai';
  category:
    | 'uncompleted'
    | 'overflow'
    | 'date_format'
    | 'comb_overflow'
    | 'signature_required'
    | 'witness_required'
    | 'inconsistency'
    | 'page_attention';
  pageIndex: number;
  fieldId?: string;
  title: string;
  detail: string;
}

export interface AiExplanationResult {
  fieldId?: string;
  plainLanguageExplanation: string;
  requiredInformation: string;
  formattingSuggestion: string;
  exampleAnswer: string;
  officialGuidanceQuotes: Array<{
    docName: string;
    pageNumber: number;
    sectionHeading: string;
    quote: string;
  }>;
  aiInterpretationNote: string;
  rawText: string;
  model: string;
  isLocal: boolean;
}
