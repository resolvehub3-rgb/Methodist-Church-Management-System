import { useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Loader2,
  MapPin,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import type { ChurchEvent, EventCategory, GraceHubStore } from '../../types/gracehub';
import { formatEventDateParts } from '../../utils/analytics';
import { Modal } from '../ui/Modal';

interface EventsViewProps {
  store: GraceHubStore;
  addModalOpen: boolean;
  onSetAddModalOpen: (open: boolean) => void;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
  onUpdate: (id: string, payload: Record<string, unknown>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function EventsView({
  store,
  addModalOpen,
  onSetAddModalOpen,
  onCreate,
  onUpdate,
  onDelete,
  onNotify,
}: EventsViewProps) {
  const [view, setView] = useState<'monthly' | 'weekly' | 'daily' | 'list'>('monthly');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [editing, setEditing] = useState<ChurchEvent | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('9:00 AM');
  const [endTime, setEndTime] = useState('11:00 AM');
  const [location, setLocation] = useState('Main Sanctuary');
  const [category, setCategory] = useState<EventCategory>('Weekly');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState<'Weekly' | 'Biweekly' | 'Monthly'>('Weekly');

  const openEdit = (evt: ChurchEvent) => {
    setEditing(evt);
    setTitle(evt.title);
    setDescription(evt.description);
    setDate(evt.date);
    setStartTime(evt.startTime);
    setEndTime(evt.endTime);
    setLocation(evt.location);
    setCategory(evt.category);
    setIsRecurring(evt.isRecurring);
    setRecurrenceRule(evt.recurrenceRule ?? 'Weekly');
    onSetAddModalOpen(true);
  };

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setDate(new Date().toISOString().slice(0, 10));
    setStartTime('9:00 AM');
    setEndTime('11:00 AM');
    setLocation('Main Sanctuary');
    setCategory('Weekly');
    setIsRecurring(false);
    onSetAddModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !location.trim()) {
      onNotify('Event title and location are required.', 'error');
      return;
    }
    const payload = {
      title: title.trim(),
      description: description.trim(),
      date,
      startTime,
      endTime,
      location: location.trim(),
      category,
      status: editing?.status ?? 'Scheduled',
      isRecurring,
      recurrenceRule: isRecurring ? recurrenceRule : undefined,
      colorScheme: category === 'Youth' || category === 'Outreach' ? 'gold' : 'purple',
      attendeesCount: editing?.attendeesCount ?? 0,
    };
    setSaving(true);
    try {
      if (editing) {
        await onUpdate(editing.id, payload);
        onNotify('Event updated.', 'success');
      } else {
        await onCreate(payload);
        onNotify('Event scheduled.', 'success');
      }
      setEditing(null);
      onSetAddModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save event.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNewForDate = (targetDate?: string) => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setDate(targetDate ?? new Date().toISOString().slice(0, 10));
    setStartTime('9:00 AM');
    setEndTime('11:00 AM');
    setLocation('Main Sanctuary');
    setCategory('Weekly');
    setIsRecurring(false);
    onSetAddModalOpen(true);
  };

  // Merge persisted real-time events with any in-progress draft when the modal is open
  // so calendar boxes update instantaneously while typing or editing.
  const displayEvents = useMemo(() => {
    const base = editing ? store.events.filter((e) => e.id !== editing.id) : store.events;
    if (addModalOpen && date) {
      const previewScheme = category === 'Youth' || category === 'Outreach' ? 'gold' : 'purple';
      const draft: ChurchEvent = {
        id: editing?.id ?? '__live_draft__',
        title: title.trim() || 'New Event',
        description: description.trim(),
        date,
        startTime: startTime.trim() || '9:00 AM',
        endTime: endTime.trim() || '11:00 AM',
        location: location.trim() || 'Main Sanctuary',
        category,
        status: editing?.status ?? 'Scheduled',
        isRecurring,
        recurrenceRule: isRecurring ? recurrenceRule : undefined,
        colorScheme: previewScheme,
        attendeesCount: editing?.attendeesCount ?? 0,
        createdAt: editing?.createdAt ?? new Date().toISOString(),
      };
      return [...base, draft];
    }
    return base;
  }, [store.events, addModalOpen, editing, title, description, date, startTime, endTime, location, category, isRecurring, recurrenceRule]);

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(cursorDate);

  const monthDays = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const total = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= total; d++) {
      cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    return cells;
  }, [year, month]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(start);
      dt.setDate(start.getDate() + i);
      return dt.toISOString().slice(0, 10);
    });
  }, [cursorDate]);

  const cursorIso = cursorDate.toISOString().slice(0, 10);

  const shiftCursor = (delta: number) => {
    const next = new Date(cursorDate);
    if (view === 'monthly') next.setMonth(next.getMonth() + delta);
    else if (view === 'weekly') next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setCursorDate(next);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Events &amp; Calendar</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            Schedule services, conferences, outreach, and recurring church gatherings.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#E8BD43]" /> Add Event
        </button>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftCursor(-1)}
            aria-label="Previous period"
            className="w-9 h-9 rounded-xl border border-[#E8E4ED] flex items-center justify-center hover:bg-[#F7F5FA]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-display text-base font-bold text-[#35145E] min-w-[160px] text-center">
            {view === 'daily' ? cursorIso : monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftCursor(1)}
            aria-label="Next period"
            className="w-9 h-9 rounded-xl border border-[#E8E4ED] flex items-center justify-center hover:bg-[#F7F5FA]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED]">
          {(['monthly', 'weekly', 'daily', 'list'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                view === mode ? 'bg-white text-[#35145E] shadow-sm' : 'text-[#777381] hover:text-[#35145E]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar Views */}
      {view === 'monthly' && (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#E8E4ED] bg-[#FDFCFE] text-center text-[11px] font-bold text-[#777381] py-2.5 uppercase">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#E8E4ED]">
            {monthDays.map((iso, i) => {
              const dayEvents = iso ? displayEvents.filter((e) => e.date === iso) : [];
              const isToday = iso === new Date().toISOString().slice(0, 10);
              const primaryEvent = dayEvents[0];
              const hasEvents = dayEvents.length > 0;
              const isGoldBox = primaryEvent?.colorScheme === 'gold';

              return (
                <div
                  key={i}
                  onClick={() => {
                    if (iso && !hasEvents) openNewForDate(iso);
                  }}
                  className={`min-h-[126px] flex flex-col transition-colors ${
                    !iso
                      ? 'bg-[#F7F5FA]/50 p-1.5'
                      : hasEvents
                        ? isGoldBox
                          ? 'bg-[#D9A91F] text-[#291047]'
                          : 'bg-[#35145E] text-white'
                        : 'bg-white hover:bg-[#F7F5FA] p-1.5 cursor-pointer'
                  } ${isToday && hasEvents ? 'ring-2 ring-inset ring-[#E8BD43]' : ''}`}
                >
                  {iso && (
                    <>
                      <div className={`flex items-center justify-between ${hasEvents ? 'px-2 pt-2 pb-1' : 'mb-1'}`}>
                        <div
                          className={`text-xs font-extrabold w-6 h-6 rounded-full flex items-center justify-center tabular-nums ${
                            hasEvents
                              ? isGoldBox
                                ? 'bg-[#291047] text-[#E8BD43]'
                                : 'bg-[#E8BD43] text-[#291047]'
                              : isToday
                                ? 'bg-[#35145E] text-[#E8BD43]'
                                : 'text-[#292333]'
                          }`}
                        >
                          {Number(iso.slice(8))}
                        </div>
                        {hasEvents && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openNewForDate(iso);
                            }}
                            aria-label={`Add event on ${iso}`}
                            className={`w-5 h-5 rounded-full flex items-center justify-center font-bold transition-colors ${
                              isGoldBox
                                ? 'bg-[#291047]/15 hover:bg-[#291047]/25 text-[#291047]'
                                : 'bg-white/15 hover:bg-white/25 text-white'
                            }`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      {hasEvents && (
                        <div className="flex-1 flex flex-col divide-y divide-current/15">
                          {dayEvents.map((ev) => {
                            const evGold = ev.colorScheme === 'gold';
                            const isDraft = ev.id === '__live_draft__';
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isDraft) openEdit(ev);
                                }}
                                className={`flex-1 w-full text-left px-2 py-1.5 transition-colors flex flex-col justify-center gap-0.5 whitespace-normal break-words ${
                                  evGold
                                    ? 'bg-[#D9A91F] hover:bg-[#E8BD43] text-[#291047]'
                                    : 'bg-[#35145E] hover:bg-[#4D2380] text-white'
                                } ${isDraft ? 'opacity-95 ring-1 ring-inset ring-white/50' : ''}`}
                              >
                                <div className="text-[11px] font-extrabold uppercase tracking-wide opacity-90">
                                  {ev.category}
                                  {ev.isRecurring ? ` · ${ev.recurrenceRule ?? 'Recurring'}` : ''}
                                </div>
                                <div className="text-[12px] font-extrabold leading-tight">
                                  {ev.title}
                                </div>
                                <div className="text-[11px] font-bold leading-snug inline-flex items-center gap-1 opacity-95">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>{ev.startTime} - {ev.endTime}</span>
                                </div>
                                <div className="text-[10.5px] font-bold leading-snug inline-flex items-center gap-1 opacity-90">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span>{ev.location}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'weekly' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((iso) => {
            const list = displayEvents.filter((e) => e.date === iso);
            const { day, month: m } = formatEventDateParts(iso);
            const primary = list[0];
            const hasEvents = list.length > 0;
            const isGoldBox = primary?.colorScheme === 'gold';

            return (
              <div
                key={iso}
                onClick={() => {
                  if (!hasEvents) openNewForDate(iso);
                }}
                className={`rounded-2xl border overflow-hidden min-h-[190px] flex flex-col transition-colors ${
                  hasEvents
                    ? isGoldBox
                      ? 'bg-[#D9A91F] border-[#B88C12] text-[#291047]'
                      : 'bg-[#35145E] border-[#291047] text-white'
                    : 'bg-white border-[#E8E4ED] hover:bg-[#F7F5FA] p-3 cursor-pointer'
                }`}
              >
                <div className={`flex items-center justify-between ${hasEvents ? 'px-3 pt-3 pb-1.5 border-b border-current/15' : 'mb-2'}`}>
                  <span className={`text-xs font-extrabold ${hasEvents ? '' : 'text-[#35145E]'}`}>
                    {m} {day}
                  </span>
                  {hasEvents && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openNewForDate(iso);
                      }}
                      aria-label={`Add event on ${iso}`}
                      className={`w-5 h-5 rounded-full flex items-center justify-center ${
                        isGoldBox ? 'bg-[#291047]/15 text-[#291047]' : 'bg-white/15 text-white'
                      }`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {!hasEvents ? (
                  <p className="text-[11px] font-medium text-[#777381]">No events</p>
                ) : (
                  <div className="flex-1 flex flex-col divide-y divide-current/15">
                    {list.map((ev) => {
                      const evGold = ev.colorScheme === 'gold';
                      const isDraft = ev.id === '__live_draft__';
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isDraft) openEdit(ev);
                          }}
                          className={`flex-1 w-full text-left p-3 flex flex-col justify-center gap-1 whitespace-normal break-words transition-colors ${
                            evGold
                              ? 'bg-[#D9A91F] hover:bg-[#E8BD43] text-[#291047]'
                              : 'bg-[#35145E] hover:bg-[#4D2380] text-white'
                          }`}
                        >
                          <div className="text-[10.5px] font-extrabold uppercase tracking-wide opacity-90">
                            {ev.category}
                          </div>
                          <div className="text-sm font-extrabold leading-tight">{ev.title}</div>
                          {ev.description && (
                            <div className="text-[11px] font-bold opacity-90 leading-snug">{ev.description}</div>
                          )}
                          <div className="text-[11px] font-bold inline-flex items-center gap-1 opacity-95 mt-0.5">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{ev.startTime} - {ev.endTime}</span>
                          </div>
                          <div className="text-[11px] font-bold inline-flex items-center gap-1 opacity-90">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{ev.location}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {(view === 'daily' || view === 'list') && (
        <div className="space-y-3">
          {store.events
            .filter((e) => (view === 'daily' ? e.date === cursorIso : true))
            .map((evt, idx) => {
              const { day, month: m } = formatEventDateParts(evt.date);
              const isGold = idx % 2 === 1;
              return (
                <div key={evt.id} className="bg-white rounded-2xl border border-[#E8E4ED] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 ${isGold ? 'bg-[#E2B42D] text-[#291047]' : 'bg-[#4D2380] text-white'}`}>
                    <span className="font-display text-xl font-bold leading-none tabular-nums">{day}</span>
                    <span className="text-[10px] font-bold mt-0.5">{m}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#35145E]">{evt.title}</h3>
                      <span className="text-xs font-semibold text-[#D9A91F]">· {evt.category}</span>
                      {evt.isRecurring && (
                        <span className="inline-flex items-center gap-1 text-xs text-[#4D2380]">
                          <Repeat className="w-3 h-3" /> {evt.recurrenceRule}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#777381] mt-1">{evt.description}</p>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#292333] mt-2">
                      <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-[#4D2380]" /> {evt.startTime} - {evt.endTime}</span>
                      <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-[#D9A91F]" /> {evt.location}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => openEdit(evt)} aria-label={`Edit ${evt.title}`} className="p-2 rounded-xl border border-[#E8E4ED] text-[#4D2380] hover:bg-[#F7F5FA]"><Edit3 className="w-4 h-4" /></button>
                    <button type="button" onClick={() => onDelete(evt.id)} aria-label={`Delete ${evt.title}`} className="p-2 rounded-xl border border-[#E8E4ED] text-[#9B2C3B] hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              );
            })}
          {view === 'daily' && store.events.filter((e) => e.date === cursorIso).length === 0 && (
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
              No events scheduled on {cursorIso}.
            </div>
          )}
          {view === 'list' && store.events.length === 0 && (
            <div className="bg-white rounded-2xl border border-[#E8E4ED] p-10 text-center text-sm text-[#777381]">
              No events scheduled yet. Click &ldquo;Add Event&rdquo; to create your first event.
            </div>
          )}
        </div>
      )}

      {/* Event Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => { setEditing(null); onSetAddModalOpen(false); }}
        title={editing ? 'Edit Church Event' : 'Create Church Event'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="evt-title" className="block text-xs font-semibold text-[#292333] mb-1">Event Title *</label>
            <input id="evt-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" placeholder="e.g. Friday Prayer Night" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="evt-date" className="block text-xs font-semibold text-[#292333] mb-1">Date *</label>
              <input id="evt-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label htmlFor="evt-cat" className="block text-xs font-semibold text-[#292333] mb-1">Category</label>
              <select id="evt-cat" value={category} onChange={(e) => setCategory(e.target.value as EventCategory)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-sm">
                {['Weekly', 'Youth', 'Outreach', 'Prayer', 'Bible Study', 'Conference', 'Ministry'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="evt-start" className="block text-xs font-semibold text-[#292333] mb-1">Start Time</label>
              <input id="evt-start" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
            <div>
              <label htmlFor="evt-end" className="block text-xs font-semibold text-[#292333] mb-1">End Time</label>
              <input id="evt-end" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="evt-loc" className="block text-xs font-semibold text-[#292333] mb-1">Location *</label>
            <input id="evt-loc" required value={location} onChange={(e) => setLocation(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div>
            <label htmlFor="evt-desc" className="block text-xs font-semibold text-[#292333] mb-1">Description</label>
            <textarea id="evt-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full p-3 rounded-xl border border-[#E8E4ED] text-sm" />
          </div>
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#292333] cursor-pointer">
              <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} className="w-4 h-4 accent-[#35145E]" />
              Recurring Event
            </label>
            {isRecurring && (
              <select value={recurrenceRule} onChange={(e) => setRecurrenceRule(e.target.value as 'Weekly' | 'Biweekly' | 'Monthly')} className="h-9 px-3 rounded-xl border border-[#E8E4ED] text-xs bg-white">
                <option value="Weekly">Weekly</option>
                <option value="Biweekly">Biweekly</option>
                <option value="Monthly">Monthly</option>
              </select>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4ED]">
            <button type="button" onClick={() => { setEditing(null); onSetAddModalOpen(false); }} className="h-10 px-4 rounded-xl border border-[#E8E4ED] text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold">
              {saving && <Loader2 className="w-4 h-4 animate-spin text-[#E8BD43]" />}
              <span>{saving ? (editing ? 'Updating...' : 'Scheduling...') : editing ? 'Save Changes' : 'Schedule Event'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
