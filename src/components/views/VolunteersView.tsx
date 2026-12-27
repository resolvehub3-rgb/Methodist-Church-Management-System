import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, Loader2, Plus } from 'lucide-react';
import type { GraceHubStore } from '../../types/gracehub';
import { CHURCH_MINISTRIES, getMinistryOptions } from '../../data/ministries';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';

interface VolunteersViewProps {
  store: GraceHubStore;
  onCreateVolunteer: (payload: Record<string, unknown>) => Promise<void>;
  onCreateAssignment: (payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function VolunteersView({
  store,
  onCreateVolunteer,
  onCreateAssignment,
  onNotify,
}: VolunteersViewProps) {
  const [volModal, setVolModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);
  const [savingVol, setSavingVol] = useState(false);
  const [savingAssign, setSavingAssign] = useState(false);

  const ministryOptions = useMemo(() => getMinistryOptions(store.ministries), [store.ministries]);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [ministry, setMinistry] = useState(ministryOptions[0] ?? CHURCH_MINISTRIES[0]);
  const [skills, setSkills] = useState('');
  const [availability, setAvailability] = useState('Sundays');

  const [volId, setVolId] = useState(store.volunteers[0]?.id ?? '');
  const [duty, setDuty] = useState('');
  const [dutyDate, setDutyDate] = useState(new Date().toISOString().slice(0, 10));
  const [eventTitle, setEventTitle] = useState(store.events[0]?.title ?? 'Sunday Worship Service');

  const handleVolunteerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    setSavingVol(true);
    try {
      await onCreateVolunteer({ fullName, phone, email, ministry, skills, availability, status: 'Active' });
      setFullName('');
      setPhone('');
      setEmail('');
      setSkills('');
      setVolModal(false);
      onNotify('Volunteer registered.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save volunteer.', 'error');
    } finally {
      setSavingVol(false);
    }
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!volId || !duty.trim()) return;
    setSavingAssign(true);
    try {
      await onCreateAssignment({ volunteerId: volId, duty, dutyDate, eventTitle, status: 'Assigned' });
      setDuty('');
      setAssignModal(false);
      onNotify('Duty assigned.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to assign duty.', 'error');
    } finally {
      setSavingAssign(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Volunteer Management</h1>
          <p className="text-sm text-[#777381] mt-0.5">Coordinate service teams, availability, skills, and duty schedules.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => setAssignModal(true)} className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold">
            <Calendar className="w-4 h-4 text-[#D9A91F]" /> Assign Duty
          </button>
          <button type="button" onClick={() => setVolModal(true)} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold">
            <Plus className="w-4 h-4 text-[#E8BD43]" /> Register Volunteer
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
          {store.volunteers.length === 0 ? (
            <div className="sm:col-span-2 bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
              No volunteers registered yet. Click &ldquo;Register Volunteer&rdquo; to add your first team member.
            </div>
          ) : (
            store.volunteers.map((v, idx) => (
              <div key={v.id} className="bg-white rounded-2xl border border-[#E8E4ED] p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={v.fullName} sizeClass="w-11 h-11" tone={idx % 2 === 1 ? 'gold' : 'purple'} />
                  <div className="min-w-0">
                    <h3 className="font-bold text-[#35145E] truncate">{v.fullName}</h3>
                    <p className="text-xs text-[#4D2380] font-medium">{v.ministry}</p>
                  </div>
                </div>
                <div className="mt-3 space-y-1 text-xs text-[#777381]">
                  <div><strong className="text-[#292333]">Skills:</strong> {v.skills || 'General support'}</div>
                  <div><strong className="text-[#292333]">Availability:</strong> {v.availability}</div>
                  <div><strong className="text-[#292333]">Phone:</strong> {v.phone}</div>
                </div>
                <div className="mt-3 pt-3 border-t border-[#E8E4ED] flex justify-between text-xs">
                  <span className="text-[#26A269] font-semibold">{v.status}</span>
                  <span className="font-bold text-[#35145E] tabular-nums">{v.dutiesCompleted} duties served</span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="xl:col-span-5 bg-white rounded-2xl border border-[#E8E4ED] p-5">
          <h2 className="font-display text-base font-bold text-[#35145E] mb-4">Upcoming Duty Roster</h2>
          <div className="space-y-3">
            {store.volunteerAssignments.length === 0 ? (
              <p className="text-xs text-[#777381] py-6 text-center">No volunteer duties assigned yet.</p>
            ) : (
              store.volunteerAssignments.map((a) => {
                const volunteer = store.volunteers.find((v) => v.id === a.volunteerId);
                return (
                  <div key={a.id} className="p-3 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED]">
                    <div className="flex justify-between gap-2">
                      <span className="text-sm font-bold text-[#35145E]">{a.duty}</span>
                      <span className={`text-xs font-bold ${a.status === 'Confirmed' ? 'text-[#26A269]' : 'text-[#D9A91F]'}`}>{a.status}</span>
                    </div>
                    <div className="text-xs text-[#777381] mt-1">
                      {volunteer?.fullName ?? 'Volunteer'} · {a.eventTitle} · {a.dutyDate}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <Modal open={volModal} onClose={() => setVolModal(false)} title="Register Volunteer">
        <form onSubmit={handleVolunteerSubmit} className="space-y-4">
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name *" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone *" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <select value={ministry} onChange={(e) => setMinistry(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              {ministryOptions.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input required value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="Availability" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Skills (e.g. Sound, Hospitality, Teaching)" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={savingVol} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingVol && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingVol ? 'Saving...' : 'Save Volunteer'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Volunteer Duty">
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <select value={volId} onChange={(e) => setVolId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
            {store.volunteers.map((v) => <option key={v.id} value={v.id}>{v.fullName} ({v.ministry})</option>)}
          </select>
          <input required value={duty} onChange={(e) => setDuty(e.target.value)} placeholder="Duty role (e.g. Main Lobby Host)" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="Event Name" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="date" value={dutyDate} onChange={(e) => setDutyDate(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={savingAssign} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingAssign && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingAssign ? 'Assigning...' : 'Assign Duty'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
