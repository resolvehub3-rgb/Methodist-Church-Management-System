import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { AuthScreen } from './components/modals/AuthScreen';
import { CheckInKioskModal } from './components/modals/CheckInKioskModal';
import { GlobalSearchModal } from './components/modals/GlobalSearchModal';
import { MemberModal } from './components/modals/MemberModal';
import { ChurchLogoLoader } from './components/ui/ChurchLogoLoader';
import { ActivityBanner, ToastStack, type ToastItem } from './components/ui/Toast';
import { AttendanceView } from './components/views/AttendanceView';
import { DashboardView } from './components/views/DashboardView';
import { DonationsView } from './components/views/DonationsView';
import { DownloadView } from './components/views/DownloadView';
import { EventsView } from './components/views/EventsView';
import { MembersView } from './components/views/MembersView';
import { MinistriesView } from './components/views/MinistriesView';
import { PrayerRequestsView } from './components/views/PrayerRequestsView';
import { ReportsView } from './components/views/ReportsView';
import { SermonsView } from './components/views/SermonsView';
import { SettingsView } from './components/views/SettingsView';
import { VolunteersView } from './components/views/VolunteersView';
import { FinancePortal } from './components/finance/FinancePortal';
import { api, subscribeToRealtime, type BiometricKioskEventPayload } from './lib/api';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { clearSupabaseCache, NeedsChurchSetupError } from './lib/supabaseAdapter';
import { getMinistryOptions } from './data/ministries';
import { canAccessAdminPortal, isFinanceOnlyRole } from './types/finance';
import { canRoleAccessIntelligenceDomain } from './types/intelligence';
import type { GraceHubStore, Member, MemberStatus, NavSection } from './types/gracehub';
import { computeDashboardKPIs } from './utils/analytics';
import { IntelligenceCentreView } from './components/intelligence/IntelligenceCentreView';
import { IntelligenceSidePanel } from './components/intelligence/IntelligenceSidePanel';
import { useIntelligence } from './hooks/useIntelligence';

