import type {
  FinanceAccount,
  FinanceBankAccount,
  FinanceBudget,
  FinanceCounterpartyEntry,
  FinanceExpenseRequest,
  FinanceFund,
  FinanceIncomeCategory,
  FinanceJournalEntry,
  FinanceMigrationRow,
  FinancePaymentMethod,
  FinancePermission,
  FinanceReceiptType,
  FinanceRoleCode,
  FinanceSettings,
  FinanceThemePreference,
  FinanceWorkspaceData,
} from '../types/finance';
import { isSupabaseConfigured } from './supabase';
import * as sbFin from './financeSupabaseAdapter';
import { getSupabaseAccessToken } from './supabaseAdapter';

async function finRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (isSupabaseConfigured) {
    const token = await getSupabaseAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Finance request failed (${res.status})`);
  }
  return data as T;
}

export const financeApi = {
  getWorkspace: (): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.loadFinanceWorkspaceFromSupabase()
      : finRequest<FinanceWorkspaceData>('/api/finance/workspace'),

  initializeStructure: (): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.initializeFinanceStructure()
      : finRequest<FinanceWorkspaceData>('/api/finance/initialize', { method: 'POST' }),

  saveThemePreference: (theme: FinanceThemePreference): Promise<void> =>
    isSupabaseConfigured
      ? sbFin.saveFinanceThemePreference(theme)
      : finRequest<void>('/api/finance/preferences/theme', {
          method: 'PATCH',
          body: JSON.stringify({ theme }),
        }),

  createIncome: (input: {
    contributorName: string;
    isAnonymous: boolean;
    memberId?: string;
    category: FinanceIncomeCategory;
    paymentMethod: FinancePaymentMethod;
    amount: number;
    transactionDate: string;
    fundId?: string;
    bankAccountId?: string;
    departmentName?: string;
    projectName?: string;
    notes?: string;
    issueReceipt?: boolean;
    receiptType?: FinanceReceiptType;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceIncome(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/income', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  createExpenseRequest: (input: {
    title: string;
    description: string;
    category: FinanceExpenseRequest['category'];
    payeeName: string;
    departmentName?: string;
    projectName?: string;
    fundId?: string;
    bankAccountId?: string;
    paymentMethod: FinancePaymentMethod;
    amount: number;
    requestDate: string;
    dueDate?: string;
    submitNow: boolean;
    notes?: string;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceExpenseRequest(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/expenses', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  transitionExpense: (
    expenseId: string,
    action: 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel',
    options?: { reason?: string; paymentReference?: string; bankAccountId?: string; paymentDate?: string },
  ): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.transitionFinanceExpense(expenseId, action, options)
      : finRequest<FinanceWorkspaceData>(`/api/finance/expenses/${expenseId}/${action}`, {
          method: 'POST',
          body: JSON.stringify(options ?? {}),
        }),

  createJournalEntry: (input: {
    entryDate: string;
    entryType: FinanceJournalEntry['entryType'];
    description: string;
    referenceNo?: string;
    lines: Array<{ accountId: string; fundId?: string; departmentName?: string; description?: string; debit: number; credit: number }>;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceJournalEntry(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/journals', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  reverseJournalEntry: (entryId: string, reason: string): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.reverseFinanceJournalEntry(entryId, reason)
      : finRequest<FinanceWorkspaceData>(`/api/finance/journals/${entryId}/reverse`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),

  createAccount: (input: {
    code: string;
    name: string;
    accountType: FinanceAccount['accountType'];
    subType?: string;
    description?: string;
    openingBalance?: number;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceAccount(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/accounts', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  togglePeriod: (periodId: string, status: 'Open' | 'Closed'): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.toggleFinancePeriod(periodId, status)
      : finRequest<FinanceWorkspaceData>(`/api/finance/periods/${periodId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),

  createFund: (input: {
    code: string;
    name: string;
    fundType: FinanceFund['fundType'];
    isRestricted: boolean;
    targetAmount?: number;
    description?: string;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceFund(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/funds', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  createBankAccount: (input: {
    accountName: string;
    accountType: FinanceBankAccount['accountType'];
    institutionName: string;
    accountNumberMasked: string;
    providerCode?: FinanceBankAccount['providerCode'];
    openingBalance?: number;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceBankAccount(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/bank-accounts', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  recordBankMovement: (input: {
    bankAccountId: string;
    counterpartyAccountId?: string;
    movementType: 'Deposit' | 'Withdrawal' | 'Transfer';
    amount: number;
    movementDate: string;
    description: string;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.recordBankMovement(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/bank-movements', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  completeReconciliation: (input: {
    bankAccountId: string;
    statementDate: string;
    statementBalance: number;
    bookBalancePesewas: number;
    notes?: string;
    reconciledMovementIds: string[];
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.completeBankReconciliation(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/reconciliations', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  createBudget: (input: {
    name: string;
    fiscalYear: number;
    scopeType: FinanceBudget['scopeType'];
    scopeName: string;
    notes?: string;
    lines: Array<{ category: string; departmentName?: string; month?: number | null; allocated: number }>;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createFinanceBudget(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/budgets', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  reprintReceipt: (receiptId: string): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.reprintFinanceReceipt(receiptId)
      : finRequest<FinanceWorkspaceData>(`/api/finance/receipts/${receiptId}/reprint`, { method: 'POST' }),

  cancelReceipt: (receiptId: string, reason: string): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.cancelFinanceReceipt(receiptId, reason)
      : finRequest<FinanceWorkspaceData>(`/api/finance/receipts/${receiptId}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),

  createCounterparty: (input: {
    entryType: FinanceCounterpartyEntry['entryType'];
    counterpartyName: string;
    description: string;
    amount: number;
    dueDate: string;
  }): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.createCounterpartyEntry(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/counterparties', {
          method: 'POST',
          body: JSON.stringify(input),
        }),

  settleCounterparty: (id: string, amount: number): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.settleCounterpartyEntry(id, amount)
      : finRequest<FinanceWorkspaceData>(`/api/finance/counterparties/${id}/settle`, {
          method: 'POST',
          body: JSON.stringify({ amount }),
        }),

  manageStaff: (
    action: 'invite' | 'update' | 'suspend' | 'reactivate' | 'revoke',
    payload: { id?: string; fullName?: string; email?: string; phone?: string; financeRole?: FinanceRoleCode; customPermissions?: FinancePermission[] },
  ): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.manageFinanceStaff(action, payload)
      : finRequest<FinanceWorkspaceData>('/api/finance/staff', {
          method: 'POST',
          body: JSON.stringify({ action, ...payload }),
        }),

  updateSettings: (input: Partial<FinanceSettings>): Promise<FinanceWorkspaceData> =>
    isSupabaseConfigured
      ? sbFin.updateFinanceSettings(input)
      : finRequest<FinanceWorkspaceData>('/api/finance/settings', {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),

  importMigrationBatch: (
    fileName: string,
    rows: FinanceMigrationRow[],
    notes?: string,
  ): Promise<{ importedCount: number; data: FinanceWorkspaceData }> =>
    isSupabaseConfigured
      ? sbFin.importMigrationBatchToSupabase(fileName, rows, notes)
      : finRequest<{ importedCount: number; data: FinanceWorkspaceData }>('/api/finance/migration/import', {
          method: 'POST',
          body: JSON.stringify({ fileName, rows, notes }),
        }),
};
