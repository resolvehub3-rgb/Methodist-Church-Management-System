import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  IntelligenceInsight,
  IntelligenceReviewStatus,
  IntelligenceSeverity,
} from '../../types/intelligence';

interface IntelligenceCardProps {
  insight: IntelligenceInsight;
  onNavigate?: (section: string) => void;
  onAcknowledge?: (insightKey: string, status: IntelligenceReviewStatus) => Promise<void> | void;
  compact?: boolean;
}

export function getSeverityMeta(severity: IntelligenceSeverity) {
  switch (severity) {
    case 'Critical':
      return {
        label: 'Critical',
        icon: AlertCircle,
        border: 'border-[#F3BDBD] dark:border-[#5D292D]',
        bg: 'bg-[#FFF5F5] dark:bg-[#241618]',
        iconBg: 'bg-[#FEE2E2] dark:bg-[#421F23] text-[#DC2626] dark:text-[#FCA5A5]',
        badge: 'text-[#B91C1C] dark:text-[#FCA5A5] bg-[#FEE2E2] dark:bg-[#421F23]',
      };
    case 'Warning':
      return {
        label: 'Warning',
        icon: AlertTriangle,
        border: 'border-[#F5DFB0] dark:border-[#4A3B1E]',
        bg: 'bg-[#FFFDF5] dark:bg-[#211E13]',
        iconBg: 'bg-[#FEF3C7] dark:bg-[#3F3116] text-[#D97706] dark:text-[#FCD34D]',
        badge: 'text-[#92400E] dark:text-[#FCD34D] bg-[#FEF3C7] dark:bg-[#3F3116]',
      };
    case 'Attention Required':
      return {
        label: 'Attention Required',
        icon: AlertTriangle,
        border: 'border-[#F2D5B8] dark:border-[#4A3420]',
        bg: 'bg-[#FFFAF5] dark:bg-[#211A14]',
        iconBg: 'bg-[#FFEDD5] dark:bg-[#3E2A17] text-[#C2410C] dark:text-[#FDBA74]',
        badge: 'text-[#9A3412] dark:text-[#FDBA74] bg-[#FFEDD5] dark:bg-[#3E2A17]',
      };
    case 'Positive':
      return {
        label: 'Positive',
        icon: TrendingUp,
        border: 'border-[#CBE4CE] dark:border-[#24432C]',
        bg: 'bg-[#F4FBF5] dark:bg-[#13251A]',
        iconBg: 'bg-[#DCFCE7] dark:bg-[#1A3823] text-[#024D18] dark:text-[#4ADE80]',
        badge: 'text-[#024D18] dark:text-[#4ADE80] bg-[#DCFCE7] dark:bg-[#1A3823]',
      };
    default:
      return {
        label: 'Informational',
        icon: Info,
        border: 'border-[#D9E7DC] dark:border-[#24432C]',
        bg: 'bg-white dark:bg-[#13251A]',
        iconBg: 'bg-[#EAF5EC] dark:bg-[#1B3524] text-[#024D18] dark:text-[#86EFAC]',
        badge: 'text-[#35523E] dark:text-[#B9D6C0] bg-[#EEF5EF] dark:bg-[#1B3524]',
      };
  }
}

export function IntelligenceCard({
  insight,
  onNavigate,
  onAcknowledge,
  compact = false,
}: IntelligenceCardProps) {
  const [whyOpen, setWhyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const meta = getSeverityMeta(insight.severity);
  const Icon = meta.icon;

  const handleStatus = async (status: IntelligenceReviewStatus) => {
    if (!onAcknowledge) return;
    setBusy(true);
    setActionError('');
    try {
      await onAcknowledge(insight.key, status);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update insight status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`rounded-2xl border ${meta.border} ${meta.bg} ${compact ? 'p-3.5' : 'p-4'} transition-colors ${
        insight.reviewStatus === 'Dismissed' ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBg}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md ${meta.badge}`}>
              {meta.label}
            </span>
            <span className="text-[11px] font-medium text-[#4B6352] dark:text-[#98B9A1]">
              {insight.category} · {insight.reportingPeriod}
            </span>
            {insight.reviewStatus !== 'Open' && (
              <span className="text-[10.5px] font-semibold text-[#024D18] dark:text-[#86EFAC] inline-flex items-center gap-1 ml-auto">
                <CheckCircle2 className="w-3 h-3" />
                {insight.reviewStatus}
              </span>
            )}
          </div>

          <h4 className="text-[13.5px] font-bold text-[#013C12] dark:text-white leading-snug">
            {insight.title}
          </h4>
          <p className="text-[12.5px] text-[#35523E] dark:text-[#C8DEC9] mt-1 leading-relaxed">
            {insight.description}
          </p>

          {!compact && (
            <div className="mt-2.5 text-[12px] text-[#013C12] dark:text-[#E2F2E5]">
              <span className="font-bold">Recommended next step: </span>
              <span>{insight.recommendation}</span>
            </div>
          )}

          {/* Action Row */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {insight.actionTarget && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(insight.actionTarget!.section)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#024D18] hover:bg-[#013C12] dark:bg-[#12C80D] dark:hover:bg-[#10B30B] text-white dark:text-[#01240B] text-[11.5px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{insight.actionTarget.label}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setWhyOpen((v) => !v)}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[#D4E4D7] dark:border-[#2A4B33] text-[11.5px] font-semibold text-[#35523E] dark:text-[#B9D6C0] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Why am I seeing this?</span>
              {whyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {onAcknowledge && insight.reviewStatus === 'Open' && (
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStatus('Acknowledged')}
                  title="Mark acknowledged"
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold text-[#024D18] dark:text-[#86EFAC] hover:bg-[#E1F3E4] dark:hover:bg-[#1B3524] cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3 h-3" />
                  Acknowledge
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStatus('Dismissed')}
                  title="Dismiss alert"
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-[#5A6F60] dark:text-[#8FB498] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3 h-3" />
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {actionError && (
            <p className="mt-2 text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
              {actionError}
            </p>
          )}

          {/* Expandable Explanation Drawer */}
          {whyOpen && (
            <div className="mt-3 pt-3 border-t border-[#D9E7DC] dark:border-[#24432C] text-[11.5px] space-y-2 text-[#35523E] dark:text-[#C5DCC9]">
              <div>
                <span className="font-bold text-[#013C12] dark:text-white">Data used: </span>
                {insight.evidence.dataUsed.join(', ')}
              </div>
              <div>
                <span className="font-bold text-[#013C12] dark:text-white">Method: </span>
                {insight.evidence.calculationMethod}
              </div>
              {insight.evidence.supportingRecords.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {insight.evidence.supportingRecords.map((sr, idx) => (
                    <div
                      key={`${sr.label}-${idx}`}
                      className="rounded-lg bg-white/80 dark:bg-[#0D1C12] border border-[#DCEAE0] dark:border-[#24432C] px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#4B6352] dark:text-[#9CBBA3] truncate">{sr.label}</span>
                      <span className="font-bold text-[#013C12] dark:text-white tabular-nums shrink-0">
                        {sr.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div>
                <span className="font-bold text-[#013C12] dark:text-white">Why this recommendation: </span>
                {insight.evidence.reasonForRecommendation}
              </div>
              {insight.evidence.limitations.length > 0 && (
                <div>
                  <span className="font-bold text-[#013C12] dark:text-white">Limitations: </span>
                  {insight.evidence.limitations.join(' ')}
                </div>
              )}
              <div className="text-[10.5px] text-[#5C7564] dark:text-[#84A88D]">
                Analyzed {new Date(insight.timestamp).toLocaleString()}
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
