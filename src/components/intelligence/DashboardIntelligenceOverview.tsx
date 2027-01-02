import { ArrowRight, Brain, RefreshCw } from 'lucide-react';
import type { IntelligenceAnalysisSnapshot, IntelligenceDomain } from '../../types/intelligence';
import { getSeverityMeta } from './IntelligenceCard';
import { HighlightedSummaryText } from './HighlightedSummaryText';

interface DashboardIntelligenceOverviewProps {
  domain: IntelligenceDomain;
  snapshot: IntelligenceAnalysisSnapshot | null;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpenPanel: () => void;
  onOpenCentre: () => void;
  onNavigate: (section: string) => void;
}

export function DashboardIntelligenceOverview({
  domain,
  snapshot,
  loading,
  refreshing,
  onRefresh,
  onOpenPanel,
  onOpenCentre,
  onNavigate,
}: DashboardIntelligenceOverviewProps) {
  const title = domain === 'finance' ? 'FINANCIAL INTELLIGENCE' : 'CHURCH INTELLIGENCE';
  const topInsights = (snapshot?.insights ?? []).slice(0, 3);
  const alertsCount = snapshot?.openAlertsCount ?? 0;

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] overflow-hidden shadow-[0_2px_10px_rgba(1,60,18,0.04)]"
    >
      <div className="bg-gradient-to-r from-[#013C12] to-[#024D18] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/10 border border-[#12C80D]/40 flex items-center justify-center shrink-0">
            <Brain className="w-4 h-4 text-[#12C80D]" />
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[11.5px] font-extrabold tracking-[0.09em] text-[#B9F5B7]">
              {title}
            </div>
            <div className="text-[11px] text-[#DCEFE0] truncate">
              {snapshot
                ? `Updated ${new Date(snapshot.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${snapshot.reportingPeriod}`
                : loading
                  ? 'Analysing verified records...'
                  : 'Ready to analyse live church records'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {alertsCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[10.5px] font-bold tabular-nums">
              {alertsCount} Alert{alertsCount === 1 ? '' : 's'}
            </span>
          )}
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            aria-label="Refresh intelligence briefing"
            className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={onOpenPanel}
            className="h-8 px-3 rounded-lg bg-[#12C80D] hover:bg-[#10B30B] text-[#01240B] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Open Briefing</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-3">
        <p className="text-[13.5px] font-medium text-[#1D3525] dark:text-[#E7F4E9] leading-relaxed">
          {snapshot?.summary ? (
            <HighlightedSummaryText text={snapshot.summary} />
          ) : loading ? (
            'Gathering authorized metrics and checking for important trends...'
          ) : (
            'No intelligence briefing loaded yet.'
          )}
        </p>

        {topInsights.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {topInsights.map((ins) => {
              const meta = getSeverityMeta(ins.severity);
              const Icon = meta.icon;
              return (
                <button
                  key={ins.key}
                  type="button"
                  onClick={() => (ins.actionTarget ? onNavigate(ins.actionTarget.section) : onOpenPanel())}
                  className={`text-left rounded-xl border ${meta.border} ${meta.bg} p-3 flex items-start gap-2.5 hover:opacity-95 transition-opacity cursor-pointer`}
                >
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBg}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#4B6352] dark:text-[#98B9A1]">
                      {ins.category}
                    </div>
                    <div className="text-[12px] font-bold text-[#013C12] dark:text-white leading-snug mt-0.5 line-clamp-2">
                      {ins.title}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#4B6352] dark:text-[#98B9A1]">
          <span>
            {snapshot?.aiEnhanced
              ? 'Verified database metrics + AI synthesis'
              : 'Verified deterministic database analytics'}
          </span>
          <button
            type="button"
            onClick={onOpenCentre}
            className="font-bold text-[#024D18] dark:text-[#12C80D] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Open Full Intelligence Centre</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    </section>
  );
}
