import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Lock, Plus, RotateCcw, Unlock } from 'lucide-react';
import {
  hasFinancePermission,
  type FinanceAccount,
  type FinanceCounterpartyEntry,
  type FinanceJournalEntry,
  type FinanceWorkspaceData,
} from '../../../types/finance';
import {
  computeAccountBalances,
  computeTrialBalance,
  formatGHS,
  getAccraToday,
  toPesewas,
  validateJournalLines,
} from '../../../utils/financeEngine';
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

type LedgerTab = 'coa' | 'journals' | 'trial-balance' | 'statements' | 'ap-ar' | 'periods';

interface AccountingLedgerViewProps {
  data: FinanceWorkspaceData;
  onCreateAccount: (input: { code: string; name: string; accountType: FinanceAccount['accountType']; subType?: string; openingBalance?: number }) => Promise<void>;
  onCreateJournal: (input: {
    entryDate: string;
    entryType: FinanceJournalEntry['entryType'];
    description: string;
    referenceNo?: string;
    lines: Array<{ accountId: string; debit: number; credit: number; description?: string }>;
  }) => Promise<void>;
  onReverseJournal: (entryId: string, reason: string) => Promise<void>;
  onTogglePeriod: (periodId: string, status: 'Open' | 'Closed') => Promise<void>;
  onCreateCounterparty: (input: { entryType: FinanceCounterpartyEntry['entryType']; counterpartyName: string; description: string; amount: number; dueDate: string }) => Promise<void>;
  onSettleCounterparty: (id: string, amount: number) => Promise<void>;
  onInitializeStructure: () => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function AccountingLedgerView({
  data,
  onCreateAccount,
  onCreateJournal,
  onReverseJournal,
  onTogglePeriod,
  onCreateCounterparty,
  onSettleCounterparty,
  onInitializeStructure,
  onNotify,
}: AccountingLedgerViewProps) {
  const canPost = hasFinancePermission(data.callerPermissions, 'finance:ledger_post');
  const canReverse = hasFinancePermission(data.callerPermissions, 'finance:ledger_reverse');
  const canManagePeriods = hasFinancePermission(data.callerPermissions, 'finance:period_manage');

  const [tab, setTab] = useState<LedgerTab>('coa');
  const [jeDate, setJeDate] = useState(getAccraToday());
  const [jeType, setJeType] = useState<FinanceJournalEntry['entryType']>('Adjustment');
  const [jeDesc, setJeDesc] = useState('');
  const [jeLines, setJeLines] = useState<Array<{ accountId: string; debit: string; credit: string }>>([
    { accountId: '', debit: '', credit: '' },
    { accountId: '', debit: '', credit: '' },
  ]);

  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinanceAccount['accountType']>('Expense');

  const [cpType, setCpType] = useState<'Payable' | 'Receivable'>('Payable');
  const [cpName, setCpName] = useState('');
  const [cpDesc, setCpDesc] = useState('');
  const [cpAmt, setCpAmt] = useState('');
  const [cpDue, setCpDue] = useState(getAccraToday());

  const balances = useMemo(() => computeAccountBalances(data.accounts, data.journalEntries), [data.accounts, data.journalEntries]);
  const trialBalance = useMemo(() => computeTrialBalance(data.accounts, data.journalEntries), [data.accounts, data.journalEntries]);

  const statements = useMemo(() => {
    const sumByType = (t: FinanceAccount['accountType']) =>
      data.accounts.filter((a) => a.accountType === t).reduce((s, a) => s + (balances.get(a.id)?.balancePesewas ?? 0), 0);
    const totalIncome = sumByType('Income');
    const totalExpense = sumByType('Expense');
    const surplus = totalIncome - totalExpense;
    const assets = sumByType('Asset');
    const liabilities = sumByType('Liability');
    const equity = sumByType('Equity') + surplus;
    return { totalIncome, totalExpense, surplus, assets, liabilities, equity };
  }, [data.accounts, balances]);

  const liveJeValidation = useMemo(
    () =>
      validateJournalLines(
        jeLines.map((l) => ({
          accountId: l.accountId,
          debitPesewas: toPesewas(l.debit || '0'),
          creditPesewas: toPesewas(l.credit || '0'),
        })),
      ),
    [jeLines],
  );

  const handlePostJournal = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveJeValidation.valid) {
      onNotify(liveJeValidation.error || 'Journal entry must balance.', 'error');
      return;
    }
    try {
      await onCreateJournal({
        entryDate: jeDate,
        entryType: jeType,
        description: jeDesc.trim() || `${jeType} entry`,
        lines: jeLines.map((l) => ({
          accountId: l.accountId,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
        })),
      });
      setJeDesc('');
      setJeLines([
        { accountId: '', debit: '', credit: '' },
        { accountId: '', debit: '', credit: '' },
      ]);
      onNotify('Balanced journal entry posted.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to post journal.', 'error');
    }
  };

  const handleAddAccount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onCreateAccount({ code: accCode, name: accName, accountType: accType });
      setAccCode('');
      setAccName('');
      onNotify('GL account added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add account.', 'error');
    }
  };

  const handleAddCp = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onCreateCounterparty({ entryType: cpType, counterpartyName: cpName, description: cpDesc, amount: Number(cpAmt), dueDate: cpDue });
      setCpName('');
      setCpDesc('');
      setCpAmt('');
      onNotify(`${cpType} recorded.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save entry.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Accounting & General Ledger"
        subtitle="Double-entry ledger in integer pesewas. Posted entries are immutable — corrections use reversal entries."
        action={
          data.accounts.length === 0 ? (
            <FinancePrimaryButton onClick={onInitializeStructure}>Initialize Standard Accounts</FinancePrimaryButton>
          ) : undefined
        }
      />

      <div className="flex items-center gap-1.5 flex-wrap">
        {([
          { id: 'coa', label: 'Chart of Accounts' },
          { id: 'journals', label: 'Journal Entries & Reversals' },
          { id: 'trial-balance', label: 'Trial Balance' },
          { id: 'statements', label: 'Balance Sheet & I&E' },
          { id: 'ap-ar', label: 'Payables & Receivables' },
          { id: 'periods', label: 'Period Controls' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#024D18] text-white'
                : 'bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-[#013C12] dark:text-[#B9D6C0]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'coa' && (
        <FinanceCard className="p-4 space-y-4">
          {canPost && (
            <form onSubmit={handleAddAccount} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pb-4 border-b border-[#E3EFE5] dark:border-[#24432C]">
              <input type="text" required value={accCode} onChange={(e) => setAccCode(e.target.value)} placeholder="Code (e.g. 5120)" className={financeInputClass} />
              <input type="text" required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Account Name" className={financeInputClass} />
              <select value={accType} onChange={(e) => setAccType(e.target.value as FinanceAccount['accountType'])} className={financeInputClass}>
                {['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <FinancePrimaryButton type="submit"><Plus className="w-4 h-4" /> Add Account</FinancePrimaryButton>
            </form>
          )}
          {data.accounts.length === 0 ? (
            <FinanceEmptyState icon={<BookOpen className="w-6 h-6" />} title="No Chart of Accounts Yet" description="Initialize the standard Ghana church Chart of Accounts or add accounts manually above." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                    <th className="py-2.5 px-3 font-semibold">Code</th>
                    <th className="py-2.5 px-3 font-semibold">Account Name</th>
                    <th className="py-2.5 px-3 font-semibold">Type</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Debits</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Credits</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                  {data.accounts.map((a) => {
                    const b = balances.get(a.id) ?? { debitPesewas: 0, creditPesewas: 0, balancePesewas: 0 };
                    return (
                      <tr key={a.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#013C12] dark:text-[#12C80D]">{a.code}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#013C12] dark:text-white">{a.name}</td>
                        <td className="py-2.5 px-3 text-[#4B6352] dark:text-[#B9D6C0]">{a.accountType}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#4B6352] dark:text-[#B9D6C0]">{formatGHS(b.debitPesewas)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#4B6352] dark:text-[#B9D6C0]">{formatGHS(b.creditPesewas)}</td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[#013C12] dark:text-white">{formatGHS(b.balancePesewas)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </FinanceCard>
      )}

      {tab === 'journals' && (
        <div className="space-y-4">
          {canPost && data.accounts.length > 0 && (
            <FinanceCard className="p-4">
              <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-3">Post Balanced Journal Entry</h3>
              <form onSubmit={handlePostJournal} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={financeLabelClass}>Entry Date</label>
                    <input type="date" value={jeDate} onChange={(e) => setJeDate(e.target.value)} className={financeInputClass} />
                  </div>
                  <div>
                    <label className={financeLabelClass}>Entry Type</label>
                    <select value={jeType} onChange={(e) => setJeType(e.target.value as FinanceJournalEntry['entryType'])} className={financeInputClass}>
                      {['Adjustment', 'Opening', 'Transfer', 'Income', 'Expense', 'Receivable', 'Payable'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={financeLabelClass}>Description *</label>
                    <input type="text" required value={jeDesc} onChange={(e) => setJeDesc(e.target.value)} placeholder="Journal narration" className={financeInputClass} />
                  </div>
                </div>
                <div className="space-y-2">
                  {jeLines.map((line, i) => (
                    <div key={i} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <select
                        value={line.accountId}
                        onChange={(e) => setJeLines((prev) => prev.map((x, idx) => idx === i ? { ...x, accountId: e.target.value } : x))}
                        className={`${financeInputClass} sm:col-span-2`}
                      >
                        <option value="">Select GL Account</option>
                        {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Debit (GH₵)"
                        value={line.debit}
                        onChange={(e) => setJeLines((prev) => prev.map((x, idx) => idx === i ? { ...x, debit: e.target.value, credit: e.target.value ? '' : x.credit } : x))}
                        className={financeInputClass}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Credit (GH₵)"
                        value={line.credit}
                        onChange={(e) => setJeLines((prev) => prev.map((x, idx) => idx === i ? { ...x, credit: e.target.value, debit: e.target.value ? '' : x.debit } : x))}
                        className={financeInputClass}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-3">
                    <FinanceSecondaryButton onClick={() => setJeLines((prev) => [...prev, { accountId: '', debit: '', credit: '' }])}>
                      + Add Line
                    </FinanceSecondaryButton>
                    <span className={`text-xs font-semibold tabular-nums ${liveJeValidation.valid ? 'text-[#024D18] dark:text-[#12C80D]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                      {liveJeValidation.valid
                        ? `Balanced: ${formatGHS(liveJeValidation.totalDebitPesewas)}`
                        : liveJeValidation.error}
                    </span>
                  </div>
                  <FinancePrimaryButton type="submit" disabled={!liveJeValidation.valid}>Post Entry</FinancePrimaryButton>
                </div>
              </form>
            </FinanceCard>
          )}

          <FinanceCard className="p-4">
            {data.journalEntries.length === 0 ? (
              <FinanceEmptyState icon={<BookOpen className="w-6 h-6" />} title="No Journal Entries Yet" description="Posted income, paid expenses, and manual adjusting entries appear in this immutable ledger." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                      <th className="py-2.5 px-3 font-semibold">Entry #</th>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Type &amp; Narration</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Debit</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                    {data.journalEntries.map((je) => {
                      const totalD = je.lines.reduce((s, l) => s + l.debitPesewas, 0);
                      return (
                        <tr key={je.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#013C12] dark:text-white">{je.entryNo}</td>
                          <td className="py-2.5 px-3 tabular-nums text-[#4B6352] dark:text-[#B9D6C0]">{je.entryDate}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#013C12] dark:text-white">{je.description}</div>
                            <div className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">{je.entryType} · {je.lines.length} lines · by {je.createdBy}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums">{formatGHS(totalD)}</td>
                          <td className="py-2.5 px-3"><FinanceStatusText status={je.status} /></td>
                          <td className="py-2.5 px-3 text-right">
                            {canReverse && je.status === 'Posted' && (
                              <button
                                type="button"
                                onClick={() => onReverseJournal(je.id, `Authorized reversal of ${je.entryNo}`).catch((err) => onNotify(err.message, 'error'))}
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-[#F2C3C3] dark:border-[#532B2E] text-[#B91C1C] dark:text-[#F87171] text-[11px] font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> Reverse
                              </button>
                            )}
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
      )}

      {tab === 'trial-balance' && (
        <FinanceCard className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">Trial Balance</h3>
            <FinanceStatusText status={trialBalance.balanced ? 'Balanced' : 'Out of Balance'} />
          </div>
          {trialBalance.rows.length === 0 ? (
            <FinanceEmptyState title="No Posted Balances" description="Post income, expenses, or opening journal balances to generate the Trial Balance." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Account</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3 text-right">Debit</th>
                  <th className="py-2 px-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {trialBalance.rows.map((r) => (
                  <tr key={r.accountId}>
                    <td className="py-2 px-3 font-mono font-semibold">{r.code}</td>
                    <td className="py-2 px-3">{r.name}</td>
                    <td className="py-2 px-3 text-[#4B6352] dark:text-[#B9D6C0]">{r.accountType}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{r.debitPesewas ? formatGHS(r.debitPesewas) : '—'}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{r.creditPesewas ? formatGHS(r.creditPesewas) : '—'}</td>
                  </tr>
                ))}
                <tr className="font-bold border-t-2 border-[#024D18] dark:border-[#12C80D]">
                  <td colSpan={3} className="py-2.5 px-3">Totals</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatGHS(trialBalance.totalDebitPesewas)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatGHS(trialBalance.totalCreditPesewas)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </FinanceCard>
      )}

      {tab === 'statements' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FinanceCard className="p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white">Income &amp; Expenditure Statement</h3>
            <div className="flex justify-between text-sm"><span>Total Posted Income</span><strong className="tabular-nums text-[#024D18] dark:text-[#12C80D]">{formatGHS(statements.totalIncome)}</strong></div>
            <div className="flex justify-between text-sm"><span>Total Posted Expenses</span><strong className="tabular-nums text-[#B91C1C] dark:text-[#F87171]">{formatGHS(statements.totalExpense)}</strong></div>
            <div className="border-t border-[#D9E7DC] dark:border-[#24432C] pt-2.5 flex justify-between text-sm font-bold">
              <span>{statements.surplus >= 0 ? 'Net Surplus' : 'Net Deficit'}</span>
              <span className="tabular-nums">{formatGHS(statements.surplus)}</span>
            </div>
          </FinanceCard>
          <FinanceCard className="p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white">Balance Sheet Summary</h3>
            <div className="flex justify-between text-sm"><span>Total Assets</span><strong className="tabular-nums">{formatGHS(statements.assets)}</strong></div>
            <div className="flex justify-between text-sm"><span>Total Liabilities</span><strong className="tabular-nums">{formatGHS(statements.liabilities)}</strong></div>
            <div className="border-t border-[#D9E7DC] dark:border-[#24432C] pt-2.5 flex justify-between text-sm font-bold">
              <span>Net Assets / Equity</span>
              <span className="tabular-nums">{formatGHS(statements.equity)}</span>
            </div>
          </FinanceCard>
        </div>
      )}

      {tab === 'ap-ar' && (
        <FinanceCard className="p-4 space-y-4">
          {canPost && (
            <form onSubmit={handleAddCp} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pb-4 border-b border-[#E3EFE5] dark:border-[#24432C]">
              <select value={cpType} onChange={(e) => setCpType(e.target.value as 'Payable' | 'Receivable')} className={financeInputClass}>
                <option value="Payable">Accounts Payable</option>
                <option value="Receivable">Accounts Receivable</option>
              </select>
              <input type="text" required value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="Vendor / Debtor" className={financeInputClass} />
              <input type="text" required value={cpDesc} onChange={(e) => setCpDesc(e.target.value)} placeholder="Description" className={financeInputClass} />
              <input type="number" step="0.01" min="0.01" required value={cpAmt} onChange={(e) => setCpAmt(e.target.value)} placeholder="Amount (GH₵)" className={financeInputClass} />
              <div className="flex gap-2">
                <input type="date" value={cpDue} onChange={(e) => setCpDue(e.target.value)} className={financeInputClass} />
                <FinancePrimaryButton type="submit">Add</FinancePrimaryButton>
              </div>
            </form>
          )}
          {data.counterparties.length === 0 ? (
            <FinanceEmptyState title="No Open Payables or Receivables" description="Track unpaid supplier bills or confirmed receivables separately from cash income." />
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E7DC] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2 px-3">Ref</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Counterparty</th>
                  <th className="py-2 px-3">Due Date</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-right">Status / Settle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {data.counterparties.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 px-3 font-mono">{c.referenceNo}</td>
                    <td className="py-2 px-3">{c.entryType}</td>
                    <td className="py-2 px-3 font-semibold">{c.counterpartyName} · <span className="font-normal text-[#4B6352] dark:text-[#B9D6C0]">{c.description}</span></td>
                    <td className="py-2 px-3 tabular-nums">{c.dueDate}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatGHS(c.amountPesewas)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatGHS(c.paidPesewas)}</td>
                    <td className="py-2 px-3 text-right">
                      {c.status !== 'Settled' && canPost ? (
                        <button
                          type="button"
                          onClick={() => onSettleCounterparty(c.id, (c.amountPesewas - c.paidPesewas) / 100).catch((err) => onNotify(err.message, 'error'))}
                          className="h-7 px-2.5 rounded-lg bg-[#12C80D] text-[#01240B] text-[11px] font-bold cursor-pointer"
                        >
                          Mark Settled
                        </button>
                      ) : <FinanceStatusText status={c.status} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </FinanceCard>
      )}

      {tab === 'periods' && (
        <FinanceCard className="p-4">
          {data.periods.length === 0 ? (
            <FinanceEmptyState title="No Accounting Periods" description="Initialize your fiscal year (Jan–Dec) to enable period lock controls." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.periods.map((p) => (
                <div key={p.id} className="border border-[#D9E7DC] dark:border-[#24432C] rounded-xl p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-[#013C12] dark:text-white">{p.label}</div>
                    <div className="text-[11px] text-[#4B6352] dark:text-[#B9D6C0] tabular-nums">{p.startDate} to {p.endDate}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <FinanceStatusText status={p.status} />
                    {canManagePeriods && (
                      <button
                        type="button"
                        aria-label={p.status === 'Open' ? `Close ${p.label}` : `Reopen ${p.label}`}
                        onClick={() => onTogglePeriod(p.id, p.status === 'Open' ? 'Closed' : 'Open').catch((err) => onNotify(err.message, 'error'))}
                        className="p-1.5 rounded-lg border border-[#CBE0CF] dark:border-[#24432C] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524] cursor-pointer"
                      >
                        {p.status === 'Open' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </FinanceCard>
      )}
    </div>
  );
}
