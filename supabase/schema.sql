-- ============================================================================
-- Nazareth — Church Management System
-- Relational PostgreSQL Schema for Supabase (with Complete RLS Policies)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Churches & Branches
CREATE TABLE IF NOT EXISTS churches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  tagline TEXT DEFAULT 'Empowering Churches Through Technology',
  logo_url TEXT,
  address TEXT,
  phone TEXT,
  email TEXT,
  website TEXT,
  currency TEXT NOT NULL DEFAULT 'GHS',
  currency_symbol TEXT NOT NULL DEFAULT 'GH₵',
  timezone TEXT NOT NULL DEFAULT 'Africa/Accra',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS church_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  email_alerts BOOLEAN NOT NULL DEFAULT true,
  sms_alerts BOOLEAN NOT NULL DEFAULT false,
  auto_receipt_generation BOOLEAN NOT NULL DEFAULT true,
  require_donation_verification BOOLEAN NOT NULL DEFAULT false,
  backup_frequency TEXT NOT NULL DEFAULT 'daily',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id)
);

CREATE TABLE IF NOT EXISTS branches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location TEXT,
  pastor_name TEXT,
  phone TEXT,
  is_main BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. System Roles, Permissions & Profiles
CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT
);

-- Seed system role lookup codes (metadata only, no fake users)
INSERT INTO user_roles (code, name, description) VALUES
  ('super_admin', 'Super Administrator', 'Full system access across all church modules and settings'),
  ('church_admin', 'Church Admin', 'Full church administration access'),
  ('pastor', 'Pastor', 'Pastoral oversight including confidential prayer requests'),
  ('finance_officer', 'Finance Officer', 'Donations, verification, pledges, expenses, and reports'),
  ('ministry_leader', 'Ministry Leader', 'Ministry rosters, events, and volunteers'),
  ('attendance_officer', 'Attendance Officer', 'Service attendance and reporting'),
  ('volunteer_coordinator', 'Volunteer Coordinator', 'Volunteers, duty rosters, and events')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS role_permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  role_id UUID NOT NULL REFERENCES user_roles(id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  UNIQUE(role_id, permission)
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  church_id UUID REFERENCES churches(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role_code TEXT NOT NULL DEFAULT 'church_admin' REFERENCES user_roles(code),
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Members
CREATE TABLE IF NOT EXISTS members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  gender TEXT CHECK (gender IN ('Male', 'Female', 'Other')),
  date_of_birth DATE,
  phone TEXT NOT NULL,
  email TEXT,
  residential_address TEXT,
  occupation TEXT,
  emergency_contact TEXT,
  ministry_name TEXT,
  branch_name TEXT NOT NULL DEFAULT 'Mamprobi Circuit',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'New', 'Transferred', 'Archived')),
  date_joined DATE NOT NULL DEFAULT CURRENT_DATE,
  avatar_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Ministries
CREATE TABLE IF NOT EXISTS ministries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  leader_name TEXT,
  meeting_schedule TEXT,
  location TEXT,
  accent_color TEXT NOT NULL DEFAULT 'purple' CHECK (accent_color IN ('purple', 'gold')),
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ministry_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ministry_id UUID NOT NULL REFERENCES ministries(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'Member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(ministry_id, member_id)
);

-- 5. Events & Registrations
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  ministry_id UUID REFERENCES ministries(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  event_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Ongoing', 'Completed', 'Cancelled')),
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  recurrence_rule TEXT,
  color_scheme TEXT NOT NULL DEFAULT 'purple' CHECK (color_scheme IN ('purple', 'gold')),
  attendees_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Scheduled',
  ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_rule TEXT,
  ADD COLUMN IF NOT EXISTS color_scheme TEXT NOT NULL DEFAULT 'purple',
  ADD COLUMN IF NOT EXISTS attendees_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS event_registrations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  guest_name TEXT,
  status TEXT NOT NULL DEFAULT 'Registered',
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Services & Attendance
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  branch_name TEXT NOT NULL DEFAULT 'Mamprobi Circuit',
  name TEXT NOT NULL,
  service_date DATE NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'Sunday Service',
  expected_members INT NOT NULL DEFAULT 0,
  visitors_count INT NOT NULL DEFAULT 0,
  first_timers_count INT NOT NULL DEFAULT 0,
  new_members_count INT NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Visitor', 'First-Timer')),
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT
);

