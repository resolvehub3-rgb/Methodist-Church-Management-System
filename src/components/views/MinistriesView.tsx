import { useMemo, useState, type FormEvent } from 'react';
import { Download, Loader2, MapPin, Plus, Trash2, Users, Calendar } from 'lucide-react';
import type { GraceHubStore } from '../../types/gracehub';
import { mergeWithDefaultMinistries, type MergedMinistry } from '../../data/ministries';
import { exportToCSV } from '../../utils/analytics';
import { Modal } from '../ui/Modal';

interface MinistriesViewProps {
  store: GraceHubStore;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
  onUpdate: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function MinistriesView({
  store,
  onCreate,
  onUpdate,
  onDelete,
  onNotify,
}: MinistriesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MergedMinistry | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [meetingSchedule, setMeetingSchedule] = useState('');
  const [location, setLocation] = useState('');
  const [accentColor, setAccentColor] = useState<'purple' | 'gold'>('purple');
  const [selectedMinistryName, setSelectedMinistryName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingMemberId, setTogglingMemberId] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => store.members.filter((m) => m.status !== 'Archived'),
    [store.members],
  );

  const displayMinistries = useMemo(
    () => mergeWithDefaultMinistries(store.ministries),
    [store.ministries],
  );

  const getMinistryMemberIds = (min: MergedMinistry): Set<string> => {
    const ids = new Set<string>(min.memberIds);
    const key = min.name.trim().toLowerCase();
    for (const m of activeMembers) {
      if (m.ministry && m.ministry.trim().toLowerCase() === key) {
        ids.add(m.id);
      }
    }
    return new Set([...ids].filter((id) => activeMembers.some((m) => m.id === id)));
  };

  const selectedMinistry = useMemo(
    () =>
      selectedMinistryName
        ? displayMinistries.find((m) => m.name.toLowerCase() === selectedMinistryName.toLowerCase()) ?? null
        : null,
    [displayMinistries, selectedMinistryName],
  );

