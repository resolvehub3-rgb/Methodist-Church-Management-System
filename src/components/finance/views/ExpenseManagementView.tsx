import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeftRight, CreditCard, Plus, Search, X } from 'lucide-react';
import {
  FINANCE_EXPENSE_CATEGORIES,
  FINANCE_PAYMENT_METHODS,
  hasFinancePermission,
  type FinanceExpenseCategory,
  type FinanceExpenseRequest,
  type FinancePaymentMethod,
  type FinanceWorkspaceData,
} from '../../../types/finance';
import { formatGHS, getAccraToday } from '../../../utils/financeEngine';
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

interface ExpenseManagementViewProps {
  data: FinanceWorkspaceData;
  departments: readonly string[];
  onCreateExpense: (input: {
    title: string;
    description: string;
    category: FinanceExpenseCategory;
    payeeName: string;
    departmentName?: string;
    projectName?: string;
    fundId?: string;
    bankAccountId?: string;
    paymentMethod: FinancePaymentMethod;
    amount: number;
    requestDate: string;
    dueDate?: string;
    submitNow: boolean;
    notes?: string;
  }) => Promise<void>;
  onTransitionExpense: (
    id: string,
    action: 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel',
    options?: { reason?: string; paymentReference?: string; bankAccountId?: string; paymentDate?: string },
  ) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function ExpenseManagementView({
  data,
  departments,
  onCreateExpense,
  onTransitionExpense,
  onNotify,
}: ExpenseManagementViewProps) {
  const canRequest = hasFinancePermission(data.callerPermissions, 'finance:expense_request');
  const canPay = hasFinancePermission(data.callerPermissions, 'finance:expense_pay');

  const [modalOpen, setModalOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<FinanceExpenseRequest | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [payBankId, setPayBankId] = useState('');
  const [payDate, setPayDate] = useState(getAccraToday());
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<FinanceExpenseCategory>('Operations');
  const [payeeName, setPayeeName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [fundId, setFundId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('Bank Transfer');
  const [amount, setAmount] = useState('');
  const [requestDate, setRequestDate] = useState(getAccraToday());
  const [submitNow, setSubmitNow] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.expenseRequests.filter((e) => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.referenceNo.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.payeeName.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
      );
    });
  }, [data.expenseRequests, search, statusFilter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      onNotify('Enter a valid positive amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onCreateExpense({
        title: title.trim(),
        description: description.trim(),
        category,
        payeeName: payeeName.trim(),
        departmentName: departmentName || undefined,
        projectName: projectName.trim() || undefined,
        fundId: fundId || undefined,
        bankAccountId: bankAccountId || undefined,
        paymentMethod,
        amount: num,
        requestDate,
        submitNow,
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setPayeeName('');
      setAmount('');
      onNotify(submitNow ? 'Expense submitted for approval.' : 'Expense saved as draft.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save expense request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExecutePay = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      await onTransitionExpense(payTarget.id, 'pay', {
        paymentReference: paymentRef.trim() || undefined,
        bankAccountId: payBankId || undefined,
        paymentDate: payDate,
      });
      setPayTarget(null);
      setPaymentRef('');
      onNotify('Approved expense paid and posted to General Ledger.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payment execution failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Expense Management"
        subtitle="Approval is strictly separated from payment execution. Expenses progress from Draft to Pending Approval, Approved, and Paid."
        action={
          canRequest ? (
            <FinancePrimaryButton onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" />
              New Expense Request
            </FinancePrimaryButton>
          ) : undefined
        }
      />

      <FinanceCard className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[#6B8572]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voucher, title, payee..."
              className={`${financeInputClass} pl-9`}
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={financeInputClass} aria-label="Filter expense status">
            <option value="All">All Workflow Statuses</option>
            {['Draft', 'Pending Approval', 'Manager Approved', 'Approved', 'Rejected', 'Paid', 'Cancelled'].map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <FinanceEmptyState
            icon={<ArrowLeftRight className="w-6 h-6" />}
            title="No Expense Requests Yet"
            description="Create a voucher request with payee, category, and fund allocation to route it through church dual approval."
            action={canRequest ? <FinancePrimaryButton onClick={() => setModalOpen(true)}>Create First Request</FinancePrimaryButton> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2.5 px-3 font-semibold">Date</th>
                  <th className="py-2.5 px-3 font-semibold">Voucher</th>
                  <th className="py-2.5 px-3 font-semibold">Expense &amp; Payee</th>
                  <th className="py-2.5 px-3 font-semibold">Category / Dept</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap text-[#4B6352] dark:text-[#B9D6C0]">{exp.requestDate}</td>
                    <td className="py-3 px-3 font-mono text-[11px] font-semibold text-[#013C12] dark:text-white">{exp.referenceNo}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#013C12] dark:text-white">{exp.title}</div>
                      <div className="text-[11px] text-[#4B6352] dark:text-[#B9D6C0]">{exp.payeeName} · Req. by {exp.requestedByName}</div>
                    </td>
                    <td className="py-3 px-3 text-[#23412B] dark:text-[#E5F2E8]">
                      {exp.category}{exp.departmentName ? ` · ${exp.departmentName}` : ''}
                    </td>
                    <td className="py-3 px-3 text-right font-bold tabular-nums text-[#013C12] dark:text-white whitespace-nowrap">
                      {formatGHS(exp.amountPesewas)}
                    </td>
                    <td className="py-3 px-3">
                      <FinanceStatusText status={exp.status} />
                      {exp.rejectionReason && (
                        <div className="text-[10.5px] text-[#B91C1C] dark:text-[#F87171] mt-0.5 max-w-[180px] truncate" title={exp.rejectionReason}>
                          {exp.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canRequest && (exp.status === 'Draft' || exp.status === 'Rejected') && (
                          <button
                            type="button"
                            onClick={() => onTransitionExpense(exp.id, 'submit').catch((err) => onNotify(err.message, 'error'))}
                            className="h-7 px-2.5 rounded-lg bg-[#024D18] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Submit
                          </button>
                        )}
                        {canPay && exp.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(exp);
                              setPayBankId(exp.bankAccountId || '');
                            }}
                            className="h-7 px-2.5 rounded-lg bg-[#12C80D] text-[#01240B] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3" /> Execute Payment
                          </button>
                        )}
                        {canRequest && !['Paid', 'Cancelled'].includes(exp.status) && (
                          <button
                            type="button"
                            onClick={() => onTransitionExpense(exp.id, 'cancel').catch((err) => onNotify(err.message, 'error'))}
                            className="h-7 px-2 rounded-lg border border-[#CBE0CF] dark:border-[#24432C] text-[11px] text-[#4B6352] dark:text-[#B9D6C0] cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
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
              <h3 className="font-display text-lg font-bold text-[#013C12] dark:text-white">New Expense Request</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close expense modal" className="p-1.5 rounded-lg hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={financeLabelClass}>Expense Title *</label>
                  <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Monthly Electricity Bill" className={financeInputClass} />
                </div>
                <div>
                  <label className={financeLabelClass}>Payee / Vendor *</label>
                  <input type="text" required value={payeeName} onChange={(e) => setPayeeName(e.target.value)} placeholder="e.g. ECG Ghana" className={financeInputClass} />
                </div>
                <div>
                  <label className={financeLabelClass}>Amount (GH₵) *</label>
                  <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={financeInputClass} />
                </div>
                <div>
                  <label className={financeLabelClass}>Category</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as FinanceExpenseCategory)} className={financeInputClass}>
                    {FINANCE_EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Payment Method</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as FinancePaymentMethod)} className={financeInputClass}>
                    {FINANCE_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Fund Source</label>
                  <select value={fundId} onChange={(e) => setFundId(e.target.value)} className={financeInputClass}>
                    <option value="">General Fund</option>
                    {data.funds.filter((f) => f.status === 'Active').map((f) => (
                      <option key={f.id} value={f.id}>{f.name} ({f.isRestricted ? 'Restricted' : 'Unrestricted'})</option>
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
                  <label className={financeLabelClass}>Preferred Account</label>
                  <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className={financeInputClass}>
                    <option value="">Select at payment</option>
                    {data.bankAccounts.filter((b) => b.isActive).map((b) => (
                      <option key={b.id} value={b.id}>{b.accountName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={financeLabelClass}>Request Date</label>
                  <input type="date" value={requestDate} onChange={(e) => setRequestDate(e.target.value)} className={financeInputClass} />
                </div>
                <div className="sm:col-span-2">
                  <label className={financeLabelClass}>Project (optional)</label>
                  <input type="text" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Optional project name" className={financeInputClass} />
                </div>
                <div className="sm:col-span-2">
                  <label className={financeLabelClass}>Description / Justification</label>
                  <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Explain purpose and invoice details" className={`${financeInputClass} h-auto py-2`} />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#013C12] dark:text-white">
                <input type="checkbox" checked={submitNow} onChange={(e) => setSubmitNow(e.target.checked)} className="w-4 h-4 accent-[#12C80D]" />
                Submit immediately for approval
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <FinanceSecondaryButton onClick={() => setModalOpen(false)}>Cancel</FinanceSecondaryButton>
                <FinancePrimaryButton type="submit" disabled={saving}>
                  {saving ? 'Saving...' : submitNow ? 'Submit Request' : 'Save Draft'}
                </FinancePrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl w-full max-w-md p-6">
            <h3 className="font-display text-lg font-bold text-[#013C12] dark:text-white">Execute Payment</h3>
            <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
              {payTarget.title} · {payTarget.payeeName} · <strong className="tabular-nums">{formatGHS(payTarget.amountPesewas)}</strong>
            </p>
            <form onSubmit={handleExecutePay} className="space-y-3 mt-4">
              <div>
                <label className={financeLabelClass}>Pay From Account</label>
                <select value={payBankId} onChange={(e) => setPayBankId(e.target.value)} className={financeInputClass}>
                  <option value="">Default payment account</option>
                  {data.bankAccounts.filter((b) => b.isActive).map((b) => (
                    <option key={b.id} value={b.id}>{b.accountName} ({b.accountType})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={financeLabelClass}>Payment Date</label>
                <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={financeInputClass} />
              </div>
              <div>
                <label className={financeLabelClass}>Bank / Cheque / MoMo Reference</label>
                <input type="text" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="Auto-generated if left blank" className={financeInputClass} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <FinanceSecondaryButton onClick={() => setPayTarget(null)}>Cancel</FinanceSecondaryButton>
                <FinancePrimaryButton type="submit" disabled={saving}>{saving ? 'Processing...' : 'Confirm Payment'}</FinancePrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
