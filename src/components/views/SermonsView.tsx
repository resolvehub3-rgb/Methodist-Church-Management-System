import { useState, type FormEvent } from 'react';
import { BookOpen, Clock, Loader2, Play, Plus } from 'lucide-react';
import type { GraceHubStore, Sermon, SermonStatus } from '../../types/gracehub';
import { Modal } from '../ui/Modal';

interface SermonsViewProps {
  store: GraceHubStore;
  seriesModalOpen: boolean;
  onSetSeriesModalOpen: (open: boolean) => void;
  onCreateSeries: (payload: Record<string, unknown>) => Promise<void>;
  onCreateSermon: (payload: Record<string, unknown>) => Promise<void>;
  onUpdateSermon: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function SermonsView({
  store,
  seriesModalOpen,
  onSetSeriesModalOpen,
  onCreateSeries,
  onCreateSermon,
  onUpdateSermon,
  onNotify,
}: SermonsViewProps) {
  const [sermonModalOpen, setSermonModalOpen] = useState(false);
  const [selectedSermon, setSelectedSermon] = useState<Sermon | null>(null);
  const [search, setSearch] = useState('');
  const [savingSeries, setSavingSeries] = useState(false);
  const [savingSermon, setSavingSermon] = useState(false);

  // Series form
  const [sTitle, setSTitle] = useState('');
  const [sTheme, setSTheme] = useState('');
  const [sScripture, setSScripture] = useState('');
  const [sStart, setSStart] = useState(new Date().toISOString().slice(0, 10));
  const [sEnd, setSEnd] = useState(new Date().toISOString().slice(0, 10));
  const [sDesc, setSDesc] = useState('');

  // Sermon form
  const [title, setTitle] = useState('');
  const [preacher, setPreacher] = useState('');
  const [bibleRef, setBibleRef] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [seriesId, setSeriesId] = useState(store.sermonSeries[0]?.id ?? '');
  const [summary, setSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<SermonStatus>('Draft');

  const q = search.trim().toLowerCase();
  const filteredSermons = store.sermons.filter((s) =>
    !q || `${s.title} ${s.preacher} ${s.bibleReference}`.toLowerCase().includes(q),
  );

  const handleSeriesSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim() || !sScripture.trim()) return;
    setSavingSeries(true);
    try {
      await onCreateSeries({
        title: sTitle.trim(),
        theme: sTheme.trim() || sTitle.trim(),
        scriptureFocus: sScripture.trim(),
        startDate: sStart,
        endDate: sEnd,
        description: sDesc.trim(),
      });
      setSTitle('');
      setSTheme('');
      setSScripture('');
      setSDesc('');
      onSetSeriesModalOpen(false);
      onNotify('Sermon series planned.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save series.', 'error');
    } finally {
      setSavingSeries(false);
    }
  };

