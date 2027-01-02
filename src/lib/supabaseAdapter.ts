import { createEmptyStore } from '../data/emptyStore';
import {
  ROLE_LABELS,
  type AdminUser,
  type AttendanceDeviceEvent,
  type AttendanceEntry,
  type AttendanceEntryStatus,
  type AttendanceSession,
  type AuditLog,
  type BiometricDevice,
  type BiometricEnrollment,
  type BiometricEnrollmentStatus,
  type ChurchBranch,
  type ChurchEvent,
  type Donation,
  type Expense,
  type GraceHubStore,
  type Member,
  type Ministry,
  type NotificationItem,
  type Pledge,
  type PrayerRequest,
  type Sermon,
  type SermonSeries,
  type ServiceAttendanceRecord,
  type UserRoleCode,
  type Volunteer,
  type VolunteerAssignment,
} from '../types/gracehub';
import {
  mergeFinanceExpensesIntoExpenses,
  mergeFinanceIncomeIntoDonations,
} from '../utils/financeAdminSync';
import { supabase } from './supabase';

export async function getSupabaseAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export class NeedsChurchSetupError extends Error {
  constructor() {
    super('Please complete church workspace setup to continue.');
    this.name = 'NeedsChurchSetupError';
  }
}

interface WorkspaceContext {
  userId: string;
  churchId: string;
  currentUser: AdminUser;
}

const CONTEXT_CACHE_TTL_MS = 120_000;
let cachedContext: { ctx: WorkspaceContext; expiresAt: number } | null = null;
let cachedStore: GraceHubStore | null = null;

export function clearSupabaseCache(): void {
  cachedContext = null;
  cachedStore = null;
}

function patchCachedStore(updater: (current: GraceHubStore) => GraceHubStore): Promise<GraceHubStore> {
  if (!cachedStore) {
    return loadSupabaseStore();
  }
  const next = updater(cachedStore);
  cachedStore = next;
  return Promise.resolve(next);
}

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  return supabase;
}

