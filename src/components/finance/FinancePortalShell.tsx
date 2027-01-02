import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Brain,
  Building2,
  CheckSquare,
  FileSpreadsheet,
  FolderKanban,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Receipt,
  Settings,
  ShieldCheck,
  Sun,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { FinanceNavSection, FinanceThemePreference } from '../../types/finance';
import type { AdminUser } from '../../types/gracehub';
import { Avatar } from '../ui/Avatar';
import { IntelligenceBadgeButton } from '../intelligence/IntelligenceBadgeButton';

interface FinancePortalShellProps {
  activeSection: FinanceNavSection;
  onSelectSection: (section: FinanceNavSection) => void;
  themePreference: FinanceThemePreference;
  onChangeTheme: (theme: FinanceThemePreference) => void;
  pendingApprovalsCount: number;
  currentUser: AdminUser;
  roleLabel: string;
  onBackToNazareth?: () => void;
  onSignOut?: () => void;
  onOpenIntelligence?: () => void;
  intelligenceAlertsCount?: number;
  isDarkResolved: boolean;
  children: ReactNode;
}

const FINANCE_NAV: Array<{
  id: FinanceNavSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'income', label: 'Income Management', icon: Wallet },
  { id: 'expenses', label: 'Expense Management', icon: ArrowLeftRight },
  { id: 'ledger', label: 'Accounting & Ledger', icon: BookOpen },
  { id: 'banking', label: 'Bank & Cash Management', icon: Landmark },
  { id: 'funds', label: 'Fund Management', icon: FolderKanban },
  { id: 'budgets', label: 'Budget Management', icon: BarChart3 },
  { id: 'approvals', label: 'Approval Management', icon: CheckSquare },
  { id: 'departments', label: 'Departments & Ministries', icon: Building2 },
  { id: 'reports', label: 'Financial Reports', icon: FileSpreadsheet },
  { id: 'receipts', label: 'Receipts & Documents', icon: Receipt },
  { id: 'audit', label: 'Audit & Accountability', icon: ShieldCheck },
  { id: 'migration', label: 'Data Migration', icon: Upload },
  { id: 'intelligence', label: 'Financial Intelligence', icon: Brain },
  { id: 'settings', label: 'Finance Settings', icon: Settings },
];

export function FinancePortalShell({
  activeSection,
  onSelectSection,
  themePreference,
  onChangeTheme,
  pendingApprovalsCount,
  currentUser,
  roleLabel,
  onBackToNazareth,
  onSignOut,
  onOpenIntelligence,
  intelligenceAlertsCount = 0,
  isDarkResolved,
  children,
}: FinancePortalShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Sync .dark class strictly while inside the Finance Portal workspace
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkResolved) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    return () => {
      root.classList.remove('dark');
    };
  }, [isDarkResolved]);

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-[#024D18] dark:bg-[#013C12] text-white select-none">
      {/* Unmodified Official Church Logo + Nazareth Branding */}
      <div className="flex items-center justify-between px-4 h-[72px] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
            alt="The Methodist Church Ghana"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div className="leading-tight min-w-0">
            <div className="font-display text-[20px] font-extrabold tracking-tight text-white">
              Nazareth
            </div>
            <div className="text-[10.5px] font-bold tracking-[0.12em] text-[#B9D6C0] whitespace-nowrap">
              FINANCE PORTAL
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close finance menu"
          className="lg:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 14 Navigation Items */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-3 space-y-1" aria-label="Finance portal navigation">
        {FINANCE_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#12C80D] text-[#01240B] font-bold shadow-sm'
                  : 'text-[#E3F1E6] hover:bg-white/10 hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-[#01240B]' : 'text-[#B9D6C0]'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'approvals' && pendingApprovalsCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-extrabold tabular-nums ${
                    active ? 'bg-[#013C12] text-white' : 'bg-[#DC2626] text-white'
                  }`}
                >
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Trust Block & Switch Back */}
      <div className="px-3 pb-4 pt-2 space-y-3 border-t border-white/10 shrink-0">
        <div className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#12C80D]/20 text-[#12C80D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-xs font-bold text-white">Secure & Trusted</div>
            <div className="text-[10.5px] text-[#B9D6C0]">Nazareth Finance</div>
          </div>
        </div>

        <p className="font-serif italic text-center text-[13px] text-[#D7EAD9]">
          &ldquo;Stewardship for a Greater Church&rdquo;
        </p>

        {onBackToNazareth && (
          <button
            type="button"
            onClick={onBackToNazareth}
            className="w-full h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Nazareth Main
          </button>
        )}

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-9 rounded-xl bg-white/10 hover:bg-[#DC2626]/25 border border-white/10 hover:border-[#F87171]/40 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F9F6] dark:bg-[#08140C] text-[#013C12] dark:text-white transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block fixed top-0 left-0 bottom-0 w-[256px] z-30 border-r border-[#013C12] dark:border-[#24432C]">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`lg:hidden fixed top-0 left-0 bottom-0 w-[268px] z-50 transform transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderSidebar()}
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-[256px] min-h-screen flex flex-col">
        {/* Finance Top Header */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0B1B10]/95 backdrop-blur border-b border-[#D9E7DC] dark:border-[#24432C] px-4 sm:px-6 h-[74px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open finance navigation menu"
              className="lg:hidden p-2 rounded-xl border border-[#D4E4D7] dark:border-[#24432C] text-[#013C12] dark:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="w-11 h-11 rounded-2xl bg-[#12C80D] text-[#01240B] flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#013C12] dark:text-white leading-tight truncate">
                Finance Portal
              </h1>
              <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] hidden sm:block truncate">
                Church Financial Management &amp; Accounting
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Per-User Theme Switcher: Light / Dark / System */}
            <div
              className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#EEF5EF] dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C]"
              role="group"
              aria-label="Finance portal appearance"
            >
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
                    className={`h-7 px-2.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#024D18] dark:bg-[#12C80D] text-white dark:text-[#01240B]'
                        : 'text-[#35523E] dark:text-[#B9D6C0] hover:text-[#013C12] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Persistent AI Intelligence Button */}
            {onOpenIntelligence && (
              <IntelligenceBadgeButton
                onClick={onOpenIntelligence}
                alertsCount={intelligenceAlertsCount}
                label="Nazareth Financial Intelligence"
                compact
              />
            )}

            {/* Functional Approvals Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Pending approval notifications"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative w-9 h-9 rounded-xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] flex items-center justify-center text-[#013C12] dark:text-white hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {pendingApprovalsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] shadow-lg p-3 z-50">
                  <div className="text-xs font-bold text-[#013C12] dark:text-white mb-2">
                    Finance Alerts
                  </div>
                  {pendingApprovalsCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectSection('approvals');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-[#FFF9ED] dark:bg-[#232615] hover:opacity-90 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#92400E] dark:text-[#FBBF24]">
                        {pendingApprovalsCount} expense approval{pendingApprovalsCount === 1 ? '' : 's'} waiting
                      </div>
                      <div className="text-[11px] text-[#7C5B19] dark:text-[#D5C392] mt-0.5">
                        Click to review in Approval Management
                      </div>
                    </button>
                  ) : (
                    <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] py-2">
                      No pending financial approvals right now.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="flex items-center gap-2.5 pl-1">
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.fullName || 'Finance User'}
                sizeClass="w-9 h-9"
                tone="purple"
              />
              <div className="hidden sm:block leading-tight">
                <div className="text-xs font-bold text-[#013C12] dark:text-white truncate max-w-[130px]">
                  {currentUser.fullName || 'Administrator'}
                </div>
                <div className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0] truncate max-w-[130px]">
                  {roleLabel}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
