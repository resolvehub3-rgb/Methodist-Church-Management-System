import {
  resolveFinancePermissionsForUser,
  type FinanceAccount,
  type FinanceAccountingPeriod,
  type FinanceAuditLog,
  type FinanceBankAccount,
  type FinanceBankMovement,
  type FinanceBankReconciliation,
  type FinanceBudget,
  type FinanceCounterpartyEntry,
  type FinanceExpenseRequest,
  type FinanceFund,
  type FinanceIncomeCategory,
  type FinanceIncomeRecord,
  type FinanceJournalEntry,
  type FinanceJournalLine,
  type FinanceMigrationBatch,
  type FinanceMigrationRow,
  type FinancePaymentMethod,
  type FinancePermission,
  type FinanceReceipt,
  type FinanceReceiptType,
  type FinanceRoleCode,
  type FinanceSettings,
  type FinanceStaffAssignment,
  type FinanceThemePreference,
  type FinanceWorkspaceData,
} from '../types/finance';
import {
  canFundCoverExpense,
  computeFundBalances,
  createEmptyFinanceSettings,
  createEmptyFinanceWorkspace,
  evaluateExpenseApprovalAction,
  getAccraToday,
  isPeriodOpenForDate,
  pad2,
  toPesewas,
  validateJournalLines,
} from '../utils/financeEngine';
import { DEFAULT_COA_TEMPLATE, DEFAULT_FUND_TEMPLATE } from '../utils/financeTemplates';
import { supabase } from './supabase';

export { DEFAULT_COA_TEMPLATE, DEFAULT_FUND_TEMPLATE };

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST202' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

