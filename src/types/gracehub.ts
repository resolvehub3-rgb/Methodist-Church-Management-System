export type NavSection =
  | 'dashboard'
  | 'members'
  | 'ministries'
  | 'events'
  | 'donations'
  | 'sermons'
  | 'attendance'
  | 'prayer-requests'
  | 'reports'
  | 'volunteers'
  | 'intelligence'
  | 'settings';

export type MemberStatus = 'Active' | 'Inactive' | 'New' | 'Transferred' | 'Archived';
export type Gender = 'Male' | 'Female' | 'Other';

export type UserRoleCode =
  | 'super_admin'
  | 'church_admin'
  | 'pastor'
  | 'finance_officer'
  | 'finance_manager'
  | 'accountant'
  | 'cashier'
  | 'treasurer'
  | 'auditor'
  | 'ministry_leader'
  | 'attendance_officer'
  | 'volunteer_coordinator';

export type DonationCategory =
  | 'Tithes'
  | 'Offerings'
  | 'Special Projects'
  | 'General Donations'
  | 'Building Fund'
  | 'Missions'
  | 'Fundraising'
  | 'Other Contributions';

export type PaymentMethod =
  | 'Mobile Money'
  | 'Bank Transfer'
  | 'Cash'
  | 'Cheque'
  | 'Card'
  | 'Other';

export type VerificationStatus = 'Pending' | 'Verified' | 'Rejected';

export type EventCategory =
  | 'Weekly'
  | 'Youth'
  | 'Outreach'
  | 'Prayer'
  | 'Bible Study'
  | 'Conference'
  | 'Ministry';

export type EventStatus = 'Scheduled' | 'Ongoing' | 'Completed' | 'Cancelled';

export type PrayerStatus = 'New' | 'Under Prayer' | 'In Progress' | 'Answered' | 'Archived';

export type SermonStatus = 'Draft' | 'Published' | 'Archived';

export interface Member {
  id: string;
  firstName: string;
  lastName: string;
  gender: Gender;
  dateOfBirth?: string;
  phone: string;
  email: string;
  address?: string;
  occupation?: string;
  emergencyContact?: string;
  dateJoined: string; // YYYY-MM-DD
  ministry: string;
  branch: string;
  status: MemberStatus;
  avatarUrl?: string;
  notes?: string;
  biometricConsent?: boolean;
  biometricConsentedAt?: string;
  biometricStatus?: BiometricEnrollmentStatus;
  biometricDeviceUserId?: string;
  biometricEnrolledAt?: string;
  createdAt: string;
}

export type BiometricEnrollmentStatus = 'Not Enrolled' | 'Pending' | 'Enrolled' | 'Failed' | 'Disabled';
export type DeviceConnectionStatus = 'Online' | 'Offline' | 'Disabled';
export type AttendanceSessionStatus = 'Active' | 'Closed';
export type AttendanceMethod = 'Biometric' | 'Manual';
export type AttendanceEntryStatus = 'Present' | 'Absent' | 'Excused';
export type DeviceEventProcessingStatus = 'Recorded' | 'Duplicate' | 'Rejected' | 'Queued' | 'Error';

