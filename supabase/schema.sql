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
CREATE OR REPLACE FUNCTION is_church_admin()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role_code IN ('super_admin', 'church_admin')
  );
$$;

DROP POLICY IF EXISTS "Admins update church staff profiles" ON profiles;
CREATE POLICY "Users update own profile without role change"
  ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role_code = (SELECT p.role_code FROM public.profiles p WHERE p.id = auth.uid())
    AND church_id IS NOT DISTINCT FROM (SELECT p.church_id FROM public.profiles p WHERE p.id = auth.uid())
  );
CREATE POLICY "Admins update church staff profiles"
  ON profiles FOR UPDATE TO authenticated
  USING (church_id = current_user_church_id() AND is_church_admin())
  WITH CHECK (church_id = current_user_church_id() AND is_church_admin());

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

-- ============================================================================
-- 13. NAZARETH FINANCE PORTAL — DOUBLE-ENTRY ACCOUNTING & RBAC
-- All monetary amounts stored in exact integer Ghana Pesewas (BIGINT: 1 GHS = 100p).
-- Zero dummy/sample financial records are seeded.
-- ============================================================================

-- Add dedicated Finance Portal roles (metadata lookup codes only)
INSERT INTO user_roles (code, name, description) VALUES
  ('finance_manager', 'Finance Manager', 'Oversees finance operations, L1 approvals, budgets, funds, reports, and data migration'),
  ('accountant', 'Accountant', 'Manages Chart of Accounts, General Ledger, journal entries, reversals, and reconciliations'),
  ('cashier', 'Cashier', 'Records income receipts and prepares expense requests'),
  ('treasurer', 'Treasurer', 'Treasury oversight, final approvals, and payment execution'),
  ('auditor', 'Auditor', 'Strict read-only access to all financial records, reports, and immutable audit trails')
ON CONFLICT (code) DO NOTHING;

-- Finance Portal workspace configuration (single church location, Ghana/GHS)
CREATE TABLE IF NOT EXISTS finance_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  country TEXT NOT NULL DEFAULT 'Ghana',
  currency TEXT NOT NULL DEFAULT 'GHS',
  currency_symbol TEXT NOT NULL DEFAULT 'GH₵',
  fiscal_year_start_month INT NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  timezone TEXT NOT NULL DEFAULT 'Africa/Accra',
  church_location_name TEXT NOT NULL DEFAULT 'Mamprobi Circuit',
  dual_approval_threshold_pesewas BIGINT NOT NULL DEFAULT 100000 CHECK (dual_approval_threshold_pesewas >= 0),
  require_dual_approval_for_all_expenses BOOLEAN NOT NULL DEFAULT true,
  auto_post_income_to_ledger BOOLEAN NOT NULL DEFAULT true,
  allow_negative_fund_spend BOOLEAN NOT NULL DEFAULT false,
  receipt_prefix TEXT NOT NULL DEFAULT 'NZ-RCP',
  voucher_prefix TEXT NOT NULL DEFAULT 'NZ-PV',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id)
);

-- Per-user theme preference (Light / Dark / System) persisted per authenticated user
CREATE TABLE IF NOT EXISTS finance_user_preferences (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  theme_preference TEXT NOT NULL DEFAULT 'light' CHECK (theme_preference IN ('light', 'dark', 'system')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Finance staff RBAC assignments (separate from admin privileges)
CREATE TABLE IF NOT EXISTS finance_role_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  finance_role TEXT NOT NULL CHECK (finance_role IN ('finance_manager', 'accountant', 'cashier', 'treasurer', 'auditor')),
  custom_permissions TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Invited' CHECK (status IN ('Invited', 'Active', 'Suspended', 'Revoked')),
  invited_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, email)
);

-- Chart of Accounts
CREATE TABLE IF NOT EXISTS finance_accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
  sub_type TEXT,
  parent_id UUID REFERENCES finance_accounts(id) ON DELETE SET NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  opening_balance_pesewas BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, code)
);

