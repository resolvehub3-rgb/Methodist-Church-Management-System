import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  canRoleAccessIntelligenceDomain,
  PASTORAL_AGGREGATE_ALLOWED_ROLES,
  type IntelligenceAnalysisSnapshot,
  type IntelligenceDomain,
  type IntelligenceHistoryEntry,
  type IntelligenceInsight,
  type IntelligenceReviewStatus,
} from '../src/types/intelligence.ts';
import type { FinanceWorkspaceData } from '../src/types/finance.ts';
import type { GraceHubStore } from '../src/types/gracehub.ts';
import {
  analyzeChurchIntelligence,
  analyzeFinanceIntelligence,
  buildRecommendedActions,
  sanitizeUntrustedText,
} from '../src/utils/intelligenceEngine.ts';
import { getAccraToday } from '../src/utils/financeEngine.ts';
import { answerIntelligenceQuestion, synthesizeBriefing } from './intelligenceService.ts';

interface MountIntelligenceRoutesOptions {
  dataDir: string;
  getLocalStore: () => GraceHubStore;
}

interface IntelligenceCaller {
  userId: string;
  churchId: string;
  fullName: string;
  email: string;
  roleCode: string;
  hasActiveFinanceAssignment: boolean;
}

function getSupabaseAdmin() {
  const url = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !url.startsWith('http') || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const domainSchema = z.enum(['church', 'finance']);

const askSchema = z.object({
  domain: domainSchema,
  question: z.string().trim().min(2).max(500),
  pageContext: z.string().trim().max(60).optional().default('dashboard'),
});

const analyzeSchema = z.object({
  domain: domainSchema,
  forceRefresh: z.boolean().optional().default(true),
});

const acknowledgeSchema = z.object({
  domain: domainSchema,
  insightKey: z.string().trim().min(2).max(160),
  status: z.enum(['Open', 'Acknowledged', 'Dismissed']),
  notes: z.string().trim().max(300).optional(),
});

// Simple per-user rate limiter & 5-minute analysis cache
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const snapshotCache = new Map<string, { snapshot: IntelligenceAnalysisSnapshot; expiresAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 15 * 1000;

function checkRateLimit(key: string, maxRequests: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export function createIntelligenceRouter(options: MountIntelligenceRoutesOptions): express.Router {
  const router = express.Router();
  const localFinPath = path.resolve(options.dataDir, 'nazareth-finance-store.json');
  const localAiHistory: Array<{ churchId: string; entry: IntelligenceHistoryEntry }> = [];
  const localAcks = new Map<string, { status: IntelligenceReviewStatus; reviewedBy: string; reviewedAt: string }>();

  function loadLocalFinance(): FinanceWorkspaceData | null {
    try {
      if (fs.existsSync(localFinPath)) {
        return JSON.parse(fs.readFileSync(localFinPath, 'utf8')) as FinanceWorkspaceData;
      }
    } catch {
      // ignore corrupted file
    }
    return null;
  }

  async function requireCaller(
    req: Request,
    res: Response,
    domain: IntelligenceDomain,
  ): Promise<IntelligenceCaller | null> {
    const adminSb = getSupabaseAdmin();
    if (!adminSb) {
      const store = options.getLocalStore();
      const roleCode = store.currentUser.roleCode || 'church_admin';
      if (!canRoleAccessIntelligenceDomain(roleCode, domain)) {
        res.status(403).json({ error: `Permission denied: your role cannot access ${domain} intelligence.` });
        return null;
      }
      return {
        userId: store.currentUser.id || 'local-admin',
        churchId: 'local-church',
        fullName: store.currentUser.fullName || 'Administrator',
        email: store.currentUser.email || '',
        roleCode,
        hasActiveFinanceAssignment: false,
      };
    }

    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required to access Nazareth Intelligence.' });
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
      res.status(403).json({ error: 'Active church profile is required.' });
      return null;
    }

    let hasActiveFinanceAssignment = false;
    if (domain === 'finance' && !canRoleAccessIntelligenceDomain(prof.role_code, 'finance')) {
      const { data: assign } = await adminSb
        .from('finance_role_assignments')
        .select('id')
        .eq('church_id', prof.church_id)
        .or(`user_id.eq.${prof.id},email.ilike.${prof.email}`)
        .eq('status', 'Active')
        .maybeSingle();
      hasActiveFinanceAssignment = Boolean(assign);
    }

    if (!canRoleAccessIntelligenceDomain(prof.role_code, domain, hasActiveFinanceAssignment)) {
      res.status(403).json({
        error:
          domain === 'finance'
            ? 'Permission denied: Financial Intelligence requires an authorized finance or administrator role.'
            : 'Permission denied: Church Intelligence is restricted to authorized church administration staff.',
      });
      return null;
    }

    return {
      userId: prof.id,
      churchId: prof.church_id,
      fullName: prof.full_name || prof.email,
      email: prof.email,
      roleCode: prof.role_code,
      hasActiveFinanceAssignment,
    };
  }

  async function applyAcknowledgements(
    caller: IntelligenceCaller,
    domain: IntelligenceDomain,
    insights: IntelligenceInsight[],
  ): Promise<IntelligenceInsight[]> {
    const adminSb = getSupabaseAdmin();
    const ackMap = new Map<string, { status: IntelligenceReviewStatus; reviewedBy: string; reviewedAt: string }>();

    const prefix = `${caller.churchId}:${domain}:`;
    if (adminSb) {
      const { data, error } = await adminSb
        .from('ai_intelligence_acknowledgements')
        .select('insight_key, status, reviewed_by_name, reviewed_at')
        .eq('church_id', caller.churchId)
        .eq('domain', domain);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          ackMap.set(row.insight_key, {
            status: row.status as IntelligenceReviewStatus,
            reviewedBy: row.reviewed_by_name,
            reviewedAt: row.reviewed_at,
          });
        }
      } else if (isMissingTableError(error)) {
        for (const [k, v] of localAcks.entries()) {
          if (k.startsWith(prefix)) {
            ackMap.set(k.slice(prefix.length), v);
          }
        }
      }
    } else {
      for (const [k, v] of localAcks.entries()) {
        if (k.startsWith(prefix)) {
          ackMap.set(k.slice(prefix.length), v);
        }
      }
    }

    return insights.map((ins) => {
      const ack = ackMap.get(ins.key);
      if (!ack) return ins;
      return {
        ...ins,
        reviewStatus: ack.status,
        reviewedBy: ack.reviewedBy,
        reviewedAt: ack.reviewedAt,
      };
    });
  }

  async function computeChurchData(caller: IntelligenceCaller) {
    const todayIso = getAccraToday();
    const includePastoralAggregates = PASTORAL_AGGREGATE_ALLOWED_ROLES.includes(caller.roleCode);
    const adminSb = getSupabaseAdmin();

    if (!adminSb) {
      const store = options.getLocalStore();
      const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
      const pastoralSummary = includePastoralAggregates
        ? {
            openCount: store.prayerRequests.filter((p) =>
              ['New', 'Under Prayer', 'In Progress'].includes(p.status),
            ).length,
            overdueFollowUps: store.prayerRequests.filter(
              (p) => ['New', 'Under Prayer', 'In Progress'].includes(p.status) && p.date < cutoff,
            ).length,
            answeredCount: store.prayerRequests.filter((p) => p.status === 'Answered').length,
          }
        : undefined;

      const auditCutoff = Date.now() - 30 * 86_400_000;
      const auditActionsLast30Days = store.auditLogs.filter(
        (a) => new Date(a.createdAt).getTime() >= auditCutoff,
      ).length;

      return {
        churchName: store.churchSettings.churchName || 'Nazareth',
        result: analyzeChurchIntelligence({
          todayIso,
          churchName: store.churchSettings.churchName || 'Nazareth',
          includePastoralAggregates,
          branches: store.churchSettings.branches.map((b) => ({ name: b.name })),
          members: store.members.map((m) => ({
            id: m.id,
            status: m.status,
            dateJoined: m.dateJoined,
            branch: m.branch,
            phone: m.phone,
            email: m.email,
            ministry: m.ministry,
          })),
          ministries: store.ministries.map((m) => ({
            id: m.id,
            name: m.name,
            status: m.status,
            leaderName: m.leaderName,
            meetingSchedule: m.meetingSchedule,
            memberIds: m.memberIds,
          })),
          events: store.events.map((e) => ({
            id: e.id,
            title: e.title,
            date: e.date,
            status: e.status,
            attendeesCount: e.attendeesCount,
            ministry: e.ministry,
          })),
          attendance: store.attendance.map((a) => ({
            id: a.id,
            serviceDate: a.date,
            serviceType: a.serviceType,
            branch: a.branch,
            presentCount: a.presentMemberIds.length,
            visitorsCount: a.visitorsCount,
            firstTimersCount: a.firstTimersCount,
            totalRegisteredSnapshot: a.totalRegisteredSnapshot,
          })),
          volunteers: store.volunteers.map((v) => ({ id: v.id, status: v.status })),
          volunteerAssignments: store.volunteerAssignments.map((a) => ({
            id: a.id,
            dutyDate: a.dutyDate,
            status: a.status,
          })),
          staffUsers: store.users.map((u) => ({ id: u.id, isActive: u.isActive, roleCode: u.roleCode })),
          pastoralSummary,
          auditActionsLast30Days,
        }),
      };
    }

    // Parallel minimum-privilege Supabase queries (ZERO confidential prayer text or internal notes selected!)
    const [
      churchRes,
      branchesRes,
      membersRes,
      ministriesRes,
      minMembersRes,
      eventsRes,
      servicesRes,
      attRes,
      volunteersRes,
      volAssignRes,
      profilesRes,
      auditRes,
      prayerRes,
    ] = await Promise.all([
      adminSb.from('churches').select('name').eq('id', caller.churchId).maybeSingle(),
      adminSb.from('branches').select('name').eq('church_id', caller.churchId),
      adminSb
        .from('members')
        .select('id, status, date_joined, branch_name, phone, email, ministry_name')
        .eq('church_id', caller.churchId),
      adminSb
        .from('ministries')
        .select('id, name, status, leader_name, meeting_schedule')
        .eq('church_id', caller.churchId),
      adminSb.from('ministry_members').select('ministry_id, member_id'),
      adminSb
        .from('events')
        .select('id, title, event_date, status, attendees_count')
        .eq('church_id', caller.churchId),
      adminSb
        .from('services')
        .select('id, service_date, service_type, branch_name, visitors_count, first_timers_count, expected_members')
        .eq('church_id', caller.churchId),
      adminSb.from('attendance').select('service_id, status'),
      adminSb.from('volunteers').select('id, status').eq('church_id', caller.churchId),
      adminSb.from('volunteer_assignments').select('id, volunteer_id, duty_date, status'),
      adminSb.from('profiles').select('id, is_active, role_code').eq('church_id', caller.churchId),
      adminSb
        .from('audit_logs')
        .select('id', { count: 'exact', head: true })
        .eq('church_id', caller.churchId)
        .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()),
      includePastoralAggregates
        ? adminSb
            .from('prayer_requests')
            .select('status, requested_at')
            .eq('church_id', caller.churchId)
        : Promise.resolve({ data: [] as Array<{ status: string; requested_at: string }> }),
    ]);

    const churchName = churchRes.data?.name || 'Nazareth';
    const ministryIdsSet = new Set((ministriesRes.data ?? []).map((m) => m.id));
    const ministryMembersMap = new Map<string, string[]>();
    for (const mm of minMembersRes.data ?? []) {
      if (!ministryIdsSet.has(mm.ministry_id)) continue;
      const list = ministryMembersMap.get(mm.ministry_id) ?? [];
      list.push(mm.member_id);
      ministryMembersMap.set(mm.ministry_id, list);
    }

    const serviceIdsSet = new Set((servicesRes.data ?? []).map((s) => s.id));
    const presentByService = new Map<string, number>();
    for (const a of attRes.data ?? []) {
      if (!serviceIdsSet.has(a.service_id)) continue;
      if (a.status === 'Present') {
        presentByService.set(a.service_id, (presentByService.get(a.service_id) ?? 0) + 1);
      }
    }

    const volIdsSet = new Set((volunteersRes.data ?? []).map((v) => v.id));
    const filteredAssignments = (volAssignRes.data ?? []).filter((a) => volIdsSet.has(a.volunteer_id));

    const cutoffIso = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const prayerRows = prayerRes.data ?? [];
    const pastoralSummary = includePastoralAggregates
      ? {
          openCount: prayerRows.filter((p) => ['New', 'Under Prayer', 'In Progress'].includes(p.status)).length,
          overdueFollowUps: prayerRows.filter(
            (p) => ['New', 'Under Prayer', 'In Progress'].includes(p.status) && p.requested_at < cutoffIso,
          ).length,
          answeredCount: prayerRows.filter((p) => p.status === 'Answered').length,
        }
      : undefined;

    return {
      churchName,
      result: analyzeChurchIntelligence({
        todayIso,
        churchName,
        includePastoralAggregates,
        branches: (branchesRes.data ?? []).map((b) => ({ name: b.name })),
        members: (membersRes.data ?? []).map((m) => ({
          id: m.id,
          status: m.status,
          dateJoined: m.date_joined || '',
          branch: m.branch_name || '',
          phone: m.phone || '',
          email: m.email || '',
          ministry: m.ministry_name || '',
        })),
        ministries: (ministriesRes.data ?? []).map((m) => ({
          id: m.id,
          name: m.name,
          status: m.status,
          leaderName: m.leader_name || '',
          meetingSchedule: m.meeting_schedule || '',
          memberIds: ministryMembersMap.get(m.id) ?? [],
        })),
        events: (eventsRes.data ?? []).map((e) => ({
          id: e.id,
          title: e.title,
          date: e.event_date || '',
          status: e.status,
          attendeesCount: Number(e.attendees_count ?? 0),
        })),
        attendance: (servicesRes.data ?? []).map((s) => ({
          id: s.id,
          serviceDate: s.service_date || '',
          serviceType: s.service_type || 'Sunday Service',
          branch: s.branch_name || '',
          presentCount: presentByService.get(s.id) ?? 0,
          visitorsCount: Number(s.visitors_count ?? 0),
          firstTimersCount: Number(s.first_timers_count ?? 0),
          totalRegisteredSnapshot: Number(s.expected_members ?? 0),
        })),
        volunteers: (volunteersRes.data ?? []).map((v) => ({ id: v.id, status: v.status })),
        volunteerAssignments: filteredAssignments.map((a) => ({
          id: a.id,
          dutyDate: a.duty_date || '',
          status: a.status,
        })),
        staffUsers: (profilesRes.data ?? []).map((p) => ({
          id: p.id,
          isActive: Boolean(p.is_active),
          roleCode: p.role_code,
        })),
        pastoralSummary,
        auditActionsLast30Days: auditRes.count ?? 0,
      }),
    };
  }

  async function computeFinanceData(caller: IntelligenceCaller) {
    const todayIso = getAccraToday();
    const adminSb = getSupabaseAdmin();

    if (!adminSb) {
      const store = options.getLocalStore();
      const fin = loadLocalFinance();
      return {
        churchName: store.churchSettings.churchName || 'Nazareth',
        result: analyzeFinanceIntelligence({
          todayIso,
          accounts: fin?.accounts ?? [],
          funds: fin?.funds ?? [],
          bankAccounts: fin?.bankAccounts ?? [],
          journalEntries: fin?.journalEntries ?? [],
          incomeRecords: fin?.incomeRecords ?? [],
          expenseRequests: fin?.expenseRequests ?? [],
          budgets: fin?.budgets ?? [],
          pledges: store.pledges.map((p) => ({
            pledgedAmount: p.pledgedAmount,
            paidAmount: p.paidAmount,
            status: p.status,
          })),
        }),
      };
    }

    const [
      churchRes,
      accRes,
      fundRes,
      bankRes,
      jeRes,
      jlRes,
      incRes,
      expRes,
      budRes,
      blRes,
      pledgeRes,
    ] = await Promise.all([
      adminSb.from('churches').select('name').eq('id', caller.churchId).maybeSingle(),
      adminSb.from('finance_accounts').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_funds').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_bank_accounts').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_journal_entries').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_journal_lines').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_income_records').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_expense_requests').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_budgets').select('*').eq('church_id', caller.churchId),
      adminSb.from('finance_budget_lines').select('*').eq('church_id', caller.churchId),
      adminSb.from('pledges').select('pledged_amount, paid_amount, status').eq('church_id', caller.churchId),
    ]);

    const linesByEntry = new Map<string, Array<{
      id: string;
      entryId: string;
      accountId: string;
      fundId?: string;
      departmentName?: string;
      description?: string;
      debitPesewas: number;
      creditPesewas: number;
    }>>();
    for (const ln of jlRes.data ?? []) {
      const list = linesByEntry.get(ln.entry_id) ?? [];
      list.push({
        id: ln.id,
        entryId: ln.entry_id,
        accountId: ln.account_id,
        fundId: ln.fund_id ?? undefined,
        departmentName: ln.department_name ?? undefined,
        description: ln.description ?? undefined,
        debitPesewas: Number(ln.debit_pesewas ?? 0),
        creditPesewas: Number(ln.credit_pesewas ?? 0),
      });
      linesByEntry.set(ln.entry_id, list);
    }

    const linesByBudget = new Map<string, Array<{
      id: string;
      budgetId: string;
      category: string;
      allocatedPesewas: number;
    }>>();
    for (const bl of blRes.data ?? []) {
      const list = linesByBudget.get(bl.budget_id) ?? [];
      list.push({
        id: bl.id,
        budgetId: bl.budget_id,
        category: bl.category,
        allocatedPesewas: Number(bl.allocated_pesewas ?? 0),
      });
      linesByBudget.set(bl.budget_id, list);
    }

    const churchName = churchRes.data?.name || 'Nazareth';
    return {
      churchName,
      result: analyzeFinanceIntelligence({
        todayIso,
        accounts: (accRes.data ?? []).map((a) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          accountType: a.account_type,
          isSystem: Boolean(a.is_system),
          isActive: Boolean(a.is_active),
          openingBalancePesewas: Number(a.opening_balance_pesewas ?? 0),
          createdAt: a.created_at ?? '',
        })),
        funds: (fundRes.data ?? []).map((f) => ({
          id: f.id,
          code: f.code,
          name: f.name,
          fundType: f.fund_type,
          isRestricted: Boolean(f.is_restricted),
          targetAmountPesewas: Number(f.target_amount_pesewas ?? 0),
          status: f.status,
          createdAt: f.created_at ?? '',
        })),
        bankAccounts: (bankRes.data ?? []).map((b) => ({
          id: b.id,
          accountName: b.account_name,
          accountType: b.account_type,
          institutionName: b.institution_name || 'Main Church',
          accountNumberMasked: b.account_number_masked || '',
          currency: b.currency || 'GHS',
          providerCode: b.provider_code ?? 'manual',
          providerConfigured: Boolean(b.provider_configured),
          linkedGlAccountId: b.linked_gl_account_id ?? undefined,
          openingBalancePesewas: Number(b.opening_balance_pesewas ?? 0),
          isActive: Boolean(b.is_active),
          createdAt: b.created_at ?? '',
        })),
        journalEntries: (jeRes.data ?? []).map((j) => ({
          id: j.id,
          entryNo: j.entry_no,
          entryDate: j.entry_date,
          entryType: j.entry_type,
          description: j.description,
          referenceNo: j.reference_no ?? undefined,
          status: j.status,
          createdBy: j.created_by ?? '',
          createdAt: j.created_at ?? '',
          lines: linesByEntry.get(j.id) ?? [],
        })),
        incomeRecords: (incRes.data ?? []).map((r) => ({
          id: r.id,
          referenceNo: r.reference_no,
          contributorName: r.contributor_name,
          isAnonymous: Boolean(r.is_anonymous),
          category: r.category,
          paymentMethod: r.payment_method,
          amountPesewas: Number(r.amount_pesewas ?? 0),
          currency: r.currency || 'GHS',
          transactionDate: r.transaction_date,
          departmentName: r.department_name ?? undefined,
          projectName: r.project_name ?? undefined,
          status: r.status,
          createdBy: r.created_by ?? '',
          createdAt: r.created_at ?? '',
        })),
        expenseRequests: (expRes.data ?? []).map((e) => ({
          id: e.id,
          referenceNo: e.reference_no,
          title: e.title,
          description: e.description || '',
          category: e.category,
          payeeName: e.payee_name,
          departmentName: e.department_name ?? undefined,
          projectName: e.project_name ?? undefined,
          fundId: e.fund_id ?? undefined,
          bankAccountId: e.bank_account_id ?? undefined,
          paymentMethod: e.payment_method,
          amountPesewas: Number(e.amount_pesewas ?? 0),
          currency: e.currency || 'GHS',
          requestDate: e.request_date,
          paidAt: e.paid_at ?? undefined,
          status: e.status,
          version: Number(e.version ?? 1),
          requestedById: e.requested_by_id ?? '',
          requestedByName: e.requested_by_name ?? '',
          createdAt: e.created_at ?? '',
          updatedAt: e.updated_at ?? '',
        })),
        budgets: (budRes.data ?? []).map((b) => ({
          id: b.id,
          name: b.name,
          fiscalYear: Number(b.fiscal_year),
          scopeType: b.scope_type,
          scopeName: b.scope_name,
          status: b.status,
          version: Number(b.version ?? 1),
          createdAt: b.created_at ?? '',
          updatedAt: b.updated_at ?? '',
          lines: linesByBudget.get(b.id) ?? [],
        })),
        pledges: (pledgeRes.data ?? []).map((p) => ({
          pledgedAmount: Number(p.pledged_amount ?? 0),
          paidAmount: Number(p.paid_amount ?? 0),
          status: p.status,
        })),
      }),
    };
  }

  async function persistRunAndAudit(
    caller: IntelligenceCaller,
    snapshot: IntelligenceAnalysisSnapshot,
    action: string,
    pageContext?: string,
    questionSummary?: string,
    errorMessage?: string,
  ): Promise<void> {
    const recordLocalHistory = () => {
      localAiHistory.unshift({
        churchId: caller.churchId,
        entry: {
          id: `ai-hist-${crypto.randomUUID().slice(0, 8)}`,
          domain: snapshot.domain,
          actorName: caller.fullName,
          actorRole: caller.roleCode,
          action,
          pageContext,
          questionSummary,
          modelUsed: snapshot.modelUsed,
          status: snapshot.aiEnhanced ? 'Completed' : 'Deterministic Fallback',
          summary: snapshot.summary,
          insightsCount: snapshot.insights.length,
          createdAt: new Date().toISOString(),
        },
      });
      if (localAiHistory.length > 200) localAiHistory.length = 200;
    };

    const adminSb = getSupabaseAdmin();
    if (!adminSb) {
      recordLocalHistory();
      return;
    }

    try {
      let missingTable = false;
      if (action === 'RUN_ANALYSIS') {
        const { error: runErr } = await adminSb.from('ai_intelligence_runs').insert({
          church_id: caller.churchId,
          domain: snapshot.domain,
          triggered_by: caller.userId,
          actor_name: caller.fullName,
          actor_role: caller.roleCode,
          scope_label: snapshot.scopeLabel,
          reporting_period: snapshot.reportingPeriod,
          model_used: snapshot.modelUsed,
          ai_enhanced: snapshot.aiEnhanced,
          status: snapshot.aiEnhanced ? 'Completed' : 'Deterministic Fallback',
          summary: snapshot.summary,
          metrics: snapshot.domain === 'church' ? snapshot.churchMetrics ?? {} : snapshot.financeMetrics ?? {},
          insights: snapshot.insights,
          forecasts: snapshot.forecasts,
        });
        if (isMissingTableError(runErr)) missingTable = true;
      }
      const { error: auditErr } = await adminSb.from('ai_intelligence_audit_logs').insert({
        church_id: caller.churchId,
        domain: snapshot.domain,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action,
        page_context: pageContext ?? null,
        question_summary: questionSummary ? sanitizeUntrustedText(questionSummary, 160) : null,
        model_used: snapshot.modelUsed,
        status: errorMessage ? 'Error' : snapshot.aiEnhanced ? 'Completed' : 'Deterministic Fallback',
        error_message: errorMessage ?? null,
      });
      if (isMissingTableError(auditErr)) missingTable = true;
      if (missingTable) recordLocalHistory();
    } catch {
      recordLocalHistory();
    }
  }

  async function buildSnapshot(
    caller: IntelligenceCaller,
    domain: IntelligenceDomain,
    useLlm: boolean,
  ): Promise<{ snapshot: IntelligenceAnalysisSnapshot; churchName: string }> {
    if (domain === 'church') {
      const { churchName, result } = await computeChurchData(caller);
      const insightsWithAcks = await applyAcknowledgements(caller, 'church', result.insights);
      const synth = useLlm
        ? await synthesizeBriefing({
            domain: 'church',
            churchName,
            reportingPeriod: result.reportingPeriod,
            deterministicSummary: result.summary,
            insights: insightsWithAcks,
            forecasts: result.forecasts,
            metrics: result.metrics,
          })
        : {
            summary: result.summary,
            modelUsed: 'deterministic-engine',
            aiEnhanced: false,
          };

      const openAlertsCount = insightsWithAcks.filter(
        (i) =>
          i.reviewStatus === 'Open' &&
          (i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical'),
      ).length;

      return {
        churchName,
        snapshot: {
          id: `ai-church-${Date.now()}`,
          domain: 'church',
          scopeLabel: PASTORAL_AGGREGATE_ALLOWED_ROLES.includes(caller.roleCode)
            ? 'Church Administration (Aggregate Pastoral Metrics Included)'
            : 'Church Administration (Standard Scope)',
          generatedAt: new Date().toISOString(),
          reportingPeriod: result.reportingPeriod,
          modelUsed: synth.modelUsed,
          aiEnhanced: synth.aiEnhanced,
          providerNotice: synth.providerNotice,
          summary: synth.summary,
          insights: insightsWithAcks,
          recommendedActions: buildRecommendedActions(insightsWithAcks),
          forecasts: result.forecasts,
          churchMetrics: result.metrics,
          openAlertsCount,
        },
      };
    }

    const { churchName, result } = await computeFinanceData(caller);
    const insightsWithAcks = await applyAcknowledgements(caller, 'finance', result.insights);
    const synth = useLlm
      ? await synthesizeBriefing({
          domain: 'finance',
          churchName,
          reportingPeriod: result.reportingPeriod,
          deterministicSummary: result.summary,
          insights: insightsWithAcks,
          forecasts: result.forecasts,
          metrics: result.metrics,
        })
      : {
          summary: result.summary,
          modelUsed: 'deterministic-engine',
          aiEnhanced: false,
        };

    const openAlertsCount = insightsWithAcks.filter(
      (i) =>
        i.reviewStatus === 'Open' &&
        (i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical'),
    ).length;

    return {
      churchName,
      snapshot: {
        id: `ai-finance-${Date.now()}`,
        domain: 'finance',
        scopeLabel: 'Church Financial Management & Stewardship',
        generatedAt: new Date().toISOString(),
        reportingPeriod: result.reportingPeriod,
        modelUsed: synth.modelUsed,
        aiEnhanced: synth.aiEnhanced,
        providerNotice: synth.providerNotice,
        summary: synth.summary,
        insights: insightsWithAcks,
        recommendedActions: buildRecommendedActions(insightsWithAcks),
        forecasts: result.forecasts,
        financeMetrics: result.metrics,
        openAlertsCount,
      },
    };
  }

  // GET /api/intelligence/summary?domain=church|finance
  router.get('/summary', async (req, res) => {
    const parsed = domainSchema.safeParse(req.query.domain);
    if (!parsed.success) {
      res.status(400).json({ error: 'Query parameter domain must be "church" or "finance".' });
      return;
    }
    const domain = parsed.data;
    const caller = await requireCaller(req, res, domain);
    if (!caller) return;

    const cacheKey = `${caller.churchId}:${domain}:${PASTORAL_AGGREGATE_ALLOWED_ROLES.includes(caller.roleCode) ? 'p' : 'n'}`;
    const cached = snapshotCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const freshInsights = await applyAcknowledgements(caller, domain, cached.snapshot.insights);
      const openAlertsCount = freshInsights.filter(
        (i) =>
          i.reviewStatus === 'Open' &&
          (i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical'),
      ).length;
      res.json({
        ...cached.snapshot,
        insights: freshInsights,
        recommendedActions: buildRecommendedActions(freshInsights),
        openAlertsCount,
        fromCache: true,
      });
      return;
    }

    try {
      const { snapshot } = await buildSnapshot(caller, domain, false);
      snapshotCache.set(cacheKey, { snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to compute intelligence summary.' });
    }
  });

  // POST /api/intelligence/analyze
  router.post('/analyze', async (req, res) => {
    if (!req.headers.authorization?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required to access Nazareth Intelligence.' });
      return;
    }
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid analysis request.' });
      return;
    }
    const { domain, forceRefresh } = parsed.data;
    const caller = await requireCaller(req, res, domain);
    if (!caller) return;

    if (!checkRateLimit(`analyze:${caller.userId}`, 10)) {
      res.status(429).json({ error: 'Too many analysis requests. Please wait a moment and try again.' });
      return;
    }

    const cacheKey = `${caller.churchId}:${domain}:${PASTORAL_AGGREGATE_ALLOWED_ROLES.includes(caller.roleCode) ? 'p' : 'n'}`;
    const cached = snapshotCache.get(cacheKey);
    if (cached && (!forceRefresh || Date.now() - new Date(cached.snapshot.generatedAt).getTime() < REFRESH_COOLDOWN_MS)) {
      res.json({ ...cached.snapshot, fromCache: true });
      return;
    }

    try {
      const { snapshot } = await buildSnapshot(caller, domain, true);
      snapshotCache.set(cacheKey, { snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
      await persistRunAndAudit(caller, snapshot, 'RUN_ANALYSIS');
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Intelligence analysis failed.' });
    }
  });

  // POST /api/intelligence/ask
  router.post('/ask', async (req, res) => {
    if (!req.headers.authorization?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required to access Nazareth Intelligence.' });
      return;
    }
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid question payload.' });
      return;
    }
    const { domain, question, pageContext } = parsed.data;
    const caller = await requireCaller(req, res, domain);
    if (!caller) return;

    if (!checkRateLimit(`ask:${caller.userId}`, 20)) {
      res.status(429).json({ error: 'Question rate limit reached. Please wait a minute before asking again.' });
      return;
    }

    try {
      const { snapshot, churchName } = await buildSnapshot(caller, domain, false);
      const metrics = domain === 'church' ? snapshot.churchMetrics! : snapshot.financeMetrics!;

      const answer = await answerIntelligenceQuestion({
        domain,
        churchName,
        userRole: caller.roleCode,
        pageContext,
        question,
        reportingPeriod: snapshot.reportingPeriod,
        metrics,
        insights: snapshot.insights,
        forecasts: snapshot.forecasts,
      });

      await persistRunAndAudit(
        caller,
        { ...snapshot, modelUsed: answer.modelUsed, aiEnhanced: answer.aiEnhanced },
        'ASK_QUESTION',
        pageContext,
        question,
      );
      res.json(answer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to answer question right now.' });
    }
  });

  // POST /api/intelligence/acknowledge
  router.post('/acknowledge', async (req, res) => {
    if (!req.headers.authorization?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required to access Nazareth Intelligence.' });
      return;
    }
    const parsed = acknowledgeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid acknowledgement payload.' });
      return;
    }
    const { domain, insightKey, status, notes } = parsed.data;
    const caller = await requireCaller(req, res, domain);
    if (!caller) return;

    const nowIso = new Date().toISOString();
    const adminSb = getSupabaseAdmin();
    const ackKey = `${caller.churchId}:${domain}:${insightKey}`;
    let persisted = false;
    if (adminSb) {
      const { error } = await adminSb
        .from('ai_intelligence_acknowledgements')
        .upsert(
          {
            church_id: caller.churchId,
            domain,
            insight_key: insightKey,
            status,
            reviewed_by: caller.userId,
            reviewed_by_name: caller.fullName,
            notes: notes ?? null,
            reviewed_at: nowIso,
          },
          { onConflict: 'church_id,domain,insight_key' },
        );
      if (error) {
        if (isMissingTableError(error)) {
          localAcks.set(ackKey, { status, reviewedBy: caller.fullName, reviewedAt: nowIso });
        } else {
          res.status(400).json({ error: error.message });
          return;
        }
      } else {
        persisted = true;
      }

      const { error: auditErr } = await adminSb.from('ai_intelligence_audit_logs').insert({
        church_id: caller.churchId,
        domain,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action: `INSIGHT_${status.toUpperCase()}`,
        question_summary: insightKey,
        model_used: 'user-review',
        status: 'Completed',
      });
      if (isMissingTableError(auditErr)) {
        localAiHistory.unshift({
          churchId: caller.churchId,
          entry: {
            id: `ai-hist-${crypto.randomUUID().slice(0, 8)}`,
            domain,
            actorName: caller.fullName,
            actorRole: caller.roleCode,
            action: `INSIGHT_${status.toUpperCase()}`,
            questionSummary: insightKey,
            modelUsed: 'user-review',
            status: 'Completed',
            createdAt: nowIso,
          },
        });
        if (localAiHistory.length > 200) localAiHistory.length = 200;
      }
    } else {
      localAcks.set(ackKey, { status, reviewedBy: caller.fullName, reviewedAt: nowIso });
    }

    // Invalidate cache so badges update cleanly
    for (const key of snapshotCache.keys()) {
      if (key.startsWith(`${caller.churchId}:${domain}:`)) {
        snapshotCache.delete(key);
      }
    }

    res.json({
      ok: true,
      insightKey,
      status,
      reviewedBy: caller.fullName,
      reviewedAt: nowIso,
      persisted,
    });
  });

  // GET /api/intelligence/history?domain=church|finance
  router.get('/history', async (req, res) => {
    const parsed = domainSchema.safeParse(req.query.domain);
    if (!parsed.success) {
      res.status(400).json({ error: 'Query parameter domain must be "church" or "finance".' });
      return;
    }
    const domain = parsed.data;
    const caller = await requireCaller(req, res, domain);
    if (!caller) return;

    const adminSb = getSupabaseAdmin();
    if (!adminSb) {
      res.json({
        entries: localAiHistory
          .filter((item) => item.churchId === caller.churchId && item.entry.domain === domain)
          .map((item) => item.entry)
          .slice(0, 50),
      });
      return;
    }

    const [auditRes, runsRes] = await Promise.all([
      adminSb
        .from('ai_intelligence_audit_logs')
        .select('id, domain, actor_name, actor_role, action, page_context, question_summary, model_used, status, created_at')
        .eq('church_id', caller.churchId)
        .eq('domain', domain)
        .order('created_at', { ascending: false })
        .limit(40),
      adminSb
        .from('ai_intelligence_runs')
        .select('id, domain, actor_name, actor_role, model_used, status, summary, insights, created_at')
        .eq('church_id', caller.churchId)
        .eq('domain', domain)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const entries: IntelligenceHistoryEntry[] = [];
    if (!auditRes.error && Array.isArray(auditRes.data)) {
      for (const r of auditRes.data) {
        entries.push({
          id: r.id,
          domain: r.domain as IntelligenceDomain,
          actorName: r.actor_name,
          actorRole: r.actor_role,
          action: r.action,
          pageContext: r.page_context ?? undefined,
          questionSummary: r.question_summary ?? undefined,
          modelUsed: r.model_used,
          status: r.status,
          createdAt: r.created_at,
        });
      }
    }
    if (!runsRes.error && Array.isArray(runsRes.data)) {
      for (const r of runsRes.data) {
        entries.push({
          id: `run-${r.id}`,
          domain: r.domain as IntelligenceDomain,
          actorName: r.actor_name,
          actorRole: r.actor_role,
          action: 'SAVED_BRIEFING',
          modelUsed: r.model_used,
          status: r.status,
          summary: r.summary,
          insightsCount: Array.isArray(r.insights) ? r.insights.length : 0,
          createdAt: r.created_at,
        });
      }
    }

    if (isMissingTableError(auditRes.error) || isMissingTableError(runsRes.error)) {
      for (const item of localAiHistory) {
        if (item.churchId === caller.churchId && item.entry.domain === domain) {
          entries.push(item.entry);
        }
      }
    }

    entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ entries: entries.slice(0, 60) });
  });

  return router;
}
