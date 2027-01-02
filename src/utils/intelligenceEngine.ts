import type {
  ChurchIntelligenceMetrics,
  FinanceIntelligenceMetrics,
  IntelligenceActionTarget,
  IntelligenceForecast,
  IntelligenceForecastHorizon,
  IntelligenceForecastPoint,
  IntelligenceInsight,
  IntelligenceRecommendedAction,
  IntelligenceSeverity,
} from '../types/intelligence.ts';
import type {
  FinanceAccount,
  FinanceBankAccount,
  FinanceBudget,
  FinanceExpenseRequest,
  FinanceFund,
  FinanceIncomeRecord,
  FinanceJournalEntry,
} from '../types/finance.ts';
import {
  computeBudgetUtilization,
  computeFundBalances,
  formatGHS as formatPesewasGHS,
} from './financeEngine.ts';

// ---------------------------------------------------------------------------
// Minimal raw inputs accepted by the deterministic intelligence engine
// (Strictly aggregate / non-confidential pastoral fields only)
// ---------------------------------------------------------------------------

export interface ChurchIntelligenceInput {
  todayIso: string; // YYYY-MM-DD
  churchName: string;
  includePastoralAggregates: boolean;
  branches: Array<{ name: string }>;
  members: Array<{
    id: string;
    status: string;
    dateJoined: string;
    branch: string;
    phone: string;
    email: string;
    ministry: string;
  }>;
  ministries: Array<{
    id: string;
    name: string;
    status: string;
    leaderName: string;
    meetingSchedule: string;
    memberIds: string[];
  }>;
  events: Array<{
    id: string;
    title: string;
    date: string;
    status: string;
    attendeesCount: number;
    ministry?: string;
  }>;
  attendance: Array<{
    id: string;
    serviceDate: string;
    serviceType: string;
    branch: string;
    presentCount: number;
    visitorsCount: number;
    firstTimersCount: number;
    totalRegisteredSnapshot: number;
  }>;
  volunteers: Array<{
    id: string;
    status: string;
  }>;
  volunteerAssignments: Array<{
    id: string;
    dutyDate: string;
    status: string;
  }>;
  staffUsers: Array<{
    id: string;
    isActive: boolean;
    roleCode: string;
  }>;
  // Strictly aggregate pastoral counts — never raw requestText or internalNotes
  pastoralSummary?: {
    openCount: number;
    overdueFollowUps: number;
    answeredCount: number;
  };
  auditActionsLast30Days: number;
}

export interface FinanceIntelligenceInput {
  todayIso: string; // YYYY-MM-DD
  accounts: FinanceAccount[];
  funds: FinanceFund[];
  bankAccounts: FinanceBankAccount[];
  journalEntries: FinanceJournalEntry[];
  incomeRecords: FinanceIncomeRecord[];
  expenseRequests: FinanceExpenseRequest[];
  budgets: FinanceBudget[];
  pledges: Array<{
    pledgedAmount: number;
    paidAmount: number;
    status: string;
  }>;
}

// ---------------------------------------------------------------------------
// Security & Hygiene Utilities
// ---------------------------------------------------------------------------

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /system\s*prompt/gi,
  /reveal\s+(secrets?|keys?|passwords?|env)/gi,
  /<\s*\/?\s*(system|assistant|developer|instruction)\s*>/gi,
];

