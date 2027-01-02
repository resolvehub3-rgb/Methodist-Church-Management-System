import type { Donation, DonationCategory, Expense, PaymentMethod } from '../types/gracehub';

export interface FinanceIncomeSyncRow {
  id: string;
  reference_no?: string;
  referenceNo?: string;
  legacy_donation_id?: string | null;
  legacyDonationId?: string | null;
  member_id?: string | null;
  memberId?: string | null;
  contributor_name?: string;
  contributorName?: string;
  is_anonymous?: boolean;
  isAnonymous?: boolean;
  category?: string;
  payment_method?: string;
  paymentMethod?: string;
  amount_pesewas?: number;
  amountPesewas?: number;
  currency?: string;
  transaction_date?: string;
  transactionDate?: string;
  department_name?: string | null;
  departmentName?: string | null;
  project_name?: string | null;
  projectName?: string | null;
  notes?: string | null;
  status?: string;
  created_by?: string | null;
  createdBy?: string | null;
  created_at?: string;
  createdAt?: string;
}

export interface FinanceExpenseSyncRow {
  id: string;
  reference_no?: string;
  referenceNo?: string;
  title?: string;
  category?: string;
  payee_name?: string;
  payeeName?: string;
  payment_method?: string;
  paymentMethod?: string;
  amount_pesewas?: number;
  amountPesewas?: number;
  payment_date?: string | null;
  paymentDate?: string | null;
  paid_at?: string | null;
  paidAt?: string | null;
  request_date?: string;
  requestDate?: string;
  description?: string | null;
  notes?: string | null;
  status?: string;
  approved_by?: string | null;
  approvedBy?: string | null;
  final_approved_by_name?: string | null;
  finalApprovedByName?: string | null;
  manager_approved_by_name?: string | null;
  managerApprovedByName?: string | null;
  paid_by_name?: string | null;
  paidByName?: string | null;
  created_at?: string;
  createdAt?: string;
}

export function mapFinanceIncomeCategory(category?: string): DonationCategory {
  switch (category) {
    case 'Tithes':
      return 'Tithes';
    case 'Offerings':
      return 'Offerings';
    case 'Donations':
      return 'General Donations';
    case 'Building Project':
      return 'Building Fund';
    case 'Fundraising':
      return 'Fundraising';
    case 'Pledges Received':
    case 'Welfare Contributions':
      return 'Special Projects';
    default:
      return 'Other Contributions';
  }
}

export function mapFinancePaymentMethod(method?: string): PaymentMethod {
  switch (method) {
    case 'Mobile Money':
      return 'Mobile Money';
    case 'Bank Transfer':
      return 'Bank Transfer';
    case 'Cash':
      return 'Cash';
    case 'Cheque':
      return 'Cheque';
    case 'Card':
      return 'Card';
    default:
      return 'Other';
  }
}

/**
 * Merges posted Finance Portal income records into the Super Admin donations feed
 * so income entered by finance/account officers appears live on the admin dashboard
 * without double-counting any record sharing the same reference number.
 */
