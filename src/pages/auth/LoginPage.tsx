import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Eye,
  EyeOff,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Pakilagay ang iyong email o username at password.');
      return;
    }

    setSubmitting(true);
    try {
      const loggedUser = await login(identifier.trim(), password, rememberMe);
      navigate(loggedUser.role === 'admin' ? '/admin/dashboard' : '/student/dashboard', {
        replace: true,
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Hindi matagumpay ang pag-login. Pakisubukan muli.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Branding Panel */}
      <div className="lg:col-span-6 xl:col-span-7 bg-brand-gradient text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-sky-400/15 blur-3xl pointer-events-none" />
        <div className="absolute -left-24 -bottom-24 w-96 h-96 rounded-full bg-blue-300/15 blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <BrandLogo inverted size="lg" showTagline />
        </div>

        <div className="relative z-10 my-10 lg:my-0 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 border border-white/20 text-xs font-semibold text-sky-100 mb-6 backdrop-blur-xs">
            <Sparkles className="w-3.5 h-3.5 text-sky-300" />
            <span>Filipino Voice Response & Speaking Assessment Platform</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight tracking-tight">
            Hasain ang galing sa{' '}
            <span className="text-sky-300">pagsasalita ng wikang Filipino.</span>
          </h1>
          <p className="mt-5 text-blue-100 text-base sm:text-lg leading-relaxed">
            Sagutin ang mga nakatalagang tanong gamit ang iyong boses, makita ang real-time na
            transkripsyon sa Tagalog, at tumanggap ng masusing pagtatasa mula sa iyong guro o
            tagapangasiwa.
          </p>

          <div className="mt-8 grid sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-xs">
              <Mic className="w-5 h-5 text-sky-300 mb-2" />
              <div className="font-semibold text-sm">Real-time Tagalog STT</div>
              <p className="text-xs text-blue-100/90 mt-1">
                Agarang pagkilala ng binibigkas na salitang Filipino (fil-PH).
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-xs">
              <Award className="w-5 h-5 text-sky-300 mb-2" />
              <div className="font-semibold text-sm">Gabay sa Pagkatuto</div>
              <p className="text-xs text-blue-100/90 mt-1">
                Pakinggan muli ang sariling boses at basahin ang puna ng Admin.
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-xs">
              <ShieldCheck className="w-5 h-5 text-sky-300 mb-2" />
              <div className="font-semibold text-sm">Ligtas at Organisado</div>
              <p className="text-xs text-blue-100/90 mt-1">
                Naka-imbak nang maayos ang bawat recording at transkripsyon.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-blue-200/90 flex flex-wrap items-center justify-between gap-2">
          <span>© {new Date().getFullYear()} BIDANG-DILA Educational Platform</span>
          <span>Wikang Filipino • Pagsasalita at Pagpapahayag</span>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200/80 p-7 sm:p-9 animate-fade-up">
          <div className="mb-7">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Maligayang Pagbabalik!
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Mag-login sa iyong Bidang-Dila Student o Admin account.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="identifier"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                Email Address o Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="juan.delacruz o student@school.edu.ph"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 transition"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  Nakalimutan ang password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ilagay ang iyong password"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Itago ang password' : 'Ipakita ang password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Remember Me (Tandaan ako)</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-brand-gradient text-white font-semibold text-sm shadow-md shadow-blue-600/25 hover:opacity-95 active:scale-[0.99] transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? 'Pumapasok...' : 'Mag-login'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-7 pt-6 border-t border-slate-100 text-center">
            <p className="text-sm text-slate-600">
              Wala pang Student account?{' '}
              <Link
                to="/register"
                className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
              >
                Gumawa ng Account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
