import { useState, type FormEvent } from 'react';
import { Download, Loader2, ShieldCheck } from 'lucide-react';
import {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type GraceHubStore,
  type UserRoleCode,
} from '../../types/gracehub';
import { formatRelativeTime } from '../../utils/analytics';
import { Avatar } from '../ui/Avatar';

interface SettingsViewProps {
  store: GraceHubStore;
  onUpdateSettings: (payload: Record<string, unknown>) => Promise<void>;
  onAddBranch: (payload: Record<string, unknown>) => Promise<void>;
  onUpdateProfile: (payload: Record<string, unknown>) => Promise<void>;
  onInviteUser: (payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function SettingsView({
  store,
  onUpdateSettings,
  onAddBranch: _onAddBranch,
  onUpdateProfile,
  onInviteUser,
  onNotify,
}: SettingsViewProps) {
  const [tab, setTab] = useState<'church' | 'profile' | 'users' | 'audit'>('church');

  const [churchName, setChurchName] = useState(store.churchSettings.churchName);
  const [address, setAddress] = useState(store.churchSettings.address);
  const [phone, setPhone] = useState(store.churchSettings.phone);
  const [email, setEmail] = useState(store.churchSettings.email);
  const [website, setWebsite] = useState(store.churchSettings.website);
  const [currency, setCurrency] = useState(store.churchSettings.currency);
  const [timezone, setTimezone] = useState(store.churchSettings.timezone);
  const [requireVerify, setRequireVerify] = useState(store.churchSettings.requireDonationVerification);

  const [profName, setProfName] = useState(store.currentUser.fullName);
  const [profEmail, setProfEmail] = useState(store.currentUser.email);
  const [profPhone, setProfPhone] = useState(store.currentUser.phone);

  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [invRole, setInvRole] = useState<UserRoleCode>('finance_officer');
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingInvite, setSavingInvite] = useState(false);

  const handleSaveChurch = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onUpdateSettings({
        churchName,
        address,
        phone,
        email,
        website,
        currency,
        currencySymbol: currency === 'GHS' ? 'GH₵' : currency,
        timezone,
        requireDonationVerification: requireVerify,
      });
      onNotify('Church settings saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onUpdateProfile({ fullName: profName, email: profEmail, phone: profPhone });
      onNotify('Administrator profile updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!invName.trim() || !invEmail.trim() || !invPhone.trim()) return;
    setSavingInvite(true);
    try {
      await onInviteUser({
        fullName: invName.trim(),
        email: invEmail.trim(),
        phone: invPhone.trim(),
        roleCode: invRole,
        roleLabel: ROLE_LABELS[invRole],
        branch: 'Mamprobi Circuit',
      });
      setInvName('');
      setInvEmail('');
      setInvPhone('');
      onNotify('Administrator account added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add administrator.', 'error');
    } finally {
      setSavingInvite(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Settings &amp; Administration</h1>
          <p className="text-sm text-[#777381] mt-0.5">Church configuration, role-based access control, audit logs, and backups.</p>
        </div>
        <a
          href="/api/backup"
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#35145E] hover:bg-[#F7F5FA] self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-[#4D2380]" /> Download Backup JSON
        </a>
      </div>

      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white rounded-2xl border border-[#E8E4ED]">
        {[
          { id: 'church', label: 'Church Settings' },
          { id: 'profile', label: 'My Profile' },
          { id: 'users', label: 'Users & RBAC' },
          { id: 'audit', label: 'Audit Logs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
              tab === t.id ? 'bg-[#35145E] text-white' : 'text-[#777381] hover:text-[#35145E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'church' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveChurch} className="lg:col-span-7 bg-white rounded-2xl border border-[#E8E4ED] p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#35145E]">Church Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Church Name</label>
                <input value={churchName} onChange={(e) => setChurchName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Address</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Default Currency</label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                  <option value="GHS">GHS (GH₵ — Ghana Cedi)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Time Zone</label>
                <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#292333] pt-2">
              <input type="checkbox" checked={requireVerify} onChange={(e) => setRequireVerify(e.target.checked)} className="w-4 h-4 accent-[#35145E]" />
              Require treasury verification before counting donations in totals
            </label>
            <div className="pt-2">
              <button type="submit" disabled={savingSettings} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
                {savingSettings && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
                <span>{savingSettings ? 'Updating...' : 'Save Settings'}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8E4ED] p-6 space-y-3 h-fit">
            <h2 className="font-display text-base font-bold text-[#35145E]">Default Church Branch</h2>
            <div className="p-4 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED]">
              <div className="text-sm font-bold text-[#35145E]">Mamprobi Circuit</div>
              <p className="text-xs text-[#777381] mt-1">
                All members, attendance records, and reports are assigned to Mamprobi Circuit by default.
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="max-w-xl bg-white rounded-2xl border border-[#E8E4ED] p-6 space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b border-[#E8E4ED]">
            <Avatar src={store.currentUser.avatarUrl} name={store.currentUser.fullName} sizeClass="w-16 h-16" />
            <div>
              <div className="font-display text-lg font-bold text-[#35145E]">{store.currentUser.fullName}</div>
              <div className="text-xs text-[#777381]">{store.currentUser.roleLabel} · {store.currentUser.branch || 'Mamprobi Circuit'}</div>
            </div>
          </div>
          <div><label className="block text-xs font-semibold mb-1">Full Name</label><input value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
          <div><label className="block text-xs font-semibold mb-1">Email</label><input type="email" value={profEmail} onChange={(e) => setProfEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
          <div><label className="block text-xs font-semibold mb-1">Phone</label><input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" /></div>
          <button type="submit" disabled={savingProfile} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
            {savingProfile && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
            <span>{savingProfile ? 'Updating...' : 'Update Profile'}</span>
          </button>
        </form>
      )}

      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8E4ED] p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#35145E] flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-[#4D2380]" /> Administrators &amp; Staff</h2>
            <div className="divide-y divide-[#E8E4ED]">
              {store.users.length === 0 ? (
                <p className="text-xs text-[#777381] py-4">No staff accounts configured yet.</p>
              ) : (
                store.users.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={u.avatarUrl} name={u.fullName} sizeClass="w-9 h-9" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#292333] truncate">{u.fullName}</div>
                        <div className="text-xs text-[#777381] truncate">{u.email}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-[#4D2380]">{u.roleLabel}</div>
                      <div className="text-[11px] text-[#777381]">{(ROLE_PERMISSIONS[u.roleCode] ?? []).slice(0, 3).join(', ')}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <form onSubmit={handleInvite} className="lg:col-span-5 bg-white rounded-2xl border border-[#E8E4ED] p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#35145E]">Add Administrator</h2>
            <input required value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Full Name" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input required type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="Email Address" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input required value={invPhone} onChange={(e) => setInvPhone(e.target.value)} placeholder="Phone Number" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <select value={invRole} onChange={(e) => setInvRole(e.target.value as UserRoleCode)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              {Object.entries(ROLE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <button type="submit" disabled={savingInvite} className="w-full inline-flex items-center justify-center gap-2 h-10 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingInvite && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingInvite ? 'Adding...' : 'Add User'}</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FDFCFE] border-b border-[#E8E4ED] text-[11px] font-bold text-[#777381] uppercase">
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4ED] text-xs">
              {store.auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#777381]">No audit events recorded yet.</td>
                </tr>
              ) : (
                store.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 text-[#777381] whitespace-nowrap">{formatRelativeTime(log.createdAt)}</td>
                    <td className="py-3 px-4 font-semibold text-[#292333] whitespace-nowrap">{log.actorName} ({log.actorRole})</td>
                    <td className="py-3 px-4 font-mono text-[#4D2380] whitespace-nowrap">{log.action}</td>
                    <td className="py-3 px-4 text-[#292333]">{log.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
