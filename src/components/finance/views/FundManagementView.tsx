import { useMemo, useState } from 'react';
import { FolderKanban, Lock, Plus, Search, ShieldAlert, Unlock } from 'lucide-react';
import type { FinanceFund, FinanceWorkspaceData } from '../../../types/finance';
import { hasFinancePermission } from '../../../types/finance';
import { computeFundBalances, formatGHS, formatPercentage } from '../../../utils/financeEngine';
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

interface FundManagementViewProps {
  data: FinanceWorkspaceData;
  onCreateFund: (input: {
    code: string;
    name: string;
    fundType: FinanceFund['fundType'];
    isRestricted: boolean;
    targetAmount?: number;
    description?: string;
  }) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

const FUND_TYPES: FinanceFund['fundType'][] = [
  'General',
  'Restricted',
  'Designated',
  'Welfare',
  'Building',
  'Project',
];

export function FundManagementView({ data, onCreateFund, onNotify }: FundManagementViewProps) {
  const canManage = hasFinancePermission(data.callerPermissions, 'finance:fund_manage');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | FinanceFund['fundType']>('All');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [fundType, setFundType] = useState<FinanceFund['fundType']>('General');
  const [isRestricted, setIsRestricted] = useState(false);
  const [targetAmount, setTargetAmount] = useState('');
  const [description, setDescription] = useState('');

  const balances = useMemo(
    () => computeFundBalances(data.funds, data.incomeRecords, data.expenseRequests),
    [data.funds, data.incomeRecords, data.expenseRequests],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.funds.filter((f) => {
      if (typeFilter !== 'All' && f.fundType !== typeFilter) return false;
      if (!q) return true;
      return (
        f.code.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        f.fundType.toLowerCase().includes(q)
      );
    });
  }, [data.funds, search, typeFilter]);

