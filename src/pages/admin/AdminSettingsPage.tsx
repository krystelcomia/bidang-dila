import React, { useEffect, useState } from 'react';
import { KeyRound, Plus, Save, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { apiFetch, ApiError } from '../../lib/api';
import type { EvaluationCriterion } from '../../lib/types';

interface AdminSettingsState {
  question_assignment_mode: 'random' | 'manual';
  default_prep_seconds: number;
  allow_transcript_edit_before_submit: boolean;
  evaluation_criteria: EvaluationCriterion[];
}

export function AdminSettingsPage() {
  const [settings, setSettings] = useState<AdminSettingsState | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<{ settings: AdminSettingsState }>('/api/admin/settings').then((res) =>
      setSettings(res.settings)
    );
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: AdminSettingsState; message: string }>(
        '/api/admin/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            questionAssignmentMode: settings.question_assignment_mode,
            defaultPrepSeconds: settings.default_prep_seconds,
            allowTranscriptEditBeforeSubmit: settings.allow_transcript_edit_before_submit,
            evaluationCriteria: settings.evaluation_criteria,
          }),
        }
      );
      setSettings(res.settings);
      setMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Hindi ma-save ang settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const addCriterion = () => {
    if (!settings) return;
    setSettings({
      ...settings,
      evaluation_criteria: [
        ...settings.evaluation_criteria,
        {
          key: `pamantayan_${settings.evaluation_criteria.length + 1}`,
          label: 'Bagong Pamantayan',
          description: '',
          maxScore: 20,
        },
      ],
    });
  };

  const updateCriterion = (idx: number, patch: Partial<EvaluationCriterion>) => {
    if (!settings) return;
    const next = [...settings.evaluation_criteria];
    next[idx] = { ...next[idx], ...patch };
    setSettings({ ...settings, evaluation_criteria: next });
  };

  const removeCriterion = (idx: number) => {
    if (!settings || settings.evaluation_criteria.length <= 1) return;
    setSettings({
      ...settings,
      evaluation_criteria: settings.evaluation_criteria.filter((_, i) => i !== idx),
    });
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPassMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Hindi napalitan ang password.',
      });
    }
  };

  return (
    <DashboardLayout
      pageTitle="Platform Settings"
      pageSubtitle="I-configure ang question delivery, preparation timer, at rubric criteria"
    >
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs">
          <div className="flex items-center gap-2 mb-5">
            <SettingsIcon className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Mga Panuntunan sa Pagtatasa
            </h2>
          </div>

          {msg && (
            <div
              className={`mb-4 rounded-xl px-4 py-3 text-sm font-medium border ${
                msg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {msg.text}
            </div>
          )}

          {!settings ? (
            <p className="text-sm text-slate-400">Nilo-load ang settings...</p>
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Question Assignment Mode
                  </label>
                  <select
                    value={settings.question_assignment_mode}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        question_assignment_mode: e.target.value as 'random' | 'manual',
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="random">Random Assignment (Awtomatiko)</option>
                    <option value="manual">Manual Assignment (Itinalaga ng Admin)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Default Preparation Timer (Segundo)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={settings.default_prep_seconds}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_prep_seconds: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allow_transcript_edit_before_submit}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      allow_transcript_edit_before_submit: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>
                  Payagan ang mag-aaral na i-edit ang nabuong Tagalog transcription bago isumite
                </span>
              </label>

              {/* Evaluation Criteria Builder */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900">
                      Mga Pamantayan sa Pagmamarka (Configurable Rubric)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Kabuuang puntos:{' '}
                      <strong>
                        {settings.evaluation_criteria.reduce((a, c) => a + Number(c.maxScore || 0), 0)}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCriterion}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Magdagdag</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {settings.evaluation_criteria.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                    >
                      <div className="flex gap-3 items-center">
                        <input
                          type="text"
                          value={c.label}
                          onChange={(e) => updateCriterion(idx, { label: e.target.value })}
                          placeholder="Pamagat ng Pamantayan"
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                        />
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={c.maxScore}
                          onChange={(e) =>
                            updateCriterion(idx, { maxScore: Number(e.target.value) })
                          }
                          className="w-24 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-center font-bold"
                        />
                        {settings.evaluation_criteria.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCriterion(idx)}
                            className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Tanggalin"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={c.description}
                        onChange={(e) => updateCriterion(idx, { description: e.target.value })}
                        placeholder="Paglalarawan (opsyonal)"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-600"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Sine-save...' : 'I-save ang mga Setting'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Admin Change Password */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs h-fit">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Admin Security / Password
            </h2>
          </div>

          {passMsg && (
            <div
              className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                passMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {passMsg.text}
            </div>
          )}

          <form onSubmit={handlePasswordChange} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Kasalukuyang Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Bagong Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Kumpirmahin ang Bagong Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Palitan ang Password
            </button>
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
