/**
 * Multilingual Accessibility Translation Engine (Section 9).
 *
 * Uses the user's configured local AI endpoint to:
 *  - Translate form questions & official instructions into the user's preferred language
 *  - Translate user answers into the document's required language WITH a back-translation
 *    so the user can review and explicitly approve before inserting into the PDF overlay.
 */
import { platform } from '../platform/adapter';
import { HARDENED_SYSTEM_PROMPT, wrapUntrustedDocumentData } from '../ai/sanitizer';
import type { AiSettings } from '../types';

export const SUPPORTED_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'pl', name: 'Polish (Polski)' },
  { code: 'pt', name: 'Portuguese (Português)' },
  { code: 'ro', name: 'Romanian (Română)' },
  { code: 'it', name: 'Italian (Italiano)' },
  { code: 'ar', name: 'Arabic (العربية)' },
  { code: 'ur', name: 'Urdu (اردو)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'bn', name: 'Bengali (বাংলা)' },
  { code: 'zh', name: 'Chinese (中文)' },
  { code: 'uk', name: 'Ukrainian (Українська)' },
  { code: 'cy', name: 'Welsh (Cymraeg)' },
];

export function languageNameForCode(code: string): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

export interface VerifiedTranslationResult {
  originalText: string;
  sourceLanguage: string;
  targetLanguage: string;
  translatedText: string;
  backTranslation: string;
  notes: string;
}

export async function translateTextForUser(params: {
  ai: AiSettings;
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
  contextLabel?: string;
}): Promise<VerifiedTranslationResult> {
  const { ai, text, sourceLanguage, targetLanguage, contextLabel } = params;
  const srcName = languageNameForCode(sourceLanguage);
  const dstName = languageNameForCode(targetLanguage);

  const res = await platform.aiChatCompletion({
    baseUrl: ai.baseUrl,
    model: ai.model,
    apiKey: ai.apiKey,
    allowExternal: ai.allowExternalEndpoint,
    temperature: 0.1,
    maxTokens: 500,
    messages: [
      { role: 'system', content: HARDENED_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Translate the following text accurately from ${srcName} into ${dstName} without adding or inventing any personal details.
${contextLabel ? `Form field context: ${contextLabel}` : ''}

${wrapUntrustedDocumentData('Text To Translate', text, 1500)}

Respond ONLY as valid JSON:
{
  "translatedText": "Exact faithful translation in ${dstName}",
  "backTranslation": "Literal translation of translatedText back into ${srcName} so the user can verify meaning",
  "notes": "Optional short note if any legal term or proper noun should be verified"
}`,
      },
    ],
  });

  let parsed: Partial<{ translatedText: string; backTranslation: string; notes: string }> = {};
  try {
    const start = res.content.indexOf('{');
    const end = res.content.lastIndexOf('}');
    if (start >= 0 && end > start) {
      parsed = JSON.parse(res.content.slice(start, end + 1));
    }
  } catch {
    // Fallback to raw content
  }

  return {
    originalText: text,
    sourceLanguage,
    targetLanguage,
    translatedText: parsed.translatedText?.trim() || res.content.trim(),
    backTranslation: parsed.backTranslation?.trim() || '',
    notes: parsed.notes?.trim() || 'Please review carefully before inserting into the form.',
  };
}