  const totals = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let restrictedBal = 0;
    let unrestrictedBal = 0;
    for (const f of data.funds) {
      const b = balances.get(f.id) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
      totalIncome += b.incomePesewas;
      totalExpense += b.expensePesewas;
      if (f.isRestricted) restrictedBal += b.balancePesewas;
      else unrestrictedBal += b.balancePesewas;
    }
    return { totalIncome, totalExpense, restrictedBal, unrestrictedBal };
  }, [data.funds, balances]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      onNotify('Fund code and name are required.', 'error');
      return;
    }
    const parsedTarget = targetAmount.trim() ? Number(targetAmount) : undefined;
    if (parsedTarget !== undefined && (!Number.isFinite(parsedTarget) || parsedTarget < 0)) {
      onNotify('Target amount must be a valid non-negative number.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateFund({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        fundType,
        isRestricted,
        targetAmount: parsedTarget,
        description: description.trim() || undefined,
      });
      setCode('');
      setName('');
      setFundType('General');
      setIsRestricted(false);
      setTargetAmount('');
      setDescription('');
      setShowForm(false);
      onNotify('Fund created successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create fund.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Fund Management"
        subtitle="Track General, Restricted, Designated, Welfare, Building, and Project funds with live spending guards."
        action={
          canManage && (
            <FinancePrimaryButton onClick={() => setShowForm((v) => !v)}>
              <Plus className="w-4 h-4" />
              {showForm ? 'Close Form' : 'Create Fund'}
            </FinancePrimaryButton>
          )
        }
      />

      {/* Fund Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Total Fund Receipts</div>
          <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-1">
            {formatGHS(totals.totalIncome)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1">{data.funds.length} registered fund{data.funds.length === 1 ? '' : 's'}</div>
        </FinanceCard>
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Total Fund Disbursements</div>
          <div className="font-display text-xl font-extrabold text-[#B91C1C] dark:text-[#F87171] tabular-nums mt-1">
            {formatGHS(totals.totalExpense)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1">Paid expenses linked to funds</div>
        </FinanceCard>
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Restricted Fund Balance</div>
          <div className="font-display text-xl font-extrabold text-[#024D18] dark:text-[#12C80D] tabular-nums mt-1">
            {formatGHS(totals.restrictedBal)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1 inline-flex items-center gap-1">
            <Lock className="w-3 h-3" /> Purpose-locked allocations
          </div>
        </FinanceCard>
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Unrestricted Fund Balance</div>
          <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-1">
            {formatGHS(totals.unrestrictedBal)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1 inline-flex items-center gap-1">
            <Unlock className="w-3 h-3" /> General operating funds
          </div>
        </FinanceCard>
      </div>

      {/* Create Fund Form */}
      {showForm && canManage && (
        <FinanceCard className="p-5">
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-4">
            New Church Fund
          </h3>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className={financeLabelClass}>Fund Code *</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. FND-BLD"
                className={financeInputClass}
                required
              />
            </div>
            <div>
              <label className={financeLabelClass}>Fund Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Building Extension Fund"
                className={financeInputClass}
                required
              />
            </div>
            <div>
              <label className={financeLabelClass}>Fund Type</label>
              <select
                value={fundType}
                onChange={(e) => {
                  const next = e.target.value as FinanceFund['fundType'];
                  setFundType(next);
                  if (['Restricted', 'Welfare', 'Building', 'Project'].includes(next)) {
                    setIsRestricted(true);
                  } else if (next === 'General') {
                    setIsRestricted(false);
                  }
                }}
                className={financeInputClass}
              >
                {FUND_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={financeLabelClass}>Target Amount (GH₵, optional)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="0.00"
                className={financeInputClass}
              />
            </div>
            <div className="md:col-span-2">
              <label className={financeLabelClass}>Purpose / Restriction Notes</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specify authorized spending rules or project objective"
                className={financeInputClass}
              />
            </div>
            <div className="lg:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E3EFE5] dark:border-[#24432C]">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#013C12] dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRestricted}
                  onChange={(e) => setIsRestricted(e.target.checked)}
                  className="rounded border-[#CBE0CF] text-[#12C80D] focus:ring-[#12C80D]"
                />
                Enforce restricted fund spending guard (blocks unrelated expenses)
              </label>
              <div className="flex items-center gap-2">
                <FinanceSecondaryButton onClick={() => setShowForm(false)}>Cancel</FinanceSecondaryButton>
                <FinancePrimaryButton type="submit" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Save Fund'}
                </FinancePrimaryButton>
              </div>
            </div>
          </form>
        </FinanceCard>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B8572] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search funds by name or code..."
            className={`${financeInputClass} pl-9`}
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'All' | FinanceFund['fundType'])}
          className={`${financeInputClass} sm:w-48`}
        >
          <option value="All">All Fund Types</option>
          {FUND_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* Fund Grid */}
      {filtered.length === 0 ? (
        <FinanceCard>
          <FinanceEmptyState
            icon={<FolderKanban className="w-6 h-6" />}
            title="No Funds Available"
            description="Initialize the standard Chart of Accounts from the Dashboard or create a custom fund to start tracking dedicated church resources."
          />
        </FinanceCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((fund) => {
            const bal = balances.get(fund.id) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
            const hasTarget = fund.targetAmountPesewas > 0;
            const progressPct = hasTarget ? (bal.incomePesewas / fund.targetAmountPesewas) * 100 : 0;

            return (
              <FinanceCard key={fund.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold tracking-wider text-[#4B6352] dark:text-[#8FB498]">
                        {fund.code} · {fund.fundType.toUpperCase()}
                      </div>
                      <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white mt-0.5">
                        {fund.name}
                      </h3>
                    </div>
                    <FinanceStatusText status={fund.status} />
                  </div>
                  {fund.description && (
                    <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-2 leading-relaxed">
                      {fund.description}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold">
                    {fund.isRestricted ? (
                      <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#FBBF24]">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Restricted Fund Guard Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#024D18] dark:text-[#12C80D]">
                        <Unlock className="w-3.5 h-3.5" />
                        Unrestricted Operating Fund
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-[#E3EFE5] dark:border-[#24432C]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Available Balance</span>
                    <span className={`font-display text-lg font-extrabold tabular-nums ${bal.balancePesewas < 0 ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#013C12] dark:text-white'}`}>
                      {formatGHS(bal.balancePesewas)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-[#F2F9F3] dark:bg-[#0D1C12] px-3 py-2">
                      <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Inflows</div>
                      <div className="font-bold text-[#024D18] dark:text-[#12C80D] tabular-nums">{formatGHS(bal.incomePesewas)}</div>
                    </div>
                    <div className="rounded-xl bg-[#FFF6F6] dark:bg-[#23191A] px-3 py-2">
                      <div className="text-[10.5px] text-[#6B4A4A] dark:text-[#D5A7AA]">Outflows</div>
                      <div className="font-bold text-[#B91C1C] dark:text-[#F87171] tabular-nums">{formatGHS(bal.expensePesewas)}</div>
                    </div>
                  </div>
                  {hasTarget && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-[#4B6352] dark:text-[#B9D6C0]">Target Progress</span>
                        <span className="font-bold text-[#013C12] dark:text-white tabular-nums">
                          {formatPercentage(progressPct)} of {formatGHS(fund.targetAmountPesewas)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#DCECE0] dark:bg-[#0D1C12] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#12C80D] transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </FinanceCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