export default function App() {
  const isPublicDownloadPage =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/download';

  const [store, setStore] = useState<GraceHubStore | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(isSupabaseConfigured);
  const [loadError, setLoadError] = useState('');
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [hasSession, setHasSession] = useState(false);
  const [needsChurchSetup, setNeedsChurchSetup] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [bootSpinning, setBootSpinning] = useState(true);
  const [loaderLabel, setLoaderLabel] = useState('Loading Nazareth...');

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [financeOpen, setFinanceOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/finance'),
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [selectedMemberProfile, setSelectedMemberProfile] = useState<Member | null>(null);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [kioskOpen, setKioskOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [latestKioskEvent, setLatestKioskEvent] = useState<BiometricKioskEventPayload | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [activeTasks, setActiveTasks] = useState<Array<{ id: number; label: string }>>([]);
  const taskIdRef = useRef(0);
  const loadingStoreRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string, variant: ToastItem['variant'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const runAction = useCallback(async <T,>(label: string, fn: () => Promise<T>): Promise<T> => {
    const id = ++taskIdRef.current;
    setActiveTasks((prev) => [...prev, { id, label }]);
    try {
      return await fn();
    } finally {
      setActiveTasks((prev) => prev.filter((t) => t.id !== id));
    }
  }, []);

  const activeStatusLabel = activeTasks.length > 0 ? activeTasks[activeTasks.length - 1].label : null;

  const loadStore = useCallback(async () => {
    if (isSupabaseConfigured && !hasSession) {
      return;
    }
    if (loadingStoreRef.current) {
      pendingSyncRef.current = true;
      return;
    }
    loadingStoreRef.current = true;
    try {
      const res = await api.getStore();
      setStore(res.store);
      setSupabaseConfigured(res.supabaseConfigured);
      setNeedsChurchSetup(false);
      setLoadError('');
    } catch (err) {
      if (err instanceof NeedsChurchSetupError) {
        setNeedsChurchSetup(true);
        setLoadError('');
      } else {
        setLoadError(err instanceof Error ? err.message : 'Unable to reach Nazareth server.');
      }
    } finally {
      loadingStoreRef.current = false;
      if (pendingSyncRef.current) {
        pendingSyncRef.current = false;
        void loadStore();
      }
    }
  }, [hasSession]);

  const scheduleRealtimeSync = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void loadStore();
    }, 250);
  }, [loadStore]);

  // Monitor real Supabase Auth session when configured
  useEffect(() => {
    if (isPublicDownloadPage) return;
    if (!isSupabaseConfigured || !supabase) {
      setAuthReady(true);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setHasSession(Boolean(data.session));
      setAuthReady(true);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      if (!session) {
        clearSupabaseCache();
        setStore(null);
        setNeedsChurchSetup(false);
        setFinanceOpen(false);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Ensure the church logo spinner always renders smoothly during page refresh
  useEffect(() => {
    if (!bootSpinning) return;
    const timer = window.setTimeout(() => {
      setBootSpinning(false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [bootSpinning]);

  useEffect(() => {
    if (isPublicDownloadPage) return;
    if (!authReady) return;
    if (isSupabaseConfigured && !hasSession) return;
    loadStore();
    const unsubscribe = subscribeToRealtime(
      scheduleRealtimeSync,
      (payload) => {
        setLatestKioskEvent(payload);
      },
    );
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleRealtimeSync();
      }
    };
    window.addEventListener('focus', scheduleRealtimeSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', scheduleRealtimeSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      unsubscribe();
    };
  }, [authReady, hasSession, loadStore, scheduleRealtimeSync]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeSection]);

  const currentRoleCode = store?.currentUser.roleCode;
  const isFinanceOnlyUser = Boolean(currentRoleCode && isFinanceOnlyRole(currentRoleCode));
  const isAdminUser = Boolean(currentRoleCode && canAccessAdminPortal(currentRoleCode));
  const canUseChurchAi = Boolean(
    !isPublicDownloadPage &&
      authReady &&
      (!isSupabaseConfigured || hasSession) &&
      !signedOut &&
      !needsChurchSetup &&
      store &&
      !financeOpen &&
      !isFinanceOnlyUser &&
      canRoleAccessIntelligenceDomain(currentRoleCode, 'church'),
  );
  const churchAi = useIntelligence('church', canUseChurchAi);

  useEffect(() => {
    if (isFinanceOnlyUser && typeof window !== 'undefined') {
      if (!window.location.pathname.startsWith('/finance')) {
        window.history.replaceState({}, '', '/finance');
      }
      setFinanceOpen(true);
    }
  }, [isFinanceOnlyUser]);

  useEffect(() => {
    const onPopState = () => {
      if (isFinanceOnlyUser) {
        if (!window.location.pathname.startsWith('/finance')) {
          window.history.replaceState({}, '', '/finance');
        }
        setFinanceOpen(true);
        return;
      }
      setFinanceOpen(window.location.pathname.startsWith('/finance'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isFinanceOnlyUser]);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isFinanceOnlyUser || financeOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFinanceOnlyUser, financeOpen]);

  const handleToggleSidebar = () => {
    if (window.innerWidth < 1024) {
      setMobileMenuOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => !v);
    }
  };

  const handleSignOut = async () => {
    setFinanceOpen(false);
    setSearchOpen(false);
    setActiveSection('dashboard');
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/finance')) {
      window.history.replaceState({}, '', '/');
    }
    if (isSupabaseConfigured && supabase) {
      clearSupabaseCache();
      await supabase.auth.signOut();
      setHasSession(false);
      setStore(null);
    } else {
      setSignedOut(true);
    }
  };

  const handleSetupChurch = async (input: { churchName: string; fullName: string; phone?: string }) => {
    const initialized = await api.setupChurchWorkspace(input);
    setStore(initialized);
    setNeedsChurchSetup(false);
    setSignedOut(false);
    notify(`Workspace ready for ${input.churchName}.`, 'success');
  };

  if (isPublicDownloadPage) {
    return <DownloadView />;
  }

  if (!authReady || bootSpinning) {
    return <ChurchLogoLoader fullScreen label={loaderLabel} />;
  }

  if ((isSupabaseConfigured && !hasSession) || needsChurchSetup || signedOut) {
    return (
      <>
        <AuthScreen
          supabaseConfigured={supabaseConfigured}
          needsChurchSetup={needsChurchSetup}
          defaultEmail={store?.currentUser.email || ''}
          onLocalEnter={() => {
            setLoaderLabel('Signing in...');
            setBootSpinning(true);
            setSignedOut(false);
          }}
          onAuthenticated={() => {
            setLoaderLabel('Loading Nazareth...');
            setBootSpinning(true);
            setSignedOut(false);
            setHasSession(true);
            loadStore();
          }}
          onSetupChurch={handleSetupChurch}
        />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  if (loadError && !store) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F5FA] p-6">
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-8 max-w-md text-center shadow-sm">
          <h1 className="font-display text-xl font-bold text-[#35145E]">Unable to Load Nazareth</h1>
          <p className="text-sm text-[#777381] mt-2">{loadError}</p>
          <button
            type="button"
            onClick={loadStore}
            className="mt-5 h-10 px-5 rounded-xl bg-[#35145E] text-white text-sm font-semibold"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!store) {
    return <ChurchLogoLoader fullScreen label="Loading Nazareth..." />;
  }

  const today = new Date().toISOString().slice(0, 10);
  const kpis = computeDashboardKPIs(store, today);

  const handleSaveMember = async (payload: Record<string, unknown>, id?: string) => {
    if (id) {
      const res = await runAction('Updating member...', () => api.updateMember(id, payload));
      setStore(res.store);
      notify('Member profile updated.', 'success');
    } else {
      const res = await runAction('Adding member...', () => api.createMember(payload));
      setStore(res.store);
      notify('New member registered successfully.', 'success');
    }
  };

  const handleOpenMemberProfile = (member: Member) => {
    setSelectedMemberProfile(member);
    setActiveSection('members');
  };

  const openFinancePortal = () => {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/finance')) {
      window.history.pushState({}, '', '/finance');
    }
    setFinanceOpen(true);
  };

  const closeFinancePortal = () => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/finance')) {
      window.history.pushState({}, '', '/');
    }
    setFinanceOpen(false);
  };

  if (financeOpen || isFinanceOnlyUser) {
    return (
      <>
        <FinancePortal
          currentUser={store.currentUser}
          members={store.members}
          pledges={store.pledges}
          departments={getMinistryOptions(store.ministries)}
          onBackToNazareth={isFinanceOnlyUser ? undefined : closeFinancePortal}
          onSignOut={handleSignOut}
          onNotify={notify}
        />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5FA] text-[#292333]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        membersCount={kpis.totalMembers}
        upcomingEventsCount={kpis.upcomingEventsCount}
        prayerRequestsCount={kpis.activePrayerRequestsCount}
        currentUser={store.currentUser}
        onSignOut={handleSignOut}
        onOpenFinancePortal={isAdminUser ? openFinancePortal : undefined}
      />

      <div className={`min-h-screen flex flex-col transition-[padding-left] duration-200 ${sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[244px]'}`}>
        <Topbar
          onToggleSidebar={handleToggleSidebar}
          onOpenSearch={() => setSearchOpen(true)}
          onAddMember={() => {
            setEditingMember(null);
            setMemberModalOpen(true);
          }}
          currentUser={store.currentUser}
          notifications={store.notifications}
          onMarkAllRead={async () => {
            const res = await api.markAllNotificationsRead();
            setStore(res.store);
          }}
          onMarkNotificationRead={async (id) => {
            const res = await api.markNotificationRead(id);
            setStore(res.store);
          }}
          onNavigate={setActiveSection}
          onSignOut={handleSignOut}
          onOpenIntelligence={canUseChurchAi ? () => setAiPanelOpen(true) : undefined}
          intelligenceAlertsCount={churchAi.snapshot?.openAlertsCount ?? 0}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              store={store}
              onNavigate={setActiveSection}
              onOpenAddMember={() => {
                setEditingMember(null);
                setMemberModalOpen(true);
              }}
              onOpenMemberProfile={handleOpenMemberProfile}
              onOpenAddEvent={() => {
                setActiveSection('events');
                setEventModalOpen(true);
              }}
              onPlanSermonSeries={() => {
                setActiveSection('sermons');
                setSeriesModalOpen(true);
              }}
              onNotify={notify}
              intelligenceSnapshot={churchAi.snapshot}
              intelligenceLoading={churchAi.loading}
              intelligenceRefreshing={churchAi.refreshing}
              onRefreshIntelligence={churchAi.refresh}
              onOpenIntelligencePanel={canUseChurchAi ? () => setAiPanelOpen(true) : undefined}
            />
          )}

          {activeSection === 'members' && (
            <MembersView
              store={store}
              selectedMember={selectedMemberProfile}
              onSelectMember={setSelectedMemberProfile}
              onOpenAdd={() => {
                setEditingMember(null);
                setMemberModalOpen(true);
              }}
              onOpenEdit={(m) => {
                setEditingMember(m);
                setMemberModalOpen(true);
              }}
              onUpdateStatus={async (id: string, status: MemberStatus) => {
                const res = await runAction(`Updating member to ${status}...`, () => api.updateMember(id, { status }));
                setStore(res.store);
                notify(`Member marked as ${status}.`, 'info');
              }}
              onDelete={async (id: string) => {
                const res = await runAction('Removing member...', () => api.deleteMember(id));
                setStore(res.store);
                notify('Member removed.', 'info');
              }}
              onImportCSV={async (rows) => {
                const res = await runAction(`Uploading ${rows.length} member(s)...`, () =>
                  api.importMembers(rows as Record<string, unknown>[]),
                );
                setStore(res.store);
                return res.count;
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'ministries' && (
            <MinistriesView
              store={store}
              onCreate={async (p) => {
                setStore((await runAction('Adding ministry...', () => api.createMinistry(p))).store);
              }}
              onUpdate={async (id, p) => {
                setStore((await runAction('Updating ministry...', () => api.updateMinistry(id, p))).store);
              }}
              onDelete={async (id) => {
                setStore((await runAction('Removing ministry...', () => api.deleteMinistry(id))).store);
                notify('Ministry removed.', 'info');
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'events' && (
            <EventsView
              store={store}
              addModalOpen={eventModalOpen}
              onSetAddModalOpen={setEventModalOpen}
              onCreate={async (p) => {
                setStore((await runAction('Scheduling event...', () => api.createEvent(p))).store);
              }}
              onUpdate={async (id, p) => {
                setStore((await runAction('Updating event...', () => api.updateEvent(id, p))).store);
              }}
              onDelete={async (id) => {
                setStore((await runAction('Deleting event...', () => api.deleteEvent(id))).store);
                notify('Event deleted.', 'info');
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'donations' && (
            <DonationsView
              store={store}
              onCreateDonation={async (p) => {
                setStore((await runAction('Recording donation...', () => api.createDonation(p))).store);
              }}
              onVerifyDonation={async (id, status) => {
                setStore((await runAction(`${status === 'Verified' ? 'Verifying' : 'Rejecting'} donation...`, () => api.verifyDonation(id, status))).store);
              }}
              onCreateExpense={async (p) => {
                setStore((await runAction('Saving expense...', () => api.createExpense(p))).store);
              }}
              onCreatePledge={async (p) => {
                setStore((await runAction('Creating pledge...', () => api.createPledge(p))).store);
              }}
              onRecordPledgePayment={async (id, amount) => {
                setStore((await runAction('Recording pledge payment...', () => api.recordPledgePayment(id, amount))).store);
                notify('Pledge payment logged.', 'success');
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'attendance' && (
            <AttendanceView
              store={store}
              onRecord={async (p) => {
                setStore((await runAction('Saving attendance...', () => api.recordAttendance(p))).store);
              }}
              onCreateSession={async (p) => {
                setStore((await runAction('Starting attendance session...', () => api.createAttendanceSession(p))).store);
              }}
              onCloseSession={async (id) => {
                setStore((await runAction('Closing session...', () => api.closeAttendanceSession(id))).store);
              }}
              onActivateSession={async (id) => {
                setStore((await runAction('Activating session...', () => api.activateAttendanceSession(id))).store);
              }}
              onManualCheckIn={async (sessionId, memberId, status) => {
                const res = await runAction('Recording check-in...', () =>
                  api.recordManualSessionCheckIn(sessionId, memberId, status),
                );
                setStore(res.store);
                return { status: res.status, originalCheckedInAt: res.originalCheckedInAt };
              }}
              onUpdateEntryStatus={async (entryId, status) => {
                setStore((await runAction('Updating attendance status...', () => api.updateAttendanceEntryStatus(entryId, status))).store);
              }}
              onRegisterDevice={async (payload) => {
                const res = await runAction('Registering scanner...', () => api.registerBiometricDevice(payload));
                await loadStore();
                return res;
              }}
              onRevokeDevice={async (deviceId) => {
                await runAction('Disabling scanner...', () => api.revokeBiometricDevice(deviceId));
                await loadStore();
              }}
              onOpenKiosk={() => setKioskOpen(true)}
              onNotify={notify}
            />
          )}

          {activeSection === 'prayer-requests' && (
            <PrayerRequestsView
              store={store}
              onCreate={async (p) => {
                setStore((await runAction('Submitting prayer request...', () => api.createPrayerRequest(p))).store);
              }}
              onUpdate={async (id, p) => {
                setStore((await runAction('Updating prayer request...', () => api.updatePrayerRequest(id, p))).store);
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'sermons' && (
            <SermonsView
              store={store}
              seriesModalOpen={seriesModalOpen}
              onSetSeriesModalOpen={setSeriesModalOpen}
              onCreateSeries={async (p) => {
                setStore((await runAction('Creating sermon series...', () => api.createSermonSeries(p))).store);
              }}
              onCreateSermon={async (p) => {
                setStore((await runAction('Uploading sermon...', () => api.createSermon(p))).store);
              }}
              onUpdateSermon={async (id, p) => {
                setStore((await runAction('Updating sermon...', () => api.updateSermon(id, p))).store);
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'volunteers' && (
            <VolunteersView
              store={store}
              onCreateVolunteer={async (p) => {
                setStore((await runAction('Registering volunteer...', () => api.createVolunteer(p))).store);
              }}
              onCreateAssignment={async (p) => {
                setStore((await runAction('Assigning volunteer duty...', () => api.createAssignment(p))).store);
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView store={store} onNotify={notify} />
          )}

          {activeSection === 'intelligence' && canUseChurchAi && (
            <IntelligenceCentreView
              domain="church"
              snapshot={churchAi.snapshot}
              loading={churchAi.loading}
              refreshing={churchAi.refreshing}
              onRefresh={churchAi.refresh}
              onNavigate={(sec) => setActiveSection(sec as NavSection)}
              onAcknowledge={churchAi.acknowledge}
              onOpenSidePanel={() => setAiPanelOpen(true)}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              store={store}
              onUpdateSettings={async (p) => {
                setStore((await runAction('Updating church settings...', () => api.updateSettings(p))).store);
              }}
              onAddBranch={async (p) => {
                setStore((await runAction('Adding branch...', () => api.addBranch(p))).store);
              }}
              onUpdateProfile={async (p) => {
                setStore((await runAction('Updating profile...', () => api.updateProfile(p))).store);
              }}
              onInviteUser={async (p) => {
                const res = await runAction('Adding staff member...', () => api.inviteUser(p));
                setStore(res.store);
                return { invitedByEmail: res.invitedByEmail };
              }}
              onUpdateUser={async (userId, p) => {
                setStore((await runAction('Updating staff role...', () => api.updateUser(userId, p))).store);
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        store={store}
        onNavigate={setActiveSection}
        onSelectMember={handleOpenMemberProfile}
      />

      <MemberModal
        open={memberModalOpen}
        onClose={() => {
          setMemberModalOpen(false);
          setEditingMember(null);
        }}
        editingMember={editingMember}
        ministries={getMinistryOptions(store.ministries)}
        branches={store.churchSettings.branches.map((b) => b.name)}
        biometricDevices={store.biometricDevices}
        biometricEnrollments={store.biometricEnrollments}
        onSubmit={handleSaveMember}
        onInitiateEnrollment={async (payload) => {
          await runAction('Enrolling fingerprint...', () => api.initiateBiometricEnrollment(payload));
          await loadStore();
        }}
        onRevokeEnrollment={async (memberId) => {
          await runAction('Disabling fingerprint...', () => api.revokeBiometricEnrollment(memberId));
          await loadStore();
        }}
        onNotify={notify}
      />

      <CheckInKioskModal
        open={kioskOpen}
        onClose={() => setKioskOpen(false)}
        activeSession={store.attendanceSessions.find((s) => s.churchArea === 'Main Church' && s.sessionStatus === 'Active') ?? null}
        devices={store.biometricDevices}
        latestEvent={latestKioskEvent}
        churchName={store.churchSettings.churchName || 'Nazareth'}
      />

      {canUseChurchAi && (
        <IntelligenceSidePanel
          open={aiPanelOpen}
          onClose={() => setAiPanelOpen(false)}
          domain="church"
          pageContext={activeSection}
          snapshot={churchAi.snapshot}
          loading={churchAi.loading}
          refreshing={churchAi.refreshing}
          error={churchAi.error}
          onRefresh={churchAi.refresh}
          onAsk={(q) => churchAi.ask(q, activeSection)}
          onNavigate={(sec) => setActiveSection(sec as NavSection)}
          onOpenCentre={() => setActiveSection('intelligence')}
          onAcknowledge={churchAi.acknowledge}
        />
      )}

      <ActivityBanner label={activeStatusLabel} />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
