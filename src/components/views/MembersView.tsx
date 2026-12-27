import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { GraceHubStore, Member, MemberStatus } from '../../types/gracehub';
import { getMinistryOptions } from '../../data/ministries';
import { exportToCSV, formatGHS, parseMembersCSV } from '../../utils/analytics';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';

interface MembersViewProps {
  store: GraceHubStore;
  selectedMember: Member | null;
  onSelectMember: (m: Member | null) => void;
  onOpenAdd: () => void;
  onOpenEdit: (m: Member) => void;
  onUpdateStatus: (id: string, status: MemberStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onImportCSV: (rows: Partial<Member>[]) => Promise<number>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function MembersView({
  store,
  selectedMember,
  onSelectMember,
  onOpenAdd,
  onOpenEdit,
  onUpdateStatus,
  onDelete,
  onImportCSV,
  onNotify,
}: MembersViewProps) {
  const [search, setSearch] = useState('');
  const [ministryFilter, setMinistryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active_All');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const ministries = useMemo(() => getMinistryOptions(store.ministries), [store.ministries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.members.filter((m) => {
      if (statusFilter === 'Active_All' && m.status === 'Archived') return false;
      if (statusFilter !== 'Active_All' && statusFilter !== 'All' && m.status !== statusFilter) return false;
      if (ministryFilter !== 'All' && m.ministry !== ministryFilter) return false;
      if (q && !`${m.firstName} ${m.lastName} ${m.email} ${m.phone} ${m.ministry} ${m.branch}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [store.members, search, ministryFilter, statusFilter]);

  const handleExport = () => {
    exportToCSV(
      `nazareth-members-${new Date().toISOString().slice(0, 10)}.csv`,
      ['First Name', 'Last Name', 'Gender', 'Phone', 'Email', 'Ministry', 'Branch', 'Status', 'Date Joined'],
      filtered.map((m) => [m.firstName, m.lastName, m.gender, m.phone, m.email, m.ministry, m.branch, m.status, m.dateJoined]),
    );
    onNotify(`Exported ${filtered.length} member records to CSV.`, 'success');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const { valid, errors } = parseMembersCSV(text);
      setImportErrors(errors);
      if (valid.length > 0) {
        const count = await onImportCSV(valid);
        onNotify(`Imported ${count} validated member(s).`, 'success');
      } else {
        onNotify('No valid member rows found in CSV.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to upload CSV.', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const memberDonations = selectedMember
    ? store.donations.filter(
        (d) =>
          d.memberId === selectedMember.id ||
          d.donorName.toLowerCase() === `${selectedMember.firstName} ${selectedMember.lastName}`.toLowerCase(),
      )
    : [];

  const memberAttendance = selectedMember
    ? store.attendance.filter(
        (a) => a.presentMemberIds.includes(selectedMember.id) || a.absentMemberIds.includes(selectedMember.id),
      )
    : [];

  const memberPrayers = selectedMember
    ? store.prayerRequests.filter(
        (p) =>
          p.memberId === selectedMember.id ||
          p.requesterName.toLowerCase() === `${selectedMember.firstName} ${selectedMember.lastName}`.toLowerCase(),
      )
    : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#35145E]">Members Management</h1>
          <p className="text-sm text-[#777381] mt-0.5">
            {filtered.length} shown · {store.members.filter((m) => m.status !== 'Archived').length} active registered members
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input ref={fileRef} type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#292333] hover:bg-[#F7F5FA] disabled:opacity-60"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 text-[#4D2380] animate-spin" />
            ) : (
              <Upload className="w-4 h-4 text-[#4D2380]" />
            )}
            <span>{importing ? 'Uploading...' : 'Import CSV'}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white border border-[#E8E4ED] text-[13px] font-semibold text-[#292333] hover:bg-[#F7F5FA]"
          >
            <Download className="w-4 h-4 text-[#4D2380]" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdd}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-[13px] font-semibold"
          >
            <Plus className="w-4 h-4 text-[#E8BD43]" />
            <span>Add Member</span>
          </button>
        </div>
      </div>

      {importErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <div className="font-bold mb-1">CSV Validation Warnings:</div>
          <ul className="list-disc pl-5 space-y-0.5">
            {importErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E4ED] p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, email, ministry..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/20"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by ministry"
            value={ministryFilter}
            onChange={(e) => setMinistryFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-[13px]"
          >
            <option value="All">All Ministries</option>
            {ministries.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[#E8E4ED] bg-white text-[13px]"
          >
            <option value="Active_All">All Non-Archived</option>
            <option value="Active">Active</option>
            <option value="New">New</option>
            <option value="Inactive">Inactive</option>
            <option value="Transferred">Transferred</option>
            <option value="Archived">Archived</option>
            <option value="All">Include Archived</option>
          </select>
          <div className="flex items-center p-1 rounded-xl bg-[#F7F5FA] border border-[#E8E4ED]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-lg ${viewMode === 'table' ? 'bg-white text-[#35145E] shadow-sm' : 'text-[#777381]'}`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Card view"
              className={`p-1.5 rounded-lg ${viewMode === 'cards' ? 'bg-white text-[#35145E] shadow-sm' : 'text-[#777381]'}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] p-12 text-center">
          <p className="text-sm font-medium text-[#292333]">No members match your current filters.</p>
          <button
            type="button"
            onClick={onOpenAdd}
            className="mt-4 inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#35145E] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4 text-[#E8BD43]" /> Add First Member
          </button>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m, idx) => (
            <div
              key={m.id}
              onClick={() => onSelectMember(m)}
              className="bg-white rounded-2xl border border-[#E8E4ED] p-5 flex flex-col items-center text-center cursor-pointer hover:border-[#4D2380]/40 transition-all"
            >
              <Avatar src={m.avatarUrl} name={`${m.firstName} ${m.lastName}`} sizeClass="w-16 h-16" textSizeClass="text-lg" tone={idx % 2 === 1 ? 'gold' : 'purple'} />
              <h3 className="mt-3 text-sm font-bold text-[#292333]">{m.firstName} {m.lastName}</h3>
              <p className="text-xs font-semibold text-[#4D2380] mt-0.5">{m.ministry}</p>
              <div className="mt-2 text-xs text-[#777381] space-y-1">
                <div className="flex items-center justify-center gap-1"><MapPin className="w-3 h-3" /> {m.branch}</div>
                <div>Joined {m.dateJoined} · <span className="font-semibold text-[#26A269]">{m.status}</span></div>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <a href={`tel:${m.phone}`} onClick={(e) => e.stopPropagation()} className="p-2 rounded-full bg-[#F7F5FA] text-[#4D2380] hover:bg-[#4D2380] hover:text-white"><Phone className="w-3.5 h-3.5" /></a>
                <a href={`mailto:${m.email}`} onClick={(e) => e.stopPropagation()} className="p-2 rounded-full bg-[#F7F5FA] text-[#4D2380] hover:bg-[#4D2380] hover:text-white"><Mail className="w-3.5 h-3.5" /></a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E4ED] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E4ED] bg-[#FDFCFE] text-[11.5px] font-bold text-[#777381] uppercase tracking-wider">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Ministry</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4ED] text-[13px]">
                {filtered.map((m, idx) => (
                  <tr
                    key={m.id}
                    onClick={() => onSelectMember(m)}
                    className="hover:bg-[#F7F5FA]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <Avatar src={m.avatarUrl} name={`${m.firstName} ${m.lastName}`} sizeClass="w-9 h-9" tone={idx % 2 === 1 ? 'gold' : 'purple'} />
                        <div className="min-w-0">
                          <div className="font-bold text-[#292333] truncate">{m.firstName} {m.lastName}</div>
                          <div className="text-xs text-[#777381] truncate">{m.occupation || m.gender}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#4D2380] font-medium whitespace-nowrap">{m.ministry}</td>
                    <td className="py-3 px-4 text-[#292333] whitespace-nowrap">{m.branch}</td>
                    <td className="py-3 px-4 text-xs text-[#777381] whitespace-nowrap">
                      <div>{m.phone}</div>
                      <div className="truncate max-w-[180px]">{m.email || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#777381] tabular-nums whitespace-nowrap">{m.dateJoined}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${m.status === 'Active' ? 'text-[#26A269]' : m.status === 'Archived' ? 'text-[#777381]' : 'text-[#D9A91F]'}`}>
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenEdit(m)}
                          aria-label={`Edit ${m.firstName} ${m.lastName}`}
                          className="p-1.5 rounded-lg text-[#4D2380] hover:bg-[#EFEBF6]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(m.id, m.status === 'Archived' ? 'Active' : 'Archived')}
                          aria-label={`Archive ${m.firstName} ${m.lastName}`}
                          className="p-1.5 rounded-lg text-[#777381] hover:bg-[#EFEBF6]"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(m.id)}
                          aria-label={`Delete ${m.firstName} ${m.lastName}`}
                          className="p-1.5 rounded-lg text-[#9B2C3B] hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Member Profile Modal */}
      <Modal
        open={Boolean(selectedMember)}
        onClose={() => onSelectMember(null)}
        title={selectedMember ? `${selectedMember.firstName} ${selectedMember.lastName}` : 'Member Profile'}
        subtitle={selectedMember ? `${selectedMember.ministry} · ${selectedMember.branch}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {selectedMember && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#E8E4ED]">
              <Avatar
                src={selectedMember.avatarUrl}
                name={`${selectedMember.firstName} ${selectedMember.lastName}`}
                sizeClass="w-20 h-20"
                textSizeClass="text-xl"
                tone="purple"
              />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-bold text-[#35145E]">{selectedMember.firstName} {selectedMember.lastName}</h3>
                  <span className="text-xs font-bold text-[#26A269]">· {selectedMember.status}</span>
                </div>
                <p className="text-sm text-[#777381] mt-1">{selectedMember.occupation || 'Congregation Member'} · Joined {selectedMember.dateJoined}</p>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#292333]">
                  <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-[#4D2380]" /> {selectedMember.phone}</span>
                  {selectedMember.email && <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-[#4D2380]" /> {selectedMember.email}</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = selectedMember;
                  onSelectMember(null);
                  onOpenEdit(target);
                }}
                className="h-9 px-4 rounded-xl bg-[#35145E] text-white text-xs font-semibold hover:bg-[#4D2380] shrink-0"
              >
                Edit Profile
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div><span className="text-xs text-[#777381] block">Address</span><span className="font-medium text-[#292333]">{selectedMember.address || 'Not recorded'}</span></div>
              <div><span className="text-xs text-[#777381] block">Emergency Contact</span><span className="font-medium text-[#292333]">{selectedMember.emergencyContact || 'Not recorded'}</span></div>
              <div><span className="text-xs text-[#777381] block">Gender / Date of Birth</span><span className="font-medium text-[#292333]">{selectedMember.gender}{selectedMember.dateOfBirth ? ` · ${selectedMember.dateOfBirth}` : ''}</span></div>
              <div><span className="text-xs text-[#777381] block">Pastoral Notes</span><span className="font-medium text-[#292333]">{selectedMember.notes || 'None'}</span></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[#E8E4ED]">
              <div>
                <h4 className="text-sm font-bold text-[#35145E] mb-2">Donation History ({memberDonations.length})</h4>
                {memberDonations.length === 0 ? (
                  <p className="text-xs text-[#777381]">No recorded contributions yet.</p>
                ) : (
                  <div className="space-y-2">
                    {memberDonations.slice(0, 5).map((d) => (
                      <div key={d.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[#E8E4ED]/60">
                        <span>{d.category} · {d.date}</span>
                        <span className="font-bold text-[#35145E] tabular-nums">{formatGHS(d.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#35145E] mb-2">Attendance &amp; Prayer ({memberAttendance.length}/{memberPrayers.length})</h4>
                <div className="space-y-2">
                  {memberAttendance.slice(0, 3).map((a) => {
                    const isPresent = a.presentMemberIds.includes(selectedMember.id);
                    return (
                      <div key={a.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[#E8E4ED]/60">
                        <span>{a.serviceName} · {a.date}</span>
                        <span className={`font-semibold ${isPresent ? 'text-[#26A269]' : 'text-[#9B2C3B]'}`}>
                          {isPresent ? 'Present' : 'Absent'}
                        </span>
                      </div>
                    );
                  })}
                  {memberPrayers.slice(0, 2).map((p) => (
                    <div key={p.id} className="text-xs py-1.5 text-[#777381]">
                      Prayer: <span className="text-[#292333] font-medium">{p.title}</span> ({p.status})
                    </div>
                  ))}
                  {memberAttendance.length === 0 && memberPrayers.length === 0 && (
                    <p className="text-xs text-[#777381]">No attendance or prayer records yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
