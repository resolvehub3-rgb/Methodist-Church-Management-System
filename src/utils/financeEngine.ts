import type {
  FinanceAccount,
  FinanceAccountingPeriod,
  FinanceBankAccount,
  FinanceBankMovement,
  FinanceBudget,
  FinanceDateRange,
  FinanceExpenseRequest,
  FinanceFund,
  FinanceIncomeCategory,
  FinanceIncomeRecord,
  FinanceJournalEntry,
  FinanceJournalLine,
  FinanceMigrationRow,
  FinancePeriodPreset,
  FinanceSettings,
  FinanceWorkspaceData,
} from '../types/finance';
import type { Pledge } from '../types/gracehub';

/**
 * Exact Minor-Unit Money Helpers (Ghana Pesewas: 1 GHS = 100 pesewas).
 * All calculations execute in integer pesewas to avoid floating-point drift.
 */
export function toPesewas(amount: number | string): number {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) return 0;
    return Math.round(amount * 100);
  }
  const cleaned = amount.replace(/[,₵GHS\s]/gi, '').trim();
  if (!cleaned) return NaN;
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isFinite(num) ? Math.round(num * 100) : NaN;
  }
  const negative = cleaned.startsWith('-');
  const abs = negative ? cleaned.slice(1) : cleaned;
  const [whole, frac = ''] = abs.split('.');
  const cents = (frac + '00').slice(0, 2);
  const val = Number(whole) * 100 + Number(cents);
  return negative ? -val : val;
}

export function fromPesewas(pesewas: number): number {
  if (!Number.isFinite(pesewas)) return 0;
  return Math.round(pesewas) / 100;
}

export function formatGHS(pesewas: number, options?: { compact?: boolean; signed?: boolean }): string {
  const safe = Number.isFinite(pesewas) ? Math.round(pesewas) : 0;
  const negative = safe < 0;
  const absValue = Math.abs(safe) / 100;

  if (options?.compact && absValue >= 1000) {
    const k = absValue / 1000;
    const formatted = k >= 100 ? `${Math.round(k)}K` : `${k.toFixed(1).replace(/\.0$/, '')}K`;
    return `${negative ? '-' : options?.signed && safe > 0 ? '+' : ''}GH₵ ${formatted}`;
  }

  const formatted = absValue.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = negative ? '-GH₵ ' : options?.signed && safe > 0 ? '+GH₵ ' : 'GH₵ ';
  return `${prefix}${formatted}`;
}

export function formatPercentage(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(decimals)}%`;
}

/** Date range resolution using Africa/Accra GMT+0 calendar dates (YYYY-MM-DD). */
export function getAccraToday(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Accra',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getDateRangeForPreset(
  preset: FinancePeriodPreset,
  todayStr: string = getAccraToday(),
  customStart?: string,
  customEnd?: string,
): FinanceDateRange {
  const [y, m, d] = todayStr.split('-').map(Number);
  const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

  switch (preset) {
    case 'today':
      return { preset, startDate: todayStr, endDate: todayStr, label: `Today (${todayStr})` };
    case 'this_week': {
      const dt = new Date(Date.UTC(y, m - 1, d));
      const dayOfWeek = dt.getUTCDay(); // 0=Sun
      const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const mon = new Date(dt);
      mon.setUTCDate(dt.getUTCDate() + diffToMon);
      const sun = new Date(mon);
      sun.setUTCDate(mon.getUTCDate() + 6);
      const start = mon.toISOString().slice(0, 10);
      const end = sun.toISOString().slice(0, 10);
      return { preset, startDate: start, endDate: end, label: `This Week` };
    }
    case 'last_month': {
      const lmYear = m === 1 ? y - 1 : y;
      const lmMonth = m === 1 ? 12 : m - 1;
      const start = `${lmYear}-${pad2(lmMonth)}-01`;
      const end = `${lmYear}-${pad2(lmMonth)}-${pad2(lastDayOfMonth(lmYear, lmMonth))}`;
      const label = new Date(Date.UTC(lmYear, lmMonth - 1, 1)).toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return { preset, startDate: start, endDate: end, label };
    }
    case 'this_quarter': {
      const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
      const qEndMonth = qStartMonth + 2;
      const qNum = Math.floor((m - 1) / 3) + 1;
      return {
        preset,
        startDate: `${y}-${pad2(qStartMonth)}-01`,
        endDate: `${y}-${pad2(qEndMonth)}-${pad2(lastDayOfMonth(y, qEndMonth))}`,
        label: `Q${qNum} ${y}`,
      };
    }
    case 'this_year':
      return {
        preset,
        startDate: `${y}-01-01`,
        endDate: `${y}-12-31`,
        label: `FY ${y}`,
      };
    case 'custom': {
      const start = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : `${y}-${pad2(m)}-01`;
      const end = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayStr;
      return {
        preset,
        startDate: start <= end ? start : end,
        endDate: start <= end ? end : start,
        label: `${start} to ${end}`,
      };
    }
    case 'this_month':
    default: {
      const start = `${y}-${pad2(m)}-01`;
      const end = `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
      const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return { preset: 'this_month', startDate: start, endDate: end, label };
    }
  }
}