  const openNew = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setLeaderName('');
    setMeetingSchedule('Sundays, 11:30 AM');
    setLocation('Fellowship Hall');
    setAccentColor('purple');
    setModalOpen(true);
  };

  const openEdit = (m: MergedMinistry) => {
    setEditing(m);
    setName(m.name);
    setDescription(m.description);
    setLeaderName(m.leaderName === 'Unassigned' ? '' : m.leaderName);
    setMeetingSchedule(m.meetingSchedule);
    setLocation(m.location);
    setAccentColor(m.accentColor);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !leaderName.trim()) {
      onNotify('Ministry name and leader name are required.', 'error');
      return;
    }
    const payload = {
      name: name.trim(),
      description: description.trim() || `${name.trim()} department activities.`,
      leaderName: leaderName.trim(),
      meetingSchedule: meetingSchedule.trim() || 'TBD',
      location: location.trim() || 'Main Sanctuary',
      accentColor,
      memberIds: editing?.memberIds ?? [],
      activities: editing?.activities ?? [],
    };
    setSaving(true);
    try {
      if (editing && editing.persisted) {
        await onUpdate(editing.id, payload);
        onNotify('Ministry updated.', 'success');
      } else {
        await onCreate(payload);
        onNotify(editing ? `${name.trim()} updated.` : 'New ministry created.', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save ministry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleMemberInMinistry = async (ministry: MergedMinistry, memberId: string) => {
    const exists = ministry.memberIds.includes(memberId);
    const nextIds = exists
      ? ministry.memberIds.filter((id) => id !== memberId)
      : [...ministry.memberIds, memberId];

    setTogglingMemberId(memberId);
    try {
      if (ministry.persisted) {
        await onUpdate(ministry.id, { memberIds: nextIds });
      } else {
        await onCreate({
          name: ministry.name,
          description: ministry.description || `${ministry.name} department activities.`,
          leaderName: ministry.leaderName || 'Unassigned',
          meetingSchedule: ministry.meetingSchedule || 'TBD',
          location: ministry.location || 'Main Sanctuary',
          accentColor: ministry.accentColor,
          memberIds: nextIds,
          activities: ministry.activities ?? [],
        });
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update roster.', 'error');
    } finally {
      setTogglingMemberId(null);
    }
  };

  const handleExport = () => {
    exportToCSV(
      `nazareth-ministries-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Ministry', 'Leader', 'Schedule', 'Location', 'Members', 'Status'],
      displayMinistries.map((m) => [
        m.name,
        m.leaderName,
        m.meetingSchedule,
        m.location,
        getMinistryMemberIds(m).size,
        m.status,
      ]),
    );
    onNotify('Ministries report exported.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Ministries Management</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            {displayMinistries.length} active church departments and fellowship teams
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#292333] hover:bg-[#F7F5FA]"
          >
            <Download className="w-4 h-4 text-[#4D2380]" /> Export Report
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold"
          >
            <Plus className="w-4 h-4 text-[#E8BD43]" /> Create Ministry
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {displayMinistries.map((min) => {
          const memberCount = getMinistryMemberIds(min).size;
          return (
            <div
              key={min.id}
              className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col hover:border-[#4D2380]/40 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      min.accentColor === 'gold' ? 'bg-[#E2B42D] text-[#291047]' : 'bg-[#4D2380] text-white'
                    }`}
                  >
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-[#35145E] truncate">{min.name}</h2>
                    <p className="text-xs text-[#777381] truncate">Leader: {min.leaderName || 'Unassigned'}</p>
                  </div>
                </div>
                {min.persisted && (
                  <button
                    type="button"
                    disabled={deletingId === min.id}
                    onClick={async () => {
                      setDeletingId(min.id);
                      try {
                        await onDelete(min.id);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Unable to remove ministry.', 'error');
                      } finally {
                        setDeletingId(null);
                      }
                    }}
                    aria-label={`Delete ${min.name}`}
                    className="p-1.5 rounded-lg text-[#777381] hover:text-[#9B2C3B] hover:bg-red-50 disabled:opacity-50"
                  >
                    {deletingId === min.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                )}
              </div>

              <p className="text-[13px] text-[#777381] mt-3 leading-relaxed flex-1">{min.description}</p>

              <div className="mt-4 pt-3 border-t border-[#E8E4ED] space-y-1.5 text-xs text-[#292333]">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-[#4D2380]" />
                  <span>{min.meetingSchedule}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#D9A91F]" />
                  <span>{min.location}</span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#35145E] tabular-nums">
                  {memberCount} registered {memberCount === 1 ? 'member' : 'members'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(min)}
                    className="h-8 px-3 rounded-lg border border-[#E8E4ED] text-xs font-semibold text-[#292333] hover:bg-[#F7F5FA]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMinistryName(min.name)}
                    className="h-8 px-3 rounded-lg bg-[#F2EEF8] text-xs font-semibold text-[#35145E] hover:bg-[#4D2380] hover:text-white transition-colors"
                  >
                    Roster
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create/Edit Ministry Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Ministry' : 'Create Ministry'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="min-name" className="block text-xs font-semibold text-[#292333] mb-1">Ministry Name *</label>
            <input id="min-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="e.g. Church Choir" />
          </div>
          <div>
            <label htmlFor="min-leader" className="block text-xs font-semibold text-[#292333] mb-1">Ministry Leader *</label>
            <input id="min-leader" required value={leaderName} onChange={(e) => setLeaderName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="Leader full name" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="min-sched" className="block text-xs font-semibold text-[#292333] mb-1">Meeting Schedule</label>
              <input id="min-sched" value={meetingSchedule} onChange={(e) => setMeetingSchedule(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label htmlFor="min-loc" className="block text-xs font-semibold text-[#292333] mb-1">Location</label>
              <input id="min-loc" value={location} onChange={(e) => setLocation(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="min-desc" className="block text-xs font-semibold text-[#292333] mb-1">Description</label>
            <textarea id="min-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Theme Accent</label>
            <div className="flex gap-2">
              {(['purple', 'gold'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccentColor(c)}
                  className={`h-9 px-4 rounded-xl text-xs font-semibold capitalize border ${
                    accentColor === c
                      ? c === 'purple' ? 'bg-[#4D2380] text-white border-[#4D2380]' : 'bg-[#E2B42D] text-[#291047] border-[#E2B42D]'
                      : 'border-[#E8E4ED] text-[#292333]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {saving && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{saving ? (editing ? 'Updating...' : 'Saving...') : editing ? 'Save Changes' : 'Create Ministry'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Roster Modal */}
      <Modal
        open={Boolean(selectedMinistry)}
        onClose={() => setSelectedMinistryName(null)}
        title={selectedMinistry ? `${selectedMinistry.name} — Member Roster` : 'Roster'}
        subtitle="Check or uncheck members to assign them to this ministry."
      >
        {selectedMinistry && (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {activeMembers.length === 0 ? (
              <p className="text-sm text-[#777381] py-6 text-center">No active members registered yet.</p>
            ) : (
              activeMembers.map((member) => {
                const checked =
                  selectedMinistry.memberIds.includes(member.id) ||
                  (member.ministry || '').trim().toLowerCase() === selectedMinistry.name.toLowerCase();
                return (
                  <label
                    key={member.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-[#E8E4ED] hover:bg-[#F7F5FA] cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={togglingMemberId === member.id}
                        onChange={() => toggleMemberInMinistry(selectedMinistry, member.id)}
                        className="w-4 h-4 accent-[#35145E]"
                      />
                      <span className="text-sm font-medium text-[#292333]">{member.firstName} {member.lastName}</span>
                    </span>
                    <span className="text-xs text-[#777381] inline-flex items-center gap-1.5">
                      {togglingMemberId === member.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D2380]" />}
                      {togglingMemberId === member.id ? 'Updating...' : member.branch}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
