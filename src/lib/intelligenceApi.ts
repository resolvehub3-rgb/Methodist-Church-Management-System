import type {
  IntelligenceAnalysisSnapshot,
  IntelligenceAskResponse,
  IntelligenceDomain,
  IntelligenceHistoryEntry,
  IntelligenceReviewStatus,
} from '../types/intelligence';
import { isSupabaseConfigured } from './supabase';
import { getSupabaseAccessToken } from './supabaseAdapter';

async function aiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (isSupabaseConfigured) {
    const token = await getSupabaseAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Intelligence request failed (${res.status})`,
    );
  }
  return data as T;
}

export const intelligenceApi = {
  getSummary: (domain: IntelligenceDomain): Promise<IntelligenceAnalysisSnapshot> =>
    aiRequest<IntelligenceAnalysisSnapshot>(`/api/intelligence/summary?domain=${encodeURIComponent(domain)}`),

  runAnalysis: (domain: IntelligenceDomain, forceRefresh = true): Promise<IntelligenceAnalysisSnapshot> =>
    aiRequest<IntelligenceAnalysisSnapshot>('/api/intelligence/analyze', {
      method: 'POST',
      body: JSON.stringify({ domain, forceRefresh }),
    }),

  ask: (params: {
    domain: IntelligenceDomain;
    question: string;
    pageContext: string;
  }): Promise<IntelligenceAskResponse> =>
    aiRequest<IntelligenceAskResponse>('/api/intelligence/ask', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  acknowledge: (params: {
    domain: IntelligenceDomain;
    insightKey: string;
    status: IntelligenceReviewStatus;
    notes?: string;
  }): Promise<{ ok: boolean; insightKey: string; status: IntelligenceReviewStatus; reviewedBy: string; reviewedAt: string }> =>
    aiRequest('/api/intelligence/acknowledge', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getHistory: (domain: IntelligenceDomain): Promise<{ entries: IntelligenceHistoryEntry[] }> =>
    aiRequest<{ entries: IntelligenceHistoryEntry[] }>(`/api/intelligence/history?domain=${encodeURIComponent(domain)}`),
};