function makeRef(prefix: string): string {
  const yr = new Date().getFullYear();
  const rnd = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${yr}-${rnd}`;
}

interface FinanceCtx {
  userId: string;
  churchId: string;
  fullName: string;
  email: string;
  systemRole: string;
  financeRole: FinanceRoleCode | null;
  permissions: FinancePermission[];
}

function requireClient() {
  if (!supabase) throw new Error('Supabase client is not configured.');
  return supabase;
}

async function getFinanceContext(): Promise<FinanceCtx> {
  const sb = requireClient();
  const { data: sessionData } = await sb.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) throw new Error('Please sign in to access the Finance Portal.');

  const { data: profile, error: profErr } = await sb
    .from('profiles')
    .select('id, church_id, full_name, email, role_code, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (profErr || !profile || !profile.church_id) {
    throw new Error('Active church profile is required for the Finance Portal.');
  }
  if (!profile.is_active) {
    throw new Error('Your account is currently suspended.');
  }

  let financeRole: FinanceRoleCode | null = null;
  let customPerms: FinancePermission[] = [];

  if (['finance_manager', 'accountant', 'cashier', 'treasurer', 'auditor'].includes(profile.role_code)) {
    financeRole = profile.role_code as FinanceRoleCode;
  } else {
    const assignmentRes = await sb
      .from('finance_role_assignments')
      .select('finance_role, custom_permissions, status')
      .eq('church_id', profile.church_id)
      .or(`user_id.eq.${user.id},email.ilike.${profile.email}`)
      .eq('status', 'Active')
      .maybeSingle();

    if (!assignmentRes.error && assignmentRes.data) {
      financeRole = assignmentRes.data.finance_role as FinanceRoleCode;
      customPerms = Array.isArray(assignmentRes.data.custom_permissions)
        ? (assignmentRes.data.custom_permissions as FinancePermission[])
        : [];
    }
  }

  const permissions = resolveFinancePermissionsForUser(profile.role_code, financeRole, customPerms);
  return {
    userId: user.id,
    churchId: profile.church_id,
    fullName: profile.full_name || user.email?.split('@')[0] || 'Finance Staff',
    email: profile.email || user.email || '',
    systemRole: profile.role_code,
    financeRole,
    permissions,
  };
}

function assertPerm(ctx: FinanceCtx, perm: FinancePermission, actionLabel: string): void {
  if (!ctx.permissions.includes(perm)) {
    throw new Error(`Permission denied: you do not have access to ${actionLabel}.`);
  }
}

async function appendFinanceAudit(
  ctx: FinanceCtx,
  action: string,
  entityType: string,
  entityId: string | undefined,
  notes: string,
  previousState?: Record<string, unknown> | null,
  newState?: Record<string, unknown> | null,
): Promise<void> {
  const sb = requireClient();
  await sb.from('finance_audit_logs').insert({
    church_id: ctx.churchId,
    actor_id: ctx.userId,
    actor_name: ctx.fullName,
    actor_role: ctx.financeRole || ctx.systemRole,
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    previous_state: previousState ?? null,
    new_state: newState ?? null,
    notes,
  });
}

function mapIncomeAccountCode(category: FinanceIncomeCategory): string {
  switch (category) {
    case 'Tithes': return '4010';
    case 'Offerings': return '4020';
    case 'Donations': return '4030';
    case 'Pledges Received': return '4040';
    case 'Welfare Contributions': return '4050';
    case 'Fundraising': return '4060';
    case 'Building Project': return '4070';
    default: return '4090';
  }
}

function mapExpenseAccountCode(category: string): string {
  const c = category.toLowerCase();
  if (c.includes('department')) return '5010';
  if (c.includes('ministr')) return '5020';
  if (c.includes('project')) return '5030';
  if (c.includes('admin')) return '5040';
  if (c.includes('utilit')) return '5050';
  if (c.includes('maint')) return '5060';
  if (c.includes('welfare')) return '5070';
  if (c.includes('salar')) return '5080';
  if (c.includes('transport')) return '5090';
  return '5190';
}

function mapPaymentAssetCode(method: FinancePaymentMethod): string {
  if (method === 'Cash') return '1010';
  if (method === 'Mobile Money') return '1120';
  return '1110';
}

export async function loadFinanceWorkspaceFromSupabase(): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  let ctx: FinanceCtx;
  try {
    ctx = await getFinanceContext();
  } catch (err) {
    const empty = createEmptyFinanceWorkspace('viewer', false);
    if (err instanceof Error && err.message.includes('sign in')) throw err;
    return empty;
  }

  const [
    settingsRes,
    prefRes,
    accountsRes,
    fundsRes,
    banksRes,
    periodsRes,
    journalsRes,
    linesRes,
    incomeRes,
    expensesRes,
    budgetsRes,
    budgetLinesRes,
    movementsRes,
    reconsRes,
    receiptsRes,
    staffRes,
    auditRes,
    migrationsRes,
    counterpartiesRes,
  ] = await Promise.all([
    sb.from('finance_settings').select('*').eq('church_id', ctx.churchId).maybeSingle(),
    sb.from('finance_user_preferences').select('theme_preference').eq('user_id', ctx.userId).maybeSingle(),
    sb.from('finance_accounts').select('*').eq('church_id', ctx.churchId).order('code', { ascending: true }),
    sb.from('finance_funds').select('*').eq('church_id', ctx.churchId).order('code', { ascending: true }),
    sb.from('finance_bank_accounts').select('*').eq('church_id', ctx.churchId).order('created_at', { ascending: true }),
    sb.from('finance_accounting_periods').select('*').eq('church_id', ctx.churchId).order('year', { ascending: false }).order('month', { ascending: true }),
    sb.from('finance_journal_entries').select('*').eq('church_id', ctx.churchId).order('entry_date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('finance_journal_lines').select('*').eq('church_id', ctx.churchId),
    sb.from('finance_income_records').select('*').eq('church_id', ctx.churchId).order('transaction_date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('finance_expense_requests').select('*').eq('church_id', ctx.churchId).order('request_date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('finance_budgets').select('*').eq('church_id', ctx.churchId).order('fiscal_year', { ascending: false }),
    sb.from('finance_budget_lines').select('*').eq('church_id', ctx.churchId),
    sb.from('finance_bank_movements').select('*').eq('church_id', ctx.churchId).order('movement_date', { ascending: false }),
    sb.from('finance_bank_reconciliations').select('*').eq('church_id', ctx.churchId).order('statement_date', { ascending: false }),
    sb.from('finance_receipts').select('*').eq('church_id', ctx.churchId).order('issued_at', { ascending: false }),
    sb.from('finance_role_assignments').select('*').eq('church_id', ctx.churchId).order('created_at', { ascending: false }),
    sb.from('finance_audit_logs').select('*').eq('church_id', ctx.churchId).order('created_at', { ascending: false }).limit(250),
    sb.from('finance_migration_batches').select('*').eq('church_id', ctx.churchId).order('created_at', { ascending: false }),
    sb.from('finance_counterparties').select('*').eq('church_id', ctx.churchId).order('due_date', { ascending: true }),
  ]);

  if (
    isMissingSchemaError(settingsRes.error) ||
    isMissingSchemaError(accountsRes.error) ||
    isMissingSchemaError(incomeRes.error)
  ) {
    const empty = createEmptyFinanceWorkspace(ctx.systemRole, false);
    empty.callerFinanceRole = ctx.financeRole;
    empty.callerPermissions = ctx.permissions;
    return empty;
  }

  const baseSettings = createEmptyFinanceSettings();
  const s = settingsRes.data;
  const settings: FinanceSettings = {
    country: s?.country || baseSettings.country,
    currency: s?.currency || baseSettings.currency,
    currencySymbol: s?.currency_symbol || baseSettings.currencySymbol,
    fiscalYearStartMonth: Number(s?.fiscal_year_start_month ?? 1),
    timezone: s?.timezone || baseSettings.timezone,
    churchLocationName: s?.church_location_name || baseSettings.churchLocationName,
    dualApprovalThresholdPesewas: Number(s?.dual_approval_threshold_pesewas ?? 100000),
    requireDualApprovalForAllExpenses: Boolean(s?.require_dual_approval_for_all_expenses ?? true),
    autoPostIncomeToLedger: Boolean(s?.auto_post_income_to_ledger ?? true),
    allowNegativeFundSpend: Boolean(s?.allow_negative_fund_spend ?? false),
    receiptPrefix: s?.receipt_prefix || 'NZ-RCP',
    voucherPrefix: s?.voucher_prefix || 'NZ-PV',
    themePreference: (prefRes.data?.theme_preference as FinanceThemePreference) || 'light',
    updatedAt: s?.updated_at || baseSettings.updatedAt,
  };

  const linesByEntry = new Map<string, FinanceJournalLine[]>();
  for (const l of linesRes.data ?? []) {
    const arr = linesByEntry.get(l.entry_id) ?? [];
    arr.push({
      id: l.id,
      entryId: l.entry_id,
      accountId: l.account_id,
      fundId: l.fund_id || undefined,
      departmentName: l.department_name || undefined,
      description: l.description || undefined,
      debitPesewas: Number(l.debit_pesewas ?? 0),
      creditPesewas: Number(l.credit_pesewas ?? 0),
    });
    linesByEntry.set(l.entry_id, arr);
  }

  const budgetLinesByBudget = new Map<string, FinanceBudget['lines']>();
  for (const bl of budgetLinesRes.data ?? []) {
    const arr = budgetLinesByBudget.get(bl.budget_id) ?? [];
    arr.push({
      id: bl.id,
      budgetId: bl.budget_id,
      category: bl.category,
      departmentName: bl.department_name || undefined,
      fundId: bl.fund_id || undefined,
      accountId: bl.account_id || undefined,
      month: bl.month ?? null,
      allocatedPesewas: Number(bl.allocated_pesewas ?? 0),
      notes: bl.notes || undefined,
    });
    budgetLinesByBudget.set(bl.budget_id, arr);
  }

  return {
    settings,
    accounts: (accountsRes.data ?? []).map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      accountType: a.account_type,
      subType: a.sub_type || undefined,
      parentId: a.parent_id || undefined,
      description: a.description || undefined,
      isSystem: Boolean(a.is_system),
      isActive: Boolean(a.is_active),
      openingBalancePesewas: Number(a.opening_balance_pesewas ?? 0),
      createdAt: a.created_at,
    })),
    funds: (fundsRes.data ?? []).map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      fundType: f.fund_type,
      description: f.description || undefined,
      isRestricted: Boolean(f.is_restricted),
      targetAmountPesewas: Number(f.target_amount_pesewas ?? 0),
      linkedAccountId: f.linked_account_id || undefined,
      status: f.status,
      createdAt: f.created_at,
    })),
    bankAccounts: (banksRes.data ?? []).map((b) => ({
      id: b.id,
      accountName: b.account_name,
      accountType: b.account_type,
      institutionName: b.institution_name || 'Main Church',
      accountNumberMasked: b.account_number_masked || '',
      currency: b.currency || 'GHS',
      providerCode: b.provider_code || 'manual',
      providerConfigured: Boolean(b.provider_configured),
      linkedGlAccountId: b.linked_gl_account_id || undefined,
      openingBalancePesewas: Number(b.opening_balance_pesewas ?? 0),
      isActive: Boolean(b.is_active),
      createdAt: b.created_at,
    })),
    periods: (periodsRes.data ?? []).map((p) => ({
      id: p.id,
      year: Number(p.year),
      month: Number(p.month),
      label: p.label,
      startDate: p.start_date,
      endDate: p.end_date,
      status: p.status,
      closedBy: p.closed_by || undefined,
      closedAt: p.closed_at || undefined,
    })),
    journalEntries: (journalsRes.data ?? []).map((j) => ({
      id: j.id,
      entryNo: j.entry_no,
      entryDate: j.entry_date,
      entryType: j.entry_type,
      description: j.description,
      referenceNo: j.reference_no || undefined,
      sourceEntityType: j.source_entity_type || undefined,
      sourceEntityId: j.source_entity_id || undefined,
      status: j.status,
      reversedByEntryId: j.reversed_by_entry_id || undefined,
      reversalOfEntryId: j.reversal_of_entry_id || undefined,
      idempotencyKey: j.idempotency_key || undefined,
      postedBy: j.posted_by || undefined,
      postedAt: j.posted_at || undefined,
      createdBy: j.created_by,
      createdAt: j.created_at,
      lines: linesByEntry.get(j.id) ?? [],
    })),
    incomeRecords: (incomeRes.data ?? []).map((r) => ({
      id: r.id,
      referenceNo: r.reference_no,
      receiptRef: r.receipt_ref || undefined,
      legacyDonationId: r.legacy_donation_id || undefined,
      memberId: r.member_id || undefined,
      contributorName: r.contributor_name,
      isAnonymous: Boolean(r.is_anonymous),
      category: r.category,
      paymentMethod: r.payment_method,
      amountPesewas: Number(r.amount_pesewas ?? 0),
      currency: r.currency || 'GHS',
      transactionDate: r.transaction_date,
      fundId: r.fund_id || undefined,
      bankAccountId: r.bank_account_id || undefined,
      departmentName: r.department_name || undefined,
      projectName: r.project_name || undefined,
      notes: r.notes || undefined,
      status: r.status,
      journalEntryId: r.journal_entry_id || undefined,
      createdBy: r.created_by,
      createdAt: r.created_at,
    })),
    expenseRequests: (expensesRes.data ?? []).map((e) => ({
      id: e.id,
      referenceNo: e.reference_no,
      title: e.title,
      description: e.description || '',
      category: e.category,
      payeeName: e.payee_name,
      departmentName: e.department_name || undefined,
      projectName: e.project_name || undefined,
      fundId: e.fund_id || undefined,
      bankAccountId: e.bank_account_id || undefined,
      expenseAccountId: e.expense_account_id || undefined,
      paymentMethod: e.payment_method,
      amountPesewas: Number(e.amount_pesewas ?? 0),
      currency: e.currency || 'GHS',
      requestDate: e.request_date,
      dueDate: e.due_date || undefined,
      status: e.status,
      version: Number(e.version ?? 1),
      requestedById: e.requested_by_id,
      requestedByName: e.requested_by_name,
      managerApprovedById: e.manager_approved_by_id || undefined,
      managerApprovedByName: e.manager_approved_by_name || undefined,
      managerApprovedAt: e.manager_approved_at || undefined,
      finalApprovedById: e.final_approved_by_id || undefined,
      finalApprovedByName: e.final_approved_by_name || undefined,
      finalApprovedAt: e.final_approved_at || undefined,
      rejectedByName: e.rejected_by_name || undefined,
      rejectedAt: e.rejected_at || undefined,
      rejectionReason: e.rejection_reason || undefined,
      paidByName: e.paid_by_name || undefined,
      paidAt: e.paid_at || undefined,
      paymentReference: e.payment_reference || undefined,
      journalEntryId: e.journal_entry_id || undefined,
      documentUrl: e.document_url || undefined,
      notes: e.notes || undefined,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    })),
    budgets: (budgetsRes.data ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      fiscalYear: Number(b.fiscal_year),
      scopeType: b.scope_type,
      scopeName: b.scope_name,
      status: b.status,
      version: Number(b.version ?? 1),
      approvedBy: b.approved_by || undefined,
      approvedAt: b.approved_at || undefined,
      notes: b.notes || undefined,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
      lines: budgetLinesByBudget.get(b.id) ?? [],
    })),
    bankMovements: (movementsRes.data ?? []).map((m) => ({
      id: m.id,
      bankAccountId: m.bank_account_id,
      counterpartyAccountId: m.counterparty_account_id || undefined,
      movementDate: m.movement_date,
      movementType: m.movement_type,
      amountPesewas: Number(m.amount_pesewas ?? 0),
      referenceNo: m.reference_no,
      description: m.description,
      sourceEntityType: m.source_entity_type || undefined,
      sourceEntityId: m.source_entity_id || undefined,
      reconciled: Boolean(m.reconciled),
      reconciledAt: m.reconciled_at || undefined,
      reconciledBy: m.reconciled_by || undefined,
      createdAt: m.created_at,
    })),
    reconciliations: (reconsRes.data ?? []).map((r) => ({
      id: r.id,
      bankAccountId: r.bank_account_id,
      statementDate: r.statement_date,
      statementBalancePesewas: Number(r.statement_balance_pesewas ?? 0),
      bookBalancePesewas: Number(r.book_balance_pesewas ?? 0),
      differencePesewas: Number(r.difference_pesewas ?? 0),
      status: r.status,
      notes: r.notes || undefined,
      reconciledBy: r.reconciled_by,
      reconciledAt: r.reconciled_at,
    })),
    receipts: (receiptsRes.data ?? []).map((r) => ({
      id: r.id,
      receiptRef: r.receipt_ref,
      receiptType: r.receipt_type,
      sourceType: r.source_type,
      sourceId: r.source_id,
      payerOrPayeeName: r.payer_or_payee_name,
      isAnonymous: Boolean(r.is_anonymous),
      category: r.category,
      paymentMethod: r.payment_method,
      amountPesewas: Number(r.amount_pesewas ?? 0),
      currency: r.currency || 'GHS',
      transactionDate: r.transaction_date,
      fundName: r.fund_name || undefined,
      departmentName: r.department_name || undefined,
      status: r.status,
      reprintCount: Number(r.reprint_count ?? 0),
      lastReprintedAt: r.last_reprinted_at || undefined,
      cancelledReason: r.cancelled_reason || undefined,
      cancelledBy: r.cancelled_by || undefined,
      cancelledAt: r.cancelled_at || undefined,
      issuedBy: r.issued_by,
      issuedAt: r.issued_at,
    })),
    staffAssignments: (staffRes.data ?? []).map((st) => ({
      id: st.id,
      userId: st.user_id || undefined,
      fullName: st.full_name,
      email: st.email,
      phone: st.phone || undefined,
      financeRole: st.finance_role as FinanceRoleCode,
      customPermissions: Array.isArray(st.custom_permissions) ? st.custom_permissions : [],
      status: st.status,
      invitedBy: st.invited_by || undefined,
      lastActiveAt: st.last_active_at || undefined,
      createdAt: st.created_at,
      updatedAt: st.updated_at,
    })),
    auditLogs: (auditRes.data ?? []).map((a) => ({
      id: a.id,
      actorId: a.actor_id || undefined,
      actorName: a.actor_name,
      actorRole: a.actor_role,
      action: a.action,
      entityType: a.entity_type,
      entityId: a.entity_id || undefined,
      previousState: a.previous_state ?? null,
      newState: a.new_state ?? null,
      notes: a.notes || undefined,
      createdAt: a.created_at,
    })),
    migrationBatches: (migrationsRes.data ?? []).map((mb) => ({
      id: mb.id,
      fileName: mb.file_name,
      totalRows: Number(mb.total_rows ?? 0),
      validRows: Number(mb.valid_rows ?? 0),
      errorRows: Number(mb.error_rows ?? 0),
      duplicateRows: Number(mb.duplicate_rows ?? 0),
      importedRows: Number(mb.imported_rows ?? 0),
      status: mb.status,
      uploadedBy: mb.uploaded_by,
      approvedBy: mb.approved_by || undefined,
      notes: mb.notes || undefined,
      createdAt: mb.created_at,
    })),
    counterparties: (counterpartiesRes.data ?? []).map((c) => ({
      id: c.id,
      entryType: c.entry_type,
      counterpartyName: c.counterparty_name,
      description: c.description,
      amountPesewas: Number(c.amount_pesewas ?? 0),
      paidPesewas: Number(c.paid_pesewas ?? 0),
      dueDate: c.due_date,
      status: c.status,
      referenceNo: c.reference_no,
      createdAt: c.created_at,
    })),
    callerRole: ctx.systemRole,
    callerFinanceRole: ctx.financeRole,
    callerPermissions: ctx.permissions,
    schemaReady: true,
  };
}

export async function initializeFinanceStructure(): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:settings_manage', 'initialize finance structure');

  await sb.from('finance_settings').upsert(
    { church_id: ctx.churchId, currency: 'GHS', currency_symbol: 'GH₵', timezone: 'Africa/Accra', country: 'Ghana', church_location_name: 'Mamprobi Circuit' },
    { onConflict: 'church_id', ignoreDuplicates: true },
  );

  await sb.from('finance_accounts').upsert(
    DEFAULT_COA_TEMPLATE.map((a) => ({
      church_id: ctx.churchId,
      code: a.code,
      name: a.name,
      account_type: a.accountType,
      sub_type: a.subType,
      description: a.description,
      is_system: true,
      is_active: true,
      opening_balance_pesewas: 0,
    })),
    { onConflict: 'church_id,code', ignoreDuplicates: true },
  );

  await sb.from('finance_funds').upsert(
    DEFAULT_FUND_TEMPLATE.map((f) => ({
      church_id: ctx.churchId,
      code: f.code,
      name: f.name,
      fund_type: f.fundType,
      is_restricted: f.isRestricted,
      description: f.description,
      target_amount_pesewas: 0,
      status: 'Active',
    })),
    { onConflict: 'church_id,code', ignoreDuplicates: true },
  );

  const currentYear = Number(getAccraToday().slice(0, 4));
  const periodRows = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const lastDay = new Date(Date.UTC(currentYear, month, 0)).getUTCDate();
    const label = new Date(Date.UTC(currentYear, idx, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return {
      church_id: ctx.churchId,
      year: currentYear,
      month,
      label,
      start_date: `${currentYear}-${pad2(month)}-01`,
      end_date: `${currentYear}-${pad2(month)}-${pad2(lastDay)}`,
      status: 'Open',
    };
  });
  await sb.from('finance_accounting_periods').upsert(periodRows, { onConflict: 'church_id,year,month', ignoreDuplicates: true });

  await appendFinanceAudit(ctx, 'INITIALIZED_FINANCE_STRUCTURE', 'finance_settings', ctx.churchId, `Initialized standard Chart of Accounts, fund categories, and FY ${currentYear} accounting periods.`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function saveFinanceThemePreference(theme: FinanceThemePreference): Promise<void> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  await sb.from('finance_user_preferences').upsert(
    { user_id: ctx.userId, church_id: ctx.churchId, theme_preference: theme, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
}

export async function createFinanceIncome(input: {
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
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:income_create', 'record income');

  const amountPesewas = toPesewas(input.amount);
  if (amountPesewas <= 0) throw new Error('Income amount must be greater than zero.');

  const current = await loadFinanceWorkspaceFromSupabase();
  const periodCheck = isPeriodOpenForDate(current.periods, input.transactionDate);
  if (!periodCheck.open) {
    throw new Error(`Accounting period ${periodCheck.periodLabel} is closed. Choose an open period date.`);
  }

  const refNo = makeRef('NZ-INC');
  const receiptRef = input.issueReceipt !== false ? makeRef(current.settings.receiptPrefix || 'NZ-RCP') : undefined;
  const displayName = input.isAnonymous ? 'Anonymous Contributor' : input.contributorName.trim() || 'Unnamed Contributor';

  let journalEntryId: string | null = null;
  if (current.settings.autoPostIncomeToLedger && current.accounts.length > 0) {
    const assetCode = mapPaymentAssetCode(input.paymentMethod);
    const incCode = mapIncomeAccountCode(input.category);
    const bankAcc = current.bankAccounts.find((b) => b.id === input.bankAccountId);
    const debitAcc = current.accounts.find((a) => a.id === bankAcc?.linkedGlAccountId) ?? current.accounts.find((a) => a.code === assetCode) ?? current.accounts.find((a) => a.accountType === 'Asset');
    const creditAcc = current.accounts.find((a) => a.code === incCode) ?? current.accounts.find((a) => a.accountType === 'Income');

    if (debitAcc && creditAcc) {
      const { data: jeId, error: jeErr } = await sb.rpc('post_finance_journal_entry', {
        p_church_id: ctx.churchId,
        p_entry_no: makeRef('JE'),
        p_entry_date: input.transactionDate,
        p_entry_type: 'Income',
        p_description: `${input.category} — ${displayName}`,
        p_reference_no: refNo,
        p_created_by: ctx.fullName,
        p_idempotency_key: `inc-${refNo}`,
        p_lines: [
          { account_id: debitAcc.id, fund_id: input.fundId || '', department_name: input.departmentName || '', description: input.category, debit_pesewas: amountPesewas, credit_pesewas: 0 },
          { account_id: creditAcc.id, fund_id: input.fundId || '', department_name: input.departmentName || '', description: displayName, debit_pesewas: 0, credit_pesewas: amountPesewas },
        ],
      });
      if (jeErr) throw new Error(jeErr.message);
      journalEntryId = jeId;
    }
  }

  const { data: created, error } = await sb
    .from('finance_income_records')
    .insert({
      church_id: ctx.churchId,
      reference_no: refNo,
      receipt_ref: receiptRef ?? null,
      member_id: input.isAnonymous ? null : input.memberId || null,
      contributor_name: displayName,
      is_anonymous: input.isAnonymous,
      category: input.category,
      payment_method: input.paymentMethod,
      amount_pesewas: amountPesewas,
      currency: 'GHS',
      transaction_date: input.transactionDate,
      fund_id: input.fundId || null,
      bank_account_id: input.bankAccountId || null,
      department_name: input.departmentName || null,
      project_name: input.projectName || null,
      notes: input.notes || null,
      status: 'Posted',
      journal_entry_id: journalEntryId,
      created_by: ctx.fullName,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  if (input.bankAccountId) {
    await sb.from('finance_bank_movements').insert({
      church_id: ctx.churchId,
      bank_account_id: input.bankAccountId,
      movement_date: input.transactionDate,
      movement_type: 'Deposit',
      amount_pesewas: amountPesewas,
      reference_no: refNo,
      description: `${input.category} — ${displayName}`,
      source_entity_type: 'income',
      source_entity_id: created.id,
      reconciled: false,
    });
  }

  if (receiptRef) {
    const fundName = current.funds.find((f) => f.id === input.fundId)?.name;
    await sb.from('finance_receipts').insert({
      church_id: ctx.churchId,
      receipt_ref: receiptRef,
      receipt_type: input.receiptType || 'Donor',
      source_type: 'Income',
      source_id: created.id,
      payer_or_payee_name: displayName,
      is_anonymous: input.isAnonymous,
      category: input.category,
      payment_method: input.paymentMethod,
      amount_pesewas: amountPesewas,
      currency: 'GHS',
      transaction_date: input.transactionDate,
      fund_name: fundName ?? null,
      department_name: input.departmentName ?? null,
      status: 'Issued',
      issued_by: ctx.fullName,
    });
  }

  await appendFinanceAudit(ctx, 'POSTED_INCOME', 'finance_income_record', created.id, `Recorded ${input.category} (${refNo}) for ${displayName}`, null, { amountPesewas, category: input.category, referenceNo: refNo });
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceExpenseRequest(input: {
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
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:expense_request', 'create expense requests');

  const amountPesewas = toPesewas(input.amount);
  if (amountPesewas <= 0) throw new Error('Expense amount must be greater than zero.');

  const current = await loadFinanceWorkspaceFromSupabase();
  if (input.fundId) {
    const fund = current.funds.find((f) => f.id === input.fundId);
    const balances = computeFundBalances(current.funds, current.incomeRecords, current.expenseRequests);
    const fundBal = balances.get(input.fundId)?.balancePesewas ?? 0;
    const guard = canFundCoverExpense(fund, input.category, amountPesewas, fundBal, current.settings.allowNegativeFundSpend);
    if (!guard.allowed) throw new Error(guard.reason);
  }

  const refNo = makeRef(current.settings.voucherPrefix || 'NZ-PV');
  const status = input.submitNow ? 'Pending Approval' : 'Draft';

  const { data: created, error } = await sb
    .from('finance_expense_requests')
    .insert({
      church_id: ctx.churchId,
      reference_no: refNo,
      title: input.title.trim(),
      description: input.description.trim(),
      category: input.category,
      payee_name: input.payeeName.trim(),
      department_name: input.departmentName || null,
      project_name: input.projectName || null,
      fund_id: input.fundId || null,
      bank_account_id: input.bankAccountId || null,
      payment_method: input.paymentMethod,
      amount_pesewas: amountPesewas,
      currency: 'GHS',
      request_date: input.requestDate,
      due_date: input.dueDate || null,
      status,
      requested_by_id: ctx.userId,
      requested_by_name: ctx.fullName,
      notes: input.notes || null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  await appendFinanceAudit(ctx, 'CREATED_EXPENSE_REQUEST', 'finance_expense_request', created.id, `${status}: ${input.title} (${refNo})`, null, { amountPesewas, status });
  return loadFinanceWorkspaceFromSupabase();
}

export async function transitionFinanceExpense(
  expenseId: string,
  action: 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel',
  options?: { reason?: string; paymentReference?: string; bankAccountId?: string; paymentDate?: string },
): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();

  const permMap: Record<typeof action, FinancePermission> = {
    submit: 'finance:expense_request',
    approve_l1: 'finance:expense_approve_l1',
    approve_final: 'finance:expense_approve_final',
    reject: 'finance:expense_approve_l1',
    pay: 'finance:expense_pay',
    cancel: 'finance:expense_request',
  };
  if (action === 'reject') {
    if (!ctx.permissions.includes('finance:expense_approve_l1') && !ctx.permissions.includes('finance:expense_approve_final')) {
      throw new Error('Permission denied: only authorized approvers can reject expense requests.');
    }
  } else {
    assertPerm(ctx, permMap[action], `perform ${action} on expense request`);
  }

  const current = await loadFinanceWorkspaceFromSupabase();
  const exp = current.expenseRequests.find((e) => e.id === expenseId);
  if (!exp) throw new Error('Expense request not found.');

  const check = evaluateExpenseApprovalAction(exp, ctx.userId, action, current.settings);
  if (!check.allowed || !check.nextStatus) throw new Error(check.reason || 'Action not permitted.');

  const nowIso = new Date().toISOString();
  const updates: Record<string, unknown> = { status: check.nextStatus, updated_at: nowIso };
  let journalEntryId: string | undefined;

  if (action === 'approve_l1') {
    updates.manager_approved_by_id = ctx.userId;
    updates.manager_approved_by_name = ctx.fullName;
    updates.manager_approved_at = nowIso;
    if (check.nextStatus === 'Approved') {
      updates.final_approved_by_id = ctx.userId;
      updates.final_approved_by_name = ctx.fullName;
      updates.final_approved_at = nowIso;
    }
  } else if (action === 'approve_final') {
    updates.final_approved_by_id = ctx.userId;
    updates.final_approved_by_name = ctx.fullName;
    updates.final_approved_at = nowIso;
  } else if (action === 'reject') {
    if (!options?.reason?.trim()) throw new Error('A rejection reason is required.');
    updates.rejected_by_name = ctx.fullName;
    updates.rejected_at = nowIso;
    updates.rejection_reason = options.reason.trim();
  } else if (action === 'pay') {
    const payDate = options?.paymentDate || getAccraToday();
    const periodCheck = isPeriodOpenForDate(current.periods, payDate);
    if (!periodCheck.open) throw new Error(`Period ${periodCheck.periodLabel} is closed.`);

    const chosenBankId = options?.bankAccountId || exp.bankAccountId;
    updates.paid_by_name = ctx.fullName;
    updates.paid_at = nowIso;
    updates.payment_reference = options?.paymentReference?.trim() || makeRef('PAY');
    if (chosenBankId) updates.bank_account_id = chosenBankId;

    if (current.accounts.length > 0) {
      const expCode = mapExpenseAccountCode(exp.category);
      const assetCode = mapPaymentAssetCode(exp.paymentMethod);
      const bankAcc = current.bankAccounts.find((b) => b.id === chosenBankId);
      const debitAcc = current.accounts.find((a) => a.id === exp.expenseAccountId) ?? current.accounts.find((a) => a.code === expCode) ?? current.accounts.find((a) => a.accountType === 'Expense');
      const creditAcc = current.accounts.find((a) => a.id === bankAcc?.linkedGlAccountId) ?? current.accounts.find((a) => a.code === assetCode) ?? current.accounts.find((a) => a.accountType === 'Asset');
      if (debitAcc && creditAcc) {
        const { data: jeId, error: jeErr } = await sb.rpc('post_finance_journal_entry', {
          p_church_id: ctx.churchId,
          p_entry_no: makeRef('JE'),
          p_entry_date: payDate,
          p_entry_type: 'Expense',
          p_description: `${exp.title} — ${exp.payeeName}`,
          p_reference_no: exp.referenceNo,
          p_created_by: ctx.fullName,
          p_idempotency_key: `exp-pay-${exp.id}`,
          p_lines: [
            { account_id: debitAcc.id, fund_id: exp.fundId || '', department_name: exp.departmentName || '', description: exp.title, debit_pesewas: exp.amountPesewas, credit_pesewas: 0 },
            { account_id: creditAcc.id, fund_id: exp.fundId || '', department_name: exp.departmentName || '', description: exp.payeeName, debit_pesewas: 0, credit_pesewas: exp.amountPesewas },
          ],
        });
        if (jeErr) throw new Error(jeErr.message);
        journalEntryId = jeId;
        updates.journal_entry_id = jeId;
      }
    }

    if (chosenBankId) {
      await sb.from('finance_bank_movements').insert({
        church_id: ctx.churchId,
        bank_account_id: chosenBankId,
        movement_date: payDate,
        movement_type: 'Withdrawal',
        amount_pesewas: exp.amountPesewas,
        reference_no: String(updates.payment_reference),
        description: `${exp.title} — ${exp.payeeName}`,
        source_entity_type: 'expense',
        source_entity_id: exp.id,
        reconciled: false,
      });
    }
  }

  const { error } = await sb
    .from('finance_expense_requests')
    .update(updates)
    .eq('id', exp.id)
    .eq('church_id', ctx.churchId);
  if (error) throw new Error(error.message);

  await appendFinanceAudit(
    ctx,
    `EXPENSE_${action.toUpperCase()}`,
    'finance_expense_request',
    exp.id,
    `${exp.referenceNo}: ${exp.status} -> ${check.nextStatus}${options?.reason ? ` (${options.reason})` : ''}`,
    { status: exp.status },
    { status: check.nextStatus, journalEntryId },
  );
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceJournalEntry(input: {
  entryDate: string;
  entryType: FinanceJournalEntry['entryType'];
  description: string;
  referenceNo?: string;
  lines: Array<{ accountId: string; fundId?: string; departmentName?: string; description?: string; debit: number; credit: number }>;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:ledger_post', 'post journal entries');

  const linesPesewas = input.lines.map((l) => ({
    account_id: l.accountId,
    fund_id: l.fundId || '',
    department_name: l.departmentName || '',
    description: l.description || input.description,
    debit_pesewas: toPesewas(l.debit),
    credit_pesewas: toPesewas(l.credit),
  }));

  const validation = validateJournalLines(
    linesPesewas.map((l) => ({ accountId: l.account_id, debitPesewas: l.debit_pesewas, creditPesewas: l.credit_pesewas })),
  );
  if (!validation.valid) throw new Error(validation.error);

  const entryNo = makeRef('JE');
  const { data: jeId, error } = await sb.rpc('post_finance_journal_entry', {
    p_church_id: ctx.churchId,
    p_entry_no: entryNo,
    p_entry_date: input.entryDate,
    p_entry_type: input.entryType,
    p_description: input.description.trim(),
    p_reference_no: input.referenceNo?.trim() || entryNo,
    p_created_by: ctx.fullName,
    p_idempotency_key: `manual-${entryNo}-${Date.now()}`,
    p_lines: linesPesewas,
  });
  if (error) throw new Error(error.message);

  await appendFinanceAudit(ctx, 'POSTED_JOURNAL_ENTRY', 'finance_journal_entry', jeId, `Posted ${entryNo}: ${input.description}`, null, { totalPesewas: validation.totalDebitPesewas });
  return loadFinanceWorkspaceFromSupabase();
}

export async function reverseFinanceJournalEntry(entryId: string, reason: string): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:ledger_reverse', 'reverse posted journal entries');

  const revNo = makeRef('REV');
  const { data: revId, error } = await sb.rpc('reverse_finance_journal_entry', {
    p_entry_id: entryId,
    p_reversal_no: revNo,
    p_reversal_date: getAccraToday(),
    p_actor_name: ctx.fullName,
    p_reason: reason.trim() || 'Authorized reversal entry',
  });
  if (error) throw new Error(error.message);

  await appendFinanceAudit(ctx, 'REVERSED_JOURNAL_ENTRY', 'finance_journal_entry', entryId, `Reversed via ${revNo}: ${reason}`, null, { reversalEntryId: revId });
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceAccount(input: {
  code: string;
  name: string;
  accountType: FinanceAccount['accountType'];
  subType?: string;
  description?: string;
  openingBalance?: number;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:ledger_post', 'manage chart of accounts');
  const { error } = await sb.from('finance_accounts').insert({
    church_id: ctx.churchId,
    code: input.code.trim(),
    name: input.name.trim(),
    account_type: input.accountType,
    sub_type: input.subType?.trim() || null,
    description: input.description?.trim() || null,
    is_system: false,
    is_active: true,
    opening_balance_pesewas: toPesewas(input.openingBalance ?? 0),
  });
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, 'CREATED_GL_ACCOUNT', 'finance_account', input.code, `Added GL account ${input.code} — ${input.name}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function toggleFinancePeriod(periodId: string, status: 'Open' | 'Closed'): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:period_manage', 'close or reopen accounting periods');
  const { error } = await sb
    .from('finance_accounting_periods')
    .update({ status, closed_by: status === 'Closed' ? ctx.userId : null, closed_at: status === 'Closed' ? new Date().toISOString() : null })
    .eq('id', periodId)
    .eq('church_id', ctx.churchId);
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, status === 'Closed' ? 'CLOSED_PERIOD' : 'REOPENED_PERIOD', 'finance_accounting_period', periodId, `Set period status to ${status}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceFund(input: {
  code: string;
  name: string;
  fundType: FinanceFund['fundType'];
  isRestricted: boolean;
  targetAmount?: number;
  description?: string;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:fund_manage', 'create funds');
  const { error } = await sb.from('finance_funds').insert({
    church_id: ctx.churchId,
    code: input.code.trim().toUpperCase(),
    name: input.name.trim(),
    fund_type: input.fundType,
    is_restricted: input.isRestricted,
    target_amount_pesewas: Math.max(0, toPesewas(input.targetAmount ?? 0)),
    description: input.description?.trim() || null,
    status: 'Active',
  });
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, 'CREATED_FUND', 'finance_fund', input.code, `Created fund ${input.name} (${input.isRestricted ? 'Restricted' : 'Unrestricted'})`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceBankAccount(input: {
  accountName: string;
  accountType: FinanceBankAccount['accountType'];
  institutionName: string;
  accountNumberMasked: string;
  providerCode?: FinanceBankAccount['providerCode'];
  openingBalance?: number;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:bank_manage', 'create cash/bank accounts');
  const { error } = await sb.from('finance_bank_accounts').insert({
    church_id: ctx.churchId,
    account_name: input.accountName.trim(),
    account_type: input.accountType,
    institution_name: input.institutionName.trim() || 'Main Church',
    account_number_masked: input.accountNumberMasked.trim(),
    currency: 'GHS',
    provider_code: input.providerCode || 'manual',
    provider_configured: false,
    opening_balance_pesewas: toPesewas(input.openingBalance ?? 0),
    is_active: true,
  });
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, 'CREATED_BANK_ACCOUNT', 'finance_bank_account', input.accountName, `Added ${input.accountType} account ${input.accountName}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function recordBankMovement(input: {
  bankAccountId: string;
  counterpartyAccountId?: string;
  movementType: 'Deposit' | 'Withdrawal' | 'Transfer';
  amount: number;
  movementDate: string;
  description: string;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:bank_manage', 'record cash/bank movements');
  const amountPesewas = toPesewas(input.amount);
  if (amountPesewas <= 0) throw new Error('Amount must be greater than zero.');
  const refNo = makeRef('BK');

  if (input.movementType === 'Transfer') {
    if (!input.counterpartyAccountId || input.counterpartyAccountId === input.bankAccountId) {
      throw new Error('Choose a different destination account for transfer.');
    }
    const { error } = await sb.from('finance_bank_movements').insert([
      { church_id: ctx.churchId, bank_account_id: input.bankAccountId, counterparty_account_id: input.counterpartyAccountId, movement_date: input.movementDate, movement_type: 'Transfer Out', amount_pesewas: amountPesewas, reference_no: refNo, description: input.description.trim() },
      { church_id: ctx.churchId, bank_account_id: input.counterpartyAccountId, counterparty_account_id: input.bankAccountId, movement_date: input.movementDate, movement_type: 'Transfer In', amount_pesewas: amountPesewas, reference_no: refNo, description: input.description.trim() },
    ]);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('finance_bank_movements').insert({
      church_id: ctx.churchId,
      bank_account_id: input.bankAccountId,
      movement_date: input.movementDate,
      movement_type: input.movementType,
      amount_pesewas: amountPesewas,
      reference_no: refNo,
      description: input.description.trim(),
    });
    if (error) throw new Error(error.message);
  }

  await appendFinanceAudit(ctx, 'RECORDED_BANK_MOVEMENT', 'finance_bank_movement', refNo, `${input.movementType} ${refNo}: ${input.description}`, null, { amountPesewas });
  return loadFinanceWorkspaceFromSupabase();
}

export async function completeBankReconciliation(input: {
  bankAccountId: string;
  statementDate: string;
  statementBalance: number;
  bookBalancePesewas: number;
  notes?: string;
  reconciledMovementIds: string[];
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:bank_reconcile', 'reconcile bank accounts');
  const stmtPesewas = toPesewas(input.statementBalance);
  const diff = stmtPesewas - input.bookBalancePesewas;

  const { error } = await sb.from('finance_bank_reconciliations').insert({
    church_id: ctx.churchId,
    bank_account_id: input.bankAccountId,
    statement_date: input.statementDate,
    statement_balance_pesewas: stmtPesewas,
    book_balance_pesewas: input.bookBalancePesewas,
    difference_pesewas: diff,
    status: 'Completed',
    notes: input.notes || null,
    reconciled_by: ctx.fullName,
  });
  if (error) throw new Error(error.message);

  if (input.reconciledMovementIds.length > 0) {
    await sb
      .from('finance_bank_movements')
      .update({ reconciled: true, reconciled_at: new Date().toISOString(), reconciled_by: ctx.fullName })
      .in('id', input.reconciledMovementIds)
      .eq('church_id', ctx.churchId);
  }

  await appendFinanceAudit(ctx, 'COMPLETED_RECONCILIATION', 'finance_bank_reconciliation', input.bankAccountId, `Reconciled as of ${input.statementDate} (diff: ${diff}p)`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function createFinanceBudget(input: {
  name: string;
  fiscalYear: number;
  scopeType: FinanceBudget['scopeType'];
  scopeName: string;
  notes?: string;
  lines: Array<{ category: string; departmentName?: string; month?: number | null; allocated: number }>;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:budget_manage', 'create budgets');
  const { data: b, error } = await sb
    .from('finance_budgets')
    .insert({
      church_id: ctx.churchId,
      name: input.name.trim(),
      fiscal_year: input.fiscalYear,
      scope_type: input.scopeType,
      scope_name: input.scopeName.trim() || 'Church-Wide',
      status: 'Approved',
      approved_by: ctx.fullName,
      approved_at: new Date().toISOString(),
      notes: input.notes || null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  const lineRows = input.lines
    .filter((l) => toPesewas(l.allocated) > 0)
    .map((l) => ({
      church_id: ctx.churchId,
      budget_id: b.id,
      category: l.category,
      department_name: l.departmentName || null,
      month: l.month ?? null,
      allocated_pesewas: toPesewas(l.allocated),
    }));
  if (lineRows.length > 0) {
    const { error: lErr } = await sb.from('finance_budget_lines').insert(lineRows);
    if (lErr) throw new Error(lErr.message);
  }

  await appendFinanceAudit(ctx, 'CREATED_BUDGET', 'finance_budget', b.id, `Created budget "${input.name}" for FY ${input.fiscalYear}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function reprintFinanceReceipt(receiptId: string): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:view', 'reprint receipts');
  const { data: curr, error: getErr } = await sb
    .from('finance_receipts')
    .select('receipt_ref, reprint_count, status')
    .eq('id', receiptId)
    .eq('church_id', ctx.churchId)
    .single();
  if (getErr || !curr) throw new Error('Receipt not found.');
  if (curr.status === 'Cancelled') throw new Error('Cancelled receipts cannot be reprinted as active.');

  await sb
    .from('finance_receipts')
    .update({ reprint_count: Number(curr.reprint_count ?? 0) + 1, last_reprinted_at: new Date().toISOString() })
    .eq('id', receiptId)
    .eq('church_id', ctx.churchId);

  await appendFinanceAudit(ctx, 'REPRINTED_RECEIPT', 'finance_receipt', receiptId, `Reprinted receipt ${curr.receipt_ref} (original reference preserved)`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function cancelFinanceReceipt(receiptId: string, reason: string): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:receipt_cancel', 'cancel receipts');
  if (!reason.trim()) throw new Error('Cancellation reason is required.');
  await sb
    .from('finance_receipts')
    .update({ status: 'Cancelled', cancelled_reason: reason.trim(), cancelled_by: ctx.fullName, cancelled_at: new Date().toISOString() })
    .eq('id', receiptId)
    .eq('church_id', ctx.churchId);
  await appendFinanceAudit(ctx, 'CANCELLED_RECEIPT', 'finance_receipt', receiptId, `Cancelled receipt: ${reason.trim()}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function createCounterpartyEntry(input: {
  entryType: FinanceCounterpartyEntry['entryType'];
  counterpartyName: string;
  description: string;
  amount: number;
  dueDate: string;
}): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:ledger_post', 'create AP/AR records');
  const amt = toPesewas(input.amount);
  if (amt <= 0) throw new Error('Amount must be positive.');
  const refNo = makeRef(input.entryType === 'Payable' ? 'AP' : 'AR');
  const { error } = await sb.from('finance_counterparties').insert({
    church_id: ctx.churchId,
    entry_type: input.entryType,
    counterparty_name: input.counterpartyName.trim(),
    description: input.description.trim(),
    amount_pesewas: amt,
    paid_pesewas: 0,
    due_date: input.dueDate,
    status: 'Open',
    reference_no: refNo,
  });
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, `CREATED_${input.entryType.toUpperCase()}`, 'finance_counterparty', refNo, `${input.counterpartyName}: ${input.description}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function settleCounterpartyEntry(id: string, amount: number): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:ledger_post', 'settle AP/AR records');
  const { data: row } = await sb.from('finance_counterparties').select('*').eq('id', id).eq('church_id', ctx.churchId).single();
  if (!row) throw new Error('Record not found.');
  const nextPaid = Math.min(Number(row.amount_pesewas), Number(row.paid_pesewas) + toPesewas(amount));
  const status = nextPaid >= Number(row.amount_pesewas) ? 'Settled' : 'Partial';
  await sb.from('finance_counterparties').update({ paid_pesewas: nextPaid, status }).eq('id', id).eq('church_id', ctx.churchId);
  await appendFinanceAudit(ctx, 'SETTLED_COUNTERPARTY', 'finance_counterparty', id, `Updated ${row.reference_no} to ${status}`);
  return loadFinanceWorkspaceFromSupabase();
}

export async function manageFinanceStaff(
  action: 'invite' | 'update' | 'suspend' | 'reactivate' | 'revoke',
  payload: { id?: string; fullName?: string; email?: string; phone?: string; financeRole?: FinanceRoleCode; customPermissions?: FinancePermission[] },
): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:staff_manage', 'manage finance staff accounts');
  const nowIso = new Date().toISOString();

  if (action === 'invite') {
    const cleanEmail = payload.email?.trim().toLowerCase() || '';
    const cleanName = payload.fullName?.trim() || '';
    if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Valid full name and email address are required.');
    }
    const role: FinanceRoleCode = payload.financeRole || 'cashier';

    // Link automatically if this staff member already has a church profile
    const { data: matchedProfile } = await sb
      .from('profiles')
      .select('id, role_code')
      .eq('church_id', ctx.churchId)
      .ilike('email', cleanEmail)
      .maybeSingle();

    const { error } = await sb.from('finance_role_assignments').upsert(
      {
        church_id: ctx.churchId,
        user_id: matchedProfile?.id ?? null,
        full_name: cleanName,
        email: cleanEmail,
        phone: payload.phone?.trim() || null,
        finance_role: role,
        custom_permissions: payload.customPermissions ?? [],
        status: matchedProfile?.id ? 'Active' : 'Active',
        invited_by: ctx.userId,
        updated_at: nowIso,
      },
      { onConflict: 'church_id,email' },
    );
    if (error) throw new Error(error.message);

    // Sync profile role_code if they exist and aren't a church/super admin
    if (matchedProfile?.id && !['super_admin', 'church_admin'].includes(matchedProfile.role_code)) {
      await sb
        .from('profiles')
        .update({ role_code: role, is_active: true, updated_at: nowIso })
        .eq('id', matchedProfile.id)
        .eq('church_id', ctx.churchId);
    }

    await appendFinanceAudit(ctx, 'INVITED_FINANCE_STAFF', 'finance_role_assignment', cleanEmail, `Assigned ${cleanName} (${cleanEmail}) as ${role}`);
  } else if (payload.id) {
    const { data: existing } = await sb
      .from('finance_role_assignments')
      .select('id, user_id, email, finance_role')
      .eq('id', payload.id)
      .eq('church_id', ctx.churchId)
      .maybeSingle();
    if (!existing) throw new Error('Staff assignment not found.');

    const updates: Record<string, unknown> = { updated_at: nowIso };
    if (action === 'update') {
      if (payload.financeRole) updates.finance_role = payload.financeRole;
      if (payload.customPermissions) updates.custom_permissions = payload.customPermissions;
      if (payload.fullName) updates.full_name = payload.fullName.trim();
      if (payload.phone !== undefined) updates.phone = payload.phone.trim() || null;
    } else if (action === 'suspend') {
      updates.status = 'Suspended';
    } else if (action === 'reactivate') {
      updates.status = 'Active';
    } else if (action === 'revoke') {
      updates.status = 'Revoked';
    }

    const { error } = await sb
      .from('finance_role_assignments')
      .update(updates)
      .eq('id', payload.id)
      .eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);

    // Keep linked non-admin profile role synced in real time
    if (action === 'update' && payload.financeRole && existing.user_id) {
      const { data: prof } = await sb
        .from('profiles')
        .select('id, role_code')
        .eq('id', existing.user_id)
        .eq('church_id', ctx.churchId)
        .maybeSingle();
      if (prof && !['super_admin', 'church_admin'].includes(prof.role_code)) {
        await sb
          .from('profiles')
          .update({ role_code: payload.financeRole, updated_at: nowIso })
          .eq('id', prof.id)
          .eq('church_id', ctx.churchId);
      }
    }

    await appendFinanceAudit(ctx, `FINANCE_STAFF_${action.toUpperCase()}`, 'finance_role_assignment', payload.id, `Staff access updated (${action}${payload.financeRole ? `: ${payload.financeRole}` : ''})`);
  }

  return loadFinanceWorkspaceFromSupabase();
}

export async function updateFinanceSettings(input: Partial<FinanceSettings>): Promise<FinanceWorkspaceData> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:settings_manage', 'update finance settings');
  const { error } = await sb.from('finance_settings').upsert(
    {
      church_id: ctx.churchId,
      country: input.country ?? 'Ghana',
      currency: input.currency ?? 'GHS',
      currency_symbol: input.currencySymbol ?? 'GH₵',
      fiscal_year_start_month: input.fiscalYearStartMonth ?? 1,
      timezone: input.timezone ?? 'Africa/Accra',
      church_location_name: input.churchLocationName ?? 'Mamprobi Circuit',
      dual_approval_threshold_pesewas: input.dualApprovalThresholdPesewas ?? 100000,
      require_dual_approval_for_all_expenses: input.requireDualApprovalForAllExpenses ?? true,
      auto_post_income_to_ledger: input.autoPostIncomeToLedger ?? true,
      allow_negative_fund_spend: input.allowNegativeFundSpend ?? false,
      receipt_prefix: input.receiptPrefix ?? 'NZ-RCP',
      voucher_prefix: input.voucherPrefix ?? 'NZ-PV',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'church_id' },
  );
  if (error) throw new Error(error.message);
  await appendFinanceAudit(ctx, 'UPDATED_FINANCE_SETTINGS', 'finance_settings', ctx.churchId, 'Updated Finance Portal configuration rules');
  return loadFinanceWorkspaceFromSupabase();
}

export async function importMigrationBatchToSupabase(
  fileName: string,
  rows: FinanceMigrationRow[],
  notes?: string,
): Promise<{ importedCount: number; data: FinanceWorkspaceData }> {
  const sb = requireClient();
  const ctx = await getFinanceContext();
  assertPerm(ctx, 'finance:migration_run', 'run data migration imports');

  const selected = rows.filter((r) => r.selected && r.errors.length === 0 && !r.isDuplicate);
  if (selected.length === 0) throw new Error('No valid, non-duplicate rows selected for import.');

  const current = await loadFinanceWorkspaceFromSupabase();
  let imported = 0;

  for (const row of selected) {
    const matchedFund = row.fundName
      ? current.funds.find((f) => f.name.toLowerCase() === row.fundName?.toLowerCase())
      : undefined;
    const refNo = row.referenceNo || makeRef('MIG');

    if (row.type === 'Income') {
      const { error } = await sb.from('finance_income_records').insert({
        church_id: ctx.churchId,
        reference_no: refNo,
        contributor_name: row.contributorOrPayee || 'Migrated Record',
        is_anonymous: !row.contributorOrPayee,
        category: ['Tithes', 'Offerings', 'Donations', 'Pledges Received', 'Welfare Contributions', 'Fundraising', 'Building Project', 'Other Income'].includes(row.category) ? row.category : 'Other Income',
        payment_method: ['Cash', 'Bank Transfer', 'Mobile Money', 'Cheque', 'Card', 'Other'].includes(row.paymentMethod) ? row.paymentMethod : 'Other',
        amount_pesewas: row.amountPesewas,
        currency: 'GHS',
        transaction_date: row.date,
        fund_id: matchedFund?.id ?? null,
        department_name: row.departmentName ?? null,
        notes: `[Migrated from ${fileName}] ${row.description}`,
        status: 'Posted',
        created_by: ctx.fullName,
      });
      if (!error) imported += 1;
    } else {
      const { error } = await sb.from('finance_expense_requests').insert({
        church_id: ctx.churchId,
        reference_no: refNo,
        title: row.description,
        description: `Migrated from ${fileName}`,
        category: row.category || 'Other',
        payee_name: row.contributorOrPayee || 'Migrated Payee',
        department_name: row.departmentName ?? null,
        fund_id: matchedFund?.id ?? null,
        payment_method: ['Cash', 'Bank Transfer', 'Mobile Money', 'Cheque', 'Card', 'Other'].includes(row.paymentMethod) ? row.paymentMethod : 'Other',
        amount_pesewas: row.amountPesewas,
        currency: 'GHS',
        request_date: row.date,
        status: 'Paid',
        requested_by_id: ctx.userId,
        requested_by_name: ctx.fullName,
        paid_by_name: ctx.fullName,
        paid_at: `${row.date}T12:00:00Z`,
        payment_reference: refNo,
        notes: `Historical migration (${fileName})`,
      });
      if (!error) imported += 1;
    }
  }

  await sb.from('finance_migration_batches').insert({
    church_id: ctx.churchId,
    file_name: fileName,
    total_rows: rows.length,
    valid_rows: rows.filter((r) => r.errors.length === 0).length,
    error_rows: rows.filter((r) => r.errors.length > 0 && !r.isDuplicate).length,
    duplicate_rows: rows.filter((r) => r.isDuplicate).length,
    imported_rows: imported,
    status: 'Imported',
    uploaded_by: ctx.fullName,
    approved_by: ctx.fullName,
    notes: notes || null,
  });

  await appendFinanceAudit(ctx, 'IMPORTED_MIGRATION_BATCH', 'finance_migration_batch', fileName, `Imported ${imported} of ${rows.length} rows from ${fileName}`);
  return { importedCount: imported, data: await loadFinanceWorkspaceFromSupabase() };
}
