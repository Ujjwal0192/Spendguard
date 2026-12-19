import { useCallback, useEffect, useState } from 'react';
import { createClaim, listClaims, submitClaim } from '../api.js';

const CATEGORIES = ['MEALS', 'TRAVEL', 'SOFTWARE', 'EQUIPMENT', 'OTHER'];

const BADGE = {
  DRAFT: 'border-slate-200 bg-slate-100 text-slate-700',
  PENDING_MANAGER: 'border-amber-200 bg-amber-50 text-amber-800',
  FLAGGED: 'border-rose-200 bg-rose-50 text-rose-700',
  PENDING_FINANCE: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  REIMBURSED: 'border-teal-200 bg-teal-50 text-teal-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-700',
};

const emptyForm = {
  title: '',
  merchantName: '',
  category: 'MEALS',
  amount: '',
  expenseDate: new Date().toISOString().slice(0, 10),
  receiptUrl: '',
};

export const StatusBadge = ({ status }) => (
  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${BADGE[status] || BADGE.DRAFT}`}>
    {status.replace('_', ' ')}
  </span>
);

export default function ClaimsPage() {
  const [claims, setClaims] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [showForm, setShowForm] = useState(true);

  const load = useCallback(async () => {
    const data = await listClaims();
    setClaims(data.items);
    setNextCursor(data.nextCursor);
    if (data.items.length > 0) {
      setSelectedId((prev) => prev ?? data.items[0].id);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function loadMore() {
    const data = await listClaims(nextCursor);
    setClaims((current) => [...current, ...data.items]);
    setNextCursor(data.nextCursor);
  }

  async function save(action) {
    setMessage('');
    setIsError(false);
    try {
      const body = { ...form, amount: form.amount, action, receiptUrl: form.receiptUrl || undefined };
      const { claim } = await createClaim(body);
      setMessage(`${claim.claimCode} saved as ${claim.status}${claim.policyFlags.length ? ` (${claim.policyFlags.join(', ')})` : ''}`);
      setForm(emptyForm);
      await load();
      setSelectedId(claim.id);
    } catch (err) {
      setIsError(true);
      setMessage(err.message);
    }
  }

  const selected = claims.find((c) => c.id === selectedId) || claims[0] || null;

  // Derived KPI counts from loaded claims
  const totalCount = claims.length;
  const pendingCount = claims.filter((c) => ['PENDING_MANAGER', 'PENDING_FINANCE', 'FLAGGED'].includes(c.status)).length;
  const approvedCount = claims.filter((c) => ['APPROVED', 'REIMBURSED'].includes(c.status)).length;
  const rejectedCount = claims.filter((c) => c.status === 'REJECTED').length;

  const field = (name, label, props) => (
    <div>
      <label className="mb-1 block text-[11px] font-semibold text-[#5A574F]">{label}</label>
      <input
        className="w-full rounded-xl border border-[#E2E0D8] bg-[#FCFCFB] px-3 py-2 text-sm text-[#1C1B18] placeholder:text-[#A39F95] focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        {...props}
      />
    </div>
  );

  return (
    <div className="flex flex-col xl:flex-row">
      {/* Center Main Workspace */}
      <div className="min-w-0 flex-1 space-y-5 p-5 lg:p-6">
        {/* Top Title + Action Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#1C1B18]">Expense Claims</h1>
              <span className="rounded-md bg-amber-100/80 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {pendingCount} in review
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#78746A]">Create drafts, submit expenses against policy rules, and track approval stages.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-xl border border-[#E2E0D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1B18] shadow-2xs hover:bg-[#FAF9F6] transition"
          >
            {showForm ? 'Hide New Claim Form' : '+ New Expense Claim'}
          </button>
        </div>

        {/* Sentinel-Style 4-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#ECEAE3] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#78746A]">
              <span>Loaded Claims</span>
              <span className="h-2 w-2 rounded-full bg-indigo-500" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#1C1B18]">{totalCount}</p>
            <div className="mt-2.5 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-3/4 rounded-full bg-indigo-500" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#78746A]">
              <span>In Review / Flagged</span>
              <span className="h-2 w-2 rounded-full bg-amber-500" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#1C1B18]">{pendingCount}</p>
            <div className="mt-2.5 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-2/3 rounded-full bg-amber-400" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#78746A]">
              <span>Approved / Paid</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#1C1B18]">{approvedCount}</p>
            <div className="mt-2.5 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-4/5 rounded-full bg-emerald-500" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-[#78746A]">
              <span>Rejected</span>
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#1C1B18]">{rejectedCount}</p>
            <div className="mt-2.5 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-1/3 rounded-full bg-rose-500" />
            </div>
          </div>
        </div>

        {/* New Expense Claim Form Card */}
        {showForm && (
          <section className="rounded-2xl border border-[#ECEAE3] bg-white p-5 shadow-2xs">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1C1B18]">Submit New Expense Claim</h2>
              <span className="text-[11px] text-[#8A867C]">Evaluated automatically against category policy limits</span>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-3">
              {field('title', 'Expense Title', { placeholder: 'e.g., Client Sprint Lunch' })}
              {field('merchantName', 'Merchant Name', { placeholder: 'e.g., Blue Tokai' })}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A574F]">Category</label>
                <select
                  className="w-full rounded-xl border border-[#E2E0D8] bg-[#FCFCFB] px-3 py-2 text-sm text-[#1C1B18] focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              {field('amount', 'Amount (₹)', { placeholder: '0.00', inputMode: 'decimal' })}
              {field('expenseDate', 'Expense Date', { type: 'date' })}
              {field('receiptUrl', 'Receipt URL (optional)', { placeholder: 'https://...' })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[#F2F0EA] pt-4">
              <button
                className="rounded-xl bg-gradient-to-r from-[#F4C44E] to-[#DF9A26] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:brightness-95 transition"
                onClick={() => save('SUBMIT')}
              >
                Submit for Approval
              </button>
              <button
                className="rounded-xl border border-[#E2E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#4A473F] hover:bg-[#FAF9F6] transition"
                onClick={() => save('DRAFT')}
              >
                Save as Draft
              </button>
              {message && (
                <span className={`text-xs font-medium ${isError ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {message}
                </span>
              )}
            </div>
          </section>
        )}

        {/* Claims Ledger Table */}
        <section className="overflow-hidden rounded-2xl border border-[#ECEAE3] bg-white shadow-2xs">
          <div className="flex items-center justify-between border-b border-[#ECEAE3] px-5 py-3.5">
            <h3 className="text-sm font-bold text-[#1C1B18]">Submitted & Draft Claims</h3>
            <span className="text-xs text-[#8A867C]">Click a row to inspect workflow & details</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#ECEAE3] bg-[#FAF9F6] text-[11px] font-semibold tracking-wider text-[#78746A] uppercase">
                <tr>
                  <th className="px-4 py-3">Claim ID</th>
                  <th className="px-4 py-3">Merchant / Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0EA]">
                {claims.map((c) => {
                  const isSelected = selected?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer transition ${isSelected ? 'bg-amber-50/70' : 'hover:bg-[#FAF9F6]'}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#4A473F]">{c.claimCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#1C1B18]">{c.merchantName}</p>
                        {c.title && <p className="text-xs text-[#78746A]">{c.title}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-[#F4F3EE] px-2 py-0.5 text-[11px] font-medium text-[#5A574F]">
                          {c.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#1C1B18]">₹{c.amount}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={c.status} />
                          {c.policyFlags?.length > 0 && (
                            <span className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              {c.policyFlags.length} flag{c.policyFlags.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {c.status === 'DRAFT' ? (
                          <button
                            className="rounded-lg bg-[#1C1B18] px-2.5 py-1 text-xs font-semibold text-white hover:bg-black transition"
                            onClick={async () => {
                              await submitClaim(c.id);
                              load();
                            }}
                          >
                            Submit
                          </button>
                        ) : (
                          <span className="text-xs text-[#9A968C]">View →</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {claims.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#8A867C]">
                      No expense claims yet. Create your first claim above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {nextCursor && (
            <div className="border-t border-[#ECEAE3] bg-[#FAF9F6] px-5 py-3">
              <button
                className="text-xs font-semibold text-amber-800 hover:text-amber-900 underline"
                onClick={loadMore}
              >
                Load more claims…
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Right Inspector Rail (Sentinel Status & Details Panel) */}
      <aside className="w-full shrink-0 border-t border-[#ECEAE3] bg-[#FAF9F6] p-5 xl:w-80 xl:border-t-0 xl:border-l">
        {selected ? (
          <div className="space-y-4">
            {/* Status Card */}
            <div className="rounded-2xl border border-[#ECEAE3] bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold text-[#1C1B18]">Status & Stage</span>
                <StatusBadge status={selected.status} />
              </div>

              {/* Vertical Workflow Stepper */}
              <div className="space-y-3 border-t border-[#F2F0EA] pt-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">✓</span>
                  <div>
                    <p className="font-semibold text-[#1C1B18]">Created ({selected.claimCode})</p>
                    <p className="text-[11px] text-[#8A867C]">{selected.expenseDate || 'Recorded'}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    selected.status === 'DRAFT' ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {selected.status === 'DRAFT' ? '2' : '✓'}
                  </span>
                  <div>
                    <p className="font-semibold text-[#1C1B18]">Policy & Manager Review</p>
                    <p className="text-[11px] text-[#8A867C]">
                      {selected.status === 'DRAFT' ? 'Awaiting employee submission' : 'Policy rules evaluated'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    ['APPROVED', 'REIMBURSED'].includes(selected.status)
                      ? 'bg-emerald-100 text-emerald-700'
                      : selected.status === 'REJECTED'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}>
                    3
                  </span>
                  <div>
                    <p className="font-semibold text-[#1C1B18]">Settlement / Payout</p>
                    <p className="text-[11px] text-[#8A867C]">
                      {selected.status === 'REIMBURSED'
                        ? 'Reimbursed to employee'
                        : selected.status === 'APPROVED'
                        ? 'Approved — ready for payout'
                        : selected.status === 'REJECTED'
                        ? 'Claim rejected'
                        : 'Pending sign-off'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Claim Details Metadata Card */}
            <div className="rounded-2xl border border-[#ECEAE3] bg-white p-4 shadow-2xs">
              <h4 className="mb-3 text-xs font-bold text-[#1C1B18]">Claim Details</h4>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Claim Code</dt>
                  <dd className="font-mono font-semibold text-[#1C1B18]">{selected.claimCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Merchant</dt>
                  <dd className="font-semibold text-[#1C1B18]">{selected.merchantName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Category</dt>
                  <dd className="font-medium text-[#1C1B18]">{selected.category}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Amount</dt>
                  <dd className="font-mono font-bold text-[#1C1B18]">₹{selected.amount}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Expense Date</dt>
                  <dd className="text-[#1C1B18]">{selected.expenseDate || '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Receipt</dt>
                  <dd>
                    {selected.receiptUrl ? (
                      <a href={selected.receiptUrl} target="_blank" rel="noreferrer" className="font-medium text-amber-800 underline">
                        Open link
                      </a>
                    ) : (
                      <span className="text-[#9A968C]">None attached</span>
                    )}
                  </dd>
                </div>
              </dl>

              {selected.policyFlags?.length > 0 && (
                <div className="mt-3.5 rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-[11px] font-bold text-rose-800">Policy Flags Triggered</p>
                  <ul className="mt-1 list-inside list-disc text-[11px] text-rose-700">
                    {selected.policyFlags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.status === 'DRAFT' && (
                <button
                  onClick={async () => {
                    await submitClaim(selected.id);
                    load();
                  }}
                  className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#F4C44E] to-[#DF9A26] py-2 text-xs font-semibold text-white shadow-2xs hover:brightness-95 transition"
                >
                  Submit Draft Now
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#ECEAE3] bg-white p-6 text-center text-xs text-[#8A867C]">
            Select any claim from the table to view its status timeline and metadata.
          </div>
        )}
      </aside>
    </div>
  );
}
