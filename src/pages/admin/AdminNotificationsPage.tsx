import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { DashboardLayout } from '../../components/Layout';
import { apiFetch, formatDateTime } from '../../lib/api';
import type { NotificationItem } from '../../lib/types';

export function AdminNotificationsPage() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>(`/api/admin/notifications${onlyUnread ? '?unread=true' : ''}`);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } finally {
      setLoading(false);
    }
  }, [onlyUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  const markReadAndOpen = async (n: NotificationItem) => {
    if (!n.is_read) {
      await apiFetch(`/api/admin/notifications/${n.id}/read`, { method: 'PATCH' });
    }
    if (n.related_entity_type === 'response' && n.related_entity_id) {
      navigate(`/admin/responses/${n.related_entity_id}`);
      return;
    }
    if (n.related_entity_type === 'student') {
      navigate('/admin/students');
      return;
    }
    void load();
  };

  const markAllRead = async () => {
    await apiFetch('/api/admin/notifications/read-all', { method: 'PATCH' });
    void load();
  };

  return (
    <DashboardLayout
      pageTitle="Notifications"
      pageSubtitle="Mga abiso tungkol sa bagong rehistrasyon, tugon ng mag-aaral, at nakabinbing pagsusuri"
      unreadNotifications={unreadCount}
    >
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyUnread(false)}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              !onlyUnread
                ? 'bg-brand-gradient text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Lahat
          </button>
          <button
            type="button"
            onClick={() => setOnlyUnread(true)}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              onlyUnread
                ? 'bg-brand-gradient text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Hindi pa nababasa ({unreadCount})
          </button>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Markahan Lahat Bilang Nabasa</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
          Nilo-load ang mga abiso...
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="font-semibold text-slate-700">Walang abiso sa listahang ito</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void markReadAndOpen(n)}
              className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition flex items-start justify-between gap-4 cursor-pointer ${
                n.is_read
                  ? 'bg-white border-slate-200 hover:border-blue-200'
                  : 'bg-blue-50/70 border-blue-200 hover:bg-blue-50'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  {!n.is_read && <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />}
                  <span className="font-display font-bold text-sm text-slate-900">{n.title}</span>
                </div>
                <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                <div className="text-xs text-slate-400 mt-1.5">{formatDateTime(n.created_at)}</div>
              </div>
              <span className="text-xs font-semibold text-blue-600 shrink-0">Buksan →</span>
            </button>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}
