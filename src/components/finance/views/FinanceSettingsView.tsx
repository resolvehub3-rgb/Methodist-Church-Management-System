import { useState } from 'react';
import { Monitor, Moon, ShieldCheck, Sun, UserPlus, Users } from 'lucide-react';
import type {
  FinancePermission,
  FinanceRoleCode,
  FinanceSettings,
  FinanceThemePreference,
  FinanceWorkspaceData,
} from '../../../types/finance';
import {
  FINANCE_ROLE_DESCRIPTIONS,
  FINANCE_ROLE_LABELS,
  FINANCE_ROLE_PERMISSIONS,
  hasFinancePermission,
} from '../../../types/finance';
import { fromPesewas, toPesewas } from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  financeLabelClass,
  FinancePrimaryButton,
  FinanceSecondaryButton,
  FinanceSectionHeader,
  FinanceStatusText,
} from '../FinanceUI';

interface FinanceSettingsViewProps {
  data: FinanceWorkspaceData;
  themePreference: FinanceThemePreference;
  onChangeTheme: (theme: FinanceThemePreference) => void;
  onUpdateSettings: (input: Partial<FinanceSettings>) => Promise<void>;
  onManageStaff: (
    action: 'invite' | 'update' | 'suspend' | 'reactivate' | 'revoke',
    payload: {
      id?: string;
      fullName?: string;
      email?: string;
      phone?: string;
      financeRole?: FinanceRoleCode;
      customPermissions?: FinancePermission[];
    },
  ) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

const ROLE_CODES: FinanceRoleCode[] = [
  'finance_manager',
  'accountant',
  'cashier',
  'treasurer',
  'auditor',
];

export function FinanceSettingsView({
  data,
  themePreference,
  onChangeTheme,
  onUpdateSettings,
  onManageStaff,
  onNotify,
}: FinanceSettingsViewProps) {
  const canSettings = hasFinancePermission(data.callerPermissions, 'finance:settings_manage');
  const canStaff = hasFinancePermission(data.callerPermissions, 'finance:staff_manage');

  const [threshold, setThreshold] = useState(String(fromPesewas(data.settings.dualApprovalThresholdPesewas)));
  const [requireDualAll, setRequireDualAll] = useState(data.settings.requireDualApprovalForAllExpenses);
  const [autoPostIncome, setAutoPostIncome] = useState(data.settings.autoPostIncomeToLedger);
  const [allowNegativeFund, setAllowNegativeFund] = useState(data.settings.allowNegativeFundSpend);
  const [receiptPrefix, setReceiptPrefix] = useState(data.settings.receiptPrefix);
  const [voucherPrefix, setVoucherPrefix] = useState(data.settings.voucherPrefix);
  const [locationName, setLocationName] = useState(data.settings.churchLocationName);
  const [savingSettings, setSavingSettings] = useState(false);

  const [showInvite, setShowInvite] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<FinanceRoleCode>('accountant');
  const [busyStaff, setBusyStaff] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const thresholdPesewas = toPesewas(threshold);
    if (!Number.isFinite(thresholdPesewas) || thresholdPesewas < 0) {
      onNotify('Dual approval threshold must be a valid non-negative number.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      await onUpdateSettings({
        churchLocationName: locationName.trim() || 'Mamprobi Circuit',
        dualApprovalThresholdPesewas: thresholdPesewas,
        requireDualApprovalForAllExpenses: requireDualAll,
        autoPostIncomeToLedger: autoPostIncome,
        allowNegativeFundSpend: allowNegativeFund,
        receiptPrefix: receiptPrefix.trim().toUpperCase() || 'NZ-RCP',
        voucherPrefix: voucherPrefix.trim().toUpperCase() || 'NZ-PV',
      });
      onNotify('Finance settings saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim()) {
      onNotify('Staff full name and email are required.', 'error');
      return;
    }
    setBusyStaff(true);
    try {
      await onManageStaff('invite', {
        fullName: staffName.trim(),
        email: staffEmail.trim().toLowerCase(),
        phone: staffPhone.trim() || undefined,
        financeRole: staffRole,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffRole('accountant');
      setShowInvite(false);
      onNotify('Finance staff assignment added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to assign finance staff.', 'error');
    } finally {
      setBusyStaff(false);
    }
  };

  const handleStaffAction = async (
    action: 'update' | 'suspend' | 'reactivate' | 'revoke',
    id: string,
    financeRole?: FinanceRoleCode,
  ) => {
    setBusyStaff(true);
    try {
      await onManageStaff(action, { id, financeRole });
      onNotify(
        action === 'update' && financeRole
          ? `Role updated to ${FINANCE_ROLE_LABELS[financeRole]}.`
          : action === 'reactivate'
            ? 'Finance staff account activated.'
            : `Staff account updated (${action}).`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update staff account.', 'error');
    } finally {
      setBusyStaff(false);
    }
  };

  return (
    <div className="space-y-6">
      <FinanceSectionHeader
        title="Finance Settings"
        subtitle="Configure personal appearance, Ghana operating controls, approval thresholds, and finance staff RBAC."
      />

      {/* Personal Theme Preference */}
      <FinanceCard className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
            Portal Appearance (Per-User)
          </h3>
          <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-0.5">
            Applies only inside the Finance Portal and follows your account across sessions.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EEF5EF] dark:bg-[#0D1C12] border border-[#CBE0CF] dark:border-[#24432C]">
          {([
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'dark', label: 'Dark', icon: Moon },
            { id: 'system', label: 'System', icon: Monitor },
          ] as const).map((opt) => {
            const Icon = opt.icon;
            const active = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#024D18] dark:bg-[#12C80D] text-white dark:text-[#01240B]'
                    : 'text-[#35523E] dark:text-[#B9D6C0]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </FinanceCard>

      {/* Operating & Governance Controls */}
      <FinanceCard className="p-5">
        <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white mb-4">
          Operating Configuration &amp; Governance
        </h3>
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={financeLabelClass}>Country / Currency / Timezone</label>
              <input
                type="text"
                readOnly
                value="Ghana · GHS (GH₵) · Africa/Accra"
                className={`${financeInputClass} opacity-75`}
              />
            </div>
            <div>
              <label className={financeLabelClass}>Fiscal Year</label>
              <input
                type="text"
                readOnly
                value="January – December"
                className={`${financeInputClass} opacity-75`}
              />
            </div>
            <div>
              <label className={financeLabelClass}>Church Location</label>
              <input
                type="text"
                disabled={!canSettings}
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className={financeInputClass}
              />
            </div>
            <div>
              <label className={financeLabelClass}>Dual-Approval Threshold (GH₵)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!canSettings}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className={financeInputClass}
              />
            </div>
            <div>
              <label className={financeLabelClass}>Receipt Prefix</label>
              <input
                type="text"
                disabled={!canSettings}
                value={receiptPrefix}
                onChange={(e) => setReceiptPrefix(e.target.value)}
                className={financeInputClass}
              />
            </div>
            <div>
              <label className={financeLabelClass}>Payment Voucher Prefix</label>
              <input
                type="text"
                disabled={!canSettings}
                value={voucherPrefix}
                onChange={(e) => setVoucherPrefix(e.target.value)}
                className={financeInputClass}
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#E3EFE5] dark:border-[#24432C] text-xs">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canSettings}
                checked={requireDualAll}
                onChange={(e) => setRequireDualAll(e.target.checked)}
              />
              <span className="font-medium text-[#013C12] dark:text-white">
                Require dual approval (Stage 1 + Final) for all expense requests
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canSettings}
                checked={autoPostIncome}
                onChange={(e) => setAutoPostIncome(e.target.checked)}
              />
              <span className="font-medium text-[#013C12] dark:text-white">
                Automatically post recorded income entries to the General Ledger
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canSettings}
                checked={allowNegativeFund}
                onChange={(e) => setAllowNegativeFund(e.target.checked)}
              />
              <span className="font-medium text-[#013C12] dark:text-white">
                Allow spending beyond available fund balance (leave unchecked to enforce guard)
              </span>
            </label>
          </div>

          {canSettings && (
            <div className="flex justify-end pt-2">
              <FinancePrimaryButton type="submit" disabled={savingSettings}>
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </FinancePrimaryButton>
            </div>
          )}
        </form>
      </FinanceCard>

      {/* Finance Staff Access Management */}
      <FinanceCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3EFE5] dark:border-[#24432C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
              Finance Staff Accounts &amp; Role Access
            </h3>
            <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-0.5">
              Assign least-privilege roles enforced by backend checks and database RLS policies.
            </p>
          </div>
          {canStaff && (
            <FinancePrimaryButton onClick={() => setShowInvite((v) => !v)}>
              <UserPlus className="w-4 h-4" />
              {showInvite ? 'Close Form' : 'Assign Finance Staff'}
            </FinancePrimaryButton>
          )}
        </div>

        {showInvite && canStaff && (
          <form onSubmit={handleInviteStaff} className="p-5 bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className={financeLabelClass}>Full Name *</label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Staff member's name"
                className={financeInputClass}
                required
              />
            </div>
            <div>
              <label className={financeLabelClass}>Email Address *</label>
              <input
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="staff@church.org"
                className={financeInputClass}
                required
              />
            </div>
            <div>
              <label className={financeLabelClass}>Finance Role</label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as FinanceRoleCode)}
                className={financeInputClass}
              >
                {ROLE_CODES.map((rc) => (
                  <option key={rc} value={rc}>{FINANCE_ROLE_LABELS[rc]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={financeLabelClass}>Phone (optional)</label>
              <input
                type="tel"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="024 XXX XXXX"
                className={financeInputClass}
              />
            </div>
            <div className="lg:col-span-4 flex justify-end gap-2">
              <FinanceSecondaryButton onClick={() => setShowInvite(false)}>Cancel</FinanceSecondaryButton>
              <FinancePrimaryButton type="submit" disabled={busyStaff}>
                {busyStaff ? 'Assigning...' : 'Save Assignment'}
              </FinancePrimaryButton>
            </div>
          </form>
        )}

        {data.staffAssignments.length === 0 ? (
          <FinanceEmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="No Dedicated Finance Staff Assigned"
            description="Church Administrators can assign Finance Managers, Accountants, Cashiers, Treasurers, and read-only Auditors here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-3 px-4 font-semibold">Name</th>
                  <th className="py-3 px-4 font-semibold">Email</th>
                  <th className="py-3 px-4 font-semibold">Finance Role</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canStaff && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {data.staffAssignments.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-semibold text-[#013C12] dark:text-white">{s.fullName}</td>
                    <td className="py-3 px-4 text-[#4B6352] dark:text-[#B9D6C0]">{s.email}</td>
                    <td className="py-3 px-4">
                      {canStaff ? (
                        <select
                          aria-label={`Change finance role for ${s.fullName}`}
                          disabled={busyStaff}
                          value={s.financeRole}
                          onChange={(e) => void handleStaffAction('update', s.id, e.target.value as FinanceRoleCode)}
                          className="h-8 px-2.5 rounded-lg border border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#0D1C12] text-xs font-semibold text-[#024D18] dark:text-[#12C80D] disabled:opacity-50"
                        >
                          {ROLE_CODES.map((rc) => (
                            <option key={rc} value={rc}>{FINANCE_ROLE_LABELS[rc]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-semibold text-[#024D18] dark:text-[#12C80D]">
                          {FINANCE_ROLE_LABELS[s.financeRole]}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4"><FinanceStatusText status={s.status} /></td>
                    {canStaff && (
                      <td className="py-3 px-4 text-right space-x-2.5 whitespace-nowrap">
                        {(s.status === 'Invited' || s.status === 'Suspended') && (
                          <button
                            type="button"
                            disabled={busyStaff}
                            onClick={() => handleStaffAction('reactivate', s.id)}
                            className="text-[#024D18] dark:text-[#12C80D] font-semibold hover:underline cursor-pointer"
                          >
                            {s.status === 'Invited' ? 'Activate' : 'Reactivate'}
                          </button>
                        )}
                        {s.status === 'Active' && (
                          <button
                            type="button"
                            disabled={busyStaff}
                            onClick={() => handleStaffAction('suspend', s.id)}
                            className="text-[#B45309] dark:text-[#FBBF24] font-semibold hover:underline cursor-pointer"
                          >
                            Suspend
                          </button>
                        )}
                        {s.status !== 'Revoked' && (
                          <button
                            type="button"
                            disabled={busyStaff}
                            onClick={() => handleStaffAction('revoke', s.id)}
                            className="text-[#B91C1C] dark:text-[#F87171] font-semibold hover:underline cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>

      {/* Role Permissions Matrix */}
      <FinanceCard className="p-5 space-y-3">
        <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
          Finance Role Capabilities Reference
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
          {ROLE_CODES.map((rc) => (
            <div
              key={rc}
              className="rounded-xl border border-[#D9E7DC] dark:border-[#24432C] bg-[#F8FBF8] dark:bg-[#0D1C12] p-3.5"
            >
              <div className="font-display font-bold text-[#013C12] dark:text-white">
                {FINANCE_ROLE_LABELS[rc]}
              </div>
              <p className="text-[11px] text-[#4B6352] dark:text-[#B9D6C0] mt-1 leading-relaxed">
                {FINANCE_ROLE_DESCRIPTIONS[rc]}
              </p>
              <div className="text-[10.5px] font-semibold text-[#024D18] dark:text-[#12C80D] mt-2">
                {FINANCE_ROLE_PERMISSIONS[rc].length} granted permission{FINANCE_ROLE_PERMISSIONS[rc].length === 1 ? '' : 's'}
              </div>
            </div>
          ))}
        </div>
      </FinanceCard>
    </div>
  );
}
