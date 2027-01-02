import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  resolveFinancePermissionsForUser,
  type FinancePermission,
  type FinanceRoleCode,
  type FinanceWorkspaceData,
} from '../src/types/finance.ts';
import {
  canFundCoverExpense,
  computeFundBalances,
  createEmptyFinanceWorkspace,
  evaluateExpenseApprovalAction,
  getAccraToday,
  isPeriodOpenForDate,
  pad2,
  toPesewas,
  validateJournalLines,
} from '../src/utils/financeEngine.ts';
import { DEFAULT_COA_TEMPLATE, DEFAULT_FUND_TEMPLATE } from '../src/utils/financeTemplates.ts';

interface MountFinanceRoutesOptions {
  dataDir: string;
  getCurrentUser: () => { id: string; fullName: string; roleCode: string; email: string };
  onMutate?: (eventType: string) => void;
}

function makeRef(prefix: string): string {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
}

function getSupabaseAdmin() {
  const url = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !url.startsWith('http') || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function createFinanceRouter(options: MountFinanceRoutesOptions): express.Router {
  const router = express.Router();
  const finStorePath = path.resolve(options.dataDir, 'nazareth-finance-store.json');

  function loadLocalFinance(): FinanceWorkspaceData {
    try {
      if (fs.existsSync(finStorePath)) {
        const parsed = JSON.parse(fs.readFileSync(finStorePath, 'utf8')) as FinanceWorkspaceData;
        const u = options.getCurrentUser();
        return {
          ...createEmptyFinanceWorkspace(u.roleCode, true),
          ...parsed,
          callerRole: u.roleCode,
          callerPermissions: resolveFinancePermissionsForUser(u.roleCode),
        };
      }
    } catch {
      // ignore corrupted file
    }
    const u = options.getCurrentUser();
    const empty = createEmptyFinanceWorkspace(u.roleCode, true);
    empty.callerPermissions = resolveFinancePermissionsForUser(u.roleCode);
    return empty;
  }

  let localState: FinanceWorkspaceData = loadLocalFinance();

  function saveLocalFinance(): void {
    try {
      if (!fs.existsSync(options.dataDir)) fs.mkdirSync(options.dataDir, { recursive: true });
      const tmp = `${finStorePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(localState, null, 2), 'utf8');
      fs.renameSync(tmp, finStorePath);
    } catch {
      // ephemeral environment
    }
    options.onMutate?.('finance_updated');
  }

  function addLocalAudit(action: string, entityType: string, entityId: string | undefined, notes: string): void {
    const u = options.getCurrentUser();
    localState.auditLogs = [
      {
        id: `faud-${crypto.randomUUID().slice(0, 8)}`,
        actorId: u.id,
        actorName: u.fullName || 'Administrator',
        actorRole: u.roleCode || 'church_admin',
        action,
        entityType,
        entityId,
        notes,
        createdAt: new Date().toISOString(),
      },
      ...localState.auditLogs,
    ].slice(0, 500);
  }

  async function requireFinanceCaller(
    req: Request,
    res: Response,
    requiredPerm?: FinancePermission,
  ): Promise<{ id: string; fullName: string; roleCode: string; email: string; permissions: FinancePermission[] } | null> {
    const adminSb = getSupabaseAdmin();
    if (!adminSb) {
      // Local unconfigured mode (no Supabase secrets)
      const u = options.getCurrentUser();
      const permissions = resolveFinancePermissionsForUser(u.roleCode || 'church_admin');
      if (requiredPerm && !permissions.includes(requiredPerm)) {
        res.status(403).json({ error: `Permission denied: ${requiredPerm}` });
        return null;
      }
      return { ...u, permissions };
    }

    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required for Finance Portal endpoints.' });
      return null;
    }
    const { data: userData, error: uErr } = await adminSb.auth.getUser(token);
    if (uErr || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return null;
    }
    const { data: prof } = await adminSb
      .from('profiles')
      .select('id, church_id, full_name, email, role_code, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (!prof || !prof.church_id || !prof.is_active) {
      res.status(403).json({ error: 'Active church profile required.' });
      return null;
    }

    let financeRole: FinanceRoleCode | null = null;
    let customPerms: FinancePermission[] = [];
    if (['finance_manager', 'accountant', 'cashier', 'treasurer', 'auditor'].includes(prof.role_code)) {
      financeRole = prof.role_code as FinanceRoleCode;
    } else {
      const { data: assign } = await adminSb
        .from('finance_role_assignments')
        .select('finance_role, custom_permissions, status')
        .eq('church_id', prof.church_id)
        .or(`user_id.eq.${prof.id},email.ilike.${prof.email}`)
        .eq('status', 'Active')
        .maybeSingle();
      if (assign) {
        financeRole = assign.finance_role as FinanceRoleCode;
        customPerms = Array.isArray(assign.custom_permissions) ? assign.custom_permissions : [];
      }
    }

    const permissions = resolveFinancePermissionsForUser(prof.role_code, financeRole, customPerms);
    if (requiredPerm && !permissions.includes(requiredPerm)) {
      res.status(403).json({ error: `Permission denied: missing ${requiredPerm}.` });
      return null;
    }
    return {
      id: prof.id,
      fullName: prof.full_name || prof.email,
      roleCode: financeRole || prof.role_code,
      email: prof.email,
      permissions,
    };
  }

  function snapshot(): FinanceWorkspaceData {
    const u = options.getCurrentUser();
    return {
      ...localState,
      callerRole: u.roleCode || 'church_admin',
      callerPermissions: resolveFinancePermissionsForUser(u.roleCode || 'church_admin'),
    };
  }

  router.get('/workspace', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:view');
    if (!caller) return;
    res.json(snapshot());
  });

  router.post('/initialize', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:settings_manage');
    if (!caller) return;
    if (localState.accounts.length === 0) {
      localState.accounts = DEFAULT_COA_TEMPLATE.map((a) => ({
        id: `acc-${a.code}`,
        code: a.code,
        name: a.name,
        accountType: a.accountType,
        subType: a.subType,
        description: a.description,
        isSystem: true,
        isActive: true,
        openingBalancePesewas: 0,
        createdAt: new Date().toISOString(),
      }));
    }
    if (localState.funds.length === 0) {
      localState.funds = DEFAULT_FUND_TEMPLATE.map((f) => ({
        id: `fund-${f.code.toLowerCase()}`,
        code: f.code,
        name: f.name,
        fundType: f.fundType,
        description: f.description,
        isRestricted: f.isRestricted,
        targetAmountPesewas: 0,
        status: 'Active',
        createdAt: new Date().toISOString(),
      }));
    }
    if (localState.periods.length === 0) {
      const y = Number(getAccraToday().slice(0, 4));
      localState.periods = Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
        return {
          id: `per-${y}-${pad2(m)}`,
          year: y,
          month: m,
          label: new Date(Date.UTC(y, idx, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
          startDate: `${y}-${pad2(m)}-01`,
          endDate: `${y}-${pad2(m)}-${pad2(last)}`,
          status: 'Open',
        };
      });
    }
    addLocalAudit('INITIALIZED_FINANCE_STRUCTURE', 'finance_settings', undefined, 'Initialized default Chart of Accounts, funds, and accounting periods.');
    saveLocalFinance();
    res.json(snapshot());
  });

  router.patch('/preferences/theme', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:view');
    if (!caller) return;
    const theme = req.body?.theme;
    if (theme === 'light' || theme === 'dark' || theme === 'system') {
      localState.settings.themePreference = theme;
      saveLocalFinance();
    }
    res.json({ ok: true });
  });

  const incomeSchema = z.object({
    contributorName: z.string().max(120).default(''),
    isAnonymous: z.boolean().default(false),
    memberId: z.string().optional(),
    category: z.enum(['Tithes', 'Offerings', 'Donations', 'Pledges Received', 'Welfare Contributions', 'Fundraising', 'Building Project', 'Other Income']),
    paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Mobile Money', 'Cheque', 'Card', 'Other']),
    amount: z.number().positive(),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fundId: z.string().optional(),
    bankAccountId: z.string().optional(),
    departmentName: z.string().optional(),
    projectName: z.string().optional(),
    notes: z.string().max(500).optional(),
    issueReceipt: z.boolean().default(true),
    receiptType: z.enum(['Internal', 'Donor']).default('Donor'),
  });

  router.post('/income', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:income_create');
    if (!caller) return;
    const parsed = incomeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid income record.' });
      return;
    }
    const pCheck = isPeriodOpenForDate(localState.periods, parsed.data.transactionDate);
    if (!pCheck.open) {
      res.status(409).json({ error: `Accounting period ${pCheck.periodLabel} is closed.` });
      return;
    }
    const amountPesewas = toPesewas(parsed.data.amount);
    const refNo = makeRef('NZ-INC');
    const receiptRef = parsed.data.issueReceipt ? makeRef(localState.settings.receiptPrefix || 'NZ-RCP') : undefined;
    const name = parsed.data.isAnonymous ? 'Anonymous Contributor' : parsed.data.contributorName.trim() || 'Unnamed Contributor';
    const id = `inc-${crypto.randomUUID().slice(0, 8)}`;

    let journalEntryId: string | undefined;
    if (localState.settings.autoPostIncomeToLedger && localState.accounts.length > 0) {
      const debitAcc = localState.accounts.find((a) => a.code === (parsed.data.paymentMethod === 'Cash' ? '1010' : parsed.data.paymentMethod === 'Mobile Money' ? '1120' : '1110')) ?? localState.accounts.find((a) => a.accountType === 'Asset');
      const creditAcc = localState.accounts.find((a) => a.accountType === 'Income');
      if (debitAcc && creditAcc) {
        const jeId = `je-${crypto.randomUUID().slice(0, 8)}`;
        localState.journalEntries.unshift({
          id: jeId,
          entryNo: makeRef('JE'),
          entryDate: parsed.data.transactionDate,
          entryType: 'Income',
          description: `${parsed.data.category} — ${name}`,
          referenceNo: refNo,
          status: 'Posted',
          postedBy: caller.fullName,
          postedAt: new Date().toISOString(),
          createdBy: caller.fullName,
          createdAt: new Date().toISOString(),
          lines: [
            { id: `jl-${crypto.randomUUID().slice(0, 6)}`, entryId: jeId, accountId: debitAcc.id, fundId: parsed.data.fundId, departmentName: parsed.data.departmentName, description: parsed.data.category, debitPesewas: amountPesewas, creditPesewas: 0 },
            { id: `jl-${crypto.randomUUID().slice(0, 6)}`, entryId: jeId, accountId: creditAcc.id, fundId: parsed.data.fundId, departmentName: parsed.data.departmentName, description: name, debitPesewas: 0, creditPesewas: amountPesewas },
          ],
        });
        journalEntryId = jeId;
      }
    }

    localState.incomeRecords.unshift({
      id,
      referenceNo: refNo,
      receiptRef,
      memberId: parsed.data.isAnonymous ? undefined : parsed.data.memberId,
      contributorName: name,
      isAnonymous: parsed.data.isAnonymous,
      category: parsed.data.category,
      paymentMethod: parsed.data.paymentMethod,
      amountPesewas,
      currency: 'GHS',
      transactionDate: parsed.data.transactionDate,
      fundId: parsed.data.fundId,
      bankAccountId: parsed.data.bankAccountId,
      departmentName: parsed.data.departmentName,
      projectName: parsed.data.projectName,
      notes: parsed.data.notes,
      status: 'Posted',
      journalEntryId,
      createdBy: caller.fullName,
      createdAt: new Date().toISOString(),
    });

    if (parsed.data.bankAccountId) {
      localState.bankMovements.unshift({
        id: `bm-${crypto.randomUUID().slice(0, 8)}`,
        bankAccountId: parsed.data.bankAccountId,
        movementDate: parsed.data.transactionDate,
        movementType: 'Deposit',
        amountPesewas,
        referenceNo: refNo,
        description: `${parsed.data.category} — ${name}`,
        sourceEntityType: 'income',
        sourceEntityId: id,
        reconciled: false,
        createdAt: new Date().toISOString(),
      });
    }

    if (receiptRef) {
      localState.receipts.unshift({
        id: `rcp-${crypto.randomUUID().slice(0, 8)}`,
        receiptRef,
        receiptType: parsed.data.receiptType,
        sourceType: 'Income',
        sourceId: id,
        payerOrPayeeName: name,
        isAnonymous: parsed.data.isAnonymous,
        category: parsed.data.category,
        paymentMethod: parsed.data.paymentMethod,
        amountPesewas,
        currency: 'GHS',
        transactionDate: parsed.data.transactionDate,
        fundName: localState.funds.find((f) => f.id === parsed.data.fundId)?.name,
        departmentName: parsed.data.departmentName,
        status: 'Issued',
        reprintCount: 0,
        issuedBy: caller.fullName,
        issuedAt: new Date().toISOString(),
      });
    }

    addLocalAudit('POSTED_INCOME', 'finance_income_record', id, `Recorded ${parsed.data.category} (${refNo}) for ${name}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/expenses', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:expense_request');
    if (!caller) return;
    const b = req.body ?? {};
    const amountPesewas = toPesewas(Number(b.amount));
    if (!b.title || !b.payeeName || amountPesewas <= 0) {
      res.status(400).json({ error: 'Title, payee, and positive amount are required.' });
      return;
    }
    if (b.fundId) {
      const fund = localState.funds.find((f) => f.id === b.fundId);
      const balances = computeFundBalances(localState.funds, localState.incomeRecords, localState.expenseRequests);
      const guard = canFundCoverExpense(fund, b.category || 'Other', amountPesewas, balances.get(b.fundId)?.balancePesewas ?? 0, localState.settings.allowNegativeFundSpend);
      if (!guard.allowed) {
        res.status(409).json({ error: guard.reason });
        return;
      }
    }
    const id = `exp-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const refNo = makeRef(localState.settings.voucherPrefix || 'NZ-PV');
    localState.expenseRequests.unshift({
      id,
      referenceNo: refNo,
      title: String(b.title).trim(),
      description: String(b.description ?? '').trim(),
      category: b.category || 'Other',
      payeeName: String(b.payeeName).trim(),
      departmentName: b.departmentName || undefined,
      projectName: b.projectName || undefined,
      fundId: b.fundId || undefined,
      bankAccountId: b.bankAccountId || undefined,
      paymentMethod: b.paymentMethod || 'Bank Transfer',
      amountPesewas,
      currency: 'GHS',
      requestDate: b.requestDate || getAccraToday(),
      dueDate: b.dueDate || undefined,
      status: b.submitNow ? 'Pending Approval' : 'Draft',
      version: 1,
      requestedById: caller.id,
      requestedByName: caller.fullName,
      notes: b.notes || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    addLocalAudit('CREATED_EXPENSE_REQUEST', 'finance_expense_request', id, `Created expense request ${refNo}: ${b.title}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/expenses/:id/:action', async (req, res) => {
    const action = req.params.action as 'submit' | 'approve_l1' | 'approve_final' | 'reject' | 'pay' | 'cancel';
    const permMap: Record<string, FinancePermission> = {
      submit: 'finance:expense_request',
      approve_l1: 'finance:expense_approve_l1',
      approve_final: 'finance:expense_approve_final',
      reject: 'finance:expense_approve_l1',
      pay: 'finance:expense_pay',
      cancel: 'finance:expense_request',
    };
    const caller = await requireFinanceCaller(req, res, permMap[action] ?? 'finance:view');
    if (!caller) return;
    const idx = localState.expenseRequests.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Expense request not found.' });
      return;
    }
    const exp = localState.expenseRequests[idx];
    const check = evaluateExpenseApprovalAction(exp, caller.id, action, localState.settings);
    if (!check.allowed || !check.nextStatus) {
      res.status(409).json({ error: check.reason || 'Action not permitted.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const updated = { ...exp, status: check.nextStatus, updatedAt: nowIso };
    if (action === 'approve_l1') {
      updated.managerApprovedById = caller.id;
      updated.managerApprovedByName = caller.fullName;
      updated.managerApprovedAt = nowIso;
    } else if (action === 'approve_final') {
      updated.finalApprovedById = caller.id;
      updated.finalApprovedByName = caller.fullName;
      updated.finalApprovedAt = nowIso;
    } else if (action === 'reject') {
      updated.rejectedByName = caller.fullName;
      updated.rejectedAt = nowIso;
      updated.rejectionReason = String(req.body?.reason ?? 'Rejected');
    } else if (action === 'pay') {
      updated.paidByName = caller.fullName;
      updated.paidAt = nowIso;
      updated.paymentReference = String(req.body?.paymentReference || makeRef('PAY'));
      if (req.body?.bankAccountId) updated.bankAccountId = req.body.bankAccountId;
    }
    localState.expenseRequests[idx] = updated;
    addLocalAudit(`EXPENSE_${action.toUpperCase()}`, 'finance_expense_request', exp.id, `${exp.referenceNo}: ${exp.status} -> ${check.nextStatus}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/journals', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:ledger_post');
    if (!caller) return;
    const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    const lines = rawLines.map((l: { accountId: string; fundId?: string; departmentName?: string; description?: string; debit: number; credit: number }) => ({
      id: `jl-${crypto.randomUUID().slice(0, 8)}`,
      entryId: '',
      accountId: l.accountId,
      fundId: l.fundId,
      departmentName: l.departmentName,
      description: l.description,
      debitPesewas: toPesewas(l.debit ?? 0),
      creditPesewas: toPesewas(l.credit ?? 0),
    }));
    const valid = validateJournalLines(lines);
    if (!valid.valid) {
      res.status(400).json({ error: valid.error });
      return;
    }
    const jeId = `je-${crypto.randomUUID().slice(0, 8)}`;
    const entryNo = makeRef('JE');
    localState.journalEntries.unshift({
      id: jeId,
      entryNo,
      entryDate: req.body?.entryDate || getAccraToday(),
      entryType: req.body?.entryType || 'Adjustment',
      description: String(req.body?.description || entryNo),
      referenceNo: String(req.body?.referenceNo || entryNo),
      status: 'Posted',
      postedBy: caller.fullName,
      postedAt: new Date().toISOString(),
      createdBy: caller.fullName,
      createdAt: new Date().toISOString(),
      lines: lines.map((l: (typeof lines)[number]) => ({ ...l, entryId: jeId })),
    });
    addLocalAudit('POSTED_JOURNAL_ENTRY', 'finance_journal_entry', jeId, `Posted ${entryNo}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/journals/:id/reverse', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:ledger_reverse');
    if (!caller) return;
    const orig = localState.journalEntries.find((j) => j.id === req.params.id);
    if (!orig || orig.status !== 'Posted') {
      res.status(409).json({ error: 'Only Posted journal entries can be reversed.' });
      return;
    }
    const revId = `je-${crypto.randomUUID().slice(0, 8)}`;
    const revNo = makeRef('REV');
    localState.journalEntries.unshift({
      id: revId,
      entryNo: revNo,
      entryDate: getAccraToday(),
      entryType: 'Reversal',
      description: String(req.body?.reason || `Reversal of ${orig.entryNo}`),
      referenceNo: orig.referenceNo,
      status: 'Posted',
      reversalOfEntryId: orig.id,
      postedBy: caller.fullName,
      postedAt: new Date().toISOString(),
      createdBy: caller.fullName,
      createdAt: new Date().toISOString(),
      lines: orig.lines.map((l) => ({ ...l, id: `jl-${crypto.randomUUID().slice(0, 8)}`, entryId: revId, debitPesewas: l.creditPesewas, creditPesewas: l.debitPesewas })),
    });
    orig.status = 'Reversed';
    orig.reversedByEntryId = revId;
    addLocalAudit('REVERSED_JOURNAL_ENTRY', 'finance_journal_entry', orig.id, `Reversed via ${revNo}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/accounts', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:ledger_post');
    if (!caller) return;
    const b = req.body ?? {};
    if (!b.code || !b.name || !b.accountType) {
      res.status(400).json({ error: 'Code, name, and account type are required.' });
      return;
    }
    localState.accounts.push({
      id: `acc-${crypto.randomUUID().slice(0, 8)}`,
      code: String(b.code).trim(),
      name: String(b.name).trim(),
      accountType: b.accountType,
      subType: b.subType,
      description: b.description,
      isSystem: false,
      isActive: true,
      openingBalancePesewas: toPesewas(Number(b.openingBalance ?? 0)),
      createdAt: new Date().toISOString(),
    });
    addLocalAudit('CREATED_GL_ACCOUNT', 'finance_account', b.code, `Added GL account ${b.code} — ${b.name}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.patch('/periods/:id', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:period_manage');
    if (!caller) return;
    localState.periods = localState.periods.map((p) =>
      p.id === req.params.id
        ? { ...p, status: req.body?.status === 'Closed' ? 'Closed' : 'Open', closedBy: req.body?.status === 'Closed' ? caller.fullName : undefined, closedAt: req.body?.status === 'Closed' ? new Date().toISOString() : undefined }
        : p,
    );
    addLocalAudit('UPDATED_PERIOD', 'finance_accounting_period', req.params.id, `Period marked ${req.body?.status}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/funds', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:fund_manage');
    if (!caller) return;
    const b = req.body ?? {};
    localState.funds.push({
      id: `fund-${crypto.randomUUID().slice(0, 8)}`,
      code: String(b.code || 'FUND').toUpperCase(),
      name: String(b.name || 'Unnamed Fund'),
      fundType: b.fundType || 'General',
      isRestricted: Boolean(b.isRestricted),
      targetAmountPesewas: Math.max(0, toPesewas(Number(b.targetAmount ?? 0))),
      description: b.description,
      status: 'Active',
      createdAt: new Date().toISOString(),
    });
    addLocalAudit('CREATED_FUND', 'finance_fund', b.code, `Created fund ${b.name}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/bank-accounts', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:bank_manage');
    if (!caller) return;
    const b = req.body ?? {};
    localState.bankAccounts.push({
      id: `bank-${crypto.randomUUID().slice(0, 8)}`,
      accountName: String(b.accountName || 'Church Account'),
      accountType: b.accountType || 'Bank',
      institutionName: String(b.institutionName || 'Main Church'),
      accountNumberMasked: String(b.accountNumberMasked || ''),
      currency: 'GHS',
      providerCode: b.providerCode || 'manual',
      providerConfigured: false,
      openingBalancePesewas: toPesewas(Number(b.openingBalance ?? 0)),
      isActive: true,
      createdAt: new Date().toISOString(),
    });
    addLocalAudit('CREATED_BANK_ACCOUNT', 'finance_bank_account', b.accountName, `Added ${b.accountType} account ${b.accountName}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/bank-movements', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:bank_manage');
    if (!caller) return;
    const b = req.body ?? {};
    const amt = toPesewas(Number(b.amount));
    if (amt <= 0) {
      res.status(400).json({ error: 'Amount must be positive.' });
      return;
    }
    const refNo = makeRef('BK');
    const nowIso = new Date().toISOString();
    if (b.movementType === 'Transfer') {
      localState.bankMovements.unshift(
        { id: `bm-${crypto.randomUUID().slice(0, 8)}`, bankAccountId: b.bankAccountId, counterpartyAccountId: b.counterpartyAccountId, movementDate: b.movementDate || getAccraToday(), movementType: 'Transfer Out', amountPesewas: amt, referenceNo: refNo, description: String(b.description || 'Transfer'), reconciled: false, createdAt: nowIso },
        { id: `bm-${crypto.randomUUID().slice(0, 8)}`, bankAccountId: b.counterpartyAccountId, counterpartyAccountId: b.bankAccountId, movementDate: b.movementDate || getAccraToday(), movementType: 'Transfer In', amountPesewas: amt, referenceNo: refNo, description: String(b.description || 'Transfer'), reconciled: false, createdAt: nowIso },
      );
    } else {
      localState.bankMovements.unshift({ id: `bm-${crypto.randomUUID().slice(0, 8)}`, bankAccountId: b.bankAccountId, movementDate: b.movementDate || getAccraToday(), movementType: b.movementType || 'Deposit', amountPesewas: amt, referenceNo: refNo, description: String(b.description || ''), reconciled: false, createdAt: nowIso });
    }
    addLocalAudit('RECORDED_BANK_MOVEMENT', 'finance_bank_movement', refNo, `${b.movementType} ${refNo}`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/reconciliations', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:bank_reconcile');
    if (!caller) return;
    const b = req.body ?? {};
    const stmt = toPesewas(Number(b.statementBalance ?? 0));
    const book = Number(b.bookBalancePesewas ?? 0);
    localState.reconciliations.unshift({
      id: `rec-${crypto.randomUUID().slice(0, 8)}`,
      bankAccountId: b.bankAccountId,
      statementDate: b.statementDate || getAccraToday(),
      statementBalancePesewas: stmt,
      bookBalancePesewas: book,
      differencePesewas: stmt - book,
      status: 'Completed',
      notes: b.notes,
      reconciledBy: caller.fullName,
      reconciledAt: new Date().toISOString(),
    });
    const ids = new Set(Array.isArray(b.reconciledMovementIds) ? b.reconciledMovementIds : []);
    localState.bankMovements = localState.bankMovements.map((m) =>
      ids.has(m.id) ? { ...m, reconciled: true, reconciledAt: new Date().toISOString(), reconciledBy: caller.fullName } : m,
    );
    addLocalAudit('COMPLETED_RECONCILIATION', 'finance_bank_reconciliation', b.bankAccountId, 'Completed manual reconciliation');
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/budgets', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:budget_manage');
    if (!caller) return;
    const b = req.body ?? {};
    const bid = `bud-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    localState.budgets.unshift({
      id: bid,
      name: String(b.name || 'Annual Budget'),
      fiscalYear: Number(b.fiscalYear || new Date().getFullYear()),
      scopeType: b.scopeType || 'Annual',
      scopeName: String(b.scopeName || 'Church-Wide'),
      status: 'Approved',
      version: 1,
      approvedBy: caller.fullName,
      approvedAt: nowIso,
      notes: b.notes,
      createdAt: nowIso,
      updatedAt: nowIso,
      lines: (Array.isArray(b.lines) ? b.lines : []).map((l: { category: string; departmentName?: string; month?: number | null; allocated: number }) => ({
        id: `bl-${crypto.randomUUID().slice(0, 8)}`,
        budgetId: bid,
        category: l.category,
        departmentName: l.departmentName,
        month: l.month ?? null,
        allocatedPesewas: Math.max(0, toPesewas(Number(l.allocated ?? 0))),
      })),
    });
    addLocalAudit('CREATED_BUDGET', 'finance_budget', bid, `Created budget "${b.name}"`);
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/receipts/:id/reprint', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:view');
    if (!caller) return;
    const r = localState.receipts.find((x) => x.id === req.params.id);
    if (!r || r.status === 'Cancelled') {
      res.status(409).json({ error: 'Receipt cannot be reprinted.' });
      return;
    }
    r.reprintCount += 1;
    r.lastReprintedAt = new Date().toISOString();
    addLocalAudit('REPRINTED_RECEIPT', 'finance_receipt', r.id, `Reprinted ${r.receiptRef}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/receipts/:id/cancel', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:receipt_cancel');
    if (!caller) return;
    const r = localState.receipts.find((x) => x.id === req.params.id);
    if (!r) {
      res.status(404).json({ error: 'Receipt not found.' });
      return;
    }
    r.status = 'Cancelled';
    r.cancelledReason = String(req.body?.reason || 'Cancelled');
    r.cancelledBy = caller.fullName;
    r.cancelledAt = new Date().toISOString();
    addLocalAudit('CANCELLED_RECEIPT', 'finance_receipt', r.id, `Cancelled ${r.receiptRef}: ${r.cancelledReason}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/counterparties', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:ledger_post');
    if (!caller) return;
    const b = req.body ?? {};
    localState.counterparties.unshift({
      id: `cp-${crypto.randomUUID().slice(0, 8)}`,
      entryType: b.entryType === 'Receivable' ? 'Receivable' : 'Payable',
      counterpartyName: String(b.counterpartyName || ''),
      description: String(b.description || ''),
      amountPesewas: toPesewas(Number(b.amount ?? 0)),
      paidPesewas: 0,
      dueDate: b.dueDate || getAccraToday(),
      status: 'Open',
      referenceNo: makeRef(b.entryType === 'Receivable' ? 'AR' : 'AP'),
      createdAt: new Date().toISOString(),
    });
    saveLocalFinance();
    res.status(201).json(snapshot());
  });

  router.post('/counterparties/:id/settle', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:ledger_post');
    if (!caller) return;
    const row = localState.counterparties.find((c) => c.id === req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    row.paidPesewas = Math.min(row.amountPesewas, row.paidPesewas + toPesewas(Number(req.body?.amount ?? 0)));
    row.status = row.paidPesewas >= row.amountPesewas ? 'Settled' : 'Partial';
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/staff', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:staff_manage');
    if (!caller) return;
    const { action, id, fullName, email, phone, financeRole, customPermissions } = req.body ?? {};
    const validRoles = ['finance_manager', 'accountant', 'cashier', 'treasurer', 'auditor'];
    const safeRole: FinanceRoleCode = validRoles.includes(financeRole) ? financeRole : 'cashier';
    const nowIso = new Date().toISOString();
    if (action === 'invite') {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const trimmedName = String(fullName || '').trim();
      if (!trimmedName || !normalizedEmail || !normalizedEmail.includes('@')) {
        res.status(400).json({ error: 'Valid full name and email address are required.' });
        return;
      }
      const existing = localState.staffAssignments.find((s) => s.email.toLowerCase() === normalizedEmail);
      if (existing) {
        localState.staffAssignments = localState.staffAssignments.map((s) =>
          s.id === existing.id
            ? {
                ...s,
                fullName: trimmedName,
                phone: phone || s.phone,
                financeRole: safeRole,
                customPermissions: Array.isArray(customPermissions) ? customPermissions : s.customPermissions,
                status: s.status === 'Revoked' ? 'Active' : s.status,
                updatedAt: nowIso,
              }
            : s,
        );
      } else {
        localState.staffAssignments.unshift({
          id: `fst-${crypto.randomUUID().slice(0, 8)}`,
          fullName: trimmedName,
          email: normalizedEmail,
          phone: phone ? String(phone).trim() : undefined,
          financeRole: safeRole,
          customPermissions: Array.isArray(customPermissions) ? customPermissions : [],
          status: 'Active',
          invitedBy: caller.fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    } else if (id) {
      const target = localState.staffAssignments.find((s) => s.id === id);
      if (!target) {
        res.status(404).json({ error: 'Staff assignment not found.' });
        return;
      }
      localState.staffAssignments = localState.staffAssignments.map((s) => {
        if (s.id !== id) return s;
        if (action === 'suspend') return { ...s, status: 'Suspended', updatedAt: nowIso };
        if (action === 'reactivate' || action === 'activate') return { ...s, status: 'Active', updatedAt: nowIso };
        if (action === 'revoke') return { ...s, status: 'Revoked', updatedAt: nowIso };
        return {
          ...s,
          fullName: fullName ? String(fullName).trim() : s.fullName,
          phone: phone !== undefined ? (String(phone).trim() || undefined) : s.phone,
          financeRole: validRoles.includes(financeRole) ? financeRole : s.financeRole,
          customPermissions: Array.isArray(customPermissions) ? customPermissions : s.customPermissions,
          updatedAt: nowIso,
        };
      });
    } else {
      res.status(400).json({ error: 'Invalid staff management action.' });
      return;
    }
    addLocalAudit(`FINANCE_STAFF_${String(action).toUpperCase()}`, 'finance_role_assignment', id || email, `Finance staff action: ${action}`);
    saveLocalFinance();
    res.json(snapshot());
  });

  router.patch('/settings', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:settings_manage');
    if (!caller) return;
    localState.settings = { ...localState.settings, ...(req.body ?? {}), updatedAt: new Date().toISOString() };
    addLocalAudit('UPDATED_FINANCE_SETTINGS', 'finance_settings', undefined, 'Updated Finance Portal settings');
    saveLocalFinance();
    res.json(snapshot());
  });

  router.post('/migration/import', async (req, res) => {
    const caller = await requireFinanceCaller(req, res, 'finance:migration_run');
    if (!caller) return;
    const { fileName, rows, notes } = req.body ?? {};
    const validRows = (Array.isArray(rows) ? rows : []).filter((r: { selected?: boolean; errors?: string[]; isDuplicate?: boolean }) => r.selected && (!r.errors || r.errors.length === 0) && !r.isDuplicate);
    let importedCount = 0;
    for (const r of validRows) {
      const refNo = r.referenceNo || makeRef('MIG');
      if (r.type === 'Income') {
        localState.incomeRecords.unshift({
          id: `inc-${crypto.randomUUID().slice(0, 8)}`,
          referenceNo: refNo,
          contributorName: r.contributorOrPayee || 'Migrated Record',
          isAnonymous: !r.contributorOrPayee,
          category: r.category || 'Other Income',
          paymentMethod: r.paymentMethod || 'Other',
          amountPesewas: Number(r.amountPesewas || 0),
          currency: 'GHS',
          transactionDate: r.date,
          departmentName: r.departmentName,
          notes: `[Migrated from ${fileName}] ${r.description}`,
          status: 'Posted',
          createdBy: caller.fullName,
          createdAt: new Date().toISOString(),
        });
      } else {
        localState.expenseRequests.unshift({
          id: `exp-${crypto.randomUUID().slice(0, 8)}`,
          referenceNo: refNo,
          title: r.description,
          description: `Migrated from ${fileName}`,
          category: r.category || 'Other',
          payeeName: r.contributorOrPayee || 'Migrated Payee',
          departmentName: r.departmentName,
          paymentMethod: r.paymentMethod || 'Other',
          amountPesewas: Number(r.amountPesewas || 0),
          currency: 'GHS',
          requestDate: r.date,
          status: 'Paid',
          version: 1,
          requestedById: caller.id,
          requestedByName: caller.fullName,
          paidByName: caller.fullName,
          paidAt: `${r.date}T12:00:00Z`,
          paymentReference: refNo,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      importedCount += 1;
    }
    localState.migrationBatches.unshift({
      id: `mig-${crypto.randomUUID().slice(0, 8)}`,
      fileName: String(fileName || 'import.csv'),
      totalRows: Array.isArray(rows) ? rows.length : 0,
      validRows: validRows.length,
      errorRows: 0,
      duplicateRows: 0,
      importedRows: importedCount,
      status: 'Imported',
      uploadedBy: caller.fullName,
      approvedBy: caller.fullName,
      notes,
      createdAt: new Date().toISOString(),
    });
    addLocalAudit('IMPORTED_MIGRATION_BATCH', 'finance_migration_batch', fileName, `Imported ${importedCount} rows`);
    saveLocalFinance();
    res.json({ importedCount, data: snapshot() });
  });

  return router;
}
