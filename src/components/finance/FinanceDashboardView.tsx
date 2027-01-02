import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Calendar,
  CheckSquare,
  Clock,
  CreditCard,
  Handshake,
  Landmark,
  PieChart,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import type {
  FinanceNavSection,
  FinancePeriodPreset,
  FinanceWorkspaceData,
} from '../../types/finance';
import type { Pledge } from '../../types/gracehub';
import {
  computeFinanceDashboardKPIs,
  formatGHS,
  formatPercentage,
  getAccraToday,
  getDateRangeForPreset,
} from '../../utils/financeEngine';
import {
  ExpenseBreakdownChart,
  IncomeSourcesChart,
  IncomeVsExpensesChart,
  MonthlyIncomeChart,
} from './FinanceCharts';
import { FinanceEmptyState, FinancePrimaryButton, FinanceStatusText } from './FinanceUI';
import { DashboardIntelligenceOverview } from '../intelligence/DashboardIntelligenceOverview';
import type { IntelligenceAnalysisSnapshot } from '../../types/intelligence';

interface FinanceDashboardViewProps {
  data: FinanceWorkspaceData;
  pledges: readonly Pledge[];
  departments: readonly string[];
  isDark: boolean;
  onNavigate: (section: FinanceNavSection) => void;
  onInitializeStructure: () => Promise<void>;
  intelligenceSnapshot?: IntelligenceAnalysisSnapshot | null;
  intelligenceLoading?: boolean;
  intelligenceRefreshing?: boolean;
  onRefreshIntelligence?: () => Promise<void>;
  onOpenIntelligencePanel?: () => void;
}

const PRESETS: Array<{ id: FinancePeriodPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_quarter', label: 'This Quarter' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' },
];

