import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  FileAudio,
  UserCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { apiFetch, formatDateTime, formatDuration } from '../../lib/api';
import type { NotificationItem } from '../../lib/types';

interface AdminDashboardData {
  stats: {
    totalRegisteredStudents: number;
    totalActiveStudents: number;
    totalQuestions: number;
    activeQuestions: number;
    totalSubmittedResponses: number;
    pendingEvaluations: number;
    completedEvaluations: number;
    needsRevisionCount: number;
    unreadNotifications: number;
  };
  charts: {
    responsesOverTime: Array<{ date: string; label: string; count: number }>;
    studentParticipation: {
      participatedActive: number;
      notParticipatedActive: number;
      inactiveStudents: number;
      evaluatedResponses: number;
      pendingResponses: number;
      needsRevisionResponses: number;
    };
    mostAnsweredQuestions: Array<{
      id: number;
      title: string;
      difficulty: string;
      category_name: string;
      response_count: number;
      avg_score: number | null;
    }>;
    categoryTrends: Array<{
      id: number;
      category_name: string;
      question_count: number;
      response_count: number;
      avg_score: number | null;
    }>;
  };
  recentPendingResponses: Array<{
    id: number;
    duration_seconds: number;
    status: string;
    submitted_at: string;
    student_name: string;
    student_id_number: string;
    question_title: string;
    category_name: string;
    word_count: number;
  }>;
  recentNotifications: NotificationItem[];
}

export function AdminDashboard() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AdminDashboardData>('/api/admin/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const participationPieData = data
    ? [
        {
          name: 'Lumahok na Aktibong Mag-aaral',
          value: data.charts.studentParticipation.participatedActive,
          color: '#2563EB',
        },
        {
          name: 'Aktibo (Wala pang Sagot)',
          value: data.charts.studentParticipation.notParticipatedActive,
          color: '#38BDF8',
        },
        {
          name: 'Hindi Aktibo',
          value: data.charts.studentParticipation.inactiveStudents,
          color: '#CBD5E1',
        },
      ].filter((d) => d.value > 0)
    : [];

  const statCards = [
    {
      label: 'Total Registered Students',
      value: data?.stats.totalRegisteredStudents ?? 0,
      icon: Users,
      tone: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Total Active Students',
      value: data?.stats.totalActiveStudents ?? 0,
      icon: UserCheck,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Total Questions',
      value: data?.stats.totalQuestions ?? 0,
      sub: `${data?.stats.activeQuestions ?? 0} aktibo & naka-publish`,
      icon: BookOpenCheck,
      tone: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Total Submitted Responses',
      value: data?.stats.totalSubmittedResponses ?? 0,
      icon: FileAudio,
      tone: 'bg-cyan-50 text-cyan-700',
    },
    {
      label: 'Pending Evaluations',
      value: data?.stats.pendingEvaluations ?? 0,
      icon: Clock,
      tone: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Completed Evaluations',
      value: data?.stats.completedEvaluations ?? 0,
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <DashboardLayout
      pageTitle="Admin Dashboard"
      pageSubtitle="Pangkalahatang kontrol at analytics ng Bidang-Dila"
      unreadNotifications={data?.stats.unreadNotifications ?? 0}
    >
      {/* 6 Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-7">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs hover:shadow-md transition"
            >
              <div className="flex items-center justify-between mb-2">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="font-display text-2xl font-extrabold text-slate-900">
                {loading ? '—' : c.value}
              </div>
              <div className="text-xs font-semibold text-slate-600 mt-0.5">{c.label}</div>
              {c.sub && <div className="text-[11px] text-slate-400 mt-0.5">{c.sub}</div>}
            </div>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-8 min-w-0 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Naisumiteng Tugon sa Nakalipas na 14 na Araw
              </h2>
              <p className="text-xs text-slate-500">
                Bilang ng voice responses na natanggap bawat araw
              </p>
            </div>
          </div>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={data?.charts.responsesOverTime || []}>
                <defs>
                  <linearGradient id="respGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="Tugon"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#respGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 min-w-0 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs flex flex-col">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Pakikilahok ng mga Mag-aaral
          </h2>
          <p className="text-xs text-slate-500 mb-3">
            Proporsyon ng aktibong lumahok sa gawain
          </p>
          {participationPieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Wala pang rehistradong mag-aaral.
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between">
              <div className="h-48 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={participationPieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {participationPieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {participationPieData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-slate-900">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: Most Answered Questions & Category Trends */}
      <div className="grid lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-6 min-w-0 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Pinakamadalas Saguting Tanong
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Mga nangungunang tanong batay sa bilang ng sagot
          </p>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={(data?.charts.mostAnsweredQuestions || []).slice(0, 6)}
                layout="vertical"
                margin={{ left: 4, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="title"
                  width={120}
                  tick={{ fontSize: 10, fill: '#334155' }}
                />
                <Tooltip />
                <Bar dataKey="response_count" name="Mga Sagot" fill="#2563EB" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Aktibidad Bawat Kategorya
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Distribusyon ng naisumiteng sagot sa bawat kategoryang Filipino
          </p>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={(data?.charts.categoryTrends || []).slice(0, 6)}
                margin={{ bottom: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="category_name"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  interval={0}
                  angle={-18}
                  textAnchor="end"
                  height={62}
                  tickFormatter={(val: string) =>
                    val.length > 14 ? `${val.slice(0, 13)}…` : val
                  }
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="response_count" name="Mga Sagot" fill="#0EA5E9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: Pending Evaluation Queue + Notifications */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Naghihintay ng Pagsusuri (Pending Queue)
            </h2>
            <Link
              to="/admin/evaluations"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Buksan ang lahat →
            </Link>
          </div>
          {!data || data.recentPendingResponses.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Walang nakabinbing sagot sa ngayon. Lahat ng tugon ay nasuri na!
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentPendingResponses.map((r) => (
                <Link
                  key={r.id}
                  to={`/admin/responses/${r.id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 hover:border-blue-300 hover:bg-blue-50/30 transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {r.student_name}{' '}
                      <span className="text-xs font-medium text-slate-500">
                        ({r.student_id_number})
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 truncate mt-0.5">
                      {r.question_title} • {r.category_name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {formatDateTime(r.submitted_at)} • {formatDuration(r.duration_seconds)} •{' '}
                      {r.word_count} salita
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold shrink-0">
                    <span>Suriin</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <span>Mga Kamakailang Abiso</span>
            </h2>
            <Link
              to="/admin/notifications"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Lahat ng abiso
            </Link>
          </div>
          {!data || data.recentNotifications.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Wala pang abiso sa sistema.
            </div>
          ) : (
            <div className="space-y-3">
              {data.recentNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-2xl border p-3.5 text-xs ${
                    n.is_read
                      ? 'border-slate-200 bg-white'
                      : 'border-blue-200 bg-blue-50/50'
                  }`}
                >
                  <div className="font-bold text-slate-900">{n.title}</div>
                  <p className="text-slate-600 mt-0.5">{n.message}</p>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {formatDateTime(n.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