function generateRefNo(prefix: 'GH-DON' | 'GH-EXP'): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${year}-${suffix}`;
}

function toRoleCode(val: unknown): UserRoleCode {
  if (typeof val === 'string' && val in ROLE_LABELS) {
    return val as UserRoleCode;
  }
  return 'church_admin';
}

async function getWorkspaceContext(forceRefresh = false): Promise<WorkspaceContext> {
  const sb = requireClient();
  const now = Date.now();
  if (!forceRefresh && cachedContext && cachedContext.expiresAt > now) {
    return cachedContext.ctx;
  }

  // Prefer local session check first (no extra network call when cached)
  const { data: sessionData } = await sb.auth.getSession();
  let user = sessionData.session?.user ?? null;
  if (!user) {
    const { data: userData, error: userError } = await sb.auth.getUser();
    if (userError || !userData.user) {
      clearSupabaseCache();
      throw new Error('You must be signed in to access church data.');
    }
    user = userData.user;
  }

  if (!forceRefresh && cachedContext && cachedContext.ctx.userId === user.id && cachedContext.expiresAt > now) {
    return cachedContext.ctx;
  }

  const { data: profile, error: profError } = await sb
    .from('profiles')
    .select('id, church_id, full_name, email, phone, role_code, avatar_url, is_active, updated_at')
    .eq('id', user.id)
    .maybeSingle();

  if (profError) throw new Error(profError.message);
  if (!profile || !profile.church_id) {
    clearSupabaseCache();
    throw new NeedsChurchSetupError();
  }

  const roleCode = toRoleCode(profile.role_code);
  const currentUser: AdminUser = {
    id: profile.id,
    fullName: profile.full_name || user.email?.split('@')[0] || 'Administrator',
    email: profile.email || user.email || '',
    phone: profile.phone || '',
    roleCode,
    roleLabel: ROLE_LABELS[roleCode],
    branch: '',
    avatarUrl: profile.avatar_url || undefined,
    isActive: Boolean(profile.is_active),
    lastActive: profile.updated_at || new Date().toISOString(),
  };

  const ctx: WorkspaceContext = {
    userId: user.id,
    churchId: profile.church_id,
    currentUser,
  };
  cachedContext = { ctx, expiresAt: now + CONTEXT_CACHE_TTL_MS };
  return ctx;
}

export async function setupChurchWorkspace(input: {
  churchName: string;
  fullName: string;
  phone?: string;
}): Promise<GraceHubStore> {
  const sb = requireClient();
  const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionErr || !accessToken) {
    throw new Error('Sign in before setting up your church workspace.');
  }

  const response = await fetch('/api/auth/setup-workspace', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      churchName: input.churchName.trim(),
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || '',
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to initialize church workspace.');
  }

  return loadSupabaseStore();
}

function logAuditAsync(
  ctx: WorkspaceContext,
  action: string,
  entityType: string,
  details: string,
  entityId?: string,
): void {
  const sb = requireClient();
  void sb
    .from('audit_logs')
    .insert({
      church_id: ctx.churchId,
      actor_id: ctx.userId,
      actor_name: ctx.currentUser.fullName,
      actor_role: ctx.currentUser.roleLabel,
      action,
      entity_type: entityType,
      entity_id: entityId ?? null,
      details: { message: details },
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

function pushNotificationAsync(
  ctx: WorkspaceContext,
  title: string,
  message: string,
  type: NotificationItem['type'],
): void {
  const sb = requireClient();
  void sb
    .from('notifications')
    .insert({
      church_id: ctx.churchId,
      title,
      message,
      type,
      is_read: false,
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

export async function loadSupabaseStore(): Promise<GraceHubStore> {
  const sb = requireClient();
  const ctx = await getWorkspaceContext();
  const { churchId } = ctx;

  const [
    churchRes,
    settingsRes,
    branchesRes,
    profilesRes,
    membersRes,
    ministriesRes,
    minMembersRes,
    eventsRes,
    servicesRes,
    attendanceRes,
    donationsRes,
    expensesRes,
    pledgesRes,
    prayersRes,
    seriesRes,
    sermonsRes,
    volunteersRes,
    assignmentsRes,
    notificationsRes,
    auditsRes,
    bioDevicesRes,
    bioEnrollmentsRes,
    sessionsRes,
    deviceEventsRes,
    finIncomeRes,
    finExpensesRes,
  ] = await Promise.all([
    sb.from('churches').select('*').eq('id', churchId).maybeSingle(),
    sb.from('church_settings').select('*').eq('church_id', churchId).maybeSingle(),
    sb.from('branches').select('*').eq('church_id', churchId).order('created_at', { ascending: true }),
    sb.from('profiles').select('*').eq('church_id', churchId).order('created_at', { ascending: true }),
    sb.from('members').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('ministries').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('ministry_members').select('ministry_id, member_id'),
    sb.from('events').select('*').eq('church_id', churchId).order('event_date', { ascending: true }),
    sb.from('services').select('*').eq('church_id', churchId).order('service_date', { ascending: false }),
    sb.from('attendance').select('id, service_id, service_session_id, member_id, department_name, attendance_method, status, device_id, device_event_id, checked_in_at, recorded_by'),
    sb.from('donations').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('expenses').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('pledges').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('prayer_requests').select('*').eq('church_id', churchId).order('requested_at', { ascending: false }),
    sb.from('sermon_series').select('*').eq('church_id', churchId).order('start_date', { ascending: false }),
    sb.from('sermons').select('*').eq('church_id', churchId).order('sermon_date', { ascending: false }),
    sb.from('volunteers').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
    sb.from('volunteer_assignments').select('*').order('duty_date', { ascending: true }),
    sb.from('notifications').select('*').eq('church_id', churchId).order('created_at', { ascending: false }).limit(60),
    sb.from('audit_logs').select('*').eq('church_id', churchId).order('created_at', { ascending: false }).limit(200),
    sb
      .from('biometric_devices')
      .select('id, device_name, device_model, serial_number, location, protocol, endpoint_url, connection_status, last_seen_at, is_active, created_at, updated_at')
      .eq('church_id', churchId)
      .order('created_at', { ascending: false }),
    sb.from('biometric_enrollments').select('*').eq('church_id', churchId).order('updated_at', { ascending: false }),
    sb.from('attendance_sessions').select('*').eq('church_id', churchId).order('service_date', { ascending: false }),
    sb.from('attendance_device_events').select('*').eq('church_id', churchId).order('received_at', { ascending: false }).limit(250),
    sb
      .from('finance_income_records')
      .select('id, reference_no, legacy_donation_id, member_id, contributor_name, is_anonymous, category, payment_method, amount_pesewas, currency, transaction_date, department_name, project_name, notes, status, created_by, created_at')
      .eq('church_id', churchId)
      .eq('status', 'Posted')
      .order('created_at', { ascending: false }),
    sb
      .from('finance_expense_requests')
      .select('id, reference_no, title, category, payee_name, payment_method, amount_pesewas, paid_at, request_date, description, notes, status, final_approved_by_name, manager_approved_by_name, paid_by_name, created_at')
      .eq('church_id', churchId)
      .eq('status', 'Paid')
      .order('created_at', { ascending: false }),
  ]);

  let attendanceRows: Record<string, unknown>[] = (attendanceRes.data ?? []) as Record<string, unknown>[];
  if (attendanceRes.error && isMissingSchemaError(attendanceRes.error)) {
    const legacyAtt = await sb.from('attendance').select('service_id, member_id, status');
    attendanceRows = (legacyAtt.data ?? []) as Record<string, unknown>[];
  }

  const firstError = [
    churchRes.error,
    settingsRes.error,
    branchesRes.error,
    profilesRes.error,
    membersRes.error,
    ministriesRes.error,
    eventsRes.error,
    servicesRes.error,
    donationsRes.error,
    expensesRes.error,
    pledgesRes.error,
    prayersRes.error,
    seriesRes.error,
    sermonsRes.error,
    volunteersRes.error,
    notificationsRes.error,
    auditsRes.error,
  ].find(Boolean);

  if (firstError) {
    throw new Error(firstError.message);
  }

  const base = createEmptyStore();
  const profileNameMap = new Map<string, string>();
  const users: AdminUser[] = (profilesRes.data ?? []).map((p) => {
    const roleCode = toRoleCode(p.role_code);
    profileNameMap.set(p.id, p.full_name || p.email || 'Staff');
    return {
      id: p.id,
      fullName: p.full_name || '',
      email: p.email || '',
      phone: p.phone || '',
      roleCode,
      roleLabel: ROLE_LABELS[roleCode],
      branch: '',
      avatarUrl: p.avatar_url || undefined,
      isActive: Boolean(p.is_active),
      lastActive: p.updated_at || p.created_at || '',
    };
  });

  const branches: ChurchBranch[] = (branchesRes.data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    location: b.location || '',
    pastorName: b.pastor_name || '',
    phone: b.phone || '',
    isMain: Boolean(b.is_main),
  }));

  const bioDevicesRaw = bioDevicesRes.error && isMissingSchemaError(bioDevicesRes.error) ? [] : (bioDevicesRes.data ?? []);
  const bioEnrollmentsRaw = bioEnrollmentsRes.error && isMissingSchemaError(bioEnrollmentsRes.error) ? [] : (bioEnrollmentsRes.data ?? []);
  const sessionsRaw = sessionsRes.error && isMissingSchemaError(sessionsRes.error) ? [] : (sessionsRes.data ?? []);
  const deviceEventsRaw = deviceEventsRes.error && isMissingSchemaError(deviceEventsRes.error) ? [] : (deviceEventsRes.data ?? []);

  const enrollmentByMember = new Map<string, BiometricEnrollment>();
  const biometricEnrollments: BiometricEnrollment[] = bioEnrollmentsRaw.map((e) => {
    const mapped: BiometricEnrollment = {
      id: e.id,
      memberId: e.member_id,
      deviceId: e.device_id || undefined,
      deviceUserId: e.device_user_id,
      fingerLabel: e.finger_label || 'Right Thumb',
      enrollmentStatus: (e.enrollment_status as BiometricEnrollmentStatus) || 'Not Enrolled',
      enrolledAt: e.enrolled_at || undefined,
      enrolledBy: e.enrolled_by || undefined,
      lastError: e.last_error || undefined,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    };
    enrollmentByMember.set(mapped.memberId, mapped);
    return mapped;
  });

  const biometricDevices: BiometricDevice[] = bioDevicesRaw.map((d) => ({
    id: d.id,
    deviceName: d.device_name,
    deviceModel: d.device_model,
    serialNumber: d.serial_number,
    location: d.location,
    protocol: d.protocol,
    endpointUrl: d.endpoint_url || undefined,
    connectionStatus: d.connection_status,
    lastSeenAt: d.last_seen_at || undefined,
    isActive: Boolean(d.is_active),
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  }));

  const attendanceSessions: AttendanceSession[] = sessionsRaw.map((s) => ({
    id: s.id,
    sessionName: s.session_name,
    churchArea: 'Main Church',
    serviceType: s.service_type || 'Sunday Service',
    serviceDate: s.service_date,
    startTime: s.start_time || undefined,
    endTime: s.end_time || undefined,
    branchName: s.branch_name || branches[0]?.name || 'Mamprobi Circuit',
    sessionStatus: s.session_status === 'Active' ? 'Active' : 'Closed',
    notes: s.notes || undefined,
    openedBy: s.opened_by || undefined,
    closedAt: s.closed_at || undefined,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  }));

  const attendanceDeviceEvents: AttendanceDeviceEvent[] = deviceEventsRaw.map((ev) => ({
    id: ev.id,
    deviceEventId: ev.device_event_id,
    deviceId: ev.device_id || undefined,
    deviceUserId: ev.device_user_id || undefined,
    memberId: ev.member_id || undefined,
    serviceSessionId: ev.service_session_id || undefined,
    eventTimestamp: ev.event_timestamp,
    receivedAt: ev.received_at,
    processingStatus: ev.processing_status,
    rejectionReason: ev.rejection_reason || undefined,
    syncBatchId: ev.sync_batch_id || undefined,
  }));

  const members: Member[] = (membersRes.data ?? []).map((m) => {
    const enr = enrollmentByMember.get(m.id);
    return {
      id: m.id,
      firstName: m.first_name,
      lastName: m.last_name,
      gender: (m.gender as Member['gender']) || 'Other',
      dateOfBirth: m.date_of_birth || undefined,
      phone: m.phone,
      email: m.email || '',
      address: m.residential_address || undefined,
      occupation: m.occupation || undefined,
      emergencyContact: m.emergency_contact || undefined,
      dateJoined: m.date_joined,
      ministry: m.ministry_name || 'Unassigned',
      branch: m.branch_name || branches[0]?.name || 'Mamprobi Circuit',
      status: m.status as Member['status'],
      avatarUrl: m.avatar_url || undefined,
      notes: m.notes || undefined,
      createdAt: m.created_at,
      biometricConsent: Boolean(m.biometric_consent),
      biometricConsentedAt: m.biometric_consented_at || undefined,
      biometricStatus: enr?.enrollmentStatus ?? ((m.biometric_status as BiometricEnrollmentStatus) || 'Not Enrolled'),
      biometricDeviceUserId: enr?.deviceUserId || undefined,
      biometricEnrolledAt: enr?.enrolledAt || undefined,
    };
  });

  const ministryMembersMap = new Map<string, string[]>();
  for (const row of minMembersRes.data ?? []) {
    const list = ministryMembersMap.get(row.ministry_id) ?? [];
    list.push(row.member_id);
    ministryMembersMap.set(row.ministry_id, list);
  }

  const ministries: Ministry[] = (ministriesRes.data ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    description: m.description || '',
    leaderName: m.leader_name || '',
    meetingSchedule: m.meeting_schedule || '',
    location: m.location || '',
    status: (m.status as Ministry['status']) || 'Active',
    accentColor: m.accent_color === 'gold' ? 'gold' : 'purple',
    memberIds: ministryMembersMap.get(m.id) ?? [],
    activities: [],
    createdAt: m.created_at,
  }));

  const events: ChurchEvent[] = (eventsRes.data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    description: e.description || '',
    date: e.event_date,
    startTime: e.start_time,
    endTime: e.end_time,
    location: e.location,
    category: e.category as ChurchEvent['category'],
    status: e.status as ChurchEvent['status'],
    isRecurring: Boolean(e.is_recurring),
    recurrenceRule: e.recurrence_rule || undefined,
    colorScheme: e.color_scheme === 'gold' ? 'gold' : 'purple',
    attendeesCount: Number(e.attendees_count ?? 0),
    createdAt: e.created_at,
  }));

  const attendanceByService = new Map<string, { present: string[]; absent: string[] }>();
  const attendanceEntries: AttendanceEntry[] = [];
  for (const a of attendanceRows) {
    const serviceId = typeof a.service_id === 'string' ? a.service_id : '';
    const sessionId = typeof a.service_session_id === 'string' ? a.service_session_id : '';
    const memberId = typeof a.member_id === 'string' ? a.member_id : '';
    const status = String(a.status || 'Present');
    if (serviceId && memberId) {
      const entry = attendanceByService.get(serviceId) ?? { present: [], absent: [] };
      if (status === 'Present') entry.present.push(memberId);
      else if (status === 'Absent') entry.absent.push(memberId);
      attendanceByService.set(serviceId, entry);
    }
    if (sessionId && memberId) {
      attendanceEntries.push({
        id: String(a.id ?? `${sessionId}-${memberId}`),
        serviceSessionId: sessionId,
        memberId,
        departmentName: typeof a.department_name === 'string' ? a.department_name : 'Unassigned',
        attendanceMethod: a.attendance_method === 'Biometric' ? 'Biometric' : 'Manual',
        status: (status as AttendanceEntryStatus) || 'Present',
        deviceId: typeof a.device_id === 'string' ? a.device_id : undefined,
        deviceEventId: typeof a.device_event_id === 'string' ? a.device_event_id : undefined,
        checkedInAt: typeof a.checked_in_at === 'string' ? a.checked_in_at : new Date().toISOString(),
        recordedBy: typeof a.recorded_by === 'string' ? a.recorded_by : undefined,
      });
    }
  }

  const attendance: ServiceAttendanceRecord[] = (servicesRes.data ?? []).map((s) => {
    const marks = attendanceByService.get(s.id) ?? { present: [], absent: [] };
    return {
      id: s.id,
      serviceName: s.name,
      serviceType: (s.service_type as ServiceAttendanceRecord['serviceType']) || 'Sunday Service',
      date: s.service_date,
      branch: s.branch_name || branches[0]?.name || 'Mamprobi Circuit',
      presentMemberIds: marks.present,
      absentMemberIds: marks.absent,
      visitorsCount: Number(s.visitors_count ?? 0),
      firstTimersCount: Number(s.first_timers_count ?? 0),
      newMembersCount: Number(s.new_members_count ?? 0),
      totalRegisteredSnapshot: Number(s.expected_members ?? 0),
      notes: s.notes || undefined,
      createdAt: s.created_at,
    };
  });

  const baseDonations: Donation[] = (donationsRes.data ?? []).map((d) => ({
    id: d.id,
    memberId: d.member_id || undefined,
    donorName: d.donor_name,
    category: d.category as Donation['category'],
    paymentMethod: d.payment_method as Donation['paymentMethod'],
    amount: Number(d.amount),
    currency: d.currency || 'GHS',
    referenceNo: d.reference_no,
    date: d.transaction_date,
    createdAt: d.created_at,
    verificationStatus: d.verification_status as Donation['verificationStatus'],
    verifiedBy: d.verified_by ? profileNameMap.get(d.verified_by) ?? undefined : undefined,
    verifiedAt: d.verified_at || undefined,
    notes: d.notes || undefined,
  }));

  const donations: Donation[] = !finIncomeRes.error && Array.isArray(finIncomeRes.data)
    ? mergeFinanceIncomeIntoDonations(baseDonations, finIncomeRes.data)
    : baseDonations;

  const baseExpenses: Expense[] = (expensesRes.data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    category: e.category,
    amount: Number(e.amount),
    paymentMethod: e.payment_method as Expense['paymentMethod'],
    date: e.expense_date,
    referenceNo: e.reference_no,
    approvedBy: e.approved_by || '',
    notes: e.notes || undefined,
    createdAt: e.created_at,
  }));

  const expenses: Expense[] = !finExpensesRes.error && Array.isArray(finExpensesRes.data)
    ? mergeFinanceExpensesIntoExpenses(baseExpenses, finExpensesRes.data)
    : baseExpenses;

  const pledges: Pledge[] = (pledgesRes.data ?? []).map((p) => ({
    id: p.id,
    memberId: p.member_id || undefined,
    donorName: p.donor_name,
    projectName: p.project_name,
    pledgedAmount: Number(p.pledged_amount),
    paidAmount: Number(p.paid_amount),
    dueDate: p.due_date || '',
    status: p.status as Pledge['status'],
    createdAt: p.created_at,
  }));

  const prayerRequests: PrayerRequest[] = (prayersRes.data ?? []).map((p) => ({
    id: p.id,
    memberId: p.member_id || undefined,
    requesterName: p.requester_name,
    category: p.category as PrayerRequest['category'],
    title: p.title,
    requestText: p.request_text,
    status: p.status as PrayerRequest['status'],
    isConfidential: Boolean(p.is_confidential),
    assignedTo: p.assigned_to || 'Prayer Team',
    internalNotes: p.internal_notes || '',
    date: (p.requested_at || new Date().toISOString()).slice(0, 10),
    createdAt: p.requested_at || new Date().toISOString(),
  }));

  const sermonSeries: SermonSeries[] = (seriesRes.data ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    theme: s.theme || '',
    scriptureFocus: s.scripture_focus || '',
    startDate: s.start_date || '',
    endDate: s.end_date || '',
    description: s.description || '',
  }));

  const sermons: Sermon[] = (sermonsRes.data ?? []).map((s) => ({
    id: s.id,
    seriesId: s.series_id || undefined,
    title: s.title,
    preacher: s.preacher,
    bibleReference: s.bible_reference,
    date: s.sermon_date,
    summary: s.summary || '',
    notes: s.notes || '',
    audioUrl: s.audio_url || undefined,
    videoUrl: s.video_url || undefined,
    status: s.status as Sermon['status'],
    durationMinutes: Number(s.duration_minutes ?? 35),
    createdAt: s.created_at,
  }));

  const volunteerIdSet = new Set<string>();
  const volunteers: Volunteer[] = (volunteersRes.data ?? []).map((v) => {
    volunteerIdSet.add(v.id);
    return {
      id: v.id,
      memberId: v.member_id || undefined,
      fullName: v.full_name,
      phone: v.phone,
      email: v.email || '',
      ministry: v.ministry_name,
      skills: v.skills || '',
      availability: v.availability,
      status: v.status as Volunteer['status'],
      dutiesCompleted: Number(v.duties_completed ?? 0),
      createdAt: v.created_at,
    };
  });

  const volunteerAssignments: VolunteerAssignment[] = (assignmentsRes.data ?? [])
    .filter((a) => volunteerIdSet.has(a.volunteer_id))
    .map((a) => ({
      id: a.id,
      volunteerId: a.volunteer_id,
      duty: a.duty,
      dutyDate: a.duty_date,
      eventTitle: a.event_title || '',
      status: a.status as VolunteerAssignment['status'],
    }));

  const notifications: NotificationItem[] = (notificationsRes.data ?? []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    type: (n.type as NotificationItem['type']) || 'system',
    isRead: Boolean(n.is_read),
    createdAt: n.created_at,
  }));

  const auditLogs: AuditLog[] = (auditsRes.data ?? []).map((a) => ({
    id: a.id,
    actorName: a.actor_name,
    actorRole: a.actor_role || '',
    action: a.action,
    entityType: a.entity_type,
    entityId: a.entity_id || undefined,
    details:
      typeof a.details === 'string'
        ? a.details
        : typeof a.details?.message === 'string'
          ? a.details.message
          : JSON.stringify(a.details ?? ''),
    createdAt: a.created_at,
  }));

  const church = churchRes.data;
  const settings = settingsRes.data;

  const nextStore: GraceHubStore = {
    ...base,
    churchSettings: {
      churchName: church?.name || '',
      tagline: church?.tagline || 'Empowering Churches Through Technology',
      address: church?.address || '',
      phone: church?.phone || '',
      email: church?.email || '',
      website: church?.website || '',
      currency: church?.currency || 'GHS',
      currencySymbol: church?.currency_symbol || 'GH₵',
      timezone: church?.timezone || 'Africa/Accra',
      notificationsEnabled: settings?.notifications_enabled ?? true,
      emailAlerts: settings?.email_alerts ?? true,
      smsAlerts: settings?.sms_alerts ?? false,
      autoReceiptGeneration: settings?.auto_receipt_generation ?? true,
      requireDonationVerification: settings?.require_donation_verification ?? true,
      backupFrequency: (settings?.backup_frequency as 'daily' | 'weekly' | 'monthly') || 'daily',
      branches,
    },
    currentUser: {
      ...ctx.currentUser,
      branch: branches[0]?.name || 'Mamprobi Circuit',
    },
    users,
    members,
    ministries,
    events,
    donations,
    expenses,
    pledges,
    attendance,
    prayerRequests,
    sermonSeries,
    sermons,
    volunteers,
    volunteerAssignments,
    notifications,
    auditLogs,
    biometricDevices,
    biometricEnrollments,
    attendanceSessions,
    attendanceEntries,
    attendanceDeviceEvents,
  };
  cachedStore = nextStore;
  return nextStore;
}

export const supabaseApi = {
  getStore: loadSupabaseStore,
  setupChurchWorkspace,

  async createMember(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('members')
      .insert({
        church_id: ctx.churchId,
        first_name: String(payload.firstName ?? '').trim(),
        last_name: String(payload.lastName ?? '').trim(),
        gender: payload.gender || 'Other',
        date_of_birth: payload.dateOfBirth || null,
        phone: String(payload.phone ?? '').trim(),
        email: String(payload.email ?? '').trim(),
        residential_address: String(payload.address ?? '').trim(),
        occupation: String(payload.occupation ?? '').trim(),
        emergency_contact: String(payload.emergencyContact ?? '').trim(),
        ministry_name: String(payload.ministry ?? 'Unassigned').trim(),
        branch_name: String(payload.branch ?? 'Mamprobi Circuit').trim(),
        status: payload.status || 'New',
        date_joined: payload.dateJoined || new Date().toISOString().slice(0, 10),
        notes: String(payload.notes ?? '').trim(),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'REGISTERED_MEMBER', 'member', `Registered ${data.first_name} ${data.last_name}`, data.id);
    pushNotificationAsync(ctx, 'New member registered', `${data.first_name} ${data.last_name} joined ${data.branch_name} · ${data.ministry_name}.`, 'member');
    const created: Member = {
      id: data.id,
      firstName: data.first_name,
      lastName: data.last_name,
      gender: (data.gender as Member['gender']) || 'Other',
      dateOfBirth: data.date_of_birth || undefined,
      phone: data.phone,
      email: data.email || '',
      address: data.residential_address || undefined,
      occupation: data.occupation || undefined,
      emergencyContact: data.emergency_contact || undefined,
      dateJoined: data.date_joined,
      ministry: data.ministry_name || 'Unassigned',
      branch: data.branch_name || 'Mamprobi Circuit',
      status: data.status as Member['status'],
      avatarUrl: data.avatar_url || undefined,
      notes: data.notes || undefined,
      createdAt: data.created_at,
      biometricConsent: Boolean(data.biometric_consent),
      biometricStatus: (data.biometric_status as BiometricEnrollmentStatus) || 'Not Enrolled',
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        members: [created, ...s.members.filter((m) => m.id !== created.id)],
      })),
    };
  },

  async importMembers(rows: Record<string, unknown>[]) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const inserts = rows.slice(0, 200).map((r) => ({
      church_id: ctx.churchId,
      first_name: String(r.firstName ?? '').trim(),
      last_name: String(r.lastName ?? '').trim(),
      gender: r.gender || 'Other',
      phone: String(r.phone ?? '').trim(),
      email: String(r.email ?? '').trim(),
      ministry_name: String(r.ministry ?? 'Unassigned').trim(),
      branch_name: String(r.branch ?? 'Mamprobi Circuit').trim(),
      status: r.status || 'New',
      date_joined: r.dateJoined || new Date().toISOString().slice(0, 10),
    }));
    const { data, error } = await sb.from('members').insert(inserts).select('*');
    if (error) throw new Error(error.message);
    const createdRows = data ?? [];
    const count = createdRows.length;
    if (count > 0) {
      logAuditAsync(ctx, 'IMPORTED_MEMBERS', 'member', `Imported ${count} member records from CSV.`);
      pushNotificationAsync(ctx, 'Members imported', `${count} member records were added.`, 'member');
    }
    const mapped: Member[] = createdRows.map((m) => ({
      id: m.id,
      firstName: m.first_name,
      lastName: m.last_name,
      gender: (m.gender as Member['gender']) || 'Other',
      dateOfBirth: m.date_of_birth || undefined,
      phone: m.phone,
      email: m.email || '',
      address: m.residential_address || undefined,
      occupation: m.occupation || undefined,
      emergencyContact: m.emergency_contact || undefined,
      dateJoined: m.date_joined,
      ministry: m.ministry_name || 'Unassigned',
      branch: m.branch_name || 'Mamprobi Circuit',
      status: m.status as Member['status'],
      avatarUrl: m.avatar_url || undefined,
      notes: m.notes || undefined,
      createdAt: m.created_at,
      biometricConsent: Boolean(m.biometric_consent),
      biometricStatus: (m.biometric_status as BiometricEnrollmentStatus) || 'Not Enrolled',
    }));
    return {
      count,
      store: await patchCachedStore((s) => ({
        ...s,
        members: [...mapped, ...s.members],
      })),
    };
  },

  async updateMember(id: string, payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.firstName !== undefined) patch.first_name = payload.firstName;
    if (payload.lastName !== undefined) patch.last_name = payload.lastName;
    if (payload.gender !== undefined) patch.gender = payload.gender;
    if (payload.dateOfBirth !== undefined) patch.date_of_birth = payload.dateOfBirth || null;
    if (payload.phone !== undefined) patch.phone = payload.phone;
    if (payload.email !== undefined) patch.email = payload.email;
    if (payload.address !== undefined) patch.residential_address = payload.address;
    if (payload.occupation !== undefined) patch.occupation = payload.occupation;
    if (payload.emergencyContact !== undefined) patch.emergency_contact = payload.emergencyContact;
    if (payload.ministry !== undefined) patch.ministry_name = payload.ministry;
    if (payload.branch !== undefined) patch.branch_name = payload.branch;
    if (payload.status !== undefined) patch.status = payload.status;
    if (payload.dateJoined !== undefined) patch.date_joined = payload.dateJoined;
    if (payload.notes !== undefined) patch.notes = payload.notes;

    const { error } = await sb.from('members').update(patch).eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'UPDATED_MEMBER', 'member', `Updated member ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        members: s.members.map((m) =>
          m.id === id
            ? {
                ...m,
                ...(payload.firstName !== undefined ? { firstName: String(payload.firstName) } : {}),
                ...(payload.lastName !== undefined ? { lastName: String(payload.lastName) } : {}),
                ...(payload.gender !== undefined ? { gender: payload.gender as Member['gender'] } : {}),
                ...(payload.dateOfBirth !== undefined ? { dateOfBirth: payload.dateOfBirth ? String(payload.dateOfBirth) : undefined } : {}),
                ...(payload.phone !== undefined ? { phone: String(payload.phone) } : {}),
                ...(payload.email !== undefined ? { email: String(payload.email) } : {}),
                ...(payload.address !== undefined ? { address: payload.address ? String(payload.address) : undefined } : {}),
                ...(payload.occupation !== undefined ? { occupation: payload.occupation ? String(payload.occupation) : undefined } : {}),
                ...(payload.emergencyContact !== undefined ? { emergencyContact: payload.emergencyContact ? String(payload.emergencyContact) : undefined } : {}),
                ...(payload.ministry !== undefined ? { ministry: String(payload.ministry) } : {}),
                ...(payload.branch !== undefined ? { branch: String(payload.branch) } : {}),
                ...(payload.status !== undefined ? { status: payload.status as Member['status'] } : {}),
                ...(payload.dateJoined !== undefined ? { dateJoined: String(payload.dateJoined) } : {}),
                ...(payload.notes !== undefined ? { notes: payload.notes ? String(payload.notes) : undefined } : {}),
              }
            : m,
        ),
      })),
    };
  },

  async deleteMember(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('members').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'DELETED_MEMBER', 'member', `Removed member ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        members: s.members.filter((m) => m.id !== id),
      })),
    };
  },

  async createMinistry(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const memberIds = Array.isArray(payload.memberIds) ? payload.memberIds.map(String) : [];
    const { data, error } = await sb
      .from('ministries')
      .insert({
        church_id: ctx.churchId,
        name: String(payload.name ?? '').trim(),
        description: String(payload.description ?? '').trim(),
        leader_name: String(payload.leaderName ?? '').trim(),
        meeting_schedule: String(payload.meetingSchedule ?? '').trim(),
        location: String(payload.location ?? '').trim(),
        accent_color: payload.accentColor === 'gold' ? 'gold' : 'purple',
        status: payload.status || 'Active',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (memberIds.length > 0) {
      const { error: relErr } = await sb
        .from('ministry_members')
        .insert(memberIds.map((memberId) => ({ ministry_id: data.id, member_id: memberId })));
      if (relErr) throw new Error(relErr.message);
    }
    logAuditAsync(ctx, 'CREATED_MINISTRY', 'ministry', `Created ministry ${data.name}`, data.id);
    const created: Ministry = {
      id: data.id,
      name: data.name,
      description: data.description || '',
      leaderName: data.leader_name || '',
      meetingSchedule: data.meeting_schedule || '',
      location: data.location || '',
      status: (data.status as Ministry['status']) || 'Active',
      accentColor: data.accent_color === 'gold' ? 'gold' : 'purple',
      memberIds,
      activities: [],
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        ministries: [created, ...s.ministries.filter((m) => m.id !== created.id)],
      })),
    };
  },

  async updateMinistry(id: string, payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.name !== undefined) patch.name = payload.name;
    if (payload.description !== undefined) patch.description = payload.description;
    if (payload.leaderName !== undefined) patch.leader_name = payload.leaderName;
    if (payload.meetingSchedule !== undefined) patch.meeting_schedule = payload.meetingSchedule;
    if (payload.location !== undefined) patch.location = payload.location;
    if (payload.accentColor !== undefined) patch.accent_color = payload.accentColor;
    if (payload.status !== undefined) patch.status = payload.status;

    const ops: Promise<unknown>[] = [];
    if (Object.keys(patch).length > 1) {
      ops.push(
        Promise.resolve(sb.from('ministries').update(patch).eq('id', id).eq('church_id', ctx.churchId)).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
      );
    }
    if (Array.isArray(payload.memberIds)) {
      const nextMemberIds = payload.memberIds.map(String);
      ops.push(
        (async () => {
          await sb.from('ministry_members').delete().eq('ministry_id', id);
          if (nextMemberIds.length > 0) {
            const rows = nextMemberIds.map((memberId) => ({ ministry_id: id, member_id: memberId }));
            const { error: relErr } = await sb.from('ministry_members').insert(rows);
            if (relErr) throw new Error(relErr.message);
          }
        })(),
      );
    }
    await Promise.all(ops);
    logAuditAsync(ctx, 'UPDATED_MINISTRY', 'ministry', `Updated ministry ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        ministries: s.ministries.map((m) =>
          m.id === id
            ? {
                ...m,
                ...(payload.name !== undefined ? { name: String(payload.name) } : {}),
                ...(payload.description !== undefined ? { description: String(payload.description) } : {}),
                ...(payload.leaderName !== undefined ? { leaderName: String(payload.leaderName) } : {}),
                ...(payload.meetingSchedule !== undefined ? { meetingSchedule: String(payload.meetingSchedule) } : {}),
                ...(payload.location !== undefined ? { location: String(payload.location) } : {}),
                ...(payload.accentColor !== undefined ? { accentColor: payload.accentColor === 'gold' ? 'gold' : 'purple' } : {}),
                ...(payload.status !== undefined ? { status: payload.status as Ministry['status'] } : {}),
                ...(Array.isArray(payload.memberIds) ? { memberIds: payload.memberIds.map(String) } : {}),
              }
            : m,
        ),
      })),
    };
  },

  async deleteMinistry(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('ministries').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'DELETED_MINISTRY', 'ministry', `Removed ministry ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        ministries: s.ministries.filter((m) => m.id !== id),
      })),
    };
  },

  async createEvent(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const row: Record<string, unknown> = {
      church_id: ctx.churchId,
      title: String(payload.title ?? '').trim(),
      description: String(payload.description ?? '').trim(),
      event_date: payload.date,
      start_time: payload.startTime,
      end_time: payload.endTime,
      location: payload.location,
      category: payload.category,
      status: payload.status || 'Scheduled',
      is_recurring: Boolean(payload.isRecurring),
      recurrence_rule: payload.recurrenceRule || null,
      color_scheme: payload.colorScheme === 'gold' ? 'gold' : 'purple',
      attendees_count: Number(payload.attendeesCount ?? 0),
    };
    const coreColumns = new Set(['church_id', 'title', 'event_date', 'start_time', 'end_time', 'location', 'category']);
    let data: Record<string, unknown> | null = null;
    let error: { code?: string; message: string } | null = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const res = await sb
        .from('events')
        .insert(row)
        .select('*')
        .single();
      data = res.data as Record<string, unknown> | null;
      error = res.error;
      if (!error) break;
      const missingMatch = error.message.match(/Could not find the '([a-z0-9_]+)' column/i)
        ?? error.message.match(/column "([a-z0-9_]+)" of relation/i);
      const missingCol = missingMatch?.[1];
      if ((error.code === 'PGRST204' || error.code === '42703' || missingCol) && missingCol && missingCol in row && !coreColumns.has(missingCol)) {
        delete row[missingCol];
        continue;
      }
      break;
    }

    if (error || !data) throw new Error(error?.message || 'Unable to create event.');
    const created: ChurchEvent = {
      id: String(data.id),
      title: String(data.title),
      description: String(data.description ?? payload.description ?? ''),
      date: String(data.event_date),
      startTime: String(data.start_time),
      endTime: String(data.end_time),
      location: String(data.location),
      category: String(data.category) as ChurchEvent['category'],
      status: String(data.status ?? payload.status ?? 'Scheduled') as ChurchEvent['status'],
      isRecurring: Boolean(data.is_recurring ?? payload.isRecurring),
      recurrenceRule: data.recurrence_rule ? (String(data.recurrence_rule) as ChurchEvent['recurrenceRule']) : undefined,
      colorScheme: data.color_scheme === 'gold' ? 'gold' : 'purple',
      attendeesCount: Number(data.attendees_count ?? payload.attendeesCount ?? 0),
      createdAt: String(data.created_at ?? new Date().toISOString()),
    };
    logAuditAsync(ctx, 'CREATED_EVENT', 'event', `Scheduled ${created.title} on ${created.date}`, created.id);
    pushNotificationAsync(ctx, 'New event scheduled', `${created.title} · ${created.date} at ${created.location}.`, 'event');
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        events: [...s.events.filter((e) => e.id !== created.id), created].sort((a, b) => a.date.localeCompare(b.date)),
      })),
    };
  },

  async updateEvent(id: string, payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.title !== undefined) patch.title = payload.title;
    if (payload.description !== undefined) patch.description = payload.description;
    if (payload.date !== undefined) patch.event_date = payload.date;
    if (payload.startTime !== undefined) patch.start_time = payload.startTime;
    if (payload.endTime !== undefined) patch.end_time = payload.endTime;
    if (payload.location !== undefined) patch.location = payload.location;
    if (payload.category !== undefined) patch.category = payload.category;
    if (payload.status !== undefined) patch.status = payload.status;
    if (payload.isRecurring !== undefined) patch.is_recurring = payload.isRecurring;
    if (payload.recurrenceRule !== undefined) patch.recurrence_rule = payload.recurrenceRule || null;
    if (payload.colorScheme !== undefined) patch.color_scheme = payload.colorScheme;
    if (payload.attendeesCount !== undefined) patch.attendees_count = payload.attendeesCount;

    const coreColumns = new Set(['title', 'event_date', 'start_time', 'end_time', 'location', 'category']);
    let error: { code?: string; message: string } | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (Object.keys(patch).length === 0) break;
      const res = await sb.from('events').update(patch).eq('id', id).eq('church_id', ctx.churchId);
      error = res.error;
      if (!error) break;
      const missingMatch = error.message.match(/Could not find the '([a-z0-9_]+)' column/i)
        ?? error.message.match(/column "([a-z0-9_]+)" of relation/i);
      const missingCol = missingMatch?.[1];
      if ((error.code === 'PGRST204' || error.code === '42703' || missingCol) && missingCol && missingCol in patch && !coreColumns.has(missingCol)) {
        delete patch[missingCol];
        continue;
      }
      break;
    }

    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'UPDATED_EVENT', 'event', `Updated event ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        events: s.events
          .map((e) =>
            e.id === id
              ? {
                  ...e,
                  ...(payload.title !== undefined ? { title: String(payload.title) } : {}),
                  ...(payload.description !== undefined ? { description: String(payload.description) } : {}),
                  ...(payload.date !== undefined ? { date: String(payload.date) } : {}),
                  ...(payload.startTime !== undefined ? { startTime: String(payload.startTime) } : {}),
                  ...(payload.endTime !== undefined ? { endTime: String(payload.endTime) } : {}),
                  ...(payload.location !== undefined ? { location: String(payload.location) } : {}),
                  ...(payload.category !== undefined ? { category: payload.category as ChurchEvent['category'] } : {}),
                  ...(payload.status !== undefined ? { status: payload.status as ChurchEvent['status'] } : {}),
                  ...(payload.isRecurring !== undefined ? { isRecurring: Boolean(payload.isRecurring) } : {}),
                  ...(payload.recurrenceRule !== undefined ? { recurrenceRule: payload.recurrenceRule ? (String(payload.recurrenceRule) as ChurchEvent['recurrenceRule']) : undefined } : {}),
                  ...(payload.colorScheme !== undefined ? { colorScheme: (payload.colorScheme === 'gold' ? 'gold' : 'purple') as ChurchEvent['colorScheme'] } : {}),
                  ...(payload.attendeesCount !== undefined ? { attendeesCount: Number(payload.attendeesCount) } : {}),
                }
              : e,
          )
          .sort((a, b) => a.date.localeCompare(b.date)),
      })),
    };
  },

  async deleteEvent(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('events').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'DELETED_EVENT', 'event', `Deleted event ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        events: s.events.filter((e) => e.id !== id),
      })),
    };
  },

  async createDonation(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const referenceNo = generateRefNo('GH-DON');
    const amount = Number(payload.amount);
    const { data, error } = await sb
      .from('donations')
      .insert({
        church_id: ctx.churchId,
        member_id: payload.memberId || null,
        donor_name: String(payload.donorName ?? '').trim(),
        category: payload.category,
        payment_method: payload.paymentMethod,
        amount,
        currency: 'GHS',
        reference_no: referenceNo,
        transaction_date: payload.date,
        verification_status: 'Pending',
        notes: String(payload.notes ?? '').trim() || null,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'RECORDED_DONATION', 'donation', `Recorded Pending ${data.category} from ${data.donor_name} (${data.reference_no})`, data.id);
    pushNotificationAsync(ctx, 'Pending donation awaiting verification', `${data.donor_name} submitted GH₵ ${Number(data.amount).toLocaleString()} via ${data.payment_method}.`, 'donation');
    const created: Donation = {
      id: data.id,
      memberId: data.member_id || undefined,
      donorName: data.donor_name,
      category: data.category as Donation['category'],
      paymentMethod: data.payment_method as Donation['paymentMethod'],
      amount: Number(data.amount),
      currency: data.currency || 'GHS',
      referenceNo: data.reference_no,
      date: data.transaction_date,
      notes: data.notes || undefined,
      createdAt: data.created_at,
      verificationStatus: data.verification_status as Donation['verificationStatus'],
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        donations: [created, ...s.donations.filter((d) => d.id !== created.id)],
      })),
    };
  },

  async verifyDonation(id: string, status: 'Verified' | 'Rejected') {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const verifiedAt = new Date().toISOString();
    const { data, error } = await sb
      .from('donations')
      .update({
        verification_status: status,
        verified_by: ctx.userId,
        verified_at: verifiedAt,
      })
      .eq('id', id)
      .eq('church_id', ctx.churchId)
      .select('id, reference_no, donor_name, amount')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, status === 'Verified' ? 'VERIFIED_DONATION' : 'REJECTED_DONATION', 'donation', `${status} ${data.reference_no} from ${data.donor_name}`, data.id);
    pushNotificationAsync(ctx, `Donation ${status.toLowerCase()}`, `${data.reference_no} (${data.donor_name}) marked as ${status}.`, 'donation');
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        donations: s.donations.map((d) =>
          d.id === id
            ? { ...d, verificationStatus: status, verifiedBy: ctx.currentUser.fullName, verifiedAt }
            : d,
        ),
      })),
    };
  },

  async createExpense(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('expenses')
      .insert({
        church_id: ctx.churchId,
        title: String(payload.title ?? '').trim(),
        category: String(payload.category ?? '').trim(),
        amount: Number(payload.amount),
        payment_method: payload.paymentMethod,
        expense_date: payload.date,
        reference_no: generateRefNo('GH-EXP'),
        approved_by: String(payload.approvedBy || ctx.currentUser.fullName),
        notes: String(payload.notes ?? '').trim() || null,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'RECORDED_EXPENSE', 'expense', `Recorded expense "${data.title}"`, data.id);
    const created: Expense = {
      id: data.id,
      title: data.title,
      category: data.category,
      amount: Number(data.amount),
      paymentMethod: data.payment_method as Expense['paymentMethod'],
      date: data.expense_date,
      approvedBy: data.approved_by,
      referenceNo: data.reference_no,
      notes: data.notes || undefined,
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        expenses: [created, ...s.expenses.filter((e) => e.id !== created.id)],
      })),
    };
  },

  async createPledge(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const pledgedAmount = Number(payload.pledgedAmount);
    const paidAmount = Number(payload.paidAmount ?? 0);
    const { data, error } = await sb
      .from('pledges')
      .insert({
        church_id: ctx.churchId,
        member_id: payload.memberId || null,
        donor_name: String(payload.donorName ?? '').trim(),
        project_name: String(payload.projectName ?? '').trim(),
        pledged_amount: pledgedAmount,
        paid_amount: paidAmount,
        due_date: payload.dueDate || null,
        status: paidAmount >= pledgedAmount ? 'Fulfilled' : 'Active',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'RECORDED_PLEDGE', 'pledge', `${data.donor_name} pledged to ${data.project_name}`, data.id);
    const created: Pledge = {
      id: data.id,
      memberId: data.member_id || undefined,
      donorName: data.donor_name,
      projectName: data.project_name,
      pledgedAmount: Number(data.pledged_amount),
      paidAmount: Number(data.paid_amount),
      dueDate: data.due_date || '',
      status: data.status as Pledge['status'],
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        pledges: [created, ...s.pledges.filter((p) => p.id !== created.id)],
      })),
    };
  },

  async recordPledgePayment(id: string, amount: number) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const cached = cachedStore?.pledges.find((p) => p.id === id);
    let pledgedAmount = cached?.pledgedAmount;
    let paidAmount = cached?.paidAmount;
    let projectName = cached?.projectName;
    if (pledgedAmount === undefined || paidAmount === undefined) {
      const { data: existing, error: readErr } = await sb
        .from('pledges')
        .select('pledged_amount, paid_amount, project_name')
        .eq('id', id)
        .eq('church_id', ctx.churchId)
        .single();
      if (readErr) throw new Error(readErr.message);
      pledgedAmount = Number(existing.pledged_amount);
      paidAmount = Number(existing.paid_amount);
      projectName = existing.project_name;
    }
    const nextPaid = Math.min(pledgedAmount, paidAmount + amount);
    const status: Pledge['status'] = nextPaid >= pledgedAmount ? 'Fulfilled' : 'Active';
    const { error } = await sb
      .from('pledges')
      .update({ paid_amount: nextPaid, status })
      .eq('id', id)
      .eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'PLEDGE_PAYMENT', 'pledge', `Logged GH₵ ${amount.toLocaleString()} payment on ${projectName ?? id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        pledges: s.pledges.map((p) => (p.id === id ? { ...p, paidAmount: nextPaid, status } : p)),
      })),
    };
  },

  async recordAttendance(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const presentIds = Array.isArray(payload.presentMemberIds) ? payload.presentMemberIds.map(String) : [];
    const absentIds = Array.isArray(payload.absentMemberIds) ? payload.absentMemberIds.map(String) : [];

    const { data: service, error: srvErr } = await sb
      .from('services')
      .insert({
        church_id: ctx.churchId,
        name: String(payload.serviceName ?? '').trim(),
        service_date: payload.date,
        service_type: payload.serviceType || 'Sunday Service',
        branch_name: String(payload.branch ?? 'Mamprobi Circuit'),
        expected_members: presentIds.length + absentIds.length,
        visitors_count: Number(payload.visitorsCount ?? 0),
        first_timers_count: Number(payload.firstTimersCount ?? 0),
        new_members_count: Number(payload.newMembersCount ?? 0),
        notes: String(payload.notes ?? '').trim() || null,
      })
      .select('*')
      .single();
    if (srvErr) throw new Error(srvErr.message);

    const marks = [
      ...presentIds.map((member_id) => ({ service_id: service.id, member_id, status: 'Present' })),
      ...absentIds.map((member_id) => ({ service_id: service.id, member_id, status: 'Absent' })),
    ];
    if (marks.length > 0) {
      const { error: attErr } = await sb.from('attendance').insert(marks);
      if (attErr) throw new Error(attErr.message);
    }
    logAuditAsync(ctx, 'RECORDED_ATTENDANCE', 'attendance', `Recorded attendance for ${service.name} (${presentIds.length} present)`, service.id);
    const created: ServiceAttendanceRecord = {
      id: service.id,
      serviceName: service.name,
      serviceType: service.service_type as ServiceAttendanceRecord['serviceType'],
      date: service.service_date,
      branch: service.branch_name || 'Mamprobi Circuit',
      presentMemberIds: presentIds,
      absentMemberIds: absentIds,
      visitorsCount: Number(service.visitors_count ?? 0),
      firstTimersCount: Number(service.first_timers_count ?? 0),
      newMembersCount: Number(service.new_members_count ?? 0),
      totalRegisteredSnapshot: Number(service.expected_members ?? presentIds.length + absentIds.length),
      notes: service.notes || undefined,
      createdAt: service.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        attendance: [created, ...s.attendance.filter((a) => a.id !== created.id)],
      })),
    };
  },

  async createPrayerRequest(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const isConfidential = Boolean(payload.isConfidential);
    const { data, error } = await sb
      .from('prayer_requests')
      .insert({
        church_id: ctx.churchId,
        requester_name: String(payload.requesterName ?? '').trim(),
        category: payload.category,
        title: String(payload.title ?? '').trim(),
        request_text: String(payload.requestText ?? '').trim(),
        status: 'New',
        is_confidential: isConfidential,
        assigned_to: String(payload.assignedTo ?? 'Prayer Team'),
        internal_notes: String(payload.internalNotes ?? ''),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'SUBMITTED_PRAYER', 'prayer_request', `Logged prayer request: ${data.title}`, data.id);
    pushNotificationAsync(ctx, 'New prayer request received', isConfidential ? 'Confidential pastoral prayer request submitted.' : `${data.requester_name}: ${data.title}`, 'prayer');
    const created: PrayerRequest = {
      id: data.id,
      memberId: data.member_id || undefined,
      requesterName: data.requester_name,
      category: data.category as PrayerRequest['category'],
      title: data.title,
      requestText: data.request_text,
      status: data.status as PrayerRequest['status'],
      isConfidential: Boolean(data.is_confidential),
      assignedTo: data.assigned_to || 'Prayer Team',
      internalNotes: data.internal_notes || '',
      date: String(data.requested_at || new Date().toISOString()).slice(0, 10),
      createdAt: data.requested_at || new Date().toISOString(),
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        prayerRequests: [created, ...s.prayerRequests.filter((p) => p.id !== created.id)],
      })),
    };
  },

  async updatePrayerRequest(id: string, payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.status !== undefined) patch.status = payload.status;
    if (payload.assignedTo !== undefined) patch.assigned_to = payload.assignedTo;
    if (payload.internalNotes !== undefined) patch.internal_notes = payload.internalNotes;
    if (payload.isConfidential !== undefined) patch.is_confidential = payload.isConfidential;

    const { error } = await sb.from('prayer_requests').update(patch).eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'UPDATED_PRAYER', 'prayer_request', `Updated prayer request ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        prayerRequests: s.prayerRequests.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(payload.status !== undefined ? { status: payload.status as PrayerRequest['status'] } : {}),
                ...(payload.assignedTo !== undefined ? { assignedTo: String(payload.assignedTo) } : {}),
                ...(payload.internalNotes !== undefined ? { internalNotes: String(payload.internalNotes) } : {}),
                ...(payload.isConfidential !== undefined ? { isConfidential: Boolean(payload.isConfidential) } : {}),
              }
            : p,
        ),
      })),
    };
  },

  async createSermonSeries(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('sermon_series')
      .insert({
        church_id: ctx.churchId,
        title: String(payload.title ?? '').trim(),
        theme: String(payload.theme ?? '').trim(),
        scripture_focus: String(payload.scriptureFocus ?? '').trim(),
        start_date: payload.startDate || null,
        end_date: payload.endDate || null,
        description: String(payload.description ?? '').trim(),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'CREATED_SERMON_SERIES', 'sermon_series', `Created sermon series "${data.title}"`, data.id);
    const created: SermonSeries = {
      id: data.id,
      title: data.title,
      theme: data.theme || data.title,
      scriptureFocus: data.scripture_focus || '',
      startDate: data.start_date || '',
      endDate: data.end_date || '',
      description: data.description || '',
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        sermonSeries: [created, ...s.sermonSeries.filter((x) => x.id !== created.id)],
      })),
    };
  },

  async createSermon(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('sermons')
      .insert({
        church_id: ctx.churchId,
        series_id: payload.seriesId || null,
        title: String(payload.title ?? '').trim(),
        preacher: String(payload.preacher ?? '').trim(),
        bible_reference: String(payload.bibleReference ?? '').trim(),
        sermon_date: payload.date,
        summary: String(payload.summary ?? '').trim(),
        notes: String(payload.notes ?? '').trim(),
        status: payload.status || 'Draft',
        duration_minutes: Number(payload.durationMinutes ?? 35),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'CREATED_SERMON', 'sermon', `Added sermon "${data.title}"`, data.id);
    const created: Sermon = {
      id: data.id,
      seriesId: data.series_id || undefined,
      title: data.title,
      preacher: data.preacher,
      bibleReference: data.bible_reference,
      date: data.sermon_date,
      summary: data.summary || '',
      notes: data.notes || '',
      status: data.status as Sermon['status'],
      durationMinutes: Number(data.duration_minutes ?? 35),
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        sermons: [created, ...s.sermons.filter((x) => x.id !== created.id)],
      })),
    };
  },

  async updateSermon(id: string, payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = {};
    if (payload.title !== undefined) patch.title = payload.title;
    if (payload.preacher !== undefined) patch.preacher = payload.preacher;
    if (payload.bibleReference !== undefined) patch.bible_reference = payload.bibleReference;
    if (payload.date !== undefined) patch.sermon_date = payload.date;
    if (payload.summary !== undefined) patch.summary = payload.summary;
    if (payload.notes !== undefined) patch.notes = payload.notes;
    if (payload.status !== undefined) patch.status = payload.status;

    const { error } = await sb.from('sermons').update(patch).eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'UPDATED_SERMON', 'sermon', `Updated sermon ${id}`, id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        sermons: s.sermons.map((x) =>
          x.id === id
            ? {
                ...x,
                ...(payload.title !== undefined ? { title: String(payload.title) } : {}),
                ...(payload.preacher !== undefined ? { preacher: String(payload.preacher) } : {}),
                ...(payload.bibleReference !== undefined ? { bibleReference: String(payload.bibleReference) } : {}),
                ...(payload.date !== undefined ? { date: String(payload.date) } : {}),
                ...(payload.summary !== undefined ? { summary: String(payload.summary) } : {}),
                ...(payload.notes !== undefined ? { notes: String(payload.notes) } : {}),
                ...(payload.status !== undefined ? { status: payload.status as Sermon['status'] } : {}),
              }
            : x,
        ),
      })),
    };
  },

  async createVolunteer(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('volunteers')
      .insert({
        church_id: ctx.churchId,
        full_name: String(payload.fullName ?? '').trim(),
        phone: String(payload.phone ?? '').trim(),
        email: String(payload.email ?? '').trim(),
        ministry_name: String(payload.ministry ?? 'Unassigned').trim(),
        skills: String(payload.skills ?? '').trim(),
        availability: String(payload.availability ?? 'Sundays').trim(),
        status: payload.status || 'Active',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'REGISTERED_VOLUNTEER', 'volunteer', `Registered volunteer ${data.full_name}`, data.id);
    const created: Volunteer = {
      id: data.id,
      fullName: data.full_name,
      phone: data.phone,
      email: data.email || '',
      ministry: data.ministry_name,
      skills: data.skills || '',
      availability: data.availability || 'Sundays',
      status: data.status as Volunteer['status'],
      dutiesCompleted: Number(data.duties_completed ?? 0),
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        volunteers: [created, ...s.volunteers.filter((v) => v.id !== created.id)],
      })),
    };
  },

  async createAssignment(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('volunteer_assignments')
      .insert({
        volunteer_id: String(payload.volunteerId),
        duty: String(payload.duty ?? '').trim(),
        duty_date: payload.dutyDate,
        event_title: String(payload.eventTitle ?? '').trim(),
        status: payload.status || 'Assigned',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'ASSIGNED_VOLUNTEER', 'volunteer_assignment', `Assigned duty "${data.duty}"`, data.id);
    const created: VolunteerAssignment = {
      id: data.id,
      volunteerId: data.volunteer_id,
      duty: data.duty,
      dutyDate: data.duty_date,
      eventTitle: data.event_title,
      status: data.status as VolunteerAssignment['status'],
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        volunteerAssignments: [...s.volunteerAssignments.filter((a) => a.id !== created.id), created].sort((a, b) =>
          a.dutyDate.localeCompare(b.dutyDate),
        ),
      })),
    };
  },

  async markAllNotificationsRead() {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('notifications').update({ is_read: true }).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
      })),
    };
  },

  async markNotificationRead(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      })),
    };
  },

  async updateSettings(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const churchPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof payload.churchName === 'string' && payload.churchName.trim()) churchPatch.name = payload.churchName.trim();
    if (typeof payload.tagline === 'string') churchPatch.tagline = payload.tagline;
    if (typeof payload.address === 'string') churchPatch.address = payload.address;
    if (typeof payload.phone === 'string') churchPatch.phone = payload.phone;
    if (typeof payload.email === 'string') churchPatch.email = payload.email;
    if (typeof payload.website === 'string') churchPatch.website = payload.website;
    if (typeof payload.currency === 'string') churchPatch.currency = payload.currency;
    if (typeof payload.currencySymbol === 'string') churchPatch.currency_symbol = payload.currencySymbol;
    if (typeof payload.timezone === 'string') churchPatch.timezone = payload.timezone;

    const ops: Promise<unknown>[] = [
      Promise.resolve(sb.from('churches').update(churchPatch).eq('id', ctx.churchId)).then(({ error }) => {
        if (error) throw new Error(error.message);
      }),
    ];
    if (payload.requireDonationVerification !== undefined) {
      ops.push(
        Promise.resolve(
          sb.from('church_settings').upsert({
            church_id: ctx.churchId,
            require_donation_verification: Boolean(payload.requireDonationVerification),
            updated_at: new Date().toISOString(),
          }),
        ).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
      );
    }
    await Promise.all(ops);

    logAuditAsync(ctx, 'UPDATED_SETTINGS', 'settings', 'Updated church configuration settings.');
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        churchSettings: {
          ...s.churchSettings,
          ...(typeof payload.churchName === 'string' && payload.churchName.trim() ? { churchName: payload.churchName.trim() } : {}),
          ...(typeof payload.tagline === 'string' ? { tagline: payload.tagline } : {}),
          ...(typeof payload.address === 'string' ? { address: payload.address } : {}),
          ...(typeof payload.phone === 'string' ? { phone: payload.phone } : {}),
          ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
          ...(typeof payload.website === 'string' ? { website: payload.website } : {}),
          ...(typeof payload.currency === 'string' ? { currency: payload.currency } : {}),
          ...(typeof payload.currencySymbol === 'string' ? { currencySymbol: payload.currencySymbol } : {}),
          ...(typeof payload.timezone === 'string' ? { timezone: payload.timezone } : {}),
          ...(payload.requireDonationVerification !== undefined
            ? { requireDonationVerification: Boolean(payload.requireDonationVerification) }
            : {}),
        },
      })),
    };
  },

  async addBranch(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('branches')
      .insert({
        church_id: ctx.churchId,
        name: String(payload.name ?? '').trim(),
        location: String(payload.location ?? '').trim(),
        pastor_name: String(payload.pastorName ?? '').trim(),
        phone: String(payload.phone ?? '').trim(),
        is_main: Boolean(payload.isMain),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'ADDED_BRANCH', 'settings', `Added church branch ${data.name}`, data.id);
    const created: ChurchBranch = {
      id: data.id,
      name: data.name,
      location: data.location || '',
      pastorName: data.pastor_name || '',
      phone: data.phone || '',
      isMain: Boolean(data.is_main),
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        churchSettings: {
          ...s.churchSettings,
          branches: [...s.churchSettings.branches, created],
        },
      })),
    };
  },

  async updateProfile(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof payload.fullName === 'string' && payload.fullName.trim()) patch.full_name = payload.fullName.trim();
    if (typeof payload.phone === 'string') patch.phone = payload.phone.trim();

    const { error } = await sb.from('profiles').update(patch).eq('id', ctx.userId);
    if (error) throw new Error(error.message);
    const nextName = typeof payload.fullName === 'string' && payload.fullName.trim() ? payload.fullName.trim() : ctx.currentUser.fullName;
    const nextPhone = typeof payload.phone === 'string' ? payload.phone.trim() : ctx.currentUser.phone;
    cachedContext = {
      ctx: {
        ...ctx,
        currentUser: { ...ctx.currentUser, fullName: nextName, phone: nextPhone },
      },
      expiresAt: Date.now() + CONTEXT_CACHE_TTL_MS,
    };
    logAuditAsync(ctx, 'UPDATED_PROFILE', 'profile', `Updated profile for ${nextName}`);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        currentUser: { ...s.currentUser, fullName: nextName, phone: nextPhone },
        users: s.users.map((u) => (u.id === ctx.userId ? { ...u, fullName: nextName, phone: nextPhone } : u)),
      })),
    };
  },

  async inviteUser(payload: Record<string, unknown>) {
    const sb = requireClient();
    const { data: sessionData } = await sb.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      throw new Error('Please sign in as an administrator before adding staff.');
    }

    const res = await fetch('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof body?.error === 'string' ? body.error : `Unable to add staff member (${res.status}).`);
    }

    cachedStore = null;
    const store = await loadSupabaseStore();
    return {
      user: body.user as AdminUser | undefined,
      invitedByEmail: Boolean(body.invitedByEmail),
      store,
    };
  },

  async updateUser(userId: string, payload: { roleCode?: UserRoleCode; isActive?: boolean; fullName?: string; phone?: string }) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data: sessionData } = await sb.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (accessToken) {
      const res = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        cachedContext = null;
        cachedStore = null;
        return { store: await loadSupabaseStore() };
      }
      const body = await res.json().catch(() => ({}));
      // Only fall back to direct RLS update when server lacks service role / returns 503
      if (res.status !== 503 && res.status !== 404) {
        throw new Error(typeof body?.error === 'string' ? body.error : 'Unable to update staff member.');
      }
    }

    // Direct Supabase RLS fallback (works when admin RLS policy is installed)
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.roleCode) updates.role_code = payload.roleCode;
    if (typeof payload.isActive === 'boolean') updates.is_active = payload.isActive;
    if (payload.fullName) updates.full_name = payload.fullName.trim();
    if (typeof payload.phone === 'string') updates.phone = payload.phone.trim() || null;

    const { error } = await sb
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .eq('church_id', ctx.churchId);
    if (error) {
      throw new Error(error.message);
    }

    cachedContext = null;
    cachedStore = null;
    return { store: await loadSupabaseStore() };
  },

  async createAttendanceSession(payload: {
    sessionName: string;
    serviceType: string;
    serviceDate: string;
    startTime?: string;
    endTime?: string;
    notes?: string;
    activateNow?: boolean;
  }) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const sessionName = payload.sessionName.trim();
    if (!sessionName) throw new Error('Session name is required.');
    const nowIso = new Date().toISOString();

    if (payload.activateNow !== false) {
      await sb
        .from('attendance_sessions')
        .update({ session_status: 'Closed', closed_at: nowIso, updated_at: nowIso })
        .eq('church_id', ctx.churchId)
        .eq('church_area', 'Main Church')
        .eq('session_status', 'Active');
    }

    const { data, error } = await sb
      .from('attendance_sessions')
      .insert({
        church_id: ctx.churchId,
        session_name: sessionName,
        church_area: 'Main Church',
        service_type: payload.serviceType || 'Sunday Service',
        service_date: payload.serviceDate || nowIso.slice(0, 10),
        start_time: payload.startTime || null,
        end_time: payload.endTime || null,
        branch_name: 'Mamprobi Circuit',
        session_status: payload.activateNow === false ? 'Closed' : 'Active',
        notes: payload.notes?.trim() || null,
        opened_by: ctx.userId,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'CREATED_ATTENDANCE_SESSION', 'attendance_session', `Opened Main Church session "${data.session_name}"`, data.id);
    const created: AttendanceSession = {
      id: data.id,
      sessionName: data.session_name,
      churchArea: 'Main Church',
      branchName: data.branch_name || 'Mamprobi Circuit',
      serviceDate: data.service_date,
      startTime: data.start_time || undefined,
      endTime: data.end_time || undefined,
      sessionStatus: data.session_status as AttendanceSession['sessionStatus'],
      notes: data.notes || undefined,
      createdAt: data.created_at,
    };
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        attendanceSessions: [
          created,
          ...s.attendanceSessions.map((sess) =>
            payload.activateNow !== false && sess.churchArea === 'Main Church' && sess.sessionStatus === 'Active'
              ? { ...sess, sessionStatus: 'Closed' as const, closedAt: nowIso }
              : sess,
          ),
        ],
      })),
    };
  },

  async closeAttendanceSession(sessionId: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('attendance_sessions')
      .update({ session_status: 'Closed', closed_at: nowIso, updated_at: nowIso })
      .eq('id', sessionId)
      .eq('church_id', ctx.churchId)
      .select('id, session_name')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'CLOSED_ATTENDANCE_SESSION', 'attendance_session', `Closed Main Church session "${data.session_name}"`, data.id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        attendanceSessions: s.attendanceSessions.map((sess) =>
          sess.id === sessionId ? { ...sess, sessionStatus: 'Closed' as const, closedAt: nowIso } : sess,
        ),
      })),
    };
  },

  async activateAttendanceSession(sessionId: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const nowIso = new Date().toISOString();
    await sb
      .from('attendance_sessions')
      .update({ session_status: 'Closed', closed_at: nowIso, updated_at: nowIso })
      .eq('church_id', ctx.churchId)
      .eq('church_area', 'Main Church')
      .eq('session_status', 'Active');

    const { data, error } = await sb
      .from('attendance_sessions')
      .update({ session_status: 'Active', closed_at: null, updated_at: nowIso })
      .eq('id', sessionId)
      .eq('church_id', ctx.churchId)
      .select('id, session_name')
      .single();
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'ACTIVATED_ATTENDANCE_SESSION', 'attendance_session', `Activated Main Church session "${data.session_name}"`, data.id);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        attendanceSessions: s.attendanceSessions.map((sess) => {
          if (sess.id === sessionId) return { ...sess, sessionStatus: 'Active' as const, closedAt: undefined };
          if (sess.churchArea === 'Main Church' && sess.sessionStatus === 'Active') {
            return { ...sess, sessionStatus: 'Closed' as const, closedAt: nowIso };
          }
          return sess;
        }),
      })),
    };
  },

  async recordManualSessionCheckIn(sessionId: string, memberId: string, status: AttendanceEntryStatus = 'Present') {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const [{ data: existing }, { data: member }] = await Promise.all([
      sb
        .from('attendance')
        .select('id, status, checked_in_at')
        .eq('service_session_id', sessionId)
        .eq('member_id', memberId)
        .maybeSingle(),
      sb
        .from('members')
        .select('id, first_name, last_name, ministry_name')
        .eq('id', memberId)
        .eq('church_id', ctx.churchId)
        .single(),
    ]);

    if (existing && existing.status === 'Present' && status === 'Present') {
      return {
        status: 'Duplicate' as const,
        originalCheckedInAt: String(existing.checked_in_at || new Date().toISOString()),
        store: cachedStore ?? (await loadSupabaseStore()),
      };
    }

    if (!member) throw new Error('Member not found.');

    const checkedInAt = new Date().toISOString();
    let entryId = existing?.id ? String(existing.id) : '';
    const deptName = member.ministry_name || 'Unassigned';
    if (existing) {
      const { error } = await sb
        .from('attendance')
        .update({ status, attendance_method: 'Manual', checked_in_at: checkedInAt, recorded_by: ctx.userId })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { data: inserted, error } = await sb
        .from('attendance')
        .insert({
          church_id: ctx.churchId,
          service_id: null,
          service_session_id: sessionId,
          member_id: memberId,
          department_name: deptName,
          attendance_method: 'Manual',
          status,
          checked_in_at: checkedInAt,
          recorded_by: ctx.userId,
        })
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      entryId = inserted.id;
    }

    logAuditAsync(
      ctx,
      'MANUAL_CHECKIN',
      'attendance',
      `Manually marked ${member.first_name} ${member.last_name} as ${status}`,
      memberId,
    );
    const entry: AttendanceEntry = {
      id: entryId,
      serviceSessionId: sessionId,
      memberId,
      departmentName: deptName,
      attendanceMethod: 'Manual',
      status,
      checkedInAt,
      recordedBy: ctx.userId,
    };
    return {
      status: 'Recorded' as const,
      originalCheckedInAt: checkedInAt,
      store: await patchCachedStore((s) => ({
        ...s,
        attendanceEntries: [
          entry,
          ...s.attendanceEntries.filter((e) => !(e.serviceSessionId === sessionId && e.memberId === memberId)),
        ],
      })),
    };
  },

  async updateAttendanceEntryStatus(entryId: string, status: AttendanceEntryStatus) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb
      .from('attendance')
      .update({ status, recorded_by: ctx.userId })
      .eq('id', entryId)
      .eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    logAuditAsync(ctx, 'UPDATED_ATTENDANCE_STATUS', 'attendance', `Updated attendance status to ${status}`, entryId);
    return {
      store: await patchCachedStore((s) => ({
        ...s,
        attendanceEntries: s.attendanceEntries.map((e) => (e.id === entryId ? { ...e, status } : e)),
      })),
    };
  },
};

export function subscribeToSupabaseRealtime(onUpdate: () => void): () => void {
  if (!supabase) return () => undefined;
  const channel = supabase
    .channel('nazareth-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ministries' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ministry_members' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'volunteers' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'donations' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pledges' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_income_records' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_expense_requests' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_journal_entries' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_funds' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budgets' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_accounts' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_movements' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_receipts' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'prayer_requests' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_sessions' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'biometric_devices' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'biometric_enrollments' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_device_events' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_role_assignments' }, onUpdate)
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