-- 7. Finances: Categories, Donations, Pledges, Expenses
CREATE TABLE IF NOT EXISTS donation_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS donations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  donor_name TEXT NOT NULL,
  category TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Mobile Money', 'Bank Transfer', 'Cheque', 'Card', 'Other')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'GHS',
  reference_no TEXT NOT NULL UNIQUE,
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  verification_status TEXT NOT NULL DEFAULT 'Verified' CHECK (verification_status IN ('Pending', 'Verified', 'Rejected')),
  verified_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pledges (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  donor_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  pledged_amount NUMERIC(12, 2) NOT NULL CHECK (pledged_amount > 0),
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Fulfilled', 'Overdue')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reference_no TEXT NOT NULL UNIQUE,
  approved_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Prayer Requests
CREATE TABLE IF NOT EXISTS prayer_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  request_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Under Prayer', 'In Progress', 'Answered', 'Archived')),
  is_confidential BOOLEAN NOT NULL DEFAULT false,
  assigned_to TEXT,
  internal_notes TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Sermons & Series
CREATE TABLE IF NOT EXISTS sermon_series (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  theme TEXT,
  start_date DATE,
  end_date DATE,
  scripture_focus TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sermons (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  series_id UUID REFERENCES sermon_series(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  preacher TEXT NOT NULL,
  bible_reference TEXT NOT NULL,
  sermon_date DATE NOT NULL,
  summary TEXT,
  notes TEXT,
  audio_url TEXT,
  video_url TEXT,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Published', 'Archived')),
  duration_minutes INT NOT NULL DEFAULT 35,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Volunteers
CREATE TABLE IF NOT EXISTS volunteers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  ministry_name TEXT NOT NULL,
  skills TEXT,
  availability TEXT NOT NULL,
  duties_completed INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'On Leave', 'Inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS volunteer_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  volunteer_id UUID NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  event_title TEXT,
  duty TEXT NOT NULL,
  duty_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Confirmed', 'Completed', 'Declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Notifications & Audit Logs
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);
CREATE INDEX IF NOT EXISTS idx_members_ministry ON members(ministry_name);
CREATE INDEX IF NOT EXISTS idx_donations_date ON donations(transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(verification_status);
CREATE INDEX IF NOT EXISTS idx_events_date ON events(event_date ASC);
CREATE INDEX IF NOT EXISTS idx_prayer_status ON prayer_requests(status);
CREATE INDEX IF NOT EXISTS idx_attendance_service ON attendance(service_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

-- Helper: current authenticated user's church_id
CREATE OR REPLACE FUNCTION current_user_church_id()
RETURNS UUID
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT church_id FROM profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- Enable Row Level Security across all tenant tables
ALTER TABLE churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE church_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE ministries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ministry_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE pledges ENABLE ROW LEVEL SECURITY;
ALTER TABLE prayer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE sermon_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE sermons ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Tenant-scoped RLS policies (locked to a single church workspace & initial super_admin)
DROP POLICY IF EXISTS "Users manage own profile" ON profiles;
DROP POLICY IF EXISTS "Staff read own or church profiles" ON profiles;
DROP POLICY IF EXISTS "Allow only initial profile creation" ON profiles;
DROP POLICY IF EXISTS "Users update own profile without role change" ON profiles;
CREATE POLICY "Staff read own or church profiles"
  ON profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR church_id = current_user_church_id());
CREATE POLICY "Allow only initial profile creation"
  ON profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.profiles));
CREATE POLICY "Users update own profile without role change"
  ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role_code = (SELECT p.role_code FROM public.profiles p WHERE p.id = auth.uid())
    AND church_id IS NOT DISTINCT FROM (SELECT p.church_id FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "Authenticated users create church" ON churches;
DROP POLICY IF EXISTS "Allow only initial church creation" ON churches;
CREATE POLICY "Allow only initial church creation"
  ON churches FOR INSERT TO authenticated
  WITH CHECK (NOT EXISTS (SELECT 1 FROM public.churches));

DROP POLICY IF EXISTS "Staff access own church" ON churches;
CREATE POLICY "Staff access own church"
  ON churches FOR SELECT TO authenticated
  USING (id = current_user_church_id());

DROP POLICY IF EXISTS "Admins update own church" ON churches;
CREATE POLICY "Admins update own church"
  ON churches FOR UPDATE TO authenticated
  USING (id = current_user_church_id())
  WITH CHECK (id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage church settings" ON church_settings;
CREATE POLICY "Staff manage church settings"
  ON church_settings FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage branches" ON branches;
CREATE POLICY "Staff manage branches"
  ON branches FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Authenticated staff read members" ON members;
DROP POLICY IF EXISTS "Authenticated staff manage members" ON members;
DROP POLICY IF EXISTS "Staff read church members" ON members;
DROP POLICY IF EXISTS "Staff manage church members" ON members;
CREATE POLICY "Staff read church members"
  ON members FOR SELECT TO authenticated
  USING (church_id = current_user_church_id());
CREATE POLICY "Staff manage church members"
  ON members FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage ministries" ON ministries;
CREATE POLICY "Staff manage ministries"
  ON ministries FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage ministry_members" ON ministry_members;
CREATE POLICY "Staff manage ministry_members"
  ON ministry_members FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM ministries m WHERE m.id = ministry_id AND m.church_id = current_user_church_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM ministries m WHERE m.id = ministry_id AND m.church_id = current_user_church_id()));

DROP POLICY IF EXISTS "Staff manage events" ON events;
CREATE POLICY "Staff manage events"
  ON events FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage services" ON services;
CREATE POLICY "Staff manage services"
  ON services FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage attendance" ON attendance;
CREATE POLICY "Staff manage attendance"
  ON attendance FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND s.church_id = current_user_church_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND s.church_id = current_user_church_id()));

