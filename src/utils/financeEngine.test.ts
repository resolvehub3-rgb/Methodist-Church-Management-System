import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateExpenseBreakdown,
  aggregateIncomeSourcesDistribution,
  aggregateIncomeVsExpensesSeries,
  aggregateMonthlyIncomeSeries,
  buildCsvContent,
  buildReversalLines,
  canFundCoverExpense,
  computeBudgetUtilization,
  computeFinanceDashboardKPIs,
  computeTrialBalance,
  createEmptyFinanceWorkspace,
  evaluateExpenseApprovalAction,
  formatGHS,
  getDateRangeForPreset,
  toPesewas,
  validateJournalLines,
  validateMigrationCsv,
} from './financeEngine';
import {
  canAccessAdminPortal,
  isFinanceOnlyRole,
  type FinanceAccount,
  type FinanceExpenseRequest,
  type FinanceFund,
  type FinanceIncomeRecord,
  type FinanceJournalEntry,
} from '../types/finance';

test('exact integer pesewas conversion prevents floating-point drift', () => {
  assert.equal(toPesewas('100.10'), 10010);
  assert.equal(toPesewas('GH₵ 1,250.75'), 125075);
  assert.equal(toPesewas(0.1) + toPesewas(0.2), 30);
  assert.equal(formatGHS(125075), 'GH₵ 1,250.75');
  assert.equal(formatGHS(-50000), '-GH₵ 500.00');
  assert.equal(formatGHS(1250000, { compact: true }), 'GH₵ 12.5K');
});

test('double-entry journal validation rejects unbalanced and invalid lines', () => {
  const valid = validateJournalLines([
    { accountId: 'cash', debitPesewas: 50000, creditPesewas: 0 },
    { accountId: 'tithe', debitPesewas: 0, creditPesewas: 50000 },
  ]);
  assert.equal(valid.valid, true);
  assert.equal(valid.totalDebitPesewas, 50000);

  const unbalanced = validateJournalLines([
    { accountId: 'cash', debitPesewas: 50000, creditPesewas: 0 },
    { accountId: 'tithe', debitPesewas: 0, creditPesewas: 49900 },
  ]);
  assert.equal(unbalanced.valid, false);

  const bothSides = validateJournalLines([
    { accountId: 'cash', debitPesewas: 100, creditPesewas: 100 },
    { accountId: 'tithe', debitPesewas: 0, creditPesewas: 100 },
  ]);
  assert.equal(bothSides.valid, false);
});

test('reversal lines swap debits and credits cleanly', () => {
  const reversed = buildReversalLines([
    { id: 'l1', entryId: 'j1', accountId: 'cash', debitPesewas: 25000, creditPesewas: 0, description: 'Tithe' },
    { id: 'l2', entryId: 'j1', accountId: 'income', debitPesewas: 0, creditPesewas: 25000, description: 'Tithe' },
  ]);
  assert.equal(reversed[0].creditPesewas, 25000);
  assert.equal(reversed[1].debitPesewas, 25000);
  assert.equal(validateJournalLines(reversed).valid, true);
});

test('restricted fund blocks unrelated expenses and insufficient balances', () => {
  const welfareFund: FinanceFund = {
    id: 'f-welfare',
    code: 'F-WEL',
    name: 'Welfare Fund',
    fundType: 'Welfare',
    isRestricted: true,
    targetAmountPesewas: 0,
    status: 'Active',
    createdAt: '2027-01-01',
  };
  const blocked = canFundCoverExpense(welfareFund, 'Transport & Logistics', 10000, 500000, false);
  assert.equal(blocked.allowed, false);

  const allowed = canFundCoverExpense(welfareFund, 'Welfare & Benevolence', 10000, 500000, false);
  assert.equal(allowed.allowed, true);

  const insufficient = canFundCoverExpense(welfareFund, 'Welfare & Benevolence', 600000, 500000, false);
  assert.equal(insufficient.allowed, false);
});

