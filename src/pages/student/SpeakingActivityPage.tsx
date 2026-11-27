import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  Languages,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Timer,
} from 'lucide-react';
import { AudioPlayer } from '../../components/AudioPlayer';
import { DashboardLayout } from '../../components/Layout';
import { WaveformVisualizer } from '../../components/WaveformVisualizer';
import { useTagalogSpeechRecorder } from '../../hooks/useTagalogSpeechRecorder';
import {
  apiFetch,
  ApiError,
  formatDuration,
  getDifficultyBadgeClasses,
  getDifficultyLabel,
} from '../../lib/api';
import type { AssignedQuestion } from '../../lib/types';

interface QuestionPayload {
  question: AssignedQuestion;
  assignment: { id: number; status: string; allow_resubmit: number } | null;
  canAnswer: boolean;
  alreadySubmitted: boolean;
  allowResubmit: boolean;
  settings: {
    defaultPrepSeconds: number;
    allowTranscriptEditBeforeSubmit: boolean;
  };
}

export function SpeakingActivityPage() {
  const { questionId } = useParams();
  const navigate = useNavigate();

  const [payload, setPayload] = useState<QuestionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [prepRemaining, setPrepRemaining] = useState<number>(0);
  const [prepDone, setPrepDone] = useState(false);

  const [isReviewStep, setIsReviewStep] = useState(false);
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [wasTranscriptEdited, setWasTranscriptEdited] = useState(false);
  const [initialCapturedTranscript, setInitialCapturedTranscript] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<number | null>(null);

  const recorder = useTagalogSpeechRecorder();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        let targetId = questionId;
        if (!targetId) {
          const dash = await apiFetch<{ assignedQuestion: AssignedQuestion | null }>(
            '/api/student/dashboard'
          );
          if (!dash.assignedQuestion) {
            if (!cancelled) {
              setPayload(null);
              setLoadError(
                'Wala pang nakatalagang tanong na masasagutan ngayon. Maaari mong tingnan ang My Questions.'
              );
              setLoading(false);
            }
            return;
          }
          targetId = String(dash.assignedQuestion.id);
        }

        const qData = await apiFetch<QuestionPayload>(`/api/student/questions/${targetId}`);
        if (!cancelled) {
          setPayload(qData);
          const prepSecs =
            qData.question.prep_seconds ?? qData.settings.defaultPrepSeconds ?? 15;
          setPrepRemaining(prepSecs);
          setPrepDone(prepSecs <= 0);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError ? err.message : 'Hindi ma-load ang tanong sa pagsasalita.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  useEffect(() => {
    if (prepDone || prepRemaining <= 0) {
      if (!prepDone && payload && prepRemaining <= 0) setPrepDone(true);
      return;
    }
    const t = window.setInterval(() => {
      setPrepRemaining((prev) => {
        if (prev <= 1) {
          setPrepDone(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [prepDone, prepRemaining, payload]);

  // Transition cleanly into Review Step once recording stops and audioBlob is ready
  useEffect(() => {
    if (recorder.recorderStatus === 'stopped' && recorder.audioBlob && !isReviewStep) {
      setInitialCapturedTranscript(recorder.finalTranscript);
      setIsReviewStep(true);
    }
  }, [recorder.recorderStatus, recorder.audioBlob, recorder.finalTranscript, isReviewStep]);

  const handleRetry = () => {
    setIsReviewStep(false);
    setIsEditingTranscript(false);
    setWasTranscriptEdited(false);
    setSubmitError(null);
    recorder.resetRecording();
  };

  const handleSubmit = async () => {
    if (!payload || !recorder.audioBlob) return;
    setSubmitError(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      const ext = recorder.audioBlob.type.includes('mp4')
        ? 'm4a'
        : recorder.audioBlob.type.includes('ogg')
          ? 'ogg'
          : 'webm';
      formData.append('audio', recorder.audioBlob, `voice-response.${ext}`);
      formData.append('questionId', String(payload.question.id));
      if (payload.assignment?.id) {
        formData.append('assignmentId', String(payload.assignment.id));
      }
      formData.append('durationSeconds', String(recorder.elapsedSeconds));
      formData.append('rawTranscript', initialCapturedTranscript || recorder.finalTranscript);
      formData.append('finalTranscript', recorder.finalTranscript);
      formData.append('languageCode', 'fil-PH');
      formData.append(
        'recognitionMethod',
        recorder.speechSupported
          ? recorder.speechState === 'error'
            ? 'mixed'
            : 'web_speech_fil_ph'
          : 'unavailable_manual_fallback'
      );
      formData.append('wasEdited', String(wasTranscriptEdited));

      const res = await apiFetch<{ id: number }>('/api/student/responses', {
        method: 'POST',
        body: formData,
      });
      setSubmittedId(res.id);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Nabigo ang pagsusumite ng iyong sagot. Pakisubukan muli.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const speechStatusBadge = () => {
    if (!recorder.speechSupported) {
      return {
        label: 'Hindi Sinusuportahan sa Browser ang fil-PH STT',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    }
    if (recorder.speechState === 'listening') {
      return {
        label: 'Aktibo: Nakikinig sa Tagalog (fil-PH)',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (recorder.speechState === 'reconnecting') {
      return {
        label: 'Ipinagpapatuloy ang pagkilala sa Tagalog...',
        cls: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    }
    if (recorder.speechState === 'paused') {
      return {
        label: 'Naka-pause ang Speech Recognition',
        cls: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    }
    if (recorder.speechState === 'error') {
      return {
        label: 'Nadiskonekta ang Speech Service (Nire-record pa rin ang Audio)',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    }
    return {
      label: 'Handa: Filipino / Tagalog (fil-PH)',
      cls: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  };

  const micStatusBadge = () => {
    if (recorder.micPermission === 'granted') {
      return { label: 'Pinahintulutan ang Mikropono', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (recorder.micPermission === 'denied') {
      return { label: 'Tinanggihan ang Mikropono', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    if (recorder.micPermission === 'unavailable') {
      return { label: 'Walang Mikropono', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    return { label: 'Naghihintay ng Pahintulot sa Mikropono', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  };

  const sttBadge = speechStatusBadge();
  const micBadge = micStatusBadge();

  return (
    <DashboardLayout
      pageTitle="Speaking Activity Studio"
      pageSubtitle="Sagutin ang tanong sa wikang Filipino gamit ang iyong boses"
    >
      <div className="mb-4">
        <Link
          to="/student/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bumalik sa Dashboard</span>
        </Link>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
          Inihahanda ang iyong gawain sa pagsasalita...
        </div>
      ) : loadError || !payload ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center max-w-xl mx-auto">
          <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Walang Magagamit na Tanong
          </h2>
          <p className="text-sm text-slate-600 mt-1 mb-5">{loadError}</p>
          <Link
            to="/student/questions"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold"
          >
            Pumunta sa My Questions
          </Link>
        </div>
      ) : submittedId ? (
        <div className="bg-white rounded-3xl border border-emerald-200 shadow-sm p-8 sm:p-12 text-center max-w-2xl mx-auto animate-fade-up">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-slate-900">
            Matagumpay na Naisumite ang Iyong Sagot!
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-2">
            Nai-save na sa Bidang-Dila ang iyong voice recording at transkripsyon (Tagalog) para sa
            pagsusuri at pagbibigay ng puna ng Admin.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/student/responses')}
              className="px-6 py-3 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-sm cursor-pointer"
            >
              Tingnan sa My Responses
            </button>
            <button
              type="button"
              onClick={() => navigate('/student/dashboard')}
              className="px-6 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
            >
              Bumalik sa Dashboard
            </button>
          </div>
        </div>
      ) : !payload.canAnswer ? (
        <div className="bg-white rounded-3xl border border-amber-200 p-8 sm:p-10 text-center max-w-xl mx-auto">
          <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto mb-3" />
          <h2 className="font-display text-xl font-bold text-slate-900">
            Nasagutan Mo Na ang Tanong na Ito
          </h2>
          <p className="text-sm text-slate-600 mt-2 mb-6">
            Upang maiwasan ang dobleng pagsusumite, maaari lamang sagutan muli ang tanong na ito
            kung magbibigay ng pahintulot ang Admin.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to="/student/responses"
              className="px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold"
            >
              Tingnan ang Aking Tugon
            </Link>
            <Link
              to="/student/questions"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold"
            >
              Pumili ng Ibang Tanong
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Question Card */}
          <div className="bg-white rounded-3xl border border-blue-100 shadow-xs p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                  {payload.question.category_name}
                </span>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-bold ${getDifficultyBadgeClasses(
                    payload.question.difficulty
                  )}`}
                >
                  {getDifficultyLabel(payload.question.difficulty)}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-500">{payload.question.title}</div>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
              “{payload.question.content}”
            </h2>
          </div>

          {/* Optional Preparation Countdown */}
          {!prepDone && !isReviewStep && (
            <div className="bg-brand-soft rounded-3xl border border-blue-200 p-6 sm:p-8 text-center animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white text-blue-700 text-xs font-bold border border-blue-100 mb-3">
                <Timer className="w-4 h-4" />
                <span>Oras ng Paghahanda (Preparation Timer)</span>
              </div>
              <div className="font-display text-5xl font-extrabold text-blue-700 my-2">
                {prepRemaining}s
              </div>
              <p className="text-sm text-slate-600 max-w-md mx-auto mb-5">
                Basahin nang mabuti ang tanong at buuin ang iyong sagot sa Filipino bago magsimulang
                mag-record.
              </p>
              <button
                type="button"
                onClick={() => setPrepDone(true)}
                className="px-6 py-2.5 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-sm hover:opacity-95 cursor-pointer"
              >
                Handa na Akong Magsalita Ngayon →
              </button>
            </div>
          )}

          {/* Recording & Live Tagalog Recognition Studio */}
          {prepDone && !isReviewStep && (
            <div className="grid lg:grid-cols-12 gap-6 animate-fade-up">
              {/* Left: Mic Controls + Visualizer */}
              <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col items-center justify-between text-center">
                <div className="w-full flex flex-wrap items-center justify-center gap-2 mb-5">
                  <span className={`px-3 py-1 rounded-full border text-xs font-semibold ${micBadge.cls}`}>
                    {micBadge.label}
                  </span>
                  <span className={`px-3 py-1 rounded-full border text-xs font-semibold flex items-center gap-1.5 ${sttBadge.cls}`}>
                    <Languages className="w-3.5 h-3.5" />
                    <span>{sttBadge.label}</span>
                  </span>
                </div>

                {recorder.micError && (
                  <div className="w-full mb-4 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-left text-xs text-rose-800 flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">Hindi Magamit ang Mikropono</div>
                      <p className="mt-1">{recorder.micError}</p>
                    </div>
                  </div>
                )}

                {/* Large Animated Microphone Button */}
                <div className="my-4 flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (recorder.recorderStatus === 'idle') void recorder.startRecording();
                      else if (recorder.recorderStatus === 'recording') recorder.stopRecording();
                      else if (recorder.recorderStatus === 'paused') recorder.resumeRecording();
                    }}
                    disabled={recorder.recorderStatus === 'requesting_mic'}
                    aria-label="Mikropono"
                    className={`w-28 h-28 rounded-full flex items-center justify-center text-white shadow-xl transition cursor-pointer ${
                      recorder.recorderStatus === 'recording'
                        ? 'bg-rose-600 animate-mic-pulse shadow-rose-500/35'
                        : recorder.recorderStatus === 'paused'
                          ? 'bg-amber-500 shadow-amber-500/30'
                          : 'bg-brand-gradient shadow-blue-600/30 hover:scale-105'
                    }`}
                  >
                    {recorder.recorderStatus === 'recording' ? (
                      <Mic className="w-11 h-11" />
                    ) : recorder.micPermission === 'denied' ? (
                      <MicOff className="w-11 h-11" />
                    ) : (
                      <Mic className="w-11 h-11" />
                    )}
                  </button>

                  <div className="mt-4 flex items-center gap-2 font-display text-3xl font-extrabold text-slate-900">
                    <Clock className="w-5 h-5 text-blue-600" />
                    <span>{formatDuration(recorder.elapsedSeconds)}</span>
                  </div>
                  <p className="text-xs font-medium text-slate-500 mt-1">
                    {recorder.recorderStatus === 'idle' &&
                      'Pindutin ang mikropono o “Start Recording” upang magsimula'}
                    {recorder.recorderStatus === 'requesting_mic' &&
                      'Hinihingi ang pahintulot sa mikropono...'}
                    {recorder.recorderStatus === 'recording' &&
                      'Aktibong nakikinig at nagre-record ng boses (Tagalog fil-PH)...'}
                    {recorder.recorderStatus === 'paused' && 'Naka-pause ang pag-record'}
                  </p>
                </div>

                <WaveformVisualizer
                  analyser={recorder.analyserNode}
                  active={recorder.recorderStatus === 'recording'}
                  paused={recorder.recorderStatus === 'paused'}
                />

                {/* Action Buttons */}
                <div className="w-full mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {recorder.recorderStatus === 'idle' && (
                    <button
                      type="button"
                      onClick={() => void recorder.startRecording()}
                      className="flex-1 min-w-[160px] py-3 px-4 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-sm hover:opacity-95 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>Start Recording</span>
                    </button>
                  )}

                  {(recorder.recorderStatus === 'recording' ||
                    recorder.recorderStatus === 'paused') && (
                    <>
                      {recorder.canPause && (
                        <button
                          type="button"
                          onClick={
                            recorder.recorderStatus === 'recording'
                              ? recorder.pauseRecording
                              : recorder.resumeRecording
                          }
                          className="py-2.5 px-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 font-semibold text-sm hover:bg-amber-100 flex items-center gap-2 cursor-pointer"
                        >
                          {recorder.recorderStatus === 'recording' ? (
                            <>
                              <Pause className="w-4 h-4" />
                              <span>Pause Recording</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4" />
                              <span>Resume</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={recorder.stopRecording}
                        className="py-2.5 px-5 rounded-xl bg-rose-600 text-white font-semibold text-sm hover:bg-rose-700 flex items-center gap-2 shadow-sm cursor-pointer"
                      >
                        <Square className="w-4 h-4" />
                        <span>Stop Recording</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Right: Real-Time Tagalog Speech Transcription */}
              <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Real-Time Tagalog Transcription (fil-PH)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Lumalabas dito ang mga binibigkas mong salitang Filipino habang nagsasalita.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                    {recorder.finalTranscript
                      ? `${recorder.finalTranscript.split(/\s+/).filter(Boolean).length} salita`
                      : '0 salita'}
                  </span>
                </div>

                {recorder.speechNotice && (
                  <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{recorder.speechNotice}</span>
                  </div>
                )}

                <div className="flex-1 min-h-[260px] rounded-2xl bg-slate-50 border border-slate-200 p-5 text-base leading-relaxed text-slate-800 overflow-y-auto">
                  {!recorder.finalTranscript && !recorder.interimTranscript ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-10">
                      <Languages className="w-8 h-8 mb-2 opacity-60" />
                      <p className="text-sm font-medium text-slate-500">
                        {recorder.speechSupported
                          ? 'Magsimulang magsalita sa wikang Tagalog upang lumabas ang transkripsyon...'
                          : 'Hindi available ang awtomatikong speech recognition sa browser na ito — nire-record pa rin ang iyong boses.'}
                      </p>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">
                      <span>{recorder.finalTranscript}</span>
                      {recorder.interimTranscript && (
                        <span className="text-blue-600 italic">
                          {recorder.finalTranscript ? ' ' : ''}
                          {recorder.interimTranscript}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div className="mt-3 text-xs text-slate-500 flex items-center justify-between">
                  <span>Wika ng Pagkilala: Filipino / Tagalog (fil-PH)</span>
                  <span>Awtomatikong sine-save ang audio recording</span>
                </div>
              </div>
            </div>
          )}

          {/* Review & Submit Step */}
          {isReviewStep && (
            <div className="bg-white rounded-3xl border border-blue-100 shadow-sm p-6 sm:p-8 space-y-6 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    Suriin ang Iyong Sagot Bago Isumite
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Pakinggan ang na-record na boses at basahin ang nabuong transkripsyon sa Filipino.
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold">
                  Tagal ng Recording: {formatDuration(recorder.elapsedSeconds)}
                </span>
              </div>

              {submitError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">
                  {submitError}
                </div>
              )}

              {/* Audio Playback */}
              {recorder.audioUrl && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-2">
                    Pakinggan ang Iyong Voice Recording
                  </label>
                  <AudioPlayer
                    src={recorder.audioUrl}
                    knownDurationSeconds={recorder.elapsedSeconds}
                    title="Recorded Voice Response"
                  />
                </div>
              )}

              {/* Transcribed Filipino Response */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="block text-sm font-semibold text-slate-800">
                    {recorder.speechSupported
                      ? 'Natukoy na Transkripsyon (Tagalog)'
                      : 'Manwal na Transkripsyon (Fallback — Hindi sinusuportahan ng browser ang STT)'}
                  </label>
                  {payload.settings.allowTranscriptEditBeforeSubmit && recorder.speechSupported && (
                    <button
                      type="button"
                      onClick={() => setIsEditingTranscript((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{isEditingTranscript ? 'Tapusin ang Pag-edit' : 'I-edit ang Teksto'}</span>
                    </button>
                  )}
                </div>

                {!recorder.speechSupported && (
                  <div className="mb-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                    Paalala: Hindi sinusuportahan ng kasalukuyang browser ang awtomatikong Tagalog
                    Speech Recognition. Maaari mong ilagay nang manwal ang sinabi mo sa ibaba o
                    isumite nang direkta ang voice recording.
                  </div>
                )}

                {isEditingTranscript || !recorder.speechSupported || recorder.speechState === 'error' ? (
                  <textarea
                    rows={5}
                    value={recorder.finalTranscript}
                    onChange={(e) => {
                      recorder.setFinalTranscript(e.target.value);
                      setWasTranscriptEdited(true);
                    }}
                    placeholder={
                      recorder.speechSupported
                        ? 'Maaari mong iwasto ang mga salita dito kung kinakailangan...'
                        : 'Isulat dito ang buod o eksaktong sinabi sa voice recording (opsyonal)...'
                    }
                    className="w-full rounded-2xl border border-slate-300 p-4 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                ) : (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-sm sm:text-base leading-relaxed text-slate-800 min-h-[120px]">
                    {recorder.finalTranscript || (
                      <span className="text-slate-400 italic">
                        Walang natukoy na salita mula sa speech recognition. Maaari mong ulitin ang
                        recording o i-edit ang teksto kung nais.
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retry Recording (Ulitin)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-md shadow-blue-600/25 hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Isinusumite...' : 'Submit Response'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
