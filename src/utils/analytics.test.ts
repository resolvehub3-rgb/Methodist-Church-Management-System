import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyStore } from '../data/emptyStore';
import {
  computeAttendanceSummary,
  computeDashboardKPIs,
  computeDonationOverview,
  formatCompactGHS,
  formatEventDateParts,
  formatGHS,
  getInitials,
  parseMembersCSV,
  validateDonationInput,
  validateMemberInput,
} from './analytics';
import type { Donation, GraceHubStore, ServiceAttendanceRecord } from '../types/gracehub';

test('createEmptyStore returns zero fake users or sample records', () => {
  const empty = createEmptyStore();
  assert.equal(empty.currentUser.fullName, '');
  assert.equal(empty.churchSettings.churchName, '');
  assert.equal(empty.churchSettings.currency, 'GHS');
  assert.equal(empty.users.length, 0);
  assert.equal(empty.members.length, 0);
  assert.equal(empty.ministries.length, 0);
  assert.equal(empty.events.length, 0);
  assert.equal(empty.donations.length, 0);
  assert.equal(empty.expenses.length, 0);
  assert.equal(empty.pledges.length, 0);
  assert.equal(empty.attendance.length, 0);
  assert.equal(empty.prayerRequests.length, 0);
  assert.equal(empty.sermonSeries.length, 0);
  assert.equal(empty.sermons.length, 0);
  assert.equal(empty.volunteers.length, 0);
  assert.equal(empty.volunteerAssignments.length, 0);
  assert.equal(empty.notifications.length, 0);
  assert.equal(empty.auditLogs.length, 0);

  const kpis = computeDashboardKPIs(empty, '2026-12-26');
  assert.equal(kpis.totalMembers, 0);
  assert.equal(kpis.currentMonthDonations, 0);
  assert.equal(kpis.upcomingEventsCount, 0);
  assert.equal(kpis.activePrayerRequestsCount, 0);
});

test('formatGHS and formatCompactGHS use Ghana Cedi symbol', () => {
  assert.equal(formatGHS(284500), 'GH₵ 284,500');
  assert.equal(formatCompactGHS(182400), 'GH₵182K');
  assert.equal(formatCompactGHS(1_400_000), 'GH₵1.4M');
});

test('getInitials and formatEventDateParts produce crisp display strings', () => {
  assert.equal(getInitials('Member One'), 'MO');
  assert.equal(getInitials('Admin'), 'AD');
  assert.deepEqual(formatEventDateParts('2026-05-18'), { day: '18', month: 'MAY' });
});

test('computeDonationOverview excludes pending and rejected transactions from confirmed totals', () => {
  const donations: Donation[] = [
    {
      id: 'd1',
      donorName: 'Test Donor A',
      category: 'Tithes',
      paymentMethod: 'Mobile Money',
      amount: 5000,
      currency: 'GHS',
      referenceNo: 'GH-DON-1',
      date: '2026-12-10',
      createdAt: '2026-12-10T10:00:00Z',
      verificationStatus: 'Verified',
    },
    {
      id: 'd2',
      donorName: 'Pending Donor',
      category: 'Offerings',
      paymentMethod: 'Bank Transfer',
      amount: 99000,
      currency: 'GHS',
      referenceNo: 'GH-DON-2',
      date: '2026-12-11',
      createdAt: '2026-12-11T10:00:00Z',
      verificationStatus: 'Pending',
    },
    {
      id: 'd3',
      donorName: 'Test Donor B',
      category: 'Special Projects',
      paymentMethod: 'Cash',
      amount: 2500,
      currency: 'GHS',
      referenceNo: 'GH-DON-3',
      date: '2026-11-15',
      createdAt: '2026-11-15T10:00:00Z',
      verificationStatus: 'Verified',
    },
  ];

  const stats = computeDonationOverview(donations, 'last_6_months', '2026-12-26');
  assert.equal(stats.totalReceived, 7500);
  assert.equal(stats.tithes, 5000);
  assert.equal(stats.specialProjects, 2500);
  assert.equal(stats.pendingCount, 1);
  assert.equal(stats.pendingTotal, 99000);
  assert.equal(stats.points.length, 6);
  assert.equal(stats.points[5].isCurrent, true);
  assert.equal(stats.points[5].total, 5000);
});

