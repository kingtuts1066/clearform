/**
 * Unified Local Speech-to-Text (Whisper HTTP / Whisper CLI / Optional Browser Speech).
 */
import { platform } from '../platform/adapter';
import type { SpeechSettings } from '../types';
import { LocalWavRecorder, bytesToBase64 } from './wavEncoder';

export interface ActiveDictationSession {
  stopAndTranscribe: () => Promise<{ text: string; engine: string }>;
  cancel: () => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getBrowserSpeechCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isBrowserSpeechAvailable(): boolean {
  return getBrowserSpeechCtor() !== null;
}

export async function startDictationSession(
  speech: SpeechSettings
): Promise<ActiveDictationSession> {
  if (speech.sttEngine === 'browser-speech') {
    const Ctor = getBrowserSpeechCtor();
    if (!Ctor) {
      throw new Error(
        'Browser Speech Recognition is not supported in this browser/WebView. Configure a Local Whisper server or Whisper CLI in Settings.'
      );
    }

    const recognition = new Ctor();
    recognition.lang =
      speech.dictationLanguage && speech.dictationLanguage !== 'auto'
        ? speech.dictationLanguage
        : 'en-GB';
    recognition.continuous = true;
    recognition.interimResults = false;

    const segments: string[] = [];
    let endResolve: (() => void) | null = null;
    let errMsg: string | null = null;

    recognition.onresult = (ev) => {
      for (let i = 0; i < ev.results.length; i++) {
        const transcript = ev.results[i]?.[0]?.transcript?.trim();
        if (transcript && !segments.includes(transcript)) {
          segments.push(transcript);
        }
      }
    };
    recognition.onerror = (ev) => {
      errMsg = ev.error;
    };
    recognition.onend = () => {
      endResolve?.();
    };
    recognition.start();

    return {
      stopAndTranscribe: async () => {
        await new Promise<void>((resolve) => {
          endResolve = resolve;
          recognition.stop();
          setTimeout(resolve, 600);
        });
        if (errMsg && segments.length === 0) {
          throw new Error(`Speech recognition error: ${errMsg}`);
        }
        return { text: segments.join(' ').trim(), engine: 'browser-speech' };
      },
      cancel: () => {
        recognition.abort();
      },
    };
  }

  // Local Whisper HTTP or Local Whisper CLI: record local 16-kHz mono WAV
  const recorder = new LocalWavRecorder();
  await recorder.start();

  return {
    stopAndTranscribe: async () => {
      const wavBytes = await recorder.stop();
      const wavBase64 = bytesToBase64(wavBytes);
      if (speech.sttEngine === 'local-whisper-cli') {
        return platform.whisperTranscribeCli({
          binaryPath: speech.whisperCliPath,
          modelPath: speech.whisperModelPath,
          wavBase64,
          language: speech.dictationLanguage,
        });
      }
      return platform.whisperTranscribeHttp({
        endpointUrl: speech.whisperEndpointUrl,
        wavBase64,
        language: speech.dictationLanguage,
        model: speech.whisperModel,
        allowExternal: speech.allowExternalWhisper,
      });
    },
    cancel: () => {
      void recorder.stop();
    },
  };
}
