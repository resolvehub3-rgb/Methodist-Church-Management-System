import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBiometricMetrics,
  computeDepartmentAttendance,
  computeMemberAttendanceHistory,
  computePeriodAttendanceReport,
  evaluateCheckIn,
  isDeviceOnline,
  normalizeOfflineEvents,
} from './biometric';
import type {
  AttendanceDeviceEvent,
  AttendanceEntry,
  AttendanceSession,
  BiometricDevice,
  BiometricEnrollment,
  Member,
  Ministry,
} from '../types/gracehub';

const baseMember: Member = {
  id: 'mem-1',
  firstName: 'Ada',
  lastName: 'Mensah',
  gender: 'Female',
  phone: '0240000001',
  email: 'ada@example.org',
  dateJoined: '2026-01-10',
  ministry: 'Worship Ministry',
  branch: 'Mamprobi Circuit',
  status: 'Active',
  createdAt: '2026-01-10T08:00:00.000Z',
};

const enrolledRecord: BiometricEnrollment = {
  id: 'enr-1',
  memberId: 'mem-1',
  deviceId: 'dev-1',
  deviceUserId: '1001',
  enrollmentStatus: 'Enrolled',
  consentGiven: true,
  consentRecordedAt: '2026-01-10T09:00:00.000Z',
  fingerLabel: 'Right Thumb',
  enrolledAt: '2026-01-10T09:05:00.000Z',
  updatedAt: '2026-01-10T09:05:00.000Z',
};

const activeSession: AttendanceSession = {
  id: 'sess-1',
  sessionName: 'Main Sunday Service',
  churchArea: 'Main Church',
  branchName: 'Mamprobi Circuit',
  serviceDate: '2026-12-27',
  startTime: '08:00',
  endTime: '11:30',
  sessionStatus: 'Active',
  createdAt: '2026-12-27T07:00:00.000Z',
};

test('evaluateCheckIn records first valid biometric scan and rejects duplicate scan preserving original timestamp', () => {
  const first = evaluateCheckIn({
    member: baseMember,
    enrollment: enrolledRecord,
    session: activeSession,
    existingEntries: [],
    existingEvents: [],
    deviceEventId: 'evt-001',
    eventTimestamp: '2026-12-27T08:30:00.000Z',
    method: 'Biometric',
  });
  assert.equal(first.outcome, 'Recorded');
  if (first.outcome !== 'Recorded') return;
  assert.equal(first.departmentName, 'Worship Ministry');
  assert.equal(first.checkedInAt, '2026-12-27T08:30:00.000Z');

  const existingEntries: AttendanceEntry[] = [
    {
      id: 'att-1',
      serviceSessionId: 'sess-1',
      memberId: 'mem-1',
      departmentName: 'Worship Ministry',
      attendanceMethod: 'Biometric',
      status: 'Present',
      deviceId: 'dev-1',
      deviceEventId: 'evt-001',
      checkedInAt: '2026-12-27T08:30:00.000Z',
    },
  ];
  const existingEvents: AttendanceDeviceEvent[] = [
    {
      id: 'de-1',
      deviceEventId: 'evt-001',
      deviceId: 'dev-1',
      deviceUserId: '1001',
      memberId: 'mem-1',
      serviceSessionId: 'sess-1',
      eventTimestamp: '2026-12-27T08:30:00.000Z',
      receivedAt: '2026-12-27T08:30:01.000Z',
      processingStatus: 'Recorded',
    },
  ];

  // Repeat scan 15 minutes later with a NEW deviceEventId must be rejected as Duplicate keeping 08:30 timestamp
  const second = evaluateCheckIn({
    member: baseMember,
    enrollment: enrolledRecord,
    session: activeSession,
    existingEntries,
    existingEvents,
    deviceEventId: 'evt-002',
    eventTimestamp: '2026-12-27T08:45:00.000Z',
    method: 'Biometric',
  });
  assert.equal(second.outcome, 'Duplicate');
  if (second.outcome === 'Duplicate') {
    assert.equal(second.originalCheckedInAt, '2026-12-27T08:30:00.000Z');
  }

  // Replayed identical deviceEventId must also be rejected as Duplicate
  const replay = evaluateCheckIn({
    member: baseMember,
    enrollment: enrolledRecord,
    session: activeSession,
    existingEntries,
    existingEvents,
    deviceEventId: 'evt-001',
    eventTimestamp: '2026-12-27T08:30:00.000Z',
    method: 'Biometric',
  });
  assert.equal(replay.outcome, 'Duplicate');
});

