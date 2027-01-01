import { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, CheckSquare, ShieldCheck, XCircle } from 'lucide-react';
import type { FinanceWorkspaceData } from '../../../types/finance';
import { hasFinancePermission } from '../../../types/finance';
import { evaluateExpenseApprovalAction, formatGHS, getAccraToday } from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  financeLabelClass,
  FinancePrimaryButton,
  FinanceSecondaryButton,
  FinanceSectionHeader,
  FinanceStatusText,
} from '../FinanceUI';

interface ApprovalManagementViewProps {
  data: FinanceWorkspaceData;
  currentUserId: string;
  onTransitionExpense: (
    expenseId: string,
    action: 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel',
    options?: { reason?: string; paymentReference?: string; bankAccountId?: string; paymentDate?: string },
  ) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function ApprovalManagementView({
  data,
  currentUserId,
  onTransitionExpense,
  onNotify,
}: ApprovalManagementViewProps) {
  const canL1 = hasFinancePermission(data.callerPermissions, 'finance:expense_approve_l1');
  const canFinal = hasFinancePermission(data.callerPermissions, 'finance:expense_approve_final');
  const canPay = hasFinancePermission(data.callerPermissions, 'finance:expense_pay');

  const [tab, setTab] = useState<'queue' | 'approved' | 'history'>('queue');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [payingId, setPayingId] = useState<string | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [payBankId, setPayBankId] = useState('');
  const [payDate, setPayDate] = useState(getAccraToday());

  const fundById = useMemo(() => new Map(data.funds.map((f) => [f.id, f])), [data.funds]);

  const queueItems = useMemo(
    () => data.expenseRequests.filter((e) => e.status === 'Pending Approval' || e.status === 'Manager Approved'),
    [data.expenseRequests],
  );
  const approvedItems = useMemo(
    () => data.expenseRequests.filter((e) => e.status === 'Approved'),
    [data.expenseRequests],
  );
  const historyItems = useMemo(
    () => data.expenseRequests.filter((e) => ['Paid', 'Rejected', 'Cancelled'].includes(e.status)),
    [data.expenseRequests],
  );

  const visible = tab === 'queue' ? queueItems : tab === 'approved' ? approvedItems : historyItems;

  const runAction = async (
    expenseId: string,
    action: 'approve_l1' | 'approve_final' | 'reject' | 'pay',
    options?: { reason?: string; paymentReference?: string; bankAccountId?: string; paymentDate?: string },
  ) => {
    setBusyId(expenseId);
    try {
      await onTransitionExpense(expenseId, action, options);
      setRejectingId(null);
      setRejectReason('');
      setPayingId(null);
      setPaymentRef('');
      onNotify(
        action === 'approve_l1'
          ? 'Stage 1 (Finance Manager) approval recorded.'
          : action === 'approve_final'
            ? 'Final approval recorded. Ready for separate payment execution.'
            : action === 'pay'
              ? 'Payment executed and posted to the ledger.'
              : 'Request rejected with recorded reason.',
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Approval Management"
        subtitle="Enforces dual approval, blocks self-approval, and separates approval from payment execution."
      />

      {/* Governance Notice */}
      <FinanceCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F2FAF3] dark:bg-[#13251A]">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#D7F3DA] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="text-xs leading-relaxed">
            <div className="font-bold text-[#013C12] dark:text-white">Active Governance Policy</div>
            <p className="text-[#35523E] dark:text-[#B9D6C0]">
              {data.settings.requireDualApprovalForAllExpenses
                ? 'Dual approval is required for ALL expense requests.'
                : `Dual approval is required for requests ≥ ${formatGHS(data.settings.dualApprovalThresholdPesewas)}.`}{' '}
              Requesters cannot approve their own vouchers, and approved requests must be paid in a separate step.
            </p>
          </div>
        </div>
      </FinanceCard>

      {/* Tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        {([
          { id: 'queue', label: `Awaiting Approval (${queueItems.length})` },
          { id: 'approved', label: `Ready for Payment (${approvedItems.length})` },
          { id: 'history', label: `Completed / Rejected (${historyItems.length})` },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-9 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#024D18] text-white'
                : 'bg-white dark:bg-[#13251A] text-[#013C12] dark:text-[#B9D6C0] border border-[#D4E4D7] dark:border-[#24432C] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Request Cards */}
      {visible.length === 0 ? (
        <FinanceCard>
          <FinanceEmptyState
            icon={<CheckSquare className="w-6 h-6" />}
            title="Nothing in this Queue"
            description="Submitted expense requests will appear here with full dual-approval verification controls."
          />
        </FinanceCard>
      ) : (
        <div className="space-y-4">
          {visible.map((exp) => {
            const fund = exp.fundId ? fundById.get(exp.fundId) : undefined;
            const l1Eval = evaluateExpenseApprovalAction(exp, currentUserId, 'approve_l1', data.settings);
            const finalEval = evaluateExpenseApprovalAction(exp, currentUserId, 'approve_final', data.settings);
            const payEval = evaluateExpenseApprovalAction(exp, currentUserId, 'pay', data.settings);

            return (
              <FinanceCard key={exp.id} className="p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold tracking-wider text-[#4B6352] dark:text-[#8FB498]">
                        {exp.referenceNo}
                      </span>
                      <FinanceStatusText status={exp.status} />
                    </div>
                    <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white mt-1">
                      {exp.title}
                    </h3>
                    <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-0.5">{exp.description}</p>
                    <div className="flex items-center gap-x-4 gap-y-1 flex-wrap mt-2 text-xs text-[#35523E] dark:text-[#B9D6C0]">
                      <span>Payee: <strong>{exp.payeeName}</strong></span>
                      <span>Category: <strong>{exp.category}</strong></span>
                      <span>Fund: <strong>{fund?.name || 'General'}</strong></span>
                      {exp.departmentName && <span>Dept: <strong>{exp.departmentName}</strong></span>}
                      <span>Requested by: <strong>{exp.requestedByName}</strong></span>
                    </div>
                  </div>
                  <div className="md:text-right shrink-0">
                    <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums">
                      {formatGHS(exp.amountPesewas)}
                    </div>
                    <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-0.5">
                      {exp.paymentMethod} · {exp.requestDate}
                    </div>
                  </div>
                </div>

                {/* Approval Timeline */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-3 border-t border-[#E3EFE5] dark:border-[#24432C]">
                  <div className="rounded-xl bg-[#F5FAF6] dark:bg-[#0D1C12] px-3 py-2">
                    <div className="text-[10.5px] font-semibold text-[#4B6352] dark:text-[#8FB498]">Stage 1 · Manager Review</div>
                    <div className="font-bold text-[#013C12] dark:text-white mt-0.5">
                      {exp.managerApprovedByName ? `Approved by ${exp.managerApprovedByName}` : 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F5FAF6] dark:bg-[#0D1C12] px-3 py-2">
                    <div className="text-[10.5px] font-semibold text-[#4B6352] dark:text-[#8FB498]">Stage 2 · Final Approval</div>
                    <div className="font-bold text-[#013C12] dark:text-white mt-0.5">
                      {exp.finalApprovedByName ? `Approved by ${exp.finalApprovedByName}` : 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F5FAF6] dark:bg-[#0D1C12] px-3 py-2">
                    <div className="text-[10.5px] font-semibold text-[#4B6352] dark:text-[#8FB498]">Disbursement · Separate Step</div>
                    <div className="font-bold text-[#013C12] dark:text-white mt-0.5">
                      {exp.paidByName ? `Paid by ${exp.paidByName}` : 'Not Paid'}
                    </div>
                  </div>
                </div>

                {exp.rejectionReason && (
                  <div className="rounded-xl bg-[#FFF3F3] dark:bg-[#2B191B] border border-[#F6CCCC] dark:border-[#492A2D] px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                    Rejection Reason: <strong>{exp.rejectionReason}</strong>
                  </div>
                )}

                {/* Action Bar */}
                {(tab === 'queue' || tab === 'approved') && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      {canL1 && exp.status === 'Pending Approval' && (
                        <FinancePrimaryButton
                          disabled={!l1Eval.allowed || busyId === exp.id}
                          onClick={() => runAction(exp.id, 'approve_l1')}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Approve Stage 1
                        </FinancePrimaryButton>
                      )}
                      {canFinal && (exp.status === 'Manager Approved' || (!data.settings.requireDualApprovalForAllExpenses && exp.status === 'Pending Approval')) && (
                        <FinancePrimaryButton
                          disabled={!finalEval.allowed || busyId === exp.id}
                          onClick={() => runAction(exp.id, 'approve_final')}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Final Approve
                        </FinancePrimaryButton>
                      )}
                      {canPay && exp.status === 'Approved' && (
                        <FinancePrimaryButton
                          disabled={!payEval.allowed || busyId === exp.id}
                          onClick={() => {
                            setPayingId(payingId === exp.id ? null : exp.id);
                            setPayBankId(exp.bankAccountId || data.bankAccounts[0]?.id || '');
                            setPaymentRef(`PAY-${exp.referenceNo}`);
                          }}
                        >
                          <Banknote className="w-4 h-4" />
                          Execute Payment
                        </FinancePrimaryButton>
                      )}
                      {(canL1 || canFinal) && ['Pending Approval', 'Manager Approved', 'Approved'].includes(exp.status) && (
                        <FinanceSecondaryButton
                          disabled={busyId === exp.id}
                          onClick={() => setRejectingId(rejectingId === exp.id ? null : exp.id)}
                          className="text-[#B91C1C] dark:text-[#F87171]"
                        >
                          <XCircle className="w-4 h-4" />
                          Reject
                        </FinanceSecondaryButton>
                      )}
                      {exp.status === 'Pending Approval' && !l1Eval.allowed && l1Eval.reason && (
                        <span className="text-xs text-[#B45309] dark:text-[#FBBF24]">{l1Eval.reason}</span>
                      )}
                      {exp.status === 'Manager Approved' && !finalEval.allowed && finalEval.reason && (
                        <span className="text-xs text-[#B45309] dark:text-[#FBBF24]">{finalEval.reason}</span>
                      )}
                    </div>

                    {rejectingId === exp.id && (
                      <div className="p-3.5 rounded-xl bg-[#FFF6F6] dark:bg-[#23191A] border border-[#F6CCCC] dark:border-[#492A2D] space-y-2.5">
                        <label className={financeLabelClass}>Rejection Reason (Required)</label>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Explain why this expense request is being rejected..."
                          className={financeInputClass}
                        />
                        <div className="flex justify-end gap-2">
                          <FinanceSecondaryButton onClick={() => setRejectingId(null)} className="h-9 text-xs">
                            Cancel
                          </FinanceSecondaryButton>
                          <FinancePrimaryButton
                            disabled={!rejectReason.trim() || busyId === exp.id}
                            onClick={() => runAction(exp.id, 'reject', { reason: rejectReason.trim() })}
                            className="h-9 text-xs bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                          >
                            Confirm Reject
                          </FinancePrimaryButton>
                        </div>
                      </div>
                    )}

                    {payingId === exp.id && (
                      <div className="p-3.5 rounded-xl bg-[#F2FAF3] dark:bg-[#0D1C12] border border-[#CBE4CE] dark:border-[#24432C] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className={financeLabelClass}>Source Account</label>
                          <select
                            value={payBankId}
                            onChange={(e) => setPayBankId(e.target.value)}
                            className={financeInputClass}
                          >
                            <option value="">Default / Unlinked</option>
                            {data.bankAccounts.filter((b) => b.isActive).map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.accountName} ({b.accountType})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={financeLabelClass}>Payment Date</label>
                          <input
                            type="date"
                            value={payDate}
                            onChange={(e) => setPayDate(e.target.value)}
                            className={financeInputClass}
                          />
                        </div>
                        <div>
                          <label className={financeLabelClass}>Payment Reference</label>
                          <input
                            type="text"
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                            placeholder="Bank/MoMo transaction ref"
                            className={financeInputClass}
                          />
                        </div>
                        <div className="sm:col-span-3 flex justify-end gap-2">
                          <FinanceSecondaryButton onClick={() => setPayingId(null)} className="h-9 text-xs">
                            Cancel
                          </FinanceSecondaryButton>
                          <FinancePrimaryButton
                            disabled={busyId === exp.id}
                            onClick={() =>
                              runAction(exp.id, 'pay', {
                                bankAccountId: payBankId || undefined,
                                paymentDate: payDate,
                                paymentReference: paymentRef.trim() || undefined,
                              })
                            }
                            className="h-9 text-xs"
                          >
                            Confirm Payment & Post Journal
                          </FinancePrimaryButton>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </FinanceCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
