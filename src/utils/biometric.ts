import type {
  AttendanceDeviceEvent,
  AttendanceEntry,
  AttendanceSession,
  BiometricDevice,
  BiometricEnrollment,
  Member,
  Ministry,
} from '../types/gracehub';

/**
 * Hardware-agnostic connector interface for physical biometric fingerprint terminals
 * (e.g. ZKTeco, Suprema, Hikvision, DigitalPersona local bridge services).
 *
 * Implementations MUST communicate with real hardware SDK/API protocols and MUST NOT
 * return simulated/dummy enrollment or scan confirmations.
 */
export interface BiometricTerminalAdapter {
  readonly protocolName: string;
  checkConnection(device: BiometricDevice): Promise<{ online: boolean; details?: string }>;
  initiateEnrollment(input: {
    device: BiometricDevice;
    memberId: string;
    deviceUserId: string;
    fingerLabel: string;
  }): Promise<{ accepted: boolean; reason?: string }>;
  revokeEnrollment(input: {
    device: BiometricDevice;
    deviceUserId: string;
  }): Promise<{ revoked: boolean; reason?: string }>;
}

export interface CheckInMetrics {
  totalRegistered: number;
  enrolledCount: number;
  pendingEnrollmentCount: number;
  presentCount: number;
  excusedCount: number;
  absentCount: number;
  notYetCheckedInCount: number;
  attendancePercentage: number;
}

export interface DepartmentAttendanceRow {
  departmentId: string;
  departmentName: string;
  leaderName: string;
  totalMembers: number;
  presentCount: number;
  excusedCount: number;
  absentCount: number;
  attendancePercentage: number;
  memberIds: string[];
}

export interface PeriodAttendanceRow {
  periodKey: string; // YYYY-MM or YYYY
  sessionsCount: number;
  presentCount: number;
  biometricCount: number;
  manualCount: number;
  excusedCount: number;
  attendancePercentage: number;
}

export interface MemberAttendanceHistoryRow {
  sessionId: string;
  sessionName: string;
  serviceDate: string;
  status: AttendanceEntry['status'];
  attendanceMethod?: AttendanceEntry['attendanceMethod'];
  checkedInAt?: string;
  departmentName: string;
}

export interface CheckInDecisionInput {
  member?: Member | null;
  enrollment?: BiometricEnrollment | null;
  session?: AttendanceSession | null;
  existingEntries: AttendanceEntry[];
  existingEvents: AttendanceDeviceEvent[];
  deviceEventId: string;
  eventTimestamp: string;
  method: 'Biometric' | 'Manual';
}

export type CheckInDecisionResult =
  | {
      outcome: 'Recorded';
      memberId: string;
      sessionId: string;
      departmentName: string;
      checkedInAt: string;
    }
  | {
      outcome: 'Duplicate';
      reason: string;
      memberId: string;
      sessionId: string;
      originalCheckedInAt: string;
    }
  | {
      outcome: 'Rejected';
      reason: string;
    };

/**
 * Pure, deterministic check-in decision engine enforcing:
 * - Active Main Church session required (blocks closed/missing sessions)
 * - Existing non-archived member required
 * - Biometric enrollment check for terminal scans
 * - Duplicate prevention on both deviceEventId AND (memberId, serviceSessionId)
 * - Preservation of the original check-in timestamp on repeated scans
 */
export function evaluateCheckIn(input: CheckInDecisionInput): CheckInDecisionResult {
  const { member, enrollment, session, existingEntries, existingEvents, deviceEventId, eventTimestamp, method } = input;

  if (!session) {
    return { outcome: 'Rejected', reason: 'No active Main Church attendance session is open.' };
  }
  if (session.sessionStatus !== 'Active') {
    return { outcome: 'Rejected', reason: `Session "${session.sessionName}" is closed.` };
  }
  if (session.churchArea !== 'Main Church') {
    return { outcome: 'Rejected', reason: 'Only Main Church attendance sessions accept check-ins in this phase.' };
  }
  if (!member) {
    return { outcome: 'Rejected', reason: 'No member record matches this biometric identifier.' };
  }
  if (member.status === 'Archived') {
    return { outcome: 'Rejected', reason: 'Archived members cannot check in.' };
  }
  if (method === 'Biometric' && (!enrollment || enrollment.enrollmentStatus !== 'Enrolled')) {
    return { outcome: 'Rejected', reason: 'Member fingerprint is not actively enrolled.' };
  }

  // Idempotency guard 1: repeated deviceEventId
  const duplicateEvent = existingEvents.find((ev) => ev.deviceEventId === deviceEventId);
  if (duplicateEvent) {
    const existingForMember = existingEntries.find(
      (e) => e.memberId === member.id && e.serviceSessionId === session.id,
    );
    return {
      outcome: 'Duplicate',
      reason: 'Duplicate device event already processed.',
      memberId: member.id,
      sessionId: session.id,
      originalCheckedInAt: existingForMember?.checkedInAt ?? duplicateEvent.eventTimestamp,
    };
  }

  // Idempotency guard 2: unique (memberId, serviceSessionId)
  const existingEntry = existingEntries.find(
    (e) => e.memberId === member.id && e.serviceSessionId === session.id && e.status === 'Present',
  );
  if (existingEntry) {
    return {
      outcome: 'Duplicate',
      reason: 'Your attendance has already been recorded.',
      memberId: member.id,
      sessionId: session.id,
      originalCheckedInAt: existingEntry.checkedInAt,
    };
  }

  return {
    outcome: 'Recorded',
    memberId: member.id,
    sessionId: session.id,
    departmentName: member.ministry || 'General Fellowship',
    checkedInAt: eventTimestamp,
  };
}

