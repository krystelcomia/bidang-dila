import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  Edit2,
  Eye,
  EyeOff,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import {
  apiFetch,
  ApiError,
  formatDateTime,
  getDifficultyBadgeClasses,
  getResponseStatusMeta,
} from '../../lib/api';
import type { QuestionCategory, QuestionDifficulty, QuestionStatus } from '../../lib/types';

interface AdminQuestionRow {
  id: number;
  title: string;
  content: string;
  category_id: number;
  category_name: string;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  is_published: number;
  prep_seconds: number;
  created_at: string;
  response_count: number;
  unique_students_count: number;
}

export function AdminQuestionsPage() {
  const [questions, setQuestions] = useState<AdminQuestionRow[]>([]);
  const [categories, setCategories] = useState<QuestionCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    categoryId: '',
    difficulty: 'Intermediate' as QuestionDifficulty,
    status: 'active' as QuestionStatus,
    isPublished: true,
    prepSeconds: 15,
  });
  const [formError, setFormError] = useState<string | null>(null);

  const [responsesModal, setResponsesModal] = useState<{
    question: AdminQuestionRow;
    responses: Array<{
      id: number;
      student_name: string;
      student_id_number: string;
      status: string;
      score: number | null;
      final_transcript: string;
      submitted_at: string;
    }>;
  } | null>(null);

  const [assignModalQ, setAssignModalQ] = useState<AdminQuestionRow | null>(null);
  const [studentsList, setStudentsList] = useState<
    Array<{ id: number; full_name: string; student_id_number: string; status: string }>
  >([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [assignAllActive, setAssignAllActive] = useState(false);
  const [deletingQ, setDeletingQ] = useState<AdminQuestionRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    const res = await apiFetch<{ categories: QuestionCategory[] }>('/api/admin/categories');
    setCategories(res.categories);
  }, []);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (difficulty) params.set('difficulty', difficulty);
    if (statusFilter) params.set('status', statusFilter);

    try {
      const res = await apiFetch<{ questions: AdminQuestionRow[] }>(
        `/api/admin/questions?${params.toString()}`
      );
      setQuestions(res.questions);
    } finally {
      setLoading(false);
    }
  }, [search, categoryId, difficulty, statusFilter]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      title: '',
      content: '',
      categoryId: categories[0] ? String(categories[0].id) : '',
      difficulty: 'Intermediate',
      status: 'active',
      isPublished: true,
      prepSeconds: 15,
    });
    setFormOpen(true);
  };

  const openEditModal = (q: AdminQuestionRow) => {
    setEditingId(q.id);
    setFormError(null);
    setForm({
      title: q.title,
      content: q.content,
      categoryId: String(q.category_id),
      difficulty: q.difficulty,
      status: q.status,
      isPublished: Number(q.is_published) === 1,
      prepSeconds: q.prep_seconds,
    });
    setFormOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim() || !form.content.trim() || !form.categoryId) {
      setFormError('Pakipunan ang pamagat, tanong sa Filipino, at kategorya.');
      return;
    }

    try {
      const payload = {
        ...form,
        categoryId: Number(form.categoryId),
        prepSeconds: Number(form.prepSeconds),
      };
      if (editingId) {
        await apiFetch(`/api/admin/questions/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setToast('Na-update na ang tanong.');
      } else {
        await apiFetch('/api/admin/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setToast('Matagumpay na naidagdag ang bagong tanong.');
      }
      setFormOpen(false);
      void loadQuestions();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Hindi ma-save ang tanong.');
    }
  };

  const quickPatch = async (q: AdminQuestionRow, patch: Record<string, unknown>, msg: string) => {
    await apiFetch(`/api/admin/questions/${q.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setToast(msg);
    void loadQuestions();
  };

  const openQuestionResponses = async (q: AdminQuestionRow) => {
    const res = await apiFetch<{
      question: AdminQuestionRow;
      responses: Array<{
        id: number;
        student_name: string;
        student_id_number: string;
        status: string;
        score: number | null;
        final_transcript: string;
        submitted_at: string;
      }>;
    }>(`/api/admin/questions/${q.id}`);
    setResponsesModal(res);
  };

  const openAssignModal = async (q: AdminQuestionRow) => {
    setAssignModalQ(q);
    setSelectedStudentIds([]);
    setAssignAllActive(false);
    const res = await apiFetch<{
      students: Array<{ id: number; full_name: string; student_id_number: string; status: string }>;
    }>('/api/admin/students?status=active');
    setStudentsList(res.students);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalQ) return;
    const res = await apiFetch<{ message: string }>(`/api/admin/questions/${assignModalQ.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({
        assignAllActive,
        studentIds: selectedStudentIds,
      }),
    });
    setAssignModalQ(null);
    setToast(res.message);
  };

  const handleDelete = async () => {
    if (!deletingQ) return;
    await apiFetch(`/api/admin/questions/${deletingQ.id}`, { method: 'DELETE' });
    setDeletingQ(null);
    setToast('Nabura na ang tanong.');
    void loadQuestions();
  };

  return (
    <DashboardLayout
      pageTitle="Question Management"
      pageSubtitle="Lumikha, mag-publish, at pamahalaan ang mga tanong sa wikang Filipino"
    >
      {toast && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-bold underline cursor-pointer"
          >
            Isara
          </button>
        </div>
      )}

      {/* Top Controls */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px]">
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
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="">Lahat ng Antas</option>
            <option value="Easy">Easy</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="">Lahat ng Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold shadow-sm hover:opacity-95 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Bagong Tanong</span>
        </button>
      </div>

      {/* Questions List */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
          Nilo-load ang mga tanong...
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
          Walang tanong na tumugma sa iyong filter.
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q) => (
            <div
              key={q.id}
              className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-xs hover:border-blue-200 transition"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                      {q.category_name}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${getDifficultyBadgeClasses(
                        q.difficulty
                      )}`}
                    >
                      {q.difficulty}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        q.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : q.status === 'archived'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {q.status.toUpperCase()}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        Number(q.is_published) === 1
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {Number(q.is_published) === 1 ? 'Published' : 'Draft / Unpublished'}
                    </span>
                  </div>

                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {q.title}
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">“{q.content}”</h3>
                  <div className="text-xs text-slate-500 flex flex-wrap gap-4">
                    <span>Nalikha: {formatDateTime(q.created_at)}</span>
                    <span>Oras ng Paghahanda: {q.prep_seconds}s</span>
                    <button
                      type="button"
                      onClick={() => void openQuestionResponses(q)}
                      className="text-blue-600 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {q.unique_students_count} mag-aaral sumagot ({q.response_count} tugon)
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openAssignModal(q)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-700 text-xs font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Italaga</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void quickPatch(
                        q,
                        { isPublished: Number(q.is_published) !== 1 },
                        Number(q.is_published) === 1
                          ? 'Na-unpublish ang tanong.'
                          : 'Na-publish na ang tanong para sa mga mag-aaral!'
                      )
                    }
                    title={Number(q.is_published) === 1 ? 'I-unpublish' : 'I-publish'}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 cursor-pointer"
                  >
                    {Number(q.is_published) === 1 ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void quickPatch(
                        q,
                        { status: q.status === 'active' ? 'archived' : 'active' },
                        q.status === 'active' ? 'Nai-archive ang tanong.' : 'Na-activate muli ang tanong.'
                      )
                    }
                    title={q.status === 'active' ? 'I-archive' : 'I-activate'}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-amber-700 hover:border-amber-300 cursor-pointer"
                  >
                    {q.status === 'active' ? (
                      <Archive className="w-4 h-4" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(q)}
                    title="I-edit"
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 cursor-pointer"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingQ(q)}
                    title="Burahin"
                    className="p-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Question Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'I-edit ang Tanong (Tagalog)' : 'Magdagdag ng Bagong Tanong (Tagalog)'}
        subtitle="Siguraduhing natural at wasto ang balarilang Filipino ng tanong."
      >
        <form onSubmit={handleSaveQuestion} className="space-y-4">
          {formError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pamagat ng Tanong (Question Title)
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Hal. Kahalagahan ng Wikang Pambansa"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Nilalaman ng Tanong sa Filipino (Question Content)
            </label>
            <textarea
              rows={3}
              value={form.content}
              onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              placeholder="Hal. Bakit mahalagang mahalin at gamitin ang wikang Filipino sa makabagong panahon?"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Kategorya</label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Antas ng Hirap (Difficulty)
              </label>
              <select
                value={form.difficulty}
                onChange={(e) =>
                  setForm((f) => ({ ...f, difficulty: e.target.value as QuestionDifficulty }))
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Easy">Easy</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as QuestionStatus }))
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Oras ng Paghahanda (Segundo)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                value={form.prepSeconds}
                onChange={(e) => setForm((f) => ({ ...f, prepSeconds: Number(e.target.value) }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPublished}
              onChange={(e) => setForm((f) => ({ ...f, isPublished: e.target.checked }))}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>I-publish agad upang makita at masagutan ng mga mag-aaral</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
            >
              Kanselahin
            </button>
            <button
              type="submit"
              className="px-6 py-2 rounded-xl bg-brand-gradient text-white text-sm font-semibold cursor-pointer"
            >
              {editingId ? 'I-update ang Tanong' : 'I-save at Idagdag'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Associated Responses Modal */}
      <Modal
        open={Boolean(responsesModal)}
        onClose={() => setResponsesModal(null)}
        title={`Mga Tugon: ${responsesModal?.question.title || ''}`}
        subtitle={responsesModal?.question.content}
        maxWidth="max-w-2xl"
      >
        {responsesModal && (
          <div className="space-y-3">
            {responsesModal.responses.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                Wala pang mag-aaral na sumasagot sa tanong na ito.
              </p>
            ) : (
              responsesModal.responses.map((r) => {
                const meta = getResponseStatusMeta(r.status);
                return (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900">
                        {r.student_name} ({r.student_id_number})
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {r.final_transcript || '(Walang transkripsyon)'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${meta.classes}`}
                      >
                        {meta.label}
                      </span>
                      <Link
                        to={`/admin/responses/${r.id}`}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                      >
                        Pakinggan
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </Modal>

      {/* Assign Question Modal */}
      <Modal
        open={Boolean(assignModalQ)}
        onClose={() => setAssignModalQ(null)}
        title={`Italaga ang Tanong: ${assignModalQ?.title || ''}`}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <label className="flex items-center gap-2 text-sm font-semibold text-blue-700 cursor-pointer p-3 rounded-xl bg-blue-50 border border-blue-200">
            <input
              type="checkbox"
              checked={assignAllActive}
              onChange={(e) => setAssignAllActive(e.target.checked)}
              className="rounded border-blue-300 text-blue-600"
            />
            <span>Italaga sa LAHAT ng aktibong mag-aaral ({studentsList.length})</span>
          </label>

          {!assignAllActive && (
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {studentsList.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  Walang aktibong rehistradong mag-aaral.
                </p>
              ) : (
                studentsList.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedStudentIds((prev) =>
                            checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                          )
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="font-medium text-slate-800">{s.full_name}</span>
                      <span className="text-xs text-slate-400 ml-auto">{s.student_id_number}</span>
                    </label>
                  );
                })
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAssignModalQ(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
            >
              Isara
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-gradient text-white text-sm font-semibold cursor-pointer"
            >
              Kumpirmahin ang Pagtatalaga
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deletingQ)}
        onClose={() => setDeletingQ(null)}
        title="Burahin ang Tanong"
      >
        <p className="text-sm text-slate-600 mb-5">
          Sigurado ka bang nais mong burahin ang tanong na <strong>{deletingQ?.title}</strong>?
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeletingQ(null)}
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
          >
            Kanselahin
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold cursor-pointer"
          >
            Burahin
          </button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
