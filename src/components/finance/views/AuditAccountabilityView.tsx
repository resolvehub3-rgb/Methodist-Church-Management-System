import { useMemo, useState } from 'react';
import { Eye, Lock, Search, ShieldCheck, X } from 'lucide-react';
import type { FinanceAuditLog, FinanceWorkspaceData } from '../../../types/finance';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  FinanceSectionHeader,
} from '../FinanceUI';

interface AuditAccountabilityViewProps {
  data: FinanceWorkspaceData;
}

export function AuditAccountabilityView({ data }: AuditAccountabilityViewProps) {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('All');
  const [selectedLog, setSelectedLog] = useState<FinanceAuditLog | null>(null);

  const entityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const log of data.auditLogs) if (log.entityType) set.add(log.entityType);
    return Array.from(set).sort();
  }, [data.auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.auditLogs.filter((l) => {
      if (entityFilter !== 'All' && l.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q) ||
        (l.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.auditLogs, search, entityFilter]);

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Audit & Accountability"
        subtitle="Immutable, append-only record of every financial posting, approval, cancellation, reprint, and permission change."
      />

      <FinanceCard className="p-4 flex items-center gap-3 bg-[#F2FAF3] dark:bg-[#13251A]">
        <div className="w-9 h-9 rounded-xl bg-[#D7F3DA] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="text-xs text-[#35523E] dark:text-[#B9D6C0]">
          <strong className="text-[#013C12] dark:text-white">Tamper-Evident Audit Trail:</strong>{' '}
          Audit entries cannot be edited or deleted by any role.
          {data.callerFinanceRole === 'auditor' && ' You are signed in with strict read-only Auditor access.'}
        </div>
      </FinanceCard>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B8572] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, or notes..."
            className={`${financeInputClass} pl-9`}
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className={`${financeInputClass} sm:w-52`}
        >
          <option value="All">All Record Types</option>
          {entityTypes.map((et) => (
            <option key={et} value={et}>{et}</option>
          ))}
        </select>
      </div>

      <FinanceCard className="overflow-hidden">
        {filtered.length === 0 ? (
          <FinanceEmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="No Audit Events Recorded"
            description="Every financial action performed in the Finance Portal will automatically record an immutable entry here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Record Type</th>
                  <th className="py-3 px-4 font-semibold">Notes</th>
                  <th className="py-3 px-4 font-semibold text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                    <td className="py-2.5 px-4 text-[#4B6352] dark:text-[#B9D6C0] tabular-nums whitespace-nowrap">
                      {log.createdAt.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[#013C12] dark:text-white whitespace-nowrap">{log.actorName}</td>
                    <td className="py-2.5 px-4 text-[#35523E] dark:text-[#B9D6C0] whitespace-nowrap">{log.actorRole}</td>
                    <td className="py-2.5 px-4 font-semibold text-[#024D18] dark:text-[#12C80D] whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 text-[#35523E] dark:text-[#B9D6C0] whitespace-nowrap">{log.entityType}</td>
                    <td className="py-2.5 px-4 text-[#4B6352] dark:text-[#8FB498] max-w-[260px] truncate">{log.notes || '—'}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EAF7EC] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] font-semibold hover:opacity-85 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>

      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4">
          <div className="bg-white dark:bg-[#13251A] border border-[#CBE0CF] dark:border-[#24432C] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E3EFE5] dark:border-[#24432C]">
              <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
                Audit Entry Detail — {selectedLog.action}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Close audit detail"
                className="p-1 rounded-lg hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-[#4B6352] dark:text-[#8FB498]">Actor:</span> <strong>{selectedLog.actorName} ({selectedLog.actorRole})</strong></div>
                <div><span className="text-[#4B6352] dark:text-[#8FB498]">Timestamp:</span> <strong className="tabular-nums">{selectedLog.createdAt}</strong></div>
                <div><span className="text-[#4B6352] dark:text-[#8FB498]">Entity:</span> <strong>{selectedLog.entityType} {selectedLog.entityId ? `(${selectedLog.entityId})` : ''}</strong></div>
                <div><span className="text-[#4B6352] dark:text-[#8FB498]">Notes:</span> <strong>{selectedLog.notes || '—'}</strong></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#F5FAF6] dark:bg-[#0D1C12] p-3 border border-[#E3EFE5] dark:border-[#24432C]">
                  <div className="font-bold text-[#013C12] dark:text-white mb-1">Previous State</div>
                  <pre className="text-[11px] overflow-x-auto whitespace-pre-wrap text-[#35523E] dark:text-[#B9D6C0]">
                    {selectedLog.previousState ? JSON.stringify(selectedLog.previousState, null, 2) : 'None'}
                  </pre>
                </div>
                <div className="rounded-xl bg-[#F5FAF6] dark:bg-[#0D1C12] p-3 border border-[#E3EFE5] dark:border-[#24432C]">
                  <div className="font-bold text-[#013C12] dark:text-white mb-1">New State</div>
                  <pre className="text-[11px] overflow-x-auto whitespace-pre-wrap text-[#35523E] dark:text-[#B9D6C0]">
                    {selectedLog.newState ? JSON.stringify(selectedLog.newState, null, 2) : 'None'}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
