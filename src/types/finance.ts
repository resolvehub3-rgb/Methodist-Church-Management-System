export type FinanceNavSection =
  | 'dashboard'
  | 'income'
  | 'expenses'
  | 'ledger'
  | 'banking'
  | 'funds'
  | 'budgets'
  | 'approvals'
  | 'departments'
  | 'reports'
  | 'receipts'
  | 'audit'
  | 'migration'
  | 'intelligence'
  | 'settings';

export type FinanceThemePreference = 'light' | 'dark' | 'system';

export type FinanceRoleCode =
  | 'finance_manager'
  | 'accountant'
  | 'cashier'
  | 'treasurer'
  | 'auditor';

export type FinancePermission =
  | 'finance:view'
  | 'finance:income_create'
  | 'finance:income_post'
  | 'finance:expense_request'
  | 'finance:expense_approve_l1'
  | 'finance:expense_approve_final'
  | 'finance:expense_pay'
  | 'finance:ledger_view'
  | 'finance:ledger_post'
  | 'finance:ledger_reverse'
  | 'finance:period_manage'
  | 'finance:bank_manage'
  | 'finance:bank_reconcile'
  | 'finance:fund_manage'
  | 'finance:budget_manage'
  | 'finance:reports_export'
  | 'finance:receipt_issue'
  | 'finance:receipt_cancel'
  | 'finance:audit_view'
  | 'finance:migration_run'
  | 'finance:settings_manage'
  | 'finance:staff_manage';

export const FINANCE_ROLE_LABELS: Record<FinanceRoleCode, string> = {
  finance_manager: 'Finance Manager',
  accountant: 'Accountant',
  cashier: 'Cashier',
  treasurer: 'Treasurer',
  auditor: 'Auditor',
};

export const FINANCE_ROLE_DESCRIPTIONS: Record<FinanceRoleCode, string> = {
  finance_manager: 'Oversees church finance operations, L1 approvals, budgets, funds, reports, and data migration.',
  accountant: 'Manages Chart of Accounts, General Ledger, journal postings, reversals, reconciliations, and financial statements.',
  cashier: 'Records incoming tithes, offerings, donations, issues confirmed receipts, and prepares expense requests.',
  treasurer: 'Provides treasury oversight, executes approved payments, monitors bank/cash accounts, and approves final stage.',
  auditor: 'Strict read-only access to all financial records, ledgers, receipts, reports, and immutable audit trails.',
};

export const FINANCE_ROLE_PERMISSIONS: Record<FinanceRoleCode, FinancePermission[]> = {
  finance_manager: [
    'finance:view',
    'finance:income_create',
    'finance:income_post',
    'finance:expense_request',
    'finance:expense_approve_l1',
    'finance:ledger_view',
    'finance:bank_manage',
    'finance:bank_reconcile',
    'finance:fund_manage',
    'finance:budget_manage',
    'finance:reports_export',
    'finance:receipt_issue',
    'finance:receipt_cancel',
    'finance:audit_view',
    'finance:migration_run',
    'finance:settings_manage',
  ],
  accountant: [
    'finance:view',
    'finance:income_create',
    'finance:income_post',
    'finance:expense_request',
    'finance:ledger_view',
    'finance:ledger_post',
    'finance:ledger_reverse',
    'finance:period_manage',
    'finance:bank_manage',
    'finance:bank_reconcile',
    'finance:fund_manage',
    'finance:budget_manage',
    'finance:reports_export',
    'finance:receipt_issue',
    'finance:audit_view',
    'finance:migration_run',
  ],
  cashier: [
    'finance:view',
    'finance:income_create',
    'finance:expense_request',
    'finance:receipt_issue',
  ],
  treasurer: [
    'finance:view',
    'finance:expense_request',
    'finance:expense_approve_final',
    'finance:expense_pay',
    'finance:ledger_view',
    'finance:bank_manage',
    'finance:bank_reconcile',
    'finance:fund_manage',
    'finance:budget_manage',
    'finance:reports_export',
    'finance:audit_view',
  ],
  auditor: [
    'finance:view',
    'finance:ledger_view',
    'finance:reports_export',
    'finance:audit_view',
  ],
};

