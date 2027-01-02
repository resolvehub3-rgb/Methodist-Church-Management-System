import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createEmptyStore } from './src/data/emptyStore.ts';
import type {
  AuditLog,
  Donation,
  GraceHubStore,
  NotificationItem,
} from './src/types/gracehub.ts';
import { createFinanceRouter } from './server/financeRoutes.ts';
import {
  mergeFinanceExpensesIntoExpenses,
  mergeFinanceIncomeIntoDonations,
} from './src/utils/financeAdminSync.ts';
import { createIntelligenceRouter } from './server/intelligenceRoutes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const isVercel = Boolean(process.env.VERCEL);
const BUNDLED_STORE_PATH = path.resolve(__dirname, 'data', 'gracehub-store.json');
const DATA_DIR = isVercel ? '/tmp/nazareth-data' : path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'gracehub-store.json');

// SSE real-time connected clients
const sseClients = new Set<Response>();

function normalizeStore(parsed: GraceHubStore): GraceHubStore {
  return {
    ...createEmptyStore(),
    ...parsed,
    biometricDevices: Array.isArray(parsed.biometricDevices) ? parsed.biometricDevices : [],
    biometricEnrollments: Array.isArray(parsed.biometricEnrollments) ? parsed.biometricEnrollments : [],
    attendanceSessions: Array.isArray(parsed.attendanceSessions) ? parsed.attendanceSessions : [],
    attendanceEntries: Array.isArray(parsed.attendanceEntries) ? parsed.attendanceEntries : [],
    attendanceDeviceEvents: Array.isArray(parsed.attendanceDeviceEvents) ? parsed.attendanceDeviceEvents : [],
  };
}

function ensureDataFile(): GraceHubStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      if (isVercel && fs.existsSync(BUNDLED_STORE_PATH)) {
        const bundled = JSON.parse(fs.readFileSync(BUNDLED_STORE_PATH, 'utf8')) as GraceHubStore;
        const normalized = normalizeStore(bundled);
        fs.writeFileSync(STORE_PATH, JSON.stringify(normalized, null, 2), 'utf8');
        return normalized;
      }
      const empty = createEmptyStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
      return empty;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as GraceHubStore;
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.donations)) {
      throw new Error('Invalid store format');
    }
    return normalizeStore(parsed);
  } catch {
    return createEmptyStore();
  }
}

let store: GraceHubStore = ensureDataFile();