-- Funds (General, Restricted, Designated, Welfare, Building, Project)
CREATE TABLE IF NOT EXISTS finance_funds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  fund_type TEXT NOT NULL CHECK (fund_type IN ('General', 'Restricted', 'Designated', 'Welfare', 'Building', 'Project')),
  description TEXT,
  is_restricted BOOLEAN NOT NULL DEFAULT false,
  target_amount_pesewas BIGINT NOT NULL DEFAULT 0 CHECK (target_amount_pesewas >= 0),
  linked_account_id UUID REFERENCES finance_accounts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, code)
);

-- Cash, Bank & Mobile Money Treasury Accounts
CREATE TABLE IF NOT EXISTS finance_bank_accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  account_name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('Cash', 'Bank', 'Mobile Money')),
  institution_name TEXT NOT NULL DEFAULT 'Main Church',
  account_number_masked TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'GHS',
  provider_code TEXT DEFAULT 'manual' CHECK (provider_code IN ('manual', 'mtn_momo', 'telecel_cash', 'at_money', 'bank_api')),
  provider_configured BOOLEAN NOT NULL DEFAULT false,
  linked_gl_account_id UUID REFERENCES finance_accounts(id) ON DELETE SET NULL,
  opening_balance_pesewas BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Accounting Period Controls (Jan-Dec)
CREATE TABLE IF NOT EXISTS finance_accounting_periods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  year INT NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
  label TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
  closed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  UNIQUE(church_id, year, month)
);

-- Double-Entry Journal Entries (posted entries are immutable — corrections use reversal entries)
CREATE TABLE IF NOT EXISTS finance_journal_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  entry_no TEXT NOT NULL,
  entry_date DATE NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('Income', 'Expense', 'Transfer', 'Opening', 'Adjustment', 'Reversal', 'Receivable', 'Payable')),
  description TEXT NOT NULL,
  reference_no TEXT,
  source_entity_type TEXT,
  source_entity_id TEXT,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Posted', 'Reversed')),
  reversed_by_entry_id UUID REFERENCES finance_journal_entries(id) ON DELETE SET NULL,
  reversal_of_entry_id UUID REFERENCES finance_journal_entries(id) ON DELETE SET NULL,
  idempotency_key TEXT UNIQUE,
  posted_by TEXT,
  posted_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, entry_no)
);

CREATE TABLE IF NOT EXISTS finance_journal_lines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES finance_journal_entries(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES finance_accounts(id) ON DELETE RESTRICT,
  fund_id UUID REFERENCES finance_funds(id) ON DELETE SET NULL,
  department_name TEXT,
  description TEXT,
  debit_pesewas BIGINT NOT NULL DEFAULT 0 CHECK (debit_pesewas >= 0),
  credit_pesewas BIGINT NOT NULL DEFAULT 0 CHECK (credit_pesewas >= 0),
  CHECK ((debit_pesewas > 0 AND credit_pesewas = 0) OR (credit_pesewas > 0 AND debit_pesewas = 0))
);

-- Structured Income Register (can link existing donations & members without duplicating records)
CREATE TABLE IF NOT EXISTS finance_income_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  reference_no TEXT NOT NULL,
  receipt_ref TEXT,
  legacy_donation_id UUID REFERENCES donations(id) ON DELETE SET NULL,
  member_id UUID REFERENCES members(id) ON DELETE SET NULL,
  contributor_name TEXT NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  category TEXT NOT NULL CHECK (category IN ('Tithes', 'Offerings', 'Donations', 'Pledges Received', 'Welfare Contributions', 'Fundraising', 'Building Project', 'Other Income')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Money', 'Cheque', 'Card', 'Other')),
  amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas > 0),
  currency TEXT NOT NULL DEFAULT 'GHS',
  transaction_date DATE NOT NULL,
  fund_id UUID REFERENCES finance_funds(id) ON DELETE SET NULL,
  bank_account_id UUID REFERENCES finance_bank_accounts(id) ON DELETE SET NULL,
  department_name TEXT,
  project_name TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'Posted' CHECK (status IN ('Posted', 'Draft', 'Voided')),
  journal_entry_id UUID REFERENCES finance_journal_entries(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, reference_no)
);

