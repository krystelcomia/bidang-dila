import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ClipboardList,
  FileAudio,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareQuote,
  Mic,
  Settings,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function DashboardLayout({
  children,
  pageTitle,
  pageSubtitle,
  unreadNotifications = 0,
}: {
  children: React.ReactNode;
  pageTitle: string;
  pageSubtitle?: string;
  unreadNotifications?: number;
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = user?.role === 'admin';

  const studentNav: NavItem[] = [
    { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/student/speak', label: 'Start Speaking Activity', icon: Mic },
    { to: '/student/questions', label: 'My Questions', icon: MessageSquareQuote },
    { to: '/student/responses', label: 'My Responses', icon: FileAudio },
    { to: '/student/history', label: 'Activity History', icon: History },
    { to: '/student/profile', label: 'Profile and Settings', icon: UserIcon },
  ];

  const adminNav: NavItem[] = [
    { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/admin/students', label: 'Student Accounts', icon: Users },
    { to: '/admin/questions', label: 'Question Management', icon: BookOpenCheck },
    { to: '/admin/responses', label: 'Student Responses', icon: FileAudio },
    { to: '/admin/evaluations', label: 'Response Evaluation', icon: CheckCircle2 },
    { to: '/admin/reports', label: 'Reports and Analytics', icon: BarChart3 },
    {
      to: '/admin/notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications,
    },
    { to: '/admin/logs', label: 'Activity Logs', icon: Activity },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const navItems = isAdmin ? adminNav : studentNav;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/');

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/80">
      <div className="px-5 py-5 border-b border-slate-100 flex items-center justify-between">
        <Link to={isAdmin ? '/admin/dashboard' : '/student/dashboard'}>
          <BrandLogo size="sm" />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Isara ang menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3">
        <div className="rounded-xl bg-brand-soft border border-blue-100 p-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-brand-gradient text-white font-bold flex items-center justify-center text-sm shrink-0">
            {user?.fullName
              ?.split(' ')
              .map((w) => w[0])
              .slice(0, 2)
              .join('')
              .toUpperCase() || 'BD'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{user?.fullName}</div>
            <div className="text-xs text-blue-700 font-medium flex items-center gap-1.5">
              <span>{isAdmin ? 'Admin Portal' : user?.studentIdNumber || 'Mag-aaral'}</span>
            </div>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-brand-gradient text-white shadow-sm shadow-blue-600/20'
                  : 'text-slate-600 hover:bg-blue-50/70 hover:text-blue-700'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-white' : 'text-slate-400 group-hover:text-blue-600'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`ml-2 px-2 py-0.5 text-xs font-bold rounded-full ${
                    active ? 'bg-white text-blue-700' : 'bg-blue-600 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Mag-logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen self-start">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-8 py-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                aria-label="Buksan ang menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 truncate">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="text-xs sm:text-sm text-slate-500 truncate">{pageSubtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {isAdmin ? (
                <Link
                  to="/admin/notifications"
                  className="relative p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700 transition"
                  title="Mga Abiso"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadNotifications > 99 ? '99+' : unreadNotifications}
                    </span>
                  )}
                </Link>
              ) : (
                <Link
                  to="/student/speak"
                  className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-gradient text-white text-sm font-semibold shadow-sm shadow-blue-600/20 hover:opacity-95 transition"
                >
                  <Mic className="w-4 h-4" />
                  <span>Magsalita Ngayon</span>
                </Link>
              )}
              <Link
                to={isAdmin ? '/admin/logs' : '/student/history'}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 transition"
              >
                <ClipboardList className="w-4 h-4" />
                <span>{isAdmin ? 'Logs' : 'Kasaysayan'}</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-7xl mx-auto animate-fade-up">{children}</div>
        </main>
      </div>
    </div>
  );
}
