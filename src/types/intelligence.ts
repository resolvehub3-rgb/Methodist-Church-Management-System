export type IntelligenceDomain = 'church' | 'finance';

export type IntelligenceSeverity =
  | 'Informational'
  | 'Positive'
  | 'Attention Required'
  | 'Warning'
  | 'Critical';

export type IntelligenceReviewStatus = 'Open' | 'Acknowledged' | 'Dismissed';

export type IntelligenceForecastHorizon = 3 | 6 | 12;

export interface IntelligenceEvidence {
  dataUsed: string[];
  reportingPeriod: string;
  calculationMethod: string;
  supportingRecords: Array<{ label: string; value: string }>;
  limitations: string[];
  reasonForRecommendation: string;
}

export interface IntelligenceActionTarget {
  portal: IntelligenceDomain;
  section: string;
  label: string;
}

export interface IntelligenceInsight {
  key: string;
  domain: IntelligenceDomain;
  category: string;
  title: string;
  description: string;
  severity: IntelligenceSeverity;
  reportingPeriod: string;
  recommendation: string;
  evidence: IntelligenceEvidence;
  actionTarget?: IntelligenceActionTarget;
  timestamp: string;
  reviewStatus: IntelligenceReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface IntelligenceForecastPoint {
  period: string; // e.g. '2026-11', '2027-02'
  label: string;  // e.g. 'Nov 2026', 'Feb 2027'
  actualValue?: number;
  projectedValue?: number;
  lowerBound?: number;
  upperBound?: number;
  isForecast: boolean;
}

export interface IntelligenceForecast {
  id: string;
  domain: IntelligenceDomain;
  metricName: string;
  unit: 'count' | 'GHS' | 'percent';
  horizonMonths: IntelligenceForecastHorizon;
  status: 'Available' | 'Insufficient Data';
  confidence: 'High' | 'Medium' | 'Low' | 'N/A';
  summary: string;
  assumptions: string[];
  limitations: string[];
  points: IntelligenceForecastPoint[];
}

export interface IntelligenceRecommendedAction {
  id: string;
  insightKey: string;
  label: string;
  severity: IntelligenceSeverity;
  actionTarget: IntelligenceActionTarget;
}

export interface ChurchIntelligenceMetrics {
  totalMembers: number;
  activeMembers: number;
  newMembersThisMonth: number;
  newMembersLastMonth: number;
  inactiveMembers: number;
  incompleteProfiles: number;
  branchCount: number;
  branchBreakdown: Array<{ name: string; members: number }>;
  attendanceSessionsRecorded: number;
  avgAttendanceCurrentMonth: number;
  avgAttendancePreviousMonth: number;
  attendanceDeltaPct: number | null;
  attendanceReportingGaps: number;
  totalMinistries: number;
  activeMinistries: number;
  ministriesMissingLeader: number;
  ministriesMissingSchedule: number;
  ministriesEmptyRoster: number;
  upcomingEvents: number;
  completedEventsMissingAttendance: number;
  totalVolunteers: number;
  pendingVolunteerDuties: number;
  inactiveStaffAccounts: number;
  pastoralIncluded: boolean;
  pastoralOpenCount: number;
  pastoralOverdueFollowUps: number;
  pastoralAnsweredCount: number;
  auditActionsLast30Days: number;
}

export interface FinanceIntelligenceMetrics {
  currency: 'GHS';
  currentMonthIncomePesewas: number;
  previousMonthIncomePesewas: number;
  incomeDeltaPct: number | null;
  currentMonthExpensePesewas: number;
  previousMonthExpensePesewas: number;
  expenseDeltaPct: number | null;
  netPositionPesewas: number;
  totalCashPesewas: number;
  totalBankPesewas: number;
  outstandingPledgesPesewas: number;
  pendingApprovalsCount: number;
  pendingApprovalsPesewas: number;
  budgetUtilizationPct: number;
  budgetsApproachingLimit: number;
  budgetsExceeded: number;
  restrictedFundCount: number;
  restrictedFundsBalancePesewas: number;
  potentialDuplicateCount: number;
  unusualAmountCount: number;
  unusualTimingCount: number;
  incomeByCategory: Array<{ category: string; amountPesewas: number }>;
  expenseByDepartment: Array<{ department: string; amountPesewas: number }>;
  monthsOfHistory: number;
}

export interface IntelligenceAnalysisSnapshot {
  id: string;
  domain: IntelligenceDomain;
  scopeLabel: string;
  generatedAt: string;
  reportingPeriod: string;
  modelUsed: string;
  aiEnhanced: boolean;
  providerNotice?: string;
  summary: string;
  insights: IntelligenceInsight[];
  recommendedActions: IntelligenceRecommendedAction[];
  forecasts: IntelligenceForecast[];
  churchMetrics?: ChurchIntelligenceMetrics;
  financeMetrics?: FinanceIntelligenceMetrics;
  openAlertsCount: number;
  fromCache?: boolean;
}

export interface IntelligenceAskResponse {
  answer: string;
  summary: string;
  severity: IntelligenceSeverity;
  keyPoints: string[];
  limitations: string[];
  suggestedFollowUps: string[];
  actionTarget?: IntelligenceActionTarget;
  modelUsed: string;
  aiEnhanced: boolean;
  providerNotice?: string;
  timestamp: string;
  evidenceUsed: string[];
}

export interface IntelligenceHistoryEntry {
  id: string;
  domain: IntelligenceDomain;
  actorName: string;
  actorRole: string;
  action: string;
  pageContext?: string;
  questionSummary?: string;
  modelUsed: string;
  status: string;
  summary?: string;
  insightsCount?: number;
  createdAt: string;
}

export const CHURCH_AI_ALLOWED_ROLES: readonly string[] = [
  'super_admin',
  'church_admin',
  'pastor',
  'ministry_leader',
  'attendance_officer',
  'volunteer_coordinator',
];

export const FINANCE_AI_ALLOWED_ROLES: readonly string[] = [
  'super_admin',
  'church_admin',
  'finance_officer',
  'finance_manager',
  'accountant',
  'cashier',
  'treasurer',
  'auditor',
];

export const PASTORAL_AGGREGATE_ALLOWED_ROLES: readonly string[] = [
  'super_admin',
  'church_admin',
  'pastor',
];

export function canRoleAccessIntelligenceDomain(
  roleCode: string | null | undefined,
  domain: IntelligenceDomain,
  hasActiveFinanceAssignment = false,
): boolean {
  if (!roleCode) return false;
  if (domain === 'church') {
    return CHURCH_AI_ALLOWED_ROLES.includes(roleCode);
  }
  return FINANCE_AI_ALLOWED_ROLES.includes(roleCode) || hasActiveFinanceAssignment;
}
