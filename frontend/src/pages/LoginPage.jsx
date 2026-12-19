import { useState } from 'react';
import { login } from '../api.js';

export default function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      onLogin(await login(email, password));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F5F2] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E6E4DD] bg-white p-8 shadow-sm">
        {/* Logo & Title */}
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#F5C754] to-[#DC9520] text-white shadow-xs">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.5l1.75 1.75L15 10.5" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#1C1B18]">SpendGuard</h1>
            <p className="text-xs text-[#78746A]">Sign in to your expense & approval workspace</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#4A473F]">Work Email</label>
            <input
              className="w-full rounded-xl border border-[#E2E0D8] bg-[#FCFCFB] px-3.5 py-2.5 text-sm text-[#1C1B18] placeholder:text-[#A39F95] focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#4A473F]">Password</label>
            <input
              className="w-full rounded-xl border border-[#E2E0D8] bg-[#FCFCFB] px-3.5 py-2.5 text-sm text-[#1C1B18] placeholder:text-[#A39F95] focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-r from-[#F4C44E] to-[#DF9A26] py-2.5 text-sm font-semibold text-white shadow-xs hover:brightness-95 disabled:opacity-60 transition"
          >
            {submitting ? 'Signing in…' : 'Sign in to Workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
