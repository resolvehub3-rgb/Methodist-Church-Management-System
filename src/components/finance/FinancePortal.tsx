import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type {
  FinanceNavSection,
  FinanceThemePreference,
  FinanceWorkspaceData,
} from '../../types/finance';
import { FINANCE_ROLE_LABELS } from '../../types/finance';
import type { AdminUser, Member, Pledge } from '../../types/gracehub';
import { financeApi } from '../../lib/financeApi';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { createEmptyFinanceWorkspace } from '../../utils/financeEngine';
import { FinanceDashboardView } from './FinanceDashboardView';
import { FinancePortalShell } from './FinancePortalShell';
import { FinancePrimaryButton } from './FinanceUI';
import { IncomeManagementView } from './views/IncomeManagementView';
import { ExpenseManagementView } from './views/ExpenseManagementView';
import { AccountingLedgerView } from './views/AccountingLedgerView';
import { BankCashManagementView } from './views/BankCashManagementView';
import { FundManagementView } from './views/FundManagementView';
import { BudgetManagementView } from './views/BudgetManagementView';
import { ApprovalManagementView } from './views/ApprovalManagementView';
import { DepartmentsMinistriesFinanceView } from './views/DepartmentsMinistriesFinanceView';
import { FinancialReportsView } from './views/FinancialReportsView';
import { ReceiptsDocumentsView } from './views/ReceiptsDocumentsView';
import { AuditAccountabilityView } from './views/AuditAccountabilityView';
import { DataMigrationView } from './views/DataMigrationView';
import { FinanceSettingsView } from './views/FinanceSettingsView';
import { IntelligenceCentreView } from '../intelligence/IntelligenceCentreView';
import { IntelligenceSidePanel } from '../intelligence/IntelligenceSidePanel';
import { useIntelligence } from '../../hooks/useIntelligence';

interface FinancePortalProps {
  currentUser: AdminUser;
  members: readonly Member[];
  pledges: readonly Pledge[];
  departments: readonly string[];
  onBackToNazareth?: () => void;
  onSignOut?: () => void;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function FinancePortal({
  currentUser,
  members,
  pledges,
  departments,
  onBackToNazareth,
  onSignOut,
  onNotify,
}: FinancePortalProps) {
  const themeStorageKey = `nazareth_finance_theme:${currentUser.id || currentUser.email || 'default'}`;

  const [activeSection, setActiveSection] = useState<FinanceNavSection>('dashboard');
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [data, setData] = useState<FinanceWorkspaceData>(() =>
    createEmptyFinanceWorkspace(currentUser.roleCode || 'church_admin', true),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const financeAi = useIntelligence('finance', true);

  const [themePreference, setThemePreference] = useState<FinanceThemePreference>(() => {
    try {
      const saved = window.localStorage.getItem(themeStorageKey);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'light';
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (ev: MediaQueryListEvent) => setSystemPrefersDark(ev.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  const isDarkResolved =
    themePreference === 'dark' || (themePreference === 'system' && systemPrefersDark);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const workspace = await financeApi.getWorkspace();
      setData(workspace);
      setLoadError('');
      if (
        workspace.settings.themePreference &&
        (workspace.settings.themePreference === 'light' ||
          workspace.settings.themePreference === 'dark' ||
          workspace.settings.themePreference === 'system')
      ) {
        const storedLocal = (() => {
          try {
            return window.localStorage.getItem(themeStorageKey);
          } catch {
            return null;
          }
        })();
        if (!storedLocal) {
          setThemePreference(workspace.settings.themePreference);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load Finance Portal workspace.');
    } finally {
      setLoading(false);
    }
  }, [themeStorageKey]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let timer: number | null = null;
    const scheduleReload = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        void loadWorkspace();
      }, 250);
    };
    const channel = supabase
      .channel('nazareth-finance-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_role_assignments' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_income_records' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_expense_requests' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_journal_entries' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_funds' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budgets' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_accounts' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_movements' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_receipts' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_settings' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_audit_logs' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'donations' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pledges' }, scheduleReload)
      .subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleReload();
    };
    window.addEventListener('focus', scheduleReload);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', scheduleReload);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timer !== null) window.clearTimeout(timer);
      supabase?.removeChannel(channel);
    };
  }, [loadWorkspace]);