  const handleSermonSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !bibleRef.trim()) return;
    setSavingSermon(true);
    try {
      await onCreateSermon({
        seriesId: seriesId || undefined,
        title: title.trim(),
        preacher: preacher.trim(),
        bibleReference: bibleRef.trim(),
        date,
        summary: summary.trim(),
        notes: notes.trim(),
        status,
        durationMinutes: 40,
      });
      setTitle('');
      setBibleRef('');
      setSummary('');
      setNotes('');
      setSermonModalOpen(false);
      onNotify('Sermon saved to library.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to upload sermon.', 'error');
    } finally {
      setSavingSermon(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Sermons &amp; Teaching Library</h1>
          <p className="text-sm text-[#777381] mt-0.5">Plan sermon series, organize scripture references, and publish messages.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => onSetSeriesModalOpen(true)} className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#35145E] hover:bg-[#F7F5FA]">
            <Plus className="w-4 h-4 text-[#D9A91F]" /> Plan Series
          </button>
          <button type="button" onClick={() => setSermonModalOpen(true)} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold">
            <Plus className="w-4 h-4 text-[#E8BD43]" /> Add Sermon
          </button>
        </div>
      </div>

      {/* Sermon Series Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {store.sermonSeries.length === 0 ? (
          <div className="md:col-span-2 bg-white rounded-2xl border border-dashed border-[#E8E4ED] p-8 text-center text-sm text-[#777381]">
            No sermon series planned yet. Click &ldquo;Plan Series&rdquo; to create your first teaching series.
          </div>
        ) : (
          store.sermonSeries.map((ser, idx) => (
            <div
              key={ser.id}
              className={`rounded-2xl p-6 text-white relative overflow-hidden ${idx % 2 === 0 ? 'bg-[#35145E]' : 'bg-[#4D2380]'}`}
            >
              <div className="text-[11px] font-bold tracking-[0.14em] text-[#E8BD43] uppercase">{ser.scriptureFocus}</div>
              <h2 className="font-serif text-2xl font-semibold mt-1">{ser.title}</h2>
              <p className="text-xs text-[#E5D9F4] mt-2 leading-relaxed">{ser.description}</p>
              <div className="mt-4 text-[11px] text-[#CBB7E3] tabular-nums">{ser.startDate} → {ser.endDate}</div>
            </div>
          ))
        )}
      </div>

      {/* Search */}
      <div className="flex items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search sermons by title, preacher, or Bible reference..."
          className="flex-1 max-w-md h-10 px-4 rounded-xl bg-white border border-[#E8E4ED] text-sm"
        />
      </div>

      {/* Sermon Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredSermons.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3 bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
            No sermons in library yet.
          </div>
        ) : (
          filteredSermons.map((s) => (
            <div key={s.id} className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D2380]">
                    <BookOpen className="w-3.5 h-3.5" /> {s.bibleReference}
                  </span>
                  <span className={`text-xs font-bold ${s.status === 'Published' ? 'text-[#26A269]' : 'text-[#D9A91F]'}`}>{s.status}</span>
                </div>
                <h3 className="font-display text-base font-bold text-[#35145E] mt-2">{s.title}</h3>
                <p className="text-xs text-[#777381] mt-1">{s.preacher} · {s.date}</p>
                <p className="text-[13px] text-[#292333] mt-3 leading-relaxed">{s.summary}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#E8E4ED] flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs text-[#777381]">
                  <Clock className="w-3.5 h-3.5" /> {s.durationMinutes} min
                </span>
                <div className="flex items-center gap-2">
                  {s.status === 'Draft' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateSermon(s.id, { status: 'Published' });
                        onNotify(`Published "${s.title}".`, 'success');
                      }}
                      className="text-xs font-semibold text-[#26A269] hover:underline"
                    >
                      Publish
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedSermon(s)}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#F2EEF8] text-xs font-semibold text-[#35145E] hover:bg-[#4D2380] hover:text-white transition-colors"
                  >
                    <Play className="w-3 h-3" /> Notes
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Plan Series Modal */}
      <Modal open={seriesModalOpen} onClose={() => onSetSeriesModalOpen(false)} title="Plan a Sermon Series">
        <form onSubmit={handleSeriesSubmit} className="space-y-4">
          <input required value={sTitle} onChange={(e) => setSTitle(e.target.value)} placeholder="Series Title *" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={sTheme} onChange={(e) => setSTheme(e.target.value)} placeholder="Core Theme" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input required value={sScripture} onChange={(e) => setSScripture(e.target.value)} placeholder="Scripture Focus *" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="date" value={sStart} onChange={(e) => setSStart(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="date" value={sEnd} onChange={(e) => setSEnd(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <textarea rows={3} value={sDesc} onChange={(e) => setSDesc(e.target.value)} placeholder="Series overview & objectives" className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onSetSeriesModalOpen(false)} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={savingSeries} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingSeries && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingSeries ? 'Saving...' : 'Save Series'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Sermon Modal */}
      <Modal open={sermonModalOpen} onClose={() => setSermonModalOpen(false)} title="Add Sermon to Library">
        <form onSubmit={handleSermonSubmit} className="space-y-4">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sermon Title *" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={preacher} onChange={(e) => setPreacher(e.target.value)} placeholder="Preacher *" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input required value={bibleRef} onChange={(e) => setBibleRef(e.target.value)} placeholder="Bible Reference *" className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            <select value={seriesId} onChange={(e) => setSeriesId(e.target.value)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              <option value="">Standalone Message</option>
              {store.sermonSeries.map((ser) => <option key={ser.id} value={ser.id}>{ser.title}</option>)}
            </select>
          </div>
          <input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Short summary" className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Sermon notes and outline" className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" />
          <div className="flex items-center justify-between">
            <select value={status} onChange={(e) => setStatus(e.target.value as SermonStatus)} className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
              <option value="Draft">Draft</option>
              <option value="Published">Published</option>
            </select>
            <button type="submit" disabled={savingSermon} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {savingSermon && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{savingSermon ? 'Uploading...' : 'Save Sermon'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Read Sermon Notes Modal */}
      <Modal
        open={Boolean(selectedSermon)}
        onClose={() => setSelectedSermon(null)}
        title={selectedSermon?.title ?? 'Sermon Notes'}
        subtitle={selectedSermon ? `${selectedSermon.preacher} · ${selectedSermon.bibleReference}` : undefined}
      >
        {selectedSermon && (
          <div className="space-y-4">
            <p className="text-sm text-[#777381]">{selectedSermon.summary}</p>
            <pre className="whitespace-pre-wrap font-sans text-sm text-[#292333] bg-[#F7F5FA] p-4 rounded-xl leading-relaxed">
              {selectedSermon.notes || 'No notes recorded yet.'}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
