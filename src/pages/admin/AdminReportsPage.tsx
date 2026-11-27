import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { apiFetch, formatDateTime, formatDuration, getResponseStatusMeta } from '../../lib/api';
import type { QuestionCategory, VoiceResponseItem } from '../../lib/types';

interface ReportPayload {
  summary: {
    totalRegisteredStudents: number;
    totalActiveStudents: number;
    participatingStudents: number;
    totalQuestionsCreated: number;
    filteredResponsesCount: number;
    evaluatedCount: number;
    unevaluatedCount: number;
    averageScore: number | null;
  };
  studentSummaries: Array<{
    id: number;
    fullName: string;
    studentIdNumber: string;
    email: string;
    status: string;
    submittedCount: number;
    evaluatedCount: number;
    pendingCount: number;
    totalSpeakingSeconds: number;
    averageScore: number | null;
  }>;
  responses: VoiceResponseItem[];
}

export function AdminReportsPage() {
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [students, setStudents] = useState<Array<{ id: number; full_name: string }>>([]);
  const [questions, setQuestions] = useState<Array<{ id: number; title: string }>>([]);
  const [categories, setCategories] = useState<QuestionCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [studentUserId, setStudentUserId] = useState('');
  const [questionId, setQuestionId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<{ students: Array<{ id: number; full_name: string }> }>('/api/admin/students'),
      apiFetch<{ questions: Array<{ id: number; title: string }> }>('/api/admin/questions'),
      apiFetch<{ categories: QuestionCategory[] }>('/api/admin/categories'),
    ]).then(([sRes, qRes, cRes]) => {
      setStudents(sRes.students);
      setQuestions(qRes.questions);
      setCategories(cRes.categories);
    });
  }, []);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (studentUserId) params.set('studentUserId', studentUserId);
    if (questionId) params.set('questionId', questionId);
    if (categoryId) params.set('categoryId', categoryId);
    if (status) params.set('status', status);
    return params;
  }, [dateFrom, dateTo, studentUserId, questionId, categoryId, status]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ReportPayload>(`/api/admin/reports?${buildParams().toString()}`);
      setReport(res);
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const triggerExport = (format: 'xlsx' | 'pdf') => {
    const params = buildParams();
    params.set('format', format);
    window.open(`/api/admin/reports/export?${params.toString()}`, '_blank');
  };

  return (
    <DashboardLayout
      pageTitle="Reports and Analytics"
      pageSubtitle="Bumuo ng detalyadong ulat at i-export bilang Excel o PDF"
    >
      {/* Filters & Export Buttons */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 mb-6 space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mula Petsa</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Hanggang Petsa
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mag-aaral</label>
            <select
              value={studentUserId}
              onChange={(e) => setStudentUserId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Lahat</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tanong</label>
            <select
              value={questionId}
              onChange={(e) => setQuestionId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Lahat</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kategorya</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Lahat</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Katayuan</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Lahat</option>
              <option value="evaluated">Nasuri na</option>
              <option value="pending_review">Naghihintay</option>
              <option value="needs_revision">Kailangang Ulitin</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
              setStudentUserId('');
              setQuestionId('');
              setCategoryId('');
              setStatus('');
            }}
            className="text-xs font-semibold text-slate-500 hover:text-blue-700 cursor-pointer"
          >
            I-reset ang mga filter
          </button>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => triggerExport('xlsx')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => triggerExport('pdf')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold hover:opacity-95 shadow-xs cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF (.pdf)</span>
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Report Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Rehistrado / Lumahok</div>
          <div className="font-display text-2xl font-extrabold text-slate-900 mt-1">
            {loading
              ? '—'
              : `${report?.summary.totalRegisteredStudents ?? 0} / ${
                  report?.summary.participatingStudents ?? 0
                }`}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Nalikhang Tanong</div>
          <div className="font-display text-2xl font-extrabold text-slate-900 mt-1">
            {loading ? '—' : report?.summary.totalQuestionsCreated ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Nasuri / Naghihintay</div>
          <div className="font-display text-2xl font-extrabold text-slate-900 mt-1">
            {loading
              ? '—'
              : `${report?.summary.evaluatedCount ?? 0} / ${
                  report?.summary.unevaluatedCount ?? 0
                }`}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Karaniwang Marka</div>
          <div className="font-display text-2xl font-extrabold text-blue-700 mt-1">
            {loading
              ? '—'
              : report?.summary.averageScore !== null &&
                  report?.summary.averageScore !== undefined
                ? `${report.summary.averageScore}%`
                : 'Wala pa'}
          </div>
        </div>
      </div>

      {/* Student Activity Summary Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">
            Buod ng Pagganap ng mga Mag-aaral
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                <th className="py-3 px-5">Mag-aaral</th>
                <th className="py-3 px-4">Student ID</th>
                <th className="py-3 px-4">Naisumite</th>
                <th className="py-3 px-4">Nasuri</th>
                <th className="py-3 px-4">Kabuuang Oras</th>
                <th className="py-3 px-5">Karaniwang Marka</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!report || report.studentSummaries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Walang datos ng mag-aaral.
                  </td>
                </tr>
              ) : (
                report.studentSummaries.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-5 font-semibold text-slate-900">{s.fullName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">
                      {s.studentIdNumber}
                    </td>
                    <td className="py-3 px-4">{s.submittedCount}</td>
                    <td className="py-3 px-4">{s.evaluatedCount}</td>
                    <td className="py-3 px-4">{formatDuration(s.totalSpeakingSeconds)}</td>
                    <td className="py-3 px-5 font-bold text-blue-700">
                      {s.averageScore !== null ? `${s.averageScore}/100` : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filtered Responses Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">
            Detalyadong Tala ng mga Tugon ({report?.responses.length ?? 0})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                <th className="py-3 px-5">Mag-aaral</th>
                <th className="py-3 px-4">Tanong</th>
                <th className="py-3 px-4">Kategorya</th>
                <th className="py-3 px-4">Petsa</th>
                <th className="py-3 px-4">Katayuan</th>
                <th className="py-3 px-5">Marka</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!report || report.responses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Walang naisumiteng tugon sa kasalukuyang filter.
                  </td>
                </tr>
              ) : (
                report.responses.map((r) => {
                  const meta = getResponseStatusMeta(r.status);
                  return (
                    <tr key={r.id}>
                      <td className="py-3 px-5 font-semibold text-slate-900">{r.student_name}</td>
                      <td className="py-3 px-4 text-slate-700">{r.question_title}</td>
                      <td className="py-3 px-4 text-xs text-blue-700 font-medium">
                        {r.category_name}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {formatDateTime(r.submitted_at)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${meta.classes}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-5 font-bold text-blue-700">
                        {r.score !== null ? `${r.score}/100` : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