export function isDateInRange(dateStr: string, startDate: string, endDate: string): boolean {
  if (!dateStr) return false;
  const day = dateStr.slice(0, 10);
  return day >= startDate && day <= endDate;
}

/**
 * Double-Entry Journal Validation.
 * Enforces: at least 2 lines, strictly non-negative integer pesewas,
 * each line has either debit OR credit (never both, never zero),
 * and SUM(debits) === SUM(credits).
 */
export function validateJournalLines(
  lines: Array<{ accountId: string; debitPesewas: number; creditPesewas: number }>,
): { valid: boolean; totalDebitPesewas: number; totalCreditPesewas: number; error?: string } {
  if (lines.length < 2) {
    return {
      valid: false,
      totalDebitPesewas: 0,
      totalCreditPesewas: 0,
      error: 'A journal entry requires at least two lines (debit and credit).',
    };
  }
  let totalDebit = 0;
  let totalCredit = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.accountId || !line.accountId.trim()) {
      return { valid: false, totalDebitPesewas: 0, totalCreditPesewas: 0, error: `Line ${i + 1} is missing an account.` };
    }
    const d = Math.round(line.debitPesewas);
    const c = Math.round(line.creditPesewas);
    if (!Number.isInteger(d) || !Number.isInteger(c) || d < 0 || c < 0) {
      return { valid: false, totalDebitPesewas: 0, totalCreditPesewas: 0, error: `Line ${i + 1} must use non-negative amounts.` };
    }
    if ((d > 0 && c > 0) || (d === 0 && c === 0)) {
      return {
        valid: false,
        totalDebitPesewas: 0,
        totalCreditPesewas: 0,
        error: `Line ${i + 1} must contain either a debit or a credit amount (not both or zero).`,
      };
    }
    totalDebit += d;
    totalCredit += c;
  }
  if (totalDebit <= 0 || totalDebit !== totalCredit) {
    return {
      valid: false,
      totalDebitPesewas: totalDebit,
      totalCreditPesewas: totalCredit,
      error: `Journal entry is unbalanced: Debits (${formatGHS(totalDebit)}) ≠ Credits (${formatGHS(totalCredit)}).`,
    };
  }
  return { valid: true, totalDebitPesewas: totalDebit, totalCreditPesewas: totalCredit };
}

export function buildReversalLines(lines: readonly FinanceJournalLine[]): Array<{
  accountId: string;
  fundId?: string;
  departmentName?: string;
  description?: string;
  debitPesewas: number;
  creditPesewas: number;
}> {
  return lines.map((line) => ({
    accountId: line.accountId,
    fundId: line.fundId,
    departmentName: line.departmentName,
    description: line.description ? `Reversal: ${line.description}` : 'Reversal entry',
    debitPesewas: line.creditPesewas,
    creditPesewas: line.debitPesewas,
  }));
}

export function isPeriodOpenForDate(
  periods: readonly FinanceAccountingPeriod[],
  dateStr: string,
): { open: boolean; periodLabel?: string } {
  if (periods.length === 0) return { open: true };
  const day = dateStr.slice(0, 10);
  const match = periods.find((p) => day >= p.startDate && day <= p.endDate);
  if (!match) return { open: true };
  return { open: match.status === 'Open', periodLabel: match.label };
}