-- Expense Requests & Dual-Approval Workflow (approval strictly separated from payment execution)
CREATE TABLE IF NOT EXISTS finance_expense_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  reference_no TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  payee_name TEXT NOT NULL,
  department_name TEXT,
  project_name TEXT,
  fund_id UUID REFERENCES finance_funds(id) ON DELETE SET NULL,
  bank_account_id UUID REFERENCES finance_bank_accounts(id) ON DELETE SET NULL,
  expense_account_id UUID REFERENCES finance_accounts(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Money', 'Cheque', 'Card', 'Other')),
  amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas > 0),
  currency TEXT NOT NULL DEFAULT 'GHS',
  request_date DATE NOT NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending Approval', 'Manager Approved', 'Approved', 'Rejected', 'Paid', 'Cancelled')),
  version INT NOT NULL DEFAULT 1,
  requested_by_id TEXT NOT NULL,
  requested_by_name TEXT NOT NULL,
  manager_approved_by_id TEXT,
  manager_approved_by_name TEXT,
  manager_approved_at TIMESTAMPTZ,
  final_approved_by_id TEXT,
  final_approved_by_name TEXT,
  final_approved_at TIMESTAMPTZ,
  rejected_by_name TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  paid_by_name TEXT,
  paid_at TIMESTAMPTZ,
  payment_reference TEXT,
  journal_entry_id UUID REFERENCES finance_journal_entries(id) ON DELETE SET NULL,
  document_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, reference_no)
);

-- Budgets & Allocations
CREATE TABLE IF NOT EXISTS finance_budgets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  fiscal_year INT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('Annual', 'Monthly', 'Department', 'Ministry', 'Project')),
  scope_name TEXT NOT NULL DEFAULT 'Church-Wide',
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Closed')),
  version INT NOT NULL DEFAULT 1,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS finance_budget_lines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  budget_id UUID NOT NULL REFERENCES finance_budgets(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  department_name TEXT,
  fund_id UUID REFERENCES finance_funds(id) ON DELETE SET NULL,
  account_id UUID REFERENCES finance_accounts(id) ON DELETE SET NULL,
  month INT CHECK (month IS NULL OR (month BETWEEN 1 AND 12)),
  allocated_pesewas BIGINT NOT NULL CHECK (allocated_pesewas >= 0),
  notes TEXT
);

-- Bank / Cash Cashbook Movements & Reconciliations
CREATE TABLE IF NOT EXISTS finance_bank_movements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES finance_bank_accounts(id) ON DELETE RESTRICT,
  counterparty_account_id UUID REFERENCES finance_bank_accounts(id) ON DELETE SET NULL,
  movement_date DATE NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('Deposit', 'Withdrawal', 'Transfer Out', 'Transfer In')),
  amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas > 0),
  reference_no TEXT NOT NULL,
  description TEXT NOT NULL,
  source_entity_type TEXT,
  source_entity_id TEXT,
  reconciled BOOLEAN NOT NULL DEFAULT false,
  reconciled_at TIMESTAMPTZ,
  reconciled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS finance_bank_reconciliations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES finance_bank_accounts(id) ON DELETE RESTRICT,
  statement_date DATE NOT NULL,
  statement_balance_pesewas BIGINT NOT NULL,
  book_balance_pesewas BIGINT NOT NULL,
  difference_pesewas BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Draft', 'Completed')),
  notes TEXT,
  reconciled_by TEXT NOT NULL,
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Official Receipts (Internal & Donor/Member)
CREATE TABLE IF NOT EXISTS finance_receipts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  receipt_ref TEXT NOT NULL,
  receipt_type TEXT NOT NULL CHECK (receipt_type IN ('Internal', 'Donor')),
  source_type TEXT NOT NULL CHECK (source_type IN ('Income', 'Expense', 'Donation', 'Pledge')),
  source_id TEXT NOT NULL,
  payer_or_payee_name TEXT NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  category TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas > 0),
  currency TEXT NOT NULL DEFAULT 'GHS',
  transaction_date DATE NOT NULL,
  fund_name TEXT,
  department_name TEXT,
  status TEXT NOT NULL DEFAULT 'Issued' CHECK (status IN ('Issued', 'Cancelled')),
  reprint_count INT NOT NULL DEFAULT 0,
  last_reprinted_at TIMESTAMPTZ,
  cancelled_reason TEXT,
  cancelled_by TEXT,
  cancelled_at TIMESTAMPTZ,
  issued_by TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, receipt_ref)
);

