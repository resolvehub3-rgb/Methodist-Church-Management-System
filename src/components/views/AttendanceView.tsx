import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Fingerprint,
  Monitor,
  Plus,
  Search,
  ShieldAlert,
  ShieldOff,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  AttendanceEntryStatus,
  BiometricDevice,
  GraceHubStore,
  ServiceAttendanceRecord,
} from '../../types/gracehub';
import { getMinistryOptions, isRemovedDefaultMinistry, mergeWithDefaultMinistries } from '../../data/ministries';
import { computeAttendanceSummary, exportToCSV } from '../../utils/analytics';
import {
  computeBiometricMetrics,
  computeDepartmentAttendance,
  computeMemberAttendanceHistory,
  formatCheckInTime,
  isDeviceOnline,
  type DepartmentAttendanceRow,
} from '../../utils/biometric';
import { AttendanceChart } from '../charts/AttendanceChart';
import { Modal } from '../ui/Modal';

type AttendanceTab = 'biometric' | 'departments' | 'devices' | 'history';

interface AttendanceViewProps {
  store: GraceHubStore;
  onRecord: (payload: Record<string, unknown>) => Promise<void>;
  onCreateSession: (payload: {
    sessionName: string;
    serviceType: string;
    serviceDate: string;
    startTime?: string;
    endTime?: string;
    notes?: string;
    activateNow?: boolean;
  }) => Promise<void>;
  onCloseSession: (sessionId: string) => Promise<void>;
  onActivateSession: (sessionId: string) => Promise<void>;
  onManualCheckIn: (sessionId: string, memberId: string, status?: AttendanceEntryStatus) => Promise<{ status: 'Recorded' | 'Duplicate'; originalCheckedInAt: string }>;
  onUpdateEntryStatus: (entryId: string, status: AttendanceEntryStatus) => Promise<void>;
  onRegisterDevice: (payload: {
    deviceName: string;
    deviceModel: string;
    serialNumber: string;
    location: string;
    protocol: 'HTTP_PUSH' | 'LOCAL_BRIDGE' | 'SDK_WEBHOOK';
    endpointUrl?: string;
  }) => Promise<{ deviceId: string; serialNumber: string; oneTimeApiKey: string; message: string }>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
  onOpenKiosk: () => void;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function AttendanceView({
  store,
  onRecord,
  onCreateSession,
  onCloseSession,
  onActivateSession,
  onManualCheckIn,
  onUpdateEntryStatus,
  onRegisterDevice,
  onRevokeDevice,
  onOpenKiosk,
  onNotify,
}: AttendanceViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const summary = computeAttendanceSummary(store.attendance, today);
  const activeMembers = useMemo(
    () => store.members.filter((m) => m.status !== 'Archived'),
    [store.members],
  );
  const memberMap = useMemo(() => new Map(store.members.map((m) => [m.id, m])), [store.members]);
  const deviceMap = useMemo(() => new Map(store.biometricDevices.map((d) => [d.id, d])), [store.biometricDevices]);

  const [tab, setTab] = useState<AttendanceTab>('biometric');

  // Sessions & selection
  const activeMainSession =
    store.attendanceSessions.find((s) => s.churchArea === 'Main Church' && s.sessionStatus === 'Active') ?? null;
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const viewingSession =
    store.attendanceSessions.find((s) => s.id === selectedSessionId) ??
    activeMainSession ??
    store.attendanceSessions[0] ??
    null;

  const viewingEntries = useMemo(
    () =>
      viewingSession
        ? store.attendanceEntries.filter((e) => e.serviceSessionId === viewingSession.id)
        : [],
    [store.attendanceEntries, viewingSession],
  );

  const bioMetrics = useMemo(
    () =>
      computeBiometricMetrics(
        store.members,
        store.biometricEnrollments,
        viewingEntries,
        viewingSession?.sessionStatus === 'Closed',
      ),
    [store.members, store.biometricEnrollments, viewingEntries, viewingSession],
  );

  const mergedMinistries = useMemo(
    () => mergeWithDefaultMinistries(store.ministries),
    [store.ministries],
  );

  const departmentRows = useMemo(
    () => computeDepartmentAttendance(mergedMinistries, store.members, viewingEntries),
    [mergedMinistries, store.members, viewingEntries],
  );

  const onlineDevicesCount = store.biometricDevices.filter((d) => isDeviceOnline(d)).length;

  // Filters on live attendance activity table
  const [filterDate, setFilterDate] = useState('');
  const [filterDept, setFilterDept] = useState('All');
  const [filterMethod, setFilterMethod] = useState('All');
  const [filterQuery, setFilterQuery] = useState('');

  const filteredEntries = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return viewingEntries
      .filter((e) => {
        if (filterDept !== 'All' && e.departmentName !== filterDept) return false;
        if (filterMethod !== 'All' && e.attendanceMethod !== filterMethod) return false;
        if (filterDate && !e.checkedInAt.startsWith(filterDate)) return false;
        if (q) {
          const m = memberMap.get(e.memberId);
          const name = m ? `${m.firstName} ${m.lastName}`.toLowerCase() : '';
          if (!name.includes(q) && !e.memberId.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt));
  }, [viewingEntries, filterDept, filterMethod, filterDate, filterQuery, memberMap]);

  // Modals state
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessName, setSessName] = useState('Sunday Main Service');
  const [sessType, setSessType] = useState('Sunday Service');
  const [sessDate, setSessDate] = useState(today);
  const [sessStart, setSessStart] = useState('08:30');
  const [sessEnd, setSessEnd] = useState('11:30');
  const [sessNotes, setSessNotes] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualMemberId, setManualMemberId] = useState('');
  const [manualStatus, setManualStatus] = useState<AttendanceEntryStatus>('Present');
  const [savingManual, setSavingManual] = useState(false);

  const [selectedDept, setSelectedDept] = useState<DepartmentAttendanceRow | null>(null);

  // Device registration modal
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [devName, setDevName] = useState('Main Entrance Terminal');
  const [devModel, setDevModel] = useState('');
  const [devSerial, setDevSerial] = useState('');
  const [devLocation, setDevLocation] = useState('Main Church Entrance');
  const [devProtocol, setDevProtocol] = useState<'HTTP_PUSH' | 'LOCAL_BRIDGE' | 'SDK_WEBHOOK'>('LOCAL_BRIDGE');
  const [devEndpoint, setDevEndpoint] = useState('');
  const [savingDevice, setSavingDevice] = useState(false);
  const [issuedSecret, setIssuedSecret] = useState<{ serialNumber: string; oneTimeApiKey: string } | null>(null);

  // Legacy service history modal
  const [modalOpen, setModalOpen] = useState(false);
  const [serviceName, setServiceName] = useState('Sunday Morning Worship');
  const [serviceType, setServiceType] = useState<ServiceAttendanceRecord['serviceType']>('Sunday Service');
  const [date, setDate] = useState(today);
  const branch = 'Mamprobi Circuit';
  const [presentIds, setPresentIds] = useState<string[]>([]);
  const [visitorsCount, setVisitorsCount] = useState(0);
  const [firstTimersCount, setFirstTimersCount] = useState(0);
  const [newMembersCount, setNewMembersCount] = useState(0);

  const toggleMember = (id: string) => {
    setPresentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessName.trim()) return;
    setSavingSession(true);
    try {
      await onCreateSession({
        sessionName: sessName.trim(),
        serviceType: sessType,
        serviceDate: sessDate,
        startTime: sessStart || undefined,
        endTime: sessEnd || undefined,
        notes: sessNotes.trim() || undefined,
        activateNow: true,
      });
      setSessionModalOpen(false);
      setSelectedSessionId('');
      setSessNotes('');
      onNotify(`Active Main Church session "${sessName.trim()}" opened.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create session.', 'error');
    } finally {
      setSavingSession(false);
    }
  };

  const handleManualCheckInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetSession = viewingSession ?? activeMainSession;
    if (!targetSession) {
      onNotify('Open a Main Church attendance session first.', 'error');
      return;
    }
    if (!manualMemberId) {
      onNotify('Select a member to check in.', 'error');
      return;
    }
    setSavingManual(true);
    try {
      const result = await onManualCheckIn(targetSession.id, manualMemberId, manualStatus);
      if (result.status === 'Duplicate') {
        onNotify(
          `Already checked in at ${formatCheckInTime(result.originalCheckedInAt)}. Original timestamp preserved.`,
          'info',
        );
      } else {
        onNotify('Manual fallback check-in recorded.', 'success');
      }
      setManualModalOpen(false);
      setManualMemberId('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to record manual check-in.', 'error');
    } finally {
      setSavingManual(false);
    }
  };

  const handleRegisterDeviceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!devName.trim() || !devModel.trim() || !devSerial.trim()) {
      onNotify('Device name, model, and serial number are required.', 'error');
      return;
    }
    setSavingDevice(true);
    try {
      const res = await onRegisterDevice({
        deviceName: devName.trim(),
        deviceModel: devModel.trim(),
        serialNumber: devSerial.trim(),
        location: devLocation.trim() || 'Main Church Entrance',
        protocol: devProtocol,
        endpointUrl: devEndpoint.trim() || undefined,
      });
      setDeviceModalOpen(false);
      setIssuedSecret({ serialNumber: res.serialNumber, oneTimeApiKey: res.oneTimeApiKey });
      setDevModel('');
      setDevSerial('');
      setDevEndpoint('');
      onNotify('Biometric terminal registered. Copy the one-time API key now.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to register device.', 'error');
    } finally {
      setSavingDevice(false);
    }
  };

  const handleSubmitLegacy = async (e: FormEvent) => {
    e.preventDefault();
    const absentIds = activeMembers.map((m) => m.id).filter((id) => !presentIds.includes(id));
    await onRecord({
      serviceName: serviceName.trim(),
      serviceType,
      date,
      branch,
      presentMemberIds: presentIds,
      absentMemberIds: absentIds,
      visitorsCount: Number(visitorsCount) || 0,
      firstTimersCount: Number(firstTimersCount) || 0,
      newMembersCount: Number(newMembersCount) || 0,
    });
    setModalOpen(false);
    onNotify(`Recorded attendance for ${serviceName}.`, 'success');
  };

  const handleExport = () => {
    if (tab === 'biometric' && viewingSession) {
      exportToCSV(
        `nazareth-biometric-attendance-${viewingSession.serviceDate}.csv`,
        ['Session', 'Member ID', 'Member Name', 'Department', 'Method', 'Status', 'Check-in Time'],
        filteredEntries.map((e) => {
          const m = memberMap.get(e.memberId);
          return [
            viewingSession.sessionName,
            e.memberId,
            m ? `${m.firstName} ${m.lastName}` : e.memberId,
            e.departmentName,
            e.attendanceMethod,
            e.status,
            e.checkedInAt,
          ];
        }),
      );
      onNotify('Session attendance exported to CSV.', 'success');
      return;
    }
    if (tab === 'departments') {
      exportToCSV(
        `nazareth-department-attendance-${today}.csv`,
        ['Department', 'Leader', 'Registered', 'Present', 'Excused', 'Absent', 'Attendance %'],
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
      onNotify('Department attendance exported to CSV.', 'success');
      return;
    }
    exportToCSV(
      `nazareth-attendance-${today}.csv`,
      ['Date', 'Service', 'Type', 'Branch', 'Present', 'Absent', 'Visitors', 'First-Timers'],
      store.attendance.map((a) => [
        a.date, a.serviceName, a.serviceType, a.branch, a.presentMemberIds.length, a.absentMemberIds.length, a.visitorsCount, a.firstTimersCount,
      ]),
    );
    onNotify('Attendance records exported.', 'success');
  };

  const uniqueDepartments = useMemo(() => {
    const names = new Set<string>(getMinistryOptions(store.ministries));
    viewingEntries.forEach((e) => {
      if (e.departmentName && !isRemovedDefaultMinistry(e.departmentName)) {
        names.add(e.departmentName);
      }
    });
    return [...names].sort();
  }, [store.ministries, viewingEntries]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Attendance Management</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            Main Church biometric fingerprint attendance, department tracking, and service history — Mamprobi Circuit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenKiosk}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#D9A91F] hover:bg-[#E8BD43] text-[#291047] text-[13px] font-bold transition-colors"
          >
            <Monitor className="w-4 h-4" /> Launch Entrance Kiosk
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold hover:bg-[#F7F5FA]"
          >
            <Download className="w-4 h-4 text-[#4D2380]" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => (tab === 'history' ? setModalOpen(true) : setSessionModalOpen(true))}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold"
          >
            <Plus className="w-4 h-4 text-[#E8BD43]" />
            {tab === 'history' ? 'Record Attendance' : 'New Main Church Session'}
          </button>
        </div>
      </div>

      {/* Tabs inside existing Attendance Module */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white rounded-2xl border border-[#E8E4ED]">
        {[
          { id: 'biometric' as const, label: 'Biometric Attendance', icon: Fingerprint },
          { id: 'departments' as const, label: 'Department Attendance', icon: Users },
          { id: 'devices' as const, label: 'Biometric Devices', icon: onlineDevicesCount > 0 ? Wifi : WifiOff },
          { id: 'history' as const, label: 'Service History', icon: Activity },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === id ? 'bg-[#35145E] text-white' : 'text-[#777381] hover:text-[#35145E]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: BIOMETRIC ATTENDANCE */}
      {tab === 'biometric' && (
        <div className="space-y-5">
          {/* Active Session Control Bar */}
          <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#4D2380]">
                  BIOMETRIC ATTENDANCE · MAIN CHURCH
                </span>
                {viewingSession ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      viewingSession.sessionStatus === 'Active'
                        ? 'bg-[#EBF7F1] text-[#26A269]'
                        : 'bg-[#F2EEF8] text-[#777381]'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${viewingSession.sessionStatus === 'Active' ? 'bg-[#26A269]' : 'bg-[#777381]'}`} />
                    {viewingSession.sessionStatus}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FBF6E6] text-[#8A680B]">
                    No Session Yet
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    onlineDevicesCount > 0
                      ? 'bg-[#EBF7F1] text-[#26A269] border-[#26A269]/25'
                      : 'bg-[#F7F5FA] text-[#777381] border-[#E8E4ED]'
                  }`}
                >
                  {onlineDevicesCount > 0 ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {onlineDevicesCount > 0
                    ? `${onlineDevicesCount} Terminal Online`
                    : store.biometricDevices.length === 0
                      ? 'No Terminal Connected'
                      : 'Terminals Offline'}
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#35145E]">
                {viewingSession ? viewingSession.sessionName : 'Create a Main Church Session to begin check-in'}
              </h2>
              <p className="text-xs text-[#777381]">
                {viewingSession
                  ? `${viewingSession.serviceType} · ${viewingSession.serviceDate}${viewingSession.startTime ? ` · ${viewingSession.startTime}${viewingSession.endTime ? `–${viewingSession.endTime}` : ''}` : ''}`
                  : 'Children’s Service and Youth Department sessions are planned for a future phase and are not active yet.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {store.attendanceSessions.length > 0 && (
                <select
                  aria-label="Select attendance session"
                  value={viewingSession?.id ?? ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-[#E8E4ED] bg-white text-xs font-medium text-[#292333]"
                >
                  {store.attendanceSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sessionName} ({s.serviceDate} · {s.sessionStatus})
                    </option>
                  ))}
                </select>
              )}
              {viewingSession && viewingSession.sessionStatus === 'Active' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onCloseSession(viewingSession.id);
                    onNotify(`Session "${viewingSession.sessionName}" closed.`, 'info');
                  }}
                  className="h-9 px-3.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
                >
                  Close Session
                </button>
              )}
              {viewingSession && viewingSession.sessionStatus === 'Closed' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onActivateSession(viewingSession.id);
                    onNotify(`Session "${viewingSession.sessionName}" activated.`, 'success');
                  }}
                  className="h-9 px-3.5 rounded-xl border border-[#26A269]/30 bg-[#EBF7F1] hover:bg-[#DCF1E7] text-[#26A269] text-xs font-semibold"
                >
                  Re-Activate
                </button>
              )}
              {viewingSession && (
                <button
                  type="button"
                  onClick={() => setManualModalOpen(true)}
                  className="h-9 px-3.5 rounded-xl bg-[#4D2380] hover:bg-[#35145E] text-white text-xs font-semibold"
                >
                  Manual Check-In Fallback
                </button>
              )}
            </div>
          </div>

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {[
              { label: 'Total Registered', value: bioMetrics.totalRegistered, color: 'text-[#35145E]' },
              { label: 'Successfully Enrolled', value: bioMetrics.enrolledCount, color: 'text-[#4D2380]' },
              { label: 'Present', value: bioMetrics.presentCount, color: 'text-[#26A269]' },
              { label: 'Absent', value: bioMetrics.absentCount, color: 'text-[#9B2C3B]' },
              { label: 'Not Yet Checked In', value: bioMetrics.notYetCheckedInCount, color: 'text-[#8A680B]' },
              { label: 'Attendance %', value: `${bioMetrics.attendancePercentage}%`, color: 'text-[#35145E]' },
            ].map((card) => (
              <div key={card.label} className="bg-white rounded-2xl border border-[#E8E4ED] p-4">
                <p className="text-[11px] font-semibold text-[#777381]">{card.label}</p>
                <p className={`font-display text-2xl font-bold tabular-nums mt-1 ${card.color}`}>{card.value}</p>
              </div>
            ))}
          </div>

          {/* Live Attendance Activity Table */}
          <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E4ED] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#35145E]">Live Attendance Activity</h3>
                <p className="text-xs text-[#777381]">
                  Updates automatically from real biometric scans and authorized manual fallback check-ins.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#777381] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="Search member..."
                    className="h-9 pl-8 pr-3 rounded-xl border border-[#E8E4ED] text-xs w-44"
                  />
                </div>
                <input
                  type="date"
                  aria-label="Filter by date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#E8E4ED] text-xs"
                />
                <select
                  aria-label="Filter by department"
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#E8E4ED] bg-white text-xs"
                >
                  <option value="All">All Departments</option>
                  {uniqueDepartments.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter by method"
                  value={filterMethod}
                  onChange={(e) => setFilterMethod(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[#E8E4ED] bg-white text-xs"
                >
                  <option value="All">All Methods</option>
                  <option value="Biometric">Biometric</option>
                  <option value="Manual">Manual</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Member ID</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Check-in Time</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-[#777381]">
                        {viewingSession
                          ? 'No check-ins recorded for this session yet.'
                          : 'Create a Main Church session to start recording biometric or manual attendance.'}
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry) => {
                      const m = memberMap.get(entry.memberId);
                      const fullName = m ? `${m.firstName} ${m.lastName}` : 'Unknown Member';
                      const initials = fullName
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() ?? '')
                        .join('');
                      return (
                        <tr key={entry.id}>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {m?.avatarUrl ? (
                                <img src={m.avatarUrl} alt={fullName} className="w-8 h-8 rounded-full object-cover border border-[#E8E4ED]" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-[#F2EEF8] text-[#35145E] text-xs font-bold flex items-center justify-center shrink-0">
                                  {initials}
                                </div>
                              )}
                              <span className="font-semibold text-[#292333]">{fullName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-[#777381]">{entry.memberId.slice(0, 8)}</td>
                          <td className="py-3 px-4 text-xs text-[#292333]">{entry.departmentName}</td>
                          <td className="py-3 px-4 text-xs font-semibold text-[#292333] tabular-nums">
                            {formatCheckInTime(entry.checkedInAt)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                entry.attendanceMethod === 'Biometric'
                                  ? 'bg-[#F2EEF8] text-[#35145E]'
                                  : 'bg-[#FBF6E6] text-[#8A680B]'
                              }`}
                            >
                              {entry.attendanceMethod === 'Biometric' && <Fingerprint className="w-3 h-3" />}
                              {entry.attendanceMethod}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                entry.status === 'Present'
                                  ? 'bg-[#EBF7F1] text-[#26A269]'
                                  : entry.status === 'Excused'
                                    ? 'bg-[#FBF6E6] text-[#8A680B]'
                                    : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {entry.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <select
                              aria-label={`Change attendance status for ${fullName}`}
                              value={entry.status}
                              onChange={async (e) => {
                                const next = e.target.value as AttendanceEntryStatus;
                                await onUpdateEntryStatus(entry.id, next);
                                onNotify(`Updated ${fullName} to ${next}.`, 'info');
                              }}
                              className="h-8 px-2 rounded-lg border border-[#E8E4ED] bg-white text-[11px] font-semibold text-[#292333]"
                            >
                              <option value="Present">Present</option>
                              <option value="Excused">Excused</option>
                              <option value="Absent">Absent</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENT ATTENDANCE (reuses existing Ministries) */}
      {tab === 'departments' && (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8E4ED]">
            <h2 className="font-display text-base font-bold text-[#35145E]">Department Attendance Breakdown</h2>
            <p className="text-xs text-[#777381]">
              Calculated directly from your existing Ministries &amp; Departments and the selected Main Church session
              {viewingSession ? ` (${viewingSession.sessionName})` : ''}. Click a row to view member attendance history.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Leader</th>
                  <th className="py-3 px-4 text-right">Total Registered</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Excused</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                {departmentRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#777381]">
                      No departments or members registered yet.
                    </td>
                  </tr>
                ) : (
                  departmentRows.map((dept) => (
                    <tr
                      key={dept.departmentId}
                      onClick={() => setSelectedDept(dept)}
                      className="cursor-pointer hover:bg-[#F7F5FA] transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-[#35145E]">{dept.departmentName}</td>
                      <td className="py-3 px-4 text-xs text-[#777381]">{dept.leaderName}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">{dept.totalMembers}</td>
                      <td className="py-3 px-4 text-right font-bold text-[#26A269] tabular-nums">{dept.presentCount}</td>
                      <td className="py-3 px-4 text-right text-[#8A680B] tabular-nums">{dept.excusedCount}</td>
                      <td className="py-3 px-4 text-right text-[#777381] tabular-nums">{dept.absentCount}</td>
                      <td className="py-3 px-4 text-right font-bold text-[#35145E] tabular-nums">{dept.attendancePercentage}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BIOMETRIC DEVICES & OFFLINE SYNC LOG */}
      {tab === 'devices' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#35145E]">Entrance Biometric Terminals</h2>
              <p className="text-xs text-[#777381] mt-0.5 max-w-2xl">
                Register dedicated fingerprint attendance terminals installed at the Main Church entrance. Each device receives a one-time API key stored only as a SHA-256 hash. See{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#F7F5FA] text-[#35145E] text-[11px]">docs/BIOMETRIC_HARDWARE_BRIDGE.md</code>{' '}
                for exact bridge headers and webhook payloads.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDeviceModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-4 h-4 text-[#E8BD43]" /> Register Terminal
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                    <th className="py-3 px-4">Terminal Name</th>
                    <th className="py-3 px-4">Model</th>
                    <th className="py-3 px-4">Serial Number</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Protocol</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Last Seen</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                  {store.biometricDevices.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-[#777381]">
                        No physical biometric terminals registered yet. Hardware remains truthfully marked disconnected until a real terminal connects.
                      </td>
                    </tr>
                  ) : (
                    store.biometricDevices.map((dev: BiometricDevice) => {
                      const online = isDeviceOnline(dev);
                      return (
                        <tr key={dev.id}>
                          <td className="py-3 px-4 font-bold text-[#35145E]">{dev.deviceName}</td>
                          <td className="py-3 px-4 text-xs text-[#292333]">{dev.deviceModel}</td>
                          <td className="py-3 px-4 text-xs font-mono text-[#777381]">{dev.serialNumber}</td>
                          <td className="py-3 px-4 text-xs">{dev.location}</td>
                          <td className="py-3 px-4 text-xs font-semibold text-[#4D2380]">{dev.protocol}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                !dev.isActive || dev.connectionStatus === 'Disabled'
                                  ? 'bg-[#F2EEF8] text-[#777381]'
                                  : online
                                    ? 'bg-[#EBF7F1] text-[#26A269]'
                                    : 'bg-[#FBF6E6] text-[#8A680B]'
                              }`}
                            >
                              {!dev.isActive || dev.connectionStatus === 'Disabled'
                                ? 'Disabled'
                                : online
                                  ? 'Online'
                                  : 'Offline'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#777381] tabular-nums">
                            {dev.lastSeenAt ? formatCheckInTime(dev.lastSeenAt) : 'Never'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {dev.isActive && dev.connectionStatus !== 'Disabled' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onRevokeDevice(dev.id);
                                  onNotify(`Terminal "${dev.deviceName}" disabled.`, 'info');
                                }}
                                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold"
                              >
                                <ShieldOff className="w-3 h-3" /> Disable
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Device Events & Offline Sync Log */}
          <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E4ED]">
              <h3 className="font-display text-base font-bold text-[#35145E]">Device Events &amp; Offline Sync Log</h3>
              <p className="text-xs text-[#777381]">Audit log of terminal check-in events, duplicate rejections, and offline batch synchronizations.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                    <th className="py-3 px-4">Event ID</th>
                    <th className="py-3 px-4">Terminal</th>
                    <th className="py-3 px-4">Device User ID</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Scan Time</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4ED] text-[12px]">
                  {store.attendanceDeviceEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-[#777381]">
                        No hardware events received yet.
                      </td>
                    </tr>
                  ) : (
                    store.attendanceDeviceEvents.slice(0, 60).map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2.5 px-4 font-mono text-[#777381]">{ev.deviceEventId}</td>
                        <td className="py-2.5 px-4">{ev.deviceId ? deviceMap.get(ev.deviceId)?.deviceName ?? ev.deviceId.slice(0, 8) : '—'}</td>
                        <td className="py-2.5 px-4 font-mono">{ev.deviceUserId || '—'}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              ev.processingStatus === 'Recorded'
                                ? 'bg-[#EBF7F1] text-[#26A269]'
                                : ev.processingStatus === 'Duplicate'
                                  ? 'bg-[#FBF6E6] text-[#8A680B]'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {ev.processingStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 tabular-nums text-[#777381]">{formatCheckInTime(ev.eventTimestamp)}</td>
                        <td className="py-2.5 px-4 text-[#777381]">{ev.rejectionReason || (ev.syncBatchId ? `Batch: ${ev.syncBatchId}` : 'OK')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SERVICE HISTORY (original view preserved) */}
      {tab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E8E4ED] p-5">
            <h2 className="font-display text-base font-bold text-[#35145E]">Monthly Average</h2>
            <p className="text-xs text-[#777381]">Sunday &amp; Midweek Services</p>
            <div className="my-4">
              <AttendanceChart
                averageRate={summary.averageRate}
                presentCount={summary.presentCount}
                absentCount={summary.absentCount}
                newMembersCount={summary.newMembersCount}
                heightClass="h-[210px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-[#E8E4ED]">
              <div><span className="text-[#777381]">Present</span><div className="font-bold text-base text-[#35145E] tabular-nums">{summary.presentCount}</div></div>
              <div><span className="text-[#777381]">Absent</span><div className="font-bold text-base text-[#292333] tabular-nums">{summary.absentCount}</div></div>
              <div><span className="text-[#777381]">Visitors</span><div className="font-bold text-base text-[#4D2380] tabular-nums">{summary.visitorsCount}</div></div>
              <div><span className="text-[#777381]">First-Timers</span><div className="font-bold text-base text-[#D9A91F] tabular-nums">{summary.firstTimersCount}</div></div>
            </div>
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E4ED]">
              <h2 className="font-display text-base font-bold text-[#35145E]">Service Attendance History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Visitors</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                  {store.attendance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-[#777381]">
                        No attendance records logged yet. Click &ldquo;Record Attendance&rdquo; after a service.
                      </td>
                    </tr>
                  ) : (
                    store.attendance.map((rec) => {
                      const total = rec.presentMemberIds.length + rec.absentMemberIds.length;
                      const pct = total > 0 ? Math.round((rec.presentMemberIds.length / total) * 100) : 0;
                      return (
                        <tr key={rec.id}>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#292333]">{rec.serviceName}</div>
                            <div className="text-xs text-[#777381]">{rec.serviceType}</div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#777381] tabular-nums">{rec.date}</td>
                          <td className="py-3 px-4 text-xs">{rec.branch}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#26A269] tabular-nums">{rec.presentMemberIds.length}</td>
                          <td className="py-3 px-4 text-right text-[#777381] tabular-nums">{rec.absentMemberIds.length}</td>
                          <td className="py-3 px-4 text-right font-semibold text-[#D9A91F] tabular-nums">{rec.visitorsCount}</td>
                          <td className="py-3 px-4 text-right font-bold text-[#35145E] tabular-nums">{pct}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Main Church Attendance Session */}
      <Modal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title="Open Main Church Attendance Session"
        subtitle="Only one Main Church session can be Active at a time. Opening a new session safely closes the previous one."
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Session Name *</label>
            <input required value={sessName} onChange={(e) => setSessName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="e.g. Sunday First Service" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Service Type</label>
              <select value={sessType} onChange={(e) => setSessType(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                <option>Sunday Service</option>
                <option>Midweek Service</option>
                <option>Prayer Night</option>
                <option>Special Service</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Church Area</label>
              <input readOnly value="Main Church — Mamprobi Circuit" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-[#F7F5FA] text-sm font-medium text-[#35145E]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Service Date</label>
              <input type="date" value={sessDate} onChange={(e) => setSessDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#292333] mb-1">Start</label>
                <input type="time" value={sessStart} onChange={(e) => setSessStart(e.target.value)} className="w-full h-10 px-2 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#292333] mb-1">End</label>
                <input type="time" value={sessEnd} onChange={(e) => setSessEnd(e.target.value)} className="w-full h-10 px-2 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Notes</label>
            <textarea rows={2} value={sessNotes} onChange={(e) => setSessNotes(e.target.value)} className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="Optional service notes" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setSessionModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={savingSession} className="h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingSession ? 'Opening...' : 'Open & Activate Session'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Manual Fallback Check-In */}
      <Modal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Manual Check-In Fallback"
        subtitle={viewingSession ? `Recording for: ${viewingSession.sessionName}` : undefined}
      >
        <form onSubmit={handleManualCheckInSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Member *</label>
            <select required value={manualMemberId} onChange={(e) => setManualMemberId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              <option value="">Select member...</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.firstName} {m.lastName} — {m.ministry}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Attendance Status</label>
            <select value={manualStatus} onChange={(e) => setManualStatus(e.target.value as AttendanceEntryStatus)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              <option value="Present">Present</option>
              <option value="Excused">Excused</option>
              <option value="Absent">Absent</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setManualModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={savingManual} className="h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold disabled:opacity-60">
              {savingManual ? 'Saving...' : 'Save Check-In'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Register Biometric Terminal */}
      <Modal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        title="Register Biometric Fingerprint Terminal"
        subtitle="Connect your physical scanner bridge securely using its serial number and a generated one-time API key."
      >
        <form onSubmit={handleRegisterDeviceSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Device Name *</label>
              <input required value={devName} onChange={(e) => setDevName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Hardware Model *</label>
              <input required value={devModel} onChange={(e) => setDevModel(e.target.value)} placeholder="e.g. ZKTeco K40 / Suprema" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Serial Number *</label>
              <input required value={devSerial} onChange={(e) => setDevSerial(e.target.value)} placeholder="Exact manufacturer serial" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Location</label>
              <input value={devLocation} onChange={(e) => setDevLocation(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Integration Protocol</label>
              <select value={devProtocol} onChange={(e) => setDevProtocol(e.target.value as 'HTTP_PUSH' | 'LOCAL_BRIDGE' | 'SDK_WEBHOOK')} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                <option value="LOCAL_BRIDGE">LOCAL_BRIDGE (LAN Agent)</option>
                <option value="HTTP_PUSH">HTTP_PUSH (Direct Push)</option>
                <option value="SDK_WEBHOOK">SDK_WEBHOOK (Vendor Relay)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Local Endpoint URL (optional)</label>
              <input value={devEndpoint} onChange={(e) => setDevEndpoint(e.target.value)} placeholder="http://192.168.1.50:8080" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setDeviceModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={savingDevice} className="h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold disabled:opacity-60">
              {savingDevice ? 'Registering...' : 'Register & Generate API Key'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: One-Time API Key Display */}
      <Modal
        open={Boolean(issuedSecret)}
        onClose={() => setIssuedSecret(null)}
        title="One-Time Terminal API Key"
        subtitle="Store this key securely in your hardware bridge service. For security, it will NEVER be shown again."
      >
        {issuedSecret && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FBF6E6] border border-[#E8BD43]/40 text-xs text-[#705408] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Send these credentials as HTTP headers <code>X-Device-Serial</code> and <code>X-Device-Key</code> from your entrance terminal bridge.</span>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <span className="font-semibold text-[#777381]">X-Device-Serial</span>
                <div className="mt-1 p-2.5 rounded-lg bg-[#F7F5FA] border border-[#E8E4ED] font-mono select-all">{issuedSecret.serialNumber}</div>
              </div>
              <div>
                <span className="font-semibold text-[#777381]">X-Device-Key (shown once)</span>
                <div className="mt-1 p-2.5 rounded-lg bg-[#F7F5FA] border border-[#E8E4ED] font-mono break-all select-all">{issuedSecret.oneTimeApiKey}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(issuedSecret.oneTimeApiKey);
                  onNotify('One-time API key copied to clipboard.', 'success');
                }}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#D9A91F] text-[#291047] text-xs font-bold"
              >
                <Copy className="w-3.5 h-3.5" /> Copy API Key
              </button>
              <button
                type="button"
                onClick={() => setIssuedSecret(null)}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Done
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Department Member History Drilldown */}
      <Modal
        open={Boolean(selectedDept)}
        onClose={() => setSelectedDept(null)}
        title={selectedDept ? `${selectedDept.departmentName} — Attendance History` : 'Department'}
        subtitle={selectedDept ? `Leader: ${selectedDept.leaderName} · ${selectedDept.totalMembers} registered members` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {selectedDept && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {selectedDept.memberIds.length === 0 ? (
              <p className="text-sm text-[#777381] py-6 text-center">No members assigned to this department yet.</p>
            ) : (
              selectedDept.memberIds.map((memberId) => {
                const m = memberMap.get(memberId);
                if (!m) return null;
                const history = computeMemberAttendanceHistory(m, store.attendanceSessions, store.attendanceEntries);
                const attendedCount = history.filter((h) => h.status === 'Present').length;
                return (
                  <div key={memberId} className="p-3.5 rounded-xl border border-[#E8E4ED] bg-[#FDFCFE]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-[#35145E]">{m.firstName} {m.lastName}</p>
                        <p className="text-[11px] text-[#777381]">Biometric: {m.biometricStatus ?? 'Not Enrolled'}</p>
                      </div>
                      <span className="text-xs font-bold text-[#26A269] tabular-nums">
                        {attendedCount}/{history.length} sessions attended
                      </span>
                    </div>
                    {history.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {history.slice(0, 6).map((h) => (
                          <span
                            key={h.sessionId}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              h.status === 'Present'
                                ? 'bg-[#EBF7F1] text-[#26A269]'
                                : h.status === 'Excused'
                                  ? 'bg-[#FBF6E6] text-[#8A680B]'
                                  : 'bg-[#F2EEF8] text-[#777381]'
                            }`}
                          >
                            {h.serviceDate}: {h.status}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </Modal>

      {/* Legacy Modal: Record Service Attendance */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Service Attendance" maxWidthClass="max-w-2xl">
        <form onSubmit={handleSubmitLegacy} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={serviceName} onChange={(e) => setServiceName(e.target.value)} placeholder="Service Name" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <select value={serviceType} onChange={(e) => setServiceType(e.target.value as ServiceAttendanceRecord['serviceType'])} className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              <option>Sunday Service</option>
              <option>Midweek Service</option>
              <option>Prayer Night</option>
              <option>Special Service</option>
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input
              type="text"
              readOnly
              aria-label="Church Branch"
              value={branch}
              className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-[#F7F5FA] text-sm font-medium text-[#35145E] cursor-default"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div><label className="text-xs text-[#777381]">Visitors</label><input type="number" min={0} value={visitorsCount} onChange={(e) => setVisitorsCount(Number(e.target.value))} className="w-full h-9 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
            <div><label className="text-xs text-[#777381]">First-Timers</label><input type="number" min={0} value={firstTimersCount} onChange={(e) => setFirstTimersCount(Number(e.target.value))} className="w-full h-9 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
            <div><label className="text-xs text-[#777381]">New Members</label><input type="number" min={0} value={newMembersCount} onChange={(e) => setNewMembersCount(Number(e.target.value))} className="w-full h-9 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#35145E] inline-flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Check Members Present ({presentIds.length}/{activeMembers.length})</span>
              <button type="button" onClick={() => setPresentIds(presentIds.length === activeMembers.length ? [] : activeMembers.map((m) => m.id))} className="text-xs font-semibold text-[#4D2380]">
                {presentIds.length === activeMembers.length ? 'Clear All' : 'Select All'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-1">
              {activeMembers.map((m) => {
                const checked = presentIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMember(m.id)}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                      checked ? 'border-[#4D2380] bg-[#F2EEF8] text-[#35145E]' : 'border-[#E8E4ED] text-[#777381]'
                    }`}
                  >
                    <span>{m.firstName} {m.lastName}</span>
                    {checked && <Check className="w-3.5 h-3.5 text-[#26A269]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" className="h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold">Save Attendance</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
