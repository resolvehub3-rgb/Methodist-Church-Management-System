import { useMemo, useState, type FormEvent } from 'react';
import { Download, Plus, Search, Wallet, X } from 'lucide-react';
import {
  FINANCE_INCOME_CATEGORIES,
  FINANCE_PAYMENT_METHODS,
  hasFinancePermission,
  type FinanceIncomeCategory,
  type FinancePaymentMethod,
  type FinanceReceiptType,
  type FinanceWorkspaceData,
} from '../../../types/finance';
import type { Member } from '../../../types/gracehub';
import { buildCsvContent, formatGHS, getAccraToday } from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  FinancePrimaryButton,
  FinanceSecondaryButton,
  FinanceSectionHeader,
  FinanceStatusText,
  financeInputClass,
  financeLabelClass,
} from '../FinanceUI';

interface IncomeManagementViewProps {
  data: FinanceWorkspaceData;
  members: readonly Member[];
  departments: readonly string[];
  onCreateIncome: (input: {
    contributorName: string;
    isAnonymous: boolean;
    memberId?: string;
    category: FinanceIncomeCategory;
    paymentMethod: FinancePaymentMethod;
    amount: number;
    transactionDate: string;
    fundId?: string;
    bankAccountId?: string;
    departmentName?: string;
    projectName?: string;
    notes?: string;
    issueReceipt?: boolean;
    receiptType?: FinanceReceiptType;
  }) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function IncomeManagementView({
  data,
  members,
  departments,
  onCreateIncome,
  onNotify,
}: IncomeManagementViewProps) {
  const canCreate = hasFinancePermission(data.callerPermissions, 'finance:income_create');
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');
  const [saving, setSaving] = useState(false);

  const [isAnonymous, setIsAnonymous] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [contributorName, setContributorName] = useState('');
  const [category, setCategory] = useState<FinanceIncomeCategory>('Tithes');
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('Cash');
  const [amount, setAmount] = useState('');
  const [transactionDate, setTransactionDate] = useState(getAccraToday());
  const [fundId, setFundId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [notes, setNotes] = useState('');
  const [issueReceipt, setIssueReceipt] = useState(true);
  const [receiptType, setReceiptType] = useState<FinanceReceiptType>('Donor');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.incomeRecords.filter((r) => {
      if (catFilter !== 'All' && r.category !== catFilter) return false;
      if (methodFilter !== 'All' && r.paymentMethod !== methodFilter) return false;
      if (!q) return true;
      return (
        r.referenceNo.toLowerCase().includes(q) ||
        r.contributorName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.receiptRef ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.incomeRecords, search, catFilter, methodFilter]);

  const totalPesewas = useMemo(
    () => filtered.filter((r) => r.status === 'Posted').reduce((s, r) => s + r.amountPesewas, 0),
    [filtered],
  );

  const handleExportCsv = () => {
    const csv = buildCsvContent(
      ['Date', 'Reference', 'Receipt', 'Contributor', 'Category', 'Method', 'Fund', 'Department', 'Amount (GHS)', 'Status'],
      filtered.map((r) => [
        r.transactionDate,
        r.referenceNo,
        r.receiptRef ?? '',
        r.isAnonymous ? 'Anonymous' : r.contributorName,
        r.category,
        r.paymentMethod,
        data.funds.find((f) => f.id === r.fundId)?.name ?? '',
        r.departmentName ?? '',
        (r.amountPesewas / 100).toFixed(2),
        r.status,
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nazareth-income-${getAccraToday()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      onNotify('Enter a valid positive amount.', 'error');
      return;
    }
    if (!isAnonymous && !contributorName.trim()) {
      onNotify('Enter contributor name or mark Anonymous.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onCreateIncome({
        contributorName: contributorName.trim(),
        isAnonymous,
        memberId: memberId || undefined,
        category,
        paymentMethod,
        amount: num,
        transactionDate,
        fundId: fundId || undefined,
        bankAccountId: bankAccountId || undefined,
        departmentName: departmentName || undefined,
        projectName: projectName.trim() || undefined,
        notes: notes.trim() || undefined,
        issueReceipt,
        receiptType,
      });
      setModalOpen(false);
      setAmount('');
      setContributorName('');
      setMemberId('');
      setNotes('');
      onNotify('Income recorded and posted cleanly.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save income.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Income Management"
        subtitle={`Posted inflows across tithes, offerings, donations, welfare, fundraising, and projects · Total: ${formatGHS(totalPesewas)}`}
        action={
          <>
            <FinanceSecondaryButton onClick={handleExportCsv} disabled={filtered.length === 0}>
              <Download className="w-4 h-4" />
              Export CSV
            </FinanceSecondaryButton>
            {canCreate && (
              <FinancePrimaryButton onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" />
                Record Income
              </FinancePrimaryButton>
            )}
          </>
        }
      />

      <FinanceCard className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[#6B8572]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reference, contributor, receipt..."
              className={`${financeInputClass} pl-9`}
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={financeInputClass} aria-label="Filter income category">
            <option value="All">All Income Categories</option>
            {FINANCE_INCOME_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className={financeInputClass} aria-label="Filter payment method">
            <option value="All">All Payment Methods</option>
            {FINANCE_PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <FinanceEmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No Income Records Found"
            description="Record tithes, offerings, donations, pledge receipts, welfare, or building fund inflows to build your official income register."
            action={canCreate ? <FinancePrimaryButton onClick={() => setModalOpen(true)}>Record First Income</FinancePrimaryButton> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2.5 px-3 font-semibold">Date</th>
                  <th className="py-2.5 px-3 font-semibold">Ref / Receipt</th>
                  <th className="py-2.5 px-3 font-semibold">Contributor</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Method</th>
                  <th className="py-2.5 px-3 font-semibold">Fund / Dept</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap text-[#4B6352] dark:text-[#B9D6C0]">{r.transactionDate}</td>
                    <td className="py-3 px-3">
                      <div className="font-mono text-[11px] font-semibold text-[#013C12] dark:text-white">{r.referenceNo}</div>
                      {r.receiptRef && <div className="font-mono text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">{r.receiptRef}</div>}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#013C12] dark:text-white">{r.isAnonymous ? 'Anonymous' : r.contributorName}</td>
                    <td className="py-3 px-3 text-[#23412B] dark:text-[#E5F2E8]">{r.category}</td>
                    <td className="py-3 px-3 text-[#4B6352] dark:text-[#B9D6C0]">{r.paymentMethod}</td>
                    <td className="py-3 px-3 text-[#4B6352] dark:text-[#B9D6C0]">
                      {data.funds.find((f) => f.id === r.fundId)?.name || '—'}
                      {r.departmentName ? ` · ${r.departmentName}` : ''}
                    </td>
                    <td className="py-3 px-3 text-right font-bold tabular-nums text-[#024D18] dark:text-[#12C80D] whitespace-nowrap">
                      {formatGHS(r.amountPesewas)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <FinanceStatusText status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#013C12] dark:text-white">Record Church Income</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close income modal" className="p-1.5 rounded-lg hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center gap-2">
                <input
                  id="fin-inc-anon"
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="w-4 h-4 accent-[#12C80D]"
                />
                <label htmlFor="fin-inc-anon" className="text-xs font-semibold text-[#013C12] dark:text-white">
                  Anonymous contribution (hide donor name on receipt)
                </label>
              </div>

              {!isAnonymous && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={financeLabelClass}>Select Member (optional)</label>
                    <select
                      value={memberId}
                      onChange={(e) => {
                        setMemberId(e.target.value);
                        const m = members.find((x) => x.id === e.target.value);
                        if (m) setContributorName(`${m.firstName} ${m.lastName}`.trim());
                      }}
                      className={financeInputClass}
                    >
                      <option value="">External / Walk-in</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={financeLabelClass}>Contributor Name *</label>
                    <input
                      type="text"
                      required
                      value={contributorName}
                      onChange={(e) => setContributorName(e.target.value)}
                      placeholder="Full name or group"
                      className={financeInputClass}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={financeLabelClass}>Category *</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as FinanceIncomeCategory)} className={financeInputClass}>
                    {FINANCE_INCOME_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Payment Method *</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as FinancePaymentMethod)} className={financeInputClass}>
                    {FINANCE_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Amount (GH₵) *</label>
                  <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={financeInputClass} />
                </div>
                <div>
                  <label className={financeLabelClass}>Transaction Date *</label>
                  <input type="date" required value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} className={financeInputClass} />
                </div>
                <div>
                  <label className={financeLabelClass}>Fund Allocation</label>
                  <select value={fundId} onChange={(e) => setFundId(e.target.value)} className={financeInputClass}>
                    <option value="">General / Default</option>
                    {data.funds.filter((f) => f.status === 'Active').map((f) => (
                      <option key={f.id} value={f.id}>{f.name} ({f.fundType})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Deposit To Account</label>
                  <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className={financeInputClass}>
                    <option value="">Unassigned</option>
                    {data.bankAccounts.filter((b) => b.isActive).map((b) => (
                      <option key={b.id} value={b.id}>{b.accountName} ({b.accountType})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Department / Ministry</label>
                  <select value={departmentName} onChange={(e) => setDepartmentName(e.target.value)} className={financeInputClass}>
                    <option value="">Church-Wide</option>
                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Project (optional)</label>
                  <input type="text" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. Sanctuary Roof" className={financeInputClass} />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#013C12] dark:text-white">
                  <input type="checkbox" checked={issueReceipt} onChange={(e) => setIssueReceipt(e.target.checked)} className="w-4 h-4 accent-[#12C80D]" />
                  Issue Official Receipt
                </label>
                {issueReceipt && (
                  <select value={receiptType} onChange={(e) => setReceiptType(e.target.value as FinanceReceiptType)} className="h-8 px-2.5 rounded-lg border border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#0D1C12] text-xs">
                    <option value="Donor">Donor / Member Receipt</option>
                    <option value="Internal">Internal Receipt</option>
                  </select>
                )}
              </div>

              <div>
                <label className={financeLabelClass}>Notes</label>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional service or narration note" className={`${financeInputClass} h-auto py-2`} />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <FinanceSecondaryButton onClick={() => setModalOpen(false)}>Cancel</FinanceSecondaryButton>
                <FinancePrimaryButton type="submit" disabled={saving}>
                  {saving ? 'Posting...' : 'Post Income'}
                </FinancePrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
