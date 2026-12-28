import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface UseVoiceChatOptions {
  currentText: string;
  onTextChange: (next: string) => void;
}

export function useVoiceChat({ currentText, onTextChange }: UseVoiceChatOptions) {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef('');
  const finalTranscriptRef = useRef('');
  const currentTextRef = useRef(currentText);
  const onTextChangeRef = useRef(onTextChange);

  useEffect(() => {
    currentTextRef.current = currentText;
  }, [currentText]);

  useEffect(() => {
    onTextChangeRef.current = onTextChange;
  }, [onTextChange]);

  const sttSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  const toggleListening = useCallback(() => {
    setVoiceError(null);

    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    try {
      // Stop any active read-aloud so the mic does not record the speaker.
      if (ttsSupported) {
        window.speechSynthesis.cancel();
        setSpeakingMessageId(null);
      }

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';

      baseTextRef.current = currentTextRef.current.trim();
      finalTranscriptRef.current = '';

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const chunk = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalTranscriptRef.current = `${finalTranscriptRef.current} ${chunk}`.trim();
          } else {
            interim += chunk;
          }
        }
        const combined = [baseTextRef.current, finalTranscriptRef.current]
          .filter(Boolean)
          .join(' ')
          .trim();
        onTextChangeRef.current(combined);
        setInterimText(interim.trim());
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone access was blocked. Allow microphone permission and try again.');
        } else if (code === 'audio-capture') {
          setVoiceError('No microphone detected. Check your audio input device.');
        } else if (code === 'network') {
          setVoiceError('Speech recognition network error. Check your connection and try again.');
        } else if (code !== 'no-speech' && code !== 'aborted') {
          setVoiceError(`Voice input stopped (${code}).`);
        }
        setIsListening(false);
        setInterimText('');
      };

      rec.onend = () => {
        setIsListening(false);
        setInterimText('');
        recognitionRef.current = null;
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setVoiceError('Could not start microphone. Please check permissions and try again.');
      setIsListening(false);
      setInterimText('');
    }
  }, [isListening, stopListening, ttsSupported]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setSpeakingMessageId(null);
  }, [ttsSupported]);

  const speakMessage = useCallback(
    (messageId: string, text: string) => {
      setVoiceError(null);
      if (!ttsSupported) {
        setVoiceError('Text-to-speech is not supported in this browser.');
        return;
      }

      if (speakingMessageId === messageId) {
        stopSpeaking();
        return;
      }

      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.rate = 1;
      utterance.onend = () => {
        setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
      };
      utterance.onerror = () => {
        setSpeakingMessageId((prev) => (prev === messageId ? null : prev));
      };
      setSpeakingMessageId(messageId);
      window.speechSynthesis.speak(utterance);
    },
    [speakingMessageId, stopSpeaking, ttsSupported]
  );

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore teardown errors
        }
      }
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [ttsSupported]);

  return {
    sttSupported,
    ttsSupported,
    isListening,
    interimText,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    speakingMessageId,
    autoSpeak,
    toggleAutoSpeak: () => setAutoSpeak((prev) => !prev),
    toggleListening,
    stopListening,
    speakMessage,
    stopSpeaking,
  };
}