test('evaluateCheckIn rejects closed sessions, unenrolled members, and archived members', () => {
  const closedSession: AttendanceSession = { ...activeSession, sessionStatus: 'Closed' };
  const resClosed = evaluateCheckIn({
    member: baseMember,
    enrollment: enrolledRecord,
    session: closedSession,
    existingEntries: [],
    existingEvents: [],
    deviceEventId: 'evt-c',
    eventTimestamp: '2026-12-27T12:00:00.000Z',
    method: 'Biometric',
  });
  assert.equal(resClosed.outcome, 'Rejected');

  const resUnenrolled = evaluateCheckIn({
    member: baseMember,
    enrollment: { ...enrolledRecord, enrollmentStatus: 'Pending' },
    session: activeSession,
    existingEntries: [],
    existingEvents: [],
    deviceEventId: 'evt-p',
    eventTimestamp: '2026-12-27T08:30:00.000Z',
    method: 'Biometric',
  });
  assert.equal(resUnenrolled.outcome, 'Rejected');

  const resArchived = evaluateCheckIn({
    member: { ...baseMember, status: 'Archived' },
    enrollment: enrolledRecord,
    session: activeSession,
    existingEntries: [],
    existingEvents: [],
    deviceEventId: 'evt-a',
    eventTimestamp: '2026-12-27T08:30:00.000Z',
    method: 'Biometric',
  });
  assert.equal(resArchived.outcome, 'Rejected');
});

test('normalizeOfflineEvents sorts chronologically and removes duplicate deviceEventIds', () => {
  const { toProcess, skippedDuplicates } = normalizeOfflineEvents(
    [
      { deviceEventId: 'ev-2', eventTimestamp: '2026-12-27T08:40:00.000Z' },
      { deviceEventId: 'ev-1', eventTimestamp: '2026-12-27T08:25:00.000Z' },
      { deviceEventId: 'ev-1', eventTimestamp: '2026-12-27T08:25:00.000Z' },
      { deviceEventId: 'ev-0', eventTimestamp: '2026-12-27T08:10:00.000Z' },
    ],
    new Set(['ev-0']),
  );
  assert.equal(toProcess.length, 2);
  assert.equal(toProcess[0].deviceEventId, 'ev-1');
  assert.equal(toProcess[1].deviceEventId, 'ev-2');
  assert.equal(skippedDuplicates.length, 2);
});

test('computeBiometricMetrics and computeDepartmentAttendance aggregate accurately', () => {
  const mem2: Member = { ...baseMember, id: 'mem-2', firstName: 'Ben', ministry: 'Worship Ministry' };
  const mem3: Member = { ...baseMember, id: 'mem-3', firstName: 'Chloe', ministry: 'Ushering' };
  const ministries: Ministry[] = [
    {
      id: 'min-1',
      name: 'Worship Ministry',
      description: '',
      leaderName: 'Leader One',
      meetingSchedule: '',
      location: '',
      status: 'Active',
      accentColor: 'purple',
      memberIds: ['mem-1', 'mem-2'],
      activities: [],
      createdAt: '',
    },
  ];
  const entries: AttendanceEntry[] = [
    {
      id: 'att-1',
      serviceSessionId: 'sess-1',
      memberId: 'mem-1',
      departmentName: 'Worship Ministry',
      attendanceMethod: 'Biometric',
      status: 'Present',
      checkedInAt: '2026-12-27T08:30:00.000Z',
    },
  ];

  const metricsOpen = computeBiometricMetrics([baseMember, mem2, mem3], [enrolledRecord], entries, false);
  assert.equal(metricsOpen.totalRegistered, 3);
  assert.equal(metricsOpen.enrolledCount, 1);
  assert.equal(metricsOpen.presentCount, 1);
  assert.equal(metricsOpen.notYetCheckedInCount, 2);
  assert.equal(metricsOpen.absentCount, 0);
  assert.equal(metricsOpen.attendancePercentage, 33);

  const metricsClosed = computeBiometricMetrics([baseMember, mem2, mem3], [enrolledRecord], entries, true);
  assert.equal(metricsClosed.absentCount, 2);
  assert.equal(metricsClosed.notYetCheckedInCount, 0);

  const depts = computeDepartmentAttendance(ministries, [baseMember, mem2, mem3], entries);
  const worship = depts.find((d) => d.departmentName === 'Worship Ministry');
  assert.ok(worship);
  assert.equal(worship.totalMembers, 2);
  assert.equal(worship.presentCount, 1);
  assert.equal(worship.absentCount, 1);
  assert.equal(worship.attendancePercentage, 50);

  const monthly = computePeriodAttendanceReport([activeSession], entries, 3, 'monthly');
  assert.equal(monthly[0].periodKey, '2026-12');
  assert.equal(monthly[0].biometricCount, 1);

  const history = computeMemberAttendanceHistory(baseMember, [activeSession], entries);
  assert.equal(history[0].status, 'Present');
});

test('isDeviceOnline requires active enabled device with fresh heartbeat', () => {
  const now = Date.parse('2026-12-27T08:30:00.000Z');
  const online: BiometricDevice = {
    id: 'dev-1',
    deviceName: 'Entrance Scanner',
    deviceModel: 'Terminal X',
    serialNumber: 'SN-001',
    location: 'Main Entrance',
    protocol: 'HTTP Push / Local Bridge',
    connectionStatus: 'Online',
    lastSeenAt: '2026-12-27T08:29:30.000Z',
    isActive: true,
    createdAt: '',
  };
  assert.equal(isDeviceOnline(online, now), true);
  assert.equal(isDeviceOnline({ ...online, lastSeenAt: '2026-12-27T08:20:00.000Z' }, now), false);
  assert.equal(isDeviceOnline({ ...online, isActive: false }, now), false);
});
