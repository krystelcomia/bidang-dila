import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileAudio, Search } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import {
  apiFetch,
  formatDateTime,
  formatDuration,
  getResponseStatusMeta,
} from '../../lib/api';
import type { QuestionCategory, VoiceResponseItem } from '../../lib/types';

export function AdminResponsesPage({
  defaultStatus = '',
  pageTitle = 'Student Responses',
  pageSubtitle = 'Pakinggan ang bawat voice recording at ihambing sa Tagalog na transkripsyon',
}: {
  defaultStatus?: string;
  pageTitle?: string;
  pageSubtitle?: string;
}) {
  const [responses, setResponses] = useState<VoiceResponseItem[]>([]);
  const [categories, setCategories] = useState<QuestionCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [statusFilter, setStatusFilter] = useState(defaultStatus);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    setStatusFilter(defaultStatus);
  }, [defaultStatus]);

  useEffect(() => {
    apiFetch<{ categories: QuestionCategory[] }>('/api/admin/categories').then((r) =>
      setCategories(r.categories)
    );
  }, []);

  const loadResponses = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (statusFilter) params.set('status', statusFilter);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    try {
      const res = await apiFetch<{ responses: VoiceResponseItem[] }>(
        `/api/admin/responses?${params.toString()}`
      );
      setResponses(res.responses);
    } finally {
      setLoading(false);
    }
  }, [search, categoryId, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    void loadResponses();
  }, [loadResponses]);

  return (
    <DashboardLayout pageTitle={pageTitle} pageSubtitle={pageSubtitle}>
      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Maghanap (Mag-aaral, Student ID, Tanong, Salita)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Lahat ng Kategorya</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Lahat ng Katayuan</option>
          <option value="pending_review">Naghihintay ng Pagsusuri</option>
          <option value="evaluated">Nasuri na</option>
          <option value="needs_revision">Kailangang Ulitin</option>
        </select>

        <div className="flex gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="Mula petsa"
            className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="Hanggang petsa"
            className="w-1/2 px-2 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>
      </div>

      {/* Responses Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Mag-aaral</th>
                <th className="py-3.5 px-4">Tanong / Kategorya</th>
                <th className="py-3.5 px-4">Tagal & Salita</th>
                <th className="py-3.5 px-4">Petsa</th>
                <th className="py-3.5 px-4">Katayuan</th>
                <th className="py-3.5 px-4">Marka</th>
                <th className="py-3.5 px-5 text-right">Aksyon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Nilo-load ang mga tugon...
                  </td>
                </tr>
              ) : responses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <FileAudio className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <div className="font-semibold text-slate-700">
                      Walang tugon na tumugma sa iyong filter
                    </div>
                  </td>
                </tr>
              ) : (
                responses.map((r) => {
                  const meta = getResponseStatusMeta(r.status);
                  return (
                    <tr key={r.id} className="hover:bg-blue-50/30 transition">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900">{r.student_name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {r.student_id_number}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-800 truncate">
                          {r.question_title}
                        </div>
                        <div className="text-xs text-blue-700 font-medium">{r.category_name}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        <div>{formatDuration(r.duration_seconds)}</div>
                        <div className="text-slate-400">{r.word_count} salita</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500">
                        {formatDateTime(r.submitted_at)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${meta.classes}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-blue-700">
                        {r.score !== null ? `${r.score}/100` : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <Link
                          to={`/admin/responses/${r.id}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-gradient text-white text-xs font-semibold shadow-xs hover:opacity-95"
                        >
                          <span>Pakinggan & Suriin</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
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
