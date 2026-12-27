import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Printer,
  Receipt,
  X,
  XCircle,
} from 'lucide-react';
import {
  DONATION_CATEGORIES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type Donation,
  type DonationCategory,
  type GraceHubStore,
  type PaymentMethod,
} from '../../types/gracehub';
import {
  computeDonationOverview,
  exportToCSV,
  formatGHS,
  validateDonationInput,
} from '../../utils/analytics';
import { DonationChart } from '../charts/DonationChart';
import { Modal } from '../ui/Modal';

interface DonationsViewProps {
  store: GraceHubStore;
  onCreateDonation: (payload: Record<string, unknown>) => Promise<void>;
  onVerifyDonation: (id: string, status: 'Verified' | 'Rejected') => Promise<void>;
  onCreateExpense: (payload: Record<string, unknown>) => Promise<void>;
  onCreatePledge: (payload: Record<string, unknown>) => Promise<void>;
  onRecordPledgePayment: (id: string, amount: number) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function DonationsView({
  store,
  onCreateDonation,
  onVerifyDonation,
  onCreateExpense,
  onCreatePledge,
  onRecordPledgePayment,
  onNotify,
}: DonationsViewProps) {
  const [tab, setTab] = useState<'donations' | 'pledges' | 'expenses'>('donations');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [donModalOpen, setDonModalOpen] = useState(false);
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [plgModalOpen, setPlgModalOpen] = useState(false);
  const [receiptDon, setReceiptDon] = useState<Donation | null>(null);
  const [savingDon, setSavingDon] = useState(false);
  const [savingExp, setSavingExp] = useState(false);
  const [savingPlg, setSavingPlg] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [payingPledgeId, setPayingPledgeId] = useState<string | null>(null);

  // Donation form
  const [donorName, setDonorName] = useState('');
  const [donCat, setDonCat] = useState<DonationCategory>('Tithes');
  const [donMethod, setDonMethod] = useState<PaymentMethod>('Mobile Money');
  const [donAmount, setDonAmount] = useState('');
  const [donDate, setDonDate] = useState(new Date().toISOString().slice(0, 10));
  const [donNotes, setDonNotes] = useState('');
  const [donErrors, setDonErrors] = useState<Record<string, string>>({});

  // Expense form
  const [expTitle, setExpTitle] = useState('');
  const [expDescription, setExpDescription] = useState('');
  const [expCategories, setExpCategories] = useState<string[]>([]);
  const [expCustomCategory, setExpCustomCategory] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('Bank Transfer');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));

  // Pledge form
  const [plgDonor, setPlgDonor] = useState('');
  const [plgProject, setPlgProject] = useState('');
  const [plgAmount, setPlgAmount] = useState('');
  const [plgDue, setPlgDue] = useState(new Date().toISOString().slice(0, 10));

  const today = new Date().toISOString().slice(0, 10);
  const overview = computeDonationOverview(store.donations, 'last_6_months', today);
  const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0);
  const netBalance = overview.totalReceived - totalExpenses;

  const filteredDonations = useMemo(
    () =>
      store.donations.filter((d) => {
        if (categoryFilter !== 'All' && d.category !== categoryFilter) return false;
        if (statusFilter !== 'All' && d.verificationStatus !== statusFilter) return false;
        return true;
      }),
    [store.donations, categoryFilter, statusFilter],
  );

  const handleCreateDonation = async (e: FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(donAmount);
    const errs = validateDonationInput({ donorName, amount: numericAmount, date: donDate });
    if (Object.keys(errs).length > 0) {
      setDonErrors(errs);
      return;
    }
    setDonErrors({});
    setSavingDon(true);
    try {
      await onCreateDonation({
        donorName: donorName.trim(),
        category: donCat,
        paymentMethod: donMethod,
        amount: numericAmount,
        date: donDate,
        notes: donNotes.trim(),
      });
      setDonorName('');
      setDonAmount('');
      setDonNotes('');
      setDonModalOpen(false);
      onNotify('Donation recorded as Pending until verified by treasury.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to record donation.', 'error');
    } finally {
      setSavingDon(false);
    }
  };

  const allExpenseCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of [...EXPENSE_CATEGORIES, ...expCategories]) {
      const key = c.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(c);
      }
    }
    return list;
  }, [expCategories]);

  const toggleExpCategory = (cat: string) => {
    setExpCategories((prev) => {
      const exists = prev.some((c) => c.toLowerCase() === cat.toLowerCase());
      return exists ? prev.filter((c) => c.toLowerCase() !== cat.toLowerCase()) : [...prev, cat];
    });
  };

  const handleAddCustomExpCategory = () => {
    const parts = expCustomCategory
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setExpCategories((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.some((c) => c.toLowerCase() === p.toLowerCase())) {
          next.push(p);
        }
      }
      return next;
    });
    setExpCustomCategory('');
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      onNotify('Enter valid expense name and amount.', 'error');
      return;
    }
    const pendingCustom = expCustomCategory
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const finalCategories = [...expCategories];
    for (const p of pendingCustom) {
      if (!finalCategories.some((c) => c.toLowerCase() === p.toLowerCase())) {
        finalCategories.push(p);
      }
    }
    if (finalCategories.length === 0) {
      onNotify('Select or type at least one expense category.', 'error');
      return;
    }
    const joinedCategories = finalCategories.join(', ');
    if (joinedCategories.length > 300) {
      onNotify('Please keep selected categories under 300 characters total.', 'error');
      return;
    }
    setSavingExp(true);
    try {
      await onCreateExpense({
        title: expTitle.trim(),
        category: joinedCategories,
        paymentMethod: expMethod,
        amount: amt,
        date: expDate,
        approvedBy: store.currentUser.fullName,
        notes: expDescription.trim() || undefined,
      });
      setExpTitle('');
      setExpDescription('');
      setExpCategories([]);
      setExpCustomCategory('');
      setExpAmount('');
      setExpModalOpen(false);
      onNotify('Expense logged successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to log expense.', 'error');
    } finally {
      setSavingExp(false);
    }
  };

  const handleCreatePledge = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(plgAmount);
    if (!plgDonor.trim() || !plgProject.trim() || !Number.isFinite(amt) || amt <= 0) {
      onNotify('Enter donor, project, and valid pledge amount.', 'error');
      return;
    }
    setSavingPlg(true);
    try {
      await onCreatePledge({
        donorName: plgDonor.trim(),
        projectName: plgProject.trim(),
        pledgedAmount: amt,
        paidAmount: 0,
        dueDate: plgDue,
      });
      setPlgDonor('');
      setPlgProject('');
      setPlgAmount('');
      setPlgModalOpen(false);
      onNotify('Pledge created.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create pledge.', 'error');
    } finally {
      setSavingPlg(false);
    }
  };

  const handleExport = () => {
    exportToCSV(
      `nazareth-donations-${today}.csv`,
      ['Reference', 'Date', 'Donor', 'Category', 'Payment Method', 'Amount (GHS)', 'Status', 'Verified By'],
      filteredDonations.map((d) => [
        d.referenceNo, d.date, d.donorName, d.category, d.paymentMethod, d.amount, d.verificationStatus, d.verifiedBy ?? '',
      ]),
    );
    onNotify('Financial statement exported to CSV.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Donations &amp; Finance</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            Default currency: Ghana Cedi (GHS / GH₵) · Unverified payments never inflate confirmed totals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold">
            <Download className="w-4 h-4 text-[#4D2380]" /> Export CSV
          </button>
          <button type="button" onClick={() => setDonModalOpen(true)} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold">
            <Plus className="w-4 h-4 text-[#E8BD43]" /> Record Donation
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
          <div className="text-xs font-medium text-[#777381]">Verified Giving (6 Mo)</div>
          <div className="font-display text-2xl font-bold text-[#35145E] tabular-nums mt-1">{formatGHS(overview.totalReceived)}</div>
          <div className="text-xs text-[#26A269] font-semibold mt-1">{overview.verifiedCount} verified transactions</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
          <div className="text-xs font-medium text-[#777381]">Pending Verification</div>
          <div className="font-display text-2xl font-bold text-[#D9A91F] tabular-nums mt-1">{formatGHS(overview.pendingTotal)}</div>
          <div className="text-xs text-[#777381] mt-1">{overview.pendingCount} awaiting treasury check</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
          <div className="text-xs font-medium text-[#777381]">Total Expenses</div>
          <div className="font-display text-2xl font-bold text-[#292333] tabular-nums mt-1">{formatGHS(totalExpenses)}</div>
          <div className="text-xs text-[#777381] mt-1">{store.expenses.length} logged disbursements</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
          <div className="text-xs font-medium text-[#777381]">Net Position (6 Mo)</div>
          <div className="font-display text-2xl font-bold text-[#26A269] tabular-nums mt-1">{formatGHS(netBalance)}</div>
          <div className="text-xs text-[#777381] mt-1">Verified inflow minus expenses</div>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
        <h2 className="font-display text-base font-bold text-[#35145E] mb-2">Verified Giving Trend (6 Months)</h2>
        <DonationChart points={overview.points} heightClass="h-[220px]" />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E8E4ED]">
          {(['donations', 'pledges', 'expenses'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                tab === t ? 'bg-[#35145E] text-white' : 'text-[#777381] hover:text-[#35145E]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 'pledges' && (
          <button type="button" onClick={() => setPlgModalOpen(true)} className="h-9 px-3.5 rounded-xl bg-[#E2B42D] text-[#291047] text-xs font-bold inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" /> Add Pledge
          </button>
        )}
        {tab === 'expenses' && (
          <button type="button" onClick={() => setExpModalOpen(true)} className="h-9 px-3.5 rounded-xl bg-[#35145E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[#E8BD43]" /> Log Expense
          </button>
        )}
      </div>

      {tab === 'donations' && (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
          <div className="p-4 border-b border-[#E8E4ED] flex flex-wrap gap-2.5">
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-9 px-3 rounded-xl border border-[#E8E4ED] text-xs bg-white">
              <option value="All">All Categories</option>
              {DONATION_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-3 rounded-xl border border-[#E8E4ED] text-xs bg-white">
              <option value="All">All Statuses</option>
              <option value="Verified">Verified</option>
              <option value="Pending">Pending</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Donor</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                {filteredDonations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-[#777381]">
                      No donations recorded yet. Click &ldquo;Record Donation&rdquo; to log giving.
                    </td>
                  </tr>
                ) : (
                  filteredDonations.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F7F5FA]/60">
                    <td className="py-3 px-4 font-mono text-xs text-[#777381] whitespace-nowrap">{d.referenceNo}</td>
                    <td className="py-3 px-4 font-semibold text-[#292333] whitespace-nowrap">{d.donorName}</td>
                    <td className="py-3 px-4 text-[#4D2380] font-medium whitespace-nowrap">{d.category}</td>
                    <td className="py-3 px-4 text-xs text-[#777381] whitespace-nowrap">{d.paymentMethod}</td>
                    <td className="py-3 px-4 text-xs text-[#777381] tabular-nums whitespace-nowrap">{d.date}</td>
                    <td className="py-3 px-4 text-right font-bold text-[#35145E] tabular-nums whitespace-nowrap">{formatGHS(d.amount)}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-bold ${
                        d.verificationStatus === 'Verified' ? 'text-[#26A269]' :
                        d.verificationStatus === 'Pending' ? 'text-[#D9A91F]' : 'text-[#9B2C3B]'
                      }`}>
                        {d.verificationStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {d.verificationStatus === 'Pending' && (
                          <>
                            <button
                              type="button"
                              disabled={verifyingId === d.id}
                              onClick={async () => {
                                setVerifyingId(d.id);
                                try {
                                  await onVerifyDonation(d.id, 'Verified');
                                  onNotify(`Verified ${d.referenceNo}. Totals updated.`, 'success');
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Unable to verify donation.', 'error');
                                } finally {
                                  setVerifyingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#26A269] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                            >
                              {verifyingId === d.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              {verifyingId === d.id ? 'Updating...' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              disabled={verifyingId === d.id}
                              onClick={async () => {
                                setVerifyingId(d.id);
                                try {
                                  await onVerifyDonation(d.id, 'Rejected');
                                  onNotify(`Marked ${d.referenceNo} as Rejected.`, 'info');
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Unable to reject donation.', 'error');
                                } finally {
                                  setVerifyingId(null);
                                }
                              }}
                              aria-label="Reject donation"
                              className="p-1.5 rounded-lg text-[#9B2C3B] hover:bg-red-50 disabled:opacity-60"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptDon(d)}
                          aria-label={`Receipt for ${d.referenceNo}`}
                          className="p-1.5 rounded-lg text-[#4D2380] hover:bg-[#EFEBF6]"
                        >
                          <Receipt className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'pledges' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {store.pledges.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
              No pledges recorded yet. Click &ldquo;Add Pledge&rdquo; to track commitments.
            </div>
          ) : (
            store.pledges.map((p) => {
              const pct = Math.min(100, Math.round((p.paidAmount / Math.max(1, p.pledgedAmount)) * 100));
              const remaining = Math.max(0, p.pledgedAmount - p.paidAmount);
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-[#35145E]">{p.projectName}</h3>
                      <p className="text-xs text-[#777381]">{p.donorName} · Due {p.dueDate}</p>
                    </div>
                    <span className={`text-xs font-bold ${p.status === 'Fulfilled' ? 'text-[#26A269]' : 'text-[#D9A91F]'}`}>{p.status}</span>
                  </div>
                  <div className="mt-4 flex justify-between text-xs font-semibold tabular-nums">
                    <span>Paid: {formatGHS(p.paidAmount)}</span>
                    <span>Target: {formatGHS(p.pledgedAmount)}</span>
                  </div>
                  <div className="mt-2 h-2.5 rounded-full bg-[#EFEBF6] overflow-hidden">
                    <div className="h-full bg-[#4D2380] rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs text-[#777381] tabular-nums">Balance: {formatGHS(remaining)}</span>
                    {remaining > 0 && (
                      <button
                        type="button"
                        disabled={payingPledgeId === p.id}
                        onClick={async () => {
                          setPayingPledgeId(p.id);
                          try {
                            await onRecordPledgePayment(p.id, Math.min(remaining, 1000));
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'Unable to record pledge payment.', 'error');
                          } finally {
                            setPayingPledgeId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#4D2380] hover:text-[#D9A91F] disabled:opacity-60"
                      >
                        {payingPledgeId === p.id && <Loader2 className="w-3 h-3 animate-spin" />}
                        {payingPledgeId === p.id ? 'Updating...' : '+ Log GH₵ 1,000'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'expenses' && (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Expense</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Approved By</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
              {store.expenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[#777381]">No expenses logged yet.</td>
                </tr>
              ) : (
                store.expenses.map((ex) => (
                  <tr key={ex.id} className="align-top">
                    <td className="py-3 px-4 font-mono text-xs text-[#777381] whitespace-nowrap">{ex.referenceNo}</td>
                    <td className="py-3 px-4 min-w-[200px]">
                      <div className="font-semibold text-[#292333]">{ex.title}</div>
                      {ex.notes && (
                        <div className="text-xs text-[#777381] mt-0.5 line-clamp-2">{ex.notes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {ex.category
                          .split(',')
                          .map((c) => c.trim())
                          .filter(Boolean)
                          .map((cat) => (
                            <span
                              key={cat}
                              className="inline-block px-2 py-0.5 rounded-md bg-[#F7F5FA] border border-[#E8E4ED] text-[11px] font-semibold text-[#4D2380] whitespace-nowrap"
                            >
                              {cat}
                            </span>
                          ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#777381] whitespace-nowrap">{ex.approvedBy}</td>
                    <td className="py-3 px-4 text-xs text-[#777381] tabular-nums whitespace-nowrap">{ex.date}</td>
                    <td className="py-3 px-4 text-right font-bold text-[#9B2C3B] tabular-nums whitespace-nowrap">{formatGHS(ex.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Record Donation Modal */}
      <Modal open={donModalOpen} onClose={() => setDonModalOpen(false)} title="Record Donation" subtitle="Saved as Pending until treasury verifies the transaction.">
        <form onSubmit={handleCreateDonation} className="space-y-4" noValidate>
          <div>
            <label htmlFor="don-donor" className="block text-xs font-semibold text-[#292333] mb-1">Donor Name *</label>
            <input id="don-donor" value={donorName} onChange={(e) => setDonorName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="Full name of donor" />
            {donErrors.donorName && <p className="text-xs text-red-600 mt-1">{donErrors.donorName}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="don-cat" className="block text-xs font-semibold text-[#292333] mb-1">Category</label>
              <select id="don-cat" value={donCat} onChange={(e) => setDonCat(e.target.value as DonationCategory)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                {DONATION_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="don-method" className="block text-xs font-semibold text-[#292333] mb-1">Payment Method</label>
              <select id="don-method" value={donMethod} onChange={(e) => setDonMethod(e.target.value as PaymentMethod)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="don-amount" className="block text-xs font-semibold text-[#292333] mb-1">Amount (GH₵) *</label>
              <input id="don-amount" type="number" step="0.01" value={donAmount} onChange={(e) => setDonAmount(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm tabular-nums" placeholder="1500" />
              {donErrors.amount && <p className="text-xs text-red-600 mt-1">{donErrors.amount}</p>}
            </div>
            <div>
              <label htmlFor="don-date" className="block text-xs font-semibold text-[#292333] mb-1">Date *</label>
              <input id="don-date" type="date" value={donDate} onChange={(e) => setDonDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="don-notes" className="block text-xs font-semibold text-[#292333] mb-1">Notes / Mobile Money Ref</label>
            <input id="don-notes" value={donNotes} onChange={(e) => setDonNotes(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="Optional transaction note" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setDonModalOpen(false)} disabled={savingDon} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={savingDon} className="h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
              {savingDon && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingDon ? 'Recording...' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={expModalOpen}
        onClose={() => {
          if (!savingExp) setExpModalOpen(false);
        }}
        title="Log Church Expense"
        subtitle="Enter the expense name, description, and select or type one or more matching categories."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div>
            <label htmlFor="exp-title" className="block text-xs font-semibold text-[#292333] mb-1">
              Expense Name *
            </label>
            <input
              id="exp-title"
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="e.g. Monthly ECG Electricity Bill, Choir Microphone Purchase"
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:border-[#4D2380]"
            />
          </div>

          <div>
            <label htmlFor="exp-description" className="block text-xs font-semibold text-[#292333] mb-1">
              Description
            </label>
            <textarea
              id="exp-description"
              rows={2}
              value={expDescription}
              onChange={(e) => setExpDescription(e.target.value)}
              placeholder="Describe what this expense covers (vendor, period, voucher/receipt details)..."
              className="w-full px-3 py-2 rounded-xl border border-[#E8E4ED] text-sm resize-none focus:outline-none focus:border-[#4D2380]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="exp-custom-cat" className="block text-xs font-semibold text-[#292333]">
                Categories * <span className="font-normal text-[#777381]">(select one or more, or type your own)</span>
              </label>
              {expCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpCategories([])}
                  className="text-[11px] font-semibold text-[#777381] hover:text-[#9B2C3B]"
                >
                  Clear ({expCategories.length})
                </button>
              )}
            </div>

            {expCategories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2 p-2 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED]">
                {expCategories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#35145E] text-white text-[11px] font-semibold"
                  >
                    {cat}
                    <button
                      type="button"
                      onClick={() => toggleExpCategory(cat)}
                      aria-label={`Remove ${cat}`}
                      className="text-[#E2D4F4] hover:text-[#E8BD43]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-xl border border-[#E8E4ED] bg-[#FDFCFE]">
              {allExpenseCategories.map((cat) => {
                const selected = expCategories.some((c) => c.toLowerCase() === cat.toLowerCase());
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleExpCategory(cat)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-[#35145E] text-white border-[#35145E]'
                        : 'bg-white text-[#292333] border-[#E8E4ED] hover:border-[#4D2380] hover:text-[#4D2380]'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 text-[#E8BD43]" />}
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2 mt-2">
              <input
                id="exp-custom-cat"
                type="text"
                value={expCustomCategory}
                onChange={(e) => setExpCustomCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomExpCategory();
                  }
                }}
                placeholder="Type a custom category (e.g. Youth Retreat, Generator Service)"
                className="flex-1 h-9 px-3 rounded-xl border border-[#E8E4ED] text-xs focus:outline-none focus:border-[#4D2380]"
              />
              <button
                type="button"
                onClick={handleAddCustomExpCategory}
                className="h-9 px-3.5 rounded-xl bg-[#EFEBF6] hover:bg-[#E2D4F4] text-[#35145E] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="exp-method" className="block text-xs font-semibold text-[#292333] mb-1">
                Payment Method
              </label>
              <select
                id="exp-method"
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm focus:outline-none focus:border-[#4D2380]"
              >
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="exp-amount" className="block text-xs font-semibold text-[#292333] mb-1">
                Amount (GH₵) *
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm tabular-nums focus:outline-none focus:border-[#4D2380]"
              />
            </div>
            <div>
              <label htmlFor="exp-date" className="block text-xs font-semibold text-[#292333] mb-1">
                Date *
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:border-[#4D2380]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button
              type="button"
              onClick={() => setExpModalOpen(false)}
              disabled={savingExp}
              className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingExp}
              className="h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
            >
              {savingExp && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingExp ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pledge Modal */}
      <Modal open={plgModalOpen} onClose={() => setPlgModalOpen(false)} title="Record New Pledge">
        <form onSubmit={handleCreatePledge} className="space-y-4">
          <input required value={plgDonor} onChange={(e) => setPlgDonor(e.target.value)} placeholder="Donor full name" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <input required value={plgProject} onChange={(e) => setPlgProject(e.target.value)} placeholder="Project / Fund name" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" required value={plgAmount} onChange={(e) => setPlgAmount(e.target.value)} placeholder="Pledged amount (GH₵)" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="date" value={plgDue} onChange={(e) => setPlgDue(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={savingPlg} className="h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
              {savingPlg && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingPlg ? 'Creating...' : 'Create Pledge'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Receipt Modal */}
      <Modal open={Boolean(receiptDon)} onClose={() => setReceiptDon(null)} title="Official Giving Receipt" maxWidthClass="max-w-md">
        {receiptDon && (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-[#35145E] text-white text-center">
              <div className="font-serif text-xl font-semibold">Nazareth</div>
              <div className="text-xs text-[#E2D4F4]">{store.churchSettings.churchName}</div>
            </div>
            <div className="space-y-2 border-b border-[#E8E4ED] pb-4 text-xs">
              <div className="flex justify-between"><span className="text-[#777381]">Reference</span><span className="font-mono font-bold">{receiptDon.referenceNo}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Donor</span><span className="font-bold">{receiptDon.donorName}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Category</span><span>{receiptDon.category}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Payment Method</span><span>{receiptDon.paymentMethod}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Date</span><span>{receiptDon.date}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Status</span><span className="font-bold">{receiptDon.verificationStatus}</span></div>
            </div>
            <div className="flex justify-between items-center">
              <span className="font-semibold text-[#777381]">Total Amount</span>
              <span className="font-display text-2xl font-bold text-[#35145E] tabular-nums">{formatGHS(receiptDon.amount, 2)}</span>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full h-10 rounded-xl bg-[#35145E] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 no-print"
            >
              <Printer className="w-4 h-4 text-[#E8BD43]" /> Print Receipt
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