/** Restricted fund spending guard */
export function canFundCoverExpense(
  fund: FinanceFund | undefined,
  expenseCategory: string,
  expensePesewas: number,
  currentFundBalancePesewas: number,
  allowNegativeFundSpend: boolean,
): { allowed: boolean; reason?: string } {
  if (!fund) return { allowed: true };
  if (fund.status !== 'Active') {
    return { allowed: false, reason: `Fund "${fund.name}" is closed and cannot be spent.` };
  }
  if (fund.isRestricted) {
    const cat = expenseCategory.toLowerCase();
    const fname = fund.name.toLowerCase();
    const type = fund.fundType.toLowerCase();
    const matchesPurpose =
      (type === 'welfare' && cat.includes('welfare')) ||
      (type === 'building' && (cat.includes('project') || cat.includes('maintenance') || cat.includes('building'))) ||
      (type === 'project' && cat.includes('project')) ||
      cat.includes(fname) ||
      fname.includes(cat);

    if (!matchesPurpose && fund.fundType !== 'General' && fund.fundType !== 'Designated') {
      return {
        allowed: false,
        reason: `Restricted fund "${fund.name}" (${fund.fundType}) cannot be used for unrelated "${expenseCategory}" expenses.`,
      };
    }
  }
  if (!allowNegativeFundSpend && currentFundBalancePesewas < expensePesewas) {
    return {
      allowed: false,
      reason: `Insufficient balance in "${fund.name}". Available: ${formatGHS(currentFundBalancePesewas)}, requested: ${formatGHS(expensePesewas)}.`,
    };
  }
  return { allowed: true };
}

/** Dual-approval state machine (blocks self-approval, enforces separation of approval & payment) */
export function evaluateExpenseApprovalAction(
  expense: FinanceExpenseRequest,
  actorId: string,
  action: 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel',
  settings: Pick<FinanceSettings, 'dualApprovalThresholdPesewas' | 'requireDualApprovalForAllExpenses'>,
): { allowed: boolean; nextStatus?: FinanceExpenseRequest['status']; reason?: string } {
  const needsDual =
    settings.requireDualApprovalForAllExpenses ||
    expense.amountPesewas >= settings.dualApprovalThresholdPesewas;

  switch (action) {
    case 'submit':
      if (expense.status !== 'Draft' && expense.status !== 'Rejected') {
        return { allowed: false, reason: 'Only Draft or Rejected requests can be submitted for approval.' };
      }
      return { allowed: true, nextStatus: 'Pending Approval' };

    case 'approve_l1':
      if (expense.status !== 'Pending Approval') {
        return { allowed: false, reason: 'Request must be in Pending Approval status.' };
      }
      if (expense.requestedById && expense.requestedById === actorId) {
        return { allowed: false, reason: 'Self-approval is blocked. Another authorized Finance Manager must approve.' };
      }
      return { allowed: true, nextStatus: needsDual ? 'Manager Approved' : 'Approved' };

    case 'approve_final':
      if (expense.status !== 'Manager Approved' && (!needsDual && expense.status !== 'Pending Approval')) {
        return {
          allowed: false,
          reason: needsDual
            ? 'Dual approval requires Finance Manager approval before final approval.'
            : 'Request must be awaiting approval.',
        };
      }
      if (expense.requestedById && expense.requestedById === actorId) {
        return { allowed: false, reason: 'Self-approval is blocked. You cannot approve your own expense request.' };
      }
      if (needsDual && expense.managerApprovedById && expense.managerApprovedById === actorId) {
        return {
          allowed: false,
          reason: 'Dual approval requires a second, different approver for final sign-off.',
        };
      }
      return { allowed: true, nextStatus: 'Approved' };

    case 'reject':
      if (!['Pending Approval', 'Manager Approved', 'Approved'].includes(expense.status)) {
        return { allowed: false, reason: 'Only open approval requests can be rejected.' };
      }
      return { allowed: true, nextStatus: 'Rejected' };

    case 'pay':
      if (expense.status !== 'Approved') {
        return { allowed: false, reason: 'Payment execution is separate from approval. Expense must be Approved first.' };
      }
      return { allowed: true, nextStatus: 'Paid' };

    case 'cancel':
      if (expense.status === 'Paid' || expense.status === 'Cancelled') {
        return { allowed: false, reason: 'Paid or already cancelled expenses cannot be cancelled.' };
      }
      return { allowed: true, nextStatus: 'Cancelled' };
  }
}

