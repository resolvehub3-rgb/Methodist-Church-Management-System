import { useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  ChevronRight,
  Clock,
  Download,
  HandHeart,
  Heart,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Plus,
  Users,
} from 'lucide-react';
import type { GraceHubStore, Member, NavSection } from '../../types/gracehub';
import {
  computeAttendanceSummary,
  computeDashboardKPIs,
  computeDonationOverview,
  type DonationPeriod,
  exportToCSV,
  formatEventDateParts,
  formatGHS,
  formatRelativeTime,
  getFullMonthLabel,
  getMonthKey,
  getMonthLabel,
} from '../../utils/analytics';
import { AttendanceChart } from '../charts/AttendanceChart';
import { DonationChart } from '../charts/DonationChart';
import { Avatar } from '../ui/Avatar';
import { DashboardIntelligenceOverview } from '../intelligence/DashboardIntelligenceOverview';
import type { IntelligenceAnalysisSnapshot } from '../../types/intelligence';

interface DashboardViewProps {
  store: GraceHubStore;
  onNavigate: (section: NavSection) => void;
  onOpenAddMember: () => void;
  onOpenMemberProfile: (member: Member) => void;
  onOpenAddEvent: () => void;
  onPlanSermonSeries: () => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
  intelligenceSnapshot?: IntelligenceAnalysisSnapshot | null;
  intelligenceLoading?: boolean;
  intelligenceRefreshing?: boolean;
  onRefreshIntelligence?: () => Promise<void>;
  onOpenIntelligencePanel?: () => void;
}

