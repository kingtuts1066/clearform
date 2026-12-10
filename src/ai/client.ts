/**
 * Provider-Agnostic Local AI Assistant Client (Section 6).
 * Works with Ollama, LM Studio, llama.cpp, WiCi Infer, and any OpenAI-compatible server.
 */
import { platform } from '../platform/adapter';
import { BUILTIN_BROWSER_MODELS, browserLlm } from './browserLlmClient';
import type {
  AiExplanationResult,
  AiSettings,
  GuidanceDocument,
  OverlayField,
  PageTextData,
  ValidationIssue,
} from '../types';
import { retrieveRelevantGuidance } from './guidanceIndex';
import {
  HARDENED_SYSTEM_PROMPT,
  computePromptCharBudget,
  wrapUntrustedDocumentData,
  wrapUntrustedGuidanceData,
} from './sanitizer';

function tryParseJsonBlock<T>(raw: string): T | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
  } catch {
    return null;
  }
}

export function isBuiltInBrowserAi(ai: AiSettings): boolean {
  return ai.providerPreset === 'browser-builtin';
}

export async function discoverModels(ai: AiSettings): Promise<string[]> {
  if (isBuiltInBrowserAi(ai)) {
    return BUILTIN_BROWSER_MODELS.map((m) => m.id);
  }
  try {
    return await platform.aiListModels(ai.baseUrl, ai.apiKey, ai.allowExternalEndpoint);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/failed to fetch/i.test(msg) && !platform.isDesktop()) {
      throw new Error(
        'Could not reach your local AI server from the browser (usually blocked by Ollama CORS). Switch to "Built-In Browser AI" above for zero-setup AI, or enable CORS in Ollama / LM Studio.'
      );
    }
    throw err;
  }
}