/** Account balances derived strictly from posted (non-reversed) journal lines + opening balances */
export function computeAccountBalances(
  accounts: readonly FinanceAccount[],
  journalEntries: readonly FinanceJournalEntry[],
  asOfDate?: string,
): Map<string, { debitPesewas: number; creditPesewas: number; balancePesewas: number }> {
  const map = new Map<string, { debitPesewas: number; creditPesewas: number; balancePesewas: number }>();
  for (const acc of accounts) {
    map.set(acc.id, { debitPesewas: 0, creditPesewas: 0, balancePesewas: acc.openingBalancePesewas });
  }
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  for (const entry of journalEntries) {
    if (entry.status !== 'Posted' && entry.status !== 'Reversed') continue;
    if (asOfDate && entry.entryDate.slice(0, 10) > asOfDate) continue;
    for (const line of entry.lines) {
      const slot = map.get(line.accountId) ?? { debitPesewas: 0, creditPesewas: 0, balancePesewas: 0 };
      slot.debitPesewas += Math.round(line.debitPesewas);
      slot.creditPesewas += Math.round(line.creditPesewas);
      const acc = accountById.get(line.accountId);
      const isDebitNormal = !acc || acc.accountType === 'Asset' || acc.accountType === 'Expense';
      const opening = acc?.openingBalancePesewas ?? 0;
      slot.balancePesewas = opening + (isDebitNormal
        ? slot.debitPesewas - slot.creditPesewas
        : slot.creditPesewas - slot.debitPesewas);
      map.set(line.accountId, slot);
    }
  }
  return map;
}

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  accountType: FinanceAccount['accountType'];
  debitPesewas: number;
  creditPesewas: number;
}

export function computeTrialBalance(
  accounts: readonly FinanceAccount[],
  journalEntries: readonly FinanceJournalEntry[],
  asOfDate?: string,
): { rows: TrialBalanceRow[]; totalDebitPesewas: number; totalCreditPesewas: number; balanced: boolean } {
  const balances = computeAccountBalances(accounts, journalEntries, asOfDate);
  const rows: TrialBalanceRow[] = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const acc of [...accounts].sort((a, b) => a.code.localeCompare(b.code))) {
    const bal = balances.get(acc.id);
    if (!bal) continue;
    const isDebitNormal = acc.accountType === 'Asset' || acc.accountType === 'Expense';
    const net = bal.balancePesewas;
    const debit = isDebitNormal ? (net >= 0 ? net : 0) : (net < 0 ? -net : 0);
    const credit = isDebitNormal ? (net < 0 ? -net : 0) : (net >= 0 ? net : 0);
    if (debit === 0 && credit === 0 && bal.debitPesewas === 0 && bal.creditPesewas === 0) continue;
    rows.push({ accountId: acc.id, code: acc.code, name: acc.name, accountType: acc.accountType, debitPesewas: debit, creditPesewas: credit });
    totalDebit += debit;
    totalCredit += credit;
  }

  return {
    rows,
    totalDebitPesewas: totalDebit,
    totalCreditPesewas: totalCredit,
    balanced: totalDebit === totalCredit,
  };
}

export function computeBankAccountBalancePesewas(
  account: FinanceBankAccount,
  movements: readonly FinanceBankMovement[],
  asOfDate?: string,
): number {
  let bal = Math.round(account.openingBalancePesewas);
  for (const mv of movements) {
    if (mv.bankAccountId !== account.id) continue;
    if (asOfDate && mv.movementDate.slice(0, 10) > asOfDate) continue;
    if (mv.movementType === 'Deposit' || mv.movementType === 'Transfer In') {
      bal += Math.round(mv.amountPesewas);
    } else {
      bal -= Math.round(mv.amountPesewas);
    }
  }
  return bal;
}

export function computeFundBalances(
  funds: readonly FinanceFund[],
  incomeRecords: readonly FinanceIncomeRecord[],
  expenseRequests: readonly FinanceExpenseRequest[],
): Map<string, { incomePesewas: number; expensePesewas: number; balancePesewas: number }> {
  const map = new Map<string, { incomePesewas: number; expensePesewas: number; balancePesewas: number }>();
  for (const f of funds) {
    map.set(f.id, { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 });
  }
  for (const inc of incomeRecords) {
    if (inc.status !== 'Posted' || !inc.fundId) continue;
    const slot = map.get(inc.fundId) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
    slot.incomePesewas += Math.round(inc.amountPesewas);
    slot.balancePesewas = slot.incomePesewas - slot.expensePesewas;
    map.set(inc.fundId, slot);
  }
  for (const exp of expenseRequests) {
    if (exp.status !== 'Paid' || !exp.fundId) continue;
    const slot = map.get(exp.fundId) ?? { incomePesewas: 0, expensePesewas: 0, balancePesewas: 0 };
    slot.expensePesewas += Math.round(exp.amountPesewas);
    slot.balancePesewas = slot.incomePesewas - slot.expensePesewas;
    map.set(exp.fundId, slot);
  }
  return map;
}

