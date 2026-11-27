import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, Mic, RotateCcw, Search } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import {
  apiFetch,
  formatDateTime,
  getDifficultyBadgeClasses,
  getDifficultyLabel,
} from '../../lib/api';
import type { AssignedQuestion, QuestionCategory } from '../../lib/types';

export function MyQuestionsPage() {
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<AssignedQuestion[]>([]);
  const [categories, setCategories] = useState<QuestionCategory[]>([]);
  const [assignmentMode, setAssignmentMode] = useState<'random' | 'manual'>('random');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'answered'>('all');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryId) params.set('categoryId', categoryId);
      if (difficulty) params.set('difficulty', difficulty);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      try {
        const res = await apiFetch<{
          assignmentMode: 'random' | 'manual';
          categories: QuestionCategory[];
          questions: AssignedQuestion[];
        }>(`/api/student/questions?${params.toString()}`);
        if (active) {
          setAssignmentMode(res.assignmentMode);
          setCategories(res.categories);
          setQuestions(res.questions);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [search, categoryId, difficulty, statusFilter]);

  return (
    <DashboardLayout
      pageTitle="My Questions"
      pageSubtitle={
        assignmentMode === 'manual'
          ? 'Mga tanong sa Tagalog na itinalaga ng Admin para sa iyo'
          : 'Mga aktibong tanong sa Filipino na maaari mong sagutin'
      }
    >
      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 shadow-xs grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Maghanap ng tanong..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-blue-500"
        >
          <option value="">Lahat ng Kategorya</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-blue-500"
        >
          <option value="">Lahat ng Antas</option>
          <option value="Easy">Easy</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'answered')}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-blue-500"
        >
          <option value="all">Lahat ng Katayuan</option>
          <option value="pending">Naghihintay ng Sagot</option>
          <option value="answered">Nasagutan Na</option>
        </select>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
          Nilo-load ang mga tanong...
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <p className="font-semibold text-slate-800">Walang nahanap na tanong</p>
          <p className="text-sm text-slate-500 mt-1">
            Subukang baguhin ang iyong filter o maghintay ng itatalagang tanong mula sa Admin.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {questions.map((q) => {
            const answered = Number(q.attempt_count || 0) > 0;
            const canResubmit = Number(q.allow_resubmit || 0) === 1;
            const locked = answered && !canResubmit;

            return (
              <div
                key={q.id}
                className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs hover:shadow-md hover:border-blue-200 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                        {q.category_name}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${getDifficultyBadgeClasses(
                          q.difficulty
                        )}`}
                      >
                        {getDifficultyLabel(q.difficulty)}
                      </span>
                    </div>
                    {locked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Nasagutan</span>
                      </span>
                    ) : canResubmit ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Maaaring Ulitin</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Naghihintay</span>
                      </span>
                    )}
                  </div>

                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-1">
                    {q.title}
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 leading-snug">
                    “{q.content}”
                  </h3>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">
                    {q.last_submitted_at
                      ? `Huling sinagutan: ${formatDateTime(q.last_submitted_at)}`
                      : `Oras ng paghahanda: ${q.prep_seconds}s`}
                  </div>
                  {locked ? (
                    <button
                      type="button"
                      onClick={() => navigate('/student/responses')}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Tingnan ang Sagot
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate(`/student/speak/${q.id}`)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-gradient text-white text-xs font-semibold shadow-xs hover:opacity-95 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>{canResubmit ? 'Sumagot Muli' : 'Sagutin Ngayon'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
