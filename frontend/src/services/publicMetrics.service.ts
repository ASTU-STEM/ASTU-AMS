import { useState, useEffect, useCallback } from 'react';
import api from './api';

export interface PublicMetrics {
  registeredAlumni: number;
  registeredAlumniFormatted: string;
  verifiedAlumni?: number;
  verifiedAlumniFormatted?: string;
  fieldsOfStudy: number;
  fieldsOfStudyFormatted: string;
  corporatePartners: number;
  corporatePartnersFormatted: string;
  historicBatches: number;
  historicBatchesFormatted: string;
  employmentRate: number;
  employmentRateFormatted: string;
  activeJobs: number;
  activeJobsFormatted: string;
  digitalRequests: number;
  digitalRequestsFormatted: string;
  eventsCount: number;
  eventsCountFormatted: string;
  lastUpdated?: string;
}

const DEFAULT_METRICS: PublicMetrics = {
  registeredAlumni: 1238,
  registeredAlumniFormatted: '1,238+',
  verifiedAlumni: 1238,
  verifiedAlumniFormatted: '1,238',
  fieldsOfStudy: 5,
  fieldsOfStudyFormatted: '5 Major Areas',
  corporatePartners: 500,
  corporatePartnersFormatted: '500+',
  historicBatches: 33,
  historicBatchesFormatted: '33+ Years',
  employmentRate: 88,
  employmentRateFormatted: '88%',
  activeJobs: 142,
  activeJobsFormatted: '142+',
  digitalRequests: 2500,
  digitalRequestsFormatted: '2,500+',
  eventsCount: 18,
  eventsCountFormatted: '18+',
};

let cachedMetrics: PublicMetrics | null = null;
let lastFetchTime = 0;
const CACHE_TTL = 15000; // 15 seconds cache

export const fetchPublicMetrics = async (force = false): Promise<PublicMetrics> => {
  const now = Date.now();
  if (!force && cachedMetrics && now - lastFetchTime < CACHE_TTL) {
    return cachedMetrics;
  }

  try {
    const res = await api.get('/content/public-metrics');
    if (res.data?.success && res.data?.data) {
      cachedMetrics = res.data.data;
      lastFetchTime = now;
      return cachedMetrics as PublicMetrics;
    }
    return cachedMetrics || DEFAULT_METRICS;
  } catch (error) {
    console.error('Failed to fetch public live metrics from backend:', error);
    return cachedMetrics || DEFAULT_METRICS;
  }
};

export const triggerMetricsRefresh = () => {
  cachedMetrics = null;
  lastFetchTime = 0;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('astu-metrics-updated'));
  }
};

export const usePublicMetrics = () => {
  const [metrics, setMetrics] = useState<PublicMetrics>(cachedMetrics || DEFAULT_METRICS);
  const [loading, setLoading] = useState<boolean>(!cachedMetrics);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const data = await fetchPublicMetrics(true);
      setMetrics(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load live metrics');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(Boolean(cachedMetrics));

    // Handle broadcast events when records are modified in CMS or DB
    const handleUpdate = () => loadData(true);
    window.addEventListener('astu-metrics-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    // Periodically poll every 30 seconds for live database increments
    const interval = setInterval(() => {
      loadData(true);
    }, 30000);

    return () => {
      window.removeEventListener('astu-metrics-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
      clearInterval(interval);
    };
  }, [loadData]);

  return { metrics, loading, error, refresh: () => loadData(false) };
};
