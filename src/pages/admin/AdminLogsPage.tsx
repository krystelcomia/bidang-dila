import { useCallback, useEffect, useState } from 'react';
import { Activity, Search } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { apiFetch, formatDateTime } from '../../lib/api';

interface LogRow {
  id: number;
  actor_user_id: number | null;
  actor_role: string;
  actor_name: string | null;
  actor_username: string | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details_json: string;
  created_at: string;
}

export function AdminLogsPage() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (role) params.set('role', role);
    if (q.trim()) params.set('q', q.trim());
    try {
      const res = await apiFetch<{ logs: LogRow[] }>(`/api/admin/logs?${params.toString()}`);
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  }, [role, q]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardLayout
      pageTitle="Activity Logs"
      pageSubtitle="Talaan ng mga mahahalagang aksyon sa sistema ng Bidang-Dila"
    >
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Maghanap sa logs (aksyon, pangalan, detalye)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">Lahat ng Role</option>
          <option value="admin">Admin</option>
          <option value="student">Student</option>
        </select>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                <th className="py-3.5 px-5">Petsa at Oras</th>
                <th className="py-3.5 px-4">Gumawa</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Aksyon</th>
                <th className="py-3.5 px-5">Detalye</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Nilo-load ang logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    <Activity className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    Walang naitalang log.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">
                      {log.actor_name || 'Sistema'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          log.actor_role === 'admin'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {log.actor_role}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{log.action}</td>
                    <td className="py-3 px-5 text-xs text-slate-500 max-w-md truncate">
                      {log.details_json}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
