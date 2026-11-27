import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileAudio,
  ListChecks,
  Mic,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { useAuth } from '../../context/AuthContext';
import {
  apiFetch,
  formatDateTime,
  formatDuration,
  getDifficultyBadgeClasses,
  getDifficultyLabel,
  getResponseStatusMeta,
} from '../../lib/api';
import type { AssignedQuestion, VoiceResponseItem } from '../../lib/types';

interface StudentDashboardData {
  assignmentMode: 'random' | 'manual';
  defaultPrepSeconds: number;
  stats: {
    totalQuestionsAnswered: number;
    completedActivities: number;
    pendingQuestions: number;
    totalSpeakingActivities: number;
  };
  assignedQuestion: AssignedQuestion | null;
  recentResponses: VoiceResponseItem[];
  unreadNotifications: number;
}

export function StudentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [swapping, setSwapping] = useState(false);

  const loadDashboard = async () => {
    try {
      const res = await apiFetch<StudentDashboardData>('/api/student/dashboard');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleGetAnotherQuestion = async () => {
    if (!data?.assignedQuestion) return;
    setSwapping(true);
    try {
      const res = await apiFetch<{ assignedQuestion: AssignedQuestion | null }>(
        '/api/student/questions/next-random',
        {
          method: 'POST',
          body: JSON.stringify({ excludeQuestionId: data.assignedQuestion.id }),
        }
      );
      setData((prev) => (prev ? { ...prev, assignedQuestion: res.assignedQuestion } : prev));
    } finally {
      setSwapping(false);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Student Dashboard"
      pageSubtitle="Husay sa Pagsasalita, Lakas sa Pagpapahayag."
      unreadNotifications={data?.unreadNotifications ?? 0}
    >
      {/* Welcome Banner */}
      <div className="rounded-3xl bg-brand-gradient text-white p-6 sm:p-8 shadow-lg shadow-blue-900/10 relative overflow-hidden mb-7">
        <div className="absolute -right-12 -top-12 w-64 h-64 rounded-full bg-sky-300/20 blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-semibold text-sky-100 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              <span>Maligayang pagdating sa Bidang-Dila!</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
              Kumusta, {user?.fullName}!
            </h2>
            <p className="text-blue-100 text-sm sm:text-base mt-1.5 max-w-2xl">
              Handa ka na bang ipakita ang iyong kahusayan sa pagsasalita ng wikang Filipino?
              Sagutin ang mga nakatalagang tanong gamit ang iyong boses.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-blue-50">
              <span className="px-3 py-1 rounded-lg bg-white/10 border border-white/15">
                Student ID: <strong>{user?.studentIdNumber || '—'}</strong>
              </span>
              {user?.gradeLevel && (
                <span className="px-3 py-1 rounded-lg bg-white/10 border border-white/15">
                  Antas: <strong>{user.gradeLevel}</strong>
                </span>
              )}
              {user?.section && (
                <span className="px-3 py-1 rounded-lg bg-white/10 border border-white/15">
                  Seksyon: <strong>{user.section}</strong>
                </span>
              )}
              <span className="px-3 py-1 rounded-lg bg-white/10 border border-white/15">
                Email: <strong>{user?.email}</strong>
              </span>
            </div>
          </div>

          <div className="shrink-0">
            <Link
              to={
                data?.assignedQuestion
                  ? `/student/speak/${data.assignedQuestion.id}`
                  : '/student/speak'
              }
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-blue-700 font-bold text-sm shadow-md hover:bg-blue-50 transition"
            >
              <Mic className="w-5 h-5" />
              <span>Start Speaking Activity</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 4 Dashboard Info Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-7">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Questions Answered
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="font-display text-3xl font-extrabold text-slate-900">
            {loading ? '—' : data?.stats.totalQuestionsAnswered ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Mga natapos na natatanging tanong</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Completed Activities
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FileAudio className="w-5 h-5" />
            </div>
          </div>
          <div className="font-display text-3xl font-extrabold text-slate-900">
            {loading ? '—' : data?.stats.completedActivities ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Kabuuang naisumiteng voice responses</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Questions
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="font-display text-3xl font-extrabold text-slate-900">
            {loading ? '—' : data?.stats.pendingQuestions ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">Mga tanong na naghihintay ng sagot</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Speaking Activities
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <ListChecks className="w-5 h-5" />
            </div>
          </div>
          <div className="font-display text-3xl font-extrabold text-slate-900">
            {loading ? '—' : data?.stats.totalSpeakingActivities ?? 0}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Mode: {data?.assignmentMode === 'manual' ? 'Manwal na Talaga' : 'Random Assignment'}
          </p>
        </div>
      </div>

      {/* Main Content Grid: Random Question Card + Recent Responses */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-3xl border border-blue-100 shadow-sm p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                <Mic className="w-3.5 h-3.5" />
                <span>
                  {data?.assignmentMode === 'manual'
                    ? 'Nakatalagang Tanong sa Pagsasalita'
                    : 'Itinalagang Random na Tanong (Tagalog)'}
                </span>
              </span>
              {data?.assignmentMode === 'random' && data.assignedQuestion && (
                <button
                  type="button"
                  onClick={handleGetAnotherQuestion}
                  disabled={swapping}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 px-3 py-1.5 rounded-lg hover:bg-blue-50 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${swapping ? 'animate-spin' : ''}`} />
                  <span>Kumuha ng Ibang Tanong</span>
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Kinukuha ang iyong tanong...
              </div>
            ) : data?.assignedQuestion ? (
              <div className="rounded-2xl bg-brand-soft border border-blue-100 p-6">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-blue-200 text-xs font-semibold text-blue-700">
                    {data.assignedQuestion.category_name}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${getDifficultyBadgeClasses(
                      data.assignedQuestion.difficulty
                    )}`}
                  >
                    {getDifficultyLabel(data.assignedQuestion.difficulty)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">
                  {data.assignedQuestion.title}
                </div>
                <blockquote className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                  “{data.assignedQuestion.content}”
                </blockquote>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <h3 className="font-display font-bold text-slate-900">
                  {data?.assignmentMode === 'manual'
                    ? 'Wala pang nakatalagang tanong sa iyo ngayon.'
                    : 'Nasagutan mo na ang lahat ng aktibong tanong!'}
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  {data?.assignmentMode === 'manual'
                    ? 'Maghintay ng bagong tanong mula sa iyong guro o Admin.'
                    : 'Napakahusay! Maaari mong balikan ang iyong mga nakaraang tugon o maghintay ng mga bagong tanong.'}
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-slate-100">
            <Link
              to="/student/questions"
              className="text-sm font-semibold text-slate-600 hover:text-blue-700"
            >
              Tingnan lahat ng tanong →
            </Link>
            {data?.assignedQuestion && (
              <button
                type="button"
                onClick={() => navigate(`/student/speak/${data.assignedQuestion!.id}`)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-md shadow-blue-600/20 hover:opacity-95 transition cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Start Answering</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Recent Activity Summary */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Mga Kamakailang Tugon
            </h3>
            <Link
              to="/student/responses"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Tingnan lahat
            </Link>
          </div>

          {!data || data.recentResponses.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                <FileAudio className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">Wala ka pang naisumiteng tugon</p>
              <p className="text-xs text-slate-500 mt-1">
                Pindutin ang “Start Answering” upang i-record ang iyong unang sagot sa Tagalog.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentResponses.map((resp) => {
                const statusMeta = getResponseStatusMeta(resp.status);
                return (
                  <Link
                    key={resp.id}
                    to="/student/responses"
                    className="block rounded-2xl border border-slate-200/80 p-3.5 hover:border-blue-300 hover:bg-blue-50/30 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {resp.question_title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {formatDateTime(resp.submitted_at)} • {formatDuration(resp.duration_seconds)}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${statusMeta.classes}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    {resp.score !== null && (
                      <div className="mt-2 text-xs font-semibold text-blue-700">
                        Marka: {resp.score}/100 ({resp.rating_label})
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