/**
 * Deduplicates and chronologically orders offline-queued terminal events
 * so the earliest valid scan timestamp is always preserved during sync.
 */
export function normalizeOfflineEvents<T extends { deviceEventId: string; eventTimestamp: string }>(
  events: T[],
  alreadyProcessedIds: Set<string>,
): { toProcess: T[]; skippedDuplicates: T[] } {
  const seen = new Set<string>(alreadyProcessedIds);
  const sorted = [...events].sort((a, b) => a.eventTimestamp.localeCompare(b.eventTimestamp));
  const toProcess: T[] = [];
  const skippedDuplicates: T[] = [];

  for (const ev of sorted) {
    const key = ev.deviceEventId.trim();
    if (!key || seen.has(key)) {
      skippedDuplicates.push(ev);
      continue;
    }
    seen.add(key);
    toProcess.push(ev);
  }
  return { toProcess, skippedDuplicates };
}

/**
 * Resolves the single authoritative enrollment status for a member.
 */
export function getMemberBiometricEnrollment(
  memberId: string,
  enrollments: BiometricEnrollment[],
): BiometricEnrollment | undefined {
  return enrollments.find((e) => e.memberId === memberId);
}

/**
 * Computes real-time Main Church biometric & session attendance KPI metrics.
 */
export function computeBiometricMetrics(
  members: Member[],
  enrollments: BiometricEnrollment[],
  sessionEntries: AttendanceEntry[],
  sessionClosed = false,
): CheckInMetrics {
  const activeMembers = members.filter((m) => m.status !== 'Archived');
  const activeIdSet = new Set(activeMembers.map((m) => m.id));

  const enrolledCount = enrollments.filter(
    (e) => activeIdSet.has(e.memberId) && e.enrollmentStatus === 'Enrolled',
  ).length;
  const pendingEnrollmentCount = enrollments.filter(
    (e) => activeIdSet.has(e.memberId) && e.enrollmentStatus === 'Pending',
  ).length;

  const presentIds = new Set<string>();
  const excusedIds = new Set<string>();
  for (const entry of sessionEntries) {
    if (!activeIdSet.has(entry.memberId)) continue;
    if (entry.status === 'Present') presentIds.add(entry.memberId);
    else if (entry.status === 'Excused') excusedIds.add(entry.memberId);
  }

  const totalRegistered = activeMembers.length;
  const presentCount = presentIds.size;
  const excusedCount = excusedIds.size;
  const remaining = Math.max(0, totalRegistered - presentCount - excusedCount);
  const attendancePercentage = totalRegistered > 0 ? Math.round((presentCount / totalRegistered) * 100) : 0;

  return {
    totalRegistered,
    enrolledCount,
    pendingEnrollmentCount,
    presentCount,
    excusedCount,
    absentCount: sessionClosed ? remaining : 0,
    notYetCheckedInCount: sessionClosed ? 0 : remaining,
    attendancePercentage,
  };
}

/**
 * Reuses existing Ministries/Departments and Member relationships without duplicating tables.
 */
