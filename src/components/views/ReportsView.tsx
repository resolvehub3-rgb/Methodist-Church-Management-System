import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { GraceHubStore } from '../../types/gracehub';
import {
  computeAttendanceSummary,
  computeDonationOverview,
  exportToCSV,
  formatGHS,
} from '../../utils/analytics';
import {
  computeBiometricMetrics,
  computeDepartmentAttendance,
  computeMemberAttendanceHistory,
  computePeriodAttendanceReport,
  formatCheckInTime,
} from '../../utils/biometric';
import { AttendanceChart } from '../charts/AttendanceChart';
import { DonationChart } from '../charts/DonationChart';

type ReportTab =
  | 'donations'
  | 'membership'
  | 'main_attendance'
  | 'department_attendance'
  | 'member_history'
  | 'monthly_attendance'
  | 'annual_attendance'
  | 'biometric_enrollment'
  | 'expenses'
  | 'ministries'
  | 'events'
  | 'volunteers'
  | 'growth';

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'main_attendance', label: 'Main Church Attendance' },
  { id: 'department_attendance', label: 'Department Attendance' },
  { id: 'member_history', label: 'Member Attendance History' },
  { id: 'monthly_attendance', label: 'Monthly Attendance' },
  { id: 'annual_attendance', label: 'Annual Attendance' },
  { id: 'biometric_enrollment', label: 'Biometric Enrollment' },
  { id: 'donations', label: 'Donations' },
  { id: 'membership', label: 'Membership' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'ministries', label: 'Ministries' },
  { id: 'events', label: 'Events' },
  { id: 'volunteers', label: 'Volunteers' },
  { id: 'growth', label: 'Growth' },
];

