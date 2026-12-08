/**
 * Voice Command Parser (Section 8).
 * Distinguishes hands-free navigation/control voice commands from dictated field answers.
 */

export type VoiceCommand =
  | { type: 'next_field' }
  | { type: 'previous_field' }
  | { type: 'explain_field' }
  | { type: 'read_question' }
  | { type: 'read_answer' }
  | { type: 'clear_field' }
  | { type: 'undo' }
  | { type: 'check_box' }
  | { type: 'uncheck_box' }
  | { type: 'open_guided_mode' }
  | { type: 'dictate_text'; text: string };

export function parseVoiceUtterance(rawTranscript: string): VoiceCommand {
  const trimmed = rawTranscript.trim();
  const norm = trimmed
    .toLowerCase()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^(next|next field|go to next|move next|skip field)$/.test(norm)) {
    return { type: 'next_field' };
  }
  if (/^(previous|previous field|back|go back|last field)$/.test(norm)) {
    return { type: 'previous_field' };
  }
  if (/^(explain|explain this|explain this field|explain question|what does this mean|help me understand)$/.test(norm)) {
    return { type: 'explain_field' };
  }
  if (/^(read|read question|read aloud|read this field)$/.test(norm)) {
    return { type: 'read_question' };
  }
  if (/^(read answer|read my answer|what did i write)$/.test(norm)) {
    return { type: 'read_answer' };
  }
  if (/^(clear|clear field|erase|delete text)$/.test(norm)) {
    return { type: 'clear_field' };
  }
  if (/^(undo|undo last|undo that)$/.test(norm)) {
    return { type: 'undo' };
  }
  if (/^(check|check box|tick|tick box|select yes)$/.test(norm)) {
    return { type: 'check_box' };
  }
  if (/^(uncheck|uncheck box|untick|clear box)$/.test(norm)) {
    return { type: 'uncheck_box' };
  }
  if (/^(guided mode|open guided mode|simple mode)$/.test(norm)) {
    return { type: 'open_guided_mode' };
  }

  return { type: 'dictate_text', text: trimmed };
}