export function computeDepartmentAttendance(
  ministries: Ministry[],
  members: Member[],
  sessionEntries: AttendanceEntry[],
): DepartmentAttendanceRow[] {
  const activeMembers = members.filter((m) => m.status !== 'Archived');
  const entryMap = new Map<string, AttendanceEntry>();
  for (const entry of sessionEntries) {
    const existing = entryMap.get(entry.memberId);
    if (!existing || entry.status === 'Present') {
      entryMap.set(entry.memberId, entry);
    }
  }

  const rows: DepartmentAttendanceRow[] = ministries.map((min) => {
    const memberIds = new Set<string>(min.memberIds);
    for (const m of activeMembers) {
      if (m.ministry && m.ministry.toLowerCase() === min.name.toLowerCase()) {
        memberIds.add(m.id);
      }
    }
    const validIds = [...memberIds].filter((id) => activeMembers.some((m) => m.id === id));
    let presentCount = 0;
    let excusedCount = 0;
    for (const id of validIds) {
      const entry = entryMap.get(id);
      if (entry?.status === 'Present') presentCount++;
      else if (entry?.status === 'Excused') excusedCount++;
    }
    const totalMembers = validIds.length;
    const absentCount = Math.max(0, totalMembers - presentCount - excusedCount);
    return {
      departmentId: min.id,
      departmentName: min.name,
      leaderName: min.leaderName || 'Unassigned',
      totalMembers,
      presentCount,
      excusedCount,
      absentCount,
      attendancePercentage: totalMembers > 0 ? Math.round((presentCount / totalMembers) * 100) : 0,
      memberIds: validIds,
    };
  });

  // Include members under "General Fellowship" if not already listed as a ministry record
  const knownNames = new Set(ministries.map((m) => m.name.toLowerCase()));
  const ungrouped = activeMembers.filter((m) => !knownNames.has((m.ministry || 'General Fellowship').toLowerCase()));
  if (ungrouped.length > 0) {
    const groupedByName = new Map<string, Member[]>();
    for (const m of ungrouped) {
      const key = m.ministry || 'General Fellowship';
      const list = groupedByName.get(key) ?? [];
      list.push(m);
      groupedByName.set(key, list);
    }
    for (const [deptName, list] of groupedByName) {
      let presentCount = 0;
      let excusedCount = 0;
      for (const m of list) {
        const entry = entryMap.get(m.id);
        if (entry?.status === 'Present') presentCount++;
        else if (entry?.status === 'Excused') excusedCount++;
      }
      const totalMembers = list.length;
      rows.push({
        departmentId: `dept-${deptName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        departmentName: deptName,
        leaderName: 'Unassigned',
        totalMembers,
        presentCount,
        excusedCount,
        absentCount: Math.max(0, totalMembers - presentCount - excusedCount),
        attendancePercentage: totalMembers > 0 ? Math.round((presentCount / totalMembers) * 100) : 0,
        memberIds: list.map((m) => m.id),
      });
    }
  }

  return rows.sort((a, b) => a.departmentName.localeCompare(b.departmentName));
}

export function computePeriodAttendanceReport(
  sessions: AttendanceSession[],
  entries: AttendanceEntry[],
  activeMemberCount: number,
  granularity: 'monthly' | 'annual',
): PeriodAttendanceRow[] {
  const keyLen = granularity === 'monthly' ? 7 : 4;
  const groups = new Map<string, AttendanceSession[]>();
  for (const s of sessions) {
    const key = s.serviceDate.slice(0, keyLen);
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const rows: PeriodAttendanceRow[] = [];
  for (const [periodKey, groupSessions] of groups) {
    const sessionIds = new Set(groupSessions.map((s) => s.id));
    const groupEntries = entries.filter((e) => sessionIds.has(e.serviceSessionId));
    const presentCount = groupEntries.filter((e) => e.status === 'Present').length;
    const biometricCount = groupEntries.filter((e) => e.status === 'Present' && e.attendanceMethod === 'Biometric').length;
    const manualCount = groupEntries.filter((e) => e.status === 'Present' && e.attendanceMethod === 'Manual').length;
    const excusedCount = groupEntries.filter((e) => e.status === 'Excused').length;
    const denom = Math.max(0, activeMemberCount * groupSessions.length);
    rows.push({
      periodKey,
      sessionsCount: groupSessions.length,
      presentCount,
      biometricCount,
      manualCount,
      excusedCount,
      attendancePercentage: denom > 0 ? Math.round((presentCount / denom) * 100) : 0,
    });
  }
  return rows.sort((a, b) => b.periodKey.localeCompare(a.periodKey));
}

export function computeMemberAttendanceHistory(
  member: Member,
  sessions: AttendanceSession[],
  entries: AttendanceEntry[],
): MemberAttendanceHistoryRow[] {
  return [...sessions]
    .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate))
    .map((session) => {
      const entry = entries.find((e) => e.serviceSessionId === session.id && e.memberId === member.id);
      return {
        sessionId: session.id,
        sessionName: session.sessionName,
        serviceDate: session.serviceDate,
        status: entry?.status ?? 'Absent',
        attendanceMethod: entry?.attendanceMethod,
        checkedInAt: entry?.checkedInAt,
        departmentName: entry?.departmentName || member.ministry || 'General Fellowship',
      };
    });
}

export function isDeviceOnline(device: BiometricDevice, nowMs = Date.now(), thresholdMs = 120_000): boolean {
  if (!device.isActive || device.connectionStatus === 'Disabled') return false;
  if (device.connectionStatus !== 'Online' || !device.lastSeenAt) return false;
  const seenMs = new Date(device.lastSeenAt).getTime();
  if (Number.isNaN(seenMs)) return false;
  return nowMs - seenMs <= thresholdMs;
}

export function formatCheckInTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(dt);
}