export interface BudgetUtilizationItem {
  budgetId: string;
  budgetName: string;
  category: string;
  departmentName?: string;
  allocatedPesewas: number;
  actualPesewas: number;
  utilizationPct: number;
  status: 'Under Budget' | 'Approaching Limit' | 'Exceeded';
}

export function computeBudgetUtilization(
  budgets: readonly FinanceBudget[],
  expenseRequests: readonly FinanceExpenseRequest[],
  year: number,
): {
  items: BudgetUtilizationItem[];
  totalAllocatedPesewas: number;
  totalActualPesewas: number;
  overallUtilizationPct: number;
} {
  const activeBudgets = budgets.filter((b) => b.fiscalYear === year && b.status !== 'Closed');
  const paidExpenses = expenseRequests.filter(
    (e) => e.status === 'Paid' && e.requestDate.startsWith(`${year}-`),
  );

  const items: BudgetUtilizationItem[] = [];
  let totalAllocated = 0;
  let totalActual = 0;

  for (const budget of activeBudgets) {
    for (const line of budget.lines) {
      const actual = paidExpenses
        .filter((exp) => {
          const catMatch = exp.category.toLowerCase() === line.category.toLowerCase();
          const deptMatch = !line.departmentName || (exp.departmentName ?? '').toLowerCase() === line.departmentName.toLowerCase();
          const monthMatch = !line.month || Number(exp.requestDate.slice(5, 7)) === line.month;
          return catMatch && deptMatch && monthMatch;
        })
        .reduce((acc, exp) => acc + Math.round(exp.amountPesewas), 0);

      const allocated = Math.round(line.allocatedPesewas);
      const pct = allocated > 0 ? (actual / allocated) * 100 : 0;
      const status: BudgetUtilizationItem['status'] =
        actual > allocated ? 'Exceeded' : pct >= 80 ? 'Approaching Limit' : 'Under Budget';

      items.push({
        budgetId: budget.id,
        budgetName: budget.name,
        category: line.category,
        departmentName: line.departmentName,
        allocatedPesewas: allocated,
        actualPesewas: actual,
        utilizationPct: pct,
        status,
      });
      totalAllocated += allocated;
      totalActual += actual;
    }
  }

  return {
    items,
    totalAllocatedPesewas: totalAllocated,
    totalActualPesewas: totalActual,
    overallUtilizationPct: totalAllocated > 0 ? (totalActual / totalAllocated) * 100 : 0,
  };
}

export interface FinanceDashboardKPIs {
  totalIncomePesewas: number;
  totalExpensesPesewas: number;
  netPositionPesewas: number;
  availableCashPesewas: number;
  totalBankBalancePesewas: number;
  outstandingPledgesPesewas: number;
  pendingApprovalsCount: number;
  pendingApprovalsPesewas: number;
  budgetUtilizationPct: number;
  budgetAllocatedPesewas: number;
  budgetActualPesewas: number;
}