-- Accounts Payable & Receivable tracking
CREATE TABLE IF NOT EXISTS finance_counterparties (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('Payable', 'Receivable')),
  counterparty_name TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas > 0),
  paid_pesewas BIGINT NOT NULL DEFAULT 0 CHECK (paid_pesewas >= 0),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Partial', 'Settled')),
  reference_no TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Data Migration Batches (never overwrites existing records)
CREATE TABLE IF NOT EXISTS finance_migration_batches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  valid_rows INT NOT NULL DEFAULT 0,
  error_rows INT NOT NULL DEFAULT 0,
  duplicate_rows INT NOT NULL DEFAULT 0,
  imported_rows INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Validated' CHECK (status IN ('Validated', 'Approved', 'Rejected', 'Imported')),
  uploaded_by TEXT NOT NULL,
  approved_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Immutable Finance Audit Logs (no UPDATE/DELETE policies for regular clients)
CREATE TABLE IF NOT EXISTS finance_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  previous_state JSONB,
  new_state JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful Finance Indexes
CREATE INDEX IF NOT EXISTS idx_fin_journal_date ON finance_journal_entries(church_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_fin_journal_lines_entry ON finance_journal_lines(entry_id);
CREATE INDEX IF NOT EXISTS idx_fin_journal_lines_account ON finance_journal_lines(account_id);
CREATE INDEX IF NOT EXISTS idx_fin_income_date ON finance_income_records(church_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_fin_expense_status ON finance_expense_requests(church_id, status);
CREATE INDEX IF NOT EXISTS idx_fin_expense_date ON finance_expense_requests(church_id, request_date DESC);
CREATE INDEX IF NOT EXISTS idx_fin_bank_mv_account ON finance_bank_movements(bank_account_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS idx_fin_receipts_ref ON finance_receipts(church_id, receipt_ref);
CREATE INDEX IF NOT EXISTS idx_fin_audit_created ON finance_audit_logs(church_id, created_at DESC);

-- Helper functions for Finance RBAC (enforced at DB/RLS level)
CREATE OR REPLACE FUNCTION has_finance_read_access()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        p.role_code IN ('super_admin', 'church_admin', 'finance_officer', 'finance_manager', 'accountant', 'cashier', 'treasurer', 'auditor')
        OR EXISTS (
          SELECT 1 FROM finance_role_assignments fa
          WHERE fa.church_id = p.church_id
            AND (fa.user_id = auth.uid() OR lower(fa.email) = lower(p.email))
            AND fa.status = 'Active'
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION has_finance_write_access()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        p.role_code IN ('super_admin', 'church_admin', 'finance_officer', 'finance_manager', 'accountant', 'cashier', 'treasurer')
        OR EXISTS (
          SELECT 1 FROM finance_role_assignments fa
          WHERE fa.church_id = p.church_id
            AND (fa.user_id = auth.uid() OR lower(fa.email) = lower(p.email))
            AND fa.status = 'Active'
            AND fa.finance_role <> 'auditor'
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION is_finance_admin_or_manager()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        p.role_code IN ('super_admin', 'church_admin', 'finance_manager')
        OR EXISTS (
          SELECT 1 FROM finance_role_assignments fa
          WHERE fa.church_id = p.church_id
            AND (fa.user_id = auth.uid() OR lower(fa.email) = lower(p.email))
            AND fa.status = 'Active'
            AND fa.finance_role = 'finance_manager'
        )
      )
  );
$$;

-- Enable RLS across all Finance tables
ALTER TABLE finance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_income_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_expense_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_bank_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_bank_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_counterparties ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_migration_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_audit_logs ENABLE ROW LEVEL SECURITY;

-- Strict idempotent RLS policies (Auditor = strictly read-only, posted entries & audit logs immutable)
DROP POLICY IF EXISTS "Finance read settings" ON finance_settings;
DROP POLICY IF EXISTS "Finance manage settings" ON finance_settings;
CREATE POLICY "Finance read settings" ON finance_settings FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance manage settings" ON finance_settings FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND is_finance_admin_or_manager())
  WITH CHECK (church_id = current_user_church_id() AND is_finance_admin_or_manager());

DROP POLICY IF EXISTS "Users manage own finance theme" ON finance_user_preferences;
CREATE POLICY "Users manage own finance theme" ON finance_user_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND church_id = current_user_church_id());

DROP POLICY IF EXISTS "Finance read staff assignments" ON finance_role_assignments;
DROP POLICY IF EXISTS "Admins manage finance staff" ON finance_role_assignments;
CREATE POLICY "Finance read staff assignments" ON finance_role_assignments FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Admins manage finance staff" ON finance_role_assignments FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role_code IN ('super_admin', 'church_admin')))
  WITH CHECK (church_id = current_user_church_id() AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role_code IN ('super_admin', 'church_admin')));

DROP POLICY IF EXISTS "Finance read accounts" ON finance_accounts;
DROP POLICY IF EXISTS "Finance write accounts" ON finance_accounts;
CREATE POLICY "Finance read accounts" ON finance_accounts FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write accounts" ON finance_accounts FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read funds" ON finance_funds;
DROP POLICY IF EXISTS "Finance write funds" ON finance_funds;
CREATE POLICY "Finance read funds" ON finance_funds FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write funds" ON finance_funds FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read bank accounts" ON finance_bank_accounts;
DROP POLICY IF EXISTS "Finance write bank accounts" ON finance_bank_accounts;
CREATE POLICY "Finance read bank accounts" ON finance_bank_accounts FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write bank accounts" ON finance_bank_accounts FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read periods" ON finance_accounting_periods;
DROP POLICY IF EXISTS "Finance write periods" ON finance_accounting_periods;
CREATE POLICY "Finance read periods" ON finance_accounting_periods FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write periods" ON finance_accounting_periods FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read journal entries" ON finance_journal_entries;
DROP POLICY IF EXISTS "Finance insert journal entries" ON finance_journal_entries;
DROP POLICY IF EXISTS "Finance update draft journal entries" ON finance_journal_entries;
CREATE POLICY "Finance read journal entries" ON finance_journal_entries FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance insert journal entries" ON finance_journal_entries FOR INSERT TO authenticated
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());
CREATE POLICY "Finance update draft journal entries" ON finance_journal_entries FOR UPDATE TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access() AND status = 'Draft')
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read journal lines" ON finance_journal_lines;
DROP POLICY IF EXISTS "Finance insert journal lines" ON finance_journal_lines;
CREATE POLICY "Finance read journal lines" ON finance_journal_lines FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance insert journal lines" ON finance_journal_lines FOR INSERT TO authenticated
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read income" ON finance_income_records;
DROP POLICY IF EXISTS "Finance write income" ON finance_income_records;
CREATE POLICY "Finance read income" ON finance_income_records FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write income" ON finance_income_records FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read expenses" ON finance_expense_requests;
DROP POLICY IF EXISTS "Finance write expenses" ON finance_expense_requests;
CREATE POLICY "Finance read expenses" ON finance_expense_requests FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write expenses" ON finance_expense_requests FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read budgets" ON finance_budgets;
DROP POLICY IF EXISTS "Finance write budgets" ON finance_budgets;
CREATE POLICY "Finance read budgets" ON finance_budgets FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write budgets" ON finance_budgets FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read budget lines" ON finance_budget_lines;
DROP POLICY IF EXISTS "Finance write budget lines" ON finance_budget_lines;
CREATE POLICY "Finance read budget lines" ON finance_budget_lines FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write budget lines" ON finance_budget_lines FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read bank movements" ON finance_bank_movements;
DROP POLICY IF EXISTS "Finance write bank movements" ON finance_bank_movements;
CREATE POLICY "Finance read bank movements" ON finance_bank_movements FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write bank movements" ON finance_bank_movements FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read reconciliations" ON finance_bank_reconciliations;
DROP POLICY IF EXISTS "Finance write reconciliations" ON finance_bank_reconciliations;
CREATE POLICY "Finance read reconciliations" ON finance_bank_reconciliations FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write reconciliations" ON finance_bank_reconciliations FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read receipts" ON finance_receipts;
DROP POLICY IF EXISTS "Finance write receipts" ON finance_receipts;
CREATE POLICY "Finance read receipts" ON finance_receipts FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write receipts" ON finance_receipts FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read counterparties" ON finance_counterparties;
DROP POLICY IF EXISTS "Finance write counterparties" ON finance_counterparties;
CREATE POLICY "Finance read counterparties" ON finance_counterparties FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write counterparties" ON finance_counterparties FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