test('dual approval enforces separation of duties and payment step', () => {
  const settings = {
    dualApprovalThresholdPesewas: 100000,
    requireDualApprovalForAllExpenses: true,
  };
  const baseExpense: FinanceExpenseRequest = {
    id: 'exp-1',
    referenceNo: 'NZ-PV-1',
    title: 'Sound repair',
    description: 'Microphone replacement',
    category: 'Maintenance',
    payeeName: 'Vendor A',
    paymentMethod: 'Bank Transfer',
    amountPesewas: 150000,
    currency: 'GHS',
    requestDate: '2027-01-01',
    status: 'Pending Approval',
    version: 1,
    requestedById: 'user-a',
    requestedByName: 'Cashier',
    createdAt: '2027-01-01',
    updatedAt: '2027-01-01',
  };

  // Self-approval blocked
  assert.equal(evaluateExpenseApprovalAction(baseExpense, 'user-a', 'approve_l1', settings).allowed, false);
  // Cannot pay before approval
  assert.equal(evaluateExpenseApprovalAction(baseExpense, 'user-c', 'pay', settings).allowed, false);

  const l1 = evaluateExpenseApprovalAction(baseExpense, 'user-b', 'approve_l1', settings);
  assert.equal(l1.allowed, true);
  assert.equal(l1.nextStatus, 'Manager Approved');

  const managerApproved: FinanceExpenseRequest = { ...baseExpense, status: 'Manager Approved', managerApprovedById: 'user-b' };
  // Same approver cannot give final approval
  assert.equal(evaluateExpenseApprovalAction(managerApproved, 'user-b', 'approve_final', settings).allowed, false);

  const final = evaluateExpenseApprovalAction(managerApproved, 'user-c', 'approve_final', settings);
  assert.equal(final.allowed, true);
  assert.equal(final.nextStatus, 'Approved');

  const approved: FinanceExpenseRequest = { ...managerApproved, status: 'Approved', finalApprovedById: 'user-c' };
  const pay = evaluateExpenseApprovalAction(approved, 'user-c', 'pay', settings);
  assert.equal(pay.allowed, true);
  assert.equal(pay.nextStatus, 'Paid');
});

test('trial balance balances exactly for posted journals', () => {
  const accounts: FinanceAccount[] = [
    { id: '1010', code: '1010', name: 'Cash on Hand', accountType: 'Asset', isSystem: true, isActive: true, openingBalancePesewas: 0, createdAt: '' },
    { id: '4010', code: '4010', name: 'Tithes Income', accountType: 'Income', isSystem: true, isActive: true, openingBalancePesewas: 0, createdAt: '' },
    { id: '5010', code: '5010', name: 'Utilities Expense', accountType: 'Expense', isSystem: true, isActive: true, openingBalancePesewas: 0, createdAt: '' },
  ];
  const entries: FinanceJournalEntry[] = [
    {
      id: 'j1',
      entryNo: 'JE-1',
      entryDate: '2027-01-05',
      entryType: 'Income',
      description: 'Tithes',
      status: 'Posted',
      createdBy: 'u1',
      createdAt: '',
      lines: [
        { id: 'l1', entryId: 'j1', accountId: '1010', debitPesewas: 100000, creditPesewas: 0 },
        { id: 'l2', entryId: 'j1', accountId: '4010', debitPesewas: 0, creditPesewas: 100000 },
      ],
    },
    {
      id: 'j2',
      entryNo: 'JE-2',
      entryDate: '2027-01-08',
      entryType: 'Expense',
      description: 'Electricity',
      status: 'Posted',
      createdBy: 'u1',
      createdAt: '',
      lines: [
        { id: 'l3', entryId: 'j2', accountId: '5010', debitPesewas: 25000, creditPesewas: 0 },
        { id: 'l4', entryId: 'j2', accountId: '1010', debitPesewas: 0, creditPesewas: 25000 },
      ],
    },
  ];
  const tb = computeTrialBalance(accounts, entries);
  assert.equal(tb.balanced, true);
  assert.equal(tb.totalDebitPesewas, 100000);
  assert.equal(tb.totalCreditPesewas, 100000);
});

test('dashboard KPIs and ECharts aggregations remain strictly zero on empty data', () => {
  const empty = createEmptyFinanceWorkspace('church_admin', true);
  const range = getDateRangeForPreset('this_month', '2027-01-15');
  const kpis = computeFinanceDashboardKPIs(empty, range, []);
  assert.equal(kpis.totalIncomePesewas, 0);
  assert.equal(kpis.totalExpensesPesewas, 0);
  assert.equal(kpis.netPositionPesewas, 0);
  assert.equal(kpis.pendingApprovalsCount, 0);
  assert.equal(kpis.budgetUtilizationPct, 0);

  assert.equal(aggregateMonthlyIncomeSeries([], 2027).hasData, false);
  assert.equal(aggregateIncomeVsExpensesSeries([], [], 2027).hasData, false);
  assert.equal(aggregateIncomeSourcesDistribution([], range).totalPesewas, 0);
  assert.equal(aggregateExpenseBreakdown([], range).totalPesewas, 0);
});

