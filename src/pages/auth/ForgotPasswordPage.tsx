import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { apiFetch, ApiError } from '../../lib/api';

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setDevResetUrl(null);
    if (!identifier.trim()) {
      setError('Ilagay ang iyong email address o username.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<{ message: string; devResetUrl?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim() }),
        }
      );
      setMessage(data.message);
      if (data.devResetUrl) {
        setDevResetUrl(data.devResetUrl);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'May error sa pagpapadala ng kahilingan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-soft flex flex-col items-center justify-center p-4">
      <div className="mb-6">
        <BrandLogo size="lg" showTagline />
      </div>

      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 p-7 sm:p-9 animate-fade-up">
        <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
          <KeyRound className="w-5 h-5" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Nakalimutan ang Password</h1>
        <p className="text-sm text-slate-500 mt-1 mb-6">
          Ilagay ang iyong rehistradong email address o username upang makagawa ng password reset link.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-900 space-y-2">
            <p>{message}</p>
            {devResetUrl && (
              <div className="pt-2 border-t border-blue-200">
                <p className="text-xs font-semibold text-blue-700 mb-1">
                  Local Password Reset Link:
                </p>
                <Link
                  to={devResetUrl}
                  className="text-xs font-semibold text-blue-700 underline break-all"
                >
                  Magpatuloy sa pag-reset ng password →
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="fp-id" className="block text-sm font-semibold text-slate-700 mb-1.5">
              Email Address o Username
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="fp-id"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="email@school.edu.ph o username"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-brand-gradient text-white text-sm font-semibold shadow-sm hover:opacity-95 transition disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Ipinoproseso...' : 'Humiling ng Password Reset'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-600"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Bumalik sa Login</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