DROP POLICY IF EXISTS "Finance read migration batches" ON finance_migration_batches;
DROP POLICY IF EXISTS "Finance write migration batches" ON finance_migration_batches;
CREATE POLICY "Finance read migration batches" ON finance_migration_batches FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance write migration batches" ON finance_migration_batches FOR ALL TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_write_access())
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

-- Immutable audit trail: INSERT & SELECT only (no UPDATE or DELETE policies)
DROP POLICY IF EXISTS "Finance read audit logs" ON finance_audit_logs;
DROP POLICY IF EXISTS "Finance append audit logs" ON finance_audit_logs;
CREATE POLICY "Finance read audit logs" ON finance_audit_logs FOR SELECT TO authenticated
  USING (church_id = current_user_church_id() AND has_finance_read_access());
CREATE POLICY "Finance append audit logs" ON finance_audit_logs FOR INSERT TO authenticated
  WITH CHECK (church_id = current_user_church_id() AND has_finance_write_access());

-- Atomic double-entry journal posting RPC (validates balanced debits == credits & open period)
CREATE OR REPLACE FUNCTION post_finance_journal_entry(
  p_church_id UUID,
  p_entry_no TEXT,
  p_entry_date DATE,
  p_entry_type TEXT,
  p_description TEXT,
  p_reference_no TEXT,
  p_created_by TEXT,
  p_idempotency_key TEXT,
  p_lines JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing_id UUID;
  v_entry_id UUID;
  v_total_debit BIGINT := 0;
  v_total_credit BIGINT := 0;
  v_line_count INT := 0;
  v_period_status TEXT;
  v_line JSONB;
  v_d BIGINT;
  v_c BIGINT;
BEGIN
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id FROM finance_journal_entries WHERE idempotency_key = p_idempotency_key LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  SELECT status INTO v_period_status
  FROM finance_accounting_periods
  WHERE church_id = p_church_id AND p_entry_date BETWEEN start_date AND end_date
  LIMIT 1;
  IF v_period_status = 'Closed' THEN
    RAISE EXCEPTION 'Cannot post journal entry into closed accounting period for %', p_entry_date;
  END IF;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    v_d := COALESCE((v_line->>'debit_pesewas')::BIGINT, 0);
    v_c := COALESCE((v_line->>'credit_pesewas')::BIGINT, 0);
    IF (v_d > 0 AND v_c > 0) OR (v_d = 0 AND v_c = 0) OR v_d < 0 OR v_c < 0 THEN
      RAISE EXCEPTION 'Each journal line must have either a positive debit or credit amount';
    END IF;
    v_total_debit := v_total_debit + v_d;
    v_total_credit := v_total_credit + v_c;
    v_line_count := v_line_count + 1;
  END LOOP;

  IF v_line_count < 2 OR v_total_debit <= 0 OR v_total_debit <> v_total_credit THEN
    RAISE EXCEPTION 'Journal entry is unbalanced: debits (%) <> credits (%)', v_total_debit, v_total_credit;
  END IF;

  INSERT INTO finance_journal_entries (
    church_id, entry_no, entry_date, entry_type, description, reference_no,
    status, idempotency_key, posted_by, posted_at, created_by
  ) VALUES (
    p_church_id, p_entry_no, p_entry_date, p_entry_type, p_description, p_reference_no,
    'Posted', p_idempotency_key, p_created_by, now(), p_created_by
  ) RETURNING id INTO v_entry_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    INSERT INTO finance_journal_lines (
      church_id, entry_id, account_id, fund_id, department_name, description, debit_pesewas, credit_pesewas
    ) VALUES (
      p_church_id,
      v_entry_id,
      (v_line->>'account_id')::UUID,
      NULLIF(v_line->>'fund_id', '')::UUID,
      NULLIF(v_line->>'department_name', ''),
      NULLIF(v_line->>'description', ''),
      COALESCE((v_line->>'debit_pesewas')::BIGINT, 0),
      COALESCE((v_line->>'credit_pesewas')::BIGINT, 0)
    );
  END LOOP;

  RETURN v_entry_id;
END;
$$;

-- Atomic reversal RPC (preserves immutable original entry, creates swapped counter-entry)
CREATE OR REPLACE FUNCTION reverse_finance_journal_entry(
  p_entry_id UUID,
  p_reversal_no TEXT,
  p_reversal_date DATE,
  p_actor_name TEXT,
  p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_orig finance_journal_entries%ROWTYPE;
  v_rev_id UUID;
BEGIN
  SELECT * INTO v_orig FROM finance_journal_entries WHERE id = p_entry_id FOR UPDATE;
  IF v_orig.id IS NULL THEN
    RAISE EXCEPTION 'Journal entry not found';
  END IF;
  IF v_orig.status <> 'Posted' THEN
    RAISE EXCEPTION 'Only Posted journal entries can be reversed';
  END IF;

  INSERT INTO finance_journal_entries (
    church_id, entry_no, entry_date, entry_type, description, reference_no,
    status, reversal_of_entry_id, posted_by, posted_at, created_by
  ) VALUES (
    v_orig.church_id, p_reversal_no, p_reversal_date, 'Reversal',
    COALESCE(NULLIF(p_reason, ''), 'Reversal of ' || v_orig.entry_no),
    v_orig.reference_no, 'Posted', v_orig.id, p_actor_name, now(), p_actor_name
  ) RETURNING id INTO v_rev_id;

  INSERT INTO finance_journal_lines (
    church_id, entry_id, account_id, fund_id, department_name, description, debit_pesewas, credit_pesewas
  )
  SELECT church_id, v_rev_id, account_id, fund_id, department_name, 'Reversal: ' || COALESCE(description, ''),
         credit_pesewas, debit_pesewas
  FROM finance_journal_lines
  WHERE entry_id = v_orig.id;

  UPDATE finance_journal_entries
  SET status = 'Reversed', reversed_by_entry_id = v_rev_id
  WHERE id = v_orig.id;

  RETURN v_rev_id;
END;
$$;

-- Add Finance Portal tables individually to Realtime publication
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'finance_settings',
    'finance_role_assignments',
    'finance_accounts',
    'finance_funds',
    'finance_bank_accounts',
    'finance_accounting_periods',
    'finance_journal_entries',
    'finance_income_records',
    'finance_expense_requests',
    'finance_budgets',
    'finance_bank_movements',
    'finance_receipts',
    'finance_audit_logs'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;

-- =========================================================================
-- NAZARETH AI INTELLIGENCE ENGINE (Additive, Idempotent, Domain-Isolated)
-- =========================================================================

CREATE OR REPLACE FUNCTION has_church_ai_access()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role_code IN (
        'super_admin',
        'church_admin',
        'pastor',
        'ministry_leader',
        'attendance_officer',
        'volunteer_coordinator'
      )
  );
$$;

-- Stored AI analysis snapshots (church vs finance strictly isolated)
CREATE TABLE IF NOT EXISTS ai_intelligence_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('church', 'finance')),
  triggered_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  scope_label TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  model_used TEXT NOT NULL,
  ai_enhanced BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Deterministic Fallback', 'Failed')),
  summary TEXT NOT NULL,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  insights JSONB NOT NULL DEFAULT '[]'::jsonb,
  forecasts JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Insight review/acknowledgement tracking