  const handleChangeTheme = async (theme: FinanceThemePreference) => {
    setThemePreference(theme);
    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // Ignore storage write errors
    }
    try {
      await financeApi.saveThemePreference(theme);
    } catch {
      // Preference remains applied locally even if DB schema is pending
    }
  };

  const pendingApprovalsCount = useMemo(
    () =>
      data.expenseRequests.filter(
        (e) => e.status === 'Pending Approval' || e.status === 'Manager Approved',
      ).length,
    [data.expenseRequests],
  );

  const roleLabel = data.callerFinanceRole
    ? FINANCE_ROLE_LABELS[data.callerFinanceRole]
    : currentUser.roleLabel || 'Church Admin';

  const applyWorkspace = (next: FinanceWorkspaceData) => {
    setData(next);
  };

  return (
    <FinancePortalShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      themePreference={themePreference}
      onChangeTheme={handleChangeTheme}
      pendingApprovalsCount={pendingApprovalsCount}
      currentUser={currentUser}
      roleLabel={roleLabel}
      onBackToNazareth={onBackToNazareth}
      onSignOut={onSignOut}
      onOpenIntelligence={() => setAiPanelOpen(true)}
      intelligenceAlertsCount={financeAi.snapshot?.openAlertsCount ?? 0}
      isDarkResolved={isDarkResolved}
    >
      {/* Schema Setup Banner (only if Supabase tables haven't been created yet) */}
      {!data.schemaReady && (
        <div className="mb-5 rounded-2xl border border-[#F5DFB0] dark:border-[#4A3B1E] bg-[#FFF9ED] dark:bg-[#231E12] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-[#92400E] dark:text-[#FDE68A]">
                Database Finance Tables Not Installed Yet
              </div>
              <p className="text-[#7C5B19] dark:text-[#E6D5A9] mt-0.5">
                Run the updated <code>supabase/schema.sql</code> script once in your Supabase SQL Editor to enable real Finance Portal storage, double-entry RPCs, and role-based RLS policies.
              </p>
            </div>
          </div>
          <FinancePrimaryButton onClick={() => void loadWorkspace()}>
            <RefreshCw className="w-4 h-4" />
            Re-check Database
          </FinancePrimaryButton>
        </div>
      )}

      {loadError && (
        <div className="mb-5 rounded-2xl border border-[#F6CCCC] dark:border-[#492A2D] bg-[#FFF3F3] dark:bg-[#2B191B] p-4 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <img
            src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
            alt="The Methodist Church Ghana"
            className="w-14 h-14 object-contain animate-pulse mb-3"
          />
          <div className="font-display text-sm font-bold text-[#013C12] dark:text-white">
            Loading Nazareth Finance Portal...
          </div>
          <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
            Fetching live ledgers and balances
          </p>
        </div>
      ) : (
        <>
          {activeSection === 'dashboard' && (
            <FinanceDashboardView
              data={data}
              pledges={pledges}
              departments={departments}
              isDark={isDarkResolved}
              onNavigate={setActiveSection}
              intelligenceSnapshot={financeAi.snapshot}
              intelligenceLoading={financeAi.loading}
              intelligenceRefreshing={financeAi.refreshing}
              onRefreshIntelligence={financeAi.refresh}
              onOpenIntelligencePanel={() => setAiPanelOpen(true)}
              onInitializeStructure={async () => {
                try {
                  applyWorkspace(await financeApi.initializeStructure());
                  onNotify('Standard Chart of Accounts, funds, and fiscal periods initialized.', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Initialization failed.', 'error');
                }
              }}
            />
          )}

          {activeSection === 'income' && (
            <IncomeManagementView
              data={data}
              members={members}
              departments={departments}
              onCreateIncome={async (input) => applyWorkspace(await financeApi.createIncome(input))}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'expenses' && (
            <ExpenseManagementView
              data={data}
              departments={departments}
              onCreateExpense={async (input) => applyWorkspace(await financeApi.createExpenseRequest(input))}
              onTransitionExpense={async (id, action, options) =>
                applyWorkspace(await financeApi.transitionExpense(id, action, options))
              }
              onNotify={onNotify}
            />
          )}

          {activeSection === 'ledger' && (
            <AccountingLedgerView
              data={data}
              onCreateAccount={async (input) => applyWorkspace(await financeApi.createAccount(input))}
              onCreateJournal={async (input) => applyWorkspace(await financeApi.createJournalEntry(input))}
              onReverseJournal={async (id, reason) =>
                applyWorkspace(await financeApi.reverseJournalEntry(id, reason))
              }
              onTogglePeriod={async (id, status) =>
                applyWorkspace(await financeApi.togglePeriod(id, status))
              }
              onCreateCounterparty={async (input) =>
                applyWorkspace(await financeApi.createCounterparty(input))
              }
              onSettleCounterparty={async (id, amount) =>
                applyWorkspace(await financeApi.settleCounterparty(id, amount))
              }
              onInitializeStructure={async () => {
                applyWorkspace(await financeApi.initializeStructure());
                onNotify('Standard Chart of Accounts, funds, and fiscal periods initialized.', 'success');
              }}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'banking' && (
            <BankCashManagementView
              data={data}
              onCreateBankAccount={async (input) => applyWorkspace(await financeApi.createBankAccount(input))}
              onRecordMovement={async (input) => applyWorkspace(await financeApi.recordBankMovement(input))}
              onCompleteReconciliation={async (input) =>
                applyWorkspace(await financeApi.completeReconciliation(input))
              }
              onNotify={onNotify}
            />
          )}

          {activeSection === 'funds' && (
            <FundManagementView
              data={data}
              onCreateFund={async (input) => applyWorkspace(await financeApi.createFund(input))}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'budgets' && (
            <BudgetManagementView
              data={data}
              departments={departments}
              onCreateBudget={async (input) => applyWorkspace(await financeApi.createBudget(input))}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'approvals' && (
            <ApprovalManagementView
              data={data}
              currentUserId={currentUser.id}
              onTransitionExpense={async (id, action, options) =>
                applyWorkspace(await financeApi.transitionExpense(id, action, options))
              }
              onNotify={onNotify}
            />
          )}

          {activeSection === 'departments' && (
            <DepartmentsMinistriesFinanceView data={data} departments={departments} />
          )}

          {activeSection === 'reports' && (
            <FinancialReportsView data={data} onNotify={onNotify} />
          )}

          {activeSection === 'receipts' && (
            <ReceiptsDocumentsView
              data={data}
              onReprintReceipt={async (id) => applyWorkspace(await financeApi.reprintReceipt(id))}
              onCancelReceipt={async (id, reason) =>
                applyWorkspace(await financeApi.cancelReceipt(id, reason))
              }
              onNotify={onNotify}
            />
          )}

          {activeSection === 'audit' && <AuditAccountabilityView data={data} />}

          {activeSection === 'migration' && (
            <DataMigrationView
              data={data}
              onImportBatch={async (fileName, rows, notes) => {
                const res = await financeApi.importMigrationBatch(fileName, rows, notes);
                applyWorkspace(res.data);
                return { importedCount: res.importedCount };
              }}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'intelligence' && (
            <IntelligenceCentreView
              domain="finance"
              snapshot={financeAi.snapshot}
              loading={financeAi.loading}
              refreshing={financeAi.refreshing}
              isDark={isDarkResolved}
              onRefresh={financeAi.refresh}
              onNavigate={(sec) => setActiveSection(sec as FinanceNavSection)}
              onAcknowledge={financeAi.acknowledge}
              onOpenSidePanel={() => setAiPanelOpen(true)}
            />
          )}

          {activeSection === 'settings' && (
            <FinanceSettingsView
              data={data}
              themePreference={themePreference}
              onChangeTheme={handleChangeTheme}
              onUpdateSettings={async (input) => applyWorkspace(await financeApi.updateSettings(input))}
              onManageStaff={async (action, payload) =>
                applyWorkspace(await financeApi.manageStaff(action, payload))
              }
              onNotify={onNotify}
            />
          )}
        </>
      )}

      <IntelligenceSidePanel
        open={aiPanelOpen}
        onClose={() => setAiPanelOpen(false)}
        domain="finance"
        pageContext={activeSection}
        snapshot={financeAi.snapshot}
        loading={financeAi.loading}
        refreshing={financeAi.refreshing}
        error={financeAi.error}
        isDark={isDarkResolved}
        onRefresh={financeAi.refresh}
        onAsk={(q) => financeAi.ask(q, activeSection)}
        onNavigate={(sec) => setActiveSection(sec as FinanceNavSection)}
        onOpenCentre={() => setActiveSection('intelligence')}
        onAcknowledge={financeAi.acknowledge}
      />
    </FinancePortalShell>
  );
}
