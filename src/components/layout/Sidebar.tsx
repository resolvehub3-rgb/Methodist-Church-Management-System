import {
  BarChart3,
  BookOpen,
  Brain,
  CalendarDays,
  ClipboardCheck,
  HandHeart,
  Heart,
  LayoutGrid,
  LogOut,
  Settings,
  UserCheck,
  Users,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import type { AdminUser, NavSection } from '../../types/gracehub';
import { Avatar } from '../ui/Avatar';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  membersCount: number;
  upcomingEventsCount: number;
  prayerRequestsCount: number;
  currentUser: AdminUser;
  onSignOut: () => void;
  onOpenFinancePortal?: () => void;
}

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: typeof LayoutGrid;
  badgeKey?: 'members' | 'events' | 'prayer';
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'members', label: 'Members', icon: Users, badgeKey: 'members' },
  { id: 'ministries', label: 'Ministries', icon: UsersRound },
  { id: 'events', label: 'Events', icon: CalendarDays, badgeKey: 'events' },
  { id: 'donations', label: 'Donations', icon: Heart },
  { id: 'sermons', label: 'Sermons', icon: BookOpen },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'prayer-requests', label: 'Prayer Requests', icon: HandHeart, badgeKey: 'prayer' },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'volunteers', label: 'Volunteers', icon: UserCheck },
  { id: 'intelligence', label: 'Intelligence', icon: Brain },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function GraceHubLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`flex items-center ${compact ? 'justify-center' : 'gap-3'}`}>
      <img
        src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
        alt="The Methodist Church Ghana"
        className="w-11 h-11 object-contain shrink-0"
      />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="font-display text-[21px] font-extrabold tracking-tight text-white">
            Nazareth
          </div>
          <div className="text-[11px] font-bold tracking-[0.12em] text-[#E8BD43] mt-0.5 whitespace-nowrap">
            CHURCH SYSTEM
          </div>
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  mobileOpen,
  onCloseMobile,
  membersCount,
  upcomingEventsCount,
  prayerRequestsCount,
  currentUser,
  onSignOut,
  onOpenFinancePortal,
}: SidebarProps) {
  const getBadge = (key?: NavItemConfig['badgeKey']) => {
    if (key === 'members') return membersCount.toLocaleString();
    if (key === 'events') return String(upcomingEventsCount);
    if (key === 'prayer') return String(prayerRequestsCount);
    return null;
  };

  const renderContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full bg-[#35145E] text-white select-none">
      {/* Brand Lockup */}
      <div className={`flex items-center justify-between px-4 h-[68px] border-b border-white/10 shrink-0 ${isCompact ? 'justify-center px-2' : ''}`}>
        <GraceHubLogo compact={isCompact} />
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto sidebar-scroll px-3 py-4">
        {!isCompact && (
          <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-[0.14em] text-[#AE9BC7]">
            MAIN MENU
          </div>
        )}

        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badge = getBadge(item.badgeKey);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                title={isCompact ? item.label : undefined}
                className={`w-full flex items-center ${isCompact ? 'justify-center px-2' : 'justify-between px-3'} py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap ${
                  isActive
                    ? 'bg-[#E8BD43] text-[#291047] font-semibold shadow-sm'
                    : 'text-[#EAE2F5] hover:bg-[#4D2380] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#291047]' : 'text-[#DCCCF0]'}`} />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </span>
                {!isCompact && badge && (
                  <span
                    className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums leading-tight ${
                      isActive
                        ? 'bg-[#291047] text-[#E8BD43]'
                        : 'bg-[#D9A91F] text-[#291047]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {onOpenFinancePortal && (
          <div className="mt-4 pt-3 border-t border-white/10">
            {!isCompact && (
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-[0.14em] text-[#9EDB9B]">
                WORKSPACE
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onOpenFinancePortal();
                onCloseMobile();
              }}
              title={isCompact ? 'Finance Portal' : undefined}
              className={`w-full flex items-center ${isCompact ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-xl text-[13.5px] font-semibold bg-[#024D18] hover:bg-[#056120] border border-[#12C80D]/40 text-white transition-colors whitespace-nowrap cursor-pointer`}
            >
              <Wallet className="w-[18px] h-[18px] text-[#12C80D] shrink-0" />
              {!isCompact && <span className="truncate">Finance Portal</span>}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Profile Strip */}
      <div className={`border-t border-white/10 bg-[#291047]/80 px-3 py-3 shrink-0 flex items-center ${isCompact ? 'justify-center' : 'justify-between gap-2'}`}>
        <button
          type="button"
          onClick={() => {
            onSelectSection('settings');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity"
        >
          <Avatar
            src={currentUser.avatarUrl}
            name={currentUser.fullName || 'Administrator'}
            sizeClass="w-9 h-9"
            tone="gold"
            className="ring-2 ring-[#E8BD43]/60"
          />
          {!isCompact && (
            <div className="min-w-0 leading-tight">
              <div className="text-[13px] font-semibold text-white truncate">{currentUser.fullName || 'Administrator'}</div>
              <div className="text-[11px] text-[#CBB7E3] truncate">{currentUser.roleLabel || 'Church Admin'}</div>
            </div>
          )}
        </button>
        {!isCompact && (
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 rounded-lg text-[#D8C6EF] hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden lg:block fixed top-0 left-0 bottom-0 z-30 transition-[width] duration-200 border-r border-[#291047] ${
          collapsed ? 'w-[76px]' : 'w-[244px]'
        }`}
      >
        {renderContent(collapsed)}
      </aside>

      {/* Mobile Drawer Backdrop & Sidebar */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#291047]/55 backdrop-blur-[1px]"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`lg:hidden fixed top-0 left-0 bottom-0 z-50 w-[264px] transform transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderContent(false)}
      </aside>
    </>
  );
}