function persistAndBroadcast(eventType: string, payload?: unknown): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tempPath, STORE_PATH);
  } catch (err) {
    console.warn('Unable to persist local JSON store (use Supabase for persistent storage):', err);
  }

  const message = `data: ${JSON.stringify({ type: eventType, payload, timestamp: new Date().toISOString() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

function addAudit(action: string, entityType: string, details: string, entityId?: string): void {
  const entry: AuditLog = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    actorName: store.currentUser.fullName || 'Administrator',
    actorRole: store.currentUser.roleLabel || 'Administrator',
    action,
    entityType,
    entityId,
    details,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs = [entry, ...store.auditLogs].slice(0, 200);
}

function addNotification(
  title: string,
  message: string,
  type: NotificationItem['type'],
): void {
  const note: NotificationItem = {
    id: `not-${crypto.randomUUID().slice(0, 8)}`,
    title,
    message,
    type,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  store.notifications = [note, ...store.notifications].slice(0, 60);
}

function safeRefNo(prefix: 'GH-DON' | 'GH-EXP'): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomInt(100000, 999999);
  return `${prefix}-${year}-${suffix}`;
}

// Validation schemas
const memberSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  gender: z.enum(['Male', 'Female', 'Other']).default('Other'),
  dateOfBirth: z.string().optional(),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(40),
  email: z.string().trim().email('Valid email is required').or(z.literal('')).default(''),
  address: z.string().max(200).optional(),
  occupation: z.string().max(100).optional(),
  emergencyContact: z.string().max(150).optional(),
  dateJoined: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ministry: z.string().trim().min(1).max(80).default('Unassigned'),
  branch: z.string().trim().min(1).max(80).default('Mamprobi Circuit'),
  status: z.enum(['Active', 'Inactive', 'New', 'Transferred', 'Archived']).default('New'),
  avatarUrl: z.string().optional(),
  notes: z.string().max(500).optional(),
});

const ministrySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(400),
  leaderName: z.string().trim().min(2).max(100),
  meetingSchedule: z.string().trim().min(2).max(100),
  location: z.string().trim().min(2).max(100),
  accentColor: z.enum(['purple', 'gold']).default('purple'),
  status: z.enum(['Active', 'Archived']).default('Active'),
  memberIds: z.array(z.string()).default([]),
  activities: z.array(z.string()).default([]),
});

const eventSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().max(600).default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().trim().min(1).max(30),
  endTime: z.string().trim().min(1).max(30),
  location: z.string().trim().min(2).max(120),
  category: z.enum(['Weekly', 'Youth', 'Outreach', 'Prayer', 'Bible Study', 'Conference', 'Ministry']),
  status: z.enum(['Scheduled', 'Ongoing', 'Completed', 'Cancelled']).default('Scheduled'),
  ministry: z.string().max(80).optional(),
  isRecurring: z.boolean().default(false),
  recurrenceRule: z.enum(['Weekly', 'Biweekly', 'Monthly']).optional(),
  colorScheme: z.enum(['purple', 'gold']).default('purple'),
  attendeesCount: z.number().int().min(0).default(0),
});

const donationSchema = z.object({
  memberId: z.string().optional(),
  donorName: z.string().trim().min(2).max(120),
  category: z.enum([
    'Tithes',
    'Offerings',
    'Special Projects',
    'General Donations',
    'Building Fund',
    'Missions',
    'Fundraising',
    'Other Contributions',
  ]),
  paymentMethod: z.enum(['Mobile Money', 'Bank Transfer', 'Cash', 'Cheque', 'Card', 'Other']),
  amount: z.number().positive('Amount must be greater than zero').max(100_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(400).optional(),
  autoVerify: z.boolean().optional(),
});

const expenseSchema = z.object({
  title: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(300),
  amount: z.number().positive().max(100_000_000),
  paymentMethod: z.enum(['Mobile Money', 'Bank Transfer', 'Cash', 'Cheque', 'Card', 'Other']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  approvedBy: z.string().trim().min(2).max(100),
  notes: z.string().max(1000).optional(),
});

const pledgeSchema = z.object({
  memberId: z.string().optional(),
  donorName: z.string().trim().min(2).max(120),
  projectName: z.string().trim().min(2).max(120),
  pledgedAmount: z.number().positive(),
  paidAmount: z.number().min(0).default(0),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const attendanceSchema = z.object({
  serviceName: z.string().trim().min(2).max(120),
  serviceType: z.enum(['Sunday Service', 'Midweek Service', 'Prayer Night', 'Youth Service', 'Special Service']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  branch: z.string().trim().min(1).max(80).default('Mamprobi Circuit'),
  presentMemberIds: z.array(z.string()),
  absentMemberIds: z.array(z.string()),
  visitorsCount: z.number().int().min(0).default(0),
  firstTimersCount: z.number().int().min(0).default(0),
  newMembersCount: z.number().int().min(0).default(0),
  notes: z.string().max(400).optional(),
});

const prayerSchema = z.object({
  memberId: z.string().optional(),
  requesterName: z.string().trim().min(2).max(120),
  category: z.enum(['Healing', 'Family', 'Guidance', 'Financial', 'Thanksgiving', 'Salvation', 'General']),
  title: z.string().trim().min(2).max(140),
  requestText: z.string().trim().min(4).max(1200),
  isConfidential: z.boolean().default(false),
  assignedTo: z.string().trim().max(100).default('Prayer Team'),
  internalNotes: z.string().max(600).default(''),
});

const sermonSchema = z.object({
  seriesId: z.string().optional(),
  title: z.string().trim().min(2).max(140),
  preacher: z.string().trim().min(2).max(100),
  bibleReference: z.string().trim().min(2).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  summary: z.string().max(500).default(''),
  notes: z.string().max(4000).default(''),
  audioUrl: z.string().max(300).optional(),
  videoUrl: z.string().max(300).optional(),
  status: z.enum(['Draft', 'Published', 'Archived']).default('Draft'),
  durationMinutes: z.number().int().min(1).max(300).default(35),
});

const sermonSeriesSchema = z.object({
  title: z.string().trim().min(2).max(120),
  theme: z.string().trim().min(2).max(120),
  scriptureFocus: z.string().trim().min(2).max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(600).default(''),
});

const volunteerSchema = z.object({
  memberId: z.string().optional(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(40),
  email: z.string().trim().email().or(z.literal('')).default(''),
  ministry: z.string().trim().min(2).max(80),
  skills: z.string().max(300).default(''),
  availability: z.string().trim().min(2).max(120),
  status: z.enum(['Active', 'On Leave', 'Inactive']).default('Active'),
});

const assignmentSchema = z.object({
  volunteerId: z.string().min(1),
  duty: z.string().trim().min(2).max(120),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  eventTitle: z.string().trim().min(2).max(120),
  status: z.enum(['Assigned', 'Confirmed', 'Completed']).default('Assigned'),
});

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Prevent caching on API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // --- Realtime SSE Stream ---
  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // --- Supabase Environment & Connectivity Check (never exposes secrets) ---
  app.get('/api/supabase-status', async (_req, res) => {
    const clientUrl = (process.env.VITE_SUPABASE_URL ?? '').trim();
    const clientAnon = (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
    const serverUrl = (process.env.SUPABASE_URL ?? clientUrl).trim();
    const serverAnon = (process.env.SUPABASE_ANON_KEY ?? clientAnon).trim();
    const serviceRole = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

    const env = {
      clientUrlConfigured: Boolean(clientUrl && clientUrl.startsWith('http')),
      clientAnonKeyConfigured: Boolean(clientAnon),
      serverUrlConfigured: Boolean(serverUrl && serverUrl.startsWith('http')),
      serverAnonKeyConfigured: Boolean(serverAnon),
      serverServiceRoleConfigured: Boolean(serviceRole),
    };

    const configured = env.serverUrlConfigured && (env.serverAnonKeyConfigured || env.serverServiceRoleConfigured);
    let reachable = false;
    let message = 'Supabase environment variables are not set in this runtime.';

    if (configured) {
      try {
        const sb = createClient(serverUrl, serviceRole || serverAnon, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error } = await sb.from('user_roles').select('code').limit(1);
        if (error) {
          message = `Supabase responded with an error: ${error.message}`;
        } else {
          reachable = true;
          message = 'Connected to Supabase PostgreSQL.';
        }
      } catch (err) {
        message = err instanceof Error ? err.message : 'Unable to reach Supabase.';
      }
    }

    res.json({ configured, env, reachable, message });
  });

  // --- Single-Admin Registration Lock & Setup (service-role strictly server-side) ---
  function getSupabaseAdminClient() {
    const serverUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();
    const serviceRole = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
    if (!serverUrl || !serverUrl.startsWith('http') || !serviceRole) {
      return null;
    }
    return createClient(serverUrl, serviceRole, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async function checkAccountLockState(adminSb: NonNullable<ReturnType<typeof getSupabaseAdminClient>>) {
    const [usersRes, churchesRes, profilesRes] = await Promise.all([
      adminSb.auth.admin.listUsers({ page: 1, perPage: 1 }),
      adminSb.from('churches').select('id', { count: 'exact', head: true }),
      adminSb.from('profiles').select('id', { count: 'exact', head: true }),
    ]);

    if (usersRes.error) throw new Error(usersRes.error.message);
    if (churchesRes.error) throw new Error(churchesRes.error.message);
    if (profilesRes.error) throw new Error(profilesRes.error.message);

    const hasAuthUser = (usersRes.data?.users?.length ?? 0) > 0;
    const hasChurch = (churchesRes.count ?? 0) > 0;
    const hasProfile = (profilesRes.count ?? 0) > 0;

    return {
      hasAuthUser,
      hasChurch,
      hasProfile,
      accountExists: hasAuthUser || hasChurch || hasProfile,
      registrationOpen: !hasAuthUser && !hasChurch && !hasProfile,
    };
  }

  const registerAdminSchema = z.object({
    churchName: z.string().trim().min(2, 'Church name is required').max(120),
    fullName: z.string().trim().min(2, 'Administrator full name is required').max(100),
    phone: z.string().trim().max(40).optional().default(''),
    email: z.string().trim().email('Valid email address is required').max(160),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  });

  const setupWorkspaceSchema = z.object({
    churchName: z.string().trim().min(2, 'Church name is required').max(120),
    fullName: z.string().trim().min(2, 'Administrator full name is required').max(100),
    phone: z.string().trim().max(40).optional().default(''),
  });

  let registrationInFlight = false;

  app.get('/api/auth/registration-status', async (_req, res) => {
    const adminSb = getSupabaseAdminClient();
    if (!adminSb) {
      res.json({
        configured: false,
        accountExists: false,
        registrationOpen: false,
        message: 'Server-side registration lock is unavailable because SUPABASE_SERVICE_ROLE_KEY is not configured.',
      });
      return;
    }
    try {
      const state = await checkAccountLockState(adminSb);
      res.json({
        configured: true,
        accountExists: state.accountExists,
        registrationOpen: state.registrationOpen,
        message: state.registrationOpen
          ? 'Initial administrator setup is open. Registration will permanently lock once created.'
          : 'An administrator account already exists. Public registration is closed.',
      });
    } catch (err) {
      res.status(503).json({
        configured: true,
        accountExists: true,
        registrationOpen: false,
        message: err instanceof Error ? err.message : 'Unable to verify registration status.',
      });
    }
  });

  app.post('/api/auth/register-admin', async (req, res) => {
    const adminSb = getSupabaseAdminClient();
    if (!adminSb) {
      res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY is required on the server for one-time admin setup.' });
      return;
    }
    const parsed = registerAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
      return;
    }
    if (registrationInFlight) {
      res.status(409).json({ error: 'Administrator registration is already in progress. Please wait.' });
      return;
    }

    registrationInFlight = true;
    let createdUserId: string | null = null;
    try {
      const state = await checkAccountLockState(adminSb);
      if (!state.registrationOpen) {
        res.status(403).json({
          error: 'An administrator account already exists. Public registration is permanently closed.',
          registrationClosed: true,
        });
        return;
      }

      const { churchName, fullName, phone, email, password } = parsed.data;
      const { data: userRes, error: createUserErr } = await adminSb.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          church_name: churchName,
        },
      });
      if (createUserErr || !userRes.user) {
        res.status(400).json({ error: createUserErr?.message ?? 'Unable to create administrator account.' });
        return;
      }
      createdUserId = userRes.user.id;
      const churchId = crypto.randomUUID();

      const { error: churchErr } = await adminSb.from('churches').insert({
        id: churchId,
        name: churchName,
        tagline: 'Empowering Churches Through Technology',
        currency: 'GHS',
        currency_symbol: 'GH₵',
        timezone: 'Africa/Accra',
      });
      if (churchErr) throw new Error(churchErr.message);

      const { error: profErr } = await adminSb.from('profiles').insert({
        id: createdUserId,
        church_id: churchId,
        full_name: fullName,
        email,
        phone,
        role_code: 'super_admin',
        is_active: true,
      });
      if (profErr) {
        await adminSb.from('churches').delete().eq('id', churchId);
        throw new Error(profErr.message);
      }

      const { error: settingsErr } = await adminSb.from('church_settings').insert({
        church_id: churchId,
        notifications_enabled: true,
        email_alerts: true,
        sms_alerts: false,
        auto_receipt_generation: true,
        require_donation_verification: false,
        backup_frequency: 'daily',
      });
      if (settingsErr) throw new Error(settingsErr.message);

      res.status(201).json({ created: true, registrationClosed: true });
    } catch (err) {
      if (createdUserId) {
        await adminSb.auth.admin.deleteUser(createdUserId).catch(() => undefined);
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to complete initial admin setup.' });
    } finally {
      registrationInFlight = false;
    }
  });

  app.post('/api/auth/setup-workspace', async (req, res) => {
    const adminSb = getSupabaseAdminClient();
    if (!adminSb) {
      res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY is required on the server to initialize the church workspace.' });
      return;
    }
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token.' });
      return;
    }
    const parsed = setupWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid workspace details.' });
      return;
    }

    const { data: userData, error: userErr } = await adminSb.auth.getUser(token);
    if (userErr || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    const user = userData.user;

    if (registrationInFlight) {
      res.status(409).json({ error: 'Workspace initialization is already in progress.' });
      return;
    }

    registrationInFlight = true;
    try {
      const [churchesRes, existingProfileRes] = await Promise.all([
        adminSb.from('churches').select('id', { count: 'exact', head: true }),
        adminSb.from('profiles').select('id, church_id').eq('id', user.id).maybeSingle(),
      ]);
      if (churchesRes.error) throw new Error(churchesRes.error.message);
      if (existingProfileRes.error) throw new Error(existingProfileRes.error.message);

      if (existingProfileRes.data?.church_id) {
        res.status(409).json({ error: 'Your workspace is already initialized.' });
        return;
      }
      if ((churchesRes.count ?? 0) > 0) {
        res.status(403).json({ error: 'A church workspace already exists. Additional workspaces cannot be created.' });
        return;
      }

      const churchId = crypto.randomUUID();
      const { error: churchErr } = await adminSb.from('churches').insert({
        id: churchId,
        name: parsed.data.churchName,
        tagline: 'Empowering Churches Through Technology',
        currency: 'GHS',
        currency_symbol: 'GH₵',
        timezone: 'Africa/Accra',
      });
      if (churchErr) throw new Error(churchErr.message);

      const { error: profErr } = await adminSb.from('profiles').upsert({
        id: user.id,
        church_id: churchId,
        full_name: parsed.data.fullName,
        email: user.email ?? '',
        phone: parsed.data.phone,
        role_code: 'super_admin',
        is_active: true,
        updated_at: new Date().toISOString(),
      });
      if (profErr) {
        await adminSb.from('churches').delete().eq('id', churchId);
        throw new Error(profErr.message);
      }

      const { error: settingsErr } = await adminSb.from('church_settings').upsert({
        church_id: churchId,
        notifications_enabled: true,
        email_alerts: true,
        sms_alerts: false,
        auto_receipt_generation: true,
        require_donation_verification: false,
        backup_frequency: 'daily',
      });
      if (settingsErr) throw new Error(settingsErr.message);

      res.status(201).json({ initialized: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to initialize church workspace.' });
    } finally {
      registrationInFlight = false;
    }
  });

  // --- Bootstrap Full Store ---
  app.get('/api/store', (_req, res) => {
    const supabaseConfigured = Boolean(
      (process.env.VITE_SUPABASE_URL ?? '').trim().startsWith('http') &&
        (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    );
    let responseStore = store;
    try {
      const finPath = path.resolve(DATA_DIR, 'nazareth-finance-store.json');
      if (fs.existsSync(finPath)) {
        const fin = JSON.parse(fs.readFileSync(finPath, 'utf8'));
        const incomeRows = Array.isArray(fin?.incomeRecords) ? fin.incomeRecords : [];
        const expenseRows = Array.isArray(fin?.expenseRequests) ? fin.expenseRequests : [];
        responseStore = {
          ...store,
          donations: mergeFinanceIncomeIntoDonations(store.donations, incomeRows),
          expenses: mergeFinanceExpensesIntoExpenses(store.expenses, expenseRows),
        };
      }
    } catch {
      // Ignore missing or unreadable local finance snapshot
    }
    res.json({
      store: responseStore,
      backendMode: supabaseConfigured ? 'supabase' : 'local_express_json',
      supabaseConfigured,
      supabaseEnv: {
        clientUrlConfigured: Boolean((process.env.VITE_SUPABASE_URL ?? '').trim().startsWith('http')),
        clientAnonKeyConfigured: Boolean((process.env.VITE_SUPABASE_ANON_KEY ?? '').trim()),
        serverUrlConfigured: Boolean((process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim().startsWith('http')),
        serverAnonKeyConfigured: Boolean((process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? '').trim()),
        serverServiceRoleConfigured: Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()),
      },
    });
  });

  // --- Members ---
  app.post('/api/members', (req, res) => {
    const parsed = memberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid member data' });
      return;
    }
    const id = `mem-${crypto.randomUUID().slice(0, 8)}`;
    const newMember = {
      ...parsed.data,
      id,
      dateJoined: parsed.data.dateJoined ?? new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    store.members = [newMember, ...store.members];
    addAudit('REGISTERED_MEMBER', 'member', `Registered ${newMember.firstName} ${newMember.lastName} (${newMember.branch})`, id);
    addNotification('New member registered', `${newMember.firstName} ${newMember.lastName} joined ${newMember.branch} · ${newMember.ministry}.`, 'member');
    persistAndBroadcast('member_created', newMember);
    res.status(201).json({ member: newMember, store });
  });

  app.post('/api/members/import', (req, res) => {
    const rows = Array.isArray(req.body?.members) ? req.body.members : [];
    const created = [];
    for (const row of rows.slice(0, 200)) {
      const parsed = memberSchema.safeParse(row);
      if (parsed.success) {
        const item = {
          ...parsed.data,
          id: `mem-${crypto.randomUUID().slice(0, 8)}`,
          dateJoined: parsed.data.dateJoined ?? new Date().toISOString().slice(0, 10),
          createdAt: new Date().toISOString(),
        };
        store.members.unshift(item);
        created.push(item);
      }
    }
    if (created.length > 0) {
      addAudit('IMPORTED_MEMBERS', 'member', `Imported ${created.length} member records from CSV.`);
      addNotification('Members imported', `${created.length} member records were added.`, 'member');
      persistAndBroadcast('members_imported', { count: created.length });
    }
    res.status(201).json({ count: created.length, store });
  });

  app.patch('/api/members/:id', (req, res) => {
    const idx = store.members.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    const parsed = memberSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' });
      return;
    }
    store.members[idx] = { ...store.members[idx], ...parsed.data };
    const updated = store.members[idx];
    addAudit('UPDATED_MEMBER', 'member', `Updated profile for ${updated.firstName} ${updated.lastName}`, updated.id);
    persistAndBroadcast('member_updated', updated);
    res.json({ member: updated, store });
  });

  app.delete('/api/members/:id', (req, res) => {
    const existing = store.members.find((m) => m.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    store.members = store.members.filter((m) => m.id !== req.params.id);
    addAudit('DELETED_MEMBER', 'member', `Removed member ${existing.firstName} ${existing.lastName}`, existing.id);
    persistAndBroadcast('member_deleted', { id: existing.id });
    res.json({ store });
  });

  // --- Ministries ---
  app.post('/api/ministries', (req, res) => {
    const parsed = ministrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ministry data' });
      return;
    }
    const item = { ...parsed.data, id: `min-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date().toISOString() };
    store.ministries = [item, ...store.ministries];
    addAudit('CREATED_MINISTRY', 'ministry', `Created ministry ${item.name}`, item.id);
    persistAndBroadcast('ministry_created', item);
    res.status(201).json({ ministry: item, store });
  });

  app.patch('/api/ministries/:id', (req, res) => {
    const idx = store.ministries.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ministry not found' });
      return;
    }
    const parsed = ministrySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ministry update' });
      return;
    }
    store.ministries[idx] = { ...store.ministries[idx], ...parsed.data };
    addAudit('UPDATED_MINISTRY', 'ministry', `Updated ministry ${store.ministries[idx].name}`, req.params.id);
    persistAndBroadcast('ministry_updated', store.ministries[idx]);
    res.json({ ministry: store.ministries[idx], store });
  });

  app.delete('/api/ministries/:id', (req, res) => {
    const target = store.ministries.find((m) => m.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Ministry not found' });
      return;
    }
    store.ministries = store.ministries.filter((m) => m.id !== req.params.id);
    addAudit('DELETED_MINISTRY', 'ministry', `Removed ministry ${target.name}`, target.id);
    persistAndBroadcast('ministry_deleted', { id: target.id });
    res.json({ store });
  });

  // --- Events ---
  app.post('/api/events', (req, res) => {
    const parsed = eventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid event data' });
      return;
    }
    const item = { ...parsed.data, id: `evt-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date().toISOString() };
    store.events = [item, ...store.events].sort((a, b) => a.date.localeCompare(b.date));
    addAudit('CREATED_EVENT', 'event', `Scheduled ${item.title} on ${item.date}`, item.id);
    addNotification('New event scheduled', `${item.title} · ${item.date} at ${item.location}.`, 'event');
    persistAndBroadcast('event_created', item);
    res.status(201).json({ event: item, store });
  });

  app.patch('/api/events/:id', (req, res) => {
    const idx = store.events.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    const parsed = eventSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid event update' });
      return;
    }
    store.events[idx] = { ...store.events[idx], ...parsed.data };
    store.events.sort((a, b) => a.date.localeCompare(b.date));
    addAudit('UPDATED_EVENT', 'event', `Updated event ${store.events[idx].title}`, req.params.id);
    persistAndBroadcast('event_updated', store.events[idx]);
    res.json({ event: store.events[idx], store });
  });

  app.delete('/api/events/:id', (req, res) => {
    const target = store.events.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    store.events = store.events.filter((e) => e.id !== req.params.id);
    addAudit('DELETED_EVENT', 'event', `Deleted event ${target.title}`, target.id);
    persistAndBroadcast('event_deleted', { id: target.id });
    res.json({ store });
  });

  // --- Donations (Auditable & Verification-gated) ---
  app.post('/api/donations', (req, res) => {
    const parsed = donationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid donation payload' });
      return;
    }
    const now = new Date().toISOString();
    const donation: Donation = {
      id: `don-${crypto.randomUUID().slice(0, 8)}`,
      memberId: parsed.data.memberId,
      donorName: parsed.data.donorName,
      category: parsed.data.category,
      paymentMethod: parsed.data.paymentMethod,
      amount: parsed.data.amount,
      currency: store.churchSettings.currency,
      referenceNo: safeRefNo('GH-DON'),
      date: parsed.data.date,
      notes: parsed.data.notes,
      createdAt: now,
      verificationStatus: 'Verified',
      verifiedBy: store.currentUser.fullName || 'Administrator',
      verifiedAt: now,
    };
    store.donations = [donation, ...store.donations];
    addAudit(
      'RECORDED_DONATION',
      'donation',
      `Recorded and auto-verified ${donation.category} of GH₵ ${donation.amount.toLocaleString()} from ${donation.donorName} (${donation.referenceNo})`,
      donation.id,
    );
    addNotification(
      'Donation recorded & verified',
      `${donation.donorName} gave GH₵ ${donation.amount.toLocaleString()} via ${donation.paymentMethod} (${donation.category}).`,
      'donation',
    );
    persistAndBroadcast('donation_created', donation);
    res.status(201).json({ donation, store });
  });

  app.post('/api/donations/:id/verify', (req, res) => {
    const idx = store.donations.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Donation not found' });
      return;
    }
    const decision = req.body?.status === 'Rejected' ? 'Rejected' : 'Verified';
    store.donations[idx] = {
      ...store.donations[idx],
      verificationStatus: decision,
      verifiedBy: store.currentUser.fullName || 'Administrator',
      verifiedAt: new Date().toISOString(),
    };
    const item = store.donations[idx];
    addAudit(
      decision === 'Verified' ? 'VERIFIED_DONATION' : 'REJECTED_DONATION',
      'donation',
      `${decision} ${item.referenceNo} — GH₵ ${item.amount.toLocaleString()} from ${item.donorName}`,
      item.id,
    );
    addNotification(`Donation ${decision.toLowerCase()}`, `${item.referenceNo} (${item.donorName}) marked as ${decision}.`, 'donation');
    persistAndBroadcast('donation_verified', item);
    res.json({ donation: item, store });
  });

  // --- Expenses ---
  app.post('/api/expenses', (req, res) => {
    const parsed = expenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense payload' });
      return;
    }
    const expense = {
      ...parsed.data,
      id: `exp-${crypto.randomUUID().slice(0, 8)}`,
      referenceNo: safeRefNo('GH-EXP'),
      createdAt: new Date().toISOString(),
    };
    store.expenses = [expense, ...store.expenses];
    addAudit('RECORDED_EXPENSE', 'expense', `Recorded expense "${expense.title}" — GH₵ ${expense.amount.toLocaleString()}`, expense.id);
    persistAndBroadcast('expense_created', expense);
    res.status(201).json({ expense, store });
  });

  // --- Pledges ---
  app.post('/api/pledges', (req, res) => {
    const parsed = pledgeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid pledge data' });
      return;
    }
    const status = parsed.data.paidAmount >= parsed.data.pledgedAmount ? 'Fulfilled' : 'Active';
    const pledge = {
      ...parsed.data,
      id: `plg-${crypto.randomUUID().slice(0, 8)}`,
      status: status as 'Active' | 'Fulfilled',
      createdAt: new Date().toISOString(),
    };
    store.pledges = [pledge, ...store.pledges];
    addAudit('RECORDED_PLEDGE', 'pledge', `${pledge.donorName} pledged GH₵ ${pledge.pledgedAmount.toLocaleString()} to ${pledge.projectName}`, pledge.id);
    persistAndBroadcast('pledge_created', pledge);
    res.status(201).json({ pledge, store });
  });

  app.post('/api/pledges/:id/payment', (req, res) => {
    const idx = store.pledges.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pledge not found' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero' });
      return;
    }
    const target = store.pledges[idx];
    const paidAmount = Math.min(target.pledgedAmount, target.paidAmount + amount);
    const status = paidAmount >= target.pledgedAmount ? 'Fulfilled' : target.status;
    store.pledges[idx] = { ...target, paidAmount, status };
    addAudit('PLEDGE_PAYMENT', 'pledge', `Logged GH₵ ${amount.toLocaleString()} payment on ${target.projectName} (${target.donorName})`, target.id);
    persistAndBroadcast('pledge_updated', store.pledges[idx]);
    res.json({ pledge: store.pledges[idx], store });
  });

  // --- Attendance ---
  app.post('/api/attendance', (req, res) => {
    const parsed = attendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid attendance data' });
      return;
    }
    const rec = {
      ...parsed.data,
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      totalRegisteredSnapshot: store.members.filter((m) => m.status !== 'Archived').length,
      createdAt: new Date().toISOString(),
    };
    store.attendance = [rec, ...store.attendance];
    addAudit('RECORDED_ATTENDANCE', 'attendance', `Recorded attendance for ${rec.serviceName} (${rec.presentMemberIds.length} present)`, rec.id);
    persistAndBroadcast('attendance_created', rec);
    res.status(201).json({ record: rec, store });
  });

  // --- Prayer Requests ---
  app.post('/api/prayer-requests', (req, res) => {
    const parsed = prayerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prayer request' });
      return;
    }
    const item = {
      ...parsed.data,
      id: `pr-${crypto.randomUUID().slice(0, 8)}`,
      status: 'New' as const,
      date: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    store.prayerRequests = [item, ...store.prayerRequests];
    addAudit('SUBMITTED_PRAYER', 'prayer_request', `Logged prayer request: ${item.title}${item.isConfidential ? ' (Confidential)' : ''}`, item.id);
    addNotification('New prayer request received', item.isConfidential ? 'Confidential pastoral prayer request submitted.' : `${item.requesterName}: ${item.title}`, 'prayer');
    persistAndBroadcast('prayer_created', item);
    res.status(201).json({ prayerRequest: item, store });
  });

  app.patch('/api/prayer-requests/:id', (req, res) => {
    const idx = store.prayerRequests.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Prayer request not found' });
      return;
    }
    const updateSchema = z.object({
      status: z.enum(['New', 'Under Prayer', 'In Progress', 'Answered', 'Archived']).optional(),
      assignedTo: z.string().max(100).optional(),
      internalNotes: z.string().max(600).optional(),
      isConfidential: z.boolean().optional(),
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prayer update' });
      return;
    }
    store.prayerRequests[idx] = { ...store.prayerRequests[idx], ...parsed.data };
    addAudit('UPDATED_PRAYER', 'prayer_request', `Updated prayer request ${store.prayerRequests[idx].title} to ${store.prayerRequests[idx].status}`, req.params.id);
    persistAndBroadcast('prayer_updated', store.prayerRequests[idx]);
    res.json({ prayerRequest: store.prayerRequests[idx], store });
  });

  // --- Sermons & Series ---
  app.post('/api/sermon-series', (req, res) => {
    const parsed = sermonSeriesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sermon series data' });
      return;
    }
    const item = { ...parsed.data, id: `ser-s-${crypto.randomUUID().slice(0, 6)}` };
    store.sermonSeries = [item, ...store.sermonSeries];
    addAudit('CREATED_SERMON_SERIES', 'sermon_series', `Created sermon series "${item.title}"`, item.id);
    persistAndBroadcast('series_created', item);
    res.status(201).json({ series: item, store });
  });

  app.post('/api/sermons', (req, res) => {
    const parsed = sermonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sermon data' });
      return;
    }
    const item = { ...parsed.data, id: `ser-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date().toISOString() };
    store.sermons = [item, ...store.sermons];
    addAudit('CREATED_SERMON', 'sermon', `Added sermon "${item.title}" (${item.bibleReference})`, item.id);
    persistAndBroadcast('sermon_created', item);
    res.status(201).json({ sermon: item, store });
  });

  app.patch('/api/sermons/:id', (req, res) => {
    const idx = store.sermons.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Sermon not found' });
      return;
    }
    const parsed = sermonSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sermon update' });
      return;
    }
    store.sermons[idx] = { ...store.sermons[idx], ...parsed.data };
    addAudit('UPDATED_SERMON', 'sermon', `Updated sermon "${store.sermons[idx].title}"`, req.params.id);
    persistAndBroadcast('sermon_updated', store.sermons[idx]);
    res.json({ sermon: store.sermons[idx], store });
  });

  // --- Volunteers ---
  app.post('/api/volunteers', (req, res) => {
    const parsed = volunteerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid volunteer data' });
      return;
    }
    const item = {
      ...parsed.data,
      id: `vol-${crypto.randomUUID().slice(0, 8)}`,
      dutiesCompleted: 0,
      createdAt: new Date().toISOString(),
    };
    store.volunteers = [item, ...store.volunteers];
    addAudit('REGISTERED_VOLUNTEER', 'volunteer', `Registered volunteer ${item.fullName} for ${item.ministry}`, item.id);
    persistAndBroadcast('volunteer_created', item);
    res.status(201).json({ volunteer: item, store });
  });

  app.post('/api/volunteer-assignments', (req, res) => {
    const parsed = assignmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid assignment data' });
      return;
    }
    const item = { ...parsed.data, id: `va-${crypto.randomUUID().slice(0, 8)}` };
    store.volunteerAssignments = [item, ...store.volunteerAssignments];
    addAudit('ASSIGNED_VOLUNTEER', 'volunteer_assignment', `Assigned duty "${item.duty}" for ${item.eventTitle}`, item.id);
    persistAndBroadcast('assignment_created', item);
    res.status(201).json({ assignment: item, store });
  });

  // --- Notifications ---
  app.post('/api/notifications/mark-all-read', (_req, res) => {
    store.notifications = store.notifications.map((n) => ({ ...n, isRead: true }));
    persistAndBroadcast('notifications_read');
    res.json({ store });
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    store.notifications = store.notifications.map((n) =>
      n.id === req.params.id ? { ...n, isRead: true } : n,
    );
    persistAndBroadcast('notifications_read');
    res.json({ store });
  });

  // --- Settings & Profile ---
  app.patch('/api/settings', (req, res) => {
    const s = req.body;
    if (!s || typeof s !== 'object') {
      res.status(400).json({ error: 'Invalid settings payload' });
      return;
    }
    store.churchSettings = {
      ...store.churchSettings,
      churchName: typeof s.churchName === 'string' && s.churchName.trim() ? s.churchName.trim() : store.churchSettings.churchName,
      tagline: typeof s.tagline === 'string' ? s.tagline : store.churchSettings.tagline,
      address: typeof s.address === 'string' ? s.address : store.churchSettings.address,
      phone: typeof s.phone === 'string' ? s.phone : store.churchSettings.phone,
      email: typeof s.email === 'string' ? s.email : store.churchSettings.email,
      website: typeof s.website === 'string' ? s.website : store.churchSettings.website,
      currency: typeof s.currency === 'string' ? s.currency : store.churchSettings.currency,
      currencySymbol: typeof s.currencySymbol === 'string' ? s.currencySymbol : store.churchSettings.currencySymbol,
      timezone: typeof s.timezone === 'string' ? s.timezone : store.churchSettings.timezone,
      notificationsEnabled: typeof s.notificationsEnabled === 'boolean' ? s.notificationsEnabled : store.churchSettings.notificationsEnabled,
      emailAlerts: typeof s.emailAlerts === 'boolean' ? s.emailAlerts : store.churchSettings.emailAlerts,
      smsAlerts: typeof s.smsAlerts === 'boolean' ? s.smsAlerts : store.churchSettings.smsAlerts,
      autoReceiptGeneration: typeof s.autoReceiptGeneration === 'boolean' ? s.autoReceiptGeneration : store.churchSettings.autoReceiptGeneration,
      requireDonationVerification: typeof s.requireDonationVerification === 'boolean' ? s.requireDonationVerification : store.churchSettings.requireDonationVerification,
      backupFrequency: ['daily', 'weekly', 'monthly'].includes(s.backupFrequency) ? s.backupFrequency : store.churchSettings.backupFrequency,
    };
    addAudit('UPDATED_SETTINGS', 'settings', 'Updated church configuration settings.');
    persistAndBroadcast('settings_updated');
    res.json({ store });
  });

  app.post('/api/settings/branches', (req, res) => {
    const branchSchema = z.object({
      name: z.string().trim().min(2).max(80),
      location: z.string().trim().min(2).max(120),
      pastorName: z.string().trim().min(2).max(100),
      phone: z.string().trim().min(7).max(40),
      isMain: z.boolean().default(false),
    });
    const parsed = branchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid branch data' });
      return;
    }
    const branch = { ...parsed.data, id: `br-${crypto.randomUUID().slice(0, 6)}` };
    store.churchSettings.branches = [...store.churchSettings.branches, branch];
    addAudit('ADDED_BRANCH', 'settings', `Added church branch ${branch.name}`, branch.id);
    persistAndBroadcast('settings_updated');
    res.status(201).json({ branch, store });
  });

  app.patch('/api/profile', (req, res) => {
    const profSchema = z.object({
      fullName: z.string().trim().min(2).max(80).optional(),
      email: z.string().trim().email().optional(),
      phone: z.string().trim().min(7).max(40).optional(),
      roleCode: z.enum([
        'super_admin',
        'church_admin',
        'pastor',
        'finance_officer',
        'ministry_leader',
        'attendance_officer',
        'volunteer_coordinator',
      ]).optional(),
      roleLabel: z.string().trim().max(60).optional(),
    });
    const parsed = profSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile payload' });
      return;
    }
    store.currentUser = { ...store.currentUser, ...parsed.data };
    store.users = store.users.map((u) => (u.id === store.currentUser.id ? { ...store.currentUser } : u));
    addAudit('UPDATED_PROFILE', 'profile', `Updated administrator profile for ${store.currentUser.fullName}`);
    persistAndBroadcast('profile_updated');
    res.json({ store });
  });

  // --- Invite / Add Staff & Assign Role (Real-Time) ---
  const STAFF_ROLE_CODES = [
    'super_admin',
    'church_admin',
    'pastor',
    'finance_officer',
    'finance_manager',
    'accountant',
    'cashier',
    'treasurer',
    'auditor',
    'ministry_leader',
    'attendance_officer',
    'volunteer_coordinator',
  ] as const;

  const FINANCE_ONLY_ROLE_SET = new Set<string>([
    'finance_manager',
    'accountant',
    'cashier',
    'treasurer',
    'auditor',
  ]);

  const STAFF_ROLE_LABEL_MAP: Record<string, string> = {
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

  async function requireAdminCaller(req: Request, res: Response) {
    const adminSb = getSupabaseAdminClient();
    if (!adminSb) return { adminSb: null, caller: null };

    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required to manage staff accounts.' });
      return null;
    }
    const { data: userData, error: userErr } = await adminSb.auth.getUser(token);
    if (userErr || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return null;
    }
    const { data: prof, error: profErr } = await adminSb
      .from('profiles')
      .select('id, church_id, full_name, email, role_code, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profErr || !prof || !prof.church_id || !prof.is_active) {
      res.status(403).json({ error: 'Active church administrator profile required.' });
      return null;
    }
    if (!['super_admin', 'church_admin'].includes(prof.role_code)) {
      res.status(403).json({ error: 'Only Super Administrators and Church Admins can manage staff and roles.' });
      return null;
    }
    return { adminSb, caller: prof };
  }

  app.post('/api/users', async (req, res) => {
    const userSchema = z.object({
      fullName: z.string().trim().min(2, 'Full name is required').max(80),
      email: z.string().trim().email('Valid email address is required'),
      phone: z.string().trim().max(40).optional().default(''),
      roleCode: z.enum(STAFF_ROLE_CODES),
      roleLabel: z.string().trim().min(2).max(60).optional(),
      branch: z.string().trim().min(1).max(80).default('Mamprobi Circuit'),
      password: z.string().optional(),
    });
    const parsed = userSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid staff details.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const roleLabel = parsed.data.roleLabel || STAFF_ROLE_LABEL_MAP[parsed.data.roleCode] || parsed.data.roleCode;
    const rawPassword = (parsed.data.password ?? '').trim();
    if (rawPassword && rawPassword.length < 8) {
      res.status(400).json({ error: 'Temporary password must be at least 8 characters long.' });
      return;
    }

    const authCheck = await requireAdminCaller(req, res);
    if (!authCheck) return;
    const { adminSb, caller } = authCheck;

    // Local unconfigured mode (no Supabase service role key)
    if (!adminSb || !caller) {
      const existingLocal = store.users.find((u) => u.email.toLowerCase() === email);
      const nowIso = new Date().toISOString();
      const targetUser = existingLocal
        ? {
            ...existingLocal,
            fullName: parsed.data.fullName,
            phone: parsed.data.phone || existingLocal.phone,
            roleCode: parsed.data.roleCode,
            roleLabel,
            branch: parsed.data.branch,
            isActive: true,
            lastActive: nowIso,
          }
        : {
            id: `usr-${crypto.randomUUID().slice(0, 8)}`,
            fullName: parsed.data.fullName,
            email,
            phone: parsed.data.phone || '',
            roleCode: parsed.data.roleCode,
            roleLabel,
            branch: parsed.data.branch,
            isActive: true,
            lastActive: nowIso,
          };
      store.users = existingLocal
        ? store.users.map((u) => (u.id === existingLocal.id ? targetUser : u))
        : [...store.users, targetUser];
      addAudit(
        existingLocal ? 'UPDATED_USER_ROLE' : 'INVITED_USER',
        'user',
        `${existingLocal ? 'Updated' : 'Added'} ${targetUser.fullName} as ${targetUser.roleLabel}`,
        targetUser.id,
      );
      persistAndBroadcast('user_created', targetUser);
      res.status(existingLocal ? 200 : 201).json({ user: targetUser, store, invitedByEmail: false });
      return;
    }

    try {
      // 1) Look up if profile already exists in this church or another auth account
      const { data: existingProfile } = await adminSb
        .from('profiles')
        .select('id, church_id, email, full_name')
        .ilike('email', email)
        .maybeSingle();

      if (existingProfile && existingProfile.church_id && existingProfile.church_id !== caller.church_id) {
        res.status(409).json({ error: 'This email is already registered under another church workspace.' });
        return;
      }

      let targetUserId = existingProfile?.id ?? '';
      let invitedByEmail = false;

      if (!targetUserId) {
        if (rawPassword) {
          const { data: createdAuth, error: createErr } = await adminSb.auth.admin.createUser({
            email,
            password: rawPassword,
            email_confirm: true,
            user_metadata: { full_name: parsed.data.fullName },
          });
          if (createErr) {
            // If user already exists in auth.users without a profile row, locate them by listing
            const msg = createErr.message.toLowerCase();
            if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
              const { data: listed } = await adminSb.auth.admin.listUsers({ page: 1, perPage: 200 });
              const found = listed?.users?.find((u) => (u.email ?? '').toLowerCase() === email);
              if (!found) {
                res.status(409).json({ error: 'An account with this email already exists in authentication. Check Supabase Auth users.' });
                return;
              }
              targetUserId = found.id;
            } else {
              res.status(400).json({ error: createErr.message });
              return;
            }
          } else if (createdAuth.user) {
            targetUserId = createdAuth.user.id;
          }
        } else {
          const { data: invitedAuth, error: invErr } = await adminSb.auth.admin.inviteUserByEmail(email, {
            data: { full_name: parsed.data.fullName },
          });
          if (invErr) {
            const msg = invErr.message.toLowerCase();
            if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
              const { data: listed } = await adminSb.auth.admin.listUsers({ page: 1, perPage: 200 });
              const found = listed?.users?.find((u) => (u.email ?? '').toLowerCase() === email);
              if (!found) {
                res.status(409).json({ error: 'Account already exists. Provide a new email or manage their existing role.' });
                return;
              }
              targetUserId = found.id;
            } else {
              res.status(400).json({ error: invErr.message });
              return;
            }
          } else if (invitedAuth.user) {
            targetUserId = invitedAuth.user.id;
            invitedByEmail = true;
          }
        }
      }

      if (!targetUserId) {
        res.status(500).json({ error: 'Could not resolve user ID for the new staff member.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { error: upsertProfErr } = await adminSb.from('profiles').upsert(
        {
          id: targetUserId,
          church_id: caller.church_id,
          full_name: parsed.data.fullName,
          email,
          phone: parsed.data.phone || null,
          role_code: parsed.data.roleCode,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: 'id' },
      );
      if (upsertProfErr) {
        throw new Error(upsertProfErr.message);
      }

      // Sync Finance Portal role assignment automatically when assigning a finance role
      if (FINANCE_ONLY_ROLE_SET.has(parsed.data.roleCode)) {
        await adminSb.from('finance_role_assignments').upsert(
          {
            church_id: caller.church_id,
            user_id: targetUserId,
            full_name: parsed.data.fullName,
            email,
            phone: parsed.data.phone || null,
            finance_role: parsed.data.roleCode,
            status: 'Active',
            invited_by: caller.id,
            updated_at: nowIso,
          },
          { onConflict: 'church_id,email' },
        );
      }

      await adminSb.from('audit_logs').insert({
        church_id: caller.church_id,
        actor_id: caller.id,
        actor_name: caller.full_name || caller.email || 'Administrator',
        actor_role: STAFF_ROLE_LABEL_MAP[caller.role_code] || caller.role_code,
        action: existingProfile ? 'UPDATED_USER_ROLE' : 'INVITED_USER',
        entity_type: 'profile',
        entity_id: targetUserId,
        details: { message: `${existingProfile ? 'Updated' : 'Added'} ${parsed.data.fullName} (${email}) as ${roleLabel}` },
      });

      const userOut = {
        id: targetUserId,
        fullName: parsed.data.fullName,
        email,
        phone: parsed.data.phone || '',
        roleCode: parsed.data.roleCode,
        roleLabel,
        branch: parsed.data.branch,
        isActive: true,
        lastActive: nowIso,
      };
      broadcastSseEvent('user_created', userOut);
      res.status(existingProfile ? 200 : 201).json({ user: userOut, invitedByEmail });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to add staff member.' });
    }
  });

  app.patch('/api/users/:id', async (req, res) => {
    const updateSchema = z.object({
      roleCode: z.enum(STAFF_ROLE_CODES).optional(),
      isActive: z.boolean().optional(),
      fullName: z.string().trim().min(2).max(80).optional(),
      phone: z.string().trim().max(40).optional(),
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid role update payload.' });
      return;
    }

    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'User ID is required.' });
      return;
    }

    const authCheck = await requireAdminCaller(req, res);
    if (!authCheck) return;
    const { adminSb, caller } = authCheck;

    // Local unconfigured mode
    if (!adminSb || !caller) {
      const target = store.users.find((u) => u.id === targetId);
      if (!target) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }
      const nextRole = parsed.data.roleCode ?? target.roleCode;
      const updated = {
        ...target,
        fullName: parsed.data.fullName ?? target.fullName,
        phone: parsed.data.phone ?? target.phone,
        roleCode: nextRole,
        roleLabel: STAFF_ROLE_LABEL_MAP[nextRole] || nextRole,
        isActive: parsed.data.isActive ?? target.isActive,
        lastActive: new Date().toISOString(),
      };
      store.users = store.users.map((u) => (u.id === targetId ? updated : u));
      addAudit('UPDATED_USER_ROLE', 'user', `Updated ${updated.fullName} (${updated.roleLabel}, ${updated.isActive ? 'Active' : 'Suspended'})`, targetId);
      persistAndBroadcast('user_updated', updated);
      res.json({ user: updated, store });
      return;
    }

    if (targetId === caller.id) {
      if (parsed.data.isActive === false) {
        res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
        return;
      }
      if (parsed.data.roleCode && !['super_admin', 'church_admin'].includes(parsed.data.roleCode)) {
        res.status(400).json({ error: 'You cannot remove your own administrator role.' });
        return;
      }
    }

    try {
      const { data: targetProf, error: findErr } = await adminSb
        .from('profiles')
        .select('id, church_id, full_name, email, phone, role_code, is_active')
        .eq('id', targetId)
        .eq('church_id', caller.church_id)
        .maybeSingle();

      if (findErr || !targetProf) {
        res.status(404).json({ error: 'Staff member not found in this church workspace.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextRole = parsed.data.roleCode ?? targetProf.role_code;
      const nextActive = parsed.data.isActive ?? targetProf.is_active;
      const nextName = parsed.data.fullName ?? targetProf.full_name;
      const nextPhone = parsed.data.phone !== undefined ? (parsed.data.phone || null) : targetProf.phone;

      const { error: updErr } = await adminSb
        .from('profiles')
        .update({
          full_name: nextName,
          phone: nextPhone,
          role_code: nextRole,
          is_active: nextActive,
          updated_at: nowIso,
        })
        .eq('id', targetId)
        .eq('church_id', caller.church_id);

      if (updErr) throw new Error(updErr.message);

      if (FINANCE_ONLY_ROLE_SET.has(nextRole)) {
        await adminSb.from('finance_role_assignments').upsert(
          {
            church_id: caller.church_id,
            user_id: targetId,
            full_name: nextName,
            email: (targetProf.email || '').toLowerCase(),
            phone: nextPhone,
            finance_role: nextRole,
            status: nextActive ? 'Active' : 'Suspended',
            invited_by: caller.id,
            updated_at: nowIso,
          },
          { onConflict: 'church_id,email' },
        );
      } else if (parsed.data.isActive !== undefined) {
        await adminSb
          .from('finance_role_assignments')
          .update({ status: nextActive ? 'Active' : 'Suspended', updated_at: nowIso })
          .eq('church_id', caller.church_id)
          .or(`user_id.eq.${targetId},email.ilike.${targetProf.email}`);
      }

      await adminSb.from('audit_logs').insert({
        church_id: caller.church_id,
        actor_id: caller.id,
        actor_name: caller.full_name || caller.email || 'Administrator',
        actor_role: STAFF_ROLE_LABEL_MAP[caller.role_code] || caller.role_code,
        action: 'UPDATED_USER_ROLE',
        entity_type: 'profile',
        entity_id: targetId,
        details: {
          message: `Updated ${nextName} to ${STAFF_ROLE_LABEL_MAP[nextRole] || nextRole} (${nextActive ? 'Active' : 'Suspended'})`,
        },
      });

      const userOut = {
        id: targetId,
        fullName: nextName,
        email: targetProf.email,
        phone: nextPhone || '',
        roleCode: nextRole,
        roleLabel: STAFF_ROLE_LABEL_MAP[nextRole] || nextRole,
        branch: 'Mamprobi Circuit',
        isActive: nextActive,
        lastActive: nowIso,
      };
      broadcastSseEvent('user_updated', userOut);
      res.json({ user: userOut });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update staff role.' });
    }
  });

  // --- Biometric Fingerprint Devices, Enrollment & Automated Check-In ---
  const BIOMETRIC_ALLOWED_ROLES = new Set(['super_admin', 'church_admin', 'attendance_officer']);
  const localDeviceKeyHashes = new Map<string, string>();
  let latestKioskEvent: {
    status: 'Recorded' | 'Duplicate' | 'Rejected';
    memberName?: string;
    avatarUrl?: string;
    departmentName?: string;
    serviceName?: string;
    checkedInAt?: string;
    originalCheckedInAt?: string;
    reason?: string;
    timestamp: string;
  } | null = null;

  function hashDeviceKey(rawKey: string): string {
    return crypto.createHash('sha256').update(rawKey).digest('hex');
  }

  function safeHashEquals(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  function broadcastSseEvent(eventType: string, payload: unknown): void {
    const message = `data: ${JSON.stringify({ type: eventType, payload, timestamp: new Date().toISOString() })}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(message);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  async function requireBiometricAdmin(req: Request, res: Response): Promise<{ churchId: string; userId: string; fullName: string; roleCode: string } | null> {
    const adminSb = getSupabaseAdminClient();
    if (!adminSb) {
      // Local unconfigured mode fallback
      return {
        churchId: 'local',
        userId: store.currentUser.id || 'local-admin',
        fullName: store.currentUser.fullName || 'Administrator',
        roleCode: store.currentUser.roleCode || 'church_admin',
      };
    }
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    const { data: userData, error: userErr } = await adminSb.auth.getUser(token);
    if (userErr || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return null;
    }
    const { data: profile, error: profErr } = await adminSb
      .from('profiles')
      .select('church_id, full_name, role_code, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (profErr || !profile || !profile.church_id || !profile.is_active) {
      res.status(403).json({ error: 'Active administrator profile required.' });
      return null;
    }
    if (!BIOMETRIC_ALLOWED_ROLES.has(profile.role_code)) {
      res.status(403).json({ error: 'You are not authorized to manage biometric devices or enrollments.' });
      return null;
    }
    return {
      churchId: profile.church_id,
      userId: userData.user.id,
      fullName: profile.full_name || 'Administrator',
      roleCode: profile.role_code,
    };
  }

  async function authenticateDevice(req: Request, res: Response): Promise<{ id: string; churchId: string; serialNumber: string; deviceName: string } | null> {
    const serial = String(req.headers['x-device-serial'] ?? '').trim();
    const rawKey = String(req.headers['x-device-key'] ?? '').trim();
    if (!serial || !rawKey) {
      res.status(401).json({ error: 'Missing X-Device-Serial or X-Device-Key header.' });
      return null;
    }
    const incomingHash = hashDeviceKey(rawKey);
    const adminSb = getSupabaseAdminClient();
    if (adminSb) {
      const { data: dev, error } = await adminSb
        .from('biometric_devices')
        .select('id, church_id, serial_number, device_name, api_key_hash, is_active, connection_status')
        .eq('serial_number', serial)
        .maybeSingle();
      if (error || !dev || !dev.is_active || dev.connection_status === 'Disabled') {
        res.status(401).json({ error: 'Unrecognized or disabled biometric device.' });
        return null;
      }
      if (!safeHashEquals(incomingHash, dev.api_key_hash)) {
        res.status(401).json({ error: 'Invalid device credentials.' });
        return null;
      }
      return { id: dev.id, churchId: dev.church_id, serialNumber: dev.serial_number, deviceName: dev.device_name };
    }
    const localDev = store.biometricDevices.find((d) => d.serialNumber === serial && d.isActive && d.connectionStatus !== 'Disabled');
    const storedHash = localDev ? localDeviceKeyHashes.get(localDev.id) : undefined;
    if (!localDev || !storedHash || !safeHashEquals(incomingHash, storedHash)) {
      res.status(401).json({ error: 'Unrecognized or invalid biometric device credentials.' });
      return null;
    }
    return { id: localDev.id, churchId: 'local', serialNumber: localDev.serialNumber, deviceName: localDev.deviceName };
  }

  const registerDeviceSchema = z.object({
    deviceName: z.string().trim().min(2).max(100),
    deviceModel: z.string().trim().min(2).max(100),
    serialNumber: z.string().trim().min(3).max(80),
    location: z.string().trim().min(2).max(120).default('Main Church Entrance'),
    protocol: z.enum(['HTTP Push / Local Bridge', 'ADMS / Cloud Push', 'Vendor SDK Webhook']).default('HTTP Push / Local Bridge'),
    endpointUrl: z.string().trim().max(300).optional().default(''),
  });

  app.get('/api/biometric/status', async (_req, res) => {
    const adminSb = getSupabaseAdminClient();
    const now = Date.now();
    const freshThreshold = 120_000;
    if (adminSb) {
      try {
        const { data: devices } = await adminSb
          .from('biometric_devices')
          .select('id, device_name, serial_number, connection_status, last_seen_at, is_active')
          .eq('is_active', true);
        const online = (devices ?? []).filter((d) => {
          if (d.connection_status !== 'Online' || !d.last_seen_at) return false;
          return now - new Date(d.last_seen_at).getTime() <= freshThreshold;
        });
        res.json({
          hardwareConnected: online.length > 0,
          registeredDevices: devices?.length ?? 0,
          onlineDevices: online.length,
          message: online.length > 0
            ? `${online.length} biometric terminal(s) online.`
            : 'No physical biometric terminal is currently online.',
        });
        return;
      } catch (err) {
        res.status(503).json({
          hardwareConnected: false,
          registeredDevices: 0,
          onlineDevices: 0,
          message: err instanceof Error ? err.message : 'Unable to check biometric status.',
        });
        return;
      }
    }
    const online = store.biometricDevices.filter((d) => d.isActive && d.connectionStatus === 'Online' && d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() <= freshThreshold);
    res.json({
      hardwareConnected: online.length > 0,
      registeredDevices: store.biometricDevices.filter((d) => d.isActive).length,
      onlineDevices: online.length,
      message: online.length > 0
        ? `${online.length} biometric terminal(s) online.`
        : 'No physical biometric terminal is currently online.',
    });
  });

  app.get('/api/biometric/kiosk-feed', async (_req, res) => {
    res.json({ latestEvent: latestKioskEvent });
  });

  app.post('/api/biometric/devices', async (req, res) => {
    const caller = await requireBiometricAdmin(req, res);
    if (!caller) return;
    const parsed = registerDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid device details.' });
      return;
    }

    const oneTimeApiKey = `nzb_${crypto.randomBytes(24).toString('base64url')}`;
    const apiKeyHash = hashDeviceKey(oneTimeApiKey);
    const adminSb = getSupabaseAdminClient();

    if (adminSb) {
      const { data: created, error } = await adminSb
        .from('biometric_devices')
        .insert({
          church_id: caller.churchId,
          device_name: parsed.data.deviceName,
          device_model: parsed.data.deviceModel,
          serial_number: parsed.data.serialNumber,
          location: parsed.data.location,
          protocol: parsed.data.protocol,
          endpoint_url: parsed.data.endpointUrl || null,
          api_key_hash: apiKeyHash,
          connection_status: 'Offline',
          is_active: true,
        })
        .select('id, device_name, device_model, serial_number, location, protocol, endpoint_url, connection_status, last_seen_at, is_active, created_at')
        .single();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      await adminSb.from('audit_logs').insert({
        church_id: caller.churchId,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action: 'REGISTERED_BIOMETRIC_DEVICE',
        entity_type: 'biometric_device',
        entity_id: created.id,
        details: { message: `Registered terminal ${created.device_name} (${created.serial_number})` },
      });
      res.status(201).json({ device: created, oneTimeApiKey });
      return;
    }

    const device = {
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      deviceName: parsed.data.deviceName,
      deviceModel: parsed.data.deviceModel,
      serialNumber: parsed.data.serialNumber,
      location: parsed.data.location,
      protocol: parsed.data.protocol,
      endpointUrl: parsed.data.endpointUrl || undefined,
      connectionStatus: 'Offline' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    localDeviceKeyHashes.set(device.id, apiKeyHash);
    store.biometricDevices = [device, ...store.biometricDevices];
    addAudit('REGISTERED_BIOMETRIC_DEVICE', 'biometric_device', `Registered terminal ${device.deviceName} (${device.serialNumber})`, device.id);
    persistAndBroadcast('biometric_device_registered', { id: device.id });
    res.status(201).json({ device, oneTimeApiKey, store });
  });

  app.post('/api/biometric/devices/heartbeat', async (req, res) => {
    const dev = await authenticateDevice(req, res);
    if (!dev) return;
    const nowIso = new Date().toISOString();
    const adminSb = getSupabaseAdminClient();
    if (adminSb) {
      await adminSb
        .from('biometric_devices')
        .update({ connection_status: 'Online', last_seen_at: nowIso, updated_at: nowIso })
        .eq('id', dev.id);
    } else {
      store.biometricDevices = store.biometricDevices.map((d) =>
        d.id === dev.id ? { ...d, connectionStatus: 'Online', lastSeenAt: nowIso } : d,
      );
      persistAndBroadcast('biometric_device_heartbeat', { id: dev.id, lastSeenAt: nowIso });
    }
    res.json({ ok: true, deviceId: dev.id, lastSeenAt: nowIso });
  });

  app.post('/api/biometric/devices/:id/revoke', async (req, res) => {
    const caller = await requireBiometricAdmin(req, res);
    if (!caller) return;
    const adminSb = getSupabaseAdminClient();
    if (adminSb) {
      const { error } = await adminSb
        .from('biometric_devices')
        .update({ is_active: false, connection_status: 'Disabled', updated_at: new Date().toISOString() })
        .eq('id', req.params.id)
        .eq('church_id', caller.churchId);
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      await adminSb.from('audit_logs').insert({
        church_id: caller.churchId,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action: 'REVOKED_BIOMETRIC_DEVICE',
        entity_type: 'biometric_device',
        entity_id: req.params.id,
        details: { message: `Disabled biometric terminal ${req.params.id}` },
      });
      res.json({ revoked: true });
      return;
    }
    store.biometricDevices = store.biometricDevices.map((d) =>
      d.id === req.params.id ? { ...d, isActive: false, connectionStatus: 'Disabled' } : d,
    );
    addAudit('REVOKED_BIOMETRIC_DEVICE', 'biometric_device', `Disabled biometric terminal ${req.params.id}`, req.params.id);
    persistAndBroadcast('biometric_device_revoked', { id: req.params.id });
    res.json({ revoked: true, store });
  });

  const initiateEnrollmentSchema = z.object({
    memberId: z.string().min(1),
    deviceId: z.string().min(1),
    fingerLabel: z.string().trim().min(2).max(60).default('Right Thumb'),
    consentGiven: z.boolean().refine((v) => v === true, 'Explicit biometric consent is required before enrollment.'),
    replaceExisting: z.boolean().optional().default(false),
  });

  app.post('/api/biometric/enrollments/initiate', async (req, res) => {
    const caller = await requireBiometricAdmin(req, res);
    if (!caller) return;
    const parsed = initiateEnrollmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid enrollment request.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const deviceUserId = `NZ-${parsed.data.memberId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
    const adminSb = getSupabaseAdminClient();

    if (adminSb) {
      const { data: device } = await adminSb
        .from('biometric_devices')
        .select('id, device_name, connection_status, last_seen_at, is_active')
        .eq('id', parsed.data.deviceId)
        .eq('church_id', caller.churchId)
        .maybeSingle();
      if (!device || !device.is_active || device.connection_status === 'Disabled') {
        res.status(409).json({ error: 'Selected biometric device is not active.' });
        return;
      }

      const { error: memErr } = await adminSb
        .from('members')
        .update({ biometric_consent: true, biometric_consented_at: nowIso, biometric_status: 'Pending' })
        .eq('id', parsed.data.memberId)
        .eq('church_id', caller.churchId);
      if (memErr) {
        res.status(400).json({ error: memErr.message });
        return;
      }

      const { data: enr, error: enrErr } = await adminSb
        .from('biometric_enrollments')
        .upsert(
          {
            church_id: caller.churchId,
            member_id: parsed.data.memberId,
            device_id: device.id,
            device_user_id: deviceUserId,
            enrollment_status: 'Pending',
            consent_given: true,
            consent_recorded_by: caller.userId,
            consent_recorded_at: nowIso,
            finger_label: parsed.data.fingerLabel,
            last_error: null,
            revoked_at: null,
            updated_at: nowIso,
          },
          { onConflict: 'member_id' },
        )
        .select('*')
        .single();
      if (enrErr) {
        res.status(400).json({ error: enrErr.message });
        return;
      }
      await adminSb.from('audit_logs').insert({
        church_id: caller.churchId,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action: parsed.data.replaceExisting ? 'REENROLL_REQUESTED' : 'ENROLLMENT_INITIATED',
        entity_type: 'biometric_enrollment',
        entity_id: parsed.data.memberId,
        details: { message: `Enrollment queued for ${deviceUserId} on ${device.device_name}` },
      });
      res.status(202).json({
        enrollment: enr,
        deviceOnline: device.connection_status === 'Online' && Boolean(device.last_seen_at) && Date.now() - new Date(device.last_seen_at).getTime() <= 120_000,
        message: 'Enrollment set to Pending. Complete fingerprint capture on the physical terminal to confirm.',
      });
      return;
    }

    const localDev = store.biometricDevices.find((d) => d.id === parsed.data.deviceId && d.isActive);
    if (!localDev) {
      res.status(409).json({ error: 'Register and select an active biometric terminal before initiating enrollment.' });
      return;
    }
    const existingIdx = store.biometricEnrollments.findIndex((e) => e.memberId === parsed.data.memberId);
    const enrollment = {
      id: existingIdx >= 0 ? store.biometricEnrollments[existingIdx].id : `enr-${crypto.randomUUID().slice(0, 8)}`,
      memberId: parsed.data.memberId,
      deviceId: localDev.id,
      deviceUserId,
      enrollmentStatus: 'Pending' as const,
      consentGiven: true,
      consentRecordedAt: nowIso,
      fingerLabel: parsed.data.fingerLabel,
      updatedAt: nowIso,
    };
    if (existingIdx >= 0) store.biometricEnrollments[existingIdx] = enrollment;
    else store.biometricEnrollments = [enrollment, ...store.biometricEnrollments];
    store.members = store.members.map((m) =>
      m.id === parsed.data.memberId
        ? { ...m, biometricConsent: true, biometricConsentedAt: nowIso, biometricStatus: 'Pending', biometricDeviceUserId: deviceUserId }
        : m,
    );
    addAudit('ENROLLMENT_INITIATED', 'biometric_enrollment', `Enrollment queued for ${deviceUserId} on ${localDev.deviceName}`, parsed.data.memberId);
    persistAndBroadcast('biometric_enrollment_pending', enrollment);
    res.status(202).json({
      enrollment,
      deviceOnline: localDev.connectionStatus === 'Online',
      message: 'Enrollment set to Pending. Complete fingerprint capture on the physical terminal to confirm.',
      store,
    });
  });

  const confirmEnrollmentSchema = z.object({
    memberId: z.string().min(1),
    deviceUserId: z.string().min(1),
    status: z.enum(['Enrolled', 'Failed']),
    error: z.string().max(300).optional(),
  });

  app.post('/api/biometric/enrollments/confirm', async (req, res) => {
    const dev = await authenticateDevice(req, res);
    if (!dev) return;
    const parsed = confirmEnrollmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid confirmation payload.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const adminSb = getSupabaseAdminClient();
    if (adminSb) {
      const { error: enrErr } = await adminSb
        .from('biometric_enrollments')
        .update({
          device_id: dev.id,
          device_user_id: parsed.data.deviceUserId,
          enrollment_status: parsed.data.status,
          enrolled_at: parsed.data.status === 'Enrolled' ? nowIso : null,
          last_error: parsed.data.status === 'Failed' ? parsed.data.error ?? 'Capture failed on terminal.' : null,
          updated_at: nowIso,
        })
        .eq('member_id', parsed.data.memberId)
        .eq('church_id', dev.churchId);
      if (enrErr) {
        res.status(400).json({ error: enrErr.message });
        return;
      }
      await adminSb
        .from('members')
        .update({ biometric_status: parsed.data.status })
        .eq('id', parsed.data.memberId)
        .eq('church_id', dev.churchId);
      broadcastSseEvent('biometric_enrollment_updated', { memberId: parsed.data.memberId, status: parsed.data.status });
      res.json({ ok: true, status: parsed.data.status });
      return;
    }

    store.biometricEnrollments = store.biometricEnrollments.map((e) =>
      e.memberId === parsed.data.memberId
        ? {
            ...e,
            deviceId: dev.id,
            deviceUserId: parsed.data.deviceUserId,
            enrollmentStatus: parsed.data.status,
            enrolledAt: parsed.data.status === 'Enrolled' ? nowIso : e.enrolledAt,
            lastError: parsed.data.status === 'Failed' ? parsed.data.error ?? 'Capture failed.' : undefined,
            updatedAt: nowIso,
          }
        : e,
    );
    store.members = store.members.map((m) =>
      m.id === parsed.data.memberId
        ? { ...m, biometricStatus: parsed.data.status, biometricEnrolledAt: parsed.data.status === 'Enrolled' ? nowIso : m.biometricEnrolledAt }
        : m,
    );
    persistAndBroadcast('biometric_enrollment_updated', { memberId: parsed.data.memberId, status: parsed.data.status });
    res.json({ ok: true, status: parsed.data.status });
  });

  app.post('/api/biometric/enrollments/:memberId/revoke', async (req, res) => {
    const caller = await requireBiometricAdmin(req, res);
    if (!caller) return;
    const nowIso = new Date().toISOString();
    const adminSb = getSupabaseAdminClient();
    if (adminSb) {
      await adminSb
        .from('biometric_enrollments')
        .update({ enrollment_status: 'Disabled', revoked_at: nowIso, updated_at: nowIso })
        .eq('member_id', req.params.memberId)
        .eq('church_id', caller.churchId);
      await adminSb
        .from('members')
        .update({ biometric_status: 'Disabled' })
        .eq('id', req.params.memberId)
        .eq('church_id', caller.churchId);
      await adminSb.from('audit_logs').insert({
        church_id: caller.churchId,
        actor_id: caller.userId,
        actor_name: caller.fullName,
        actor_role: caller.roleCode,
        action: 'REVOKED_BIOMETRIC_ENROLLMENT',
        entity_type: 'biometric_enrollment',
        entity_id: req.params.memberId,
        details: { message: 'Disabled member fingerprint enrollment.' },
      });
      res.json({ ok: true });
      return;
    }
    store.biometricEnrollments = store.biometricEnrollments.map((e) =>
      e.memberId === req.params.memberId ? { ...e, enrollmentStatus: 'Disabled', revokedAt: nowIso, updatedAt: nowIso } : e,
    );
    store.members = store.members.map((m) =>
      m.id === req.params.memberId ? { ...m, biometricStatus: 'Disabled' } : m,
    );
    addAudit('REVOKED_BIOMETRIC_ENROLLMENT', 'biometric_enrollment', 'Disabled member fingerprint enrollment.', req.params.memberId);
    persistAndBroadcast('biometric_enrollment_revoked', { memberId: req.params.memberId });
    res.json({ ok: true, store });
  });

  const checkinEventSchema = z.object({
    deviceEventId: z.string().trim().min(3).max(120),
    deviceUserId: z.string().trim().min(1).max(100),
    eventTimestamp: z.string().datetime().optional(),
  });

  async function processSingleDeviceCheckIn(
    dev: { id: string; churchId: string; serialNumber: string; deviceName: string },
    input: { deviceEventId: string; deviceUserId: string; eventTimestamp: string; syncBatchId?: string },
  ) {
    const adminSb = getSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    if (adminSb) {
      // Update device heartbeat on every real event
      await adminSb
        .from('biometric_devices')
        .update({ connection_status: 'Online', last_seen_at: nowIso })
        .eq('id', dev.id);

      // 1. Resolve active Main Church session
      const { data: session } = await adminSb
        .from('attendance_sessions')
        .select('id, session_name, church_area, session_status')
        .eq('church_id', dev.churchId)
        .eq('church_area', 'Main Church')
        .eq('session_status', 'Active')
        .maybeSingle();

      if (!session) {
        await adminSb.from('attendance_device_events').upsert({
          church_id: dev.churchId,
          device_event_id: input.deviceEventId,
          device_id: dev.id,
          device_user_id: input.deviceUserId,
          event_timestamp: input.eventTimestamp,
          processing_status: 'Rejected',
          rejection_reason: 'No active Main Church attendance session.',
          sync_batch_id: input.syncBatchId ?? null,
        }, { onConflict: 'device_event_id', ignoreDuplicates: true });
        return { httpStatus: 409, status: 'Rejected' as const, reason: 'No active Main Church attendance session is open.' };
      }

      // 2. Resolve enrollment -> member UUID
      const { data: enr } = await adminSb
        .from('biometric_enrollments')
        .select('member_id, enrollment_status')
        .eq('church_id', dev.churchId)
        .eq('device_user_id', input.deviceUserId)
        .maybeSingle();

      if (!enr || enr.enrollment_status !== 'Enrolled') {
        await adminSb.from('attendance_device_events').upsert({
          church_id: dev.churchId,
          device_event_id: input.deviceEventId,
          device_id: dev.id,
          device_user_id: input.deviceUserId,
          service_session_id: session.id,
          event_timestamp: input.eventTimestamp,
          processing_status: 'Rejected',
          rejection_reason: 'Unenrolled or disabled biometric ID.',
          sync_batch_id: input.syncBatchId ?? null,
        }, { onConflict: 'device_event_id', ignoreDuplicates: true });
        return { httpStatus: 404, status: 'Rejected' as const, reason: 'Fingerprint ID is not actively enrolled.' };
      }

      const { data: member } = await adminSb
        .from('members')
        .select('id, first_name, last_name, ministry_name, avatar_url, status')
        .eq('id', enr.member_id)
        .eq('church_id', dev.churchId)
        .maybeSingle();

      if (!member || member.status === 'Archived') {
        return { httpStatus: 403, status: 'Rejected' as const, reason: 'Member account is archived or missing.' };
      }

      const departmentName = member.ministry_name || 'Unassigned';
      const memberName = `${member.first_name} ${member.last_name}`.trim();

      // 3. Atomic RPC enforces UNIQUE(member_id, service_session_id) & UNIQUE(device_event_id)
      const { data: rpcRes, error: rpcErr } = await adminSb.rpc('record_biometric_checkin', {
        p_church_id: dev.churchId,
        p_device_id: dev.id,
        p_device_event_id: input.deviceEventId,
        p_device_user_id: input.deviceUserId,
        p_member_id: member.id,
        p_session_id: session.id,
        p_event_timestamp: input.eventTimestamp,
        p_department_name: departmentName,
        p_method: 'Biometric',
      });
      if (rpcErr) {
        return { httpStatus: 500, status: 'Rejected' as const, reason: rpcErr.message };
      }

      const outcome = rpcRes?.status === 'Recorded' ? 'Recorded' : 'Duplicate';
      const payload = {
        status: outcome as 'Recorded' | 'Duplicate',
        memberName,
        avatarUrl: member.avatar_url || undefined,
        departmentName,
        serviceName: session.session_name,
        checkedInAt: rpcRes?.originalCheckedInAt ?? input.eventTimestamp,
        originalCheckedInAt: rpcRes?.originalCheckedInAt ?? input.eventTimestamp,
        reason: outcome === 'Duplicate' ? 'Your attendance has already been recorded.' : undefined,
        timestamp: nowIso,
      };
      latestKioskEvent = payload;
      broadcastSseEvent('biometric_checkin', payload);

      if (outcome === 'Recorded') {
        await adminSb.from('notifications').insert({
          church_id: dev.churchId,
          title: 'Biometric check-in recorded',
          message: `${memberName} (${departmentName}) checked in to ${session.session_name}.`,
          type: 'system',
          is_read: false,
        });
      }

      return {
        httpStatus: outcome === 'Recorded' ? 201 : 200,
        ...payload,
        message: outcome === 'Recorded' ? 'Attendance Recorded Successfully' : 'ALREADY CHECKED IN',
      };
    }

    // Local unconfigured mode fallback (still enforces exact same duplicate rules)
    const activeSession = store.attendanceSessions.find((s) => s.churchArea === 'Main Church' && s.sessionStatus === 'Active');
    if (!activeSession) {
      return { httpStatus: 409, status: 'Rejected' as const, reason: 'No active Main Church attendance session is open.' };
    }
    const enr = store.biometricEnrollments.find((e) => e.deviceUserId === input.deviceUserId && e.enrollmentStatus === 'Enrolled');
    const member = enr ? store.members.find((m) => m.id === enr.memberId && m.status !== 'Archived') : undefined;
    if (!enr || !member) {
      return { httpStatus: 404, status: 'Rejected' as const, reason: 'Fingerprint ID is not actively enrolled.' };
    }
    const existing = store.attendanceEntries.find((e) => e.memberId === member.id && e.serviceSessionId === activeSession.id && e.status === 'Present');
    const dupEvent = store.attendanceDeviceEvents.find((ev) => ev.deviceEventId === input.deviceEventId);
    const memberName = `${member.firstName} ${member.lastName}`.trim();
    const departmentName = member.ministry || 'Unassigned';

    if (existing || dupEvent) {
      const original = existing?.checkedInAt ?? dupEvent?.eventTimestamp ?? input.eventTimestamp;
      store.attendanceDeviceEvents = [
        {
          id: `dev-ev-${crypto.randomUUID().slice(0, 8)}`,
          deviceEventId: `${input.deviceEventId}${dupEvent ? '-dup' : ''}`,
          deviceId: dev.id,
          deviceUserId: input.deviceUserId,
          memberId: member.id,
          serviceSessionId: activeSession.id,
          eventTimestamp: input.eventTimestamp,
          receivedAt: nowIso,
          processingStatus: 'Duplicate' as const,
          rejectionReason: 'Already checked in for this session.',
          syncBatchId: input.syncBatchId,
        },
        ...store.attendanceDeviceEvents,
      ].slice(0, 500);
      const payload = {
        status: 'Duplicate' as const,
        memberName,
        departmentName,
        serviceName: activeSession.sessionName,
        originalCheckedInAt: original,
        reason: 'Your attendance has already been recorded.',
        timestamp: nowIso,
      };
      latestKioskEvent = payload;
      persistAndBroadcast('biometric_checkin', payload);
      return { httpStatus: 200, ...payload, message: 'ALREADY CHECKED IN' };
    }

    store.attendanceEntries = [
      {
        id: `att-e-${crypto.randomUUID().slice(0, 8)}`,
        serviceSessionId: activeSession.id,
        memberId: member.id,
        departmentName,
        attendanceMethod: 'Biometric',
        status: 'Present',
        deviceId: dev.id,
        deviceEventId: input.deviceEventId,
        checkedInAt: input.eventTimestamp,
      },
      ...store.attendanceEntries,
    ];
    store.attendanceDeviceEvents = [
      {
        id: `dev-ev-${crypto.randomUUID().slice(0, 8)}`,
        deviceEventId: input.deviceEventId,
        deviceId: dev.id,
        deviceUserId: input.deviceUserId,
        memberId: member.id,
        serviceSessionId: activeSession.id,
        eventTimestamp: input.eventTimestamp,
        receivedAt: nowIso,
        processingStatus: 'Recorded' as const,
        syncBatchId: input.syncBatchId,
      },
      ...store.attendanceDeviceEvents,
    ].slice(0, 500);
    const payload = {
      status: 'Recorded' as const,
      memberName,
      departmentName,
      serviceName: activeSession.sessionName,
      checkedInAt: input.eventTimestamp,
      originalCheckedInAt: input.eventTimestamp,
      timestamp: nowIso,
    };
    latestKioskEvent = payload;
    addNotification('Biometric check-in recorded', `${memberName} (${departmentName}) checked in to ${activeSession.sessionName}.`, 'system');
    persistAndBroadcast('biometric_checkin', payload);
    return { httpStatus: 201, ...payload, message: 'Attendance Recorded Successfully' };
  }

  app.post('/api/biometric/checkin', async (req, res) => {
    const dev = await authenticateDevice(req, res);
    if (!dev) return;
    const parsed = checkinEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid check-in payload.' });
      return;
    }
    const result = await processSingleDeviceCheckIn(dev, {
      deviceEventId: parsed.data.deviceEventId,
      deviceUserId: parsed.data.deviceUserId,
      eventTimestamp: parsed.data.eventTimestamp ?? new Date().toISOString(),
    });
    res.status(result.httpStatus).json(result);
  });

  const syncOfflineSchema = z.object({
    syncBatchId: z.string().trim().min(2).max(100),
    events: z.array(checkinEventSchema).min(1).max(200),
  });

  app.post('/api/biometric/sync-offline', async (req, res) => {
    const dev = await authenticateDevice(req, res);
    if (!dev) return;
    const parsed = syncOfflineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid offline sync payload.' });
      return;
    }

    const sorted = [...parsed.data.events].sort((a, b) =>
      (a.eventTimestamp ?? '').localeCompare(b.eventTimestamp ?? ''),
    );
    const results = [];
    for (const ev of sorted) {
      const r = await processSingleDeviceCheckIn(dev, {
        deviceEventId: ev.deviceEventId,
        deviceUserId: ev.deviceUserId,
        eventTimestamp: ev.eventTimestamp ?? new Date().toISOString(),
        syncBatchId: parsed.data.syncBatchId,
      });
      results.push({ deviceEventId: ev.deviceEventId, status: r.status, reason: r.reason });
    }
    res.json({
      syncBatchId: parsed.data.syncBatchId,
      total: results.length,
      recorded: results.filter((r) => r.status === 'Recorded').length,
      duplicates: results.filter((r) => r.status === 'Duplicate').length,
      rejected: results.filter((r) => r.status === 'Rejected').length,
      results,
    });
  });

  // --- Local Attendance Sessions & Manual Check-In Fallback ---
  const sessionCreateSchema = z.object({
    sessionName: z.string().trim().min(2).max(120),
    serviceType: z.string().trim().min(2).max(60).default('Sunday Service'),
    serviceDate: z.string().trim().min(8).max(20),
    startTime: z.string().trim().max(20).optional(),
    endTime: z.string().trim().max(20).optional(),
    notes: z.string().trim().max(400).optional(),
    activateNow: z.boolean().optional(),
  });

  app.post('/api/attendance-sessions', (req, res) => {
    const parsed = sessionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid attendance session payload.' });
      return;
    }
    const nowIso = new Date().toISOString();
    if (parsed.data.activateNow !== false) {
      store.attendanceSessions = store.attendanceSessions.map((s) =>
        s.churchArea === 'Main Church' && s.sessionStatus === 'Active'
          ? { ...s, sessionStatus: 'Closed', closedAt: nowIso, updatedAt: nowIso }
          : s,
      );
    }
    const session = {
      id: `sess-${crypto.randomUUID().slice(0, 8)}`,
      sessionName: parsed.data.sessionName,
      churchArea: 'Main Church' as const,
      serviceType: parsed.data.serviceType,
      serviceDate: parsed.data.serviceDate,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      branchName: 'Mamprobi Circuit',
      sessionStatus: (parsed.data.activateNow === false ? 'Closed' : 'Active') as 'Active' | 'Closed',
      notes: parsed.data.notes,
      openedBy: store.currentUser.id || 'admin',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.attendanceSessions = [session, ...store.attendanceSessions];
    addAudit('CREATED_ATTENDANCE_SESSION', 'attendance_session', `Opened Main Church session "${session.sessionName}"`, session.id);
    persistAndBroadcast('attendance_session_updated', session);
    res.status(201).json({ session, store });
  });

  app.post('/api/attendance-sessions/:id/close', (req, res) => {
    const idx = store.attendanceSessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    const nowIso = new Date().toISOString();
    store.attendanceSessions[idx] = {
      ...store.attendanceSessions[idx],
      sessionStatus: 'Closed',
      closedAt: nowIso,
      updatedAt: nowIso,
    };
    addAudit('CLOSED_ATTENDANCE_SESSION', 'attendance_session', `Closed Main Church session "${store.attendanceSessions[idx].sessionName}"`, req.params.id);
    persistAndBroadcast('attendance_session_updated', store.attendanceSessions[idx]);
    res.json({ session: store.attendanceSessions[idx], store });
  });

  app.post('/api/attendance-sessions/:id/activate', (req, res) => {
    const idx = store.attendanceSessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    const nowIso = new Date().toISOString();
    store.attendanceSessions = store.attendanceSessions.map((s) =>
      s.id === req.params.id
        ? { ...s, sessionStatus: 'Active', closedAt: undefined, updatedAt: nowIso }
        : s.churchArea === 'Main Church' && s.sessionStatus === 'Active'
          ? { ...s, sessionStatus: 'Closed', closedAt: nowIso, updatedAt: nowIso }
          : s,
    );
    addAudit('ACTIVATED_ATTENDANCE_SESSION', 'attendance_session', `Activated Main Church session`, req.params.id);
    persistAndBroadcast('attendance_session_updated');
    res.json({ store });
  });

  app.post('/api/attendance-sessions/:id/checkin', (req, res) => {
    const memberId = typeof req.body?.memberId === 'string' ? req.body.memberId : '';
    const status = (['Present', 'Absent', 'Excused'].includes(req.body?.status) ? req.body.status : 'Present') as 'Present' | 'Absent' | 'Excused';
    const session = store.attendanceSessions.find((s) => s.id === req.params.id);
    const member = store.members.find((m) => m.id === memberId);
    if (!session || !member) {
      res.status(404).json({ error: 'Session or member not found.' });
      return;
    }
    const existingIdx = store.attendanceEntries.findIndex(
      (e) => e.serviceSessionId === session.id && e.memberId === member.id,
    );
    if (existingIdx !== -1 && store.attendanceEntries[existingIdx].status === 'Present' && status === 'Present') {
      res.json({
        status: 'Duplicate',
        originalCheckedInAt: store.attendanceEntries[existingIdx].checkedInAt,
        store,
      });
      return;
    }
    const nowIso = new Date().toISOString();
    if (existingIdx !== -1) {
      store.attendanceEntries[existingIdx] = {
        ...store.attendanceEntries[existingIdx],
        status,
        attendanceMethod: 'Manual',
        checkedInAt: nowIso,
        recordedBy: store.currentUser.id || 'admin',
      };
    } else {
      store.attendanceEntries = [
        {
          id: `att-e-${crypto.randomUUID().slice(0, 8)}`,
          serviceSessionId: session.id,
          memberId: member.id,
          departmentName: member.ministry || 'Unassigned',
          attendanceMethod: 'Manual',
          status,
          checkedInAt: nowIso,
          recordedBy: store.currentUser.id || 'admin',
        },
        ...store.attendanceEntries,
      ];
    }
    addAudit('MANUAL_CHECKIN', 'attendance', `Manually marked ${member.firstName} ${member.lastName} as ${status}`, member.id);
    persistAndBroadcast('attendance_entry_updated');
    res.status(201).json({ status: 'Recorded', originalCheckedInAt: nowIso, store });
  });

  app.patch('/api/attendance-entries/:id', (req, res) => {
    const idx = store.attendanceEntries.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Attendance entry not found.' });
      return;
    }
    const status = (['Present', 'Absent', 'Excused'].includes(req.body?.status) ? req.body.status : null) as 'Present' | 'Absent' | 'Excused' | null;
    if (!status) {
      res.status(400).json({ error: 'Invalid attendance status.' });
      return;
    }
    store.attendanceEntries[idx] = { ...store.attendanceEntries[idx], status };
    addAudit('UPDATED_ATTENDANCE_STATUS', 'attendance', `Updated attendance status to ${status}`, req.params.id);
    persistAndBroadcast('attendance_entry_updated');
    res.json({ store });
  });

  // --- Nazareth Finance Portal API ---
  app.use(
    '/api/finance',
    createFinanceRouter({
      dataDir: DATA_DIR,
      getCurrentUser: () => ({
        id: store.currentUser.id || 'local-admin',
        fullName: store.currentUser.fullName || 'Administrator',
        roleCode: store.currentUser.roleCode || 'church_admin',
        email: store.currentUser.email || '',
      }),
      onMutate: (eventType) => {
        broadcastSseEvent(eventType, { timestamp: new Date().toISOString() });
      },
    }),
  );

  // --- Nazareth AI Intelligence Engine API ---
  app.use(
    '/api/intelligence',
    createIntelligenceRouter({
      dataDir: DATA_DIR,
      getLocalStore: () => store,
    }),
  );

  // --- Export Backup JSON ---
  app.get('/api/backup', (_req, res) => {
    res.setHeader('Content-Disposition', `attachment; filename="nazareth-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(store, null, 2));
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApiApp();

  // --- Vite dev middleware or production static files ---
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nazareth server running on http://0.0.0.0:${PORT}`);
  });
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (!isVercel && isMainModule) {
  startServer().catch((err) => {
    console.error('Failed to start Nazareth server:', err);
    process.exit(1);
  });
}
