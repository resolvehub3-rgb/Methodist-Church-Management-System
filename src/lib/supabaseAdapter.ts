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

async function getWorkspaceContext(): Promise<WorkspaceContext> {
  const sb = requireClient();
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) {
    throw new Error('You must be signed in to access church data.');
  }
  const user = userData.user;

  const { data: profile, error: profError } = await sb
    .from('profiles')
    .select('id, church_id, full_name, email, phone, role_code, avatar_url, is_active, updated_at')
    .eq('id', user.id)
    .maybeSingle();

  if (profError) throw new Error(profError.message);
  if (!profile || !profile.church_id) {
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

  return {
    userId: user.id,
    churchId: profile.church_id,
    currentUser,
  };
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

async function logAudit(
  ctx: WorkspaceContext,
  action: string,
  entityType: string,
  details: string,
  entityId?: string,
): Promise<void> {
  const sb = requireClient();
  await sb.from('audit_logs').insert({
    church_id: ctx.churchId,
    actor_id: ctx.userId,
    actor_name: ctx.currentUser.fullName,
    actor_role: ctx.currentUser.roleLabel,
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    details: { message: details },
  });
}

async function pushNotification(
  ctx: WorkspaceContext,
  title: string,
  message: string,
  type: NotificationItem['type'],
): Promise<void> {
  const sb = requireClient();
  await sb.from('notifications').insert({
    church_id: ctx.churchId,
    title,
    message,
    type,
    is_read: false,
  });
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

  const donations: Donation[] = (donationsRes.data ?? []).map((d) => ({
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

  const expenses: Expense[] = (expensesRes.data ?? []).map((e) => ({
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

  return {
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
      .select('id, first_name, last_name, branch_name, ministry_name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'REGISTERED_MEMBER', 'member', `Registered ${data.first_name} ${data.last_name}`, data.id);
    await pushNotification(ctx, 'New member registered', `${data.first_name} ${data.last_name} joined ${data.branch_name} · ${data.ministry_name}.`, 'member');
    return { store: await loadSupabaseStore() };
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
    const { data, error } = await sb.from('members').insert(inserts).select('id');
    if (error) throw new Error(error.message);
    const count = data?.length ?? 0;
    if (count > 0) {
      await logAudit(ctx, 'IMPORTED_MEMBERS', 'member', `Imported ${count} member records from CSV.`);
      await pushNotification(ctx, 'Members imported', `${count} member records were added.`, 'member');
    }
    return { count, store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'UPDATED_MEMBER', 'member', `Updated member ${id}`, id);
    return { store: await loadSupabaseStore() };
  },

  async deleteMember(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('members').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'DELETED_MEMBER', 'member', `Removed member ${id}`, id);
    return { store: await loadSupabaseStore() };
  },

  async createMinistry(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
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
      .select('id, name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'CREATED_MINISTRY', 'ministry', `Created ministry ${data.name}`, data.id);
    return { store: await loadSupabaseStore() };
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

    if (Object.keys(patch).length > 1) {
      const { error } = await sb.from('ministries').update(patch).eq('id', id).eq('church_id', ctx.churchId);
      if (error) throw new Error(error.message);
    }
    if (Array.isArray(payload.memberIds)) {
      await sb.from('ministry_members').delete().eq('ministry_id', id);
      if (payload.memberIds.length > 0) {
        const rows = payload.memberIds.map((memberId) => ({ ministry_id: id, member_id: String(memberId) }));
        const { error: relErr } = await sb.from('ministry_members').insert(rows);
        if (relErr) throw new Error(relErr.message);
      }
    }
    await logAudit(ctx, 'UPDATED_MINISTRY', 'ministry', `Updated ministry ${id}`, id);
    return { store: await loadSupabaseStore() };
  },

  async deleteMinistry(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('ministries').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'DELETED_MINISTRY', 'ministry', `Removed ministry ${id}`, id);
    return { store: await loadSupabaseStore() };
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
    let data: { id: string; title: string; event_date: string; location: string } | null = null;
    let error: { code?: string; message: string } | null = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const res = await sb
        .from('events')
        .insert(row)
        .select('id, title, event_date, location')
        .single();
      data = res.data;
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
    await logAudit(ctx, 'CREATED_EVENT', 'event', `Scheduled ${data.title} on ${data.event_date}`, data.id);
    await pushNotification(ctx, 'New event scheduled', `${data.title} · ${data.event_date} at ${data.location}.`, 'event');
    return { store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'UPDATED_EVENT', 'event', `Updated event ${id}`, id);
    return { store: await loadSupabaseStore() };
  },

  async deleteEvent(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('events').delete().eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'DELETED_EVENT', 'event', `Deleted event ${id}`, id);
    return { store: await loadSupabaseStore() };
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
      .select('id, donor_name, amount, payment_method, category, reference_no')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'RECORDED_DONATION', 'donation', `Recorded Pending ${data.category} from ${data.donor_name} (${data.reference_no})`, data.id);
    await pushNotification(ctx, 'Pending donation awaiting verification', `${data.donor_name} submitted GH₵ ${Number(data.amount).toLocaleString()} via ${data.payment_method}.`, 'donation');
    return { store: await loadSupabaseStore() };
  },

  async verifyDonation(id: string, status: 'Verified' | 'Rejected') {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data, error } = await sb
      .from('donations')
      .update({
        verification_status: status,
        verified_by: ctx.userId,
        verified_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('church_id', ctx.churchId)
      .select('id, reference_no, donor_name, amount')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, status === 'Verified' ? 'VERIFIED_DONATION' : 'REJECTED_DONATION', 'donation', `${status} ${data.reference_no} from ${data.donor_name}`, data.id);
    await pushNotification(ctx, `Donation ${status.toLowerCase()}`, `${data.reference_no} (${data.donor_name}) marked as ${status}.`, 'donation');
    return { store: await loadSupabaseStore() };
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
      .select('id, title, amount')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'RECORDED_EXPENSE', 'expense', `Recorded expense "${data.title}"`, data.id);
    return { store: await loadSupabaseStore() };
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
      .select('id, donor_name, project_name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'RECORDED_PLEDGE', 'pledge', `${data.donor_name} pledged to ${data.project_name}`, data.id);
    return { store: await loadSupabaseStore() };
  },

  async recordPledgePayment(id: string, amount: number) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data: existing, error: readErr } = await sb
      .from('pledges')
      .select('pledged_amount, paid_amount, project_name')
      .eq('id', id)
      .eq('church_id', ctx.churchId)
      .single();
    if (readErr) throw new Error(readErr.message);
    const nextPaid = Math.min(Number(existing.pledged_amount), Number(existing.paid_amount) + amount);
    const status = nextPaid >= Number(existing.pledged_amount) ? 'Fulfilled' : 'Active';
    const { error } = await sb
      .from('pledges')
      .update({ paid_amount: nextPaid, status })
      .eq('id', id)
      .eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'PLEDGE_PAYMENT', 'pledge', `Logged GH₵ ${amount.toLocaleString()} payment on ${existing.project_name}`, id);
    return { store: await loadSupabaseStore() };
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
      .select('id, name')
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
    await logAudit(ctx, 'RECORDED_ATTENDANCE', 'attendance', `Recorded attendance for ${service.name} (${presentIds.length} present)`, service.id);
    return { store: await loadSupabaseStore() };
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
      .select('id, title, requester_name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'SUBMITTED_PRAYER', 'prayer_request', `Logged prayer request: ${data.title}`, data.id);
    await pushNotification(ctx, 'New prayer request received', isConfidential ? 'Confidential pastoral prayer request submitted.' : `${data.requester_name}: ${data.title}`, 'prayer');
    return { store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'UPDATED_PRAYER', 'prayer_request', `Updated prayer request ${id}`, id);
    return { store: await loadSupabaseStore() };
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
      .select('id, title')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'CREATED_SERMON_SERIES', 'sermon_series', `Created sermon series "${data.title}"`, data.id);
    return { store: await loadSupabaseStore() };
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
      .select('id, title')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'CREATED_SERMON', 'sermon', `Added sermon "${data.title}"`, data.id);
    return { store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'UPDATED_SERMON', 'sermon', `Updated sermon ${id}`, id);
    return { store: await loadSupabaseStore() };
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
        ministry_name: String(payload.ministry ?? 'General Service').trim(),
        skills: String(payload.skills ?? '').trim(),
        availability: String(payload.availability ?? 'Sundays').trim(),
        status: payload.status || 'Active',
      })
      .select('id, full_name, ministry_name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'REGISTERED_VOLUNTEER', 'volunteer', `Registered volunteer ${data.full_name}`, data.id);
    return { store: await loadSupabaseStore() };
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
      .select('id, duty')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'ASSIGNED_VOLUNTEER', 'volunteer_assignment', `Assigned duty "${data.duty}"`, data.id);
    return { store: await loadSupabaseStore() };
  },

  async markAllNotificationsRead() {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('notifications').update({ is_read: true }).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    return { store: await loadSupabaseStore() };
  },

  async markNotificationRead(id: string) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { error } = await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('church_id', ctx.churchId);
    if (error) throw new Error(error.message);
    return { store: await loadSupabaseStore() };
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

    const { error: cErr } = await sb.from('churches').update(churchPatch).eq('id', ctx.churchId);
    if (cErr) throw new Error(cErr.message);

    if (payload.requireDonationVerification !== undefined) {
      const { error: sErr } = await sb
        .from('church_settings')
        .upsert({
          church_id: ctx.churchId,
          require_donation_verification: Boolean(payload.requireDonationVerification),
          updated_at: new Date().toISOString(),
        });
      if (sErr) throw new Error(sErr.message);
    }

    await logAudit(ctx, 'UPDATED_SETTINGS', 'settings', 'Updated church configuration settings.');
    return { store: await loadSupabaseStore() };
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
      .select('id, name')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'ADDED_BRANCH', 'settings', `Added church branch ${data.name}`, data.id);
    return { store: await loadSupabaseStore() };
  },

  async updateProfile(payload: Record<string, unknown>) {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof payload.fullName === 'string' && payload.fullName.trim()) patch.full_name = payload.fullName.trim();
    if (typeof payload.phone === 'string') patch.phone = payload.phone.trim();

    const { error } = await sb.from('profiles').update(patch).eq('id', ctx.userId);
    if (error) throw new Error(error.message);
    await logAudit(ctx, 'UPDATED_PROFILE', 'profile', `Updated profile for ${ctx.currentUser.fullName}`);
    return { store: await loadSupabaseStore() };
  },

  async inviteUser(_payload: Record<string, unknown>) {
    throw new Error('Public account creation is permanently locked. To add staff, create them directly inside Supabase Dashboard → Authentication → Users.');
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

    if (payload.activateNow !== false) {
      await sb
        .from('attendance_sessions')
        .update({ session_status: 'Closed', closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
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
        service_date: payload.serviceDate || new Date().toISOString().slice(0, 10),
        start_time: payload.startTime || null,
        end_time: payload.endTime || null,
        branch_name: 'Mamprobi Circuit',
        session_status: payload.activateNow === false ? 'Closed' : 'Active',
        notes: payload.notes?.trim() || null,
        opened_by: ctx.userId,
      })
      .select('id, session_name')
      .single();

    if (error) throw new Error(error.message);
    await logAudit(ctx, 'CREATED_ATTENDANCE_SESSION', 'attendance_session', `Opened Main Church session "${data.session_name}"`, data.id);
    return { store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'CLOSED_ATTENDANCE_SESSION', 'attendance_session', `Closed Main Church session "${data.session_name}"`, data.id);
    return { store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'ACTIVATED_ATTENDANCE_SESSION', 'attendance_session', `Activated Main Church session "${data.session_name}"`, data.id);
    return { store: await loadSupabaseStore() };
  },

  async recordManualSessionCheckIn(sessionId: string, memberId: string, status: AttendanceEntryStatus = 'Present') {
    const sb = requireClient();
    const ctx = await getWorkspaceContext();
    const { data: existing } = await sb
      .from('attendance')
      .select('id, status, checked_in_at')
      .eq('service_session_id', sessionId)
      .eq('member_id', memberId)
      .maybeSingle();

    if (existing && existing.status === 'Present' && status === 'Present') {
      return {
        status: 'Duplicate' as const,
        originalCheckedInAt: String(existing.checked_in_at || new Date().toISOString()),
        store: await loadSupabaseStore(),
      };
    }

    const { data: member } = await sb
      .from('members')
      .select('id, first_name, last_name, ministry_name')
      .eq('id', memberId)
      .eq('church_id', ctx.churchId)
      .single();

    if (!member) throw new Error('Member not found.');

    const checkedInAt = new Date().toISOString();
    if (existing) {
      const { error } = await sb
        .from('attendance')
        .update({ status, attendance_method: 'Manual', checked_in_at: checkedInAt, recorded_by: ctx.userId })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await sb.from('attendance').insert({
        church_id: ctx.churchId,
        service_id: null,
        service_session_id: sessionId,
        member_id: memberId,
        department_name: member.ministry_name || 'Unassigned',
        attendance_method: 'Manual',
        status,
        checked_in_at: checkedInAt,
        recorded_by: ctx.userId,
      });
      if (error) throw new Error(error.message);
    }

    await logAudit(
      ctx,
      'MANUAL_CHECKIN',
      'attendance',
      `Manually marked ${member.first_name} ${member.last_name} as ${status}`,
      memberId,
    );
    return { status: 'Recorded' as const, originalCheckedInAt: checkedInAt, store: await loadSupabaseStore() };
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
    await logAudit(ctx, 'UPDATED_ATTENDANCE_STATUS', 'attendance', `Updated attendance status to ${status}`, entryId);
    return { store: await loadSupabaseStore() };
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'prayer_requests' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_sessions' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'biometric_devices' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'biometric_enrollments' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_device_events' }, onUpdate)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, onUpdate)
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