export function DashboardView({
  store,
  onNavigate,
  onOpenAddMember,
  onOpenMemberProfile,
  onOpenAddEvent,
  onPlanSermonSeries,
  onNotify,
  intelligenceSnapshot = null,
  intelligenceLoading = false,
  intelligenceRefreshing = false,
  onRefreshIntelligence,
  onOpenIntelligencePanel,
}: DashboardViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonthName = getFullMonthLabel(getMonthKey(today));
  const currentYear = today.slice(0, 4);

  const [period, setPeriod] = useState<DonationPeriod>('last_6_months');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const kpis = computeDashboardKPIs(store, today);
  const donationStats = computeDonationOverview(
    store.donations,
    period,
    today,
    customStart || undefined,
    customEnd || undefined,
  );
  const attendanceStats = computeAttendanceSummary(store.attendance, today);

  // Preserve visual reference order: show up to 4 newest/featured active members
  const recentMembers = store.members
    .filter((m) => m.status !== 'Archived')
    .slice(0, 4);

  const upcomingEvents = store.events
    .filter((e) => e.status !== 'Cancelled' && e.status !== 'Completed' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);

  const recentDonations = store.donations
    .filter((d) => d.verificationStatus === 'Verified')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  const handleExportDashboard = () => {
    exportToCSV(
      `nazareth-summary-${today}.csv`,
      ['Metric', 'Value', 'Date'],
      [
        ['Total Members', kpis.totalMembers, today],
        ['New Members This Month', kpis.newMembersThisMonth, today],
        ['Upcoming Events', kpis.upcomingEventsCount, today],
        [`Donations (${currentMonthName})`, formatGHS(kpis.currentMonthDonations), today],
        ['Active Prayer Requests', kpis.activePrayerRequestsCount, today],
        ['Average Attendance Rate', `${attendanceStats.averageRate}%`, today],
        ['Total Received (Selected Period)', formatGHS(donationStats.totalReceived), today],
        ['Tithes', formatGHS(donationStats.tithes), today],
        ['Offerings', formatGHS(donationStats.offerings), today],
        ['Special Projects', formatGHS(donationStats.specialProjects), today],
      ],
    );
    onNotify('Dashboard summary report exported to CSV.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Welcome Header */}
      <div className="sticky top-[68px] z-20 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 py-3 sm:py-3.5 bg-[#F7F5FA]/95 backdrop-blur-md border-b border-[#E8E4ED]/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[28px] font-bold tracking-tight text-[#35145E] leading-tight">
            {store.currentUser.fullName
              ? `Welcome back, ${store.currentUser.fullName}`
              : 'Welcome to Nazareth'}{' '}
          </h1>
          <p className="text-[13.5px] text-[#777381] mt-1">
            {store.churchSettings.churchName
              ? `Here's what's happening at ${store.churchSettings.churchName} today. May God bless your ministry.`
              : "Here's what's happening at Nazareth today. May God bless your ministry."}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportDashboard}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#292333] hover:bg-[#F7F5FA] hover:border-[#4D2380]/30 transition-colors shadow-[0_1px_2px_rgba(41,16,71,0.03)] whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#4D2380]" />
            <span>Export Report</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold transition-colors shadow-sm whitespace-nowrap"
          >
            <CalendarDays className="w-4 h-4 text-[#E8BD43]" />
            <span>Manage Events</span>
          </button>
        </div>
      </div>

      {/* Integrated Church Intelligence Briefing */}
      {onOpenIntelligencePanel && onRefreshIntelligence && (
        <DashboardIntelligenceOverview
          domain="church"
          snapshot={intelligenceSnapshot}
          loading={intelligenceLoading}
          refreshing={intelligenceRefreshing}
          onRefresh={onRefreshIntelligence}
          onOpenPanel={onOpenIntelligencePanel}
          onOpenCentre={() => onNavigate('intelligence')}
          onNavigate={(section) => onNavigate(section as NavSection)}
        />
      )}

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Members */}
        <button
          type="button"
          onClick={() => onNavigate('members')}
          className="text-left bg-white rounded-2xl border border-[#E8E4ED] p-5 flex items-center gap-4 hover:border-[#4D2380]/35 hover:shadow-[0_6px_20px_rgba(53,20,94,0.06)] transition-all"
        >
          <div className="w-[54px] h-[54px] rounded-2xl bg-[#4D2380] flex items-center justify-center shrink-0 shadow-sm">
            <Users className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[#777381]">Total Members</div>
            <div className="font-display text-[26px] font-bold text-[#35145E] leading-tight tabular-nums mt-0.5">
              {kpis.totalMembers.toLocaleString()}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] mt-1 whitespace-nowrap">
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#26A269] tabular-nums">
                <ArrowUp className="w-3 h-3" />
                {kpis.memberGrowthPct}%
              </span>
              <span className="text-[#777381]">+{kpis.newMembersThisMonth} this month</span>
            </div>
          </div>
        </button>

        {/* Card 2: Upcoming Events */}
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="text-left bg-white rounded-2xl border border-[#E8E4ED] p-5 flex items-center gap-4 hover:border-[#D9A91F]/50 hover:shadow-[0_6px_20px_rgba(53,20,94,0.06)] transition-all"
        >
          <div className="w-[54px] h-[54px] rounded-2xl bg-[#E2B42D] flex items-center justify-center shrink-0 shadow-sm">
            <CalendarDays className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[#777381]">Upcoming Events</div>
            <div className="font-display text-[26px] font-bold text-[#35145E] leading-tight tabular-nums mt-0.5">
              {kpis.upcomingEventsCount}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] mt-1 whitespace-nowrap">
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#26A269] tabular-nums">
                <ArrowUp className="w-3 h-3" />
                {kpis.eventsThisMonthCount}
              </span>
              <span className="text-[#777381]">this month</span>
            </div>
          </div>
        </button>

        {/* Card 3: Donations */}
        <button
          type="button"
          onClick={() => onNavigate('donations')}
          className="text-left bg-white rounded-2xl border border-[#E8E4ED] p-5 flex items-center gap-4 hover:border-[#4D2380]/35 hover:shadow-[0_6px_20px_rgba(53,20,94,0.06)] transition-all"
        >
          <div className="w-[54px] h-[54px] rounded-2xl bg-[#4D2380] flex items-center justify-center shrink-0 shadow-sm">
            <Heart className="w-6 h-6 text-white fill-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[#777381]">
              Donations ({currentMonthName.slice(0, 3)})
            </div>
            <div className="font-display text-[22px] xl:text-[23px] font-bold text-[#35145E] leading-tight tabular-nums mt-0.5 truncate">
              {formatGHS(kpis.currentMonthDonations)}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] mt-1 whitespace-nowrap">
              <span
                className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                  kpis.donationChangePct >= 0 ? 'text-[#26A269]' : 'text-[#B42318]'
                }`}
              >
                {kpis.donationChangePct >= 0 ? (
                  <ArrowUp className="w-3 h-3" />
                ) : (
                  <ArrowDown className="w-3 h-3" />
                )}
                {Math.abs(kpis.donationChangePct)}%
              </span>
              <span className="text-[#777381]">vs last month</span>
            </div>
          </div>
        </button>

        {/* Card 4: Prayer Requests */}
        <button
          type="button"
          onClick={() => onNavigate('prayer-requests')}
          className="text-left bg-white rounded-2xl border border-[#E8E4ED] p-5 flex items-center gap-4 hover:border-[#D9A91F]/50 hover:shadow-[0_6px_20px_rgba(53,20,94,0.06)] transition-all"
        >
          <div className="w-[54px] h-[54px] rounded-2xl bg-[#E2B42D] flex items-center justify-center shrink-0 shadow-sm">
            <HandHeart className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[#777381]">Prayer Requests</div>
            <div className="font-display text-[26px] font-bold text-[#35145E] leading-tight tabular-nums mt-0.5">
              {kpis.activePrayerRequestsCount}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] mt-1 whitespace-nowrap">
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#26A269] tabular-nums">
                <ArrowUp className="w-3 h-3" />
                {kpis.newPrayerRequestsToday}
              </span>
              <span className="text-[#777381]">new today</span>
            </div>
          </div>
        </button>
      </div>

      {/* Middle Row: Donation Overview (8) + Attendance This Month (4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Donation Overview */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#35145E]">Donation Overview</h2>
              <p className="text-[12.5px] text-[#777381]">Monthly verified giving for {currentYear}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter donation period"
                value={period}
                onChange={(e) => setPeriod(e.target.value as DonationPeriod)}
                className="h-9 px-3 rounded-xl border border-[#E8E4ED] bg-white text-[12.5px] font-medium text-[#292333] focus:outline-none focus:ring-2 focus:ring-[#4D2380]/20"
              >
                <option value="last_30_days">Last 30 Days</option>
                <option value="last_6_months">Last 6 Months</option>
                <option value="last_12_months">Last 12 Months</option>
                <option value="current_year">Current Year</option>
                <option value="custom">Custom Date Range</option>
              </select>
              {period === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    aria-label="Start date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-9 px-2 rounded-lg border border-[#E8E4ED] text-xs"
                  />
                  <span className="text-xs text-[#777381]">to</span>
                  <input
                    type="date"
                    aria-label="End date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-9 px-2 rounded-lg border border-[#E8E4ED] text-xs"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => onNavigate('donations')}
                className="text-[13px] font-semibold text-[#D9A91F] hover:text-[#35145E] transition-colors whitespace-nowrap"
              >
                View All
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[235px]">
            <DonationChart points={donationStats.points} heightClass="h-[235px]" />
          </div>

          {/* Financial Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 pt-4 mt-2 border-t border-[#E8E4ED] sm:divide-x sm:divide-[#E8E4ED]">
            <div className="sm:pr-4">
              <div className="flex items-center gap-1.5 text-[12px] text-[#777381]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E2B42D] shrink-0" />
                <span>Total Received</span>
              </div>
              <div className="font-display text-[17px] xl:text-[18px] font-bold text-[#292333] tabular-nums mt-1">
                {formatGHS(donationStats.totalReceived)}
              </div>
            </div>
            <div className="sm:px-4">
              <div className="flex items-center gap-1.5 text-[12px] text-[#777381]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#4D2380] shrink-0" />
                <span>Tithes</span>
              </div>
              <div className="font-display text-[17px] xl:text-[18px] font-bold text-[#292333] tabular-nums mt-1">
                {formatGHS(donationStats.tithes)}
              </div>
            </div>
            <div className="sm:px-4">
              <div className="flex items-center gap-1.5 text-[12px] text-[#777381]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E2B42D] shrink-0" />
                <span>Offerings</span>
              </div>
              <div className="font-display text-[17px] xl:text-[18px] font-bold text-[#292333] tabular-nums mt-1">
                {formatGHS(donationStats.offerings)}
              </div>
            </div>
            <div className="sm:pl-4">
              <div className="flex items-center gap-1.5 text-[12px] text-[#777381]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#4D2380] shrink-0" />
                <span>Special Projects</span>
              </div>
              <div className="font-display text-[17px] xl:text-[18px] font-bold text-[#292333] tabular-nums mt-1">
                {formatGHS(donationStats.specialProjects)}
              </div>
            </div>
          </div>
        </section>

        {/* Attendance This Month */}
        <section
          onClick={() => onNavigate('attendance')}
          className="lg:col-span-4 bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col cursor-pointer hover:border-[#4D2380]/35 transition-colors"
        >
          <div className="mb-1">
            <h2 className="font-display text-[17px] font-bold text-[#35145E]">Attendance This Month</h2>
            <p className="text-[12.5px] text-[#777381]">Sunday Services</p>
          </div>

          <div className="flex-1 flex items-center justify-center my-2">
            <AttendanceChart
              averageRate={attendanceStats.averageRate}
              presentCount={attendanceStats.presentCount}
              absentCount={attendanceStats.absentCount}
              newMembersCount={attendanceStats.newMembersCount}
              heightClass="h-[196px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] mt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[#292333]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#53258A] shrink-0" />
                Present
              </span>
              <span className="font-bold text-[#292333] tabular-nums">{attendanceStats.presentCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[#292333]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E2B42D] shrink-0" />
                New Members
              </span>
              <span className="font-bold text-[#292333] tabular-nums">{attendanceStats.newMembersCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[#292333]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#CFC4DF] shrink-0" />
                Absent
              </span>
              <span className="font-bold text-[#292333] tabular-nums">{attendanceStats.absentCount}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[#292333]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#8D6AB8] shrink-0" />
                Visitors
              </span>
              <span className="font-bold text-[#292333] tabular-nums">{attendanceStats.visitorsCount}</span>
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-[#EFEBF6] py-2 px-3 text-center text-[12.5px] font-semibold">
            <span className={attendanceStats.deltaFromPreviousMonth >= 0 ? 'text-[#26A269]' : 'text-[#B42318]'}>
              {attendanceStats.deltaFromPreviousMonth >= 0 ? '↑' : '↓'}{' '}
              {Math.abs(attendanceStats.deltaFromPreviousMonth)}% from {attendanceStats.previousMonthLabel}
            </span>
          </div>
        </section>
      </div>

      {/* Lower Row: New & Recent Members + Upcoming Events + Recent Donations */}
      <div className="grid grid-cols-1 xl:grid-cols-[2.02fr_1.08fr_1.02fr] gap-5 items-stretch">
        {/* New & Recent Members */}
        <section className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-[17px] font-bold text-[#35145E]">New &amp; Recent Members</h2>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-[#D9A91F] hover:text-[#35145E] transition-colors whitespace-nowrap"
            >
              <span>View All Members</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {recentMembers.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 px-4 rounded-xl border border-dashed border-[#E8E4ED] bg-[#FDFCFE] text-center">
              <div className="w-11 h-11 rounded-2xl bg-[#EFEBF6] flex items-center justify-center text-[#4D2380] mb-3">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#35145E]">No members registered yet</p>
              <p className="text-xs text-[#777381] mt-1 max-w-xs">
                Add your first congregation member to see live profiles, ministry assignments, and growth metrics.
              </p>
              <button
                type="button"
                onClick={onOpenAddMember}
                className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#E8BD43]" />
                <span>Add First Member</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1">
              {recentMembers.map((member, idx) => {
              const isGoldTag = idx % 2 === 1;
              return (
                <div
                  key={member.id}
                  onClick={() => onOpenMemberProfile(member)}
                  className="relative rounded-xl border border-[#E8E4ED] bg-[#FDFCFE] px-2 py-3 flex flex-col items-center text-center cursor-pointer hover:border-[#4D2380]/40 hover:bg-white transition-all group"
                >
                  <button
                    type="button"
                    aria-label={`View ${member.firstName} ${member.lastName} options`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenMemberProfile(member);
                    }}
                    className="absolute top-1.5 right-1.5 p-1 rounded-md text-[#777381] hover:text-[#35145E] hover:bg-[#EFEBF6]"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  <Avatar
                    src={member.avatarUrl}
                    name={`${member.firstName} ${member.lastName}`}
                    sizeClass="w-[58px] h-[58px]"
                    textSizeClass="text-base"
                    tone={isGoldTag ? 'gold' : 'purple'}
                    className="mt-2 ring-2 ring-[#E8E4ED]"
                  />

                  <h3 className="mt-2.5 text-[12.5px] font-bold text-[#292333] leading-tight whitespace-nowrap">
                    {member.firstName} {member.lastName}
                  </h3>

                  <span
                    className={`mt-1.5 inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold leading-tight max-w-full truncate ${
                      isGoldTag
                        ? 'bg-[#E8BD43] text-[#291047]'
                        : 'bg-[#4D2380] text-white'
                    }`}
                  >
                    {member.ministry}
                  </span>

                  <div className="mt-2.5 space-y-1 text-[10.5px] text-[#777381] w-full text-left px-1">
                    <div className="truncate">Since {getMonthLabel(member.dateJoined.slice(0, 7))} {member.dateJoined.slice(0, 4)}</div>
                    <div className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0 text-[#4D2380]/70" />
                      <span className="truncate">{member.branch}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-[#26A269]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#26A269] shrink-0" />
                      <span>{member.status}</span>
                    </div>
                  </div>

                  <div className="mt-auto pt-3 flex items-center justify-center gap-2">
                    <a
                      href={`tel:${member.phone}`}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Call ${member.firstName} ${member.lastName}`}
                      className="w-7 h-7 rounded-full bg-[#F2EEF8] text-[#4D2380] hover:bg-[#4D2380] hover:text-white flex items-center justify-center transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`mailto:${member.email}`}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Email ${member.firstName} ${member.lastName}`}
                      className="w-7 h-7 rounded-full bg-[#F2EEF8] text-[#4D2380] hover:bg-[#4D2380] hover:text-white flex items-center justify-center transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-[#E8E4ED] flex justify-end">
            <button
              type="button"
              onClick={onOpenAddMember}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#4D2380] hover:text-[#35145E]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          </div>
        </section>

        {/* Upcoming Events */}
        <section className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-[16px] font-bold text-[#35145E] whitespace-nowrap">Upcoming Events</h2>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#D9A91F] hover:text-[#35145E] whitespace-nowrap shrink-0"
            >
              <span>View Calendar</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5 flex-1">
            {upcomingEvents.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#777381]">No upcoming events scheduled.</div>
            ) : (
              upcomingEvents.map((evt, idx) => {
                const { day, month } = formatEventDateParts(evt.date);
                const isGold = idx % 2 === 1;
                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => onNavigate('events')}
                    className="w-full text-left flex items-start gap-3 p-2 -mx-2 rounded-xl hover:bg-[#F7F5FA] transition-colors"
                  >
                    <div
                      className={`w-12 h-[54px] rounded-xl flex flex-col items-center justify-center shrink-0 text-white shadow-sm ${
                        isGold ? 'bg-[#E2B42D] text-[#291047]' : 'bg-[#4D2380]'
                      }`}
                    >
                      <span className={`font-display text-[18px] font-bold leading-none tabular-nums ${isGold ? 'text-[#291047]' : 'text-white'}`}>
                        {day}
                      </span>
                      <span className={`text-[10px] font-bold tracking-wider mt-0.5 ${isGold ? 'text-[#291047]/80' : 'text-white/85'}`}>
                        {month}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[13px] font-bold text-[#292333] leading-snug truncate">
                          {evt.title}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            isGold
                              ? 'bg-[#4D2380] text-white'
                              : 'bg-[#E8BD43] text-[#291047]'
                          }`}
                        >
                          {evt.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-[#777381] mt-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">{evt.startTime} - {evt.endTime}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-[#777381] mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{evt.location}</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAddEvent}
            className="mt-4 w-full h-9 rounded-xl border border-dashed border-[#C7BDD6] hover:border-[#4D2380] hover:bg-[#F7F5FA] text-[12.5px] font-semibold text-[#35145E] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Event</span>
          </button>
        </section>

        {/* Recent Donations */}
        <section className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-[16px] font-bold text-[#35145E] whitespace-nowrap">Recent Donations</h2>
            <button
              type="button"
              onClick={() => onNavigate('donations')}
              className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#D9A91F] hover:text-[#35145E] whitespace-nowrap shrink-0"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 flex-1">
            {recentDonations.length === 0 ? (
              <div className="py-8 px-3 text-center rounded-xl border border-dashed border-[#E8E4ED] bg-[#FDFCFE]">
                <Heart className="w-5 h-5 text-[#4D2380]/60 mx-auto mb-2" />
                <p className="text-xs font-semibold text-[#35145E]">No verified donations yet</p>
                <p className="text-[11px] text-[#777381] mt-1">Record giving in Donations to populate live reports.</p>
              </div>
            ) : (
              recentDonations.map((don, idx) => (
                <div key={don.id} className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={don.donorName}
                      sizeClass="w-9 h-9"
                      textSizeClass="text-[11px]"
                      tone={idx % 2 === 1 ? 'gold' : 'purple'}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-bold text-[#292333] truncate">{don.donorName}</div>
                      <div className="text-[11px] text-[#777381] truncate">
                        {don.category} · {don.paymentMethod}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[12.5px] font-bold text-[#292333] tabular-nums">
                      {formatGHS(don.amount)}
                    </div>
                    <div className="text-[10.5px] text-[#777381] tabular-nums">
                      {formatRelativeTime(don.createdAt)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="mt-4 w-full h-10 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
          >
            <span>View Donation Report</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#E8BD43]" />
          </button>
        </section>
      </div>

      {/* Bottom Inspirational Church Banner */}
      <section className="relative rounded-2xl overflow-hidden bg-[#35145E] min-h-[146px] flex items-center shadow-sm">
        <img
          src="/src/assets/images/church_banner_sanctuary_1798291420089.jpg"
          alt="Sunlit church sanctuary interior"
          referrerPolicy="no-referrer"
          className="absolute inset-y-0 right-0 w-full md:w-[66%] h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#35145E] from-[32%] via-[#35145E]/86 via-[50%] to-transparent"
        />
        <div className="relative z-10 px-6 sm:px-9 py-6 max-w-xl">
          <blockquote className="font-serif italic text-[24px] sm:text-[27px] leading-snug text-white">
            “Let all that you do be done in love.”
          </blockquote>
          <div className="mt-2 text-[11.5px] font-semibold tracking-[0.14em] text-[#E8BD43]">
            — 1 CORINTHIANS 16:14
          </div>
          <button
            type="button"
            onClick={onPlanSermonSeries}
            className="mt-4 inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-[#E8BD43]/80 text-[#F8E7A2] hover:bg-[#E8BD43] hover:text-[#291047] text-[12.5px] font-semibold transition-colors"
          >
            <span>Plan a Sermon Series</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
}
