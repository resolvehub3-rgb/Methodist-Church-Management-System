import { useState, type FormEvent } from 'react';
import { Loader2, Lock, Plus } from 'lucide-react';
import { hasPermission, type GraceHubStore, type PrayerRequest, type PrayerStatus } from '../../types/gracehub';
import { Modal } from '../ui/Modal';

interface PrayerRequestsViewProps {
  store: GraceHubStore;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
  onUpdate: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

const STATUSES: PrayerStatus[] = ['New', 'Under Prayer', 'In Progress', 'Answered', 'Archived'];

export function PrayerRequestsView({ store, onCreate, onUpdate, onNotify }: PrayerRequestsViewProps) {
  const [filter, setFilter] = useState<'All' | PrayerStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [activeNote, setActiveNote] = useState<PrayerRequest | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const [requesterName, setRequesterName] = useState('');
  const [category, setCategory] = useState<PrayerRequest['category']>('Healing');
  const [title, setTitle] = useState('');
  const [requestText, setRequestText] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);
  const [assignedTo, setAssignedTo] = useState('Prayer Team');

  const canViewConfidential =
    store.currentUser.roleCode === 'super_admin' ||
    store.currentUser.roleCode === 'church_admin' ||
    hasPermission(store.currentUser.roleCode, 'prayer_confidential');

  const visible = store.prayerRequests.filter((p) => {
    if (p.isConfidential && !canViewConfidential) return false;
    if (filter !== 'All' && p.status !== filter) return false;
    return true;
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!requesterName.trim() || !title.trim() || !requestText.trim()) {
      onNotify('Please complete requester, title, and prayer details.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onCreate({
        requesterName: requesterName.trim(),
        category,
        title: title.trim(),
        requestText: requestText.trim(),
        isConfidential,
        assignedTo,
        internalNotes: '',
      });
      setRequesterName('');
      setTitle('');
      setRequestText('');
      setIsConfidential(false);
      setModalOpen(false);
      onNotify('Prayer request submitted.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit prayer request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Prayer Requests</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            Confidential requests are restricted to authorized pastoral leadership.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#E8BD43]" /> Submit Request
        </button>
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white rounded-xl border border-[#E8E4ED] w-fit">
        {(['All', ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filter === s ? 'bg-[#35145E] text-white' : 'text-[#777381] hover:text-[#35145E]'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visible.length === 0 ? (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
            No prayer requests found in this status.
          </div>
        ) : (
          visible.map((p) => (
            <div key={p.id} className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-[#35145E] text-sm">{p.title}</h3>
                      {p.isConfidential && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#9B2C3B]">
                          <Lock className="w-3 h-3" /> Confidential
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#777381] mt-0.5">
                      {p.requesterName} · {p.category} · {p.date}
                    </p>
                  </div>
                  <select
                    aria-label={`Status for ${p.title}`}
                    value={p.status}
                    onChange={async (e) => {
                      await onUpdate(p.id, { status: e.target.value });
                      onNotify(`Updated status to ${e.target.value}.`, 'success');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#E8E4ED] bg-[#F7F5FA] text-xs font-semibold text-[#35145E]"
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <p className="text-[13px] text-[#292333] mt-3 leading-relaxed">{p.requestText}</p>
                {p.internalNotes && (
                  <p className="mt-2.5 text-xs text-[#777381] bg-[#F7F5FA] rounded-lg px-3 py-2">
                    <strong className="text-[#4D2380]">Internal Note:</strong> {p.internalNotes}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E8E4ED] text-xs">
                <span className="text-[#777381]">Assigned: <strong className="text-[#292333]">{p.assignedTo}</strong></span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNote(p);
                    setNoteDraft(p.internalNotes);
                  }}
                  className="font-semibold text-[#4D2380] hover:text-[#D9A91F]"
                >
                  Add Pastoral Note
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* New Prayer Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Prayer Request">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Requester Name *</label>
              <input required value={requesterName} onChange={(e) => setRequesterName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292333] mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as PrayerRequest['category'])} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                {['Healing', 'Family', 'Guidance', 'Financial', 'Thanksgiving', 'Salvation', 'General'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Title *</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#292333] mb-1">Request Details *</label>
            <textarea required rows={3} value={requestText} onChange={(e) => setRequestText(e.target.value)} className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#292333]">
              <input type="checkbox" checked={isConfidential} onChange={(e) => setIsConfidential(e.target.checked)} className="w-4 h-4 accent-[#35145E]" />
              Mark Confidential (Pastoral Only)
            </label>
            <input value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} placeholder="Assign to" className="h-9 px-3 rounded-xl border border-[#E8E4ED] text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => setModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {saving && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{saving ? 'Submitting...' : 'Submit Request'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Internal Note Modal */}
      <Modal open={Boolean(activeNote)} onClose={() => setActiveNote(null)} title="Pastoral Internal Note">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!activeNote) return;
            setSavingNote(true);
            try {
              await onUpdate(activeNote.id, { internalNotes: noteDraft });
              setActiveNote(null);
              onNotify('Internal note saved.', 'success');
            } catch (err) {
              onNotify(err instanceof Error ? err.message : 'Unable to save note.', 'error');
            } finally {
              setSavingNote(false);
            }
          }}
          className="space-y-4"
        >
          <textarea rows={4} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="Record prayer team follow-up or counseling notes..." />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActiveNote(null)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={savingNote} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingNote && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingNote ? 'Saving...' : 'Save Note'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