test('aggregations exclude draft/unpaid items and calculate real shares', () => {
  const income: FinanceIncomeRecord[] = [
    { id: '1', referenceNo: 'R1', contributorName: 'Member A', isAnonymous: false, category: 'Tithes', paymentMethod: 'Cash', amountPesewas: 70000, currency: 'GHS', transactionDate: '2027-01-05', status: 'Posted', createdBy: 'u1', createdAt: '' },
    { id: '2', referenceNo: 'R2', contributorName: 'Member B', isAnonymous: false, category: 'Offerings', paymentMethod: 'Mobile Money', amountPesewas: 30000, currency: 'GHS', transactionDate: '2027-01-05', status: 'Posted', createdBy: 'u1', createdAt: '' },
    { id: '3', referenceNo: 'R3', contributorName: 'Draft', isAnonymous: false, category: 'Donations', paymentMethod: 'Cash', amountPesewas: 999999, currency: 'GHS', transactionDate: '2027-01-05', status: 'Draft', createdBy: 'u1', createdAt: '' },
  ];
  const range = getDateRangeForPreset('this_month', '2027-01-15');
  const dist = aggregateIncomeSourcesDistribution(income, range);
  assert.equal(dist.totalPesewas, 100000);
  assert.equal(dist.items[0].name, 'Tithes');
  assert.equal(dist.items[0].pct, 70);
  assert.equal(dist.items[1].pct, 30);

  const budgetRes = computeBudgetUtilization(
    [{
      id: 'b1', name: '2027 Ops', fiscalYear: 2027, scopeType: 'Annual', scopeName: 'Church', status: 'Approved', version: 1, createdAt: '', updatedAt: '',
      lines: [{ id: 'bl1', budgetId: 'b1', category: 'Utilities', allocatedPesewas: 100000 }],
    }],
    [{
      id: 'e1', referenceNo: 'P1', title: 'ECG', description: '', category: 'Utilities', payeeName: 'ECG', paymentMethod: 'Bank Transfer',
      amountPesewas: 85000, currency: 'GHS', requestDate: '2027-01-03', paidAt: '2027-01-04T10:00:00Z', status: 'Paid', version: 1, requestedById: 'u1', requestedByName: 'A', createdAt: '', updatedAt: '',
    }],
    2027,
  );
  assert.equal(budgetRes.items[0].status, 'Approaching Limit');
  assert.equal(budgetRes.overallUtilizationPct, 85);
});

test('CSV migration validator catches bad dates, amounts, and duplicate references', () => {
  const csv = [
    'Date,Description,Category,Type,Amount,Method,Reference',
    '2027-01-02,Sunday Tithe,Tithes,Income,500.50,Cash,REF-001',
    'invalid-date,Bad Row,Utilities,Expense,-20,Cash,REF-002',
    '2027-01-03,Dup Row,Offerings,Income,100,Cash,REF-001',
  ].join('\n');
  const rows = validateMigrationCsv(csv, new Set(['existing-ref']));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].errors.length, 0);
  assert.equal(rows[0].amountPesewas, 50050);
  assert.ok(rows[1].errors.length >= 2);
  assert.equal(rows[2].isDuplicate, true);

  // Formula injection neutralized on CSV export
  const out = buildCsvContent(['Note'], [['=SUM(A1:A2)']]);
  assert.ok(out.includes("'=SUM(A1:A2)"));
});

test('finance-only roles are strictly isolated to the Finance Portal', () => {
  const financeRoles = [
    'finance_officer',
    'finance_manager',
    'accountant',
    'cashier',
    'treasurer',
    'auditor',
  ];
  for (const role of financeRoles) {
    assert.equal(isFinanceOnlyRole(role), true, `${role} should be finance-only`);
    assert.equal(canAccessAdminPortal(role), false, `${role} must not access admin portal`);
  }

  assert.equal(isFinanceOnlyRole('super_admin'), false);
  assert.equal(canAccessAdminPortal('super_admin'), true);
  assert.equal(isFinanceOnlyRole('church_admin'), false);
  assert.equal(canAccessAdminPortal('church_admin'), true);

  assert.equal(isFinanceOnlyRole('pastor'), false);
  assert.equal(canAccessAdminPortal('pastor'), false);
  assert.equal(isFinanceOnlyRole(undefined), false);
});
