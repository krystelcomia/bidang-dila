import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Languages,
  Save,
  User,
} from 'lucide-react';
import { AudioPlayer } from '../../components/AudioPlayer';
import { DashboardLayout } from '../../components/Layout';
import {
  apiFetch,
  ApiError,
  formatDateTime,
  formatDuration,
  getDifficultyBadgeClasses,
  getResponseStatusMeta,
} from '../../lib/api';
import type { EvaluationCriterion, VoiceResponseItem } from '../../lib/types';

export function AdminResponseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [response, setResponse] = useState<VoiceResponseItem | null>(null);
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>([]);
  const [nextPendingId, setNextPendingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const [criteriaScores, setCriteriaScores] = useState<Record<string, number>>({});
  const [totalScore, setTotalScore] = useState<string>('');
  const [ratingLabel, setRatingLabel] = useState<string>('');
  const [evalStatus, setEvalStatus] = useState<'pending' | 'evaluated' | 'needs_revision'>(
    'evaluated'
  );
  const [feedbackText, setFeedbackText] = useState('');
  const [allowResubmit, setAllowResubmit] = useState(false);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMsg(null);
    apiFetch<{
      response: VoiceResponseItem;
      evaluationCriteria: EvaluationCriterion[];
      nextPendingId: number | null;
    }>(`/api/admin/responses/${id}`)
      .then((res) => {
        if (!active) return;
        setResponse(res.response);
        setCriteria(res.evaluationCriteria);
        setNextPendingId(res.nextPendingId);

        let parsedCriteria: Record<string, number> = {};
        try {
          parsedCriteria = JSON.parse(res.response.criteria_scores_json || '{}');
        } catch {
          parsedCriteria = {};
        }

        const initCriteria: Record<string, number> = {};
        for (const c of res.evaluationCriteria) {
          initCriteria[c.key] =
            typeof parsedCriteria[c.key] === 'number'
              ? parsedCriteria[c.key]
              : Math.round(c.maxScore * 0.8);
        }
        setCriteriaScores(initCriteria);

        if (res.response.score !== null && res.response.score !== undefined) {
          setTotalScore(String(res.response.score));
        } else {
          const sum = Object.values(initCriteria).reduce((a, b) => a + b, 0);
          setTotalScore(String(Math.min(100, sum)));
        }

        setRatingLabel(res.response.rating_label || '');
        setEvalStatus(
          res.response.evaluation_status === 'pending'
            ? 'evaluated'
            : res.response.evaluation_status
        );
        setFeedbackText(res.response.feedback_text || '');
        setAllowResubmit(res.response.allow_resubmit === 1);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const handleCriterionChange = (key: string, value: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, value));
    const next = { ...criteriaScores, [key]: clamped };
    setCriteriaScores(next);
    const totalMax = criteria.reduce((acc, c) => acc + c.maxScore, 0) || 100;
    const sum = Object.values(next).reduce((acc, v) => acc + v, 0);
    const normalized = Math.round((sum / totalMax) * 100);
    setTotalScore(String(normalized));
  };

  const handleSave = async (e: React.FormEvent, goToNext = false) => {
    e.preventDefault();
    if (!response) return;
    setMsg(null);
    setSaving(true);
    try {
      const payload = {
        score: totalScore === '' ? null : Number(totalScore),
        criteriaScores,
        ratingLabel,
        status: evalStatus,
        feedbackText,
        allowResubmit,
      };
      const res = await apiFetch<{ message: string }>(`/api/admin/responses/${response.id}/evaluate`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (goToNext && nextPendingId) {
        navigate(`/admin/responses/${nextPendingId}`);
        return;
      }
      setMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Hindi ma-save ang pagsusuri.',
      });
    } finally {
      setSaving(false);
    }
  };

  const statusMeta = response ? getResponseStatusMeta(response.status) : null;

  return (
    <DashboardLayout
      pageTitle="Response Evaluation Studio"
      pageSubtitle="Pakinggan ang audio recording, ihambing sa transkripsyon, at magbigay ng marka"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/responses"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bumalik sa Student Responses</span>
        </Link>

        {nextPendingId && (
          <Link
            to={`/admin/responses/${nextPendingId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold border border-blue-200 hover:bg-blue-100"
          >
            <span>Susunod na Nakabinbing Sagot</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
          Nilo-load ang tugon...
        </div>
      ) : !response ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
          Hindi nahanap ang hinahanap na tugon.
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Column: Question, Student Info, Audio Player, Transcription */}
          <div className="lg:col-span-7 space-y-6">
            {/* Question Details */}
            <div className="bg-white rounded-3xl border border-blue-100 p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                    {response.category_name}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${getDifficultyBadgeClasses(
                      response.difficulty
                    )}`}
                  >
                    {response.difficulty}
                  </span>
                </div>
                {statusMeta && (
                  <span
                    className={`px-3 py-1 rounded-full border text-xs font-bold ${statusMeta.classes}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {response.question_title}
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                “{response.question_content}”
              </h2>
            </div>

            {/* Student Information */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
              <div className="flex items-center gap-2 font-display font-bold text-slate-900 mb-3">
                <User className="w-4 h-4 text-blue-600" />
                <span>Impormasyon ng Mag-aaral</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Buong Pangalan</span>
                  <span className="font-semibold text-slate-900">{response.student_name}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Student ID</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {response.student_id_number}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Email Address</span>
                  <span className="text-slate-700">{response.student_email}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Isinumite Noong</span>
                  <span className="text-slate-700">
                    {formatDateTime(response.submitted_at)} (Attempt #{response.attempt_number})
                  </span>
                </div>
              </div>
            </div>

            {/* Voice Response Audio Playback */}
            <div className="bg-white rounded-3xl border border-blue-100 p-6 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-slate-900">
                  Voice Response (Audio Playback)
                </h3>
                <span className="text-xs font-semibold text-blue-700">
                  Tagal: {formatDuration(response.duration_seconds)}
                </span>
              </div>
              <AudioPlayer
                src={`/api/responses/${response.id}/audio`}
                knownDurationSeconds={response.duration_seconds}
                title="Direktang Audio Streaming (Walang Pag-download)"
              />
            </div>

            {/* Automatic Transcription */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display font-bold text-slate-900">
                  <Languages className="w-4 h-4 text-blue-600" />
                  <span>Awtomatikong Transkripsyon (Tagalog)</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    {response.word_count} salita
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-semibold">
                    {response.language_code}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-sm sm:text-base leading-relaxed text-slate-800 whitespace-pre-wrap">
                {response.final_transcript || (
                  <span className="italic text-slate-400">
                    (Walang naitalang tekstong transkripsyon para sa recording na ito.)
                  </span>
                )}
              </div>

              {response.was_edited === 1 && response.raw_transcript && (
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs">
                  <div className="font-bold text-amber-900 mb-1">
                    Orihinal na Hilaw na Transkripsyon (Bago in-edit ng mag-aaral):
                  </div>
                  <p className="text-amber-800">{response.raw_transcript}</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Configurable Evaluation Rubric & Feedback */}
          <div className="lg:col-span-5">
            <form
              onSubmit={(e) => void handleSave(e, false)}
              className="bg-white rounded-3xl border border-blue-100 shadow-sm p-6 sticky top-24 space-y-5"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Award className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Pagtatasa at Marka
                  </h3>
                  <p className="text-xs text-slate-500">
                    Configurable rubric mula sa Admin Settings
                  </p>
                </div>
              </div>

              {msg && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                    msg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              {/* Configurable Criteria Inputs */}
              <div className="space-y-3.5">
                {criteria.map((c) => {
                  const val = criteriaScores[c.key] ?? 0;
                  return (
                    <div key={c.key} className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-slate-800">{c.label}</span>
                        <span className="text-xs font-extrabold text-blue-700">
                          {val} / {c.maxScore}
                        </span>
                      </div>
                      {c.description && (
                        <p className="text-[11px] text-slate-500 mb-2">{c.description}</p>
                      )}
                      <input
                        type="range"
                        min={0}
                        max={c.maxScore}
                        value={val}
                        onChange={(e) =>
                          handleCriterionChange(c.key, Number(e.target.value), c.maxScore)
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Overall Score & Rating */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kabuuang Marka (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={totalScore}
                    onChange={(e) => setTotalScore(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Antas ng Pagganap
                  </label>
                  <select
                    value={ratingLabel}
                    onChange={(e) => setRatingLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Awtomatiko batay sa marka</option>
                    <option value="Napakahusay">Napakahusay</option>
                    <option value="Mahusay">Mahusay</option>
                    <option value="Katamtaman">Katamtaman</option>
                    <option value="Kailangan ng Pagsasanay">Kailangan ng Pagsasanay</option>
                  </select>
                </div>
              </div>

              {/* Evaluation Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Katayuan ng Pagsusuri
                </label>
                <select
                  value={evalStatus}
                  onChange={(e) =>
                    setEvalStatus(
                      e.target.value as 'pending' | 'evaluated' | 'needs_revision'
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="evaluated">Evaluated (Nasuri na)</option>
                  <option value="needs_revision">Needs Revision (Kailangang Ulitin)</option>
                  <option value="pending">Pending Review</option>
                </select>
              </div>

              {/* Written Feedback */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Puna at Rekomendasyon para sa Mag-aaral
                </label>
                <textarea
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Magbigay ng nakatutulong na komento tungkol sa bigkas, daloy, at nilalaman ng sagot..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowResubmit}
                  onChange={(e) => setAllowResubmit(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Payagan ang mag-aaral na magsumite muli ng sagot sa tanong na ito</span>
              </label>

              <div className="space-y-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 px-4 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-sm hover:opacity-95 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Sine-save...' : 'I-save ang Pagsusuri'}</span>
                </button>

                {nextPendingId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => void handleSave(e, true)}
                    className="w-full py-2.5 px-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-semibold text-xs hover:bg-blue-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>I-save at Tumuloy sa Susunod</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
