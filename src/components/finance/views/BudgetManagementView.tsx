import { useMemo, useState } from 'react';
import { BarChart3, Plus, Trash2 } from 'lucide-react';
import type { FinanceBudget, FinanceWorkspaceData } from '../../../types/finance';
import { FINANCE_EXPENSE_CATEGORIES, hasFinancePermission } from '../../../types/finance';
import {
  computeBudgetUtilization,
  formatGHS,
  formatPercentage,
  getAccraToday,
} from '../../../utils/financeEngine';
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

interface BudgetManagementViewProps {
  data: FinanceWorkspaceData;
  departments: readonly string[];
  onCreateBudget: (input: {
    name: string;
    fiscalYear: number;
    scopeType: FinanceBudget['scopeType'];
    scopeName: string;
    notes?: string;
    lines: Array<{ category: string; departmentName?: string; month?: number | null; allocated: number }>;
  }) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

interface DraftLine {
  id: string;
  category: string;
  departmentName: string;
  month: string;
  allocated: string;
}

const MONTH_OPTIONS = [
  { value: '', label: 'Full Year' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export function BudgetManagementView({
  data,
  departments,
  onCreateBudget,
  onNotify,
}: BudgetManagementViewProps) {
  const currentYear = Number(getAccraToday().slice(0, 4));
  const canManage = hasFinancePermission(data.callerPermissions, 'finance:budget_manage');

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [fiscalYear, setFiscalYear] = useState(currentYear);
  const [scopeType, setScopeType] = useState<FinanceBudget['scopeType']>('Annual');
  const [scopeName, setScopeName] = useState('Mamprobi Circuit');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    { id: '1', category: 'Administration', departmentName: '', month: '', allocated: '' },
  ]);

  const utilization = useMemo(
    () => computeBudgetUtilization(data.budgets, data.expenseRequests, selectedYear),
    [data.budgets, data.expenseRequests, selectedYear],
  );

  const yearBudgets = useMemo(
    () => data.budgets.filter((b) => b.fiscalYear === selectedYear),
    [data.budgets, selectedYear],
  );

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { id: `${Date.now()}-${prev.length}`, category: 'Operations', departmentName: '', month: '', allocated: '' },
    ]);
  };

  const removeLine = (id: string) => {
    if (lines.length === 1) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !scopeName.trim()) {
      onNotify('Budget name and scope are required.', 'error');
      return;
    }
    const validLines = lines
      .map((l) => ({
        category: l.category,
        departmentName: l.departmentName || undefined,
        month: l.month ? Number(l.month) : null,
        allocated: Number(l.allocated),
      }))
      .filter((l) => Number.isFinite(l.allocated) && l.allocated > 0);

    if (validLines.length === 0) {
      onNotify('Add at least one budget line with a positive allocation.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateBudget({
        name: name.trim(),
        fiscalYear,
        scopeType,
        scopeName: scopeName.trim(),
        notes: notes.trim() || undefined,
        lines: validLines,
      });
      setName('');
      setNotes('');
      setLines([{ id: '1', category: 'Administration', departmentName: '', month: '', allocated: '' }]);
      setShowForm(false);
      setSelectedYear(fiscalYear);
      onNotify('Budget created and ready for live utilization tracking.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create budget.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Budget Management"
        subtitle="Compare approved fiscal budgets against real paid expenses across categories and ministries."
        action={
          <div className="flex items-center gap-2">
            <select
              aria-label="Select fiscal year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className={`${financeInputClass} w-28`}
            >
              {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                <option key={y} value={y}>FY {y}</option>
              ))}
            </select>
            {canManage && (
              <FinancePrimaryButton onClick={() => setShowForm((v) => !v)}>
                <Plus className="w-4 h-4" />
                {showForm ? 'Close Form' : 'Create Budget'}
              </FinancePrimaryButton>
            )}
          </div>
        }
      />

      {/* Budget Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Total Allocated (FY {selectedYear})</div>
          <div className="font-display text-xl font-extrabold text-[#013C12] dark:text-white tabular-nums mt-1">
            {formatGHS(utilization.totalAllocatedPesewas)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1">{yearBudgets.length} active budget{yearBudgets.length === 1 ? '' : 's'}</div>
        </FinanceCard>
        <FinanceCard className="p-4">
          <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Actual Paid Spend</div>
          <div className="font-display text-xl font-extrabold text-[#B91C1C] dark:text-[#F87171] tabular-nums mt-1">
            {formatGHS(utilization.totalActualPesewas)}
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1">Matched against paid vouchers</div>
        </FinanceCard>
        <FinanceCard className="p-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0]">Overall Utilization</div>
            <div className="font-display text-lg font-extrabold text-[#013C12] dark:text-white tabular-nums">
              {formatPercentage(utilization.overallUtilizationPct)}
            </div>
          </div>
          <div className="h-2.5 rounded-full bg-[#DCECE0] dark:bg-[#0D1C12] overflow-hidden mt-3">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                utilization.overallUtilizationPct > 100
                  ? 'bg-[#DC2626]'
                  : utilization.overallUtilizationPct >= 80
                    ? 'bg-[#D97706]'
                    : 'bg-[#12C80D]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, utilization.overallUtilizationPct))}%` }}
            />
          </div>
          <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1.5 tabular-nums">
            Remaining: {formatGHS(utilization.totalAllocatedPesewas - utilization.totalActualPesewas)}
          </div>
        </FinanceCard>
      </div>

      {/* Create Budget Form */}
      {showForm && canManage && (
        <FinanceCard className="p-5">
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-4">
            New Budget Plan
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className={financeLabelClass}>Budget Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 2027 Annual Church Budget"
                  className={financeInputClass}
                  required
                />
              </div>
              <div>
                <label className={financeLabelClass}>Fiscal Year</label>
                <input
                  type="number"
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(Number(e.target.value))}
                  min={2020}
                  max={2100}
                  className={financeInputClass}
                />
              </div>
              <div>
                <label className={financeLabelClass}>Scope Type</label>
                <select
                  value={scopeType}
                  onChange={(e) => setScopeType(e.target.value as FinanceBudget['scopeType'])}
                  className={financeInputClass}
                >
                  <option value="Annual">Annual</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Department">Department</option>
                  <option value="Ministry">Ministry</option>
                  <option value="Project">Project</option>
                </select>
              </div>
              <div>
                <label className={financeLabelClass}>Scope Name *</label>
                <input
                  type="text"
                  value={scopeName}
                  onChange={(e) => setScopeName(e.target.value)}
                  placeholder="e.g. Mamprobi Circuit or Choir"
                  className={financeInputClass}
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-[#013C12] dark:text-white">Allocation Lines</label>
                <FinanceSecondaryButton onClick={addLine} className="h-8 px-3 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Add Line
                </FinanceSecondaryButton>
              </div>
              <div className="space-y-2">
                {lines.map((line) => (
                  <div key={line.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-3">
                      <select
                        value={line.category}
                        onChange={(e) =>
                          setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, category: e.target.value } : l)))
                        }
                        className={financeInputClass}
                      >
                        {FINANCE_EXPENSE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <select
                        value={line.departmentName}
                        onChange={(e) =>
                          setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, departmentName: e.target.value } : l)))
                        }
                        className={financeInputClass}
                      >
                        <option value="">All Departments</option>
                        {departments.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <select
                        value={line.month}
                        onChange={(e) =>
                          setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, month: e.target.value } : l)))
                        }
                        className={financeInputClass}
                      >
                        {MONTH_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Allocation (GH₵)"
                        value={line.allocated}
                        onChange={(e) =>
                          setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, allocated: e.target.value } : l)))
                        }
                        className={financeInputClass}
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeLine(line.id)}
                        disabled={lines.length === 1}
                        aria-label="Remove budget line"
                        className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] dark:hover:bg-[#3A1F22] disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className={financeLabelClass}>Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional budget approval context"
                className={financeInputClass}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EFE5] dark:border-[#24432C]">
              <FinanceSecondaryButton onClick={() => setShowForm(false)}>Cancel</FinanceSecondaryButton>
              <FinancePrimaryButton type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Budget'}
              </FinancePrimaryButton>
            </div>
          </form>
        </FinanceCard>
      )}

      {/* Utilization Table */}
      <FinanceCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E3EFE5] dark:border-[#24432C] flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
            Budget vs Actual Performance (FY {selectedYear})
          </h3>
        </div>
        {utilization.items.length === 0 ? (
          <FinanceEmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title={`No Budgets Configured for FY ${selectedYear}`}
            description="Create an annual, departmental, or project budget to monitor real spending against approved allocations."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-3 px-4 font-semibold">Budget</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Department</th>
                  <th className="py-3 px-4 font-semibold text-right">Allocated</th>
                  <th className="py-3 px-4 font-semibold text-right">Actual Paid</th>
                  <th className="py-3 px-4 font-semibold text-right">Variance</th>
                  <th className="py-3 px-4 font-semibold">Utilization</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {utilization.items.map((item, idx) => {
                  const variance = item.allocatedPesewas - item.actualPesewas;
                  return (
                    <tr key={`${item.budgetId}-${idx}`} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                      <td className="py-3 px-4 font-semibold text-[#013C12] dark:text-white">{item.budgetName}</td>
                      <td className="py-3 px-4 text-[#35523E] dark:text-[#B9D6C0]">{item.category}</td>
                      <td className="py-3 px-4 text-[#4B6352] dark:text-[#8FB498]">{item.departmentName || 'Church-wide'}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#013C12] dark:text-white">
                        {formatGHS(item.allocatedPesewas)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#35523E] dark:text-[#B9D6C0]">
                        {formatGHS(item.actualPesewas)}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold tabular-nums ${variance < 0 ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#024D18] dark:text-[#12C80D]'}`}>
                        {formatGHS(variance)}
                      </td>
                      <td className="py-3 px-4 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-[#DCECE0] dark:bg-[#0D1C12] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.status === 'Exceeded'
                                  ? 'bg-[#DC2626]'
                                  : item.status === 'Approaching Limit'
                                    ? 'bg-[#D97706]'
                                    : 'bg-[#12C80D]'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, item.utilizationPct))}%` }}
                            />
                          </div>
                          <span className="tabular-nums font-bold text-[#013C12] dark:text-white w-12 text-right">
                            {formatPercentage(item.utilizationPct, 0)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <FinanceStatusText status={item.status} />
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