CREATE TABLE IF NOT EXISTS ai_intelligence_acknowledgements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('church', 'finance')),
  insight_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Open', 'Acknowledged', 'Dismissed')),
  reviewed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT NOT NULL,
  notes TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(church_id, domain, insight_key)
);

-- Immutable AI activity & audit trail (SELECT & INSERT only)
CREATE TABLE IF NOT EXISTS ai_intelligence_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('church', 'finance')),
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  page_context TEXT,
  question_summary TEXT,
  model_used TEXT NOT NULL,
  status TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_runs_lookup ON ai_intelligence_runs(church_id, domain, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_acks_lookup ON ai_intelligence_acknowledgements(church_id, domain);
CREATE INDEX IF NOT EXISTS idx_ai_audit_lookup ON ai_intelligence_audit_logs(church_id, domain, created_at DESC);

ALTER TABLE ai_intelligence_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_intelligence_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_intelligence_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "AI read runs by domain" ON ai_intelligence_runs;
DROP POLICY IF EXISTS "AI insert runs by domain" ON ai_intelligence_runs;
CREATE POLICY "AI read runs by domain" ON ai_intelligence_runs FOR SELECT TO authenticated
  USING (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_read_access())
    )
  );
CREATE POLICY "AI insert runs by domain" ON ai_intelligence_runs FOR INSERT TO authenticated
  WITH CHECK (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_read_access())
    )
  );

