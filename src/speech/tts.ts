/**
 * Local OS Text-to-Speech (TTS) Controller (Section 8).
 * Uses native Windows SAPI/OneCore, macOS AVSpeechSynthesizer, or browser OS voices.
 */

export function isTtsAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function listLocalTtsVoices(): SpeechSynthesisVoice[] {
  if (!isTtsAvailable()) return [];
  return window.speechSynthesis.getVoices();
}

export function stopSpeaking(): void {
  if (isTtsAvailable()) {
    window.speechSynthesis.cancel();
  }
}

export function speakTextAloud(
  text: string,
  options: { rate?: number; voiceName?: string; lang?: string } = {}
): void {
  if (!isTtsAvailable() || !text.trim()) return;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = Math.max(0.5, Math.min(1.6, options.rate ?? 0.95));
  if (options.lang && options.lang !== 'auto') {
    utterance.lang = options.lang;
  }
  if (options.voiceName) {
    const match = window.speechSynthesis
      .getVoices()
      .find((v) => v.name === options.voiceName);
    if (match) utterance.voice = match;
  }
  window.speechSynthesis.speak(utterance);
}
