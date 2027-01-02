import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Leaf,
  Lightbulb,
  Loader2,
  RefreshCw,
  Rocket,
  Send,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  IntelligenceAnalysisSnapshot,
  IntelligenceAskResponse,
  IntelligenceDomain,
  IntelligenceReviewStatus,
} from '../../types/intelligence';
import { getSeverityMeta, IntelligenceCard } from './IntelligenceCard';
import { HighlightedSummaryText } from './HighlightedSummaryText';
import { IntelligenceForecastChart } from './IntelligenceForecastChart';

type PanelTab = 'overview' | 'alerts' | 'analysis' | 'forecasts';

interface IntelligenceSidePanelProps {
  open: boolean;
  onClose: () => void;
  domain: IntelligenceDomain;
  pageContext: string;
  snapshot: IntelligenceAnalysisSnapshot | null;
  loading: boolean;
  refreshing: boolean;
  error?: string;
  isDark?: boolean;
  onRefresh: () => Promise<void>;
  onAsk: (question: string) => Promise<IntelligenceAskResponse>;
  onNavigate: (section: string) => void;
  onOpenCentre: () => void;
  onAcknowledge: (insightKey: string, status: IntelligenceReviewStatus) => Promise<void>;
}

function getSuggestedQuestions(domain: IntelligenceDomain, pageContext: string): string[] {
  if (domain === 'finance') {
    if (pageContext === 'expenses' || pageContext === 'approvals') {
      return [
        'Which departments have highest expenses?',
        'Summarize pending approvals',
        'Flag unusual transactions for review',
        'Which budgets need attention?',
      ];
    }
    if (pageContext === 'budgets' || pageContext === 'funds') {
      return [
        'Which budgets are approaching limits?',
        'What is our restricted fund balance?',
        'Forecast next 3 months',
        'How is our income this month?',
      ];
    }
    return [
      'How is our income this month?',
      'Which budgets need attention?',
      'Flag unusual transactions',
      'Forecast next quarter',
    ];
  }

  if (pageContext === 'members') {
    return [
      'How is our membership growing?',
      'How many profiles need verification?',
      'Compare attendance trends',
      'Which ministries need attention?',
    ];
  }
  if (pageContext === 'attendance') {
    return [
      'Show me church attendance trends',
      'Are any Sunday logs missing?',
      'Forecast next 3 months attendance',
      'Give me a monthly church summary',
    ];
  }
  return [
    'Show me church attendance',
    'Which ministries need attention?',
    'How is our membership growing?',
    'Forecast next quarter',
  ];
}