export function computeFinanceDashboardKPIs(
  data: FinanceWorkspaceData,
  range: FinanceDateRange,
  pledges: readonly Pledge[] = [],
): FinanceDashboardKPIs {
  const postedIncome = data.incomeRecords.filter(
    (inc) => inc.status === 'Posted' && isDateInRange(inc.transactionDate, range.startDate, range.endDate),
  );
  const paidExpenses = data.expenseRequests.filter(
    (exp) => exp.status === 'Paid' && isDateInRange(exp.paidAt?.slice(0, 10) || exp.requestDate, range.startDate, range.endDate),
  );

  const totalIncomePesewas = postedIncome.reduce((sum, i) => sum + Math.round(i.amountPesewas), 0);
  const totalExpensesPesewas = paidExpenses.reduce((sum, e) => sum + Math.round(e.amountPesewas), 0);
  const netPositionPesewas = totalIncomePesewas - totalExpensesPesewas;

  let availableCashPesewas = 0;
  let totalBankBalancePesewas = 0;

  if (data.bankAccounts.length > 0) {
    for (const acc of data.bankAccounts.filter((a) => a.isActive)) {
      const bal = computeBankAccountBalancePesewas(acc, data.bankMovements, range.endDate);
      if (acc.accountType === 'Cash') {
        availableCashPesewas += bal;
      } else {
        totalBankBalancePesewas += bal;
      }
    }
  } else {
    // Derive from posted income/expenses by payment method when treasury accounts aren't configured yet
    for (const inc of data.incomeRecords.filter((i) => i.status === 'Posted' && i.transactionDate <= range.endDate)) {
      if (inc.paymentMethod === 'Cash') availableCashPesewas += Math.round(inc.amountPesewas);
      else totalBankBalancePesewas += Math.round(inc.amountPesewas);
    }
    for (const exp of data.expenseRequests.filter((e) => e.status === 'Paid' && (e.paidAt?.slice(0, 10) || e.requestDate) <= range.endDate)) {
      if (exp.paymentMethod === 'Cash') availableCashPesewas -= Math.round(exp.amountPesewas);
      else totalBankBalancePesewas -= Math.round(exp.amountPesewas);
    }
  }

  const outstandingPledgesPesewas = pledges.reduce((sum, p) => {
    const remaining = Math.max(0, toPesewas(p.pledgedAmount) - toPesewas(p.paidAmount));
    return sum + remaining;
  }, 0);

  const pendingApprovals = data.expenseRequests.filter(
    (e) => e.status === 'Pending Approval' || e.status === 'Manager Approved',
  );
  const pendingApprovalsPesewas = pendingApprovals.reduce((sum, e) => sum + Math.round(e.amountPesewas), 0);

  const fyYear = Number(range.endDate.slice(0, 4)) || new Date().getFullYear();
  const budgetStats = computeBudgetUtilization(data.budgets, data.expenseRequests, fyYear);

  return {
    totalIncomePesewas,
    totalExpensesPesewas,
    netPositionPesewas,
    availableCashPesewas,
    totalBankBalancePesewas,
    outstandingPledgesPesewas,
    pendingApprovalsCount: pendingApprovals.length,
    pendingApprovalsPesewas,
    budgetUtilizationPct: budgetStats.overallUtilizationPct,
    budgetAllocatedPesewas: budgetStats.totalAllocatedPesewas,
    budgetActualPesewas: budgetStats.totalActualPesewas,
  };
}

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function aggregateMonthlyIncomeSeries(
  incomeRecords: readonly FinanceIncomeRecord[],
  year: number,
  categoryFilter: string = 'All',
): {
  months: string[];
  tithes: number[];
  offerings: number[];
  donations: number[];
  others: number[];
  hasData: boolean;
} {
  const tithes = Array<number>(12).fill(0);
  const offerings = Array<number>(12).fill(0);
  const donations = Array<number>(12).fill(0);
  const others = Array<number>(12).fill(0);
  let hasData = false;

  for (const inc of incomeRecords) {
    if (inc.status !== 'Posted') continue;
    if (!inc.transactionDate.startsWith(`${year}-`)) continue;
    if (categoryFilter !== 'All' && inc.category !== categoryFilter) continue;
    const monthIdx = Number(inc.transactionDate.slice(5, 7)) - 1;
    if (monthIdx < 0 || monthIdx > 11) continue;
    const amt = Math.round(inc.amountPesewas);
    if (amt <= 0) continue;
    hasData = true;
    if (inc.category === 'Tithes') tithes[monthIdx] += amt;
    else if (inc.category === 'Offerings') offerings[monthIdx] += amt;
    else if (inc.category === 'Donations') donations[monthIdx] += amt;
    else others[monthIdx] += amt;
  }

  return {
    months: [...MONTHS_SHORT],
    tithes: tithes.map(fromPesewas),
    offerings: offerings.map(fromPesewas),
    donations: donations.map(fromPesewas),
    others: others.map(fromPesewas),
    hasData,
  };
}