export const ALL_FINANCE_PERMISSIONS: FinancePermission[] = [
  'finance:view',
  'finance:income_create',
  'finance:income_post',
  'finance:expense_request',
  'finance:expense_approve_l1',
  'finance:expense_approve_final',
  'finance:expense_pay',
  'finance:ledger_view',
  'finance:ledger_post',
  'finance:ledger_reverse',
  'finance:period_manage',
  'finance:bank_manage',
  'finance:bank_reconcile',
  'finance:fund_manage',
  'finance:budget_manage',
  'finance:reports_export',
  'finance:receipt_issue',
  'finance:receipt_cancel',
  'finance:audit_view',
  'finance:migration_run',
  'finance:settings_manage',
  'finance:staff_manage',
];

export type FinanceAccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export type FinanceFundType =
  | 'General'
  | 'Restricted'
  | 'Designated'
  | 'Welfare'
  | 'Building'
  | 'Project';

export type FinanceBankAccountType = 'Cash' | 'Bank' | 'Mobile Money';

export type FinancePaymentMethod =
  | 'Cash'
  | 'Bank Transfer'
  | 'Mobile Money'
  | 'Cheque'
  | 'Card'
  | 'Other';

export type FinanceIncomeCategory =
  | 'Tithes'
  | 'Offerings'
  | 'Donations'
  | 'Pledges Received'
  | 'Welfare Contributions'
  | 'Fundraising'
  | 'Building Project'
  | 'Other Income';

export type FinanceExpenseCategory =
  | 'Departments'
  | 'Ministries'
  | 'Projects'
  | 'Administration'
  | 'Operations'
  | 'Maintenance'
  | 'Utilities'
  | 'Welfare & Benevolence'
  | 'Salaries & Allowances'
  | 'Events & Programs'
  | 'Transport & Logistics'
  | 'Other';

export type FinanceExpenseStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Manager Approved'
  | 'Approved'
  | 'Rejected'
  | 'Paid'
  | 'Cancelled';

export type FinanceJournalStatus = 'Draft' | 'Posted' | 'Reversed';

export type FinanceReceiptType = 'Internal' | 'Donor';
export type FinanceReceiptStatus = 'Issued' | 'Cancelled';

export type FinancePeriodPreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export interface FinanceDateRange {
  preset: FinancePeriodPreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
}

export interface FinanceAccount {
  id: string;
  code: string;
  name: string;
  accountType: FinanceAccountType;
  subType?: string;
  parentId?: string;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
  openingBalancePesewas: number;
  createdAt: string;
}

export interface FinanceFund {
  id: string;
  code: string;
  name: string;
  fundType: FinanceFundType;
  description?: string;
  isRestricted: boolean;
  targetAmountPesewas: number;
  linkedAccountId?: string;
  status: 'Active' | 'Closed';
  createdAt: string;
}

export interface FinanceBankAccount {
  id: string;
  accountName: string;
  accountType: FinanceBankAccountType;
  institutionName: string;
  accountNumberMasked: string;
  currency: string;
  providerCode?: 'manual' | 'mtn_momo' | 'telecel_cash' | 'at_money' | 'bank_api';
  providerConfigured: boolean;
  linkedGlAccountId?: string;
  openingBalancePesewas: number;
  isActive: boolean;
  createdAt: string;
}

export interface FinanceAccountingPeriod {
  id: string;
  year: number;
  month: number; // 1-12
  label: string;
  startDate: string;
  endDate: string;
  status: 'Open' | 'Closed';
  closedBy?: string;
  closedAt?: string;
}

export interface FinanceJournalLine {
  id: string;
  entryId: string;
  accountId: string;
  fundId?: string;
  departmentName?: string;
  description?: string;
  debitPesewas: number;
  creditPesewas: number;
}

export interface FinanceJournalEntry {
  id: string;
  entryNo: string;
  entryDate: string; // YYYY-MM-DD
  entryType: 'Income' | 'Expense' | 'Transfer' | 'Opening' | 'Adjustment' | 'Reversal' | 'Receivable' | 'Payable';
  description: string;
  referenceNo?: string;
  sourceEntityType?: string;
  sourceEntityId?: string;
  status: FinanceJournalStatus;
  reversedByEntryId?: string;
  reversalOfEntryId?: string;
  idempotencyKey?: string;
  postedBy?: string;
  postedAt?: string;
  createdBy: string;
  createdAt: string;
  lines: FinanceJournalLine[];
}

