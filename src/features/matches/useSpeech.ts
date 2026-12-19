import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The browser's own speech recognition (Web Speech API): free, nothing to install.
 * Chrome sends the audio to Google to transcribe it, Safari to Apple; Firefox has none.
 * The app only ever receives the text.
 */

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionClass(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return recognitionClass() !== null;
}

export type SpeechError = 'denied' | 'network' | 'no-speech' | 'other';

const LOCALES: Record<string, string> = { fr: 'fr-FR', en: 'en-US' };

export function useSpeech(language: string, onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<SpeechError | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => () => recognition.current?.abort(), []);

  const start = useCallback(() => {
    const Class = recognitionClass();
    if (!Class || recognition.current) return;
    const r = new Class();
    r.lang = LOCALES[language] ?? language;
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let finalText = '';
    r.onresult = (event) => {
      let live = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]!;
        if (result.isFinal) finalText += result[0].transcript;
        else live += result[0].transcript;
      }
      setInterim(finalText + live);
    };
    r.onerror = (event) => {
      setError(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'denied'
          : event.error === 'network'
            ? 'network'
            : event.error === 'no-speech'
              ? 'no-speech'
              : event.error === 'aborted'
                ? null
                : 'other',
      );
    };
    r.onend = () => {
      recognition.current = null;
      setListening(false);
      setInterim('');
      const text = finalText.trim();
      if (text) finalRef.current(text);
    };
    recognition.current = r;
    setError(null);
    setInterim('');
    setListening(true);
    try {
      r.start();
    } catch {
      recognition.current = null;
      setListening(false);
      setError('other');
    }
  }, [language]);

  const stop = useCallback(() => recognition.current?.stop(), []);

  return { supported: speechSupported(), listening, interim, error, start, stop };
}
