import {useCallback, useEffect, useState} from 'react';
import {CheckCheck, RefreshCw} from 'lucide-react';
import {
  adminWorkspaceService,
  type AdminNotificationItem,
} from '../../services/adminWorkspaceService';
import {formatAdminDateTime} from './adminFormat';

interface AdminNotificationsViewProps {
  onOpenEnquiry: (enquiryId: string) => void;
  onOpenQuotation: (quotationId: string) => void;
  onOpenProject: (projectId: string) => void;
  onOpenProjectMessages: (projectId: string) => void;
  onUnreadCountChange: (count: number) => void;
}

export function AdminNotificationsView({
  onOpenEnquiry,
  onOpenQuotation,
  onOpenProject,
  onOpenProjectMessages,
  onUnreadCountChange,
}: AdminNotificationsViewProps) {
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>(
    []
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminWorkspaceService.listNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      onUnreadCountChange(res.unreadCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load notifications.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (item: AdminNotificationItem) => {
    if (item.is_read === 1) return;
    try {
      await adminWorkspaceService.markNotificationRead(item.id);
      await loadNotifications();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark notification as read.'
      );
    }
  };

  const handleMarkAll = async () => {
    try {
      await adminWorkspaceService.markAllNotificationsRead();
      await loadNotifications();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark all notifications read.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-warm-white">
            Notification Centre
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Alerts for incoming enquiries, quotation views, acceptances, and
            revision requests ({unreadCount} unread).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAll()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mark All Read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadNotifications()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100">
          {error}
        </div>
      )}

      {isLoading && notifications.length === 0 ? (
        <div className="rounded-xl border border-border-grey bg-graphite p-6 text-xs text-soft-grey">
          Loading studio notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
          No notifications yet.
        </div>
      ) : (
        <div className="divide-y divide-border-grey rounded-xl border border-border-grey bg-graphite">
          {notifications.map((item) => {
            const isUnread = item.is_read === 0;
            return (
              <div
                key={item.id}
                className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                  isUnread ? 'bg-charcoal/80' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-warm-white">
                      {item.title}
                    </p>
                    {isUnread && (
                      <span className="font-mono text-[10px] font-semibold tracking-wide text-gold uppercase">
                        Unread
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-soft-grey">
                    {item.message}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-soft-grey/75 tabular-nums">
                    {formatAdminDateTime(item.created_at)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {item.entity_type === 'enquiry' && item.entity_id && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleMarkRead(item);
                        onOpenEnquiry(item.entity_id!);
                      }}
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                    >
                      Open Enquiry
                    </button>
                  )}
                  {item.entity_type === 'quotation' && item.entity_id && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleMarkRead(item);
                        onOpenQuotation(item.entity_id!);
                      }}
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                    >
                      Open Quotation
                    </button>
                  )}
                  {item.entity_type === 'project' && item.entity_id && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleMarkRead(item);
                        onOpenProject(item.entity_id!);
                      }}
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                    >
                      Open Project
                    </button>
                  )}
                  {item.entity_type === 'message' && item.entity_id && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleMarkRead(item);
                        onOpenProjectMessages(item.entity_id!);
                      }}
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                    >
                      Open Messages
                    </button>
                  )}
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(item)}
                      className="rounded-lg border border-border-grey px-3 py-1.5 text-xs font-semibold text-soft-grey hover:border-gold hover:text-warm-white cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
