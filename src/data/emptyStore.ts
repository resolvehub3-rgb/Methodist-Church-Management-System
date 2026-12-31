import type { GraceHubStore } from '../types/gracehub';

/**
 * Clean empty GraceHub store with zero fake users or sample records.
 * Used for unconfigured local startup and initial state before real data
 * is loaded from Supabase or entered by an authenticated administrator.
 */
export function createEmptyStore(): GraceHubStore {
  return {
    churchSettings: {
      churchName: '',
      tagline: 'Empowering Churches Through Technology',
      address: '',
      phone: '',
      email: '',
      website: '',
      currency: 'GHS',
      currencySymbol: 'GH₵',
      timezone: 'Africa/Accra',
      notificationsEnabled: true,
      emailAlerts: true,
      smsAlerts: false,
      autoReceiptGeneration: true,
      requireDonationVerification: false,
      backupFrequency: 'daily',
      branches: [],
    },
    currentUser: {
      id: '',
      fullName: '',
      email: '',
      phone: '',
      roleCode: 'church_admin',
      roleLabel: 'Administrator',
      branch: '',
      isActive: true,
      lastActive: '',
    },
    users: [],
    members: [],
    ministries: [],
    events: [],
    donations: [],
    expenses: [],
    pledges: [],
    attendance: [],
    biometricDevices: [],
    biometricEnrollments: [],
    attendanceSessions: [],
    attendanceEntries: [],
    attendanceDeviceEvents: [],
    prayerRequests: [],
    sermonSeries: [],
    sermons: [],
    volunteers: [],
    volunteerAssignments: [],
    notifications: [],
    auditLogs: [],
  };
}