function formatAnalyzedTime(iso?: string): string {
  if (!iso) return 'Not yet analyzed';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  const isToday = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return isToday ? `Today, ${time}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

export function IntelligenceSidePanel({
  open,
  onClose,
  domain,
  pageContext,
  snapshot,
  loading,
  refreshing,
  error,
  isDark = false,
  onRefresh,
  onAsk,
  onNavigate,
  onOpenCentre,
  onAcknowledge,
}: IntelligenceSidePanelProps) {
  const [tab, setTab] = useState<PanelTab>('overview');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const [qaResults, setQaResults] = useState<Array<{ q: string; res: IntelligenceAskResponse }>>([]);

  const alerts = useMemo(
    () =>
      (snapshot?.insights ?? []).filter(
        (i) =>
          i.reviewStatus !== 'Dismissed' &&
          (i.severity === 'Attention Required' || i.severity === 'Warning' || i.severity === 'Critical'),
      ),
    [snapshot],
  );

  const openAlertsCount = useMemo(
    () => alerts.filter((i) => i.reviewStatus === 'Open').length,
    [alerts],
  );

  const suggested = useMemo(
    () => getSuggestedQuestions(domain, pageContext),
    [domain, pageContext],
  );

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setAskError('');
    try {
      const res = await onAsk(trimmed);
      setQaResults((prev) => [{ q: trimmed, res }, ...prev].slice(0, 6));
      setQuestion('');
      setTab('analysis');
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Unable to answer question right now.');
    } finally {
      setAsking(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end sm:py-5 sm:px-4 md:py-6 md:px-5">
      {/* Subtle Backdrop */}
      <div
        className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right Contextual Slide-Over (Floating panel with top/bottom breathing room on tablet/desktop) */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Nazareth Intelligence Panel"
        className="relative z-10 w-full sm:w-[430px] max-w-full h-full bg-[#F7FAF7] dark:bg-[#09160E] text-[#013C12] dark:text-white shadow-2xl border-l sm:border border-[#CBE0CF] dark:border-[#24432C] sm:rounded-2xl overflow-hidden flex flex-col"
      >
        {/* Deep Forest Green Header */}
        <div className="bg-gradient-to-r from-[#013C12] to-[#024D18] text-white px-5 py-5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#12C80D]/40 flex items-center justify-center shrink-0">
              <Brain className="w-6 h-6 text-[#12C80D]" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="font-display text-[17px] font-extrabold tracking-tight leading-snug truncate">
                Nazareth Intelligence
              </div>
              <div className="text-[11.5px] text-[#C8E4CC] leading-snug truncate">
                {domain === 'finance' ? 'Financial Intelligence Engine' : 'Church Intelligence Engine'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close intelligence panel"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Tabs */}
        <div className="bg-white dark:bg-[#0D1E13] border-b border-[#DCEAE0] dark:border-[#24432C] px-3 flex items-center shrink-0">
          {([
            { id: 'overview', label: 'Overview' },
            { id: 'alerts', label: 'Alerts', count: openAlertsCount },
            { id: 'analysis', label: 'Analysis' },
            { id: 'forecasts', label: 'Forecasts' },
          ] as Array<{ id: PanelTab; label: string; count?: number }>).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex-1 h-11 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[#024D18] dark:text-[#12C80D]'
                    : 'text-[#4B6352] dark:text-[#9CBBA3] hover:text-[#013C12] dark:hover:text-white'
                }`}
              >
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {t.count}
                  </span>
                )}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#12C80D]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Status Strip */}
          <div className="rounded-2xl bg-[#E8F8EA] dark:bg-[#13291A] border border-[#BEE5C3] dark:border-[#24432C] px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#12C80D] text-[#01240B] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-[13px] font-bold text-[#013C12] dark:text-white truncate">
                  {loading ? 'Analysing live records...' : 'Intelligence Ready'}
                </div>
                <div className="text-[11px] text-[#35523E] dark:text-[#B9D6C0] truncate">
                  Last analysed: {formatAnalyzedTime(snapshot?.generatedAt)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing || loading}
              aria-label="Run fresh analysis"
              title="Run fresh analysis"
              className="w-9 h-9 rounded-xl bg-white dark:bg-[#0D1E13] border border-[#C5E0C9] dark:border-[#2A4B33] flex items-center justify-center text-[#024D18] dark:text-[#12C80D] hover:bg-[#EFF8F0] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-[#F3BDBD] dark:border-[#5D292D] bg-[#FFF5F5] dark:bg-[#241618] p-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          {snapshot?.providerNotice && (
            <div className="rounded-xl border border-[#D4E4D7] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-2.5 text-[11px] text-[#4B6352] dark:text-[#B9D6C0] leading-relaxed">
              {snapshot.providerNotice}
            </div>
          )}

          {loading && !snapshot ? (
            <div className="py-16 flex flex-col items-center justify-center text-center text-[#4B6352] dark:text-[#B9D6C0]">
              <Loader2 className="w-7 h-7 animate-spin text-[#024D18] dark:text-[#12C80D] mb-2" />
              <div className="text-xs font-semibold">Gathering verified church data...</div>
            </div>
          ) : (
            <>
              {/* TAB: OVERVIEW */}
              {tab === 'overview' && snapshot && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white dark:bg-[#13251A] border border-[#DCEAE0] dark:border-[#24432C] p-3.5 text-[13px] font-medium leading-relaxed text-[#1D3525] dark:text-[#E1F1E4]">
                    <HighlightedSummaryText text={snapshot.summary} />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="flex items-center gap-2 font-display text-[13.5px] font-bold text-[#013C12] dark:text-white">
                        <Lightbulb className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
                        Key Insights
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenCentre();
                          onClose();
                        }}
                        className="text-[11px] font-bold text-[#024D18] dark:text-[#12C80D] hover:underline cursor-pointer"
                      >
                        Open Centre
                      </button>
                    </div>
                    <div className="space-y-2">
                      {snapshot.insights.slice(0, 4).map((ins) => {
                        const meta = getSeverityMeta(ins.severity);
                        const Icon = meta.icon;
                        return (
                          <button
                            key={ins.key}
                            type="button"
                            onClick={() => setTab(ins.severity === 'Warning' || ins.severity === 'Critical' || ins.severity === 'Attention Required' ? 'alerts' : 'analysis')}
                            className="w-full text-left rounded-xl bg-white dark:bg-[#13251A] border border-[#DCEAE0] dark:border-[#24432C] hover:border-[#12C80D]/60 p-3 flex items-start gap-2.5 transition-colors cursor-pointer"
                          >
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBg}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span className="min-w-0 text-[12.5px] font-medium text-[#013C12] dark:text-[#EAF6EC] leading-snug">
                              {ins.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {snapshot.recommendedActions.length > 0 && (
                    <div>
                      <h3 className="flex items-center gap-2 font-display text-[13.5px] font-bold text-[#013C12] dark:text-white mb-2">
                        <Rocket className="w-4 h-4 text-[#024D18] dark:text-[#12C80D]" />
                        Recommended Actions
                      </h3>
                      <div className="space-y-2">
                        {snapshot.recommendedActions.slice(0, 4).map((act) => (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => {
                              onNavigate(act.actionTarget.section);
                              onClose();
                            }}
                            className="w-full text-left rounded-xl bg-white dark:bg-[#13251A] border border-[#DCEAE0] dark:border-[#24432C] hover:border-[#024D18] dark:hover:border-[#12C80D] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px] font-semibold text-[#013C12] dark:text-white transition-colors cursor-pointer"
                          >
                            <span className="truncate">{act.label}</span>
                            <ArrowRight className="w-4 h-4 text-[#024D18] dark:text-[#12C80D] shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: ALERTS */}
              {tab === 'alerts' && (
                <div className="space-y-3">
                  {alerts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-6 text-center">
                      <CheckCircle2 className="w-7 h-7 text-[#12C80D] mx-auto mb-2" />
                      <div className="text-sm font-bold text-[#013C12] dark:text-white">No Active Alerts</div>
                      <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                        Everything in your authorized {domain} scope currently looks clear.
                      </p>
                    </div>
                  ) : (
                    alerts.map((ins) => (
                      <IntelligenceCard
                        key={ins.key}
                        insight={ins}
                        compact
                        onNavigate={(sec) => {
                          onNavigate(sec);
                          onClose();
                        }}
                        onAcknowledge={onAcknowledge}
                      />
                    ))
                  )}
                </div>
              )}

              {/* TAB: ANALYSIS (Q&A Results + Full Insights) */}
              {tab === 'analysis' && (
                <div className="space-y-3">
                  {qaResults.map((item, idx) => {
                    const meta = getSeverityMeta(item.res.severity);
                    return (
                      <div
                        key={`qa-${idx}-${item.res.timestamp}`}
                        className="rounded-2xl border border-[#CBE0CF] dark:border-[#2A4B33] bg-white dark:bg-[#13251A] p-3.5 space-y-2"
                      >
                        <div className="text-[11px] font-bold text-[#4B6352] dark:text-[#98B9A1]">
                          Question: &ldquo;{item.q}&rdquo;
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${meta.badge}`}>
                            {item.res.summary}
                          </span>
                          <span className="text-[10px] text-[#5B7563] dark:text-[#8FB498]">
                            {item.res.aiEnhanced ? 'AI-Synthesized' : 'Verified DB Summary'}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-[#013C12] dark:text-[#EAF6EC] whitespace-pre-line leading-relaxed">
                          {item.res.answer}
                        </p>
                        {item.res.keyPoints.length > 0 && (
                          <ul className="space-y-1 text-[11.5px] text-[#35523E] dark:text-[#C5DCC9] list-disc pl-4">
                            {item.res.keyPoints.map((kp, ki) => (
                              <li key={ki}>{kp}</li>
                            ))}
                          </ul>
                        )}
                        {item.res.limitations.length > 0 && (
                          <div className="text-[10.5px] text-[#6B7E70] dark:text-[#8FB498] border-t border-[#E6EFE8] dark:border-[#24432C] pt-1.5">
                            <strong>Limitations:</strong> {item.res.limitations.join(' ')}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {(snapshot?.insights ?? []).map((ins) => (
                    <IntelligenceCard
                      key={ins.key}
                      insight={ins}
                      compact
                      onNavigate={(sec) => {
                        onNavigate(sec);
                        onClose();
                      }}
                      onAcknowledge={onAcknowledge}
                    />
                  ))}
                </div>
              )}

              {/* TAB: FORECASTS */}
              {tab === 'forecasts' && (
                <div className="space-y-3">
                  {(snapshot?.forecasts ?? []).map((fc) => (
                    <IntelligenceForecastChart key={fc.id} forecast={fc} isDark={isDark} />
                  ))}
                  {(!snapshot || snapshot.forecasts.length === 0) && (
                    <div className="rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-6 text-center">
                      <TrendingUp className="w-6 h-6 text-[#024D18] dark:text-[#12C80D] mx-auto mb-2" />
                      <div className="text-sm font-bold text-[#013C12] dark:text-white">No Forecasts Yet</div>
                      <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] mt-1">
                        At least 3 months of verified history are required for reliable projections.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Contextual Input Bar */}
        <div className="bg-white dark:bg-[#0D1E13] border-t border-[#DCEAE0] dark:border-[#24432C] px-4 pt-3.5 pb-4 space-y-2.5 shrink-0">
          {askError && (
            <div className="text-[11px] text-[#B91C1C] dark:text-[#FCA5A5] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{askError}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(question);
            }}
            className="flex items-center gap-2 rounded-xl border border-[#CBE0CF] dark:border-[#2A4B33] bg-[#F7FAF7] dark:bg-[#13251A] pl-3 pr-1.5 py-1.5"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask Nazareth AI..."
              disabled={asking}
              className="flex-1 bg-transparent text-[13px] text-[#013C12] dark:text-white placeholder:text-[#5B7563] dark:placeholder:text-[#8FB498] focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              aria-label="Ask Nazareth Intelligence"
              className="w-9 h-9 rounded-lg bg-[#024D18] hover:bg-[#013C12] dark:bg-[#12C80D] dark:hover:bg-[#10B30B] text-white dark:text-[#01240B] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 shrink-0"
            >
              {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>

          <div>
            <div className="text-[11px] font-semibold text-[#4B6352] dark:text-[#98B9A1] mb-1.5">
              Try asking:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggested.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={asking}
                  onClick={() => void submitQuestion(s)}
                  className="px-2.5 py-1 rounded-full bg-[#EFF6F0] dark:bg-[#13251A] border border-[#D4E4D7] dark:border-[#24432C] text-[11px] font-medium text-[#013C12] dark:text-[#D5EAD8] hover:border-[#024D18] dark:hover:border-[#12C80D] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-1.5 text-right text-[12px] font-serif italic text-[#024D18] dark:text-[#86EFAC] inline-flex items-center justify-end gap-1.5 w-full">
            <span>Smart Church. Stronger Together.</span>
            <Leaf className="w-3.5 h-3.5 text-[#12C80D]" />
          </div>
        </div>
      </aside>
    </div>
  );
}