export interface FinanceIncomeRecord {
  id: string;
  referenceNo: string;
  receiptRef?: string;
  legacyDonationId?: string;
  memberId?: string;
  contributorName: string;
  isAnonymous: boolean;
  category: FinanceIncomeCategory;
  paymentMethod: FinancePaymentMethod;
  amountPesewas: number;
  currency: string;
  transactionDate: string; // YYYY-MM-DD
  fundId?: string;
  bankAccountId?: string;
  departmentName?: string;
  projectName?: string;
  notes?: string;
  status: 'Posted' | 'Draft' | 'Voided';
  journalEntryId?: string;
  createdBy: string;
  createdAt: string;
}

export interface FinanceExpenseRequest {
  id: string;
  referenceNo: string;
  title: string;
  description: string;
  category: FinanceExpenseCategory;
  payeeName: string;
  departmentName?: string;
  projectName?: string;
  fundId?: string;
  bankAccountId?: string;
  expenseAccountId?: string;
  paymentMethod: FinancePaymentMethod;
  amountPesewas: number;
  currency: string;
  requestDate: string; // YYYY-MM-DD
  dueDate?: string;
  status: FinanceExpenseStatus;
  version: number;
  requestedById: string;
  requestedByName: string;
  managerApprovedById?: string;
  managerApprovedByName?: string;
  managerApprovedAt?: string;
  finalApprovedById?: string;
  finalApprovedByName?: string;
  finalApprovedAt?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  paidByName?: string;
  paidAt?: string;
  paymentReference?: string;
  journalEntryId?: string;
  documentUrl?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceBudgetLine {
  id: string;
  budgetId: string;
  category: string;
  departmentName?: string;
  fundId?: string;
  accountId?: string;
  month?: number | null; // null means annual line
  allocatedPesewas: number;
  notes?: string;
}

export interface FinanceBudget {
  id: string;
  name: string;
  fiscalYear: number;
  scopeType: 'Annual' | 'Monthly' | 'Department' | 'Ministry' | 'Project';
  scopeName: string;
  status: 'Draft' | 'Approved' | 'Closed';
  version: number;
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  lines: FinanceBudgetLine[];
}

export interface FinanceBankMovement {
  id: string;
  bankAccountId: string;
  counterpartyAccountId?: string;
  movementDate: string; // YYYY-MM-DD
  movementType: 'Deposit' | 'Withdrawal' | 'Transfer Out' | 'Transfer In';
  amountPesewas: number;
  referenceNo: string;
  description: string;
  sourceEntityType?: string;
  sourceEntityId?: string;
  reconciled: boolean;
  reconciledAt?: string;
  reconciledBy?: string;
  createdAt: string;
}

export interface FinanceBankReconciliation {
  id: string;
  bankAccountId: string;
  statementDate: string;
  statementBalancePesewas: number;
  bookBalancePesewas: number;
  differencePesewas: number;
  status: 'Draft' | 'Completed';
  notes?: string;
  reconciledBy: string;
  reconciledAt: string;
}

export interface FinanceReceipt {
  id: string;
  receiptRef: string;
  receiptType: FinanceReceiptType;
  sourceType: 'Income' | 'Expense' | 'Donation' | 'Pledge';
  sourceId: string;
  payerOrPayeeName: string;
  isAnonymous: boolean;
  category: string;
  paymentMethod: FinancePaymentMethod;
  amountPesewas: number;
  currency: string;
  transactionDate: string;
  fundName?: string;
  departmentName?: string;
  status: FinanceReceiptStatus;
  reprintCount: number;
  lastReprintedAt?: string;
  cancelledReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  issuedBy: string;
  issuedAt: string;
}

export interface FinanceStaffAssignment {
  id: string;
  userId?: string;
  fullName: string;
  email: string;
  phone?: string;
  financeRole: FinanceRoleCode;
  customPermissions: FinancePermission[];
  status: 'Invited' | 'Active' | 'Suspended' | 'Revoked';
  invitedBy?: string;
  lastActiveAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceAuditLog {
  id: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  notes?: string;
  createdAt: string;
}

export interface FinanceMigrationRow {
  rowIndex: number;
  date: string;
  description: string;
  category: string;
  type: 'Income' | 'Expense';
  amountRaw: string;
  amountPesewas: number;
  paymentMethod: string;
  referenceNo: string;
  departmentName?: string;
  fundName?: string;
  contributorOrPayee?: string;
  errors: string[];
  isDuplicate: boolean;
  selected: boolean;
}

export interface FinanceMigrationBatch {
  id: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  importedRows: number;
  status: 'Validated' | 'Approved' | 'Rejected' | 'Imported';
  uploadedBy: string;
  approvedBy?: string;
  notes?: string;
  createdAt: string;
}

export interface FinanceSettings {
  country: string;
  currency: string;
  currencySymbol: string;
  fiscalYearStartMonth: number; // 1 = January
  timezone: string;
  churchLocationName: string;
  dualApprovalThresholdPesewas: number;
  requireDualApprovalForAllExpenses: boolean;
  autoPostIncomeToLedger: boolean;
  allowNegativeFundSpend: boolean;
  receiptPrefix: string;
  voucherPrefix: string;
  themePreference: FinanceThemePreference;
  updatedAt: string;
}

export interface FinanceCounterpartyEntry {
  id: string;
  entryType: 'Payable' | 'Receivable';
  counterpartyName: string;
  description: string;
  amountPesewas: number;
  paidPesewas: number;
  dueDate: string;
  status: 'Open' | 'Partial' | 'Settled';
  referenceNo: string;
  createdAt: string;
}

export interface FinanceWorkspaceData {
  settings: FinanceSettings;
  accounts: FinanceAccount[];
  funds: FinanceFund[];
  bankAccounts: FinanceBankAccount[];
  periods: FinanceAccountingPeriod[];
  journalEntries: FinanceJournalEntry[];
  incomeRecords: FinanceIncomeRecord[];
  expenseRequests: FinanceExpenseRequest[];
  budgets: FinanceBudget[];
  bankMovements: FinanceBankMovement[];
  reconciliations: FinanceBankReconciliation[];
  receipts: FinanceReceipt[];
  staffAssignments: FinanceStaffAssignment[];
  auditLogs: FinanceAuditLog[];
  migrationBatches: FinanceMigrationBatch[];
  counterparties: FinanceCounterpartyEntry[];
  callerRole: string;
  callerFinanceRole: FinanceRoleCode | null;
  callerPermissions: FinancePermission[];
  schemaReady: boolean;
}

export const FINANCE_INCOME_CATEGORIES: FinanceIncomeCategory[] = [
  'Tithes',
  'Offerings',
  'Donations',
  'Pledges Received',
  'Welfare Contributions',
  'Fundraising',
  'Building Project',
  'Other Income',
];

export const FINANCE_EXPENSE_CATEGORIES: FinanceExpenseCategory[] = [
  'Departments',
  'Ministries',
  'Projects',
  'Administration',
  'Operations',
  'Maintenance',
  'Utilities',
  'Welfare & Benevolence',
  'Salaries & Allowances',
  'Events & Programs',
  'Transport & Logistics',
  'Other',
];

export const FINANCE_PAYMENT_METHODS: FinancePaymentMethod[] = [
  'Cash',
  'Bank Transfer',
  'Mobile Money',
  'Cheque',
  'Card',
  'Other',
];

export function hasFinancePermission(
  permissions: readonly FinancePermission[],
  required: FinancePermission,
): boolean {
  return permissions.includes(required);
}

export const FINANCE_ONLY_ROLES: readonly string[] = [
  'finance_officer',
  'finance_manager',
  'accountant',
  'cashier',
  'treasurer',
  'auditor',
];

export function isFinanceOnlyRole(roleCode: string | null | undefined): boolean {
  return typeof roleCode === 'string' && FINANCE_ONLY_ROLES.includes(roleCode);
}

export function canAccessAdminPortal(roleCode: string | null | undefined): boolean {
  return roleCode === 'super_admin' || roleCode === 'church_admin';
}

export function resolveFinancePermissionsForUser(
  systemRole: string,
  financeRole?: FinanceRoleCode | null,
  customPermissions: readonly FinancePermission[] = [],
): FinancePermission[] {
  if (systemRole === 'super_admin' || systemRole === 'church_admin') {
    return [...ALL_FINANCE_PERMISSIONS];
  }
  const base = new Set<FinancePermission>(
    financeRole ? FINANCE_ROLE_PERMISSIONS[financeRole] ?? [] : [],
  );
  if (!financeRole && systemRole === 'finance_officer') {
    for (const p of FINANCE_ROLE_PERMISSIONS.finance_manager) base.add(p);
  }
  for (const p of customPermissions) base.add(p);
  return Array.from(base);
}
