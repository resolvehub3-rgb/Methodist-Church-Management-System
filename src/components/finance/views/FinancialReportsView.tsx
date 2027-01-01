import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import type { FinanceWorkspaceData } from '../../../types/finance';
import { hasFinancePermission } from '../../../types/finance';
import {
  buildCsvContent,
  computeAccountBalances,
  computeBankAccountBalancePesewas,
  computeBudgetUtilization,
  computeFundBalances,
  computeTrialBalance,
  formatGHS,
  fromPesewas,
  getAccraToday,
  isDateInRange,
} from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  financeLabelClass,
  FinancePrimaryButton,
  FinanceSecondaryButton,
  FinanceSectionHeader,
} from '../FinanceUI';

type ReportType =
  | 'income'
  | 'expense'
  | 'income_expenditure'
  | 'trial_balance'
  | 'balance_sheet'
  | 'general_ledger'
  | 'cash_flow'
  | 'fund_report'
  | 'department_report'
  | 'budget_performance'
  | 'bank_reconciliation';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'income', label: 'Income Report' },
  { id: 'expense', label: 'Expense Report' },
  { id: 'income_expenditure', label: 'Income & Expenditure Statement' },
  { id: 'trial_balance', label: 'Trial Balance' },
  { id: 'balance_sheet', label: 'Balance Sheet (Statement of Position)' },
  { id: 'general_ledger', label: 'General Ledger Summary' },
  { id: 'cash_flow', label: 'Cash Flow Summary' },
  { id: 'fund_report', label: 'Fund Balances Report' },
  { id: 'department_report', label: 'Department & Ministry Report' },
  { id: 'budget_performance', label: 'Budget Performance Report' },
  { id: 'bank_reconciliation', label: 'Bank & Cash Reconciliation Report' },
];

interface FinancialReportsViewProps {
  data: FinanceWorkspaceData;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function FinancialReportsView({ data, onNotify }: FinancialReportsViewProps) {
  const canExport = hasFinancePermission(data.callerPermissions, 'finance:reports_export');
  const today = getAccraToday();
  const [reportType, setReportType] = useState<ReportType>('income_expenditure');
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);

