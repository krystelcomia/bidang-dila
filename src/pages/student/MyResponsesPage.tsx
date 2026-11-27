import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, FileAudio, MessageSquare, Mic, RotateCcw } from 'lucide-react';
import { AudioPlayer } from '../../components/AudioPlayer';
import { DashboardLayout } from '../../components/Layout';
import {
  apiFetch,
  formatDateTime,
  formatDuration,
  getDifficultyBadgeClasses,
  getResponseStatusMeta,
} from '../../lib/api';
import type { VoiceResponseItem } from '../../lib/types';

export function MyResponsesPage() {
  const navigate = useNavigate();
  const [responses, setResponses] = useState<VoiceResponseItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ responses: VoiceResponseItem[] }>('/api/student/responses')
      .then((res) => setResponses(res.responses))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout
      pageTitle="My Responses"
      pageSubtitle="Pakinggan ang iyong mga naisumiteng voice recording at tingnan ang pagsusuri ng Admin"
    >
      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
          Nilo-load ang iyong mga tugon...
        </div>
      ) : responses.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <FileAudio className="w-7 h-7" />
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Wala ka pang naisumiteng tugon
          </h2>
          <p className="text-sm text-slate-500 mt-1 mb-6">
            Pumunta sa Speaking Activity upang sagutin ang iyong unang tanong sa Filipino.
          </p>
          <Link
            to="/student/speak"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold"
          >
            <Mic className="w-4 h-4" />
            <span>Magsimulang Magsalita</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {responses.map((resp) => {
            const statusMeta = getResponseStatusMeta(resp.status);
            let criteriaScores: Record<string, number> = {};
            try {
              criteriaScores = JSON.parse(resp.criteria_scores_json || '{}');
            } catch {
              criteriaScores = {};
            }

            return (
              <div
                key={resp.id}
                className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-7 space-y-5"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                        {resp.category_name}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${getDifficultyBadgeClasses(
                          resp.difficulty
                        )}`}
                      >
                        {resp.difficulty}
                      </span>
                      <span className="text-xs text-slate-500">
                        Attempt #{resp.attempt_number} • {formatDateTime(resp.submitted_at)}
                      </span>
                    </div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                      “{resp.question_content}”
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full border text-xs font-bold ${statusMeta.classes}`}
                    >
                      {statusMeta.label}
                    </span>
                    {resp.allow_resubmit === 1 && (
                      <button
                        type="button"
                        onClick={() => navigate(`/student/speak/${resp.question_id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Magsumite Muli</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Audio + Transcription Grid */}
                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 space-y-3">
                    <AudioPlayer
                      src={`/api/responses/${resp.id}/audio`}
                      knownDurationSeconds={resp.duration_seconds}
                      title={`Voice Recording (${formatDuration(resp.duration_seconds)})`}
                    />
                    <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5 text-xs text-slate-600 flex flex-wrap justify-between gap-2">
                      <span>Wika: <strong>{resp.language_code}</strong></span>
                      <span>Bilang ng Salita: <strong>{resp.word_count}</strong></span>
                    </div>
                  </div>

                  <div className="lg:col-span-7">
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                      Transkripsyon ng Sagot
                    </div>
                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm leading-relaxed text-slate-800 min-h-[100px]">
                      {resp.final_transcript || (
                        <span className="italic text-slate-400">
                          (Walang naitalang tekstong transkripsyon para sa recording na ito.)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Evaluation & Feedback */}
                {(resp.evaluation_status !== 'pending' || resp.feedback_text) && (
                  <div className="rounded-2xl bg-brand-soft border border-blue-200/80 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 font-display font-bold text-slate-900">
                        <Award className="w-5 h-5 text-blue-600" />
                        <span>Pagsusuri at Puna ng Admin</span>
                      </div>
                      {resp.score !== null && (
                        <div className="flex items-center gap-2">
                          <span className="px-3 py-1 rounded-xl bg-blue-600 text-white text-sm font-extrabold">
                            {resp.score} / 100
                          </span>
                          {resp.rating_label && (
                            <span className="text-xs font-bold text-blue-800">
                              {resp.rating_label}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {Object.keys(criteriaScores).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(criteriaScores).map(([key, val]) => (
                          <span
                            key={key}
                            className="px-3 py-1 rounded-lg bg-white border border-blue-100 text-xs font-semibold text-slate-700"
                          >
                            {key}: <strong className="text-blue-700">{val}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {resp.feedback_text && (
                      <div className="bg-white rounded-xl border border-blue-100 p-3.5 text-sm text-slate-700 flex items-start gap-2.5">
                        <MessageSquare className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <p className="whitespace-pre-wrap">{resp.feedback_text}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
