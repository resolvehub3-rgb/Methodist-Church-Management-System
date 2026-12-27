import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Fingerprint, Loader2, RefreshCw, ShieldCheck, ShieldOff, Wifi, WifiOff } from 'lucide-react';
import type {
  BiometricDevice,
  BiometricEnrollment,
  BiometricEnrollmentStatus,
  Gender,
  Member,
  MemberStatus,
} from '../../types/gracehub';
import { CHURCH_MINISTRIES, getMinistryOptions, isRemovedDefaultMinistry } from '../../data/ministries';
import { validateMemberInput } from '../../utils/analytics';
import { getMemberBiometricEnrollment, isDeviceOnline } from '../../utils/biometric';
import { Modal } from '../ui/Modal';

interface MemberModalProps {
  open: boolean;
  onClose: () => void;
  editingMember?: Member | null;
  ministries: string[];
  branches: string[];
  biometricDevices?: BiometricDevice[];
  biometricEnrollments?: BiometricEnrollment[];
  onSubmit: (payload: Record<string, unknown>, id?: string) => Promise<void>;
  onInitiateEnrollment?: (payload: {
    memberId: string;
    deviceId: string;
    fingerLabel: string;
    consentGiven: boolean;
  }) => Promise<void>;
  onRevokeEnrollment?: (memberId: string) => Promise<void>;
  onNotify?: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

const FINGER_LABELS = [
  'Right Thumb',
  'Left Thumb',
  'Right Index',
  'Left Index',
];

function enrollmentBadgeClasses(status: BiometricEnrollmentStatus): string {
  switch (status) {
    case 'Enrolled':
      return 'bg-[#EBF7F1] text-[#26A269] border-[#26A269]/25';
    case 'Pending':
      return 'bg-[#FBF6E6] text-[#8A680B] border-[#D9A91F]/35';
    case 'Failed':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Disabled':
      return 'bg-[#F2EEF8] text-[#777381] border-[#E8E4ED]';
    default:
      return 'bg-[#F7F5FA] text-[#777381] border-[#E8E4ED]';
  }
}

export function MemberModal({
  open,
  onClose,
  editingMember,
  ministries,
  branches,
  biometricDevices = [],
  biometricEnrollments = [],
  onSubmit,
  onInitiateEnrollment,
  onRevokeEnrollment,
  onNotify,
}: MemberModalProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<Gender>('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [dateJoined, setDateJoined] = useState(new Date().toISOString().slice(0, 10));
  const [ministry, setMinistry] = useState(CHURCH_MINISTRIES[0]);
  const [branch, setBranch] = useState('Mamprobi Circuit');
  const [status, setStatus] = useState<MemberStatus>('Active');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Biometric enrollment state
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [fingerLabel, setFingerLabel] = useState('Right Thumb');
  const [biometricConsent, setBiometricConsent] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [biometricFeedback, setBiometricFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const activeDevices = biometricDevices.filter((d) => d.isActive && d.connectionStatus !== 'Disabled');
  const onlineDevices = activeDevices.filter((d) => isDeviceOnline(d));
  const currentEnrollment = editingMember
    ? getMemberBiometricEnrollment(editingMember.id, biometricEnrollments)
    : undefined;
  const enrollmentStatus: BiometricEnrollmentStatus =
    currentEnrollment?.enrollmentStatus ?? editingMember?.biometricStatus ?? 'Not Enrolled';
  const selectedDevice = activeDevices.find((d) => d.id === selectedDeviceId) ?? activeDevices[0];
  const selectedDeviceOnline = selectedDevice ? isDeviceOnline(selectedDevice) : false;

  const ministryOptions = useMemo(
    () =>
      getMinistryOptions(
        ministries,
        editingMember && !isRemovedDefaultMinistry(editingMember.ministry)
          ? editingMember.ministry
          : undefined,
      ),
    [ministries, editingMember],
  );

  useEffect(() => {
    if (open) {
      setErrors({});
      setBiometricFeedback(null);
      const preferredDevice = activeDevices.find((d) => isDeviceOnline(d)) ?? activeDevices[0];
      setSelectedDeviceId(preferredDevice?.id ?? '');
      setFingerLabel(currentEnrollment?.fingerLabel ?? 'Right Thumb');
      if (editingMember) {
        setFirstName(editingMember.firstName);
        setLastName(editingMember.lastName);
        setGender(editingMember.gender);
        setDateOfBirth(editingMember.dateOfBirth ?? '');
        setPhone(editingMember.phone);
        setEmail(editingMember.email);
        setAddress(editingMember.address ?? '');
        setOccupation(editingMember.occupation ?? '');
        setEmergencyContact(editingMember.emergencyContact ?? '');
        setDateJoined(editingMember.dateJoined);
        setMinistry(
          editingMember.ministry && !isRemovedDefaultMinistry(editingMember.ministry)
            ? editingMember.ministry
            : ministryOptions[0] ?? CHURCH_MINISTRIES[0],
        );
        setBranch(editingMember.branch || 'Mamprobi Circuit');
        setStatus(editingMember.status);
        setNotes(editingMember.notes ?? '');
        setBiometricConsent(Boolean(editingMember.biometricConsent));
      } else {
        setFirstName('');
        setLastName('');
        setGender('Female');
        setDateOfBirth('');
        setPhone('');
        setEmail('');
        setAddress('');
        setOccupation('');
        setEmergencyContact('');
        setDateJoined(new Date().toISOString().slice(0, 10));
        setMinistry(ministryOptions[0] ?? CHURCH_MINISTRIES[0]);
        setBranch('Mamprobi Circuit');
        setStatus('New');
        setNotes('');
        setBiometricConsent(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingMember, ministryOptions, branches]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validateMemberInput({ firstName, lastName, phone, email });
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setSaving(true);
    try {
      await onSubmit(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          gender,
          dateOfBirth: dateOfBirth || undefined,
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          occupation: occupation.trim(),
          emergencyContact: emergencyContact.trim(),
          dateJoined,
          ministry,
          branch,
          status,
          notes: notes.trim(),
        },
        editingMember?.id,
      );
      onClose();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Unable to save member.' });
    } finally {
      setSaving(false);
    }
  };

  const handleEnrollFingerprint = async () => {
    setBiometricFeedback(null);
    if (!editingMember) {
      setBiometricFeedback({
        type: 'error',
        text: 'Please save the member profile first before initiating biometric fingerprint enrollment.',
      });
      return;
    }
    if (!biometricConsent) {
      setBiometricFeedback({
        type: 'error',
        text: 'Explicit member biometric consent must be checked before initiating enrollment.',
      });
      return;
    }
    if (!selectedDevice) {
      setBiometricFeedback({
        type: 'error',
        text: 'No biometric fingerprint terminal is registered yet. Register your hardware terminal in Attendance → Biometric Devices.',
      });
      return;
    }
    if (!onInitiateEnrollment) {
      setBiometricFeedback({
        type: 'error',
        text: 'Biometric enrollment service is unavailable.',
      });
      return;
    }

    setEnrolling(true);
    try {
      await onInitiateEnrollment({
        memberId: editingMember.id,
        deviceId: selectedDevice.id,
        fingerLabel,
        consentGiven: true,
      });
      const infoText = selectedDeviceOnline
        ? 'Enrollment request queued as Pending. Complete thumb capture on the connected entrance terminal to confirm Enrolled status.'
        : 'Enrollment request saved as Pending. Connect the registered terminal so it can capture the fingerprint and confirm Enrolled status.';
      setBiometricFeedback({ type: 'info', text: infoText });
      onNotify?.('Biometric enrollment set to Pending awaiting hardware confirmation.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initiate fingerprint enrollment.';
      setBiometricFeedback({ type: 'error', text: msg });
    } finally {
      setEnrolling(false);
    }
  };

  const handleDisableEnrollment = async () => {
    if (!editingMember || !onRevokeEnrollment) return;
    setEnrolling(true);
    setBiometricFeedback(null);
    try {
      await onRevokeEnrollment(editingMember.id);
      setBiometricFeedback({ type: 'info', text: 'Biometric enrollment disabled for this member.' });
      onNotify?.('Biometric enrollment disabled.', 'info');
    } catch (err) {
      setBiometricFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to disable biometric enrollment.',
      });
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingMember ? 'Edit Member Profile' : 'Register New Member'}
      subtitle="Complete member registration details to keep church records accurate."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errors.form && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
            {errors.form}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="mem-first" className="block text-xs font-semibold text-[#292333] mb-1">
              First Name *
            </label>
            <input
              id="mem-first"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
              placeholder="Enter first name"
            />
            {errors.firstName && <p className="text-xs text-red-600 mt-1">{errors.firstName}</p>}
          </div>

          <div>
            <label htmlFor="mem-last" className="block text-xs font-semibold text-[#292333] mb-1">
              Last Name *
            </label>
            <input
              id="mem-last"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
              placeholder="Enter last name"
            />
            {errors.lastName && <p className="text-xs text-red-600 mt-1">{errors.lastName}</p>}
          </div>

          <div>
            <label htmlFor="mem-phone" className="block text-xs font-semibold text-[#292333] mb-1">
              Phone Number *
            </label>
            <input
              id="mem-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
              placeholder="+233 24 000 0000"
            />
            {errors.phone && <p className="text-xs text-red-600 mt-1">{errors.phone}</p>}
          </div>

          <div>
            <label htmlFor="mem-email" className="block text-xs font-semibold text-[#292333] mb-1">
              Email Address
            </label>
            <input
              id="mem-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
              placeholder="member@nazareth.church"
            />
            {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="mem-gender" className="block text-xs font-semibold text-[#292333] mb-1">
              Gender
            </label>
            <select
              id="mem-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm"
            >
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label htmlFor="mem-dob" className="block text-xs font-semibold text-[#292333] mb-1">
              Date of Birth
            </label>
            <input
              id="mem-dob"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm"
            />
          </div>

          <div>
            <label htmlFor="mem-ministry" className="block text-xs font-semibold text-[#292333] mb-1">
              Ministry / Department
            </label>
            <select
              id="mem-ministry"
              value={ministry}
              onChange={(e) => setMinistry(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm"
            >
              {ministryOptions.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="mem-branch" className="block text-xs font-semibold text-[#292333] mb-1">
              Church Branch
            </label>
            <input
              id="mem-branch"
              type="text"
              readOnly
              value={branch}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-[#F7F5FA] text-sm font-medium text-[#35145E] cursor-default"
            />
          </div>

          <div>
            <label htmlFor="mem-joined" className="block text-xs font-semibold text-[#292333] mb-1">
              Date Joined
            </label>
            <input
              id="mem-joined"
              type="date"
              value={dateJoined}
              onChange={(e) => setDateJoined(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm"
            />
          </div>

          <div>
            <label htmlFor="mem-status" className="block text-xs font-semibold text-[#292333] mb-1">
              Membership Status
            </label>
            <select
              id="mem-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as MemberStatus)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm"
            >
              <option value="New">New</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Transferred">Transferred</option>
              <option value="Archived">Archived</option>
            </select>
          </div>

          <div>
            <label htmlFor="mem-occ" className="block text-xs font-semibold text-[#292333] mb-1">
              Occupation
            </label>
            <input
              id="mem-occ"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm"
              placeholder="e.g. Teacher"
            />
          </div>

          <div>
            <label htmlFor="mem-emerg" className="block text-xs font-semibold text-[#292333] mb-1">
              Emergency Contact
            </label>
            <input
              id="mem-emerg"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm"
              placeholder="Name · Phone"
            />
          </div>
        </div>

        <div>
          <label htmlFor="mem-address" className="block text-xs font-semibold text-[#292333] mb-1">
            Residential Address
          </label>
          <input
            id="mem-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm"
            placeholder="Street / Neighborhood, City"
          />
        </div>

        <div>
          <label htmlFor="mem-notes" className="block text-xs font-semibold text-[#292333] mb-1">
            Pastoral Notes
          </label>
          <textarea
            id="mem-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm"
            placeholder="Optional spiritual gifts, fellowship interests, or follow-up notes."
          />
        </div>

        {/* BIOMETRIC FINGERPRINT ENROLLMENT */}
        <section
          aria-label="Biometric Fingerprint Enrollment"
          className="rounded-2xl border border-[#E8E4ED] bg-[#FDFCFE] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-[#35145E] text-[#E8BD43] flex items-center justify-center shrink-0">
                <Fingerprint className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold tracking-wider uppercase text-[#35145E]">
                  Biometric Fingerprint Enrollment
                </h3>
                <p className="text-[11px] text-[#777381]">
                  Links a hardware terminal user ID only — no raw fingerprint images are stored.
                </p>
              </div>
            </div>

            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${enrollmentBadgeClasses(enrollmentStatus)}`}>
              {enrollmentStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-white border border-[#E8E4ED]">
              <span className="text-[#777381] block">Registered Member ID</span>
              <span className="font-mono font-semibold text-[#292333] block mt-0.5 truncate">
                {editingMember ? editingMember.id.slice(0, 12) : 'Save member first'}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-[#E8E4ED]">
              <span className="text-[#777381] block">Fingerprint Device Status</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold mt-0.5 ${
                  onlineDevices.length > 0 ? 'text-[#26A269]' : 'text-[#8A680B]'
                }`}
              >
                {onlineDevices.length > 0 ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {onlineDevices.length > 0
                  ? `${onlineDevices.length} Online`
                  : activeDevices.length > 0
                    ? 'Registered (Offline)'
                    : 'Not Connected'}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-[#E8E4ED]">
              <span className="text-[#777381] block">Enrollment Date</span>
              <span className="font-semibold text-[#292333] block mt-0.5 tabular-nums">
                {currentEnrollment?.enrolledAt
                  ? currentEnrollment.enrolledAt.slice(0, 10)
                  : editingMember?.biometricEnrolledAt
                    ? editingMember.biometricEnrolledAt.slice(0, 10)
                    : '—'}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-[#E8E4ED]">
              <span className="text-[#777381] block">Device User ID</span>
              <span className="font-mono font-semibold text-[#292333] block mt-0.5 truncate">
                {currentEnrollment?.deviceUserId || editingMember?.biometricDeviceUserId || '—'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bio-device" className="block text-[11px] font-semibold text-[#292333] mb-1">
                Entrance Terminal
              </label>
              <select
                id="bio-device"
                value={selectedDevice?.id ?? ''}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                disabled={activeDevices.length === 0}
                className="w-full h-9 px-3 rounded-xl border border-[#E8E4ED] bg-white text-xs disabled:bg-[#F7F5FA] disabled:text-[#777381]"
              >
                {activeDevices.length === 0 ? (
                  <option value="">No biometric terminal registered yet</option>
                ) : (
                  activeDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deviceName} ({isDeviceOnline(d) ? 'Online' : 'Offline'})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label htmlFor="bio-finger" className="block text-[11px] font-semibold text-[#292333] mb-1">
                Registered Finger
              </label>
              <select
                id="bio-finger"
                value={fingerLabel}
                onChange={(e) => setFingerLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[#E8E4ED] bg-white text-xs"
              >
                {FINGER_LABELS.map((label) => (
                  <option key={label} value={label}>{label}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#292333] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={biometricConsent}
              onChange={(e) => setBiometricConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#E8E4ED] text-[#35145E] focus:ring-[#4D2380]"
            />
            <span>
              Member has given explicit consent to enroll their thumb on the Main Church entrance terminal for attendance verification.
            </span>
          </label>

          {biometricFeedback && (
            <div
              className={`p-2.5 rounded-xl border text-xs font-medium ${
                biometricFeedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-[#FBF6E6] border-[#E8BD43]/40 text-[#705408]'
              }`}
            >
              {biometricFeedback.text}
            </div>
          )}

          {currentEnrollment?.lastError && (
            <p className="text-[11px] text-red-700">Last device message: {currentEnrollment.lastError}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={enrolling || !editingMember || !biometricConsent || activeDevices.length === 0}
              onClick={handleEnrollFingerprint}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#D9A91F] hover:bg-[#E8BD43] disabled:opacity-50 disabled:cursor-not-allowed text-[#291047] text-xs font-bold transition-colors"
            >
              {enrollmentStatus === 'Failed' || enrollmentStatus === 'Enrolled' ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              {enrolling
                ? 'Submitting...'
                : enrollmentStatus === 'Failed'
                  ? 'Retry Enrollment'
                  : enrollmentStatus === 'Enrolled'
                    ? 'Replace Fingerprint'
                    : 'ENROLL FINGERPRINT'}
            </button>

            {editingMember && (enrollmentStatus === 'Enrolled' || enrollmentStatus === 'Pending') && (
              <button
                type="button"
                disabled={enrolling}
                onClick={handleDisableEnrollment}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold disabled:opacity-50"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                Disable
              </button>
            )}

            {!editingMember && (
              <span className="text-[11px] text-[#777381]">
                Save the member first, then reopen Edit Member to enroll fingerprint.
              </span>
            )}
          </div>
        </section>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E8E4ED]">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold text-[#292333] hover:bg-[#F7F5FA]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
            <span>{saving ? (editingMember ? 'Updating...' : 'Saving...') : editingMember ? 'Save Changes' : 'Register Member'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
