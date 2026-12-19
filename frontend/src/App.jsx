import { useEffect, useState } from 'react';
import { logout, refreshSession } from './api.js';
import ClaimsPage from './pages/ClaimsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import QueuePage from './pages/QueuePage.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('claims');

  useEffect(() => {
    refreshSession()
      .then((u) => {
        setUser(u);
        if (u && u.role !== 'EMPLOYEE') setTab('queue');
      })
      .finally(() => setBooting(false));
  }, []);

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F6F5F2]">
        <div className="flex items-center gap-3 rounded-xl border border-[#E8E6DF] bg-white px-5 py-3.5 shadow-xs">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
          <span className="text-sm font-medium text-[#57544C]">Initializing SpendGuard workspace…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLogin={(loggedInUser) => {
          setUser(loggedInUser);
          setTab(loggedInUser.role !== 'EMPLOYEE' ? 'queue' : 'claims');
        }}
      />
    );
  }

  const canApprove = user.role !== 'EMPLOYEE';
  const initials = (user.fullName || user.email || 'SG')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navItemClass = (active) =>
    active
      ? 'flex w-full items-center gap-3 rounded-xl bg-gradient-to-r from-[#F4C44E] to-[#DF9A26] px-3.5 py-2.5 text-sm font-semibold text-white shadow-xs transition'
      : 'flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#5A574F] hover:bg-[#EFECE4] hover:text-[#1C1B18] transition';

  async function handleSignOut() {
    await logout();
    setUser(null);
  }

  return (
    <div className="h-screen overflow-hidden bg-[#F6F5F2] p-2 sm:p-3">
      <div className="mx-auto flex h-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-[#E6E4DD] bg-white shadow-sm lg:flex-row">
        {/* Left Navigation Sidebar — Pinned Full Height */}
        <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[#ECEAE3] bg-[#FAF9F6] p-4 lg:h-full lg:w-64 lg:border-r lg:border-b-0">
          <div className="space-y-5 overflow-y-auto">
            {/* Brand Header */}
            <div className="flex items-center justify-between px-1.5 pt-0.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F5C754] to-[#DC9520] text-white shadow-xs">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.5l1.75 1.75L15 10.5" />
                  </svg>
                </div>
                <div>
                  <span className="text-base font-bold tracking-tight text-[#1C1B18]">SpendGuard</span>
                  <span className="block text-[11px] font-medium text-[#8A867C]">Expense Control</span>
                </div>
              </div>
            </div>

            {/* Primary Navigation */}
            <div className="space-y-1.5">
              <p className="px-3 text-[11px] font-semibold tracking-wider text-[#9A968C] uppercase">Workspace</p>
              <nav className="flex gap-1.5 lg:flex-col lg:gap-1">
                {canApprove && (
                  <button className={navItemClass(tab === 'queue')} onClick={() => setTab('queue')}>
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                    <span>Approval Reviews</span>
                  </button>
                )}

                <button className={navItemClass(tab === 'claims')} onClick={() => setTab('claims')}>
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <span>My Claims</span>
                </button>
              </nav>
            </div>

            {/* Policy Threshold Info Card */}
            <div className="hidden rounded-xl border border-[#ECEAE3] bg-white p-3.5 lg:block">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1C1B18]">Policy Guardrails</span>
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </div>
              <p className="text-xs leading-relaxed text-[#78746A]">
                Claims above <span className="font-semibold text-[#1C1B18]">₹5,000</span> escalate to Finance after Manager sign-off.
              </p>
              <div className="mt-3 space-y-1.5 border-t border-[#F1EFE9] pt-2.5 text-[11px] text-[#78746A]">
                <div className="flex justify-between"><span>Meals Cap</span><span className="font-mono font-medium text-[#1C1B18]">₹800</span></div>
                <div className="flex justify-between"><span>Travel Cap</span><span className="font-mono font-medium text-[#1C1B18]">₹5,000</span></div>
                <div className="flex justify-between"><span>Equipment Cap</span><span className="font-mono font-medium text-[#1C1B18]">₹15,000</span></div>
              </div>
            </div>
          </div>

          {/* Bottom User Profile & Always-Visible Sign Out */}
          <div className="mt-3 shrink-0 border-t border-[#ECEAE3] pt-3 lg:mt-0">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEAE3] bg-white p-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#1C1B18]">{user.fullName}</p>
                  <p className="truncate text-[11px] font-medium text-[#8A867C]">{user.role}</p>
                </div>
              </div>
              <button
                onClick={handleSignOut}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-semibold text-[#4A473F] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span>Log out</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area — Sticky Header + Scrollable Body */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#FCFCFB]">
          <header className="flex h-13 shrink-0 items-center justify-between border-b border-[#ECEAE3] bg-white px-5">
            <div className="flex items-center gap-2 text-xs text-[#8A867C]">
              <svg className="h-4 w-4 text-[#8A867C]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
              </svg>
              <span>SpendGuard</span>
              <span>/</span>
              <span>{tab === 'queue' ? 'Approvals' : 'Expenses'}</span>
              <span>/</span>
              <span className="font-semibold text-[#1C1B18]">
                {tab === 'queue' ? 'Pending Queue' : 'My Claims'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden rounded-full border border-[#E8E6DF] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#5A574F] sm:inline-block">
                {user.fullName} · <strong className="font-semibold text-[#1C1B18]">{user.role}</strong>
              </span>
              <button
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1B18] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span>Log out</span>
              </button>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-hidden">
            {tab === 'claims' ? <ClaimsPage user={user} /> : <QueuePage role={user.role} user={user} />}
          </main>
        </div>
      </div>
    </div>
  );
}