  const computed = useMemo((): { title: string; headers: string[]; rows: string[][]; csvRows: unknown[][] } => {
    const year = Number(endDate.slice(0, 4)) || Number(today.slice(0, 4));
    const fundById = new Map(data.funds.map((f) => [f.id, f.name]));

    switch (reportType) {
      case 'income': {
        const list = data.incomeRecords.filter((r) => isDateInRange(r.transactionDate, startDate, endDate));
        return {
          title: 'Income Report',
          headers: ['Date', 'Reference', 'Contributor', 'Category', 'Method', 'Fund', 'Amount (GH₵)', 'Status'],
          rows: list.map((r) => [
            r.transactionDate,
            r.referenceNo,
            r.isAnonymous ? 'Anonymous' : r.contributorName,
            r.category,
            r.paymentMethod,
            r.fundId ? fundById.get(r.fundId) || '' : 'General',
            formatGHS(r.amountPesewas),
            r.status,
          ]),
          csvRows: list.map((r) => [
            r.transactionDate,
            r.referenceNo,
            r.isAnonymous ? 'Anonymous' : r.contributorName,
            r.category,
            r.paymentMethod,
            r.fundId ? fundById.get(r.fundId) || '' : 'General',
            fromPesewas(r.amountPesewas).toFixed(2),
            r.status,
          ]),
        };
      }
      case 'expense': {
        const list = data.expenseRequests.filter((e) => isDateInRange(e.requestDate, startDate, endDate));
        return {
          title: 'Expense Report',
          headers: ['Date', 'Reference', 'Title', 'Payee', 'Category', 'Department', 'Amount (GH₵)', 'Status'],
          rows: list.map((e) => [
            e.requestDate,
            e.referenceNo,
            e.title,
            e.payeeName,
            e.category,
            e.departmentName || '',
            formatGHS(e.amountPesewas),
            e.status,
          ]),
          csvRows: list.map((e) => [
            e.requestDate,
            e.referenceNo,
            e.title,
            e.payeeName,
            e.category,
            e.departmentName || '',
            fromPesewas(e.amountPesewas).toFixed(2),
            e.status,
          ]),
        };
      }
      case 'income_expenditure': {
        const incMap = new Map<string, number>();
        const expMap = new Map<string, number>();
        let totalInc = 0;
        let totalExp = 0;
        for (const r of data.incomeRecords) {
          if (r.status !== 'Posted' || !isDateInRange(r.transactionDate, startDate, endDate)) continue;
          incMap.set(r.category, (incMap.get(r.category) ?? 0) + r.amountPesewas);
          totalInc += r.amountPesewas;
        }
        for (const e of data.expenseRequests) {
          if (e.status !== 'Paid' || !isDateInRange(e.paidAt?.slice(0, 10) || e.requestDate, startDate, endDate)) continue;
          expMap.set(e.category, (expMap.get(e.category) ?? 0) + e.amountPesewas);
          totalExp += e.amountPesewas;
        }
        const raw: Array<[string, string, number]> = [
          ...Array.from(incMap.entries()).map(([k, v]): [string, string, number] => ['Income', k, v]),
          ...Array.from(expMap.entries()).map(([k, v]): [string, string, number] => ['Expenditure', k, v]),
          ['Summary', 'Total Income', totalInc],
          ['Summary', 'Total Expenditure', totalExp],
          ['Summary', totalInc - totalExp >= 0 ? 'Net Surplus' : 'Net Deficit', totalInc - totalExp],
        ];
        return {
          title: 'Income & Expenditure Statement',
          headers: ['Section', 'Category', 'Amount (GH₵)'],
          rows: raw.map(([s, k, v]) => [s, k, formatGHS(v)]),
          csvRows: raw.map(([s, k, v]) => [s, k, fromPesewas(v).toFixed(2)]),
        };
      }
      case 'trial_balance': {
        const tb = computeTrialBalance(data.accounts, data.journalEntries, endDate);
        return {
          title: `Trial Balance (as of ${endDate})`,
          headers: ['Code', 'Account', 'Type', 'Debit (GH₵)', 'Credit (GH₵)'],
          rows: [
            ...tb.rows.map((r) => [r.code, r.name, r.accountType, formatGHS(r.debitPesewas), formatGHS(r.creditPesewas)]),
            ['', tb.balanced ? 'TOTAL (BALANCED)' : 'TOTAL (OUT OF BALANCE)', '', formatGHS(tb.totalDebitPesewas), formatGHS(tb.totalCreditPesewas)],
          ],
          csvRows: [
            ...tb.rows.map((r) => [r.code, r.name, r.accountType, fromPesewas(r.debitPesewas).toFixed(2), fromPesewas(r.creditPesewas).toFixed(2)]),
            ['', 'TOTAL', '', fromPesewas(tb.totalDebitPesewas).toFixed(2), fromPesewas(tb.totalCreditPesewas).toFixed(2)],
          ],
        };
      }
      case 'balance_sheet': {
        const bals = computeAccountBalances(data.accounts, data.journalEntries, endDate);
        const rows = data.accounts
          .filter((a) => ['Asset', 'Liability', 'Equity'].includes(a.accountType))
          .map((a) => ({ a, bal: bals.get(a.id)?.balancePesewas ?? 0 }))
          .filter((x) => x.bal !== 0);
        return {
          title: `Balance Sheet (as of ${endDate})`,
          headers: ['Section', 'Code', 'Account', 'Balance (GH₵)'],
          rows: rows.map(({ a, bal }) => [a.accountType, a.code, a.name, formatGHS(bal)]),
          csvRows: rows.map(({ a, bal }) => [a.accountType, a.code, a.name, fromPesewas(bal).toFixed(2)]),
        };
      }
      case 'general_ledger': {
        const accById = new Map(data.accounts.map((a) => [a.id, a]));
        const items: Array<{ date: string; entryNo: string; acc: string; desc: string; dr: number; cr: number }> = [];
        for (const e of data.journalEntries) {
          if (!isDateInRange(e.entryDate, startDate, endDate)) continue;
          for (const l of e.lines) {
            const acc = accById.get(l.accountId);
            items.push({
              date: e.entryDate,
              entryNo: e.entryNo,
              acc: acc ? `${acc.code} ${acc.name}` : l.accountId,
              desc: l.description || e.description,
              dr: l.debitPesewas,
              cr: l.creditPesewas,
            });
          }
        }
        return {
          title: 'General Ledger Detail',
          headers: ['Date', 'Entry No', 'Account', 'Description', 'Debit (GH₵)', 'Credit (GH₵)'],
          rows: items.map((i) => [i.date, i.entryNo, i.acc, i.desc, formatGHS(i.dr), formatGHS(i.cr)]),
          csvRows: items.map((i) => [i.date, i.entryNo, i.acc, i.desc, fromPesewas(i.dr).toFixed(2), fromPesewas(i.cr).toFixed(2)]),
        };
      }
      case 'cash_flow': {
        const inflow = data.incomeRecords
          .filter((r) => r.status === 'Posted' && isDateInRange(r.transactionDate, startDate, endDate))
          .reduce((s, r) => s + r.amountPesewas, 0);
        const outflow = data.expenseRequests
          .filter((e) => e.status === 'Paid' && isDateInRange(e.paidAt?.slice(0, 10) || e.requestDate, startDate, endDate))
          .reduce((s, e) => s + e.amountPesewas, 0);
        const closingBank = data.bankAccounts.reduce(
          (s, acc) => s + computeBankAccountBalancePesewas(acc, data.bankMovements, endDate),
          0,
        );
        const entries: Array<[string, number]> = [
          ['Cash & Bank Inflows (Operating Income)', inflow],
          ['Cash & Bank Outflows (Paid Expenses)', -outflow],
          ['Net Cash Flow in Period', inflow - outflow],
          ['Closing Treasury Balance (Configured Accounts)', closingBank],
        ];
        return {
          title: 'Cash Flow Summary',
          headers: ['Line Item', 'Amount (GH₵)'],
          rows: entries.map(([l, v]) => [l, formatGHS(v)]),
          csvRows: entries.map(([l, v]) => [l, fromPesewas(v).toFixed(2)]),
        };
      }
      case 'fund_report': {
        const fb = computeFundBalances(data.funds, data.incomeRecords, data.expenseRequests);
        return {
          title: 'Fund Balances Report',
          headers: ['Code', 'Fund Name', 'Type', 'Restricted', 'Income (GH₵)', 'Expenses (GH₵)', 'Balance (GH₵)'],
          rows: data.funds.map((f) => {
            const b = fb.get(f.id) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
            return [f.code, f.name, f.fundType, f.isRestricted ? 'Yes' : 'No', formatGHS(b.incomePesewas), formatGHS(b.expensePesewas), formatGHS(b.balancePesewas)];
          }),
          csvRows: data.funds.map((f) => {
            const b = fb.get(f.id) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
            return [f.code, f.name, f.fundType, f.isRestricted ? 'Yes' : 'No', fromPesewas(b.incomePesewas).toFixed(2), fromPesewas(b.expensePesewas).toFixed(2), fromPesewas(b.balancePesewas).toFixed(2)];
          }),
        };
      }
      case 'department_report': {
        const depts = new Set<string>();
        for (const r of data.incomeRecords) depts.add(r.departmentName || 'Unassigned');
        for (const e of data.expenseRequests) depts.add(e.departmentName || 'Unassigned');
        const list = Array.from(depts).sort().map((d) => {
          const inc = data.incomeRecords
            .filter((r) => r.status === 'Posted' && (r.departmentName || 'Unassigned') === d && isDateInRange(r.transactionDate, startDate, endDate))
            .reduce((s, r) => s + r.amountPesewas, 0);
          const exp = data.expenseRequests
            .filter((e) => e.status === 'Paid' && (e.departmentName || 'Unassigned') === d && isDateInRange(e.paidAt?.slice(0, 10) || e.requestDate, startDate, endDate))
            .reduce((s, e) => s + e.amountPesewas, 0);
          return { d, inc, exp, net: inc - exp };
        });
        return {
          title: 'Department & Ministry Report',
          headers: ['Department / Ministry', 'Income (GH₵)', 'Expenses (GH₵)', 'Net (GH₵)'],
          rows: list.map((x) => [x.d, formatGHS(x.inc), formatGHS(x.exp), formatGHS(x.net)]),
          csvRows: list.map((x) => [x.d, fromPesewas(x.inc).toFixed(2), fromPesewas(x.exp).toFixed(2), fromPesewas(x.net).toFixed(2)]),
        };
      }
      case 'budget_performance': {
        const u = computeBudgetUtilization(data.budgets, data.expenseRequests, year);
        return {
          title: `Budget Performance Report (FY ${year})`,
          headers: ['Budget', 'Category', 'Department', 'Allocated (GH₵)', 'Actual (GH₵)', 'Status'],
          rows: u.items.map((i) => [i.budgetName, i.category, i.departmentName || 'Church-wide', formatGHS(i.allocatedPesewas), formatGHS(i.actualPesewas), i.status]),
          csvRows: u.items.map((i) => [i.budgetName, i.category, i.departmentName || 'Church-wide', fromPesewas(i.allocatedPesewas).toFixed(2), fromPesewas(i.actualPesewas).toFixed(2), i.status]),
        };
      }
      case 'bank_reconciliation': {
        const bankById = new Map(data.bankAccounts.map((b) => [b.id, b.accountName]));
        return {
          title: 'Bank & Cash Reconciliation Report',
          headers: ['Statement Date', 'Account', 'Statement Bal (GH₵)', 'Book Bal (GH₵)', 'Difference (GH₵)', 'Status', 'Reconciled By'],
          rows: data.reconciliations.map((r) => [
            r.statementDate,
            bankById.get(r.bankAccountId) || r.bankAccountId,
            formatGHS(r.statementBalancePesewas),
            formatGHS(r.bookBalancePesewas),
            formatGHS(r.differencePesewas),
            r.status,
            r.reconciledBy,
          ]),
          csvRows: data.reconciliations.map((r) => [
            r.statementDate,
            bankById.get(r.bankAccountId) || r.bankAccountId,
            fromPesewas(r.statementBalancePesewas).toFixed(2),
            fromPesewas(r.bookBalancePesewas).toFixed(2),
            fromPesewas(r.differencePesewas).toFixed(2),
            r.status,
            r.reconciledBy,
          ]),
        };
      }
    }
  }, [reportType, startDate, endDate, data, today]);