DROP POLICY IF EXISTS "AI read acknowledgements by domain" ON ai_intelligence_acknowledgements;
DROP POLICY IF EXISTS "AI manage acknowledgements by domain" ON ai_intelligence_acknowledgements;
CREATE POLICY "AI read acknowledgements by domain" ON ai_intelligence_acknowledgements FOR SELECT TO authenticated
  USING (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_read_access())
    )
  );
CREATE POLICY "AI manage acknowledgements by domain" ON ai_intelligence_acknowledgements FOR ALL TO authenticated
  USING (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_write_access())
    )
  )
  WITH CHECK (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_write_access())
    )
  );

DROP POLICY IF EXISTS "AI read audit logs by domain" ON ai_intelligence_audit_logs;
DROP POLICY IF EXISTS "AI insert audit logs by domain" ON ai_intelligence_audit_logs;
CREATE POLICY "AI read audit logs by domain" ON ai_intelligence_audit_logs FOR SELECT TO authenticated
  USING (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_read_access())
    )
  );
CREATE POLICY "AI insert audit logs by domain" ON ai_intelligence_audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    church_id = current_user_church_id()
    AND (
      (domain = 'church' AND has_church_ai_access())
      OR (domain = 'finance' AND has_finance_read_access())
    )
  );

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ai_intelligence_runs',
    'ai_intelligence_acknowledgements'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;

-- Refresh PostgREST schema cache so newly added columns/tables are visible immediately
NOTIFY pgrst, 'reload schema';