export async function runConfiguredAiChat(
  ai: AiSettings,
  params: {
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    maxTokens?: number;
  }
): Promise<{ content: string; model: string; isLocal: boolean }> {
  if (isBuiltInBrowserAi(ai)) {
    return browserLlm.chatCompletion({
      modelId: ai.browserModelId || BUILTIN_BROWSER_MODELS[0].id,
      messages: params.messages,
      temperature: params.temperature ?? 0.2,
      maxTokens: params.maxTokens ?? 420,
    });
  }

  try {
    return await platform.aiChatCompletion({
      baseUrl: ai.baseUrl,
      model: ai.model,
      apiKey: ai.apiKey,
      allowExternal: ai.allowExternalEndpoint,
      temperature: params.temperature ?? 0.2,
      maxTokens: params.maxTokens,
      messages: params.messages,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/failed to fetch/i.test(msg) && !platform.isDesktop()) {
      throw new Error(
        'Browser could not connect to your local AI server (CORS blocked or server stopped). Open Settings → Local AI and choose "Built-In Browser AI" for zero-setup AI, or allow https://clear-form.uk in Ollama/LM Studio.'
      );
    }
    throw err;
  }
}

/**
 * Asks the configured local AI to explain a specific form field in plain language,
 * separating Official Guidance citations from AI Interpretation.
 */
export async function explainFieldWithAi(params: {
  ai: AiSettings;
  field: OverlayField;
  pageText?: PageTextData;
  guidanceDocs: GuidanceDocument[];
  targetLanguage?: string;
}): Promise<AiExplanationResult> {
  const { ai, field, pageText, guidanceDocs, targetLanguage } = params;
  const charBudget = computePromptCharBudget(ai.contextLength);
  const guidanceHits = retrieveRelevantGuidance(
    `${field.label} ${field.questionText ?? ''} ${field.category}`,
    guidanceDocs,
    3
  );

  const guidanceBlock =
    guidanceHits.length > 0
      ? guidanceHits
          .map((h) =>
            wrapUntrustedGuidanceData(
              h.chunk.docName,
              h.chunk.pageNumber,
              h.chunk.sectionHeading,
              h.chunk.text,
              Math.floor(charBudget * 0.22)
            )
          )
          .join('\n')
      : 'No official supporting guidance documents are currently loaded.';

  const pageBlock = pageText?.fullText
    ? wrapUntrustedDocumentData(
        `Page ${field.pageIndex + 1}`,
        pageText.fullText,
        Math.floor(charBudget * 0.35)
      )
    : 'No surrounding page text available.';

  const langInstruction =
    targetLanguage && targetLanguage !== 'en'
      ? `Write your explanation in language code "${targetLanguage}" in simple, clear terms.`
      : 'Write in simple, plain English.';

  const userPrompt = `Explain the following form field to help the user understand what to write.
Field label: "${field.label}"
Field type: ${field.kind} (category: ${field.category})
${field.combCount ? `Number of individual character boxes: ${field.combCount}` : ''}
${field.dateFormat ? `Expected date format: ${field.dateFormat}` : ''}
${langInstruction}

Surrounding form page context:
${pageBlock}

Supporting guidance excerpts:
${guidanceBlock}

Respond ONLY as valid JSON with this exact shape:
{
  "plainLanguageExplanation": "Short, clear explanation of what this question asks",
  "requiredInformation": "Exact personal information the user needs to provide",
  "formattingSuggestion": "How to format the answer (e.g., DD/MM/YYYY, uppercase, one letter per box)",
  "exampleAnswer": "Clearly fictional example (e.g., Jane Example, 14/05/1952) — never imply this is the user's real info",
  "aiInterpretationNote": "Clarify which part is your plain-language interpretation vs. official guidance"
}`;

  const res = await runConfiguredAiChat(ai, {
    temperature: 0.15,
    maxTokens: isBuiltInBrowserAi(ai) ? 420 : 700,
    messages: [
      { role: 'system', content: HARDENED_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
  });

  const parsed = tryParseJsonBlock<{
    plainLanguageExplanation?: string;
    requiredInformation?: string;
    formattingSuggestion?: string;
    exampleAnswer?: string;
    aiInterpretationNote?: string;
  }>(res.content);

  return {
    fieldId: field.id,
    plainLanguageExplanation:
      parsed?.plainLanguageExplanation?.trim() ||
      res.content.trim() ||
      'Unable to parse structured explanation from the model.',
    requiredInformation:
      parsed?.requiredInformation?.trim() || 'Check the label next to this box on the form.',
    formattingSuggestion:
      parsed?.formattingSuggestion?.trim() ||
      field.helperHint ||
      'Write clearly inside the box.',
    exampleAnswer: parsed?.exampleAnswer?.trim() || '',
    officialGuidanceQuotes: guidanceHits.map((h) => ({
      docName: h.chunk.docName,
      pageNumber: h.chunk.pageNumber,
      sectionHeading: h.chunk.sectionHeading,
      quote: h.chunk.text,
    })),
    aiInterpretationNote:
      parsed?.aiInterpretationNote?.trim() ||
      'This explanation is generated by your configured AI model as a helpful guide — not legal advice.',
    rawText: res.content,
    model: res.model,
    isLocal: res.isLocal,
  };
}

/**
 * Answers a user's question about the loaded form and supporting guidance documents.
 */
export async function askDocumentQuestionWithAi(params: {
  ai: AiSettings;
  question: string;
  pageText?: PageTextData;
  guidanceDocs: GuidanceDocument[];
  activeField?: OverlayField;
}): Promise<{
  answer: string;
  citations: Array<{ docName: string; pageNumber: number; sectionHeading: string; quote: string }>;
  model: string;
  isLocal: boolean;
}> {
  const { ai, question, pageText, guidanceDocs, activeField } = params;
  const charBudget = computePromptCharBudget(ai.contextLength);
  const hits = retrieveRelevantGuidance(
    `${question} ${activeField?.label ?? ''}`,
    guidanceDocs,
    4
  );

  const guidanceBlock =
    hits.length > 0
      ? hits
          .map((h) =>
            wrapUntrustedGuidanceData(
              h.chunk.docName,
              h.chunk.pageNumber,
              h.chunk.sectionHeading,
              h.chunk.text,
              Math.floor(charBudget * 0.2)
            )
          )
          .join('\n')
      : 'None loaded.';

  const pageBlock = pageText?.fullText
    ? wrapUntrustedDocumentData(
        `Current Page ${(pageText.pageIndex ?? 0) + 1}`,
        pageText.fullText,
        Math.floor(charBudget * 0.3)
      )
    : 'None available.';

  const res = await runConfiguredAiChat(ai, {
    temperature: 0.2,
    maxTokens: isBuiltInBrowserAi(ai) ? 420 : 750,
    messages: [
      { role: 'system', content: HARDENED_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `User question: ${question}
${activeField ? `Selected field: "${activeField.label}" (type: ${activeField.kind})` : ''}

Current page text:
${pageBlock}

Supporting official guidance excerpts:
${guidanceBlock}

Answer in clear, accessible language. Clearly state what comes directly from Official Guidance (with document name, page, and section) versus your own AI Interpretation. Do not give legal advice or fabricate personal details.`,
      },
    ],
  });

  return {
    answer: res.content.trim(),
    citations: hits.map((h) => ({
      docName: h.chunk.docName,
      pageNumber: h.chunk.pageNumber,
      sectionHeading: h.chunk.sectionHeading,
      quote: h.chunk.text,
    })),
    model: res.model,
    isLocal: res.isLocal,
  };
}

/**
 * Optional AI consistency review across entered answers (Section 13).
 * Always tagged `source: 'ai'` and clearly distinguished from deterministic checks.
 */
export async function runAiConsistencyReview(params: {
  ai: AiSettings;
  overlays: OverlayField[];
}): Promise<ValidationIssue[]> {
  const { ai, overlays } = params;
  const summaryLines = overlays
    .filter((o) => o.kind !== 'signature_marker')
    .map(
      (o) =>
        `[id=${o.id} | page=${o.pageIndex + 1} | label="${o.label}" | kind=${o.kind}] = ${
          o.kind === 'checkbox' ? (o.checked ? 'CHECKED' : 'UNCHECKED') : JSON.stringify(o.value)
        }`
    )
    .join('\n');

  if (!summaryLines.trim()) return [];

  const res = await runConfiguredAiChat(ai, {
    temperature: 0.1,
    maxTokens: isBuiltInBrowserAi(ai) ? 420 : 650,
    messages: [
      { role: 'system', content: HARDENED_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Review the user's entered form answers for possible inconsistencies, contradictions, or formatting mistakes (for example, contradictory checkboxes ticked together, mismatched names or dates across pages). Never invent facts and never claim legal validity.

${wrapUntrustedDocumentData('Entered Form Fields', summaryLines, 4500)}

Respond ONLY as valid JSON:
{
  "suggestions": [
    { "fieldId": "optional id", "pageIndex": 0, "title": "Short heading", "detail": "Plain-language explanation of what to double-check" }
  ]
}`,
      },
    ],
  });

  const parsed = tryParseJsonBlock<{
    suggestions?: Array<{
      fieldId?: string;
      pageIndex?: number;
      title?: string;
      detail?: string;
    }>;
  }>(res.content);

  return (parsed?.suggestions ?? []).map((s, idx) => ({
    id: `ai_rev_${idx}`,
    severity: 'info',
    source: 'ai',
    category: 'inconsistency',
    pageIndex: typeof s.pageIndex === 'number' ? Math.max(0, s.pageIndex) : 0,
    fieldId: s.fieldId,
    title: s.title || 'AI Consistency Suggestion',
    detail: `${s.detail || ''} (AI suggestion — verify independently; not legal advice.)`,
  }));
}