  const handleDownloadCsv = () => {
    if (!canExport) {
      onNotify('You do not have permission to export financial reports.', 'error');
      return;
    }
    const csv = buildCsvContent(computed.headers, computed.csvRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nazareth-finance-${reportType}-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('CSV report exported successfully.', 'success');
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Financial Reports"
        subtitle="Generate audit-ready statements from live database records with formula-safe CSV export and print layout."
        action={
          <div className="flex items-center gap-2">
            <FinanceSecondaryButton onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print / PDF
            </FinanceSecondaryButton>
            {canExport && (
              <FinancePrimaryButton onClick={handleDownloadCsv}>
                <Download className="w-4 h-4" />
                Export CSV
              </FinancePrimaryButton>
            )}
          </div>
        }
      />

      <FinanceCard className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div className="md:col-span-2">
          <label className={financeLabelClass}>Report Type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className={financeInputClass}
          >
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={financeLabelClass}>From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={financeInputClass}
          />
        </div>
        <div>
          <label className={financeLabelClass}>To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={financeInputClass}
          />
        </div>
      </FinanceCard>

      <FinanceCard className="overflow-hidden">
        {/* Printable Header with Unmodified Church Logo */}
        <div className="px-5 py-4 border-b border-[#E3EFE5] dark:border-[#24432C] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
              alt="The Methodist Church Ghana"
              className="w-10 h-10 object-contain shrink-0"
            />
            <div>
              <h3 className="font-display text-base font-bold text-[#013C12] dark:text-white">
                {computed.title}
              </h3>
              <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0]">
                Nazareth — {data.settings.churchLocationName} · Period: {startDate} to {endDate} · Currency: GHS
              </p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[#4B6352] dark:text-[#8FB498] whitespace-nowrap">
            {computed.rows.length} row{computed.rows.length === 1 ? '' : 's'}
          </span>
        </div>

        {computed.rows.length === 0 ? (
          <FinanceEmptyState
            icon={<FileSpreadsheet className="w-6 h-6" />}
            title="No Records for Selected Report"
            description="Adjust the date range or record live transactions to populate this financial statement."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  {computed.headers.map((h) => (
                    <th key={h} className="py-3 px-4 font-semibold whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {computed.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-2.5 px-4 text-[#013C12] dark:text-white tabular-nums whitespace-nowrap"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>
    </div>
  );
}
