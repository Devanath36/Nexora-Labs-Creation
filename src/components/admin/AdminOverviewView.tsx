import {useCallback, useEffect, useState} from 'react';
import {ArrowRight, Bell, Inbox, RefreshCw} from 'lucide-react';
import {
  adminWorkspaceService,
  type AdminEnquiryItem,
  type AdminNotificationItem,
  type OverviewStats,
} from '../../services/adminWorkspaceService';
import {
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

interface AdminOverviewViewProps {
  onOpenEnquiry: (enquiryId: string) => void;
  onOpenQuotation: (quotationId: string) => void;
  onOpenProject: (projectId: string) => void;
  onOpenProjectMessages: (projectId: string) => void;
  onSwitchSection: (
    section:
      | 'enquiries'
      | 'clients'
      | 'quotations'
      | 'projects'
      | 'messages'
      | 'notifications'
  ) => void;
}

export function AdminOverviewView({
  onOpenEnquiry,
  onOpenQuotation,
  onOpenProject,
  onOpenProjectMessages,
  onSwitchSection,
}: AdminOverviewViewProps) {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [latestSubmissions, setLatestSubmissions] = useState<
    AdminEnquiryItem[]
  >([]);
  const [recentActivity, setRecentActivity] = useState<AdminNotificationItem[]>(
    []
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminWorkspaceService.getOverview();
      setStats(data.stats);
      setLatestSubmissions(data.latestSubmissions);
      setRecentActivity(data.recentActivity);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load dashboard metrics.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (isLoading && !stats) {
    return (
      <div className="rounded-xl border border-border-grey bg-graphite p-8 text-sm text-soft-grey">
        Loading studio overview...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold text-warm-white">
            Studio Overview
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Studio metrics across enquiries, clients, quotations, and projects.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={isLoading}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-border-grey bg-obsidian px-3.5 py-2 text-xs font-semibold text-warm-white transition-colors hover:border-gold hover:text-gold-champagne disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100"
        >
          {error}
        </div>
      )}

      {stats && (
        <>
          {/* Primary Enquiry & Client Metrics */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            <div className="flex h-full min-h-[96px] flex-col justify-between rounded-xl border border-border-grey bg-graphite p-4">
              <p className="truncate text-xs font-medium text-soft-grey">
                Total Enquiries
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
                {stats.totalEnquiries}
              </p>
            </div>
            <div className="flex h-full min-h-[96px] flex-col justify-between rounded-xl border border-gold/40 bg-graphite p-4">
              <p className="truncate text-xs font-medium text-gold">
                New Enquiries
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-gold-champagne tabular-nums">
                {stats.newEnquiries}
              </p>
            </div>
            <div className="flex h-full min-h-[96px] flex-col justify-between rounded-xl border border-border-grey bg-graphite p-4">
              <p className="truncate text-xs font-medium text-soft-grey">
                Reviewed Enquiries
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
                {stats.reviewedEnquiries}
              </p>
            </div>
            <div className="flex h-full min-h-[96px] flex-col justify-between rounded-xl border border-border-grey bg-graphite p-4">
              <p className="truncate text-xs font-medium text-soft-grey">
                Pending Enquiries
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
                {stats.pendingEnquiries}
              </p>
            </div>
            <div className="col-span-2 flex h-full min-h-[96px] flex-col justify-between rounded-xl border border-border-grey bg-graphite p-4 sm:col-span-1">
              <p className="truncate text-xs font-medium text-soft-grey">
                Total Clients
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
                {stats.totalClients}
              </p>
            </div>
          </div>

          {/* Quotation Metrics Summary */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Total Quotations
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-warm-white tabular-nums">
                {stats.totalQuotations}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Draft Quotations
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-warm-white tabular-nums">
                {stats.draftQuotations}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Awaiting Response
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-gold tabular-nums">
                {stats.pendingClientResponses}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Approved Quotes
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-emerald-300 tabular-nums">
                {stats.approvedQuotations}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Revisions Asked
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-amber-200 tabular-nums">
                {stats.revisionRequestedQuotations}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Rejected Quotes
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-red-200 tabular-nums">
                {stats.rejectedQuotations}
              </p>
            </div>
          </div>

          {/* Delivery Projects & Messaging Summary */}
          <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-border-grey bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-soft-grey">
                Total Projects
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-warm-white tabular-nums">
                {stats.totalProjects}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-sky-400/40 bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-sky-200">
                Active Projects
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-sky-100 tabular-nums">
                {stats.activeProjects}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-emerald-400/40 bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-emerald-200">
                Completed Projects
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-emerald-100 tabular-nums">
                {stats.completedProjects}
              </p>
            </div>
            <div className="flex h-full min-h-[84px] flex-col justify-between rounded-xl border border-gold/40 bg-obsidian p-4">
              <p className="truncate text-[11px] font-medium text-gold">
                Unread Client Messages
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-gold-champagne tabular-nums">
                {stats.unreadMessages}
              </p>
            </div>
          </div>
        </>
      )}

      {/* Latest Submissions & Recent Activity */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-border-grey bg-graphite p-5">
          <div className="flex items-center justify-between gap-3 border-b border-border-grey pb-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <Inbox
                className="h-4 w-4 shrink-0 text-gold"
                aria-hidden="true"
              />
              <h3 className="truncate font-display text-base font-bold text-warm-white">
                Latest Client Submissions
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSwitchSection('enquiries')}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-gold transition-colors hover:text-gold-champagne whitespace-nowrap cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {latestSubmissions.length === 0 ? (
            <div className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-border-grey bg-obsidian p-6 text-center text-xs text-soft-grey">
              No client submissions yet.
            </div>
          ) : (
            <div className="mt-4 flex-1 divide-y divide-border-grey overflow-hidden rounded-lg border border-border-grey bg-obsidian">
              {latestSubmissions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenEnquiry(item.id)}
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left transition-colors hover:bg-charcoal cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                        {item.reference_id}
                      </span>
                      <span className="truncate text-sm font-semibold text-warm-white">
                        {item.full_name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-soft-grey">
                      {item.service_interest} · {item.email}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-soft-grey/80 tabular-nums">
                      {formatAdminDateTime(item.submitted_at)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                      item.status
                    )}`}
                  >
                    {formatStatusLabel(item.status)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-xl border border-border-grey bg-graphite p-5">
          <div className="flex items-center justify-between gap-3 border-b border-border-grey pb-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
              <h3 className="truncate font-display text-base font-bold text-warm-white">
                Recent Activity
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSwitchSection('notifications')}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-gold transition-colors hover:text-gold-champagne whitespace-nowrap cursor-pointer"
            >
              <span>All alerts</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <div className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-border-grey bg-obsidian p-6 text-center text-xs text-soft-grey">
              No recent activity yet.
            </div>
          ) : (
            <div className="mt-4 flex-1 divide-y divide-border-grey overflow-hidden rounded-lg border border-border-grey bg-obsidian">
              {recentActivity.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    if (act.entity_type === 'enquiry' && act.entity_id) {
                      onOpenEnquiry(act.entity_id);
                    } else if (
                      act.entity_type === 'quotation' &&
                      act.entity_id
                    ) {
                      onOpenQuotation(act.entity_id);
                    } else if (act.entity_type === 'project' && act.entity_id) {
                      onOpenProject(act.entity_id);
                    } else if (act.entity_type === 'message' && act.entity_id) {
                      onOpenProjectMessages(act.entity_id);
                    } else if (act.entity_type === 'task_deadline') {
                      onSwitchSection('projects');
                    } else {
                      onSwitchSection('notifications');
                    }
                  }}
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left transition-colors hover:bg-charcoal cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-warm-white">
                      {act.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-soft-grey">
                      {act.message}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-soft-grey/75 tabular-nums">
                      {formatAdminDateTime(act.created_at)}
                    </p>
                  </div>
                  {act.is_read === 0 && (
                    <span className="shrink-0 font-mono text-[10px] font-semibold tracking-wide text-gold uppercase">
                      Unread
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
