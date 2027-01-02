import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import type {
  IntelligenceAnalysisSnapshot,
  IntelligenceDomain,
  IntelligenceHistoryEntry,
  IntelligenceReviewStatus,
  IntelligenceSeverity,
} from '../../types/intelligence';
import { intelligenceApi } from '../../lib/intelligenceApi';
import { IntelligenceCard } from './IntelligenceCard';
import { HighlightedSummaryText } from './HighlightedSummaryText';
import { IntelligenceForecastChart } from './IntelligenceForecastChart';

type CentreTab = 'insights' | 'alerts' | 'forecasts' | 'history';

interface IntelligenceCentreViewProps {
  domain: IntelligenceDomain;
  snapshot: IntelligenceAnalysisSnapshot | null;
  loading: boolean;
  refreshing: boolean;
  isDark?: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (section: string) => void;
  onAcknowledge: (insightKey: string, status: IntelligenceReviewStatus) => Promise<void>;
  onOpenSidePanel: () => void;
}

export function IntelligenceCentreView({
  domain,
  snapshot,
  loading,
  refreshing,
  isDark = false,
  onRefresh,
  onNavigate,
  onAcknowledge,
  onOpenSidePanel,
}: IntelligenceCentreViewProps) {
  const [tab, setTab] = useState<CentreTab>('insights');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<IntelligenceSeverity | 'All'>('All');
  const [history, setHistory] = useState<IntelligenceHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (tab !== 'history') return;
    let active = true;
    setHistoryLoading(true);
    intelligenceApi
      .getHistory(domain)
      .then((res) => {
        if (active) setHistory(res.entries);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, domain, snapshot?.generatedAt]);

  const filteredInsights = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (snapshot?.insights ?? []).filter((ins) => {
      if (severityFilter !== 'All' && ins.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        ins.title.toLowerCase().includes(q) ||
        ins.description.toLowerCase().includes(q) ||
        ins.category.toLowerCase().includes(q)
      );
    });
  }, [snapshot, search, severityFilter]);

  const alerts = useMemo(
    () =>
      (snapshot?.insights ?? []).filter(
        (i) =>
          i.severity === 'Attention Required' ||
          i.severity === 'Warning' ||
          i.severity === 'Critical',
      ),
    [snapshot],
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#013C12] to-[#024D18] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-white/10 border border-[#12C80D]/40 flex items-center justify-center shrink-0">
            <Brain className="w-6 h-6 text-[#12C80D]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              {domain === 'finance' ? 'Financial Intelligence Centre' : 'Church Intelligence Centre'}
            </h1>
            <p className="text-xs sm:text-[13px] text-[#DCEFE0] mt-1">
              {snapshot?.scopeLabel || (domain === 'finance' ? 'Verified GHS accounting & stewardship insights' : 'Verified church administration & ministry insights')}
            </p>
            {snapshot && (
              <div className="mt-2 inline-flex items-center gap-2 text-[11px] text-[#B9F5B7]">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  Last analysed: {new Date(snapshot.generatedAt).toLocaleString()} · Reporting Period: {snapshot.reportingPeriod}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSidePanel}
            className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Ask AI Panel
          </button>
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing || loading}
            className="h-10 px-4 rounded-xl bg-[#12C80D] hover:bg-[#10B30B] text-[#01240B] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Analysing...' : 'Run Fresh Analysis'}</span>
          </button>
        </div>
      </div>

      {/* Executive Summary Card */}
      {snapshot && (
        <div className="rounded-2xl border border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#024D18] dark:text-[#12C80D] mb-1">
            Latest Intelligence Briefing
          </div>
          <p className="text-[14.5px] font-medium text-[#1D3525] dark:text-[#EAF6EC] leading-relaxed">
            <HighlightedSummaryText text={snapshot.summary} />
          </p>
          {snapshot.providerNotice && (
            <p className="text-[11.5px] text-[#4B6352] dark:text-[#9CBBA3] mt-2">
              {snapshot.providerNotice}
            </p>
          )}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        {([
          { id: 'insights', label: 'Briefing & Insights', count: snapshot?.insights.length ?? 0 },
          { id: 'alerts', label: 'Alerts', count: snapshot?.openAlertsCount ?? 0 },
          { id: 'forecasts', label: 'Forecasts', count: snapshot?.forecasts.length ?? 0 },
          { id: 'history', label: 'History & Audit' },
        ] as Array<{ id: CentreTab; label: string; count?: number }>).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#024D18] dark:bg-[#12C80D] text-white dark:text-[#01240B]'
                  : 'bg-white dark:bg-[#13251A] text-[#013C12] dark:text-[#B9D6C0] border border-[#D4E4D7] dark:border-[#24432C] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524]'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${active ? 'bg-white/20 dark:bg-black/15' : 'bg-[#EEF5EF] dark:bg-[#1B3524]'}`}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: BRIEFING & INSIGHTS */}
      {tab === 'insights' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5B7563] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter insights by title, category, or keyword..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-xs text-[#013C12] dark:text-white focus:outline-none focus:border-[#024D18] dark:focus:border-[#12C80D]"
              />
            </div>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as IntelligenceSeverity | 'All')}
              aria-label="Filter by severity"
              className="h-10 px-3 rounded-xl bg-white dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-xs font-semibold text-[#013C12] dark:text-white focus:outline-none"
            >
              <option value="All">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="Warning">Warning</option>
              <option value="Attention Required">Attention Required</option>
              <option value="Positive">Positive</option>
              <option value="Informational">Informational</option>
            </select>
          </div>

          {filteredInsights.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#12C80D] mx-auto mb-2" />
              <div className="text-sm font-bold text-[#013C12] dark:text-white">No insights match this filter</div>
              <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                Adjust your filter or run a fresh analysis to update findings.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInsights.map((ins) => (
                <IntelligenceCard
                  key={ins.key}
                  insight={ins}
                  onNavigate={onNavigate}
                  onAcknowledge={onAcknowledge}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: ALERTS */}
      {tab === 'alerts' && (
        <div className="space-y-3">
          {alerts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-8 text-center">
              <AlertTriangle className="w-7 h-7 text-[#12C80D] mx-auto mb-2" />
              <div className="text-sm font-bold text-[#013C12] dark:text-white">No Active Risk Alerts</div>
              <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                All monitored thresholds in this scope are currently within normal bounds.
              </p>
            </div>
          ) : (
            alerts.map((ins) => (
              <IntelligenceCard
                key={ins.key}
                insight={ins}
                onNavigate={onNavigate}
                onAcknowledge={onAcknowledge}
              />
            ))
          )}
        </div>
      )}

      {/* TAB: FORECASTS */}
      {tab === 'forecasts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(snapshot?.forecasts ?? []).map((fc) => (
            <IntelligenceForecastChart key={fc.id} forecast={fc} isDark={isDark} />
          ))}
          {(!snapshot || snapshot.forecasts.length === 0) && (
            <div className="lg:col-span-2 rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-8 text-center">
              <TrendingUp className="w-7 h-7 text-[#024D18] dark:text-[#12C80D] mx-auto mb-2" />
              <div className="text-sm font-bold text-[#013C12] dark:text-white">Insufficient Historical Data</div>
              <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                Record at least 3 distinct months of verified data to unlock trend projections.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB: HISTORY & AUDIT */}
      {tab === 'history' && (
        <div className="rounded-2xl border border-[#D4E4D7] dark:border-[#24432C] bg-white dark:bg-[#13251A] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E3EFE5] dark:border-[#24432C] flex items-center gap-2">
            <History className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
            <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
              {domain === 'finance' ? 'Financial Intelligence History & Audit' : 'Church Intelligence History & Audit'}
            </h3>
          </div>
          {historyLoading ? (
            <div className="p-8 text-center text-xs text-[#4B6352] dark:text-[#B9D6C0]">Loading history...</div>
          ) : history.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#4B6352] dark:text-[#B9D6C0]">
              No intelligence activity recorded yet. Run a fresh analysis or ask a question to begin building history.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                    <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                    <th className="py-2.5 px-4 font-semibold">Actor</th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                    <th className="py-2.5 px-4 font-semibold">Detail</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                  {history.map((h) => (
                    <tr key={h.id} className="hover:bg-[#F7FAF7] dark:hover:bg-[#193021]">
                      <td className="py-2.5 px-4 whitespace-nowrap text-[#4B6352] dark:text-[#B9D6C0] tabular-nums">
                        {new Date(h.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[#013C12] dark:text-white">{h.actorName}</div>
                        <div className="text-[10.5px] text-[#4B6352] dark:text-[#98B9A1]">{h.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#024D18] dark:text-[#86EFAC] whitespace-nowrap">
                        {h.action}
                      </td>
                      <td className="py-2.5 px-4 text-[#35523E] dark:text-[#C8DEC9] max-w-md truncate">
                        {h.summary || h.questionSummary || h.pageContext || '—'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-[#013C12] dark:text-white font-medium">
                        {h.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
