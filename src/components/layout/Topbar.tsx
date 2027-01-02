import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  User,
} from 'lucide-react';
import type { AdminUser, NavSection, NotificationItem } from '../../types/gracehub';
import { formatRelativeTime } from '../../utils/analytics';
import { Avatar } from '../ui/Avatar';
import { IntelligenceBadgeButton } from '../intelligence/IntelligenceBadgeButton';

interface TopbarProps {
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onAddMember: () => void;
  currentUser: AdminUser;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onMarkNotificationRead: (id: string) => void;
  onNavigate: (section: NavSection) => void;
  onSignOut: () => void;
  onOpenIntelligence?: () => void;
  intelligenceAlertsCount?: number;
}

export function Topbar({
  onToggleSidebar,
  onOpenSearch,
  onAddMember,
  currentUser,
  notifications,
  onMarkAllRead,
  onMarkNotificationRead,
  onNavigate,
  onSignOut,
  onOpenIntelligence,
  intelligenceAlertsCount = 0,
}: TopbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="sticky top-0 z-30 h-[68px] bg-white/95 backdrop-blur-md border-b border-[#E8E4ED] shadow-[0_1px_6px_rgba(41,16,71,0.04)] px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
      {/* Left: Menu toggle + Search */}
      <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          className="p-2 rounded-lg text-[#292333] hover:bg-[#F7F5FA] transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex items-center justify-between gap-3 w-full h-10 px-3.5 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED] text-left text-[13.5px] text-[#777381] hover:border-[#4D2380]/40 transition-colors min-w-0"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Search className="w-4 h-4 text-[#777381] shrink-0" />
            <span className="truncate">Search members, events, donations...</span>
          </span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-semibold text-[#777381] bg-white border border-[#E8E4ED] rounded-md shrink-0">
            ⌘ K
          </kbd>
        </button>
      </div>

      {/* Right: Date + Add Member + Notifications + Profile */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
        <div className="hidden xl:flex items-center gap-2 px-3.5 h-10 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED] text-[13px] font-medium text-[#292333] whitespace-nowrap">
          <Calendar className="w-4 h-4 text-[#4D2380]" />
          <span>{formattedDate}</span>
        </div>

        <button
          type="button"
          onClick={onAddMember}
          className="inline-flex items-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#E8BD43]" />
          <span className="hidden sm:inline">Add Member</span>
        </button>

        {onOpenIntelligence && (
          <IntelligenceBadgeButton
            onClick={onOpenIntelligence}
            alertsCount={intelligenceAlertsCount}
            label="Nazareth Intelligence"
            compact
          />
        )}

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            aria-label={`Notifications (${unreadCount} unread)`}
            className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#292333] hover:bg-[#F7F5FA] transition-colors"
          >
            <Bell className="w-[19px] h-[19px]" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#35145E] text-[#E8BD43] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-[#E8E4ED] shadow-xl overflow-hidden z-40">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8E4ED]">
                <span className="text-sm font-bold text-[#35145E]">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-semibold text-[#D9A91F] hover:text-[#35145E] transition-colors"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#E8E4ED]">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[#777381]">No notifications yet.</div>
                ) : (
                  notifications.slice(0, 12).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onMarkNotificationRead(n.id);
                        if (n.type === 'donation') onNavigate('donations');
                        else if (n.type === 'member') onNavigate('members');
                        else if (n.type === 'event') onNavigate('events');
                        else if (n.type === 'prayer') onNavigate('prayer-requests');
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-[#F7F5FA] transition-colors ${!n.isRead ? 'bg-[#F7F5FA]/70' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`text-[13px] ${!n.isRead ? 'font-bold text-[#35145E]' : 'font-medium text-[#292333]'}`}>
                          {n.title}
                        </span>
                        <span className="text-[11px] text-[#777381] shrink-0 tabular-nums">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#777381] mt-1 leading-relaxed">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Profile Dropdown */}
        <div className="relative pl-2 border-l border-[#E8E4ED]" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-[#F7F5FA] transition-colors"
            aria-label="Administrator profile menu"
          >
            <Avatar
              src={currentUser.avatarUrl}
              name={currentUser.fullName || 'Administrator'}
              sizeClass="w-9 h-9"
              tone="purple"
            />
            <div className="hidden md:block text-left leading-tight">
              <div className="text-[13px] font-bold text-[#292333]">{currentUser.fullName || 'Administrator'}</div>
              <div className="text-[11px] text-[#777381]">{currentUser.roleLabel || 'Administrator'}</div>
            </div>
            <ChevronDown className="w-4 h-4 text-[#777381] hidden md:block" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-[#E8E4ED] shadow-xl py-1.5 z-40">
              <div className="px-4 py-2.5 border-b border-[#E8E4ED]">
                <div className="text-sm font-bold text-[#35145E] truncate">{currentUser.fullName || 'Administrator'}</div>
                <div className="text-xs text-[#777381] truncate">{currentUser.email || 'Set profile email in Settings'}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-[#292333] hover:bg-[#F7F5FA]"
              >
                <User className="w-4 h-4 text-[#4D2380]" />
                <span>My Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-[#292333] hover:bg-[#F7F5FA]"
              >
                <Settings className="w-4 h-4 text-[#4D2380]" />
                <span>Account Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('settings');
                  setProfileOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-[#292333] hover:bg-[#F7F5FA]"
              >
                <KeyRound className="w-4 h-4 text-[#4D2380]" />
                <span>Change Password</span>
              </button>
              <div className="my-1 border-t border-[#E8E4ED]" />
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-semibold text-[#9B2C3B] hover:bg-red-50"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
