import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  Globe,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  adminWorkspaceService,
  type AnalyticsDashboardResponse,
} from '../../services/adminWorkspaceService';

type TrendMode = 'daily' | 'weekly' | 'monthly';

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export const AdminAnalyticsView: React.FC = () => {
  const [days, setDays] = useState<7 | 30 | 90 | 365>(30);
  const [trendMode, setTrendMode] = useState<TrendMode>('daily');
  const [data, setData] = useState<AnalyticsDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (range: 7 | 30 | 90 | 365) => {
    setIsLoading(true);
    setError('');
    try {
      const res = await adminWorkspaceService.getAnalytics(range);
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load website analytics.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(days);
  }, [days, loadAnalytics]);

  const summary = data?.summary;
  const activeTrend = data ? data.trends[trendMode] : [];
  const maxTrendVisitors = Math.max(
    1,
    ...activeTrend.map((point) => point.visitors)
  );
  const maxTrendViews = Math.max(
    1,
    ...activeTrend.map((point) => point.pageViews)
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 rounded-xl border border-border-grey bg-charcoal p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-gold" aria-hidden="true" />
            <h2 className="text-base font-bold text-warm-white">
              Website Analytics
            </h2>
          </div>
          <p className="mt-1 text-xs text-soft-grey">
            Real recorded public traffic, page engagement, acquisition sources,
            and enquiry conversion metrics. Zero simulated or placeholder data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border-grey bg-obsidian p-0.5">
            {([7, 30, 90, 365] as const).map((rangeOption) => (
              <button
                key={rangeOption}
                type="button"
                onClick={() => setDays(rangeOption)}
                className={`rounded-md px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                  days === rangeOption
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                {rangeOption === 365 ? '1Y' : `${rangeOption}D`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics(days)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-soft-grey hover:border-gold/50 hover:text-warm-white disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Analytics Source Verification Banner */}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-grey bg-obsidian px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
            <span className="text-warm-white font-medium">
              First-Party Telemetry Active
            </span>
            <span className="text-soft-grey">
              All-time recorded: {summary?.allTimeTotalVisitors ?? 0} visits ·{' '}
              {summary?.allTimeUniqueVisitors ?? 0} unique visitors ·{' '}
              {summary?.allTimePageViews ?? 0} page views
            </span>
          </div>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              data.ga4.configured
                ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-200'
                : 'border-border-grey bg-charcoal text-soft-grey'
            }`}
          >
            {data.ga4.configured
              ? `GA4 CONNECTED (${data.ga4.measurementId})`
              : 'GA4 OPTIONAL (SET GA4_MEASUREMENT_ID)'}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-950/30 p-4 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft-grey">
              Total Visitors ({days}D)
            </span>
            <Users className="h-4 w-4 text-gold" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {isLoading ? '—' : summary?.totalVisitors ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-soft-grey">
            Distinct public browsing sessions
          </p>
        </div>

        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft-grey">
              Unique Visitors
            </span>
            <UserCheck className="h-4 w-4 text-sky-300" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {isLoading ? '—' : summary?.uniqueVisitors ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-soft-grey">
            Returning visitors:{' '}
            <span className="font-mono text-warm-white">
              {isLoading ? '—' : summary?.returningVisitors ?? 0}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft-grey">
              Page Views
            </span>
            <Eye className="h-4 w-4 text-gold-champagne" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {isLoading ? '—' : summary?.pageViews ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-soft-grey">
            Avg pages/visit:{' '}
            <span className="font-mono text-warm-white">
              {isLoading ? '—' : summary?.avgPagesPerVisit ?? 0}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft-grey">
              Enquiry Conversion
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {isLoading ? '—' : `${summary?.enquiryConversionRate ?? 0}%`}
          </p>
          <p className="mt-1 text-[11px] text-soft-grey">
            {isLoading ? '—' : summary?.enquiriesInRange ?? 0} enquiries · Avg
            engagement:{' '}
            <span className="font-mono text-warm-white">
              {isLoading
                ? '—'
                : formatDuration(summary?.avgEngagementSeconds ?? 0)}
            </span>
          </p>
        </div>
      </div>

      {/* Visitor Trends (Daily / Weekly / Monthly) */}
      <div className="rounded-xl border border-border-grey bg-charcoal p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-warm-white">
              Visitor & Enquiry Trends
            </h3>
            <p className="mt-0.5 text-xs text-soft-grey">
              Switch between daily (14 days), weekly (8 weeks), and monthly (6
              months) recorded activity.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-border-grey bg-obsidian p-0.5">
            {(['daily', 'weekly', 'monthly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTrendMode(mode)}
                className={`rounded-md px-3 py-1.5 font-mono text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                  trendMode === mode
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {activeTrend.length === 0 ? (
          <p className="mt-4 text-xs text-soft-grey">No trend periods yet.</p>
        ) : (
          <div className="mt-5 space-y-2.5">
            {activeTrend.map((point) => {
              const visitorPct = Math.round(
                (point.visitors / maxTrendVisitors) * 100
              );
              const viewPct = Math.round(
                (point.pageViews / maxTrendViews) * 100
              );
              return (
                <div
                  key={point.key}
                  className="grid grid-cols-12 items-center gap-3 rounded-lg border border-border-grey/60 bg-obsidian px-3 py-2 text-xs"
                >
                  <span className="col-span-3 font-mono text-[11px] text-warm-white sm:col-span-2">
                    {point.label}
                  </span>
                  <div className="col-span-5 space-y-1 sm:col-span-6">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-charcoal">
                      <div
                        className="h-full rounded-full bg-gold transition-all"
                        style={{
                          width: `${point.visitors > 0 ? Math.max(4, visitorPct) : 0}%`,
                        }}
                      />
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-charcoal">
                      <div
                        className="h-full rounded-full bg-sky-400/70 transition-all"
                        style={{
                          width: `${point.pageViews > 0 ? Math.max(4, viewPct) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="col-span-4 flex items-center justify-end gap-3 font-mono text-[11px] tabular-nums">
                    <span className="text-warm-white" title="Visitors">
                      {point.visitors}v
                    </span>
                    <span className="text-sky-200" title="Page Views">
                      {point.pageViews}pv
                    </span>
                    <span className="text-emerald-300" title="Enquiries">
                      {point.enquiries}e
                    </span>
                  </div>
                </div>
              );
            })}
            <p className="pt-1 font-mono text-[10px] text-soft-grey">
              Legend: v = visitors (gold bar) · pv = page views (blue bar) · e =
              enquiries submitted
            </p>
          </div>
        )}
      </div>

      {/* Sources, Top Pages & Engagement Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Traffic Sources */}
        <div className="rounded-xl border border-border-grey bg-charcoal p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-warm-white">
              Traffic Sources
            </h3>
            <Activity className="h-4 w-4 text-gold" aria-hidden="true" />
          </div>

          {!data || data.trafficSources.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border-grey bg-obsidian p-4 text-xs text-soft-grey">
              No traffic source events recorded in this period yet. Sources
              populate automatically when visitors browse public pages.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.trafficSources.map((src) => (
                <div
                  key={src.source}
                  className="rounded-lg border border-border-grey bg-obsidian p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-warm-white">
                      {src.source}
                    </span>
                    <span className="font-mono text-gold-champagne tabular-nums">
                      {src.visitors} ({src.sharePercent}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-charcoal">
                    <div
                      className="h-full rounded-full bg-gold"
                      style={{width: `${Math.max(4, src.sharePercent)}%`}}
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-[10px] text-soft-grey tabular-nums">
                    Unique: {src.uniqueVisitors} · Page views: {src.pageViews}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Device Breakdown */}
          {data && data.deviceBreakdown.length > 0 && (
            <div className="mt-5 border-t border-border-grey pt-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Device Breakdown
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {data.deviceBreakdown.map((dev) => (
                  <div
                    key={dev.device}
                    className="rounded-lg border border-border-grey bg-obsidian p-2.5 text-center"
                  >
                    <p className="text-[11px] text-soft-grey">{dev.device}</p>
                    <p className="mt-1 font-mono text-sm font-bold text-warm-white tabular-nums">
                      {dev.visitors}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Most Visited Pages */}
        <div className="rounded-xl border border-border-grey bg-charcoal p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-warm-white">
              Most Visited Pages & Engagement
            </h3>
            <Clock className="h-4 w-4 text-gold" aria-hidden="true" />
          </div>

          {!data || data.topPages.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border-grey bg-obsidian p-4 text-xs text-soft-grey">
              No public page view records exist in this timeframe yet.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-grey font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                    <th className="pb-2 pr-3">Page Path</th>
                    <th className="pb-2 pr-3 text-right">Page Views</th>
                    <th className="pb-2 pr-3 text-right">Unique</th>
                    <th className="pb-2 text-right">Avg Engagement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-grey/60">
                  {data.topPages.map((pg) => (
                    <tr key={pg.path} className="hover:bg-obsidian/60">
                      <td className="py-2.5 pr-3 font-mono text-warm-white">
                        {pg.path}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-gold-champagne tabular-nums">
                        {pg.pageViews}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-soft-grey tabular-nums">
                        {pg.uniqueVisitors}
                      </td>
                      <td className="py-2.5 text-right font-mono text-soft-grey tabular-nums">
                        {formatDuration(pg.avgEngagementSeconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
