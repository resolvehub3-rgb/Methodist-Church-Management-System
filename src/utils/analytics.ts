import type {
  ChurchEvent,
  Donation,
  GraceHubStore,
  Member,
  PrayerRequest,
  ServiceAttendanceRecord,
} from '../types/gracehub';

export type DonationPeriod =
  | 'last_30_days'
  | 'last_6_months'
  | 'last_12_months'
  | 'current_year'
  | 'custom';

export interface MonthlyDonationPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g., Dec, Jan, May
  total: number;
  tithes: number;
  offerings: number;
  specialProjects: number;
  isCurrent: boolean;
}

export interface DonationOverviewStats {
  points: MonthlyDonationPoint[];
  totalReceived: number;
  tithes: number;
  offerings: number;
  specialProjects: number;
  otherGiving: number;
  verifiedCount: number;
  pendingCount: number;
  pendingTotal: number;
}

export interface AttendanceSummaryStats {
  averageRate: number; // 0..100
  presentCount: number;
  absentCount: number;
  newMembersCount: number;
  visitorsCount: number;
  firstTimersCount: number;
  deltaFromPreviousMonth: number;
  previousMonthLabel: string;
}

export interface DashboardKPIs {
  totalMembers: number;
  newMembersThisMonth: number;
  memberGrowthPct: number;
  upcomingEventsCount: number;
  eventsThisMonthCount: number;
  currentMonthDonations: number;
  donationChangePct: number;
  activePrayerRequestsCount: number;
  newPrayerRequestsToday: number;
  unreadNotificationsCount: number;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatGHS(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `GH₵ ${safe.toLocaleString('en-GH', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatCompactGHS(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe >= 1_000_000) {
    return `GH₵${(safe / 1_000_000).toFixed(1)}M`;
  }
  if (safe >= 1_000) {
    return `GH₵${Math.round(safe / 1_000)}K`;
  }
  return `GH₵${Math.round(safe)}`;
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getMonthLabel(monthKey: string): string {
  const monthIdx = Number(monthKey.slice(5, 7)) - 1;
  return SHORT_MONTHS[monthIdx] ?? monthKey;
}

export function getFullMonthLabel(monthKey: string): string {
  const monthIdx = Number(monthKey.slice(5, 7)) - 1;
  return FULL_MONTHS[monthIdx] ?? monthKey;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7)) - 1;
  const dt = new Date(Date.UTC(year, month + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatRelativeTime(isoOrDate: string, referenceNow = new Date()): string {
  const target = new Date(isoOrDate);
  if (Number.isNaN(target.getTime())) return isoOrDate;
  const diffMs = Math.max(0, referenceNow.getTime() - target.getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`;
  return isoOrDate.slice(0, 10);
}

export function formatEventDateParts(dateStr: string): { day: string; month: string } {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return { day: '--', month: '---' };
  const monthIdx = Number(parts[1]) - 1;
  return {
    day: String(Number(parts[2])),
    month: (SHORT_MONTHS[monthIdx] ?? '').toUpperCase(),
  };
}

export function getInitials(fullName: string): string {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'GH';
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

export function generateReferenceNo(prefix: 'GH-DON' | 'GH-EXP'): string {
  const rand = Math.floor(100000 + Math.random() * 900000);
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${rand}`;
}

export function computeDashboardKPIs(
  store: Pick<GraceHubStore, 'members' | 'events' | 'donations' | 'prayerRequests' | 'notifications'>,
  todayStr: string,
): DashboardKPIs {
  const currentMonth = getMonthKey(todayStr);
  const prevMonth = shiftMonth(currentMonth, -1);

  const activeMembers = store.members.filter((m: Member) => m.status !== 'Archived');
  const totalMembers = activeMembers.length;
  const newMembersThisMonth = activeMembers.filter((m: Member) => m.dateJoined.startsWith(currentMonth)).length;
  const baseBeforeMonth = Math.max(1, totalMembers - newMembersThisMonth);
  const memberGrowthPct = Math.round((newMembersThisMonth / baseBeforeMonth) * 1000) / 10;

  const upcomingEvents = store.events.filter(
    (e: ChurchEvent) => e.status !== 'Cancelled' && e.status !== 'Completed' && e.date >= todayStr,
  );
  const eventsThisMonthCount = store.events.filter(
    (e: ChurchEvent) => e.status !== 'Cancelled' && e.date.startsWith(currentMonth),
  ).length;

  const verifiedDonations = store.donations.filter((d: Donation) => d.verificationStatus === 'Verified');
  const currentMonthDonations = verifiedDonations
    .filter((d: Donation) => d.date.startsWith(currentMonth))
    .reduce((sum, d) => sum + d.amount, 0);
  const prevMonthDonations = verifiedDonations
    .filter((d: Donation) => d.date.startsWith(prevMonth))
    .reduce((sum, d) => sum + d.amount, 0);

  const donationChangePct =
    prevMonthDonations > 0
      ? Math.round(((currentMonthDonations - prevMonthDonations) / prevMonthDonations) * 1000) / 10
      : currentMonthDonations > 0
        ? 100
        : 0;

  const activePrayerRequests = store.prayerRequests.filter(
    (p: PrayerRequest) => p.status !== 'Answered' && p.status !== 'Archived',
  );
  const newPrayerRequestsToday = store.prayerRequests.filter(
    (p: PrayerRequest) => p.date === todayStr && p.status === 'New',
  ).length;

  const unreadNotificationsCount = store.notifications.filter((n) => !n.isRead).length;

  return {
    totalMembers,
    newMembersThisMonth,
    memberGrowthPct,
    upcomingEventsCount: upcomingEvents.length,
    eventsThisMonthCount,
    currentMonthDonations,
    donationChangePct,
    activePrayerRequestsCount: activePrayerRequests.length,
    newPrayerRequestsToday,
    unreadNotificationsCount,
  };
}

export function computeDonationOverview(
  donations: Donation[],
  period: DonationPeriod,
  referenceDate: string,
  customStart?: string,
  customEnd?: string,
): DonationOverviewStats {
  const currentMonthKey = getMonthKey(referenceDate);
  const currentYear = referenceDate.slice(0, 4);

  const verified = donations.filter((d) => d.verificationStatus === 'Verified');
  const pending = donations.filter((d) => d.verificationStatus === 'Pending');
  const pendingTotal = pending.reduce((sum, d) => sum + d.amount, 0);

  let monthKeys: string[] = [];
  if (period === 'last_6_months') {
    for (let i = -5; i <= 0; i++) monthKeys.push(shiftMonth(currentMonthKey, i));
  } else if (period === 'last_12_months') {
    for (let i = -11; i <= 0; i++) monthKeys.push(shiftMonth(currentMonthKey, i));
  } else if (period === 'current_year') {
    const maxMonth = Number(currentMonthKey.slice(5, 7));
    for (let m = 1; m <= maxMonth; m++) {
      monthKeys.push(`${currentYear}-${String(m).padStart(2, '0')}`);
    }
  } else if (period === 'last_30_days') {
    monthKeys = [shiftMonth(currentMonthKey, -1), currentMonthKey];
  } else if (period === 'custom' && customStart && customEnd && customStart <= customEnd) {
    let cursor = getMonthKey(customStart);
    const endKey = getMonthKey(customEnd);
    let safety = 0;
    while (cursor <= endKey && safety < 24) {
      monthKeys.push(cursor);
      cursor = shiftMonth(cursor, 1);
      safety++;
    }
  } else {
    for (let i = -5; i <= 0; i++) monthKeys.push(shiftMonth(currentMonthKey, i));
  }

  const inPeriod = verified.filter((d) => {
    if (period === 'last_30_days') {
      const refTime = new Date(referenceDate).getTime();
      const dTime = new Date(d.date).getTime();
      const diffDays = (refTime - dTime) / 86_400_000;
      return diffDays >= 0 && diffDays <= 30;
    }
    if (period === 'custom' && customStart && customEnd) {
      return d.date >= customStart && d.date <= customEnd;
    }
    return monthKeys.includes(getMonthKey(d.date));
  });

  const points: MonthlyDonationPoint[] = monthKeys.map((mk) => {
    const rows = inPeriod.filter((d) => getMonthKey(d.date) === mk);
    const tithes = rows.filter((d) => d.category === 'Tithes').reduce((s, r) => s + r.amount, 0);
    const offerings = rows.filter((d) => d.category === 'Offerings').reduce((s, r) => s + r.amount, 0);
    const specialProjects = rows
      .filter((d) => d.category === 'Special Projects' || d.category === 'Building Fund' || d.category === 'Missions' || d.category === 'Fundraising')
      .reduce((s, r) => s + r.amount, 0);
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return {
      monthKey: mk,
      label: getMonthLabel(mk),
      total,
      tithes,
      offerings,
      specialProjects,
      isCurrent: mk === currentMonthKey,
    };
  });

  const tithes = inPeriod.filter((d) => d.category === 'Tithes').reduce((s, r) => s + r.amount, 0);
  const offerings = inPeriod.filter((d) => d.category === 'Offerings').reduce((s, r) => s + r.amount, 0);
  const specialProjects = inPeriod
    .filter((d) => d.category === 'Special Projects' || d.category === 'Building Fund' || d.category === 'Missions' || d.category === 'Fundraising')
    .reduce((s, r) => s + r.amount, 0);
  const totalReceived = inPeriod.reduce((s, r) => s + r.amount, 0);
  const otherGiving = Math.max(0, totalReceived - tithes - offerings - specialProjects);

  return {
    points,
    totalReceived,
    tithes,
    offerings,
    specialProjects,
    otherGiving,
    verifiedCount: inPeriod.length,
    pendingCount: pending.length,
    pendingTotal,
  };
}

export function computeAttendanceSummary(
  records: ServiceAttendanceRecord[],
  referenceDate: string,
): AttendanceSummaryStats {
  const currentMonth = getMonthKey(referenceDate);
  const prevMonth = shiftMonth(currentMonth, -1);

  const curRecords = records.filter((r) => r.date.startsWith(currentMonth));
  const prevRecords = records.filter((r) => r.date.startsWith(prevMonth));

  const sumPresent = (list: ServiceAttendanceRecord[]) =>
    list.reduce((s, r) => s + r.presentMemberIds.length, 0);
  const sumAbsent = (list: ServiceAttendanceRecord[]) =>
    list.reduce((s, r) => s + r.absentMemberIds.length, 0);
  const sumNew = (list: ServiceAttendanceRecord[]) =>
    list.reduce((s, r) => s + r.newMembersCount, 0);
  const sumVisitors = (list: ServiceAttendanceRecord[]) =>
    list.reduce((s, r) => s + r.visitorsCount, 0);
  const sumFirstTimers = (list: ServiceAttendanceRecord[]) =>
    list.reduce((s, r) => s + r.firstTimersCount, 0);

  const calcRate = (list: ServiceAttendanceRecord[]) => {
    const present = sumPresent(list);
    const absent = sumAbsent(list);
    const denom = present + absent;
    if (denom === 0) return 0;
    return Math.round((present / denom) * 100);
  };

  const activeList = curRecords.length > 0 ? curRecords : records;
  const averageRate = calcRate(activeList);
  const prevRate = calcRate(prevRecords);
  const deltaFromPreviousMonth = prevRecords.length > 0 ? averageRate - prevRate : 0;

  return {
    averageRate,
    presentCount: sumPresent(activeList),
    absentCount: sumAbsent(activeList),
    newMembersCount: sumNew(activeList),
    visitorsCount: sumVisitors(activeList),
    firstTimersCount: sumFirstTimers(activeList),
    deltaFromPreviousMonth,
    previousMonthLabel: getFullMonthLabel(prevMonth),
  };
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (value: string | number) => {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseMembersCSV(csvText: string): { valid: Partial<Member>[]; errors: string[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { valid: [], errors: ['CSV file must contain a header row and at least one member row.'] };
  }
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const firstIdx = headers.findIndex((h) => h.includes('first'));
  const lastIdx = headers.findIndex((h) => h.includes('last'));
  const phoneIdx = headers.findIndex((h) => h.includes('phone'));
  const emailIdx = headers.findIndex((h) => h.includes('email'));
  const ministryIdx = headers.findIndex((h) => h.includes('ministry'));
  const branchIdx = headers.findIndex((h) => h.includes('branch'));

  const valid: Partial<Member>[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const firstName = firstIdx >= 0 ? cols[firstIdx] : '';
    const lastName = lastIdx >= 0 ? cols[lastIdx] : '';
    const phone = phoneIdx >= 0 ? cols[phoneIdx] : '';
    if (!firstName || !lastName) {
      errors.push(`Row ${i + 1}: Missing required first or last name.`);
      continue;
    }
    if (!phone) {
      errors.push(`Row ${i + 1}: Missing required phone number for ${firstName} ${lastName}.`);
      continue;
    }
    valid.push({
      firstName,
      lastName,
      phone,
      email: emailIdx >= 0 ? cols[emailIdx] || '' : '',
      ministry: ministryIdx >= 0 ? cols[ministryIdx] || 'General Fellowship' : 'General Fellowship',
      branch: branchIdx >= 0 ? cols[branchIdx] || 'Mamprobi Circuit' : 'Mamprobi Circuit',
      gender: 'Other',
      status: 'New',
      dateJoined: new Date().toISOString().slice(0, 10),
    });
  }
  return { valid, errors };
}

export function validateMemberInput(input: {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
}): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!input.firstName.trim()) errs.firstName = 'First name is required.';
  if (!input.lastName.trim()) errs.lastName = 'Last name is required.';
  if (!input.phone.trim() || input.phone.trim().length < 7) {
    errs.phone = 'Enter a valid phone number.';
  }
  if (input.email && input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errs.email = 'Enter a valid email address.';
  }
  return errs;
}

export function validateDonationInput(input: {
  donorName: string;
  amount: number;
  date: string;
}): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!input.donorName.trim()) errs.donorName = 'Donor name is required.';
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    errs.amount = 'Donation amount must be greater than zero.';
  }
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    errs.date = 'Select a valid transaction date.';
  }
  return errs;
}
