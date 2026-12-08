import { describe, expect, it } from 'vitest';
import { downsampleTo16kHz, encodePcm16Wav } from '../src/speech/wavEncoder';
import { parseVoiceUtterance } from '../src/speech/commands';
import { languageNameForCode } from '../src/speech/translator';

describe('Phase 4 — WAV Encoder & Voice Commands', () => {
  it('encodes valid 16-kHz mono 16-bit PCM RIFF/WAVE bytes', () => {
    const input48k = new Float32Array(4800).fill(0.25); // 0.1s at 48kHz
    const down16k = downsampleTo16kHz(input48k, 48000);
    expect(down16k.length).toBe(1600);

    const wav = encodePcm16Wav(down16k, 16000);
    expect(wav.byteLength).toBe(44 + 1600 * 2);
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
    const view = new DataView(wav.buffer);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000); // 16kHz
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
  });

  it('parses hands-free voice commands and passes normal answers through untouched', () => {
    expect(parseVoiceUtterance('Next field.')).toEqual({ type: 'next_field' });
    expect(parseVoiceUtterance('previous field')).toEqual({ type: 'previous_field' });
    expect(parseVoiceUtterance('Explain this field!')).toEqual({ type: 'explain_field' });
    expect(parseVoiceUtterance('Read question')).toEqual({ type: 'read_question' });
    expect(parseVoiceUtterance('Undo')).toEqual({ type: 'undo' });
    expect(parseVoiceUtterance('Tick box')).toEqual({ type: 'check_box' });
    expect(parseVoiceUtterance('42 Maple Crescent, Meadowbrook')).toEqual({
      type: 'dictate_text',
      text: '42 Maple Crescent, Meadowbrook',
    });
  });

  it('resolves supported multilingual language labels', () => {
    expect(languageNameForCode('es')).toContain('Spanish');
    expect(languageNameForCode('cy')).toContain('Welsh');
  });
});
