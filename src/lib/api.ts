import type { AttendanceEntryStatus, GraceHubStore } from '../types/gracehub';
import { isSupabaseConfigured } from './supabase';
import { getSupabaseAccessToken, subscribeToSupabaseRealtime, supabaseApi } from './supabaseAdapter';

export interface BiometricKioskEventPayload {
  status: 'Recorded' | 'Duplicate' | 'Rejected';
  memberName?: string;
  avatarUrl?: string;
  departmentName?: string;
  serviceName?: string;
  checkedInAt?: string;
  originalCheckedInAt?: string;
  reason?: string;
  timestamp: string;
}

export interface BiometricStatusSummary {
  hardwareConnected: boolean;
  onlineDevicesCount: number;
  totalDevicesCount: number;
  activeSessionName: string | null;
  activeSessionId: string | null;
  message: string;
}

export interface SupabaseEnvStatus {
  clientUrlConfigured: boolean;
  clientAnonKeyConfigured: boolean;
  serverUrlConfigured: boolean;
  serverAnonKeyConfigured: boolean;
  serverServiceRoleConfigured: boolean;
}

export interface StoreResponse {
  store: GraceHubStore;
  backendMode: 'local_express_json' | 'supabase';
  supabaseConfigured: boolean;
  supabaseEnv?: SupabaseEnvStatus;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${response.status})`);
  }
  return data as T;
}

async function adminBiometricRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (isSupabaseConfigured) {
    const token = await getSupabaseAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return request<T>(url, { ...options, headers });
}

export interface RegistrationStatus {
  configured: boolean;
  accountExists: boolean;
  registrationOpen: boolean;
  message: string;
}

export const api = {
  getSupabaseStatus: () =>
    request<{ configured: boolean; env: SupabaseEnvStatus; reachable: boolean; message: string }>('/api/supabase-status'),

  getRegistrationStatus: () =>
    request<RegistrationStatus>('/api/auth/registration-status'),

  registerInitialAdmin: (payload: {
    churchName: string;
    fullName: string;
    phone?: string;
    email: string;
    password: string;
  }) =>
    request<{ created: boolean; registrationClosed: boolean }>('/api/auth/register-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStore: async (): Promise<StoreResponse> => {
    if (isSupabaseConfigured) {
      const store = await supabaseApi.getStore();
      return {
        store,
        backendMode: 'supabase',
        supabaseConfigured: true,
      };
    }
    return request<StoreResponse>('/api/store');
  },

  setupChurchWorkspace: supabaseApi.setupChurchWorkspace,

  createMember: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createMember(payload)
      : request<{ store: GraceHubStore }>('/api/members', { method: 'POST', body: JSON.stringify(payload) }),
  importMembers: (members: Record<string, unknown>[]) =>
    isSupabaseConfigured
      ? supabaseApi.importMembers(members)
      : request<{ count: number; store: GraceHubStore }>('/api/members/import', {
          method: 'POST',
          body: JSON.stringify({ members }),
        }),
  updateMember: (id: string, payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateMember(id, payload)
      : request<{ store: GraceHubStore }>(`/api/members/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMember: (id: string) =>
    isSupabaseConfigured
      ? supabaseApi.deleteMember(id)
      : request<{ store: GraceHubStore }>(`/api/members/${id}`, { method: 'DELETE' }),

  createMinistry: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createMinistry(payload)
      : request<{ store: GraceHubStore }>('/api/ministries', { method: 'POST', body: JSON.stringify(payload) }),
  updateMinistry: (id: string, payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateMinistry(id, payload)
      : request<{ store: GraceHubStore }>(`/api/ministries/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMinistry: (id: string) =>
    isSupabaseConfigured
      ? supabaseApi.deleteMinistry(id)
      : request<{ store: GraceHubStore }>(`/api/ministries/${id}`, { method: 'DELETE' }),

  createEvent: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createEvent(payload)
      : request<{ store: GraceHubStore }>('/api/events', { method: 'POST', body: JSON.stringify(payload) }),
  updateEvent: (id: string, payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateEvent(id, payload)
      : request<{ store: GraceHubStore }>(`/api/events/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteEvent: (id: string) =>
    isSupabaseConfigured
      ? supabaseApi.deleteEvent(id)
      : request<{ store: GraceHubStore }>(`/api/events/${id}`, { method: 'DELETE' }),

  createDonation: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createDonation(payload)
      : request<{ store: GraceHubStore }>('/api/donations', { method: 'POST', body: JSON.stringify(payload) }),
  verifyDonation: (id: string, status: 'Verified' | 'Rejected') =>
    isSupabaseConfigured
      ? supabaseApi.verifyDonation(id, status)
      : request<{ store: GraceHubStore }>(`/api/donations/${id}/verify`, {
          method: 'POST',
          body: JSON.stringify({ status }),
        }),

  createExpense: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createExpense(payload)
      : request<{ store: GraceHubStore }>('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),

  createPledge: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createPledge(payload)
      : request<{ store: GraceHubStore }>('/api/pledges', { method: 'POST', body: JSON.stringify(payload) }),
  recordPledgePayment: (id: string, amount: number) =>
    isSupabaseConfigured
      ? supabaseApi.recordPledgePayment(id, amount)
      : request<{ store: GraceHubStore }>(`/api/pledges/${id}/payment`, {
          method: 'POST',
          body: JSON.stringify({ amount }),
        }),

  recordAttendance: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.recordAttendance(payload)
      : request<{ store: GraceHubStore }>('/api/attendance', { method: 'POST', body: JSON.stringify(payload) }),

  createPrayerRequest: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createPrayerRequest(payload)
      : request<{ store: GraceHubStore }>('/api/prayer-requests', { method: 'POST', body: JSON.stringify(payload) }),
  updatePrayerRequest: (id: string, payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updatePrayerRequest(id, payload)
      : request<{ store: GraceHubStore }>(`/api/prayer-requests/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),

  createSermonSeries: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createSermonSeries(payload)
      : request<{ store: GraceHubStore }>('/api/sermon-series', { method: 'POST', body: JSON.stringify(payload) }),
  createSermon: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createSermon(payload)
      : request<{ store: GraceHubStore }>('/api/sermons', { method: 'POST', body: JSON.stringify(payload) }),
  updateSermon: (id: string, payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateSermon(id, payload)
      : request<{ store: GraceHubStore }>(`/api/sermons/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  createVolunteer: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createVolunteer(payload)
      : request<{ store: GraceHubStore }>('/api/volunteers', { method: 'POST', body: JSON.stringify(payload) }),
  createAssignment: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.createAssignment(payload)
      : request<{ store: GraceHubStore }>('/api/volunteer-assignments', { method: 'POST', body: JSON.stringify(payload) }),

  markAllNotificationsRead: () =>
    isSupabaseConfigured
      ? supabaseApi.markAllNotificationsRead()
      : request<{ store: GraceHubStore }>('/api/notifications/mark-all-read', { method: 'POST' }),
  markNotificationRead: (id: string) =>
    isSupabaseConfigured
      ? supabaseApi.markNotificationRead(id)
      : request<{ store: GraceHubStore }>(`/api/notifications/${id}/read`, { method: 'POST' }),

  updateSettings: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateSettings(payload)
      : request<{ store: GraceHubStore }>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  addBranch: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.addBranch(payload)
      : request<{ store: GraceHubStore }>('/api/settings/branches', { method: 'POST', body: JSON.stringify(payload) }),
  updateProfile: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.updateProfile(payload)
      : request<{ store: GraceHubStore }>('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  inviteUser: (payload: Record<string, unknown>) =>
    isSupabaseConfigured
      ? supabaseApi.inviteUser(payload)
      : request<{ store: GraceHubStore; invitedByEmail?: boolean }>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (userId: string, payload: { roleCode?: import('../types/gracehub').UserRoleCode; isActive?: boolean; fullName?: string; phone?: string }) =>
    isSupabaseConfigured
      ? supabaseApi.updateUser(userId, payload)
      : request<{ store: GraceHubStore }>(`/api/users/${encodeURIComponent(userId)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // --- Biometric Attendance & Sessions ---
  createAttendanceSession: (payload: {
    sessionName: string;
    serviceType: string;
    serviceDate: string;
    startTime?: string;
    endTime?: string;
    notes?: string;
    activateNow?: boolean;
  }) =>
    isSupabaseConfigured
      ? supabaseApi.createAttendanceSession(payload)
      : request<{ store: GraceHubStore }>('/api/attendance-sessions', { method: 'POST', body: JSON.stringify(payload) }),

  closeAttendanceSession: (sessionId: string) =>
    isSupabaseConfigured
      ? supabaseApi.closeAttendanceSession(sessionId)
      : request<{ store: GraceHubStore }>(`/api/attendance-sessions/${sessionId}/close`, { method: 'POST' }),

  activateAttendanceSession: (sessionId: string) =>
    isSupabaseConfigured
      ? supabaseApi.activateAttendanceSession(sessionId)
      : request<{ store: GraceHubStore }>(`/api/attendance-sessions/${sessionId}/activate`, { method: 'POST' }),

  recordManualSessionCheckIn: (sessionId: string, memberId: string, status: AttendanceEntryStatus = 'Present') =>
    isSupabaseConfigured
      ? supabaseApi.recordManualSessionCheckIn(sessionId, memberId, status)
      : request<{ status: 'Recorded' | 'Duplicate'; originalCheckedInAt: string; store: GraceHubStore }>(
          `/api/attendance-sessions/${sessionId}/checkin`,
          { method: 'POST', body: JSON.stringify({ memberId, status }) },
        ),

  updateAttendanceEntryStatus: (entryId: string, status: AttendanceEntryStatus) =>
    isSupabaseConfigured
      ? supabaseApi.updateAttendanceEntryStatus(entryId, status)
      : request<{ store: GraceHubStore }>(`/api/attendance-entries/${entryId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),

  getBiometricStatus: () => request<BiometricStatusSummary>('/api/biometric/status'),

  getKioskFeed: () =>
    request<{ latestEvent: BiometricKioskEventPayload | null; hardwareConnected: boolean }>('/api/biometric/kiosk-feed'),

  registerBiometricDevice: (payload: {
    deviceName: string;
    deviceModel: string;
    serialNumber: string;
    location: string;
    protocol: 'HTTP_PUSH' | 'LOCAL_BRIDGE' | 'SDK_WEBHOOK';
    endpointUrl?: string;
  }) =>
    adminBiometricRequest<{
      deviceId: string;
      serialNumber: string;
      oneTimeApiKey: string;
      message: string;
    }>('/api/biometric/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeBiometricDevice: (deviceId: string) =>
    adminBiometricRequest<{ disabled: boolean }>(`/api/biometric/devices/${deviceId}/revoke`, {
      method: 'POST',
    }),

  initiateBiometricEnrollment: (payload: {
    memberId: string;
    deviceId: string;
    fingerLabel: string;
    consentGiven: boolean;
  }) =>
    adminBiometricRequest<{
      status: 'Pending';
      deviceUserId: string;
      message: string;
    }>('/api/biometric/enrollments/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeBiometricEnrollment: (memberId: string) =>
    adminBiometricRequest<{ status: 'Disabled' }>(`/api/biometric/enrollments/${memberId}/revoke`, {
      method: 'POST',
    }),
};

export function subscribeToRealtime(
  onUpdate: () => void,
  onKioskEvent?: (payload: BiometricKioskEventPayload) => void,
): () => void {
  const cleanups: Array<() => void> = [];
  if (isSupabaseConfigured) {
    cleanups.push(subscribeToSupabaseRealtime(onUpdate));
  }
  const source = new EventSource('/api/stream');
  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data?.type === 'biometric_checkin') {
        if (onKioskEvent && data.payload) {
          onKioskEvent(data.payload as BiometricKioskEventPayload);
        }
        onUpdate();
      } else if (!isSupabaseConfigured && data?.type && data.type !== 'connected') {
        onUpdate();
      }
    } catch {
      // Ignore malformed SSE ping
    }
  };
  cleanups.push(() => source.close());
  return () => {
    for (const fn of cleanups) fn();
  };
}
