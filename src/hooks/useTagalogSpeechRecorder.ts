import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderStatus = 'idle' | 'requesting_mic' | 'recording' | 'paused' | 'stopped';
export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';
export type SpeechEngineState =
  | 'ready'
  | 'listening'
  | 'paused'
  | 'unsupported'
  | 'reconnecting'
  | 'error';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function selectSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function formatSegmentWithPunctuation(prevText: string, rawChunk: string): string {
  const cleaned = rawChunk.replace(/\s+/g, ' ').trim();
  if (!cleaned) return prevText;

  const endsSentence = !prevText || /[.!?]\s*$/.test(prevText);
  const cased = endsSentence
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : cleaned;

  const wordCount = cased.split(/\s+/).length;
  const hasTerminalPunct = /[.!?,;:]$/.test(cased);
  const finalized = !hasTerminalPunct && wordCount >= 3 ? `${cased}.` : cased;

  return prevText ? `${prevText} ${finalized}` : finalized;
}

export function useTagalogSpeechRecorder() {
  const speechCtor = getSpeechRecognitionConstructor();
  const speechSupported = Boolean(speechCtor);

  const [recorderStatus, setRecorderStatus] = useState<RecorderStatus>('idle');
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [speechState, setSpeechState] = useState<SpeechEngineState>(
    speechSupported ? 'ready' : 'unsupported'
  );
  const [speechNotice, setSpeechNotice] = useState<string | null>(
    speechSupported
      ? null
      : 'Ang awtomatikong Tagalog Speech Recognition (fil-PH) ay hindi sinusuportahan ng iyong kasalukuyang browser. Gumamit ng Google Chrome o Microsoft Edge para sa real-time na transkripsyon, o ituloy ang pag-record ng boses gamit ang manwal na fallback.'
  );
  const [micError, setMicError] = useState<string | null>(null);

  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [canPause, setCanPause] = useState(false);

  const statusRef = useRef<RecorderStatus>('idle');
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const timerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const hadSpeechErrorBlockingRestartRef = useRef(false);

  const updateStatus = (next: RecorderStatus) => {
    statusRef.current = next;
    setRecorderStatus(next);
  };

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSeconds(elapsedRef.current);
    }, 1000);
  };

  const cleanupMediaResources = useCallback(() => {
    stopTimer();
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAnalyserNode(null);
  }, []);

  useEffect(() => {
    return () => {
      cleanupMediaResources();
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [cleanupMediaResources, audioUrl]);

  const startSpeechEngine = useCallback(() => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setSpeechState('unsupported');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }

    hadSpeechErrorBlockingRestartRef.current = false;
    const recognition = new Ctor();
    recognition.lang = 'fil-PH';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognition.onstart = () => {
      if (statusRef.current === 'recording') {
        setSpeechState('listening');
        setSpeechNotice(null);
      }
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interimBuf = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcriptPiece = result[0]?.transcript ?? '';
        if (result.isFinal) {
          setFinalTranscript((prev) => formatSegmentWithPunctuation(prev, transcriptPiece));
        } else {
          interimBuf += transcriptPiece;
        }
      }
      setInterimTranscript(interimBuf.trim());
    };

    recognition.onerror = (ev: SpeechRecognitionErrorEventLike) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') {
        return;
      }
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        hadSpeechErrorBlockingRestartRef.current = true;
        setSpeechState('error');
        setSpeechNotice(
          'Walang pahintulot o hindi pinagana ang browser speech recognition service. Patuloy pa ring nire-record ang iyong boses.'
        );
        return;
      }
      if (ev.error === 'network') {
        hadSpeechErrorBlockingRestartRef.current = true;
        setSpeechState('error');
        setSpeechNotice(
          'Hindi makakonekta sa online speech recognition service ng browser. Patuloy na nire-record ang audio at ligtas ang mga naunang natukoy na salita.'
        );
        return;
      }
      if (ev.error === 'language-not-supported') {
        hadSpeechErrorBlockingRestartRef.current = true;
        setSpeechState('unsupported');
        setSpeechNotice(
          'Hindi sinusuportahan ng device o browser ang wikang fil-PH para sa awtomatikong transkripsyon.'
        );
      }
    };

    recognition.onend = () => {
      // Flush leftover interim text? Better not force-commit unverified interim unless clean, just clear interim preview
      setInterimTranscript('');
      if (statusRef.current === 'recording' && !hadSpeechErrorBlockingRestartRef.current) {
        setSpeechState('reconnecting');
        restartTimerRef.current = window.setTimeout(() => {
          if (statusRef.current === 'recording') {
            try {
              recognition.start();
            } catch {
              // ignore restart race
            }
          }
        }, 160);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setSpeechState('error');
    }
  }, []);

  const startRecording = useCallback(async () => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicPermission('unavailable');
      setMicError(
        'Hindi sinusuportahan ng iyong browser ang pag-record ng mikropono. Gumamit ng modernong browser sa localhost o HTTPS.'
      );
      return;
    }

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setAudioBlob(null);
    setFinalTranscript('');
    setInterimTranscript('');
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    audioChunksRef.current = [];
    updateStatus('requesting_mic');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      setMicPermission('granted');

      // Setup Web Audio API AnalyserNode for real waveform visualization
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        setAnalyserNode(analyser);
      }

      const mimeType = selectSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      setCanPause(typeof recorder.pause === 'function');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobType });
        setAudioBlob(blob);
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      updateStatus('recording');
      startTimer();

      if (speechSupported) {
        startSpeechEngine();
      } else {
        setSpeechState('unsupported');
      }
    } catch (err) {
      updateStatus('idle');
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicPermission('denied');
        setMicError(
          'Tinanggihan ang pahintulot sa mikropono. Mangyaring payagan ang mikropono sa settings ng iyong browser at subukan muli.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicPermission('unavailable');
        setMicError(
          'Walang nakitang nakakonektang mikropono sa iyong device. Ikonekta ang mikropono at subukan muli.'
        );
      } else {
        setMicPermission('unavailable');
        setMicError('Hindi mabuksan ang mikropono. Pakisuri ang audio settings ng iyong device.');
      }
    }
  }, [audioUrl, speechSupported, startSpeechEngine]);

  const pauseRecording = useCallback(() => {
    if (statusRef.current !== 'recording') return;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording' && typeof rec.pause === 'function') {
      rec.pause();
    }
    updateStatus('paused');
    stopTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (speechSupported) {
      setSpeechState('paused');
    }
  }, [speechSupported]);

  const resumeRecording = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'paused' && typeof rec.resume === 'function') {
      rec.resume();
    }
    updateStatus('recording');
    startTimer();
    if (speechSupported && !hadSpeechErrorBlockingRestartRef.current) {
      startSpeechEngine();
    }
  }, [speechSupported, startSpeechEngine]);

  const stopRecording = useCallback(() => {
    if (statusRef.current !== 'recording' && statusRef.current !== 'paused') return;
    updateStatus('stopped');
    stopTimer();

    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (interimTranscript.trim()) {
      const leftover = interimTranscript.trim();
      setFinalTranscript((prev) => formatSegmentWithPunctuation(prev, leftover));
      setInterimTranscript('');
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAnalyserNode(null);
    setSpeechState(speechSupported ? 'ready' : 'unsupported');
  }, [interimTranscript, speechSupported]);

  const resetRecording = useCallback(() => {
    cleanupMediaResources();
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioUrl(null);
    setAudioBlob(null);
    setFinalTranscript('');
    setInterimTranscript('');
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    setMicError(null);
    updateStatus('idle');
    setSpeechState(speechSupported ? 'ready' : 'unsupported');
  }, [audioUrl, cleanupMediaResources, speechSupported]);

  return {
    recorderStatus,
    micPermission,
    speechSupported,
    speechState,
    speechNotice,
    micError,
    finalTranscript,
    interimTranscript,
    setFinalTranscript,
    elapsedSeconds,
    audioBlob,
    audioUrl,
    analyserNode,
    canPause,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    resetRecording,
  };
}