DROP POLICY IF EXISTS "Staff read donations" ON donations;
DROP POLICY IF EXISTS "Staff insert donations" ON donations;
DROP POLICY IF EXISTS "Finance roles verify donations" ON donations;
CREATE POLICY "Staff read donations"
  ON donations FOR SELECT TO authenticated
  USING (church_id = current_user_church_id());
CREATE POLICY "Staff insert donations"
  ON donations FOR INSERT TO authenticated
  WITH CHECK (church_id = current_user_church_id());
CREATE POLICY "Finance roles verify donations"
  ON donations FOR UPDATE TO authenticated
  USING (
    church_id = current_user_church_id() AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role_code IN ('super_admin', 'church_admin', 'finance_officer')
    )
  );

DROP POLICY IF EXISTS "Staff manage expenses" ON expenses;
CREATE POLICY "Staff manage expenses"
  ON expenses FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage pledges" ON pledges;
CREATE POLICY "Staff manage pledges"
  ON pledges FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Confidential prayers restricted to pastoral staff" ON prayer_requests;
CREATE POLICY "Confidential prayers restricted to pastoral staff"
  ON prayer_requests FOR SELECT TO authenticated
  USING (
    church_id = current_user_church_id() AND (
      NOT is_confidential OR EXISTS (
        SELECT 1 FROM profiles p
        WHERE p.id = auth.uid()
        AND p.role_code IN ('super_admin', 'church_admin', 'pastor')
      )
    )
  );
DROP POLICY IF EXISTS "Staff insert prayer requests" ON prayer_requests;
CREATE POLICY "Staff insert prayer requests"
  ON prayer_requests FOR INSERT TO authenticated
  WITH CHECK (church_id = current_user_church_id());
DROP POLICY IF EXISTS "Staff update prayer requests" ON prayer_requests;
CREATE POLICY "Staff update prayer requests"
  ON prayer_requests FOR UPDATE TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage sermon_series" ON sermon_series;
CREATE POLICY "Staff manage sermon_series"
  ON sermon_series FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage sermons" ON sermons;
CREATE POLICY "Staff manage sermons"
  ON sermons FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage volunteers" ON volunteers;
CREATE POLICY "Staff manage volunteers"
  ON volunteers FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff manage volunteer_assignments" ON volunteer_assignments;