export function ReportsView({
  store,
  onNotify,
}: {
  store: GraceHubStore;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}) {
  const [tab, setTab] = useState<ReportTab>('main_attendance');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const today = new Date().toISOString().slice(0, 10);

  const donations = computeDonationOverview(store.donations, 'last_6_months', today);
  const attendance = computeAttendanceSummary(store.attendance, today);
  const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0);
  const activeMembers = useMemo(() => store.members.filter((m) => m.status !== 'Archived'), [store.members]);
  const memberMap = useMemo(() => new Map(store.members.map((m) => [m.id, m])), [store.members]);
  const latestSession = store.attendanceSessions[0] ?? null;

  const mainSessionEntries = useMemo(
    () =>
      latestSession
        ? store.attendanceEntries.filter((e) => e.serviceSessionId === latestSession.id)
        : store.attendanceEntries,
    [store.attendanceEntries, latestSession],
  );

  const bioMetrics = useMemo(
    () =>
      computeBiometricMetrics(
        store.members,
        store.biometricEnrollments,
        mainSessionEntries,
        latestSession?.sessionStatus === 'Closed',
      ),
    [store.members, store.biometricEnrollments, mainSessionEntries, latestSession],
  );

  const departmentRows = useMemo(
    () => computeDepartmentAttendance(store.ministries, store.members, mainSessionEntries),
    [store.ministries, store.members, mainSessionEntries],
  );

  const monthlyRows = useMemo(
    () => computePeriodAttendanceReport(store.attendanceSessions, store.attendanceEntries, activeMembers.length, 'monthly'),
    [store.attendanceSessions, store.attendanceEntries, activeMembers.length],
  );

  const annualRows = useMemo(
    () => computePeriodAttendanceReport(store.attendanceSessions, store.attendanceEntries, activeMembers.length, 'annual'),
    [store.attendanceSessions, store.attendanceEntries, activeMembers.length],
  );

  const chosenMember = activeMembers.find((m) => m.id === selectedMemberId) ?? activeMembers[0] ?? null;
  const memberHistoryRows = useMemo(
    () =>
      chosenMember
        ? computeMemberAttendanceHistory(chosenMember, store.attendanceSessions, store.attendanceEntries)
        : [],
    [chosenMember, store.attendanceSessions, store.attendanceEntries],
  );

  const enrollmentMap = useMemo(
    () => new Map(store.biometricEnrollments.map((e) => [e.memberId, e])),
    [store.biometricEnrollments],
  );

  const exportActiveReport = () => {
    if (tab === 'main_attendance') {
      exportToCSV(
        `nazareth-main-church-attendance-${today}.csv`,
        ['Session', 'Date', 'Member', 'Department', 'Method', 'Status', 'Check-in Time'],
        store.attendanceEntries.map((e) => {
          const sess = store.attendanceSessions.find((s) => s.id === e.serviceSessionId);
          const m = memberMap.get(e.memberId);
          return [
            sess?.sessionName ?? e.serviceSessionId,
            sess?.serviceDate ?? e.checkedInAt.slice(0, 10),
            m ? `${m.firstName} ${m.lastName}` : e.memberId,
            e.departmentName,
            e.attendanceMethod,
            e.status,
            e.checkedInAt,
          ];
        }),
      );
    } else if (tab === 'department_attendance') {
      exportToCSV(
        `nazareth-department-attendance-${today}.csv`,
        ['Department', 'Leader', 'Total Registered', 'Present', 'Excused', 'Absent', 'Attendance %'],
        departmentRows.map((d) => [
          d.departmentName,
          d.leaderName,
          d.totalMembers,
          d.presentCount,
          d.excusedCount,
          d.absentCount,
          `${d.attendancePercentage}%`,
        ]),
      );
    } else if (tab === 'member_history' && chosenMember) {
      exportToCSV(
        `nazareth-member-attendance-${chosenMember.firstName}-${chosenMember.lastName}-${today}.csv`,
        ['Date', 'Session', 'Department', 'Method', 'Status', 'Check-in Time'],
        memberHistoryRows.map((r) => [
          r.serviceDate,
          r.sessionName,
          r.departmentName,
          r.attendanceMethod ?? '—',
          r.status,
          r.checkedInAt ?? '—',
        ]),
      );
    } else if (tab === 'monthly_attendance') {
      exportToCSV(
        `nazareth-monthly-attendance-${today}.csv`,
        ['Month', 'Sessions', 'Present', 'Biometric', 'Manual', 'Excused', 'Attendance %'],
        monthlyRows.map((r) => [r.periodKey, r.sessionsCount, r.presentCount, r.biometricCount, r.manualCount, r.excusedCount, `${r.attendancePercentage}%`]),
      );
    } else if (tab === 'annual_attendance') {
      exportToCSV(
        `nazareth-annual-attendance-${today}.csv`,
        ['Year', 'Sessions', 'Present', 'Biometric', 'Manual', 'Excused', 'Attendance %'],
        annualRows.map((r) => [r.periodKey, r.sessionsCount, r.presentCount, r.biometricCount, r.manualCount, r.excusedCount, `${r.attendancePercentage}%`]),
      );
    } else if (tab === 'biometric_enrollment') {
      exportToCSV(
        `nazareth-biometric-enrollment-${today}.csv`,
        ['Member ID', 'Member Name', 'Department', 'Status', 'Device User ID', 'Finger', 'Enrolled At'],
        activeMembers.map((m) => {
          const enr = enrollmentMap.get(m.id);
          return [
            m.id,
            `${m.firstName} ${m.lastName}`,
            m.ministry,
            enr?.enrollmentStatus ?? m.biometricStatus ?? 'Not Enrolled',
            enr?.deviceUserId ?? '',
            enr?.fingerLabel ?? '',
            enr?.enrolledAt ?? '',
          ];
        }),
      );
    } else if (tab === 'donations' || tab === 'growth') {
      exportToCSV(
        `nazareth-donation-report-${today}.csv`,
        ['Month', 'Tithes (GHS)', 'Offerings (GHS)', 'Special Projects (GHS)', 'Total (GHS)'],
        donations.points.map((p) => [p.monthKey, p.tithes, p.offerings, p.specialProjects, p.total]),
      );
    } else if (tab === 'membership') {
      exportToCSV(
        `nazareth-membership-report-${today}.csv`,
        ['Name', 'Branch', 'Ministry', 'Status', 'Date Joined'],
        store.members.map((m) => [`${m.firstName} ${m.lastName}`, m.branch, m.ministry, m.status, m.dateJoined]),
      );
    } else if (tab === 'expenses') {
      exportToCSV(
        `nazareth-expenses-report-${today}.csv`,
        ['Reference', 'Title', 'Category', 'Date', 'Amount (GHS)'],
        store.expenses.map((e) => [e.referenceNo, e.title, e.category, e.date, e.amount]),
      );
    } else {
      exportToCSV(
        `nazareth-${tab}-report-${today}.csv`,
        ['Category', 'Metric', 'Value'],
        [
          ['Ministries', 'Active Ministries', store.ministries.length],
          ['Events', 'Scheduled Events', store.events.length],
          ['Volunteers', 'Active Volunteers', store.volunteers.length],
        ],
      );
    }
    onNotify(`Exported ${tab.replace(/_/g, ' ')} report as CSV.`, 'success');
  };

  const isAttendanceReportTab = [
    'main_attendance',
    'department_attendance',
    'member_history',
    'monthly_attendance',
    'annual_attendance',
    'biometric_enrollment',
  ].includes(tab);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Reports &amp; Analytics</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            Printable statements and Excel/CSV exports across attendance, biometric enrollment, and church finance.
          </p>
        </div>
        <div className="flex items-center gap-2.5 no-print">
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold">
            <Printer className="w-4 h-4 text-[#4D2380]" /> Print / PDF
          </button>
          <button type="button" onClick={exportActiveReport} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold">
            <Download className="w-4 h-4 text-[#E8BD43]" /> Export Excel / CSV
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white rounded-2xl border border-[#E8E4ED] no-print">
        {REPORT_TABS.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setTab(rt.id)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === rt.id ? 'bg-[#35145E] text-white' : 'text-[#777381] hover:text-[#35145E]'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {/* Biometric & Attendance Reports */}
      {isAttendanceReportTab && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4">
              <span className="text-[11px] font-semibold text-[#777381]">Registered Members</span>
              <div className="font-display text-2xl font-bold text-[#35145E] tabular-nums mt-1">{bioMetrics.totalRegistered}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4">
              <span className="text-[11px] font-semibold text-[#777381]">Enrolled Fingerprints</span>
              <div className="font-display text-2xl font-bold text-[#4D2380] tabular-nums mt-1">{bioMetrics.enrolledCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4">
              <span className="text-[11px] font-semibold text-[#777381]">Main Church Sessions</span>
              <div className="font-display text-2xl font-bold text-[#D9A91F] tabular-nums mt-1">{store.attendanceSessions.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4">
              <span className="text-[11px] font-semibold text-[#777381]">Latest Attendance Rate</span>
              <div className="font-display text-2xl font-bold text-[#26A269] tabular-nums mt-1">{bioMetrics.attendancePercentage}%</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E4ED] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#35145E]">
                  {REPORT_TABS.find((t) => t.id === tab)?.label} Report
                </h2>
                <p className="text-xs text-[#777381]">Generated {today} · Mamprobi Circuit — Main Church</p>
              </div>
              {tab === 'member_history' && (
                <select
                  aria-label="Select member for history report"
                  value={chosenMember?.id ?? ''}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-[#E8E4ED] bg-white text-xs font-medium"
                >
                  {activeMembers.length === 0 && <option value="">No members registered</option>}
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="overflow-x-auto">
              {tab === 'main_attendance' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                      <th className="py-3 px-4">Session</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Check-in Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                    {store.attendanceEntries.length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-sm text-[#777381]">No Main Church session check-ins recorded yet.</td></tr>
                    ) : (
                      store.attendanceEntries.map((e) => {
                        const sess = store.attendanceSessions.find((s) => s.id === e.serviceSessionId);
                        const m = memberMap.get(e.memberId);
                        return (
                          <tr key={e.id}>
                            <td className="py-3 px-4 font-semibold text-[#35145E]">{sess?.sessionName ?? 'Session'}</td>
                            <td className="py-3 px-4 text-xs text-[#777381] tabular-nums">{sess?.serviceDate ?? e.checkedInAt.slice(0, 10)}</td>
                            <td className="py-3 px-4">{m ? `${m.firstName} ${m.lastName}` : e.memberId.slice(0, 8)}</td>
                            <td className="py-3 px-4 text-xs">{e.departmentName}</td>
                            <td className="py-3 px-4 text-xs font-semibold">{e.attendanceMethod}</td>
                            <td className="py-3 px-4 text-xs font-bold text-[#26A269]">{e.status}</td>
                            <td className="py-3 px-4 text-xs tabular-nums">{formatCheckInTime(e.checkedInAt)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}

              {tab === 'department_attendance' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Leader</th>
                      <th className="py-3 px-4 text-right">Registered</th>
                      <th className="py-3 px-4 text-right">Present</th>
                      <th className="py-3 px-4 text-right">Excused</th>
                      <th className="py-3 px-4 text-right">Absent</th>
                      <th className="py-3 px-4 text-right">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                    {departmentRows.length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-sm text-[#777381]">No departments or members registered yet.</td></tr>
                    ) : (
                      departmentRows.map((d) => (
                        <tr key={d.departmentId}>
                          <td className="py-3 px-4 font-bold text-[#35145E]">{d.departmentName}</td>
                          <td className="py-3 px-4 text-xs text-[#777381]">{d.leaderName}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{d.totalMembers}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#26A269] tabular-nums">{d.presentCount}</td>
                          <td className="py-3 px-4 text-right text-[#8A680B] tabular-nums">{d.excusedCount}</td>
                          <td className="py-3 px-4 text-right text-[#777381] tabular-nums">{d.absentCount}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#35145E] tabular-nums">{d.attendancePercentage}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {tab === 'member_history' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Session</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Check-in Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                    {memberHistoryRows.length === 0 ? (
                      <tr><td colSpan={6} className="py-8 text-center text-sm text-[#777381]">No attendance session history available yet.</td></tr>
                    ) : (
                      memberHistoryRows.map((r) => (
                        <tr key={r.sessionId}>
                          <td className="py-3 px-4 text-xs tabular-nums">{r.serviceDate}</td>
                          <td className="py-3 px-4 font-semibold text-[#35145E]">{r.sessionName}</td>
                          <td className="py-3 px-4 text-xs">{r.departmentName}</td>
                          <td className="py-3 px-4 text-xs">{r.attendanceMethod ?? '—'}</td>
                          <td className="py-3 px-4 text-xs font-bold">{r.status}</td>
                          <td className="py-3 px-4 text-xs tabular-nums">{r.checkedInAt ? formatCheckInTime(r.checkedInAt) : '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {(tab === 'monthly_attendance' || tab === 'annual_attendance') && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                      <th className="py-3 px-4">{tab === 'monthly_attendance' ? 'Month' : 'Year'}</th>
                      <th className="py-3 px-4 text-right">Sessions</th>
                      <th className="py-3 px-4 text-right">Present</th>
                      <th className="py-3 px-4 text-right">Biometric</th>
                      <th className="py-3 px-4 text-right">Manual</th>
                      <th className="py-3 px-4 text-right">Excused</th>
                      <th className="py-3 px-4 text-right">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                    {(tab === 'monthly_attendance' ? monthlyRows : annualRows).length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-sm text-[#777381]">No sessions logged for this period yet.</td></tr>
                    ) : (
                      (tab === 'monthly_attendance' ? monthlyRows : annualRows).map((r) => (
                        <tr key={r.periodKey}>
                          <td className="py-3 px-4 font-bold text-[#35145E] tabular-nums">{r.periodKey}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{r.sessionsCount}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#26A269] tabular-nums">{r.presentCount}</td>
                          <td className="py-3 px-4 text-right text-[#4D2380] tabular-nums">{r.biometricCount}</td>
                          <td className="py-3 px-4 text-right text-[#8A680B] tabular-nums">{r.manualCount}</td>
                          <td className="py-3 px-4 text-right tabular-nums">{r.excusedCount}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#35145E] tabular-nums">{r.attendancePercentage}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {tab === 'biometric_enrollment' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                      <th className="py-3 px-4">Member Name</th>
                      <th className="py-3 px-4">Member ID</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Enrollment Status</th>
                      <th className="py-3 px-4">Device User ID</th>
                      <th className="py-3 px-4">Finger</th>
                      <th className="py-3 px-4">Enrollment Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                    {activeMembers.length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-sm text-[#777381]">No members registered yet.</td></tr>
                    ) : (
                      activeMembers.map((m) => {
                        const enr = enrollmentMap.get(m.id);
                        const status = enr?.enrollmentStatus ?? m.biometricStatus ?? 'Not Enrolled';
                        return (
                          <tr key={m.id}>
                            <td className="py-3 px-4 font-semibold text-[#35145E]">{m.firstName} {m.lastName}</td>
                            <td className="py-3 px-4 text-xs font-mono text-[#777381]">{m.id.slice(0, 8)}</td>
                            <td className="py-3 px-4 text-xs">{m.ministry}</td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  status === 'Enrolled'
                                    ? 'bg-[#EBF7F1] text-[#26A269]'
                                    : status === 'Pending'
                                      ? 'bg-[#FBF6E6] text-[#8A680B]'
                                      : status === 'Failed'
                                        ? 'bg-red-50 text-red-700'
                                        : 'bg-[#F2EEF8] text-[#777381]'
                                }`}
                              >
                                {status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-xs font-mono">{enr?.deviceUserId ?? '—'}</td>
                            <td className="py-3 px-4 text-xs">{enr?.fingerLabel ?? '—'}</td>
                            <td className="py-3 px-4 text-xs tabular-nums">{enr?.enrolledAt ? enr.enrolledAt.slice(0, 10) : '—'}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Existing Financial / General Reports */}
      {!isAttendanceReportTab && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E8E4ED] p-5">
            <h2 className="font-display text-base font-bold text-[#35145E] capitalize">{tab} Summary</h2>
            <p className="text-xs text-[#777381] mb-4">Generated {today} · Currency: GHS (GH₵)</p>
            <DonationChart points={donations.points} heightClass="h-[260px]" />
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#E8E4ED] text-xs">
              <div><span className="text-[#777381]">Verified Giving</span><div className="font-bold text-base text-[#35145E] tabular-nums mt-0.5">{formatGHS(donations.totalReceived)}</div></div>
              <div><span className="text-[#777381]">Expenses</span><div className="font-bold text-base text-[#9B2C3B] tabular-nums mt-0.5">{formatGHS(totalExpenses)}</div></div>
              <div><span className="text-[#777381]">Net Surplus</span><div className="font-bold text-base text-[#26A269] tabular-nums mt-0.5">{formatGHS(donations.totalReceived - totalExpenses)}</div></div>
              <div><span className="text-[#777381]">Registered Members</span><div className="font-bold text-base text-[#4D2380] tabular-nums mt-0.5">{activeMembers.length}</div></div>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E8E4ED] p-5">
            <h2 className="font-display text-base font-bold text-[#35145E] mb-2">Attendance Benchmark</h2>
            <AttendanceChart
              averageRate={attendance.averageRate}
              presentCount={attendance.presentCount}
              absentCount={attendance.absentCount}
              newMembersCount={attendance.newMembersCount}
              heightClass="h-[210px]"
            />
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-[#777381]">Active Ministries</span><span className="font-bold">{store.ministries.length}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Scheduled Events</span><span className="font-bold">{store.events.length}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Active Volunteers</span><span className="font-bold">{store.volunteers.length}</span></div>
              <div className="flex justify-between"><span className="text-[#777381]">Answered Prayers</span><span className="font-bold text-[#26A269]">{store.prayerRequests.filter((p) => p.status === 'Answered').length}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
