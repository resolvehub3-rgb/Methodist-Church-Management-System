import { useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';
import type { FinanceWorkspaceData } from '../../../types/finance';
import { formatGHS } from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  FinanceSectionHeader,
} from '../FinanceUI';

interface DepartmentsMinistriesFinanceViewProps {
  data: FinanceWorkspaceData;
  departments: readonly string[];
}

export function DepartmentsMinistriesFinanceView({
  data,
  departments,
}: DepartmentsMinistriesFinanceViewProps) {
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState<string | null>(null);

  const rows = useMemo(() => {
    const names = new Set<string>(departments);
    for (const r of data.incomeRecords) if (r.departmentName) names.add(r.departmentName);
    for (const e of data.expenseRequests) if (e.departmentName) names.add(e.departmentName);

    return Array.from(names)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const incomePesewas = data.incomeRecords
          .filter((r) => r.status === 'Posted' && r.departmentName === name)
          .reduce((sum, r) => sum + Math.round(r.amountPesewas), 0);
        const expensePesewas = data.expenseRequests
          .filter((e) => e.status === 'Paid' && e.departmentName === name)
          .reduce((sum, e) => sum + Math.round(e.amountPesewas), 0);
        const pendingPesewas = data.expenseRequests
          .filter((e) => (e.status === 'Pending Approval' || e.status === 'Manager Approved') && e.departmentName === name)
          .reduce((sum, e) => sum + Math.round(e.amountPesewas), 0);
        const txCount =
          data.incomeRecords.filter((r) => r.departmentName === name).length +
          data.expenseRequests.filter((e) => e.departmentName === name).length;
        return {
          name,
          incomePesewas,
          expensePesewas,
          netPesewas: incomePesewas - expensePesewas,
          pendingPesewas,
          txCount,
        };
      });
  }, [departments, data.incomeRecords, data.expenseRequests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  }, [rows, search]);

  const detailIncome = useMemo(
    () => (selectedDept ? data.incomeRecords.filter((r) => r.departmentName === selectedDept) : []),
    [data.incomeRecords, selectedDept],
  );
  const detailExpenses = useMemo(
    () => (selectedDept ? data.expenseRequests.filter((e) => e.departmentName === selectedDept) : []),
    [data.expenseRequests, selectedDept],
  );

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Departments & Ministries"
        subtitle="Connected directly to Nazareth church ministries with live financial inflows, spending, and pending requests."
      />

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#6B8572] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search department or ministry..."
          className={`${financeInputClass} pl-9`}
        />
      </div>

      {filtered.length === 0 ? (
        <FinanceCard>
          <FinanceEmptyState
            icon={<Building2 className="w-6 h-6" />}
            title="No Departments Found"
            description="Departments and ministries from Nazareth will appear here automatically."
          />
        </FinanceCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((dept) => {
            const active = selectedDept === dept.name;
            return (
              <button
                key={dept.name}
                type="button"
                onClick={() => setSelectedDept(active ? null : dept.name)}
                className={`text-left rounded-2xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#13251A] ${
                  active
                    ? 'border-[#12C80D] ring-2 ring-[#12C80D]/25'
                    : 'border-[#D9E7DC] dark:border-[#24432C] hover:border-[#8BC994]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EAF7EC] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white truncate">
                        {dept.name}
                      </h3>
                      <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498]">
                        {dept.txCount} linked transaction{dept.txCount === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[#E3EFE5] dark:border-[#24432C] text-xs">
                  <div>
                    <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Income</div>
                    <div className="font-bold text-[#024D18] dark:text-[#12C80D] tabular-nums mt-0.5">
                      {formatGHS(dept.incomePesewas, { compact: true })}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Expenses</div>
                    <div className="font-bold text-[#B91C1C] dark:text-[#F87171] tabular-nums mt-0.5">
                      {formatGHS(dept.expensePesewas, { compact: true })}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Net</div>
                    <div className="font-bold text-[#013C12] dark:text-white tabular-nums mt-0.5">
                      {formatGHS(dept.netPesewas, { compact: true })}
                    </div>
                  </div>
                </div>
                {dept.pendingPesewas > 0 && (
                  <div className="mt-2.5 text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                    Pending approvals: {formatGHS(dept.pendingPesewas)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {selectedDept && (
        <FinanceCard className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white">
              {selectedDept} — Financial Activity
            </h3>
            <button
              type="button"
              onClick={() => setSelectedDept(null)}
              className="text-xs font-semibold text-[#024D18] dark:text-[#12C80D] hover:underline cursor-pointer"
            >
              Close Detail
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-bold text-[#013C12] dark:text-white mb-2">
                Income Records ({detailIncome.length})
              </div>
              {detailIncome.length === 0 ? (
                <p className="text-xs text-[#4B6352] dark:text-[#8FB498]">No income tagged to this ministry yet.</p>
              ) : (
                <div className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625] text-xs">
                  {detailIncome.map((r) => (
                    <div key={r.id} className="py-2 flex justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#013C12] dark:text-white">{r.category}</div>
                        <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498]">{r.transactionDate} · {r.contributorName}</div>
                      </div>
                      <span className="font-bold text-[#024D18] dark:text-[#12C80D] tabular-nums">
                        {formatGHS(r.amountPesewas)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-[#013C12] dark:text-white mb-2">
                Expense Requests ({detailExpenses.length})
              </div>
              {detailExpenses.length === 0 ? (
                <p className="text-xs text-[#4B6352] dark:text-[#8FB498]">No expenses tagged to this ministry yet.</p>
              ) : (
                <div className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625] text-xs">
                  {detailExpenses.map((e) => (
                    <div key={e.id} className="py-2 flex justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#013C12] dark:text-white">{e.title}</div>
                        <div className="text-[11px] text-[#4B6352] dark:text-[#8FB498]">{e.requestDate} · {e.status}</div>
                      </div>
                      <span className="font-bold text-[#B91C1C] dark:text-[#F87171] tabular-nums">
                        {formatGHS(e.amountPesewas)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </FinanceCard>
      )}
    </div>
  );
}