CREATE POLICY "Staff manage volunteer_assignments"
  ON volunteer_assignments FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM volunteers v WHERE v.id = volunteer_id AND v.church_id = current_user_church_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM volunteers v WHERE v.id = volunteer_id AND v.church_id = current_user_church_id()));

DROP POLICY IF EXISTS "Staff manage notifications" ON notifications;
CREATE POLICY "Staff manage notifications"
  ON notifications FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

DROP POLICY IF EXISTS "Staff access audit logs" ON audit_logs;
CREATE POLICY "Staff access audit logs"
  ON audit_logs FOR ALL TO authenticated
  USING (church_id = current_user_church_id())
  WITH CHECK (church_id = current_user_church_id());

-- Enable Realtime publications
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE members, events, donations, prayer_requests, services, notifications;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- 12. BIOMETRIC FINGERPRINT ENROLLMENT & AUTOMATED MAIN CHURCH ATTENDANCE
-- Note: Zero raw fingerprint images or biometric templates are stored in this
-- database. Matching executes strictly on the registered entrance terminal.
-- ============================================================================

-- Non-sensitive consent & enrollment status metadata on existing members table
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS biometric_consent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS biometric_consented_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS biometric_status TEXT NOT NULL DEFAULT 'Not Enrolled';

DO $$
BEGIN
  ALTER TABLE members
    ADD CONSTRAINT members_biometric_status_check
    CHECK (biometric_status IN ('Not Enrolled', 'Pending', 'Enrolled', 'Failed', 'Disabled'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Registered physical biometric attendance terminals
CREATE TABLE IF NOT EXISTS biometric_devices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  device_model TEXT NOT NULL,
  serial_number TEXT NOT NULL UNIQUE,
  location TEXT NOT NULL DEFAULT 'Main Church Entrance',
  protocol TEXT NOT NULL DEFAULT 'HTTP Push / Local Bridge' CHECK (protocol IN ('HTTP Push / Local Bridge', 'ADMS / Cloud Push', 'Vendor SDK Webhook')),
  endpoint_url TEXT,
  -- SHA-256 hash of device API key (never returned to frontend clients)
  api_key_hash TEXT NOT NULL,
  connection_status TEXT NOT NULL DEFAULT 'Offline' CHECK (connection_status IN ('Online', 'Offline', 'Disabled')),
  last_seen_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Links existing GraceHub member UUIDs to hardware terminal user IDs (no templates)
CREATE TABLE IF NOT EXISTS biometric_enrollments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  device_id UUID REFERENCES biometric_devices(id) ON DELETE SET NULL,
  device_user_id TEXT NOT NULL,
  enrollment_status TEXT NOT NULL DEFAULT 'Not Enrolled' CHECK (enrollment_status IN ('Not Enrolled', 'Pending', 'Enrolled', 'Failed', 'Disabled')),
  consent_given BOOLEAN NOT NULL DEFAULT false,
  consent_recorded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  consent_recorded_at TIMESTAMPTZ,
  finger_label TEXT NOT NULL DEFAULT 'Right Thumb',
  enrolled_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(member_id),
  UNIQUE(device_id, device_user_id)
);

-- Controlled Main Church attendance sessions (Children's & Youth deferred)
CREATE TABLE IF NOT EXISTS attendance_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  session_name TEXT NOT NULL,
  church_area TEXT NOT NULL DEFAULT 'Main Church' CHECK (church_area IN ('Main Church')),
  service_type TEXT NOT NULL DEFAULT 'Sunday Service',
  branch_name TEXT NOT NULL DEFAULT 'Mamprobi Circuit',
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  start_time TEXT,
  end_time TEXT,
  session_status TEXT NOT NULL DEFAULT 'Active' CHECK (session_status IN ('Active', 'Closed')),
  notes TEXT,
  opened_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE attendance_sessions
  ADD COLUMN IF NOT EXISTS service_type TEXT NOT NULL DEFAULT 'Sunday Service',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS opened_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  ALTER COLUMN start_time DROP NOT NULL,
  ALTER COLUMN end_time DROP NOT NULL;

-- Enforce at most ONE active Main Church session per church at any moment
CREATE UNIQUE INDEX IF NOT EXISTS uq_single_active_main_session
  ON attendance_sessions(church_id, church_area)
  WHERE session_status = 'Active';

-- Extend existing attendance table cleanly for automated biometric & manual session check-ins
ALTER TABLE attendance
  ALTER COLUMN service_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS service_session_id UUID REFERENCES attendance_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_name TEXT,
  ADD COLUMN IF NOT EXISTS attendance_method TEXT NOT NULL DEFAULT 'Manual',
  ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES biometric_devices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS device_event_id TEXT;

DO $$
BEGIN
  ALTER TABLE attendance
    DROP CONSTRAINT IF EXISTS attendance_status_check;
  ALTER TABLE attendance
    ADD CONSTRAINT attendance_status_check
    CHECK (status IN ('Present', 'Absent', 'Excused', 'Visitor', 'First-Timer'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE attendance
    ADD CONSTRAINT attendance_method_check
    CHECK (attendance_method IN ('Biometric', 'Manual'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Mandatory DB-level duplicate prevention: one attendance record per member per session
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_member_session
  ON attendance(member_id, service_session_id)
  WHERE member_id IS NOT NULL AND service_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_device_event
  ON attendance(device_event_id)
  WHERE device_event_id IS NOT NULL;

-- Immutable device event log for idempotency & offline sync reconciliation
CREATE TABLE IF NOT EXISTS attendance_device_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  device_event_id TEXT NOT NULL UNIQUE,
  device_id UUID REFERENCES biometric_devices(id) ON DELETE SET NULL,
  device_user_id TEXT NOT NULL,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  service_session_id UUID REFERENCES attendance_sessions(id) ON DELETE SET NULL,
  event_timestamp TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processing_status TEXT NOT NULL CHECK (processing_status IN ('Recorded', 'Duplicate', 'Rejected', 'Queued', 'Error')),
  rejection_reason TEXT,
  sync_batch_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_biometric_enrollments_member ON biometric_enrollments(member_id);
CREATE INDEX IF NOT EXISTS idx_biometric_enrollments_status ON biometric_enrollments(enrollment_status);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_date ON attendance_sessions(service_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_session_id ON attendance(service_session_id);
CREATE INDEX IF NOT EXISTS idx_device_events_timestamp ON attendance_device_events(event_timestamp DESC);

-- Helper: check if caller is authorized for biometric administration
CREATE OR REPLACE FUNCTION is_biometric_admin()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND role_code IN ('super_admin', 'church_admin', 'attendance_officer')
  );
$$;

-- Enable Row Level Security on new tables
ALTER TABLE biometric_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE biometric_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_device_events ENABLE ROW LEVEL SECURITY;

-- Restrict biometric device management to authorized roles (never expose api_key_hash to standard clients)
DROP POLICY IF EXISTS "Biometric admins manage devices" ON biometric_devices;
CREATE POLICY "Biometric admins manage devices"
  ON biometric_devices FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND is_biometric_admin())
  WITH CHECK (church_id = current_user_church_id() AND is_biometric_admin());

DROP POLICY IF EXISTS "Biometric admins manage enrollments" ON biometric_enrollments;
CREATE POLICY "Biometric admins manage enrollments"
  ON biometric_enrollments FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND is_biometric_admin())
  WITH CHECK (church_id = current_user_church_id() AND is_biometric_admin());

DROP POLICY IF EXISTS "Staff read attendance sessions" ON attendance_sessions;
DROP POLICY IF EXISTS "Biometric admins manage sessions" ON attendance_sessions;
CREATE POLICY "Staff read attendance sessions"
  ON attendance_sessions FOR SELECT TO authenticated
  USING (church_id = current_user_church_id());
CREATE POLICY "Biometric admins manage sessions"
  ON attendance_sessions FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND is_biometric_admin())
  WITH CHECK (church_id = current_user_church_id() AND is_biometric_admin());

DROP POLICY IF EXISTS "Biometric admins view device events" ON attendance_device_events;
CREATE POLICY "Biometric admins view device events"
  ON attendance_device_events FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND is_biometric_admin());

-- Update attendance policy to also cover session-based check-ins cleanly
DROP POLICY IF EXISTS "Staff manage attendance" ON attendance;
CREATE POLICY "Staff manage attendance"
  ON attendance FOR ALL TO authenticated
  USING (
    (service_id IS NOT NULL AND EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND s.church_id = current_user_church_id()))
    OR (church_id = current_user_church_id())
  )
  WITH CHECK (
    (service_id IS NOT NULL AND EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND s.church_id = current_user_church_id()))
    OR (church_id = current_user_church_id())
  );