export interface BiometricDevice {
  id: string;
  deviceName: string;
  deviceModel: string;
  serialNumber: string;
  location: string;
  protocol: 'HTTP Push / Local Bridge' | 'ADMS / Cloud Push' | 'Vendor SDK Webhook';
  endpointUrl?: string;
  connectionStatus: DeviceConnectionStatus;
  lastSeenAt?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface BiometricEnrollment {
  id: string;
  memberId: string;
  deviceId?: string;
  deviceUserId: string;
  enrollmentStatus: BiometricEnrollmentStatus;
  consentGiven?: boolean;
  consentRecordedAt?: string;
  fingerLabel: string;
  enrolledAt?: string;
  enrolledBy?: string;
  revokedAt?: string;
  lastError?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface AttendanceSession {
  id: string;
  sessionName: string;
  churchArea: 'Main Church';
  serviceType?: string;
  branchName: string;
  serviceDate: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  sessionStatus: AttendanceSessionStatus;
  notes?: string;
  openedBy?: string;
  closedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AttendanceEntry {
  id: string;
  serviceSessionId: string;
  memberId: string;
  departmentName: string;
  attendanceMethod: AttendanceMethod;
  status: AttendanceEntryStatus;
  deviceId?: string;
  deviceEventId?: string;
  checkedInAt: string;
  recordedBy?: string;
}

export interface AttendanceDeviceEvent {
  id: string;
  deviceEventId: string;
  deviceId?: string;
  deviceUserId?: string;
  memberId?: string;
  serviceSessionId?: string;
  eventTimestamp: string;
  receivedAt: string;
  processingStatus: DeviceEventProcessingStatus;
  rejectionReason?: string;
  syncBatchId?: string;
}

export interface Ministry {
  id: string;
  name: string;
  description: string;
  leaderName: string;
  meetingSchedule: string;
  location: string;
  status: 'Active' | 'Archived';
  accentColor: 'purple' | 'gold';
  memberIds: string[];
  activities: string[];
  createdAt: string;
}

export interface ChurchEvent {
  id: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  startTime: string; // e.g., 9:00 AM
  endTime: string; // e.g., 11:00 AM
  location: string;
  category: EventCategory;
  status: EventStatus;
  ministry?: string;
  isRecurring: boolean;
  recurrenceRule?: 'Weekly' | 'Biweekly' | 'Monthly';
  colorScheme: 'purple' | 'gold';
  attendeesCount: number;
  createdAt: string;
}

export interface Donation {
  id: string;
  memberId?: string;
  donorName: string;
  category: DonationCategory;
  paymentMethod: PaymentMethod;
  amount: number;
  currency: string;
  referenceNo: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  verificationStatus: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  notes?: string;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod: PaymentMethod;
  date: string;
  referenceNo: string;
  approvedBy: string;
  notes?: string;
  createdAt: string;
}

export interface Pledge {
  id: string;
  memberId?: string;
  donorName: string;
  projectName: string;
  pledgedAmount: number;
  paidAmount: number;
  dueDate: string;
  status: 'Active' | 'Fulfilled' | 'Overdue';
  createdAt: string;
}

export interface ServiceAttendanceRecord {
  id: string;
  serviceName: string;
  serviceType: 'Sunday Service' | 'Midweek Service' | 'Prayer Night' | 'Youth Service' | 'Special Service';
  date: string; // YYYY-MM-DD
  branch: string;
  presentMemberIds: string[];
  absentMemberIds: string[];
  visitorsCount: number;
  firstTimersCount: number;
  newMembersCount: number;
  totalRegisteredSnapshot: number;
  notes?: string;
  createdAt: string;
}

export interface PrayerRequest {
  id: string;
  memberId?: string;
  requesterName: string;
  category: 'Healing' | 'Family' | 'Guidance' | 'Financial' | 'Thanksgiving' | 'Salvation' | 'General';
  title: string;
  requestText: string;
  status: PrayerStatus;
  isConfidential: boolean;
  assignedTo: string;
  internalNotes: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

export interface SermonSeries {
  id: string;
  title: string;
  theme: string;
  scriptureFocus: string;
  startDate: string;
  endDate: string;
  description: string;
}

export interface Sermon {
  id: string;
  seriesId?: string;
  title: string;
  preacher: string;
  bibleReference: string;
  date: string;
  summary: string;
  notes: string;
  audioUrl?: string;
  videoUrl?: string;
  status: SermonStatus;
  durationMinutes: number;
  createdAt: string;
}

export interface Volunteer {
  id: string;
  memberId?: string;
  fullName: string;
  phone: string;
  email: string;
  ministry: string;
  skills: string;
  availability: string;
  status: 'Active' | 'On Leave' | 'Inactive';
  dutiesCompleted: number;
  createdAt: string;
}

export interface VolunteerAssignment {
  id: string;
  volunteerId: string;
  duty: string;
  dutyDate: string;
  eventTitle: string;
  status: 'Assigned' | 'Confirmed' | 'Completed';
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'member' | 'donation' | 'event' | 'prayer' | 'system';
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface ChurchBranch {
  id: string;
  name: string;
  location: string;
  pastorName: string;
  phone: string;
  isMain: boolean;
}

export interface ChurchSettings {
  churchName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  notificationsEnabled: boolean;
  emailAlerts: boolean;
  smsAlerts: boolean;
  autoReceiptGeneration: boolean;
  requireDonationVerification: boolean;
  backupFrequency: 'daily' | 'weekly' | 'monthly';
  branches: ChurchBranch[];
}

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roleCode: UserRoleCode;
  roleLabel: string;
  branch: string;
  avatarUrl?: string;
  isActive: boolean;
  lastActive: string;
}

export interface GraceHubStore {
  churchSettings: ChurchSettings;
  currentUser: AdminUser;
  users: AdminUser[];
  members: Member[];
  ministries: Ministry[];
  events: ChurchEvent[];
  donations: Donation[];
  expenses: Expense[];
  pledges: Pledge[];
  attendance: ServiceAttendanceRecord[];
  biometricDevices: BiometricDevice[];
  biometricEnrollments: BiometricEnrollment[];
  attendanceSessions: AttendanceSession[];
  attendanceEntries: AttendanceEntry[];
  attendanceDeviceEvents: AttendanceDeviceEvent[];
  prayerRequests: PrayerRequest[];
  sermonSeries: SermonSeries[];
  sermons: Sermon[];
  volunteers: Volunteer[];
  volunteerAssignments: VolunteerAssignment[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
}

export const ROLE_LABELS: Record<UserRoleCode, string> = {
  super_admin: 'Super Administrator',
  church_admin: 'Church Admin',
  pastor: 'Pastor',
  finance_officer: 'Finance Officer',
  finance_manager: 'Finance Manager',
  accountant: 'Accountant',
  cashier: 'Cashier',
  treasurer: 'Treasurer',
  auditor: 'Auditor',
  ministry_leader: 'Ministry Leader',
  attendance_officer: 'Attendance Officer',
  volunteer_coordinator: 'Volunteer Coordinator',
};

export const ROLE_PERMISSIONS: Record<UserRoleCode, string[]> = {
  super_admin: ['all'],
  church_admin: ['members', 'ministries', 'events', 'donations', 'sermons', 'attendance', 'prayer', 'reports', 'volunteers', 'settings'],
  pastor: ['members', 'ministries', 'events', 'sermons', 'attendance', 'prayer_confidential', 'reports'],
  finance_officer: ['donations', 'donations_verify', 'expenses', 'pledges', 'reports'],
  finance_manager: ['finance', 'donations', 'expenses', 'budgets', 'approvals', 'reports'],
  accountant: ['finance', 'ledger', 'journals', 'reconciliation', 'reports'],
  cashier: ['finance', 'income', 'receipts'],
  treasurer: ['finance', 'banking', 'approvals', 'payments', 'reports'],
  auditor: ['finance_read', 'ledger_read', 'audit_read', 'reports'],
  ministry_leader: ['members_read', 'ministries', 'events', 'volunteers'],
  attendance_officer: ['members_read', 'attendance', 'reports'],
  volunteer_coordinator: ['volunteers', 'events', 'ministries'],
};

export const DONATION_CATEGORIES: DonationCategory[] = [
  'Tithes',
  'Offerings',
  'Special Projects',
  'General Donations',
  'Building Fund',
  'Missions',
  'Fundraising',
  'Other Contributions',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Mobile Money',
  'Bank Transfer',
  'Cash',
  'Cheque',
  'Card',
  'Other',
];

export const EXPENSE_CATEGORIES: string[] = [
  'Utilities',
  'Electricity',
  'Water',
  'Internet & Phone',
  'Fuel & Generator',
  'Rent & Property',
  'Building Maintenance & Repairs',
  'Salaries & Allowances',
  'Pastoral Support',
  'Sound, Media & Equipment',
  'Sanitation & Cleaning',
  'Office Supplies & Printing',
  'Ministry & Department Support',
  'Welfare & Benevolence',
  'Missions & Outreach',
  'Events & Programs',
  'Transport & Logistics',
  'Music & Choir',
  'Security',
  'Insurance & Legal',
  'Bank Charges & Fees',
  'Refreshments & Hospitality',
  'Furniture & Fixtures',
  'Other',
];

export function hasPermission(role: UserRoleCode, perm: string): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes('all') || perms.includes(perm);
}