export function FinanceDashboardView({
  data,
  pledges,
  departments,
  isDark,
  onNavigate,
  onInitializeStructure,
  intelligenceSnapshot = null,
  intelligenceLoading = false,
  intelligenceRefreshing = false,
  onRefreshIntelligence,
  onOpenIntelligencePanel,
}: FinanceDashboardViewProps) {
  const today = getAccraToday();
  const [preset, setPreset] = useState<FinancePeriodPreset>('this_month');
  const [customStart, setCustomStart] = useState(`${today.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(today);
  const [chartYear, setChartYear] = useState(Number(today.slice(0, 4)));
  const [initializing, setInitializing] = useState(false);

  const range = useMemo(
    () => getDateRangeForPreset(preset, today, customStart, customEnd),
    [preset, today, customStart, customEnd],
  );

  const kpis = useMemo(
    () => computeFinanceDashboardKPIs(data, range, pledges),
    [data, range, pledges],
  );

  const recentTransactions = useMemo(() => {
    const inc = data.incomeRecords.map((r) => ({
      id: `inc-${r.id}`,
      date: r.transactionDate,
      description: r.isAnonymous ? `${r.category} (Anonymous)` : `${r.category} — ${r.contributorName}`,
      category: r.category,
      amountPesewas: r.amountPesewas,
      isIncome: true,
      status: r.status,
    }));
    const exp = data.expenseRequests
      .filter((e) => e.status === 'Paid' || e.status === 'Approved' || e.status === 'Pending Approval')
      .map((e) => ({
        id: `exp-${e.id}`,
        date: e.paidAt?.slice(0, 10) || e.requestDate,
        description: e.title,
        category: e.category,
        amountPesewas: e.amountPesewas,
        isIncome: false,
        status: e.status,
      }));
    return [...inc, ...exp]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [data.incomeRecords, data.expenseRequests]);

  const handleInit = async () => {
    setInitializing(true);
    try {
      await onInitializeStructure();
    } finally {
      setInitializing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Setup Banner (only shown when Chart of Accounts hasn't been initialized yet) */}
      {data.schemaReady && data.accounts.length === 0 && (
        <div className="bg-[#EAF7EC] dark:bg-[#13251A] border border-[#B8DFBE] dark:border-[#24432C] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
              Initialize Standard Chart of Accounts & Fiscal Year
            </h2>
            <p className="text-xs text-[#35523E] dark:text-[#B9D6C0] mt-0.5">
              Set up structural Ghana Cedi (GHS) accounts, default funds (General, Building, Welfare, Projects), and Jan–Dec open accounting periods. Zero sample transactions are added.
            </p>
          </div>
          <FinancePrimaryButton onClick={handleInit} disabled={initializing}>
            {initializing ? 'Initializing...' : 'Initialize Accounts'}
          </FinancePrimaryButton>
        </div>
      )}

      {/* Filter Bar + Period Readout */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                preset === p.id
                  ? 'bg-[#024D18] text-white'
                  : 'bg-white dark:bg-[#13251A] text-[#013C12] dark:text-[#B9D6C0] border border-[#D4E4D7] dark:border-[#24432C] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              {p.label}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Custom start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-xs text-[#013C12] dark:text-white"
              />
              <span className="text-xs text-[#4B6352] dark:text-[#B9D6C0]">to</span>
              <input
                type="date"
                aria-label="Custom end date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-xs text-[#013C12] dark:text-white"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <div className="bg-[#EAF7EC] dark:bg-[#13251A] border border-[#CBE4CE] dark:border-[#24432C] rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs">
            <Calendar className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
            <div>
              <div className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">Reporting Period</div>
              <div className="font-bold text-[#013C12] dark:text-white">{range.label}</div>
            </div>
          </div>
          <div className="bg-[#EAF7EC] dark:bg-[#13251A] border border-[#CBE4CE] dark:border-[#24432C] rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs">
            <Clock className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
            <div>
              <div className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">Currency & Timezone</div>
              <div className="font-bold text-[#013C12] dark:text-white">GHS · Africa/Accra</div>
            </div>
          </div>
        </div>
      </div>

      {/* Integrated Financial Intelligence Briefing */}
      {onOpenIntelligencePanel && onRefreshIntelligence && (
        <DashboardIntelligenceOverview
          domain="finance"
          snapshot={intelligenceSnapshot}
          loading={intelligenceLoading}
          refreshing={intelligenceRefreshing}
          onRefresh={onRefreshIntelligence}
          onOpenPanel={onOpenIntelligencePanel}
          onOpenCentre={() => onNavigate('intelligence')}
          onNavigate={(section) => onNavigate(section as FinanceNavSection)}
        />
      )}

      {/* 8 KPI Cards (2 rows of 4 on desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Total Income"
          value={formatGHS(kpis.totalIncomePesewas)}
          subtext="Posted income in period"
          icon={<Banknote className="w-5 h-5" />}
          tone="green"
        />
        <KpiCard
          title="Total Expenses"
          value={formatGHS(kpis.totalExpensesPesewas)}
          subtext="Paid expenses in period"
          icon={<TrendingDown className="w-5 h-5" />}
          tone="red"
        />
        <KpiCard
          title={kpis.netPositionPesewas >= 0 ? 'Net Surplus' : 'Net Deficit'}
          value={formatGHS(kpis.netPositionPesewas)}
          subtext="Income minus paid expenses"
          icon={<TrendingUp className="w-5 h-5" />}
          tone={kpis.netPositionPesewas >= 0 ? 'green' : 'red'}
        />
        <KpiCard
          title="Available Cash Balance"
          value={formatGHS(kpis.availableCashPesewas)}
          subtext="Cash on hand & petty cash"
          icon={<Wallet className="w-5 h-5" />}
          tone="emerald"
        />
        <KpiCard
          title="Total Bank Balance"
          value={formatGHS(kpis.totalBankBalancePesewas)}
          subtext="Bank & mobile money accounts"
          icon={<Landmark className="w-5 h-5" />}
          tone="teal"
        />
        <KpiCard
          title="Outstanding Pledges"
          value={formatGHS(kpis.outstandingPledgesPesewas)}
          subtext="Unpaid balances (not income)"
          icon={<Handshake className="w-5 h-5" />}
          tone="emerald"
        />
        <div className="bg-[#FFF9ED] dark:bg-[#1A2416] border border-[#F5DFB0] dark:border-[#3A4322] rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FDECC8] dark:bg-[#2F3219] text-[#B45309] dark:text-[#FBBF24] flex items-center justify-center shrink-0">
              <CheckSquare className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-[#6B4E16] dark:text-[#E6D5A9]">Pending Expense Approvals</div>
              <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-0.5">
                {kpis.pendingApprovalsCount} {kpis.pendingApprovalsCount === 1 ? 'Request' : 'Requests'}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between mt-3 pt-2 border-t border-[#F5DFB0]/70 dark:border-[#3A4322]">
            <span className="text-[11px] font-medium text-[#7C5B19] dark:text-[#D5C392] tabular-nums">
              {formatGHS(kpis.pendingApprovalsPesewas)}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              View Details <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div className="bg-[#F0FAF1] dark:bg-[#13251A] border border-[#CBE4CE] dark:border-[#24432C] rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D7F3DA] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] flex items-center justify-center shrink-0">
              <PieChart className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-[#35523E] dark:text-[#B9D6C0]">Budget Utilization</div>
              <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-0.5">
                {formatPercentage(kpis.budgetUtilizationPct)}
              </div>
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 w-full rounded-full bg-[#DCECE0] dark:bg-[#0D1C12] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  kpis.budgetUtilizationPct > 100
                    ? 'bg-[#DC2626]'
                    : kpis.budgetUtilizationPct >= 80
                      ? 'bg-[#D97706]'
                      : 'bg-[#12C80D]'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, kpis.budgetUtilizationPct))}%` }}
              />
            </div>
            <div className="text-[11px] text-[#4B6352] dark:text-[#B9D6C0] mt-1 tabular-nums">
              {formatGHS(kpis.budgetActualPesewas)} of {formatGHS(kpis.budgetAllocatedPesewas)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Two Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <MonthlyIncomeChart
          incomeRecords={data.incomeRecords}
          year={chartYear}
          onYearChange={setChartYear}
          isDark={isDark}
          onViewReport={() => onNavigate('reports')}
        />
        <IncomeVsExpensesChart
          incomeRecords={data.incomeRecords}
          expenseRequests={data.expenseRequests}
          year={chartYear}
          isDark={isDark}
          onViewReport={() => onNavigate('reports')}
        />
      </div>

      {/* Bottom 3-Column Row: Doughnut + Horizontal Bars + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <IncomeSourcesChart
          incomeRecords={data.incomeRecords}
          range={range}
          isDark={isDark}
          onViewReport={() => onNavigate('income')}
        />
        <ExpenseBreakdownChart
          expenseRequests={data.expenseRequests}
          range={range}
          departments={departments}
          isDark={isDark}
          onViewReport={() => onNavigate('expenses')}
        />

        <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl overflow-hidden flex flex-col">
          <div className="bg-[#013C12] px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-white">
              <Zap className="w-4 h-4 text-[#12C80D]" />
              <h3 className="font-display text-sm font-bold">Recent Transactions</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('income')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9D6C0] hover:text-white cursor-pointer whitespace-nowrap"
            >
              View All <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="flex-1 overflow-x-auto">
            {recentTransactions.length === 0 ? (
              <FinanceEmptyState
                icon={<CreditCard className="w-6 h-6" />}
                title="No Financial Transactions"
                description="Your most recent posted income and approved or paid expenses will appear here."
                action={
                  <FinancePrimaryButton onClick={() => onNavigate('income')}>
                    Record Income
                  </FinancePrimaryButton>
                }
              />
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Description</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                      <td className="py-2.5 px-3 text-[#4B6352] dark:text-[#B9D6C0] whitespace-nowrap tabular-nums">
                        {tx.date}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#013C12] dark:text-white truncate max-w-[160px]">
                          {tx.description}
                        </div>
                        <div className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">{tx.category}</div>
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${tx.isIncome ? 'text-[#024D18] dark:text-[#12C80D]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                        {tx.isIncome ? '+' : '-'}{formatGHS(tx.amountPesewas)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <FinanceStatusText status={tx.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtext,
  icon,
  tone,
}: {
  title: string;
  value: string;
  subtext: string;
  icon: React.ReactNode;
  tone: 'green' | 'red' | 'emerald' | 'teal';
}) {
  const styles = {
    green: 'bg-[#F0FAF1] dark:bg-[#13251A] border-[#CBE4CE] dark:border-[#24432C]',
    emerald: 'bg-[#EFFAF4] dark:bg-[#13251A] border-[#C8E4D3] dark:border-[#24432C]',
    teal: 'bg-[#EFF8F8] dark:bg-[#13251A] border-[#CBE0E1] dark:border-[#24432C]',
    red: 'bg-[#FFF3F3] dark:bg-[#23191A] border-[#F6CCCC] dark:border-[#492A2D]',
  }[tone];

  const iconStyles = {
    green: 'bg-[#D7F3DA] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D]',
    emerald: 'bg-[#D2F0DE] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D]',
    teal: 'bg-[#D6EEEE] dark:bg-[#193033] text-[#0F5E5E] dark:text-[#5EEAD4]',
    red: 'bg-[#FAD7D7] dark:bg-[#3A1F22] text-[#B91C1C] dark:text-[#F87171]',
  }[tone];

  return (
    <div className={`border rounded-2xl p-4 ${styles}`}>
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconStyles}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-[#35523E] dark:text-[#B9D6C0] truncate">{title}</div>
          <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-0.5 truncate">
            {value}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1">{subtext}</div>
        </div>
      </div>
    </div>
  );
}