-- Atomic, concurrency-safe biometric check-in RPC (call via service-role server route)
CREATE OR REPLACE FUNCTION record_biometric_checkin(
  p_church_id UUID,
  p_device_id UUID,
  p_device_event_id TEXT,
  p_device_user_id TEXT,
  p_member_id UUID,
  p_session_id UUID,
  p_event_timestamp TIMESTAMPTZ,
  p_department_name TEXT,
  p_method TEXT DEFAULT 'Biometric'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing attendance%ROWTYPE;
  v_inserted attendance%ROWTYPE;
  v_event_exists BOOLEAN;
BEGIN
  -- 1. Reject duplicate device event IDs immediately
  SELECT EXISTS (
    SELECT 1 FROM attendance_device_events WHERE device_event_id = p_device_event_id
  ) INTO v_event_exists;

  IF v_event_exists THEN
    SELECT * INTO v_existing
    FROM attendance
    WHERE member_id = p_member_id AND service_session_id = p_session_id
    LIMIT 1;

    RETURN jsonb_build_object(
      'status', 'Duplicate',
      'reason', 'Device event already processed',
      'originalCheckedInAt', COALESCE(v_existing.checked_in_at, p_event_timestamp),
      'attendanceId', v_existing.id
    );
  END IF;

  -- 2. Atomic insert protected by UNIQUE(member_id, service_session_id)
  INSERT INTO attendance (
    church_id,
    service_session_id,
    member_id,
    department_name,
    status,
    attendance_method,
    device_id,
    device_event_id,
    checked_in_at
  )
  VALUES (
    p_church_id,
    p_session_id,
    p_member_id,
    p_department_name,
    'Present',
    p_method,
    p_device_id,
    p_device_event_id,
    p_event_timestamp
  )
  ON CONFLICT (member_id, service_session_id)
  WHERE member_id IS NOT NULL AND service_session_id IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_inserted;

  IF v_inserted.id IS NULL THEN
    -- Already checked in for this session: preserve original timestamp and record Duplicate event
    SELECT * INTO v_existing
    FROM attendance
    WHERE member_id = p_member_id AND service_session_id = p_session_id
    LIMIT 1;

    INSERT INTO attendance_device_events (
      church_id, device_event_id, device_id, device_user_id, member_id,
      service_session_id, event_timestamp, processing_status, rejection_reason
    )
    VALUES (
      p_church_id, p_device_event_id, p_device_id, p_device_user_id, p_member_id,
      p_session_id, p_event_timestamp, 'Duplicate', 'Member already checked in for this session'
    )
    ON CONFLICT (device_event_id) DO NOTHING;

    RETURN jsonb_build_object(
      'status', 'Duplicate',
      'reason', 'Already checked in for this session',
      'originalCheckedInAt', v_existing.checked_in_at,
      'attendanceId', v_existing.id
    );
  END IF;

  -- 3. Record successful device event
  INSERT INTO attendance_device_events (
    church_id, device_event_id, device_id, device_user_id, member_id,
    service_session_id, event_timestamp, processing_status
  )
  VALUES (
    p_church_id, p_device_event_id, p_device_id, p_device_user_id, p_member_id,
    p_session_id, p_event_timestamp, 'Recorded'
  )
  ON CONFLICT (device_event_id) DO NOTHING;

  RETURN jsonb_build_object(
    'status', 'Recorded',
    'originalCheckedInAt', v_inserted.checked_in_at,
    'attendanceId', v_inserted.id
  );
END;
$$;

-- Add biometric & session tables individually to Supabase Realtime publication
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'members',
    'ministries',
    'ministry_members',
    'volunteers',
    'events',
    'donations',
    'prayer_requests',
    'services',
    'notifications',
    'biometric_devices',
    'biometric_enrollments',
    'attendance_sessions',
    'attendance',
    'attendance_device_events'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;

-- Refresh PostgREST schema cache so newly added columns are visible immediately
NOTIFY pgrst, 'reload schema';
