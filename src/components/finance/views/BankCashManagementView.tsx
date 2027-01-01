import { useMemo, useState, type FormEvent } from 'react';
import { Landmark, Plus, RefreshCw } from 'lucide-react';
import {
  hasFinancePermission,
  type FinanceBankAccount,
  type FinanceWorkspaceData,
} from '../../../types/finance';
import {
  computeBankAccountBalancePesewas,
  formatGHS,
  getAccraToday,
} from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  FinancePrimaryButton,
  FinanceSectionHeader,
  FinanceStatusText,
  financeInputClass,
  financeLabelClass,
} from '../FinanceUI';

interface BankCashManagementViewProps {
  data: FinanceWorkspaceData;
  onCreateBankAccount: (input: {
    accountName: string;
    accountType: FinanceBankAccount['accountType'];
    institutionName: string;
    accountNumberMasked: string;
    providerCode?: FinanceBankAccount['providerCode'];
    openingBalance?: number;
  }) => Promise<void>;
  onRecordMovement: (input: {
    bankAccountId: string;
    counterpartyAccountId?: string;
    movementType: 'Deposit' | 'Withdrawal' | 'Transfer';
    amount: number;
    movementDate: string;
    description: string;
  }) => Promise<void>;
  onCompleteReconciliation: (input: {
    bankAccountId: string;
    statementDate: string;
    statementBalance: number;
    bookBalancePesewas: number;
    notes?: string;
    reconciledMovementIds: string[];
  }) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function BankCashManagementView({
  data,
  onCreateBankAccount,
  onRecordMovement,
  onCompleteReconciliation,
  onNotify,
}: BankCashManagementViewProps) {
  const canManage = hasFinancePermission(data.callerPermissions, 'finance:bank_manage');
  const canReconcile = hasFinancePermission(data.callerPermissions, 'finance:bank_reconcile');

  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinanceBankAccount['accountType']>('Bank');
  const [institution, setInstitution] = useState('');
  const [masked, setMasked] = useState('');
  const [openingBal, setOpeningBal] = useState('0');
  const [providerCode, setProviderCode] = useState<FinanceBankAccount['providerCode']>('manual');

  const [mvAccountId, setMvAccountId] = useState('');
  const [mvDestId, setMvDestId] = useState('');
  const [mvType, setMvType] = useState<'Deposit' | 'Withdrawal' | 'Transfer'>('Deposit');
  const [mvAmt, setMvAmt] = useState('');
  const [mvDate, setMvDate] = useState(getAccraToday());
  const [mvDesc, setMvDesc] = useState('');

  const [reconAccId, setReconAccId] = useState('');
  const [reconDate, setReconDate] = useState(getAccraToday());
  const [reconBal, setReconBal] = useState('');
  const [reconNotes, setReconNotes] = useState('');

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of data.bankAccounts) {
      map.set(a.id, computeBankAccountBalancePesewas(a, data.bankMovements));
    }
    return map;
  }, [data.bankAccounts, data.bankMovements]);

  const handleAddAccount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onCreateBankAccount({
        accountName: accName,
        accountType: accType,
        institutionName: institution || 'Main Church',
        accountNumberMasked: masked,
        providerCode,
        openingBalance: Number(openingBal || 0),
      });
      setAccName('');
      setInstitution('');
      setMasked('');
      setOpeningBal('0');
      onNotify('Account added cleanly.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add account.', 'error');
    }
  };

  const handleMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!mvAccountId) {
      onNotify('Select an account.', 'error');
      return;
    }
    try {
      await onRecordMovement({
        bankAccountId: mvAccountId,
        counterpartyAccountId: mvType === 'Transfer' ? mvDestId : undefined,
        movementType: mvType,
        amount: Number(mvAmt),
        movementDate: mvDate,
        description: mvDesc,
      });
      setMvAmt('');
      setMvDesc('');
      onNotify(`${mvType} recorded.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to record movement.', 'error');
    }
  };

  const handleRecon = async (e: FormEvent) => {
    e.preventDefault();
    if (!reconAccId) {
      onNotify('Select an account to reconcile.', 'error');
      return;
    }
    const bookBal = balances.get(reconAccId) ?? 0;
    const unreconciledIds = data.bankMovements
      .filter((m) => m.bankAccountId === reconAccId && !m.reconciled && m.movementDate <= reconDate)
      .map((m) => m.id);
    try {
      await onCompleteReconciliation({
        bankAccountId: reconAccId,
        statementDate: reconDate,
        statementBalance: Number(reconBal || 0),
        bookBalancePesewas: bookBal,
        notes: reconNotes,
        reconciledMovementIds: unreconciledIds,
      });
      setReconBal('');
      setReconNotes('');
      onNotify('Reconciliation completed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to reconcile.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Bank & Cash Management"
        subtitle="Manage church cash, bank, and mobile money accounts, cashbook transfers, and manual reconciliation."
      />

      {/* Provider readiness notice */}
      <div className="rounded-xl border border-[#D9E7DC] dark:border-[#24432C] bg-[#EFF6F0] dark:bg-[#13251A] px-4 py-3 text-xs text-[#35523E] dark:text-[#B9D6C0]">
        <strong className="text-[#013C12] dark:text-white">Payment Gateway Readiness:</strong> MTN MoMo, Telecel Cash, and AT Money live APIs are not configured in this workspace. Accounts can be tracked manually in GHS without activating external payment webhooks.
      </div>

      {/* Account Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.bankAccounts.length === 0 ? (
          <FinanceCard className="md:col-span-3">
            <FinanceEmptyState icon={<Landmark className="w-6 h-6" />} title="No Cash or Bank Accounts Configured" description="Add your Cash on Hand, Main Bank Account, or Mobile Money wallet below." />
          </FinanceCard>
        ) : (
          data.bankAccounts.map((a) => (
            <FinanceCard key={a.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">{a.accountType} · {a.institutionName}</div>
                  <div className="font-display text-base font-bold text-[#013C12] dark:text-white mt-0.5">{a.accountName}</div>
                  {a.accountNumberMasked && <div className="font-mono text-[11px] text-[#4B6352] dark:text-[#B9D6C0]">{a.accountNumberMasked}</div>}
                </div>
                <FinanceStatusText status={a.isActive ? 'Active' : 'Closed'} />
              </div>
              <div className="font-display text-2xl font-extrabold tabular-nums text-[#013C12] dark:text-[#12C80D] mt-4">
                {formatGHS(balances.get(a.id) ?? 0)}
              </div>
              <div className="text-[11px] text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                {a.providerConfigured ? 'API Linked' : 'Manual tracking'}
              </div>
            </FinanceCard>
          ))
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {canManage && (
          <FinanceCard className="p-4">
            <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-3">Add Cash / Bank / MoMo Account</h3>
            <form onSubmit={handleAddAccount} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Account Name" className={financeInputClass} />
              <select value={accType} onChange={(e) => setAccType(e.target.value as FinanceBankAccount['accountType'])} className={financeInputClass}>
                <option value="Cash">Cash</option>
                <option value="Bank">Bank</option>
                <option value="Mobile Money">Mobile Money</option>
              </select>
              <input type="text" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Bank / Provider (e.g. GCB Bank)" className={financeInputClass} />
              <input type="text" value={masked} onChange={(e) => setMasked(e.target.value)} placeholder="Masked Account # (e.g. ••••4821)" className={financeInputClass} />
              <select value={providerCode} onChange={(e) => setProviderCode(e.target.value as FinanceBankAccount['providerCode'])} className={financeInputClass}>
                <option value="manual">Manual Tracking</option>
                <option value="mtn_momo">MTN MoMo (unconfigured placeholder)</option>
                <option value="telecel_cash">Telecel Cash (unconfigured placeholder)</option>
                <option value="at_money">AT Money (unconfigured placeholder)</option>
              </select>
              <input type="number" step="0.01" value={openingBal} onChange={(e) => setOpeningBal(e.target.value)} placeholder="Opening Balance (GH₵)" className={financeInputClass} />
              <div className="sm:col-span-2 flex justify-end">
                <FinancePrimaryButton type="submit"><Plus className="w-4 h-4" /> Add Account</FinancePrimaryButton>
              </div>
            </form>
          </FinanceCard>
        )}

        {canManage && data.bankAccounts.length > 0 && (
          <FinanceCard className="p-4">
            <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-3">Record Deposit / Withdrawal / Transfer</h3>
            <form onSubmit={handleMovement} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select required value={mvAccountId} onChange={(e) => setMvAccountId(e.target.value)} className={financeInputClass}>
                <option value="">Source Account</option>
                {data.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.accountName}</option>)}
              </select>
              <select value={mvType} onChange={(e) => setMvType(e.target.value as 'Deposit' | 'Withdrawal' | 'Transfer')} className={financeInputClass}>
                <option value="Deposit">Deposit</option>
                <option value="Withdrawal">Withdrawal</option>
                <option value="Transfer">Inter-Account Transfer</option>
              </select>
              {mvType === 'Transfer' && (
                <select required value={mvDestId} onChange={(e) => setMvDestId(e.target.value)} className={`${financeInputClass} sm:col-span-2`}>
                  <option value="">Destination Account</option>
                  {data.bankAccounts.filter((b) => b.id !== mvAccountId).map((b) => <option key={b.id} value={b.id}>{b.accountName}</option>)}
                </select>
              )}
              <input type="number" step="0.01" min="0.01" required value={mvAmt} onChange={(e) => setMvAmt(e.target.value)} placeholder="Amount (GH₵)" className={financeInputClass} />
              <input type="date" value={mvDate} onChange={(e) => setMvDate(e.target.value)} className={financeInputClass} />
              <input type="text" required value={mvDesc} onChange={(e) => setMvDesc(e.target.value)} placeholder="Narration / slip reference" className={`${financeInputClass} sm:col-span-2`} />
              <div className="sm:col-span-2 flex justify-end">
                <FinancePrimaryButton type="submit">Record Movement</FinancePrimaryButton>
              </div>
            </form>
          </FinanceCard>
        )}
      </div>

      {canReconcile && data.bankAccounts.length > 0 && (
        <FinanceCard className="p-4">
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-3 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-[#12C80D]" /> Manual Bank Reconciliation
          </h3>
          <form onSubmit={handleRecon} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className={financeLabelClass}>Account</label>
              <select required value={reconAccId} onChange={(e) => setReconAccId(e.target.value)} className={financeInputClass}>
                <option value="">Select Account</option>
                {data.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.accountName} ({formatGHS(balances.get(b.id) ?? 0)})</option>)}
              </select>
            </div>
            <div>
              <label className={financeLabelClass}>Statement Date</label>
              <input type="date" value={reconDate} onChange={(e) => setReconDate(e.target.value)} className={financeInputClass} />
            </div>
            <div>
              <label className={financeLabelClass}>Statement Closing Balance (GH₵)</label>
              <input type="number" step="0.01" required value={reconBal} onChange={(e) => setReconBal(e.target.value)} placeholder="0.00" className={financeInputClass} />
            </div>
            <FinancePrimaryButton type="submit">Complete Reconciliation</FinancePrimaryButton>
          </form>
        </FinanceCard>
      )}

      <FinanceCard className="p-4">
        <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-3">Cashbook Movements</h3>
        {data.bankMovements.length === 0 ? (
          <FinanceEmptyState title="No Cashbook Activity" description="Deposits, withdrawals, transfers, and linked income/expense settlements appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Account</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Reconciled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {data.bankMovements.map((m) => {
                  const inflow = m.movementType === 'Deposit' || m.movementType === 'Transfer In';
                  return (
                    <tr key={m.id}>
                      <td className="py-2 px-3 tabular-nums">{m.movementDate}</td>
                      <td className="py-2 px-3">{data.bankAccounts.find((b) => b.id === m.bankAccountId)?.accountName || 'Account'}</td>
                      <td className="py-2 px-3">{m.movementType}</td>
                      <td className="py-2 px-3">{m.description}</td>
                      <td className={`py-2 px-3 text-right font-bold tabular-nums ${inflow ? 'text-[#024D18] dark:text-[#12C80D]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                        {inflow ? '+' : '-'}{formatGHS(m.amountPesewas)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <FinanceStatusText status={m.reconciled ? 'Completed' : 'Draft'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>
    </div>
  );
}
