import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  HandHeart,
  Heart,
  Search,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { GraceHubStore, Member, NavSection } from '../../types/gracehub';
import { formatGHS } from '../../utils/analytics';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  store: GraceHubStore;
  onNavigate: (section: NavSection) => void;
  onSelectMember: (member: Member) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  store,
  onNavigate,
  onSelectMember,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!q) {
      return {
        members: store.members.slice(0, 3),
        events: store.events.slice(0, 2),
        donations: store.donations.slice(0, 2),
        ministries: store.ministries.slice(0, 2),
        sermons: store.sermons.slice(0, 2),
        prayers: store.prayerRequests.filter((p) => !p.isConfidential).slice(0, 2),
      };
    }
    return {
      members: store.members.filter((m) =>
        `${m.firstName} ${m.lastName} ${m.email} ${m.ministry} ${m.branch}`.toLowerCase().includes(q),
      ).slice(0, 5),
      events: store.events.filter((e) =>
        `${e.title} ${e.location} ${e.category}`.toLowerCase().includes(q),
      ).slice(0, 4),
      donations: store.donations.filter((d) =>
        `${d.donorName} ${d.category} ${d.paymentMethod} ${d.referenceNo}`.toLowerCase().includes(q),
      ).slice(0, 4),
      ministries: store.ministries.filter((m) =>
        `${m.name} ${m.leaderName} ${m.description}`.toLowerCase().includes(q),
      ).slice(0, 4),
      sermons: store.sermons.filter((s) =>
        `${s.title} ${s.preacher} ${s.bibleReference}`.toLowerCase().includes(q),
      ).slice(0, 4),
      prayers: store.prayerRequests.filter((p) =>
        `${p.requesterName} ${p.title} ${p.category}`.toLowerCase().includes(q),
      ).slice(0, 4),
    };
  }, [q, store]);

  if (!open) return null;

  const totalCount =
    results.members.length +
    results.events.length +
    results.donations.length +
    results.ministries.length +
    results.sermons.length +
    results.prayers.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#291047]/45 backdrop-blur-[2px] flex items-start justify-center pt-16 sm:pt-24 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-[#E8E4ED] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E8E4ED]">
          <Search className="w-5 h-5 text-[#4D2380] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members, donations, events, ministries, sermons, prayer requests..."
            className="flex-1 text-sm text-[#292333] placeholder:text-[#777381] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-[#777381] hover:bg-[#F7F5FA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-3 space-y-4">
          {totalCount === 0 && (
            <div className="py-10 text-center text-sm text-[#777381]">
              No matching records found for “{query}”.
            </div>
          )}

          {results.members.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#4D2380]" /> Members
              </div>
              {results.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onSelectMember(m);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{m.firstName} {m.lastName}</div>
                    <div className="text-xs text-[#777381]">{m.ministry} · {m.branch}</div>
                  </div>
                  <span className="text-xs font-medium text-[#4D2380]">Profile →</span>
                </button>
              ))}
            </div>
          )}

          {results.donations.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-[#4D2380]" /> Donations
              </div>
              {results.donations.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    onNavigate('donations');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{d.donorName}</div>
                    <div className="text-xs text-[#777381]">{d.category} · {d.referenceNo}</div>
                  </div>
                  <span className="text-xs font-bold text-[#35145E] tabular-nums">{formatGHS(d.amount)}</span>
                </button>
              ))}
            </div>
          )}

          {results.events.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-[#D9A91F]" /> Events
              </div>
              {results.events.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => {
                    onNavigate('events');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{e.title}</div>
                    <div className="text-xs text-[#777381]">{e.date} · {e.location}</div>
                  </div>
                  <span className="text-xs text-[#D9A91F] font-semibold">{e.category}</span>
                </button>
              ))}
            </div>
          )}

          {results.ministries.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <UsersRound className="w-3.5 h-3.5 text-[#4D2380]" /> Ministries
              </div>
              {results.ministries.map((min) => (
                <button
                  key={min.id}
                  type="button"
                  onClick={() => {
                    onNavigate('ministries');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{min.name}</div>
                    <div className="text-xs text-[#777381]">Leader: {min.leaderName}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.sermons.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#4D2380]" /> Sermons
              </div>
              {results.sermons.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onNavigate('sermons');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{s.title}</div>
                    <div className="text-xs text-[#777381]">{s.bibleReference} · {s.preacher}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results.prayers.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold tracking-wider text-[#777381] uppercase flex items-center gap-1.5">
                <HandHeart className="w-3.5 h-3.5 text-[#D9A91F]" /> Prayer Requests
              </div>
              {results.prayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onNavigate('prayer-requests');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F7F5FA] text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#292333]">{p.title}</div>
                    <div className="text-xs text-[#777381]">{p.requesterName} · {p.status}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
