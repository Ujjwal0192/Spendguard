import { useCallback, useEffect, useState } from 'react';
import { approvalQueue, decideClaim } from '../api.js';
import { StatusBadge } from './ClaimsPage.jsx';

export default function QueuePage({ role }) {
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    const data = await approvalQueue();
    setItems(data.items);
    setNextCursor(data.nextCursor ?? null);
    setSelectedId((prev) => {
      if (prev && data.items.some((i) => i.id === prev)) return prev;
      return data.items[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function loadMoreQueue() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await approvalQueue(nextCursor);
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...data.items.filter((i) => !seen.has(i.id))];
      });
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function act(id, decision) {
    setError('');
    setBusyId(id);
    try {
      await decideClaim(id, decision, remarks.trim() || undefined);
      setRemarks('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
    await load();
  }

  const selected = items.find((c) => c.id === selectedId) || items[0] || null;

  const flaggedCount = items.filter((c) => c.status === 'FLAGGED' || c.policyFlags?.length > 0).length;
  const cleanCount = items.length - flaggedCount;
  const readyForPayoutCount = items.filter((c) => c.status === 'APPROVED').length;

  return (
    <div className="flex h-full flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
      {/* Center Pending Queue Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 lg:p-5">
        {/* Compact Header + Quick Actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECEAE3] bg-white px-5 py-3.5 shadow-2xs">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-bold tracking-tight text-[#1C1B18]">
                {selected ? `Reviewing · ${selected.claimCode}` : 'Pending Approval Queue'}
              </h1>
              <span className="rounded-md bg-amber-100/80 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {items.length} loaded
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#78746A]">
              {selected
                ? `${selected.submittedBy} · ₹${selected.amount} at ${selected.merchantName} (${selected.category})`
                : 'No pending claims waiting in your queue.'}
            </p>
          </div>

          {selected && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={load}
                className="rounded-xl border border-[#E2E0D8] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#5A574F] hover:bg-white hover:text-[#1C1B18] transition"
              >
                ↻ Refresh
              </button>
              {selected.status === 'APPROVED' && role === 'FINANCE' ? (
                <button
                  disabled={busyId === selected.id}
                  onClick={() => act(selected.id, 'REIMBURSE')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition"
                >
                  <span>✓</span> Reimburse Payout
                </button>
              ) : (
                <>
                  <button
                    disabled={busyId === selected.id}
                    onClick={() => act(selected.id, 'APPROVE')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition"
                  >
                    <span>✓</span> Approve
                  </button>
                  <button
                    disabled={busyId === selected.id}
                    onClick={() => act(selected.id, 'REJECT')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50/80 px-3.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50 transition"
                  >
                    <span>✕</span> Deny
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Compact KPI Strip */}
        <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#ECEAE3] bg-white px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] text-[#78746A]">
              <span>Pending Queue</span>
              <span className="h-2 w-2 rounded-full bg-indigo-500" />
            </div>
            <p className="mt-1 text-xl font-bold text-[#1C1B18]">{items.length}</p>
            <div className="mt-2 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-3/4 rounded-full bg-indigo-500" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] text-[#78746A]">
              <span>Policy Clean</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <p className="mt-1 text-xl font-bold text-[#1C1B18]">{cleanCount}</p>
            <div className="mt-2 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-2/3 rounded-full bg-emerald-500" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] text-[#78746A]">
              <span>Policy Flagged</span>
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            </div>
            <p className="mt-1 text-xl font-bold text-[#1C1B18]">{flaggedCount}</p>
            <div className="mt-2 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-1/2 rounded-full bg-rose-500" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECEAE3] bg-white px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] text-[#78746A]">
              <span>Ready for Payout</span>
              <span className="h-2 w-2 rounded-full bg-amber-500" />
            </div>
            <p className="mt-1 text-xl font-bold text-[#1C1B18]">{readyForPayoutCount}</p>
            <div className="mt-2 h-1 w-full rounded-full bg-[#F1EFE9]">
              <div className="h-1 w-2/5 rounded-full bg-amber-400" />
            </div>
          </div>
        </div>

        {error && (
          <div className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Independently Scrollable Pending Queue Table */}
        <section className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-[#ECEAE3] bg-white shadow-2xs">
          <div className="flex shrink-0 items-center justify-between border-b border-[#ECEAE3] px-5 py-3">
            <h3 className="text-sm font-bold text-[#1C1B18]">Pending Queue Items</h3>
            <span className="text-xs text-[#8A867C]">Scroll down to view more records</span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#ECEAE3] bg-[#FAF9F6] text-[11px] font-semibold tracking-wider text-[#78746A] uppercase">
                <tr>
                  <th className="px-4 py-2.5">Claim ID</th>
                  <th className="px-4 py-2.5">Submitted By</th>
                  <th className="px-4 py-2.5">Merchant</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Quick Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0EA]">
                {items.map((c) => {
                  const isSelected = selected?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer transition ${isSelected ? 'bg-amber-50/70' : 'hover:bg-[#FAF9F6]'}`}
                    >
                      <td className="px-4 py-2.5 font-mono text-xs font-medium text-[#4A473F]">{c.claimCode}</td>
                      <td className="px-4 py-2.5 font-medium text-[#1C1B18]">{c.submittedBy}</td>
                      <td className="px-4 py-2.5 text-[#4A473F]">{c.merchantName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#1C1B18]">₹{c.amount}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={c.status} />
                          {c.policyFlags?.length > 0 && (
                            <span className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              {c.policyFlags.join(', ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="space-x-1.5 whitespace-nowrap px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        {c.status === 'APPROVED' && role === 'FINANCE' ? (
                          <button
                            disabled={busyId === c.id}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            onClick={() => act(c.id, 'REIMBURSE')}
                          >
                            Reimburse
                          </button>
                        ) : (
                          <>
                            <button
                              disabled={busyId === c.id}
                              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              onClick={() => act(c.id, 'APPROVE')}
                            >
                              Approve
                            </button>
                            <button
                              disabled={busyId === c.id}
                              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                              onClick={() => act(c.id, 'REJECT')}
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td className="px-4 py-10 text-center text-sm text-[#8A867C]" colSpan={6}>
                      Nothing waiting in your approval queue.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {nextCursor && (
            <div className="flex shrink-0 items-center justify-between border-t border-[#ECEAE3] bg-[#FAF9F6] px-5 py-2.5">
              <span className="text-xs text-[#78746A]">Showing {items.length} records</span>
              <button
                type="button"
                disabled={loadingMore}
                onClick={loadMoreQueue}
                className="rounded-lg border border-[#E2E0D8] bg-white px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50 transition"
              >
                {loadingMore ? 'Loading…' : 'Load more records'}
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Right Inspector & Decision Rail */}
      <aside className="w-full shrink-0 overflow-y-auto border-t border-[#ECEAE3] bg-[#FAF9F6] p-4 xl:h-full xl:w-80 xl:border-t-0 xl:border-l">
        {selected ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#ECEAE3] bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#1C1B18]">Request Details</h4>
                <StatusBadge status={selected.status} />
              </div>

              <dl className="space-y-2.5 border-t border-[#F2F0EA] pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Claim ID</dt>
                  <dd className="font-mono font-semibold text-[#1C1B18]">{selected.claimCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Submitted By</dt>
                  <dd className="font-semibold text-[#1C1B18]">{selected.submittedBy}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Merchant</dt>
                  <dd className="font-medium text-[#1C1B18]">{selected.merchantName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Category</dt>
                  <dd className="font-medium text-[#1C1B18]">{selected.category || '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Amount</dt>
                  <dd className="font-mono font-bold text-[#1C1B18]">₹{selected.amount}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8A867C]">Routing</dt>
                  <dd className="font-medium text-[#1C1B18]">
                    {Number(selected.amount) > 5000 ? 'Manager → Finance' : 'Single-Stage Limit'}
                  </dd>
                </div>
              </dl>

              {selected.policyFlags?.length > 0 && (
                <div className="mt-3.5 rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-[11px] font-bold text-rose-800">Policy Exceptions</p>
                  <ul className="mt-1 list-inside list-disc text-[11px] text-rose-700">
                    {selected.policyFlags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#ECEAE3] bg-white p-4 shadow-2xs">
              <label className="mb-1.5 block text-xs font-bold text-[#1C1B18]">Reviewer Remarks</label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Add optional audit note for approval or rejection…"
                className="w-full rounded-xl border border-[#E2E0D8] bg-[#FCFCFB] p-2.5 text-xs text-[#1C1B18] placeholder:text-[#A39F95] focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />

              <div className="mt-3 flex gap-2">
                {selected.status === 'APPROVED' && role === 'FINANCE' ? (
                  <button
                    disabled={busyId === selected.id}
                    onClick={() => act(selected.id, 'REIMBURSE')}
                    className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                  >
                    Confirm Reimbursement
                  </button>
                ) : (
                  <>
                    <button
                      disabled={busyId === selected.id}
                      onClick={() => act(selected.id, 'APPROVE')}
                      className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busyId === selected.id}
                      onClick={() => act(selected.id, 'REJECT')}
                      className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#ECEAE3] bg-white p-6 text-center text-xs text-[#8A867C]">
            Select any pending claim to review details and record a decision.
          </div>
        )}
      </aside>
    </div>
  );
}