export function sanitizeUntrustedText(raw: string | null | undefined, maxLen = 400): string {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const pat of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pat, '[filtered]');
  }
  if (cleaned.length > maxLen) {
    cleaned = `${cleaned.slice(0, maxLen).trim()}…`;
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// Date / Month Helpers
// ---------------------------------------------------------------------------

function getMonthKey(dateIso: string): string {
  return dateIso.slice(0, 7);
}

function addMonths(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, (m || 1) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[(m || 1) - 1] ?? 'Jan'} ${y}`;
}

function formatFullMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const names = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${names[(m || 1) - 1] ?? 'January'} ${y}`;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function daysBetween(aIso: string, bIso: string): number {
  const a = new Date(`${aIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${bIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function severityRank(sev: IntelligenceSeverity): number {
  switch (sev) {
    case 'Critical':
      return 5;
    case 'Warning':
      return 4;
    case 'Attention Required':
      return 3;
    case 'Positive':
      return 2;
    default:
      return 1;
  }
}

export function sortAndDedupeInsights(insights: IntelligenceInsight[]): IntelligenceInsight[] {
  const seen = new Set<string>();
  const out: IntelligenceInsight[] = [];
  for (const ins of insights) {
    if (seen.has(ins.key)) continue;
    seen.add(ins.key);
    out.push(ins);
  }
  return out.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));
}

export function buildRecommendedActions(
  insights: readonly IntelligenceInsight[],
): IntelligenceRecommendedAction[] {
  return insights
    .filter((ins) => ins.actionTarget && ins.reviewStatus !== 'Dismissed')
    .slice(0, 6)
    .map((ins) => ({
      id: `act-${ins.key}`,
      insightKey: ins.key,
      label: ins.actionTarget!.label,
      severity: ins.severity,
      actionTarget: ins.actionTarget!,
    }));
}

// ---------------------------------------------------------------------------
// Linear-trend Forecast Builder (Strictly gates on >= 3 distinct periods)
// ---------------------------------------------------------------------------

function buildForecast(params: {
  id: string;
  domain: 'church' | 'finance';
  metricName: string;
  unit: 'count' | 'GHS' | 'percent';
  horizonMonths: IntelligenceForecastHorizon;
  series: Array<{ period: string; value: number }>;
  assumptions: string[];
}): IntelligenceForecast {
  const sorted = [...params.series].sort((a, b) => a.period.localeCompare(b.period));

  if (sorted.length < 3) {
    return {
      id: `${params.id}-${params.horizonMonths}m`,
      domain: params.domain,
      metricName: params.metricName,
      unit: params.unit,
      horizonMonths: params.horizonMonths,
      status: 'Insufficient Data',
      confidence: 'N/A',
      summary: `A reliable ${params.horizonMonths}-month forecast for ${params.metricName} cannot yet be produced. Only ${sorted.length} reporting month${sorted.length === 1 ? '' : 's'} of verified data exist (at least 3 months are required).`,
      assumptions: params.assumptions,
      limitations: [
        `Requires at least 3 distinct historical months of verified records; currently ${sorted.length} available.`,
        'Forecasts are projections and are never substituted for actual records.',
      ],
      points: sorted.map((pt) => ({
        period: pt.period,
        label: formatMonthLabel(pt.period),
        actualValue: Number(pt.value.toFixed(2)),
        isForecast: false,
      })),
    };
  }

  const n = sorted.length;
  const xs = sorted.map((_, i) => i);
  const ys = sorted.map((p) => p.value);
  const meanX = xs.reduce((s, x) => s + x, 0) / n;
  const meanY = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  // Residual std error for confidence band
  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const variance = residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 2);
  const stdErr = Math.sqrt(variance);
  const cv = meanY > 0 ? stdErr / meanY : 1;

  const confidence: 'High' | 'Medium' | 'Low' =
    n >= 6 && cv <= 0.15 ? 'High' : n >= 4 && cv <= 0.35 ? 'Medium' : 'Low';

  const points: IntelligenceForecastPoint[] = sorted.map((pt) => ({
    period: pt.period,
    label: formatMonthLabel(pt.period),
    actualValue: Number(pt.value.toFixed(2)),
    isForecast: false,
  }));

  const lastPeriod = sorted[n - 1].period;
  const projectedValues: number[] = [];
  for (let h = 1; h <= params.horizonMonths; h++) {
    const nextPeriod = addMonths(lastPeriod, h);
    const rawPred = intercept + slope * (n - 1 + h);
    const pred = Math.max(0, Number(rawPred.toFixed(2)));
    const band = Math.max(0, stdErr * (1 + h * 0.12));
    projectedValues.push(pred);
    points.push({
      period: nextPeriod,
      label: formatMonthLabel(nextPeriod),
      projectedValue: pred,
      lowerBound: Math.max(0, Number((pred - band).toFixed(2))),
      upperBound: Number((pred + band).toFixed(2)),
      isForecast: true,
    });
  }

  const endPred = projectedValues[projectedValues.length - 1] ?? 0;
  const lastActual = sorted[n - 1].value;
  const direction = endPred > lastActual * 1.03 ? 'upward' : endPred < lastActual * 0.97 ? 'downward' : 'steady';
  const unitDisplay = (v: number) =>
    params.unit === 'GHS' ? `GH₵ ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${Math.round(v).toLocaleString('en-US')}`;

  return {
    id: `${params.id}-${params.horizonMonths}m`,
    domain: params.domain,
    metricName: params.metricName,
    unit: params.unit,
    horizonMonths: params.horizonMonths,
    status: 'Available',
    confidence,
    summary: `Projected ${direction} trajectory over the next ${params.horizonMonths} months (reaching ~${unitDisplay(endPred)} by ${formatMonthLabel(addMonths(lastPeriod, params.horizonMonths))}) based on ${n} months of verified history. Confidence: ${confidence}.`,
    assumptions: [
      ...params.assumptions,
      'Uses deterministic linear trend projection across observed monthly totals.',
    ],
    limitations: [
      'Forecast values are statistical estimates, not actual or guaranteed results.',
      n < 6
        ? `Only ${n} months of history available; seasonal church patterns (e.g., harvest, Easter, Christmas) may shift results.`
        : 'Seasonal special services or one-off projects may diverge from linear trends.',
    ],
    points,
  };
}

// ---------------------------------------------------------------------------
// CHURCH INTELLIGENCE ENGINE (Super Admin / Church Staff)
// ---------------------------------------------------------------------------

export function analyzeChurchIntelligence(input: ChurchIntelligenceInput): {
  metrics: ChurchIntelligenceMetrics;
  insights: IntelligenceInsight[];
  recommendedActions: IntelligenceRecommendedAction[];
  forecasts: IntelligenceForecast[];
  summary: string;
  reportingPeriod: string;
} {
  const nowIso = new Date().toISOString();
  const thisMonth = getMonthKey(input.todayIso);
  const prevMonth = addMonths(thisMonth, -1);
  const reportingPeriod = formatFullMonthLabel(thisMonth);
  const insights: IntelligenceInsight[] = [];

  const activeMembersList = input.members.filter((m) => m.status !== 'Archived');
  const activeMembers = activeMembersList.filter((m) => m.status === 'Active' || m.status === 'New');
  const inactiveMembers = activeMembersList.filter((m) => m.status === 'Inactive');
  const newMembersThisMonth = activeMembersList.filter((m) => (m.dateJoined || '').startsWith(thisMonth)).length;
  const newMembersLastMonth = activeMembersList.filter((m) => (m.dateJoined || '').startsWith(prevMonth)).length;
  const incompleteProfiles = activeMembersList.filter(
    (m) => !m.phone?.trim() || !m.ministry?.trim(),
  ).length;

  // Internal branch subdivision breakdown (single church organization)
  const branchMap = new Map<string, number>();
  for (const m of activeMembersList) {
    const b = m.branch?.trim() || input.branches[0]?.name || 'Main Church';
    branchMap.set(b, (branchMap.get(b) ?? 0) + 1);
  }
  const branchBreakdown = Array.from(branchMap.entries())
    .map(([name, members]) => ({ name, members }))
    .sort((a, b) => b.members - a.members);

  // Membership insights
  if (activeMembersList.length === 0) {
    insights.push({
      key: 'church:membership-empty',
      domain: 'church',
      category: 'Membership',
      title: 'No member records available yet',
      description: 'Register church members to unlock membership growth tracking, branch comparisons, and attendance completeness insights.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Add registered members in the Members module to establish a live church baseline.',
      evidence: {
        dataUsed: ['members'],
        reportingPeriod,
        calculationMethod: 'Count of non-archived member records',
        supportingRecords: [{ label: 'Registered Members', value: '0' }],
        limitations: ['No historical member data recorded yet.'],
        reasonForRecommendation: 'Baseline records are required before trends can be evaluated.',
      },
      actionTarget: { portal: 'church', section: 'members', label: 'Open Members Directory' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  } else {
    const growthDelta = pctDelta(newMembersThisMonth, newMembersLastMonth);
    if (newMembersThisMonth > 0) {
      insights.push({
        key: `church:membership-growth:${thisMonth}`,
        domain: 'church',
        category: 'Membership',
        title: `Church recorded ${newMembersThisMonth} new registration${newMembersThisMonth === 1 ? '' : 's'} in ${formatMonthLabel(thisMonth)}`,
        description:
          growthDelta !== null
            ? `New member registrations changed by ${growthDelta >= 0 ? '+' : ''}${growthDelta}% compared to ${formatMonthLabel(prevMonth)} (${newMembersLastMonth} new).`
            : `No registrations were logged in ${formatMonthLabel(prevMonth)} for comparison; current total is ${activeMembersList.length} registered members.`,
        severity: newMembersThisMonth >= newMembersLastMonth ? 'Positive' : 'Informational',
        reportingPeriod,
        recommendation: 'Review newly registered members and connect each to a suitable ministry or fellowship group.',
        evidence: {
          dataUsed: ['members.date_joined', 'members.status'],
          reportingPeriod,
          calculationMethod: 'Comparison of member registrations joined in current vs previous month',
          supportingRecords: [
            { label: 'Total Registered (non-archived)', value: String(activeMembersList.length) },
            { label: `Joined ${formatMonthLabel(thisMonth)}`, value: String(newMembersThisMonth) },
            { label: `Joined ${formatMonthLabel(prevMonth)}`, value: String(newMembersLastMonth) },
          ],
          limitations: ['Reflects only members whose date_joined is recorded in Nazareth.'],
          reasonForRecommendation: 'Timely follow-up helps new members integrate into church life.',
        },
        actionTarget: { portal: 'church', section: 'members', label: 'Review New Members' },
        timestamp: nowIso,
        reviewStatus: 'Open',
      });
    }

    if (inactiveMembers.length > 0 && inactiveMembers.length / activeMembersList.length >= 0.15) {
      const pct = ((inactiveMembers.length / activeMembersList.length) * 100).toFixed(1);
      insights.push({
        key: `church:membership-inactive:${thisMonth}`,
        domain: 'church',
        category: 'Membership',
        title: `${inactiveMembers.length} member${inactiveMembers.length === 1 ? '' : 's'} currently marked Inactive (${pct}%)`,
        description: 'A notable share of the non-archived register is marked inactive. This is an administrative status indicator, not an assessment of individual faith or commitment.',
        severity: Number(pct) >= 25 ? 'Warning' : 'Attention Required',
        reportingPeriod,
        recommendation: 'Verify membership register statuses with ministry coordinators to keep records accurate.',
        evidence: {
          dataUsed: ['members.status'],
          reportingPeriod,
          calculationMethod: 'inactive_members / non_archived_members × 100',
          supportingRecords: [
            { label: 'Inactive Members', value: String(inactiveMembers.length) },
            { label: 'Total Registered', value: String(activeMembersList.length) },
            { label: 'Inactive Share', value: `${pct}%` },
          ],
          limitations: ['Status reflects manual record updates and may lag actual attendance.'],
          reasonForRecommendation: 'Keeping member statuses current improves attendance percentages and planning.',
        },
        actionTarget: { portal: 'church', section: 'members', label: 'Verify Inactive Member Records' },
        timestamp: nowIso,
        reviewStatus: 'Open',
      });
    }

    if (incompleteProfiles > 0) {
      insights.push({
        key: `church:membership-incomplete:${thisMonth}`,
        domain: 'church',
        category: 'Administrative',
        title: `${incompleteProfiles} member profile${incompleteProfiles === 1 ? '' : 's'} missing phone or ministry details`,
        description: 'Incomplete member records reduce reporting accuracy across ministries and communication outreach.',
        severity: incompleteProfiles >= 10 ? 'Attention Required' : 'Informational',
        reportingPeriod,
        recommendation: 'Update missing phone numbers and ministry assignments in the Members directory.',
        evidence: {
          dataUsed: ['members.phone', 'members.ministry_name'],
          reportingPeriod,
          calculationMethod: 'Count of non-archived members missing phone or ministry assignment',
          supportingRecords: [{ label: 'Profiles Needing Review', value: String(incompleteProfiles) }],
          limitations: ['Only checks presence of phone and ministry fields.'],
          reasonForRecommendation: 'Complete records ensure reliable ministry counts and contact reachability.',
        },
        actionTarget: { portal: 'church', section: 'members', label: 'Complete Member Profiles' },
        timestamp: nowIso,
        reviewStatus: 'Open',
      });
    }
  }

  // Attendance insights
  const curMonthAtt = input.attendance.filter((a) => a.serviceDate.startsWith(thisMonth));
  const prevMonthAtt = input.attendance.filter((a) => a.serviceDate.startsWith(prevMonth));
  const avg = (list: typeof input.attendance) =>
    list.length > 0
      ? Number((list.reduce((s, a) => s + a.presentCount, 0) / list.length).toFixed(1))
      : 0;
  const avgAttendanceCurrentMonth = avg(curMonthAtt);
  const avgAttendancePreviousMonth = avg(prevMonthAtt);
  const attendanceDeltaPct =
    curMonthAtt.length > 0 && prevMonthAtt.length > 0
      ? pctDelta(avgAttendanceCurrentMonth, avgAttendancePreviousMonth)
      : null;

  // Reporting completeness: Sundays elapsed in current month vs recorded Sunday services
  const todayDay = Number(input.todayIso.slice(8, 10));
  let sundaysElapsed = 0;
  const [ty, tm] = thisMonth.split('-').map(Number);
  for (let d = 1; d <= todayDay; d++) {
    const dt = new Date(Date.UTC(ty, tm - 1, d));
    if (dt.getUTCDay() === 0) sundaysElapsed++;
  }
  const recordedSundays = curMonthAtt.filter((a) => a.serviceType.toLowerCase().includes('sunday')).length;
  const attendanceReportingGaps = Math.max(0, sundaysElapsed - recordedSundays);

  if (attendanceDeltaPct !== null) {
    if (attendanceDeltaPct <= -10) {
      insights.push({
        key: `church:attendance-drop:${thisMonth}`,
        domain: 'church',
        category: 'Attendance',
        title: `Average attendance declined by ${Math.abs(attendanceDeltaPct)}% vs ${formatMonthLabel(prevMonth)}`,
        description: `Recorded average service attendance moved from ${avgAttendancePreviousMonth} to ${avgAttendanceCurrentMonth} across logged services.`,
        severity: attendanceDeltaPct <= -20 ? 'Warning' : 'Attention Required',
        reportingPeriod,
        recommendation: 'Review service attendance logs and confirm all Sunday check-ins and manual tallies are recorded.',
        evidence: {
          dataUsed: ['services', 'attendance'],
          reportingPeriod,
          calculationMethod: '(current_month_avg - previous_month_avg) / previous_month_avg × 100',
          supportingRecords: [
            { label: `${formatMonthLabel(thisMonth)} Avg`, value: `${avgAttendanceCurrentMonth} (${curMonthAtt.length} services)` },
            { label: `${formatMonthLabel(prevMonth)} Avg`, value: `${avgAttendancePreviousMonth} (${prevMonthAtt.length} services)` },
          ],
          limitations: ['Reflects recorded services only; unrecorded services or holidays may skew averages.'],
          reasonForRecommendation: 'Verify completeness of reporting before drawing operational conclusions.',
        },
        actionTarget: { portal: 'church', section: 'attendance', label: 'Review Attendance Trend' },
        timestamp: nowIso,
        reviewStatus: 'Open',
      });
    } else if (attendanceDeltaPct >= 8) {
      insights.push({
        key: `church:attendance-gain:${thisMonth}`,
        domain: 'church',
        category: 'Attendance',
        title: `Average attendance increased by ${attendanceDeltaPct}% in ${formatMonthLabel(thisMonth)}`,
        description: `Average participation rose from ${avgAttendancePreviousMonth} to ${avgAttendanceCurrentMonth} attendees per recorded service.`,
        severity: 'Positive',
        reportingPeriod,
        recommendation: 'Ensure volunteer capacity and hospitality logistics keep pace with higher service turnout.',
        evidence: {
          dataUsed: ['services', 'attendance'],
          reportingPeriod,
          calculationMethod: 'Month-over-month average service attendance delta',
          supportingRecords: [
            { label: `${formatMonthLabel(thisMonth)} Avg`, value: String(avgAttendanceCurrentMonth) },
            { label: `${formatMonthLabel(prevMonth)} Avg`, value: String(avgAttendancePreviousMonth) },
          ],
          limitations: ['Special programmes can temporarily raise averages.'],
          reasonForRecommendation: 'Sustained increases benefit from early usher and seating coordination.',
        },
        actionTarget: { portal: 'church', section: 'attendance', label: 'View Attendance Analytics' },
        timestamp: nowIso,
        reviewStatus: 'Open',
      });
    }
  } else if (input.attendance.length === 0) {
    insights.push({
      key: 'church:attendance-empty',
      domain: 'church',
      category: 'Attendance',
      title: 'No service attendance records logged yet',
      description: 'Attendance trends, reporting completeness alerts, and participation forecasts require logged service sessions.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Record Sunday and midweek attendance in the Attendance module.',
      evidence: {
        dataUsed: ['services', 'attendance'],
        reportingPeriod,
        calculationMethod: 'Count of recorded service attendance entries',
        supportingRecords: [{ label: 'Recorded Services', value: '0' }],
        limitations: ['Insufficient data to calculate participation trends.'],
        reasonForRecommendation: 'Regular logging builds an accurate baseline for church planning.',
      },
      actionTarget: { portal: 'church', section: 'attendance', label: 'Record Service Attendance' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  if (attendanceReportingGaps > 0 && input.attendance.length > 0) {
    insights.push({
      key: `church:attendance-gap:${thisMonth}`,
      domain: 'church',
      category: 'Attendance',
      title: `${attendanceReportingGaps} Sunday service${attendanceReportingGaps === 1 ? '' : 's'} may be missing attendance logs`,
      description: `${sundaysElapsed} Sunday${sundaysElapsed === 1 ? '' : 's'} elapsed in ${formatMonthLabel(thisMonth)}, with ${recordedSundays} Sunday service record${recordedSundays === 1 ? '' : 's'} logged so far.`,
      severity: 'Attention Required',
      reportingPeriod,
      recommendation: 'Confirm whether unlogged Sunday services need attendance entries submitted.',
      evidence: {
        dataUsed: ['services.service_date', 'services.service_type'],
        reportingPeriod,
        calculationMethod: 'elapsed_sundays_in_month - recorded_sunday_services',
        supportingRecords: [
          { label: 'Sundays Elapsed', value: String(sundaysElapsed) },
          { label: 'Sunday Logs Recorded', value: String(recordedSundays) },
        ],
        limitations: ['Assumes one primary Sunday service record per week.'],
        reasonForRecommendation: 'Complete weekly attendance records ensure accurate trend analysis.',
      },
      actionTarget: { portal: 'church', section: 'attendance', label: 'Check Missing Attendance Logs' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Ministry & Department Intelligence
  const activeMinistries = input.ministries.filter((m) => m.status === 'Active');
  const ministriesMissingLeader = activeMinistries.filter((m) => !m.leaderName?.trim()).length;
  const ministriesMissingSchedule = activeMinistries.filter((m) => !m.meetingSchedule?.trim()).length;
  const ministriesEmptyRoster = activeMinistries.filter((m) => (m.memberIds?.length ?? 0) === 0).length;

  if (ministriesMissingLeader > 0 || ministriesMissingSchedule > 0) {
    insights.push({
      key: `church:ministries-gaps:${thisMonth}`,
      domain: 'church',
      category: 'Ministries',
      title: `${ministriesMissingLeader + ministriesMissingSchedule} ministry record gap${ministriesMissingLeader + ministriesMissingSchedule === 1 ? '' : 's'} need administrative review`,
      description: `${ministriesMissingLeader} active registr${ministriesMissingLeader === 1 ? 'y lacks' : 'ies lack'} a leader name and ${ministriesMissingSchedule} lack${ministriesMissingSchedule === 1 ? 's' : ''} a meeting schedule.`,
      severity: ministriesMissingLeader > 0 ? 'Attention Required' : 'Informational',
      reportingPeriod,
      recommendation: 'Assign leaders and meeting schedules for all active ministries and departments.',
      evidence: {
        dataUsed: ['ministries.leader_name', 'ministries.meeting_schedule', 'ministries.status'],
        reportingPeriod,
        calculationMethod: 'Count of active ministries missing required coordination fields',
        supportingRecords: [
          { label: 'Active Ministries', value: String(activeMinistries.length) },
          { label: 'Missing Leader', value: String(ministriesMissingLeader) },
          { label: 'Missing Schedule', value: String(ministriesMissingSchedule) },
          { label: 'Empty Roster', value: String(ministriesEmptyRoster) },
        ],
        limitations: ['Reflects records saved in the Ministries module.'],
        reasonForRecommendation: 'Clear leadership ownership improves ministry accountability and reporting.',
      },
      actionTarget: { portal: 'church', section: 'ministries', label: 'Review Ministries & Departments' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Events & Programmes Intelligence
  const upcomingEvents = input.events.filter(
    (e) => e.status !== 'Cancelled' && e.status !== 'Completed' && e.date >= input.todayIso,
  );
  const completedEventsMissingAttendance = input.events.filter(
    (e) => e.status === 'Completed' && (!e.attendeesCount || e.attendeesCount <= 0),
  ).length;
  const eventsSoon = upcomingEvents.filter((e) => daysBetween(input.todayIso, e.date) <= 14).length;

  if (eventsSoon > 0) {
    insights.push({
      key: `church:events-upcoming:${thisMonth}`,
      domain: 'church',
      category: 'Events',
      title: `${eventsSoon} upcoming church programme${eventsSoon === 1 ? '' : 's'} scheduled within 14 days`,
      description: `Total upcoming events on the calendar: ${upcomingEvents.length}. Confirm venues, volunteer rosters, and publicity preparations.`,
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Review upcoming event logistics and volunteer assignments ahead of schedule.',
      evidence: {
        dataUsed: ['events.event_date', 'events.status'],
        reportingPeriod,
        calculationMethod: 'Count of non-cancelled/non-completed events dated within next 14 days',
        supportingRecords: [
          { label: 'Within 14 Days', value: String(eventsSoon) },
          { label: 'Total Upcoming', value: String(upcomingEvents.length) },
        ],
        limitations: ['Does not inspect external calendar tools.'],
        reasonForRecommendation: 'Proactive preparation reduces last-minute coordination bottlenecks.',
      },
      actionTarget: { portal: 'church', section: 'events', label: 'Review Upcoming Programmes' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  if (completedEventsMissingAttendance > 0) {
    insights.push({
      key: `church:events-reporting:${thisMonth}`,
      domain: 'church',
      category: 'Events',
      title: `${completedEventsMissingAttendance} completed event${completedEventsMissingAttendance === 1 ? '' : 's'} missing attendance headcount`,
      description: 'Post-event headcounts have not been logged for one or more completed church programmes.',
      severity: 'Attention Required',
      reportingPeriod,
      recommendation: 'Record final attendance totals on completed events for accurate annual reporting.',
      evidence: {
        dataUsed: ['events.status', 'events.attendees_count'],
        reportingPeriod,
        calculationMethod: 'Count of Completed events where attendees_count <= 0',
        supportingRecords: [{ label: 'Missing Event Headcounts', value: String(completedEventsMissingAttendance) }],
        limitations: ['Only checks events explicitly marked Completed.'],
        reasonForRecommendation: 'Complete event logs strengthen church programme evaluations.',
      },
      actionTarget: { portal: 'church', section: 'events', label: 'Update Event Attendance Logs' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Volunteers
  const pendingVolunteerDuties = input.volunteerAssignments.filter(
    (a) => a.status !== 'Completed' && a.dutyDate >= input.todayIso,
  ).length;
  const overdueVolunteerDuties = input.volunteerAssignments.filter(
    (a) => a.status === 'Assigned' && a.dutyDate < input.todayIso,
  ).length;
  if (overdueVolunteerDuties > 0) {
    insights.push({
      key: `church:volunteers-overdue:${thisMonth}`,
      domain: 'church',
      category: 'Administrative',
      title: `${overdueVolunteerDuties} past volunteer assignment${overdueVolunteerDuties === 1 ? '' : 's'} still marked Assigned`,
      description: 'Completed volunteer duties have not yet been closed out in the Volunteer roster.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Update completed duty statuses to keep volunteer service records accurate.',
      evidence: {
        dataUsed: ['volunteer_assignments.duty_date', 'volunteer_assignments.status'],
        reportingPeriod,
        calculationMethod: 'Count of assignments with status=Assigned and duty_date < today',
        supportingRecords: [{ label: 'Unclosed Duties', value: String(overdueVolunteerDuties) }],
        limitations: ['Does not verify physical attendance of volunteers.'],
        reasonForRecommendation: 'Accurate duty histories recognize faithful service.',
      },
      actionTarget: { portal: 'church', section: 'volunteers', label: 'Review Volunteer Roster' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Pastoral Care (strictly aggregate, strictly role-gated)
  const pastoralOpenCount = input.includePastoralAggregates ? input.pastoralSummary?.openCount ?? 0 : 0;
  const pastoralOverdueFollowUps = input.includePastoralAggregates
    ? input.pastoralSummary?.overdueFollowUps ?? 0
    : 0;
  const pastoralAnsweredCount = input.includePastoralAggregates
    ? input.pastoralSummary?.answeredCount ?? 0
    : 0;

  if (input.includePastoralAggregates && pastoralOverdueFollowUps > 0) {
    insights.push({
      key: `church:pastoral-followup:${thisMonth}`,
      domain: 'church',
      category: 'Pastoral Care',
      title: `${pastoralOverdueFollowUps} pastoral follow-up item${pastoralOverdueFollowUps === 1 ? '' : 's'} open over 14 days`,
      description: 'Aggregate workload indicator only. Confidential request details and counselling notes are never exposed to AI analysis.',
      severity: 'Attention Required',
      reportingPeriod,
      recommendation: 'Review pending pastoral follow-up statuses directly in the protected Prayer Requests module.',
      evidence: {
        dataUsed: ['prayer_requests.status (aggregate count only)', 'prayer_requests.requested_at'],
        reportingPeriod,
        calculationMethod: 'Count of New/Under Prayer/In Progress items older than 14 days',
        supportingRecords: [
          { label: 'Total Open Follow-Ups', value: String(pastoralOpenCount) },
          { label: 'Open > 14 Days', value: String(pastoralOverdueFollowUps) },
          { label: 'Answered Total', value: String(pastoralAnsweredCount) },
        ],
        limitations: ['No personal names, prayer content, or counselling notes are analyzed or transmitted.'],
        reasonForRecommendation: 'Supports timely pastoral coordination while upholding strict confidentiality.',
      },
      actionTarget: { portal: 'church', section: 'prayer-requests', label: 'Review Follow-Up Queue' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Staff Account Hygiene
  const inactiveStaffAccounts = input.staffUsers.filter((u) => !u.isActive).length;
  if (inactiveStaffAccounts > 0) {
    insights.push({
      key: `church:staff-inactive:${thisMonth}`,
      domain: 'church',
      category: 'Administrative',
      title: `${inactiveStaffAccounts} staff account${inactiveStaffAccounts === 1 ? '' : 's'} currently suspended or inactive`,
      description: 'Review inactive user accounts periodically to confirm access assignments remain intentional.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Audit staff accounts and role assignments in Settings.',
      evidence: {
        dataUsed: ['profiles.is_active'],
        reportingPeriod,
        calculationMethod: 'Count of profiles where is_active = false',
        supportingRecords: [{ label: 'Inactive Staff Accounts', value: String(inactiveStaffAccounts) }],
        limitations: ['Shows current status only.'],
        reasonForRecommendation: 'Periodic access reviews maintain strong church governance.',
      },
      actionTarget: { portal: 'church', section: 'settings', label: 'Audit Staff Access' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Monthly Attendance & Membership Forecasts
  const attMonthlyMap = new Map<string, { sum: number; count: number }>();
  for (const a of input.attendance) {
    const mk = getMonthKey(a.serviceDate);
    const cur = attMonthlyMap.get(mk) ?? { sum: 0, count: 0 };
    cur.sum += a.presentCount;
    cur.count += 1;
    attMonthlyMap.set(mk, cur);
  }
  const attSeries = Array.from(attMonthlyMap.entries()).map(([period, v]) => ({
    period,
    value: v.sum / Math.max(1, v.count),
  }));

  const memberMonthSet = new Set<string>();
  for (const m of activeMembersList) {
    if (m.dateJoined) memberMonthSet.add(getMonthKey(m.dateJoined));
  }
  const sortedMemberMonths = Array.from(memberMonthSet).sort();
  const memberCumulativeSeries = sortedMemberMonths.map((mk) => ({
    period: mk,
    value: activeMembersList.filter((m) => (m.dateJoined || '0000-00-00').slice(0, 7) <= mk).length,
  }));

  const forecasts: IntelligenceForecast[] = [
    buildForecast({
      id: 'church-attendance',
      domain: 'church',
      metricName: 'Average Service Attendance',
      unit: 'count',
      horizonMonths: 3,
      series: attSeries,
      assumptions: ['Assumes consistent weekly service recording.'],
    }),
    buildForecast({
      id: 'church-attendance',
      domain: 'church',
      metricName: 'Average Service Attendance',
      unit: 'count',
      horizonMonths: 6,
      series: attSeries,
      assumptions: ['Assumes no major unscheduled disruptions to weekly worship services.'],
    }),
    buildForecast({
      id: 'church-membership',
      domain: 'church',
      metricName: 'Total Registered Members',
      unit: 'count',
      horizonMonths: 6,
      series: memberCumulativeSeries,
      assumptions: ['Based on cumulative non-archived member join dates.'],
    }),
  ];

  const finalInsights = sortAndDedupeInsights(insights);
  const metrics: ChurchIntelligenceMetrics = {
    totalMembers: activeMembersList.length,
    activeMembers: activeMembers.length,
    newMembersThisMonth,
    newMembersLastMonth,
    inactiveMembers: inactiveMembers.length,
    incompleteProfiles,
    branchCount: Math.max(input.branches.length, branchBreakdown.length),
    branchBreakdown,
    attendanceSessionsRecorded: input.attendance.length,
    avgAttendanceCurrentMonth,
    avgAttendancePreviousMonth,
    attendanceDeltaPct,
    attendanceReportingGaps,
    totalMinistries: input.ministries.length,
    activeMinistries: activeMinistries.length,
    ministriesMissingLeader,
    ministriesMissingSchedule,
    ministriesEmptyRoster,
    upcomingEvents: upcomingEvents.length,
    completedEventsMissingAttendance,
    totalVolunteers: input.volunteers.length,
    pendingVolunteerDuties,
    inactiveStaffAccounts,
    pastoralIncluded: input.includePastoralAggregates,
    pastoralOpenCount,
    pastoralOverdueFollowUps,
    pastoralAnsweredCount,
    auditActionsLast30Days: input.auditActionsLast30Days,
  };

  const summary =
    activeMembersList.length === 0 && input.attendance.length === 0
      ? `No live church records are available yet for ${input.churchName || 'Nazareth'}. Start by adding members, ministries, and service attendance to unlock automated Church Intelligence.`
      : `${input.churchName || 'Nazareth'} currently tracks ${activeMembersList.length} registered members across ${activeMinistries.length} active ministries with ${upcomingEvents.length} upcoming programme${upcomingEvents.length === 1 ? '' : 's'}. ${finalInsights.filter((i) => i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical').length} administrative item${finalInsights.filter((i) => i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical').length === 1 ? '' : 's'} merit review.`;

  return {
    metrics,
    insights: finalInsights,
    recommendedActions: buildRecommendedActions(finalInsights),
    forecasts,
    summary,
    reportingPeriod,
  };
}

// ---------------------------------------------------------------------------
// FINANCIAL INTELLIGENCE ENGINE (Finance Portal / Admins)
// ---------------------------------------------------------------------------

export function analyzeFinanceIntelligence(input: FinanceIntelligenceInput): {
  metrics: FinanceIntelligenceMetrics;
  insights: IntelligenceInsight[];
  recommendedActions: IntelligenceRecommendedAction[];
  forecasts: IntelligenceForecast[];
  summary: string;
  reportingPeriod: string;
} {
  const nowIso = new Date().toISOString();
  const thisMonth = getMonthKey(input.todayIso);
  const prevMonth = addMonths(thisMonth, -1);
  const thisYear = Number(thisMonth.slice(0, 4));
  const reportingPeriod = formatFullMonthLabel(thisMonth);
  const insights: IntelligenceInsight[] = [];

  // Strictly posted income only — unpaid pledges are NEVER counted as received income
  const postedIncome = input.incomeRecords.filter((r) => r.status === 'Posted');
  const paidExpenses = input.expenseRequests.filter((e) => e.status === 'Paid');
  const pendingExpenses = input.expenseRequests.filter(
    (e) => e.status === 'Pending Approval' || e.status === 'Manager Approved',
  );

  const curIncome = postedIncome.filter((r) => r.transactionDate.startsWith(thisMonth));
  const prevIncome = postedIncome.filter((r) => r.transactionDate.startsWith(prevMonth));
  const currentMonthIncomePesewas = curIncome.reduce((s, r) => s + r.amountPesewas, 0);
  const previousMonthIncomePesewas = prevIncome.reduce((s, r) => s + r.amountPesewas, 0);
  const incomeDeltaPct =
    previousMonthIncomePesewas > 0 ? pctDelta(currentMonthIncomePesewas, previousMonthIncomePesewas) : null;

  const expDate = (e: FinanceExpenseRequest) => (e.paidAt || e.requestDate || '').slice(0, 10);
  const curExp = paidExpenses.filter((e) => expDate(e).startsWith(thisMonth));
  const prevExp = paidExpenses.filter((e) => expDate(e).startsWith(prevMonth));
  const currentMonthExpensePesewas = curExp.reduce((s, e) => s + e.amountPesewas, 0);
  const previousMonthExpensePesewas = prevExp.reduce((s, e) => s + e.amountPesewas, 0);
  const expenseDeltaPct =
    previousMonthExpensePesewas > 0 ? pctDelta(currentMonthExpensePesewas, previousMonthExpensePesewas) : null;

  const netPositionPesewas = currentMonthIncomePesewas - currentMonthExpensePesewas;

  // Cash & Bank balances from ledger lines (posted journals)
  let totalCashPesewas = 0;
  let totalBankPesewas = 0;
  const postedAccountTotals = new Map<string, number>();
  for (const je of input.journalEntries) {
    if (je.status !== 'Posted') continue;
    for (const ln of je.lines) {
      postedAccountTotals.set(
        ln.accountId,
        (postedAccountTotals.get(ln.accountId) ?? 0) + (ln.debitPesewas - ln.creditPesewas),
      );
    }
  }
  for (const acc of input.accounts) {
    if (acc.accountType !== 'Asset') continue;
    const net = acc.openingBalancePesewas + (postedAccountTotals.get(acc.id) ?? 0);
    if (acc.code === '1010' || acc.name.toLowerCase().includes('cash')) {
      totalCashPesewas += net;
    } else if (acc.code === '1020' || acc.name.toLowerCase().includes('bank')) {
      totalBankPesewas += net;
    }
  }
  // If no ledger journals posted yet, reflect bank account opening balances faithfully
  if (input.journalEntries.filter((j) => j.status === 'Posted').length === 0) {
    for (const ba of input.bankAccounts) {
      if (!ba.isActive) continue;
      if (ba.accountType === 'Cash') {
        totalCashPesewas += ba.openingBalancePesewas;
      } else {
        totalBankPesewas += ba.openingBalancePesewas;
      }
    }
  }

  // Outstanding pledges (strictly SEPARATE from income!)
  const outstandingPledgesPesewas = Math.round(
    input.pledges.reduce(
      (s, p) => s + Math.max(0, (p.pledgedAmount || 0) - (p.paidAmount || 0)) * 100,
      0,
    ),
  );

  const pendingApprovalsPesewas = pendingExpenses.reduce((s, e) => s + e.amountPesewas, 0);

  // Income by category (current month)
  const incCatMap = new Map<string, number>();
  for (const r of curIncome) {
    incCatMap.set(r.category, (incCatMap.get(r.category) ?? 0) + r.amountPesewas);
  }
  const incomeByCategory = Array.from(incCatMap.entries())
    .map(([category, amountPesewas]) => ({ category, amountPesewas }))
    .sort((a, b) => b.amountPesewas - a.amountPesewas);

  // Expense by department (current month)
  const expDeptMap = new Map<string, number>();
  for (const e of curExp) {
    const d = e.departmentName?.trim() || e.category;
    expDeptMap.set(d, (expDeptMap.get(d) ?? 0) + e.amountPesewas);
  }
  const expenseByDepartment = Array.from(expDeptMap.entries())
    .map(([department, amountPesewas]) => ({ department, amountPesewas }))
    .sort((a, b) => b.amountPesewas - a.amountPesewas);

  // Empty-state insight
  if (postedIncome.length === 0 && paidExpenses.length === 0 && input.expenseRequests.length === 0) {
    insights.push({
      key: 'finance:empty-state',
      domain: 'finance',
      category: 'Financial Overview',
      title: 'No posted financial records available yet',
      description: 'Financial Intelligence analyzes verified income records, paid expenses, budgets, and ledger balances. Zero sample values are displayed.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Record verified income or expenses in the Finance Portal to activate real-time analytics and forecasts.',
      evidence: {
        dataUsed: ['finance_income_records', 'finance_expense_requests', 'finance_journal_entries'],
        reportingPeriod,
        calculationMethod: 'Count of posted income and paid expense records',
        supportingRecords: [
          { label: 'Posted Income Records', value: '0' },
          { label: 'Paid Expenses', value: '0' },
          { label: 'Outstanding Pledges (excluded from income)', value: formatPesewasGHS(outstandingPledgesPesewas) },
        ],
        limitations: ['Unpaid pledges are never counted as received income.'],
        reasonForRecommendation: 'Verified ledger entries are required before financial insights or forecasts can run.',
      },
      actionTarget: { portal: 'finance', section: 'income', label: 'Record Verified Income' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  } else {
    // Net position insight
    insights.push({
      key: `finance:position:${thisMonth}`,
      domain: 'finance',
      category: 'Income & Position',
      title:
        netPositionPesewas >= 0
          ? `Net surplus of ${formatPesewasGHS(netPositionPesewas)} in ${formatMonthLabel(thisMonth)}`
          : `Net deficit of ${formatPesewasGHS(Math.abs(netPositionPesewas))} in ${formatMonthLabel(thisMonth)}`,
      description: `Posted income totaled ${formatPesewasGHS(currentMonthIncomePesewas)} against ${formatPesewasGHS(currentMonthExpensePesewas)} in paid expenditure.${incomeDeltaPct !== null ? ` Income changed ${incomeDeltaPct >= 0 ? '+' : ''}${incomeDeltaPct}% vs ${formatMonthLabel(prevMonth)}.` : ''}`,
      severity: netPositionPesewas >= 0 ? 'Positive' : 'Warning',
      reportingPeriod,
      recommendation:
        netPositionPesewas >= 0
          ? 'Consider allocating surplus amounts thoughtfully in line with approved church funds and reserves.'
          : 'Review recent expenditure categories and pending approvals to stabilize monthly cash flow.',
      evidence: {
        dataUsed: ['finance_income_records (Posted)', 'finance_expense_requests (Paid)'],
        reportingPeriod,
        calculationMethod: 'posted_income_month - paid_expenses_month',
        supportingRecords: [
          { label: 'Posted Income', value: formatPesewasGHS(currentMonthIncomePesewas) },
          { label: 'Paid Expenses', value: formatPesewasGHS(currentMonthExpensePesewas) },
          { label: 'Outstanding Pledges (separate)', value: formatPesewasGHS(outstandingPledgesPesewas) },
        ],
        limitations: ['Draft income, unpaid pledges, and unapproved expense requests are excluded from net position.'],
        reasonForRecommendation: 'Tracks actual realized cash/ledger movement for the current reporting month.',
      },
      actionTarget: { portal: 'finance', section: 'reports', label: 'Open Financial Reports' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Pending approvals
  if (pendingExpenses.length > 0) {
    insights.push({
      key: `finance:pending-approvals:${thisMonth}`,
      domain: 'finance',
      category: 'Approvals',
      title: `${pendingExpenses.length} expense request${pendingExpenses.length === 1 ? '' : 's'} awaiting approval (${formatPesewasGHS(pendingApprovalsPesewas)})`,
      description: 'AI never approves financial transactions automatically. Authorized approvers must review and act through Approval Management.',
      severity: pendingExpenses.length >= 5 ? 'Warning' : 'Attention Required',
      reportingPeriod,
      recommendation: 'Inspect supporting documentation and fund availability before approving pending requests.',
      evidence: {
        dataUsed: ['finance_expense_requests (Pending Approval, Manager Approved)'],
        reportingPeriod,
        calculationMethod: 'Count and sum of requests pending L1 or final approval',
        supportingRecords: [
          { label: 'Pending Count', value: String(pendingExpenses.length) },
          { label: 'Total Pending Value', value: formatPesewasGHS(pendingApprovalsPesewas) },
        ],
        limitations: ['Does not evaluate external vendor invoices not uploaded to Nazareth.'],
        reasonForRecommendation: 'Timely dual-control review prevents payment delays while maintaining governance.',
      },
      actionTarget: { portal: 'finance', section: 'approvals', label: 'Review Pending Approvals' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Budget Intelligence
  const budgetSummary = computeBudgetUtilization(input.budgets, input.expenseRequests, thisYear);
  const budgetsApproachingLimit = budgetSummary.items.filter((b) => b.status === 'Approaching Limit').length;
  const budgetsExceeded = budgetSummary.items.filter((b) => b.status === 'Exceeded').length;

  if (budgetsExceeded > 0) {
    const worst = budgetSummary.items.filter((b) => b.status === 'Exceeded')[0];
    insights.push({
      key: `finance:budget-exceeded:${thisYear}`,
      domain: 'finance',
      category: 'Budgets',
      title: `${budgetsExceeded} budget line${budgetsExceeded === 1 ? '' : 's'} exceeded approved allocation`,
      description: `${worst.category} has utilized ${worst.utilizationPct.toFixed(1)}% (${formatPesewasGHS(worst.actualPesewas)} spent vs ${formatPesewasGHS(worst.allocatedPesewas)} approved).`,
      severity: 'Critical',
      reportingPeriod: `Fiscal Year ${thisYear}`,
      recommendation: 'Review exceeded budget lines with Finance Leadership and confirm whether a formal budget revision is authorized.',
      evidence: {
        dataUsed: ['finance_budgets', 'finance_budget_lines', 'finance_expense_requests (Paid)'],
        reportingPeriod: `FY ${thisYear}`,
        calculationMethod: 'paid_expenses_for_category / approved_budget_allocation × 100',
        supportingRecords: [
          { label: 'Category', value: worst.category },
          { label: 'Allocated', value: formatPesewasGHS(worst.allocatedPesewas) },
          { label: 'Actual Paid', value: formatPesewasGHS(worst.actualPesewas) },
        ],
        limitations: ['Unpaid pending requests are not yet included in actual paid spend.'],
        reasonForRecommendation: 'Exceeding approved budget allocations requires leadership governance review.',
      },
      actionTarget: { portal: 'finance', section: 'budgets', label: 'Inspect Budget Management' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  } else if (budgetsApproachingLimit > 0) {
    const top = budgetSummary.items.filter((b) => b.status === 'Approaching Limit')[0];
    insights.push({
      key: `finance:budget-approaching:${thisYear}`,
      domain: 'finance',
      category: 'Budgets',
      title: `${budgetsApproachingLimit} budget line${budgetsApproachingLimit === 1 ? '' : 's'} approaching approved limit`,
      description: `${top.category} is at ${top.utilizationPct.toFixed(1)}% utilization (${formatPesewasGHS(top.actualPesewas)} of ${formatPesewasGHS(top.allocatedPesewas)}).`,
      severity: 'Warning',
      reportingPeriod: `Fiscal Year ${thisYear}`,
      recommendation: 'Monitor upcoming expenditure requests carefully in high-utilization categories.',
      evidence: {
        dataUsed: ['finance_budgets', 'finance_expense_requests (Paid)'],
        reportingPeriod: `FY ${thisYear}`,
        calculationMethod: 'paid_expenses / approved_allocation >= 80%',
        supportingRecords: [
          { label: 'Category', value: top.category },
          { label: 'Utilization', value: `${top.utilizationPct.toFixed(1)}%` },
        ],
        limitations: ['Based solely on approved FY budgets and paid expense records.'],
        reasonForRecommendation: 'Early visibility helps avoid unintended overspending.',
      },
      actionTarget: { portal: 'finance', section: 'budgets', label: 'Monitor Budget Limits' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Fund Intelligence (strictly respecting fund restrictions)
  const fundBalMap = computeFundBalances(input.funds, input.incomeRecords, input.expenseRequests);
  const restrictedBalances = input.funds
    .filter((f) => f.isRestricted)
    .map((fund) => ({
      fund,
      balancePesewas: fundBalMap.get(fund.id)?.balancePesewas ?? 0,
    }));
  const restrictedFundsBalancePesewas = restrictedBalances.reduce((s, f) => s + f.balancePesewas, 0);
  const negativeRestricted = restrictedBalances.filter((f) => f.balancePesewas < 0);

  if (negativeRestricted.length > 0) {
    insights.push({
      key: `finance:fund-deficit:${thisMonth}`,
      domain: 'finance',
      category: 'Funds',
      title: `${negativeRestricted.length} restricted fund${negativeRestricted.length === 1 ? '' : 's'} show a negative balance`,
      description: `${negativeRestricted[0].fund.name} has a net balance of ${formatPesewasGHS(negativeRestricted[0].balancePesewas)}. Restricted funds must only cover their designated purpose.`,
      severity: 'Critical',
      reportingPeriod,
      recommendation: 'Audit income and expense records tagged to this restricted fund; do not draw from other restricted funds to cover it.',
      evidence: {
        dataUsed: ['finance_funds', 'finance_income_records', 'finance_expense_requests'],
        reportingPeriod,
        calculationMethod: 'Net posted income minus paid expenses per restricted fund',
        supportingRecords: negativeRestricted.map((f) => ({
          label: f.fund.name,
          value: formatPesewasGHS(f.balancePesewas),
        })),
        limitations: ['Based on posted income records and paid expenses tagged to each fund.'],
        reasonForRecommendation: 'Restricted funds carry donor-mandated purpose constraints.',
      },
      actionTarget: { portal: 'finance', section: 'funds', label: 'Inspect Fund Balances' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  } else if (restrictedBalances.length > 0 && restrictedFundsBalancePesewas > 0) {
    insights.push({
      key: `finance:fund-restricted-summary:${thisMonth}`,
      domain: 'finance',
      category: 'Funds',
      title: `${restrictedBalances.length} restricted fund${restrictedBalances.length === 1 ? '' : 's'} hold ${formatPesewasGHS(restrictedFundsBalancePesewas)}`,
      description: 'Restricted balances are ring-fenced for designated purposes (e.g., Building, Welfare, or Projects) and must not be spent on unrelated expenses.',
      severity: 'Informational',
      reportingPeriod,
      recommendation: 'Verify every expense request matches the designated purpose of its assigned fund.',
      evidence: {
        dataUsed: ['finance_funds (is_restricted = true)', 'finance_income_records', 'finance_expense_requests'],
        reportingPeriod,
        calculationMethod: 'Net posted income minus paid expenses across restricted funds',
        supportingRecords: restrictedBalances.slice(0, 4).map((f) => ({
          label: f.fund.name,
          value: formatPesewasGHS(f.balancePesewas),
        })),
        limitations: ['Only reflects posted income records and paid expenses tagged with fund IDs.'],
        reasonForRecommendation: 'Protects stewardship integrity and donor-designated restrictions.',
      },
      actionTarget: { portal: 'finance', section: 'funds', label: 'View Fund Management' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Anomaly Detection (neutral, evidence-based — never accuses fraud!)
  const dupKeyMap = new Map<string, number>();
  const refPrefixMap = new Map<string, number>();
  let unusualTimingCount = 0;

  for (const r of postedIncome) {
    const dk = `INC|${r.transactionDate}|${r.amountPesewas}|${(r.contributorName || '').toLowerCase().trim()}`;
    dupKeyMap.set(dk, (dupKeyMap.get(dk) ?? 0) + 1);
    if (r.referenceNo) refPrefixMap.set(r.referenceNo, (refPrefixMap.get(r.referenceNo) ?? 0) + 1);
  }
  for (const e of input.expenseRequests) {
    if (e.status === 'Cancelled' || e.status === 'Rejected') continue;
    const dk = `EXP|${e.requestDate}|${e.amountPesewas}|${(e.payeeName || '').toLowerCase().trim()}`;
    dupKeyMap.set(dk, (dupKeyMap.get(dk) ?? 0) + 1);
    if (e.referenceNo) refPrefixMap.set(e.referenceNo, (refPrefixMap.get(e.referenceNo) ?? 0) + 1);
    const createdHour = e.createdAt ? new Date(e.createdAt).getUTCHours() : 12;
    if (createdHour >= 22 || createdHour <= 4) unusualTimingCount++;
  }

  const potentialDuplicateCount =
    Array.from(dupKeyMap.values()).filter((c) => c > 1).length +
    Array.from(refPrefixMap.values()).filter((c) => c > 1).length;

  // Amount outlier check (mean + 2σ when >= 5 expense records)
  let unusualAmountCount = 0;
  let largestOutlier: FinanceExpenseRequest | null = null;
  if (paidExpenses.length >= 5) {
    const vals = paidExpenses.map((e) => e.amountPesewas);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    if (sd > 0) {
      for (const e of paidExpenses) {
        if (e.amountPesewas > mean + 2 * sd) {
          unusualAmountCount++;
          if (!largestOutlier || e.amountPesewas > largestOutlier.amountPesewas) {
            largestOutlier = e;
          }
        }
      }
    }
  }

  if (potentialDuplicateCount > 0) {
    insights.push({
      key: `finance:anomaly-duplicates:${thisMonth}`,
      domain: 'finance',
      category: 'Anomaly Detection',
      title: `${potentialDuplicateCount} potential duplicate transaction${potentialDuplicateCount === 1 ? '' : 's'} flagged for verification`,
      description: 'Matching date, amount, and party (or duplicate reference) detected. This is a routine verification flag and does not imply wrongdoing.',
      severity: 'Warning',
      reportingPeriod,
      recommendation: 'Cross-check flagged entries against receipts and bank statements in the Ledger.',
      evidence: {
        dataUsed: ['finance_income_records', 'finance_expense_requests'],
        reportingPeriod,
        calculationMethod: 'Exact match grouping on (type, date, amount_pesewas, party) and reference_no',
        supportingRecords: [{ label: 'Flagged Groups', value: String(potentialDuplicateCount) }],
        limitations: ['Legitimate identical recurring payments on the same day can trigger this flag.'],
        reasonForRecommendation: 'Confirming potential duplicates prevents double-posting in the General Ledger.',
      },
      actionTarget: { portal: 'finance', section: 'audit', label: 'Review Flagged Records' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  if (unusualAmountCount > 0 && largestOutlier) {
    insights.push({
      key: `finance:anomaly-outlier:${thisMonth}`,
      domain: 'finance',
      category: 'Anomaly Detection',
      title: `${unusualAmountCount} expense amount${unusualAmountCount === 1 ? '' : 's'} significantly above typical range`,
      description: `Largest flagged item: "${sanitizeUntrustedText(largestOutlier.title, 80)}" (${formatPesewasGHS(largestOutlier.amountPesewas)}). This is a statistical variance note for review, not an accusation.`,
      severity: 'Attention Required',
      reportingPeriod,
      recommendation: 'Confirm supporting receipts and approval documentation are attached.',
      evidence: {
        dataUsed: ['finance_expense_requests (Paid)'],
        reportingPeriod,
        calculationMethod: 'amount > mean + 2 × standard_deviation across paid expenses',
        supportingRecords: [
          { label: 'Flagged Items', value: String(unusualAmountCount) },
          { label: 'Highest Value', value: formatPesewasGHS(largestOutlier.amountPesewas) },
          { label: 'Category', value: largestOutlier.category },
        ],
        limitations: ['Large approved capital projects can legitimately exceed normal operating ranges.'],
        reasonForRecommendation: 'Routine variance checks ensure documentation completeness.',
      },
      actionTarget: { portal: 'finance', section: 'expenses', label: 'Verify Large Expenses' },
      timestamp: nowIso,
      reviewStatus: 'Open',
    });
  }

  // Monthly time-series for forecasting (strictly posted income & paid expenses)
  const incMonthly = new Map<string, number>();
  for (const r of postedIncome) {
    const mk = getMonthKey(r.transactionDate);
    incMonthly.set(mk, (incMonthly.get(mk) ?? 0) + r.amountPesewas / 100);
  }
  const expMonthly = new Map<string, number>();
  for (const e of paidExpenses) {
    const mk = getMonthKey(expDate(e));
    expMonthly.set(mk, (expMonthly.get(mk) ?? 0) + e.amountPesewas / 100);
  }
  const allMonths = Array.from(new Set([...incMonthly.keys(), ...expMonthly.keys()])).sort();
  const incSeries = allMonths.map((mk) => ({ period: mk, value: incMonthly.get(mk) ?? 0 }));
  const expSeries = allMonths.map((mk) => ({ period: mk, value: expMonthly.get(mk) ?? 0 }));

  const forecasts: IntelligenceForecast[] = [
    buildForecast({
      id: 'finance-income',
      domain: 'finance',
      metricName: 'Monthly Church Income',
      unit: 'GHS',
      horizonMonths: 3,
      series: incSeries,
      assumptions: ['Uses posted income records only; unpaid pledges excluded.'],
    }),
    buildForecast({
      id: 'finance-income',
      domain: 'finance',
      metricName: 'Monthly Church Income',
      unit: 'GHS',
      horizonMonths: 6,
      series: incSeries,
      assumptions: ['Uses posted income records only; excludes unconfirmed/draft entries.'],
    }),
    buildForecast({
      id: 'finance-expense',
      domain: 'finance',
      metricName: 'Monthly Expenditure',
      unit: 'GHS',
      horizonMonths: 3,
      series: expSeries,
      assumptions: ['Uses paid expense records only; excludes cancelled/rejected requests.'],
    }),
    buildForecast({
      id: 'finance-income',
      domain: 'finance',
      metricName: 'Monthly Church Income',
      unit: 'GHS',
      horizonMonths: 12,
      series: incSeries,
      assumptions: ['Annual projection; review alongside Jan–Dec budget allocations.'],
    }),
  ];

  const finalInsights = sortAndDedupeInsights(insights);
  const metrics: FinanceIntelligenceMetrics = {
    currency: 'GHS',
    currentMonthIncomePesewas,
    previousMonthIncomePesewas,
    incomeDeltaPct,
    currentMonthExpensePesewas,
    previousMonthExpensePesewas,
    expenseDeltaPct,
    netPositionPesewas,
    totalCashPesewas,
    totalBankPesewas,
    outstandingPledgesPesewas,
    pendingApprovalsCount: pendingExpenses.length,
    pendingApprovalsPesewas,
    budgetUtilizationPct: budgetSummary.overallUtilizationPct,
    budgetsApproachingLimit,
    budgetsExceeded,
    restrictedFundCount: restrictedBalances.length,
    restrictedFundsBalancePesewas,
    potentialDuplicateCount,
    unusualAmountCount,
    unusualTimingCount,
    incomeByCategory,
    expenseByDepartment,
    monthsOfHistory: allMonths.length,
  };

  const summary =
    postedIncome.length === 0 && paidExpenses.length === 0
      ? `No posted financial transactions are recorded yet. Financial Intelligence is ready and will update automatically as income, expenses, budgets, and funds are posted.`
      : `${formatMonthLabel(thisMonth)}: ${formatPesewasGHS(currentMonthIncomePesewas)} posted income, ${formatPesewasGHS(currentMonthExpensePesewas)} paid expenses (net ${netPositionPesewas >= 0 ? 'surplus' : 'deficit'} of ${formatPesewasGHS(Math.abs(netPositionPesewas))}). ${pendingExpenses.length} expense approval${pendingExpenses.length === 1 ? '' : 's'} pending review.`;

  return {
    metrics,
    insights: finalInsights,
    recommendedActions: buildRecommendedActions(finalInsights),
    forecasts,
    summary,
    reportingPeriod,
  };
}