export function aggregateIncomeVsExpensesSeries(
  incomeRecords: readonly FinanceIncomeRecord[],
  expenseRequests: readonly FinanceExpenseRequest[],
  year: number,
): {
  months: string[];
  income: number[];
  expenses: number[];
  net: number[];
  hasData: boolean;
} {
  const inc = Array<number>(12).fill(0);
  const exp = Array<number>(12).fill(0);
  let hasData = false;

  for (const r of incomeRecords) {
    if (r.status !== 'Posted' || !r.transactionDate.startsWith(`${year}-`)) continue;
    const idx = Number(r.transactionDate.slice(5, 7)) - 1;
    if (idx < 0 || idx > 11) continue;
    inc[idx] += Math.round(r.amountPesewas);
    if (r.amountPesewas > 0) hasData = true;
  }
  for (const e of expenseRequests) {
    if (e.status !== 'Paid') continue;
    const dt = e.paidAt?.slice(0, 10) || e.requestDate;
    if (!dt.startsWith(`${year}-`)) continue;
    const idx = Number(dt.slice(5, 7)) - 1;
    if (idx < 0 || idx > 11) continue;
    exp[idx] += Math.round(e.amountPesewas);
    if (e.amountPesewas > 0) hasData = true;
  }

  const net = inc.map((val, i) => val - exp[i]);
  return {
    months: [...MONTHS_SHORT],
    income: inc.map(fromPesewas),
    expenses: exp.map(fromPesewas),
    net: net.map(fromPesewas),
    hasData,
  };
}

export function aggregateIncomeSourcesDistribution(
  incomeRecords: readonly FinanceIncomeRecord[],
  range: FinanceDateRange,
): {
  items: Array<{ name: FinanceIncomeCategory | 'Others'; valuePesewas: number; value: number; pct: number }>;
  totalPesewas: number;
} {
  const buckets = new Map<FinanceIncomeCategory | 'Others', number>();
  let total = 0;

  for (const r of incomeRecords) {
    if (r.status !== 'Posted') continue;
    if (!isDateInRange(r.transactionDate, range.startDate, range.endDate)) continue;
    const amt = Math.round(r.amountPesewas);
    if (amt <= 0) continue;
    total += amt;
    const key: FinanceIncomeCategory | 'Others' =
      r.category === 'Other Income' ? 'Others' : r.category;
    buckets.set(key, (buckets.get(key) ?? 0) + amt);
  }

  const items = Array.from(buckets.entries())
    .map(([name, valuePesewas]) => ({
      name,
      valuePesewas,
      value: fromPesewas(valuePesewas),
      pct: total > 0 ? (valuePesewas / total) * 100 : 0,
    }))
    .sort((a, b) => b.valuePesewas - a.valuePesewas);

  return { items, totalPesewas: total };
}

export function aggregateExpenseBreakdown(
  expenseRequests: readonly FinanceExpenseRequest[],
  range: FinanceDateRange,
  departmentFilter: string = 'All',
): {
  items: Array<{ label: string; valuePesewas: number; value: number }>;
  totalPesewas: number;
} {
  const buckets = new Map<string, number>();
  let total = 0;

  for (const exp of expenseRequests) {
    if (exp.status !== 'Paid') continue;
    const dt = exp.paidAt?.slice(0, 10) || exp.requestDate;
    if (!isDateInRange(dt, range.startDate, range.endDate)) continue;
    if (departmentFilter !== 'All' && (exp.departmentName ?? '') !== departmentFilter) continue;
    const amt = Math.round(exp.amountPesewas);
    if (amt <= 0) continue;
    total += amt;
    const key = exp.category || 'Other';
    buckets.set(key, (buckets.get(key) ?? 0) + amt);
  }

  const items = Array.from(buckets.entries())
    .map(([label, valuePesewas]) => ({ label, valuePesewas, value: fromPesewas(valuePesewas) }))
    .sort((a, b) => b.valuePesewas - a.valuePesewas);

  return { items, totalPesewas: total };
}

/** Robust CSV parser & validator for Data Migration */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      current.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      current.push(field.trim());
      if (current.some((c) => c.length > 0)) rows.push(current);
      current = [];
      field = '';
    } else {
      field += ch;
    }
  }
  current.push(field.trim());
  if (current.some((c) => c.length > 0)) rows.push(current);
  return rows;
}