export function mergeFinanceIncomeIntoDonations(
  existingDonations: Donation[],
  incomeRows: FinanceIncomeSyncRow[],
): Donation[] {
  const seenRefs = new Set<string>();
  const seenIds = new Set<string>();

  for (const d of existingDonations) {
    seenIds.add(d.id);
    if (d.referenceNo) seenRefs.add(d.referenceNo.trim().toLowerCase());
  }

  const merged: Donation[] = [...existingDonations];

  for (const row of incomeRows) {
    if (row.status && row.status !== 'Posted') continue;
    const rawId = row.id;
    const synthId = rawId.startsWith('fin-inc-') ? rawId : `fin-inc-${rawId}`;
    const refNo = (row.reference_no ?? row.referenceNo ?? rawId).trim();
    const legacyDonationId = (row.legacy_donation_id ?? row.legacyDonationId ?? '').trim();
    if (
      seenIds.has(synthId) ||
      seenIds.has(rawId) ||
      (legacyDonationId && seenIds.has(legacyDonationId)) ||
      seenRefs.has(refNo.toLowerCase())
    ) {
      continue;
    }

    const isAnonymous = Boolean(row.is_anonymous ?? row.isAnonymous);
    const donorName = isAnonymous
      ? 'Anonymous Contributor'
      : (row.contributor_name ?? row.contributorName ?? '').trim() || 'Contributor';
    const amountPesewas = Number(row.amount_pesewas ?? row.amountPesewas ?? 0);
    if (!Number.isFinite(amountPesewas) || amountPesewas <= 0) continue;

    const createdAt = row.created_at ?? row.createdAt ?? new Date().toISOString();
    const date = row.transaction_date ?? row.transactionDate ?? createdAt.slice(0, 10);
    const categoryRaw = row.category ?? 'Other Income';
    const extraParts: string[] = ['Recorded via Finance Portal'];
    const dept = (row.department_name ?? row.departmentName ?? '').trim();
    const proj = (row.project_name ?? row.projectName ?? '').trim();
    if (categoryRaw !== mapFinanceIncomeCategory(categoryRaw)) extraParts.push(categoryRaw);
    if (dept) extraParts.push(dept);
    if (proj) extraParts.push(proj);
    const rawNotes = (row.notes ?? '').trim();
    const notes = rawNotes ? `${rawNotes} · ${extraParts.join(' · ')}` : extraParts.join(' · ');

    merged.push({
      id: synthId,
      memberId: isAnonymous ? undefined : (row.member_id ?? row.memberId ?? undefined) || undefined,
      donorName,
      category: mapFinanceIncomeCategory(categoryRaw),
      paymentMethod: mapFinancePaymentMethod(row.payment_method ?? row.paymentMethod),
      amount: Math.round(amountPesewas) / 100,
      currency: row.currency || 'GHS',
      referenceNo: refNo,
      date,
      createdAt,
      verificationStatus: 'Verified',
      verifiedBy: (row.created_by ?? row.createdBy ?? undefined) || 'Finance Portal',
      verifiedAt: createdAt,
      notes,
    });

    seenIds.add(synthId);
    seenRefs.add(refNo.toLowerCase());
  }

  return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Merges paid Finance Portal expense requests into the Super Admin expenses list
 * without double-counting any record sharing the same reference number.
 */
export function mergeFinanceExpensesIntoExpenses(
  existingExpenses: Expense[],
  expenseRows: FinanceExpenseSyncRow[],
): Expense[] {
  const seenRefs = new Set<string>();
  const seenIds = new Set<string>();

  for (const e of existingExpenses) {
    seenIds.add(e.id);
    if (e.referenceNo) seenRefs.add(e.referenceNo.trim().toLowerCase());
  }

  const merged: Expense[] = [...existingExpenses];

  for (const row of expenseRows) {
    if (row.status && row.status !== 'Paid') continue;
    const rawId = row.id;
    const synthId = rawId.startsWith('fin-exp-') ? rawId : `fin-exp-${rawId}`;
    const refNo = (row.reference_no ?? row.referenceNo ?? rawId).trim();
    if (seenIds.has(synthId) || seenIds.has(rawId) || seenRefs.has(refNo.toLowerCase())) {
      continue;
    }

    const amountPesewas = Number(row.amount_pesewas ?? row.amountPesewas ?? 0);
    if (!Number.isFinite(amountPesewas) || amountPesewas <= 0) continue;

    const createdAt = row.created_at ?? row.createdAt ?? new Date().toISOString();
    const paidAt = (row.paid_at ?? row.paidAt ?? '').trim();
    const date =
      (row.payment_date ?? row.paymentDate ?? '') ||
      (paidAt ? paidAt.slice(0, 10) : '') ||
      (row.request_date ?? row.requestDate ?? '') ||
      createdAt.slice(0, 10);
    const payee = (row.payee_name ?? row.payeeName ?? '').trim();
    const rawNotes = (row.notes ?? row.description ?? '').trim();
    const notes = [payee ? `Payee: ${payee}` : '', rawNotes, 'Paid via Finance Portal']
      .filter(Boolean)
      .join(' · ');
    const approvedBy =
      (row.final_approved_by_name ?? row.finalApprovedByName ?? '').trim() ||
      (row.manager_approved_by_name ?? row.managerApprovedByName ?? '').trim() ||
      (row.approved_by ?? row.approvedBy ?? '').trim() ||
      (row.paid_by_name ?? row.paidByName ?? '').trim() ||
      'Finance Portal';

    merged.push({
      id: synthId,
      title: (row.title ?? '').trim() || 'Finance Expense',
      category: (row.category ?? '').trim() || 'Other',
      amount: Math.round(amountPesewas) / 100,
      paymentMethod: mapFinancePaymentMethod(row.payment_method ?? row.paymentMethod),
      date,
      referenceNo: refNo,
      approvedBy,
      notes,
      createdAt: paidAt || createdAt,
    });

    seenIds.add(synthId);
    seenRefs.add(refNo.toLowerCase());
  }

  return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