test('computeDashboardKPIs calculates live counts from actual records', () => {
  const miniStore: Pick<GraceHubStore, 'members' | 'events' | 'donations' | 'prayerRequests' | 'notifications'> = {
    members: [
      { id: 'm1', firstName: 'A', lastName: 'B', gender: 'Female', phone: '0240000001', email: 'a@b.com', dateJoined: '2026-12-01', ministry: 'Choir', branch: 'Mamprobi Circuit', status: 'Active', createdAt: '' },
      { id: 'm2', firstName: 'C', lastName: 'D', gender: 'Male', phone: '0240000002', email: 'c@d.com', dateJoined: '2025-10-01', ministry: 'Youth', branch: 'Mamprobi Circuit', status: 'Active', createdAt: '' },
      { id: 'm3', firstName: 'E', lastName: 'F', gender: 'Male', phone: '0240000003', email: 'e@f.com', dateJoined: '2025-09-01', ministry: 'Youth', branch: 'Mamprobi Circuit', status: 'Archived', createdAt: '' },
    ],
    events: [
      { id: 'e1', title: 'Sunday Service', description: '', date: '2026-12-28', startTime: '9:00 AM', endTime: '11:00 AM', location: 'Main', category: 'Weekly', status: 'Scheduled', isRecurring: true, colorScheme: 'purple', attendeesCount: 0, createdAt: '' },
      { id: 'e2', title: 'Past Service', description: '', date: '2026-11-01', startTime: '9:00 AM', endTime: '11:00 AM', location: 'Main', category: 'Weekly', status: 'Completed', isRecurring: true, colorScheme: 'purple', attendeesCount: 0, createdAt: '' },
    ],
    donations: [
      { id: 'd1', donorName: 'A', category: 'Tithes', paymentMethod: 'Cash', amount: 1200, currency: 'GHS', referenceNo: '1', date: '2026-12-05', createdAt: '', verificationStatus: 'Verified' },
      { id: 'd2', donorName: 'B', category: 'Tithes', paymentMethod: 'Cash', amount: 1000, currency: 'GHS', referenceNo: '2', date: '2026-11-05', createdAt: '', verificationStatus: 'Verified' },
    ],
    prayerRequests: [
      { id: 'p1', requesterName: 'A', category: 'Healing', title: 'Health', requestText: 'Pray', status: 'New', isConfidential: false, assignedTo: 'Pastor', internalNotes: '', date: '2026-12-26', createdAt: '' },
      { id: 'p2', requesterName: 'B', category: 'Family', title: 'Home', requestText: 'Done', status: 'Answered', isConfidential: false, assignedTo: 'Pastor', internalNotes: '', date: '2026-12-20', createdAt: '' },
    ],
    notifications: [
      { id: 'n1', title: 'Test', message: 'Unread', type: 'system', isRead: false, createdAt: '' },
    ],
  };

  const kpis = computeDashboardKPIs(miniStore, '2026-12-26');
  assert.equal(kpis.totalMembers, 2);
  assert.equal(kpis.newMembersThisMonth, 1);
  assert.equal(kpis.upcomingEventsCount, 1);
  assert.equal(kpis.currentMonthDonations, 1200);
  assert.equal(kpis.donationChangePct, 20);
  assert.equal(kpis.activePrayerRequestsCount, 1);
  assert.equal(kpis.newPrayerRequestsToday, 1);
  assert.equal(kpis.unreadNotificationsCount, 1);
});

test('computeAttendanceSummary computes rate and month-over-month delta accurately', () => {
  const records: ServiceAttendanceRecord[] = [
    {
      id: 'a1',
      serviceName: 'Sunday Dec',
      serviceType: 'Sunday Service',
      date: '2026-12-07',
      branch: 'Mamprobi Circuit',
      presentMemberIds: ['1', '2', '3', '4'],
      absentMemberIds: ['5'],
      visitorsCount: 2,
      firstTimersCount: 1,
      newMembersCount: 1,
      totalRegisteredSnapshot: 5,
      createdAt: '',
    },
    {
      id: 'a2',
      serviceName: 'Sunday Nov',
      serviceType: 'Sunday Service',
      date: '2026-11-09',
      branch: 'Mamprobi Circuit',
      presentMemberIds: ['1', '2', '3'],
      absentMemberIds: ['4', '5'],
      visitorsCount: 1,
      firstTimersCount: 0,
      newMembersCount: 0,
      totalRegisteredSnapshot: 5,
      createdAt: '',
    },
  ];
  const stats = computeAttendanceSummary(records, '2026-12-26');
  assert.equal(stats.averageRate, 80);
  assert.equal(stats.deltaFromPreviousMonth, 20);
  assert.equal(stats.presentCount, 4);
  assert.equal(stats.absentCount, 1);
});

test('validation helpers and CSV parser reject malformed input', () => {
  const memberErrs = validateMemberInput({ firstName: '', lastName: 'Test', phone: '123', email: 'bad' });
  assert.ok(memberErrs.firstName);
  assert.ok(memberErrs.phone);
  assert.ok(memberErrs.email);

  const donErrs = validateDonationInput({ donorName: '', amount: -5, date: 'invalid' });
  assert.ok(donErrs.donorName);
  assert.ok(donErrs.amount);
  assert.ok(donErrs.date);

  const parsed = parseMembersCSV('First Name,Last Name,Phone,Email,Ministry,Branch\nTest,User,0241234567,test@example.org,Choir,Mamprobi Circuit\n,NoName,0240000000,x@y.com,Youth,Mamprobi Circuit');
  assert.equal(parsed.valid.length, 1);
  assert.equal(parsed.errors.length, 1);
});
