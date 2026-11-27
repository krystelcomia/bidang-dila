import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Edit2,
  Eye,
  PlusCircle,
  Search,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { AudioPlayer } from '../../components/AudioPlayer';
import { DashboardLayout } from '../../components/Layout';
import { Modal } from '../../components/Modal';
import { apiFetch, ApiError, formatDateTime, formatDuration, getResponseStatusMeta } from '../../lib/api';
import type { AssignedQuestion, VoiceResponseItem } from '../../lib/types';

interface StudentRow {
  id: number;
  email: string;
  username: string;
  full_name: string;
  status: 'active' | 'inactive';
  last_login_at: string | null;
  created_at: string;
  student_id_number: string;
  grade_level: string;
  section: string;
  bio: string;
  total_responses: number;
  questions_answered: number;
  avg_score: number | null;
}

export function AdminStudentsPage() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [selectedStudent, setSelectedStudent] = useState<{
    student: StudentRow;
    responses: VoiceResponseItem[];
  } | null>(null);
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);
  const [deletingStudent, setDeletingStudent] = useState<StudentRow | null>(null);
  const [assignModalStudent, setAssignModalStudent] = useState<StudentRow | null>(null);
  const [allQuestions, setAllQuestions] = useState<AssignedQuestion[]>([]);
  const [assignQuestionId, setAssignQuestionId] = useState('');
  const [assignAllowResubmit, setAssignAllowResubmit] = useState(false);

  const [editForm, setEditForm] = useState({
    fullName: '',
    studentIdNumber: '',
    email: '',
    username: '',
    gradeLevel: '',
    section: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (statusFilter) params.set('status', statusFilter);
    try {
      const res = await apiFetch<{ students: StudentRow[] }>(
        `/api/admin/students?${params.toString()}`
      );
      setStudents(res.students);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const openProfile = async (studentId: number) => {
    const res = await apiFetch<{ student: StudentRow; responses: VoiceResponseItem[] }>(
      `/api/admin/students/${studentId}`
    );
    setSelectedStudent(res);
  };

  const openEdit = (s: StudentRow) => {
    setActionErr(null);
    setEditingStudent(s);
    setEditForm({
      fullName: s.full_name,
      studentIdNumber: s.student_id_number || '',
      email: s.email,
      username: s.username,
      gradeLevel: s.grade_level || '',
      section: s.section || '',
      status: s.status,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setActionErr(null);
    try {
      await apiFetch(`/api/admin/students/${editingStudent.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      setEditingStudent(null);
      setActionMsg('Matagumpay na na-update ang impormasyon ng mag-aaral.');
      void loadStudents();
    } catch (err) {
      setActionErr(err instanceof ApiError ? err.message : 'Hindi ma-update ang mag-aaral.');
    }
  };

  const toggleStatus = async (s: StudentRow) => {
    const nextStatus = s.status === 'active' ? 'inactive' : 'active';
    await apiFetch(`/api/admin/students/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    setActionMsg(
      `${s.full_name} ay ${nextStatus === 'active' ? 'aktibo na ngayon' : 'na-deactivate na'}.`
    );
    void loadStudents();
  };

  const handleDelete = async () => {
    if (!deletingStudent) return;
    await apiFetch(`/api/admin/students/${deletingStudent.id}`, { method: 'DELETE' });
    setDeletingStudent(null);
    setActionMsg('Tuluyang nabura ang account ng mag-aaral.');
    void loadStudents();
  };

  const openAssignModal = async (s: StudentRow) => {
    setAssignModalStudent(s);
    setAssignAllowResubmit(false);
    const qRes = await apiFetch<{ questions: AssignedQuestion[] }>(
      '/api/admin/questions?status=active&published=true'
    );
    setAllQuestions(qRes.questions);
    setAssignQuestionId(qRes.questions[0] ? String(qRes.questions[0].id) : '');
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalStudent || !assignQuestionId) return;
    await apiFetch(`/api/admin/students/${assignModalStudent.id}/assign-question`, {
      method: 'POST',
      body: JSON.stringify({
        questionId: Number(assignQuestionId),
        allowResubmit: assignAllowResubmit,
      }),
    });
    setAssignModalStudent(null);
    setActionMsg('Matagumpay na naitalaga ang tanong sa mag-aaral.');
  };

  return (
    <DashboardLayout
      pageTitle="Student Accounts"
      pageSubtitle="Pamahalaan ang lahat ng rehistradong account ng mga mag-aaral"
    >
      {actionMsg && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{actionMsg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-xs font-bold underline cursor-pointer"
          >
            Isara
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 flex flex-wrap gap-3 items-center justify-between">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Maghanap gamit ang pangalan, Student ID, o email..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Lahat ng Katayuan</option>
          <option value="active">Active Lamang</option>
          <option value="inactive">Inactive Lamang</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">Mag-aaral</th>
                <th className="py-3.5 px-4">Student ID</th>
                <th className="py-3.5 px-4">Katayuan</th>
                <th className="py-3.5 px-4">Mga Tugon</th>
                <th className="py-3.5 px-4">Avg. Marka</th>
                <th className="py-3.5 px-4">Petsa ng Pagrehistro</th>
                <th className="py-3.5 px-5 text-right">Mga Aksyon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Nilo-load ang mga mag-aaral...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Walang nahanap na rehistradong mag-aaral.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-blue-50/25 transition">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900">{s.full_name}</div>
                      <div className="text-xs text-slate-500">
                        {s.email} • @{s.username}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-700">
                      {s.student_id_number}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          s.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {s.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-800">
                      {s.total_responses}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-blue-700">
                      {s.avg_score !== null ? `${Number(s.avg_score).toFixed(1)}` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {formatDateTime(s.created_at)}
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openProfile(s.id)}
                          title="Tingnan ang Profile at mga Sagot"
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openAssignModal(s)}
                          title="Magtalaga ng Tanong"
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 cursor-pointer"
                        >
                          <PlusCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          title="I-edit"
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleStatus(s)}
                          title={s.status === 'active' ? 'I-deactivate' : 'I-activate'}
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-amber-700 hover:border-amber-300 cursor-pointer"
                        >
                          {s.status === 'active' ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingStudent(s)}
                          title="Burahin"
                          className="p-2 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Profile & Response History Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.student.full_name || 'Profile ng Mag-aaral'}
        subtitle={
          selectedStudent
            ? `${selectedStudent.student.student_id_number} • ${selectedStudent.student.email}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {selectedStudent && (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-3 gap-3 bg-slate-50 rounded-2xl p-4 text-xs">
              <div>
                <span className="text-slate-500">Username:</span>{' '}
                <strong>@{selectedStudent.student.username}</strong>
              </div>
              <div>
                <span className="text-slate-500">Antas / Seksyon:</span>{' '}
                <strong>
                  {selectedStudent.student.grade_level || '—'}{' '}
                  {selectedStudent.student.section ? `/ ${selectedStudent.student.section}` : ''}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Nakarehistro:</span>{' '}
                <strong>{formatDateTime(selectedStudent.student.created_at)}</strong>
              </div>
            </div>

            <div>
              <h4 className="font-display font-bold text-slate-900 mb-3">
                Kasaysayan ng mga Naisumiteng Tugon ({selectedStudent.responses.length})
              </h4>
              {selectedStudent.responses.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">Wala pang naisumiteng tugon.</p>
              ) : (
                <div className="space-y-4">
                  {selectedStudent.responses.map((resp) => {
                    const meta = getResponseStatusMeta(resp.status);
                    return (
                      <div
                        key={resp.id}
                        className="rounded-2xl border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm text-slate-900">
                              {resp.question_title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {formatDateTime(resp.submitted_at)} •{' '}
                              {formatDuration(resp.duration_seconds)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${meta.classes}`}
                            >
                              {meta.label}
                            </span>
                            <Link
                              to={`/admin/responses/${resp.id}`}
                              className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                            >
                              Buksan at Suriin
                            </Link>
                          </div>
                        </div>
                        <AudioPlayer
                          src={`/api/responses/${resp.id}/audio`}
                          knownDurationSeconds={resp.duration_seconds}
                        />
                        <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3">
                          {resp.final_transcript || '(Walang transkripsyon)'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Student Modal */}
      <Modal
        open={Boolean(editingStudent)}
        onClose={() => setEditingStudent(null)}
        title="I-edit ang Account ng Mag-aaral"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {actionErr && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {actionErr}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Buong Pangalan</label>
              <input
                type="text"
                value={editForm.fullName}
                onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Student ID</label>
              <input
                type="text"
                value={editForm.studentIdNumber}
                onChange={(e) => setEditForm((f) => ({ ...f, studentIdNumber: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
              <input
                type="text"
                value={editForm.username}
                onChange={(e) => setEditForm((f) => ({ ...f, username: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Antas</label>
              <input
                type="text"
                value={editForm.gradeLevel}
                onChange={(e) => setEditForm((f) => ({ ...f, gradeLevel: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Seksyon</label>
              <input
                type="text"
                value={editForm.section}
                onChange={(e) => setEditForm((f) => ({ ...f, section: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Katayuan</label>
            <select
              value={editForm.status}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, status: e.target.value as 'active' | 'inactive' }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingStudent(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 cursor-pointer"
            >
              Kanselahin
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-gradient text-white text-sm font-semibold cursor-pointer"
            >
              I-save
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Question Modal */}
      <Modal
        open={Boolean(assignModalStudent)}
        onClose={() => setAssignModalStudent(null)}
        title={`Magtalaga ng Tanong kay ${assignModalStudent?.full_name || ''}`}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pumili ng Tanong
            </label>
            <select
              value={assignQuestionId}
              onChange={(e) => setAssignQuestionId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {allQuestions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.category_name})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={assignAllowResubmit}
              onChange={(e) => setAssignAllowResubmit(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Payagan ang muling pagsusumite kung nasagutan na dati</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignModalStudent(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
            >
              Isara
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-gradient text-white text-sm font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Italaga</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingStudent)}
        onClose={() => setDeletingStudent(null)}
        title="Kumpirmahin ang Pagbura"
      >
        <p className="text-sm text-slate-600 mb-5">
          Sigurado ka bang nais mong burahin ang account ni{' '}
          <strong>{deletingStudent?.full_name}</strong>? Mabubura rin ang lahat ng kanyang voice
          recordings at pagsusuri.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeletingStudent(null)}
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold cursor-pointer"
          >
            Kanselahin
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
          >
            Burahin nang Tuluyan
          </button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
