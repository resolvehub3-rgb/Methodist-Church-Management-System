import { useEffect, useState } from 'react';
import { CheckCircle2, Fingerprint, ShieldAlert, Wifi, WifiOff, X, AlertTriangle, Clock } from 'lucide-react';
import type { BiometricKioskEventPayload } from '../../lib/api';
import type { AttendanceSession, BiometricDevice } from '../../types/gracehub';
import { formatCheckInTime, isDeviceOnline } from '../../utils/biometric';

interface CheckInKioskModalProps {
  open: boolean;
  onClose: () => void;
  activeSession: AttendanceSession | null;
  devices: BiometricDevice[];
  latestEvent: BiometricKioskEventPayload | null;
  churchName: string;
}

export function CheckInKioskModal({
  open,
  onClose,
  activeSession,
  devices,
  latestEvent,
  churchName,
}: CheckInKioskModalProps) {
  const [displayedEvent, setDisplayedEvent] = useState<BiometricKioskEventPayload | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()),
  );

  // Update wall clock once per second while kiosk screen is open (display clock only — never simulates check-ins)
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setClockText(
        new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()),
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  // Display ONLY real terminal check-in events when received, then return kiosk card to ready state
  useEffect(() => {
    if (!open || !latestEvent) return;
    setDisplayedEvent(latestEvent);
    const resetTimer = window.setTimeout(() => {
      setDisplayedEvent(null);
    }, 7000);
    return () => window.clearTimeout(resetTimer);
  }, [open, latestEvent]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const onlineDevices = devices.filter((d) => isDeviceOnline(d));
  const hardwareOnline = onlineDevices.length > 0;
  const initials = (displayedEvent?.memberName ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#291047] text-white overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Main Church Entrance Biometric Check-In Kiosk"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#35145E]/90">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
            alt="The Methodist Church Ghana"
            className="h-11 w-11 object-contain shrink-0"
          />
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight leading-tight">
              {churchName || 'Nazareth'} — Main Church Check-In
            </h1>
            <p className="text-xs text-white/75">Mamprobi Circuit · Biometric Attendance Entrance Terminal</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              hardwareOnline
                ? 'bg-[#26A269]/20 border-[#26A269]/40 text-[#98E6BF]'
                : 'bg-white/10 border-white/20 text-[#E8BD43]'
            }`}
          >
            {hardwareOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {hardwareOnline
              ? `Ready — ${onlineDevices.length} Terminal${onlineDevices.length === 1 ? '' : 's'} Online`
              : 'Awaiting Hardware Terminal Connection'}
          </div>
          <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-xs font-semibold tabular-nums">
            <Clock className="w-3.5 h-3.5 text-[#E8BD43]" />
            {clockText}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold transition-colors"
          >
            <X className="w-4 h-4" />
            Exit Kiosk
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10">
        {/* Active Session Banner */}
        <div className="mb-8 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#E8BD43]">
            {activeSession ? 'Active Main Church Session' : 'Session Required'}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold mt-1.5">
            {activeSession ? activeSession.sessionName : 'No Active Main Church Session'}
          </h2>
          <p className="text-sm text-white/75 mt-1">
            {activeSession
              ? `${activeSession.serviceType} · ${activeSession.serviceDate}${activeSession.startTime ? ` · ${activeSession.startTime}` : ''}`
              : 'Open and activate a Main Church attendance session from the Attendance dashboard to begin accepting check-ins.'}
          </p>
        </div>

        {/* Dynamic Event Card */}
        <div className="w-full max-w-xl rounded-3xl bg-white text-[#292333] shadow-2xl border border-[#E8E4ED] overflow-hidden">
          {!displayedEvent && (
            <div className="p-8 sm:p-12 text-center">
              <div
                className={`mx-auto h-24 w-24 rounded-full flex items-center justify-center border-4 ${
                  hardwareOnline && activeSession
                    ? 'bg-[#F2EEF8] border-[#4D2380]/25 text-[#35145E]'
                    : 'bg-[#FBF6E6] border-[#D9A91F]/35 text-[#8A680B]'
                }`}
              >
                <Fingerprint className="w-12 h-12" />
              </div>
              <h3 className="font-display text-2xl font-bold text-[#35145E] mt-6">
                {!activeSession
                  ? 'Check-In Paused'
                  : hardwareOnline
                    ? 'Place Your Registered Thumb on the Scanner'
                    : 'Hardware Terminal Not Yet Connected'}
              </h3>
              <p className="text-sm text-[#777381] mt-2 max-w-md mx-auto leading-relaxed">
                {!activeSession
                  ? 'Please ask an administrator to open the active Main Church service session before members scan in.'
                  : hardwareOnline
                    ? 'Your attendance will be verified and recorded automatically as soon as the entrance fingerprint terminal identifies you.'
                    : 'Connect your physical fingerprint terminal to the secure biometric bridge endpoint to receive live entrance check-in events.'}
              </p>

              {!hardwareOnline && (
                <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FBF6E6] border border-[#E8BD43]/40 text-xs font-medium text-[#705408]">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>This screen listens strictly to real authenticated terminal events.</span>
                </div>
              )}
            </div>
          )}

          {displayedEvent && displayedEvent.status === 'Recorded' && (
            <div className="p-8 sm:p-10 text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EBF7F1] text-[#26A269] text-xs font-bold uppercase tracking-wider mb-5">
                <CheckCircle2 className="w-4 h-4" />
                Verified Check-In
              </div>

              {displayedEvent.avatarUrl ? (
                <img
                  src={displayedEvent.avatarUrl}
                  alt={displayedEvent.memberName || 'Member'}
                  className="w-24 h-24 rounded-full object-cover mx-auto border-4 border-[#26A269]/30 shadow-md"
                />
              ) : (
                <div className="w-24 h-24 rounded-full mx-auto bg-[#35145E] text-[#E8BD43] font-display text-3xl font-bold flex items-center justify-center border-4 border-[#D9A91F]/40 shadow-md">
                  {initials}
                </div>
              )}

              <h3 className="font-display text-2xl font-bold text-[#26A269] mt-5">
                Attendance Recorded Successfully
              </h3>
              <p className="font-display text-xl font-bold text-[#35145E] mt-2">
                {displayedEvent.memberName || 'Church Member'}
              </p>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left bg-[#F7F5FA] p-4 rounded-2xl border border-[#E8E4ED] text-xs">
                <div>
                  <span className="text-[#777381] block">Department</span>
                  <span className="font-bold text-[#292333] mt-0.5 block">
                    {displayedEvent.departmentName || 'General Fellowship'}
                  </span>
                </div>
                <div>
                  <span className="text-[#777381] block">Service Name</span>
                  <span className="font-bold text-[#292333] mt-0.5 block">
                    {displayedEvent.serviceName || activeSession?.sessionName || 'Main Church'}
                  </span>
                </div>
                <div>
                  <span className="text-[#777381] block">Check-in Time</span>
                  <span className="font-bold text-[#26A269] mt-0.5 block tabular-nums">
                    {formatCheckInTime(displayedEvent.checkedInAt || displayedEvent.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {displayedEvent && displayedEvent.status === 'Duplicate' && (
            <div className="p-8 sm:p-10 text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FBF6E6] text-[#8A680B] text-xs font-bold uppercase tracking-wider mb-5">
                <AlertTriangle className="w-4 h-4" />
                ALREADY CHECKED IN
              </div>

              <div className="w-20 h-20 rounded-full mx-auto bg-[#FBF6E6] text-[#D9A91F] font-display text-2xl font-bold flex items-center justify-center border-4 border-[#E8BD43]/40">
                {initials}
              </div>

              <h3 className="font-display text-2xl font-bold text-[#8A680B] mt-5">
                ALREADY CHECKED IN
              </h3>
              <p className="text-sm text-[#777381] mt-1.5">
                Your attendance has already been recorded.
              </p>

              <p className="font-display text-lg font-bold text-[#35145E] mt-3">
                {displayedEvent.memberName || 'Church Member'}
              </p>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left bg-[#F7F5FA] p-4 rounded-2xl border border-[#E8E4ED] text-xs">
                <div>
                  <span className="text-[#777381] block">Service Name</span>
                  <span className="font-bold text-[#292333] mt-0.5 block">
                    {displayedEvent.serviceName || activeSession?.sessionName || 'Main Church'}
                  </span>
                </div>
                <div>
                  <span className="text-[#777381] block">Original Check-in Time</span>
                  <span className="font-bold text-[#8A680B] mt-0.5 block tabular-nums">
                    {formatCheckInTime(displayedEvent.originalCheckedInAt || displayedEvent.checkedInAt || displayedEvent.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {displayedEvent && displayedEvent.status === 'Rejected' && (
            <div className="p-8 sm:p-10 text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-red-50 text-red-700 text-xs font-bold uppercase tracking-wider mb-5">
                <ShieldAlert className="w-4 h-4" />
                Check-In Not Accepted
              </div>
              <h3 className="font-display text-xl font-bold text-red-700">
                Unable to Record Attendance
              </h3>
              <p className="text-sm text-[#777381] mt-2">
                {displayedEvent.reason || 'Please see an usher or church administrator for assistance.'}
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className="px-6 py-3 border-t border-white/10 text-center text-xs text-white/60">
        No raw fingerprint images or biometric templates are stored by {churchName || 'Nazareth'}. Matching occurs securely on the authorized entrance terminal.
      </footer>
    </div>
  );
}