export function validateMigrationCsv(
  csvText: string,
  existingReferences: ReadonlySet<string>,
): FinanceMigrationRow[] {
  const matrix = parseCsvRows(csvText);
  if (matrix.length < 2) return [];

  const header = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const col = (aliases: string[]): number =>
    header.findIndex((h) => aliases.some((a) => h.includes(a)));

  const dateIdx = col(['date']);
  const descIdx = col(['desc', 'title', 'note', 'memo']);
  const catIdx = col(['category', 'cat', 'account']);
  const typeIdx = col(['type', 'direction']);
  const amtIdx = col(['amount', 'total', 'value']);
  const methodIdx = col(['method', 'payment', 'channel']);
  const refIdx = col(['ref', 'receipt', 'voucher']);
  const deptIdx = col(['dept', 'department', 'ministry']);
  const fundIdx = col(['fund']);
  const partyIdx = col(['contributor', 'donor', 'payee', 'member', 'name']);

  const seenRefs = new Set<string>();
  const rows: FinanceMigrationRow[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const r = matrix[i];
    const errors: string[] = [];
    const date = (dateIdx >= 0 ? r[dateIdx] : '')?.trim() ?? '';
    const description = (descIdx >= 0 ? r[descIdx] : '')?.trim() ?? '';
    const category = (catIdx >= 0 ? r[catIdx] : '')?.trim() || 'Other Income';
    const rawType = ((typeIdx >= 0 ? r[typeIdx] : '') ?? '').trim().toLowerCase();
    const type: 'Income' | 'Expense' = rawType.startsWith('exp') || rawType === 'out' || rawType === 'debit'
      ? 'Expense'
      : 'Income';
    const amountRaw = (amtIdx >= 0 ? r[amtIdx] : '')?.trim() ?? '';
    const amountPesewas = toPesewas(amountRaw);
    const paymentMethod = (methodIdx >= 0 ? r[methodIdx] : '')?.trim() || 'Cash';
    const referenceNo = (refIdx >= 0 ? r[refIdx] : '')?.trim() ?? '';
    const departmentName = deptIdx >= 0 ? r[deptIdx]?.trim() || undefined : undefined;
    const fundName = fundIdx >= 0 ? r[fundIdx]?.trim() || undefined : undefined;
    const contributorOrPayee = partyIdx >= 0 ? r[partyIdx]?.trim() || undefined : undefined;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push('Invalid or missing date (use YYYY-MM-DD).');
    }
    if (!description) {
      errors.push('Missing description.');
    }
    if (!Number.isFinite(amountPesewas) || amountPesewas <= 0) {
      errors.push('Amount must be a positive number.');
    }

    const refKey = referenceNo.toLowerCase();
    const isDuplicate = Boolean(refKey && (existingReferences.has(refKey) || seenRefs.has(refKey)));
    if (refKey) seenRefs.add(refKey);
    if (isDuplicate) {
      errors.push(`Duplicate reference "${referenceNo}".`);
    }

    rows.push({
      rowIndex: i + 1,
      date,
      description,
      category,
      type,
      amountRaw,
      amountPesewas: Number.isFinite(amountPesewas) ? amountPesewas : 0,
      paymentMethod,
      referenceNo,
      departmentName,
      fundName,
      contributorOrPayee,
      errors,
      isDuplicate,
      selected: errors.length === 0 && !isDuplicate,
    });
  }

  return rows;
}

export function escapeCsvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  // Mitigate CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export function createEmptyFinanceSettings(): FinanceSettings {
  return {
    country: 'Ghana',
    currency: 'GHS',
    currencySymbol: 'GH₵',
    fiscalYearStartMonth: 1,
    timezone: 'Africa/Accra',
    churchLocationName: 'Mamprobi Circuit',
    dualApprovalThresholdPesewas: 100000, // GH₵ 1,000.00 default dual approval threshold
    requireDualApprovalForAllExpenses: true,
    autoPostIncomeToLedger: true,
    allowNegativeFundSpend: false,
    receiptPrefix: 'NZ-RCP',
    voucherPrefix: 'NZ-PV',
    themePreference: 'light',
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyFinanceWorkspace(
  callerRole = 'church_admin',
  schemaReady = true,
): FinanceWorkspaceData {
  return {
    settings: createEmptyFinanceSettings(),
    accounts: [],
    funds: [],
    bankAccounts: [],
    periods: [],
    journalEntries: [],
    incomeRecords: [],
    expenseRequests: [],
    budgets: [],
    bankMovements: [],
    reconciliations: [],
    receipts: [],
    staffAssignments: [],
    auditLogs: [],
    migrationBatches: [],
    counterparties: [],
    callerRole,
    callerFinanceRole: null,
    callerPermissions: [],
    schemaReady,
  };
}
