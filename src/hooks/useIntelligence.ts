import { useCallback, useEffect, useState } from 'react';
import type {
  IntelligenceAnalysisSnapshot,
  IntelligenceDomain,
  IntelligenceReviewStatus,
} from '../types/intelligence';
import { intelligenceApi } from '../lib/intelligenceApi';

export function useIntelligence(domain: IntelligenceDomain, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<IntelligenceAnalysisSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const next = await intelligenceApi.getSummary(domain);
      setSnapshot(next);
      setError('');
    } catch (err) {
      // Never break the host dashboard if AI intelligence is temporarily unavailable
      setError(err instanceof Error ? err.message : 'Unable to load intelligence summary.');
    } finally {
      setLoading(false);
    }
  }, [domain, enabled]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setRefreshing(true);
    try {
      const next = await intelligenceApi.runAnalysis(domain, true);
      setSnapshot(next);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh intelligence analysis.');
    } finally {
      setRefreshing(false);
    }
  }, [domain, enabled]);

  const ask = useCallback(
    async (question: string, pageContext: string) => {
      return await intelligenceApi.ask({ domain, question, pageContext });
    },
    [domain],
  );

  const acknowledge = useCallback(
    async (insightKey: string, status: IntelligenceReviewStatus) => {
      const res = await intelligenceApi.acknowledge({ domain, insightKey, status });
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextInsights = prev.insights.map((ins) =>
          ins.key === insightKey
            ? {
                ...ins,
                reviewStatus: res.status,
                reviewedBy: res.reviewedBy,
                reviewedAt: res.reviewedAt,
              }
            : ins,
        );
        const openAlertsCount = nextInsights.filter(
          (i) =>
            i.reviewStatus === 'Open' &&
            (i.severity === 'Attention Required' ||
              i.severity === 'Warning' ||
              i.severity === 'Critical'),
        ).length;
        return {
          ...prev,
          insights: nextInsights,
          openAlertsCount,
          recommendedActions: prev.recommendedActions.filter(
            (a) => !(a.insightKey === insightKey && res.status === 'Dismissed'),
          ),
        };
      });
    },
    [domain],
  );

  return {
    snapshot,
    loading,
    refreshing,
    error,
    reload: loadSummary,
    refresh,
    ask,
    acknowledge,
  };
}
