import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {
  Download,
  FileSpreadsheet,
  FileUp,
  Filter,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ADMIN_ENQUIRY_STATUSES,
  adminWorkspaceService,
  formatMoneyMinor,
  type AdminClientItem,
  type AdminEnquiryItem,
  type AdminEnquiryStatus,
  type AdminEnquiryStatusHistoryItem,
  type ProjectMessageItem,
  type QuotationSummaryRow,
} from '../../services/adminWorkspaceService';
import {
  formatBytes,
  prepareMessageAttachment,
  type PreparedAttachment,
} from '../../utils/attachmentHelper';
import {
  formatAdminDate,
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

interface AdminEnquiriesViewProps {
  selectedEnquiryId: string | null;
  onSelectEnquiry: (id: string | null) => void;
  onCreateQuotationFromEnquiry: (
    enquiry: AdminEnquiryItem,
    mode?: 'GENERATED' | 'UPLOADED'
  ) => void;
  onOpenQuotation: (quotationId: string) => void;
  onOpenClient: (clientId: string) => void;
  onMessagesRead?: () => void;
}

export function AdminEnquiriesView({
  selectedEnquiryId,
  onSelectEnquiry,
  onCreateQuotationFromEnquiry,
  onOpenQuotation,
  onOpenClient,
  onMessagesRead,
}: AdminEnquiriesViewProps) {
  const [enquiries, setEnquiries] = useState<AdminEnquiryItem[]>([]);
  const [clients, setClients] = useState<AdminClientItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Detail state
  const [detailEnquiry, setDetailEnquiry] = useState<AdminEnquiryItem | null>(
    null
  );
  const [detailClient, setDetailClient] = useState<AdminClientItem | null>(
    null
  );
  const [statusHistory, setStatusHistory] = useState<
    AdminEnquiryStatusHistoryItem[]
  >([]);
  const [linkedQuotations, setLinkedQuotations] = useState<
    Array<
      Pick<
        QuotationSummaryRow,
        | 'id'
        | 'quote_number'
        | 'title'
        | 'status'
        | 'total_amount_minor'
        | 'currency'
        | 'current_version'
        | 'valid_until'
        | 'created_at'
      >
    >
  >([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [enquiryMessages, setEnquiryMessages] = useState<ProjectMessageItem[]>(
    []
  );
  const [replyText, setReplyText] = useState('');
  const [pendingAttachment, setPendingAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Actions
  const [nextStatus, setNextStatus] = useState<AdminEnquiryStatus>('REVIEWED');
  const [statusNote, setStatusNote] = useState('');
  const [assignClientId, setAssignClientId] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const loadList = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [listRes, clientRes] = await Promise.all([
        adminWorkspaceService.listEnquiries({
          q: q.trim(),
          status: statusFilter,
          dateFrom,
          dateTo,
        }),
        adminWorkspaceService.listClients(),
      ]);
      setEnquiries(listRes.enquiries);
      setClients(clientRes.clients);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load enquiries.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [q, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      setActionMessage(null);
      setActionError(null);
      try {
        const res = await adminWorkspaceService.getEnquiryDetail(id);
        setDetailEnquiry(res.enquiry);
        setDetailClient(res.client);
        setStatusHistory(res.statusHistory);
        setLinkedQuotations(res.quotations);
        setEnquiryMessages(res.messages || []);
        setNextStatus(res.enquiry.status);
        setAssignClientId(res.enquiry.client_id ?? '');
        setEnquiries((prev) =>
          prev.map((item) =>
            item.id === id ? {...item, unread_messages: 0} : item
          )
        );
        onMessagesRead?.();
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Unable to load enquiry detail.'
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [onMessagesRead]
  );

  useEffect(() => {
    if (selectedEnquiryId) {
      void loadDetail(selectedEnquiryId);
    } else {
      setDetailEnquiry(null);
      setEnquiryMessages([]);
    }
  }, [selectedEnquiryId, loadDetail]);

  const handleStatusUpdate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailEnquiry || isUpdating) return;
    setIsUpdating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await adminWorkspaceService.updateEnquiryStatus(
        detailEnquiry.id,
        nextStatus,
        statusNote.trim() || undefined
      );
      setStatusNote('');
      setActionMessage(`Status updated to ${formatStatusLabel(nextStatus)}.`);
      await Promise.all([loadList(), loadDetail(detailEnquiry.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update status.'
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAssignClient = async () => {
    if (!detailEnquiry || !assignClientId || isUpdating) return;
    setIsUpdating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await adminWorkspaceService.assignEnquiryClient(
        detailEnquiry.id,
        assignClientId
      );
      setActionMessage(`Linked to client ${res.client.full_name}.`);
      await Promise.all([loadList(), loadDetail(detailEnquiry.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to assign client.'
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleReplyFileChange = async (file: File | null) => {
    if (!file) return;
    setActionError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendReply = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailEnquiry || isSendingReply) return;
    if (!replyText.trim() && !pendingAttachment) return;

    setIsSendingReply(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await adminWorkspaceService.sendEnquiryMessage(
        detailEnquiry.id,
        {
          body: replyText.trim(),
          attachment: pendingAttachment
            ? {
                fileName: pendingAttachment.fileName,
                mimeType: pendingAttachment.mimeType,
                dataBase64: pendingAttachment.dataBase64,
              }
            : undefined,
        }
      );
      setEnquiryMessages((prev) => [...prev, res.message]);
      setReplyText('');
      setPendingAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setActionMessage('Reply sent and saved to the client conversation.');
      await loadList();
      onMessagesRead?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to send reply.'
      );
    } finally {
      setIsSendingReply(false);
    }
  };

  const inputClass =
    'rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-warm-white">
            Enquiry Management
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Review website project enquiries, track status changes, and launch
            quotations.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-grey bg-graphite p-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-5">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-soft-grey"
            aria-hidden="true"
          />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search reference ID, client name, email, service..."
            aria-label="Search enquiries"
            className={`${inputClass} w-full pl-8`}
          />
        </div>

        <div className="flex items-center gap-2 lg:col-span-3">
          <Filter
            className="h-3.5 w-3.5 shrink-0 text-soft-grey"
            aria-hidden="true"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter enquiries by status"
            className={`${inputClass} w-full`}
          >
            <option value="ALL">All Statuses</option>
            {ADMIN_ENQUIRY_STATUSES.map((st) => (
              <option key={st} value={st}>
                {formatStatusLabel(st)}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Filter from date"
            className={`${inputClass} w-full font-mono`}
          />
        </div>

        <div className="lg:col-span-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Filter to date"
            className={`${inputClass} w-full font-mono`}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-border-grey bg-graphite">
            <div className="flex items-center justify-between border-b border-border-grey px-4 py-3">
              <span className="text-xs font-semibold text-warm-white">
                Enquiries ({enquiries.length})
              </span>
              {(q || statusFilter !== 'ALL' || dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setStatusFilter('ALL');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="text-[11px] font-semibold text-gold hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            {isLoading ? (
              <p className="p-6 text-xs text-soft-grey">Loading enquiries...</p>
            ) : enquiries.length === 0 ? (
              <p className="p-6 text-xs text-soft-grey">
                {q || statusFilter !== 'ALL' || dateFrom || dateTo
                  ? 'No enquiries match the selected filters.'
                  : 'No enquiries yet.'}
              </p>
            ) : (
              <div className="max-h-[680px] divide-y divide-border-grey overflow-y-auto">
                {enquiries.map((enq) => {
                  const isSelected = selectedEnquiryId === enq.id;
                  return (
                    <button
                      key={enq.id}
                      type="button"
                      onClick={() => onSelectEnquiry(enq.id)}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-charcoal ring-1 ring-inset ring-gold/60'
                          : 'hover:bg-obsidian/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                            {enq.reference_id}
                          </span>
                          {(enq.unread_messages || 0) > 0 && (
                            <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian tabular-nums">
                              {enq.unread_messages} new
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                            enq.status
                          )}`}
                        >
                          {formatStatusLabel(enq.status)}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-semibold text-warm-white">
                        {enq.full_name}
                      </p>
                      <p className="mt-0.5 text-xs text-soft-grey truncate">
                        {enq.email}
                      </p>
                      <p className="mt-1.5 text-xs text-warm-white/90">
                        {enq.service_interest}
                      </p>
                      {enq.last_message_preview && (
                        <p className="mt-1 truncate text-[11px] text-soft-grey/85">
                          Latest: {enq.last_message_preview}
                        </p>
                      )}
                      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-soft-grey/80 tabular-nums">
                        <span>{formatAdminDateTime(enq.submitted_at)}</span>
                        {(enq.total_messages || 0) > 0 && (
                          <span>{enq.total_messages} msgs</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-7">
          {!selectedEnquiryId ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
              Select an enquiry to view details.
            </div>
          ) : detailLoading && !detailEnquiry ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-xs text-soft-grey">
              Loading enquiry details...
            </div>
          ) : detailEnquiry ? (
            <div className="space-y-5 rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-grey pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-gold tabular-nums">
                      {detailEnquiry.reference_id}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${getStatusAccentClass(
                        detailEnquiry.status
                      )}`}
                    >
                      {formatStatusLabel(detailEnquiry.status)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-warm-white">
                    {detailEnquiry.project_name || detailEnquiry.service_interest}
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-soft-grey tabular-nums">
                    Submitted {formatAdminDateTime(detailEnquiry.submitted_at)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onCreateQuotationFromEnquiry(detailEnquiry, 'GENERATED')
                    }
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne cursor-pointer"
                  >
                    <FileSpreadsheet
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Create Quotation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCreateQuotationFromEnquiry(detailEnquiry, 'UPLOADED')
                    }
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold/70 bg-obsidian px-4 py-2 text-xs font-semibold text-gold transition-colors hover:bg-charcoal cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload Quotation PDF</span>
                  </button>
                </div>
              </div>

              {actionMessage && (
                <div className="rounded-lg border border-gold/50 bg-obsidian p-3 text-xs text-gold-champagne">
                  {actionMessage}
                </div>
              )}
              {actionError && (
                <div className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100">
                  {actionError}
                </div>
              )}

              {/* Submitted Metadata */}
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border-grey bg-obsidian p-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-soft-grey">Client Name</dt>
                  <dd className="mt-0.5 font-semibold text-warm-white">
                    {detailEnquiry.full_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Email Address</dt>
                  <dd className="mt-0.5 font-mono text-warm-white break-all">
                    {detailEnquiry.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Phone</dt>
                  <dd className="mt-0.5 font-mono text-warm-white">
                    {detailEnquiry.phone || 'Not provided'}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Company / Organization</dt>
                  <dd className="mt-0.5 text-warm-white">
                    {detailEnquiry.company_or_organization || 'Not provided'}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Service Requested</dt>
                  <dd className="mt-0.5 font-semibold text-gold">
                    {detailEnquiry.service_interest}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Budget Preference</dt>
                  <dd className="mt-0.5 text-warm-white">
                    {detailEnquiry.budget_range}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Target Timeline</dt>
                  <dd className="mt-0.5 text-warm-white">
                    {detailEnquiry.target_timeline || 'Not specified'}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Linked Client Record</dt>
                  <dd className="mt-0.5">
                    {detailClient ? (
                      <button
                        type="button"
                        onClick={() => onOpenClient(detailClient.id)}
                        className="font-semibold text-gold hover:underline cursor-pointer"
                      >
                        {detailClient.full_name} ({detailClient.email})
                      </button>
                    ) : (
                      <span className="text-soft-grey">Unassigned</span>
                    )}
                  </dd>
                </div>
              </dl>

              {/* Message */}
              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Project Scope &amp; Requirements
                </p>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-soft-grey">
                  {detailEnquiry.project_summary}
                </p>
              </div>

              {/* Conversation & Admin Reply */}
              <div className="overflow-hidden rounded-lg border border-border-grey bg-obsidian">
                <div className="flex items-center justify-between border-b border-border-grey px-4 py-3">
                  <div className="flex items-center gap-2">
                    <MessageSquare
                      className="h-3.5 w-3.5 text-gold"
                      aria-hidden="true"
                    />
                    <p className="text-xs font-semibold text-warm-white">
                      Client Conversation &amp; Studio Reply (
                      {enquiryMessages.length})
                    </p>
                  </div>
                </div>

                <div className="max-h-[340px] space-y-3 overflow-y-auto p-4">
                  {enquiryMessages.length === 0 ? (
                    <p className="py-5 text-center text-xs text-soft-grey">
                      No replies yet. Send a message below to email the client
                      regarding this enquiry.
                    </p>
                  ) : (
                    enquiryMessages.map((msg) => {
                      const isAdmin = msg.sender_type === 'admin';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isAdmin ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[88%] rounded-xl border px-3.5 py-2.5 text-xs ${
                              isAdmin
                                ? 'border-gold/50 bg-charcoal text-warm-white'
                                : 'border-border-grey bg-graphite text-warm-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-4 text-[10px] text-soft-grey">
                              <span className="font-semibold text-gold">
                                {msg.sender_label} (
                                {isAdmin ? 'Studio' : 'Client'})
                              </span>
                              <span className="font-mono tabular-nums">
                                {formatAdminDateTime(msg.created_at)}
                              </span>
                            </div>
                            <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                              {msg.body}
                            </p>
                            {msg.attachments.length > 0 && (
                              <div className="mt-2 space-y-1 border-t border-border-grey/60 pt-2">
                                {msg.attachments.map((att) => (
                                  <a
                                    key={att.id}
                                    href={att.downloadUrl}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-2.5 py-1 text-[11px] font-medium text-gold hover:border-gold"
                                  >
                                    <Download className="h-3 w-3" />
                                    <span>{att.originalName}</span>
                                    <span className="font-mono text-[10px] text-soft-grey">
                                      ({formatBytes(att.sizeBytes)})
                                    </span>
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSendReply}
                  className="space-y-2 border-t border-border-grey bg-charcoal/50 p-3.5"
                >
                  {pendingAttachment && (
                    <div className="flex items-center justify-between rounded-lg border border-gold/40 bg-obsidian px-3 py-1.5 text-xs">
                      <span className="truncate text-gold-champagne">
                        Attached: {pendingAttachment.fileName} (
                        {formatBytes(pendingAttachment.sizeBytes)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingAttachment(null);
                          if (fileInputRef.current)
                            fileInputRef.current.value = '';
                        }}
                        className="text-soft-grey hover:text-warm-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                      onChange={(e) =>
                        void handleReplyFileChange(e.target.files?.[0] ?? null)
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach file (max 4 MB)"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-obsidian text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <textarea
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply to the client..."
                      className="flex-1 resize-none rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={
                        isSendingReply ||
                        (!replyText.trim() && !pendingAttachment)
                      }
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isSendingReply ? 'Sending...' : 'Send Reply'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Status Update Form */}
              <form
                onSubmit={handleStatusUpdate}
                className="space-y-3 rounded-lg border border-border-grey bg-obsidian p-4"
              >
                <p className="text-xs font-semibold text-warm-white">
                  Update Workflow Status
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    value={nextStatus}
                    onChange={(e) =>
                      setNextStatus(e.target.value as AdminEnquiryStatus)
                    }
                    className={`${inputClass} w-full`}
                  >
                    {ADMIN_ENQUIRY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {formatStatusLabel(st)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Optional internal note for history..."
                    className={`${inputClass} w-full`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={isUpdating}
                    className="inline-flex min-h-9 items-center rounded-lg bg-gold px-4 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                  >
                    Save Status
                  </button>

                  {clients.length > 0 && (
                    <div className="flex items-center gap-2">
                      <select
                        value={assignClientId}
                        onChange={(e) => setAssignClientId(e.target.value)}
                        aria-label="Reassign client"
                        className={`${inputClass} max-w-[190px]`}
                      >
                        <option value="">Assign client...</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.email})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleAssignClient()}
                        disabled={!assignClientId || isUpdating}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-grey px-3 py-1.5 text-xs font-semibold text-warm-white hover:border-gold disabled:opacity-50 cursor-pointer"
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Link</span>
                      </button>
                    </div>
                  )}
                </div>
              </form>

              {/* Linked Quotations */}
              {linkedQuotations.length > 0 && (
                <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                  <p className="text-xs font-semibold text-warm-white">
                    Quotations for this Enquiry
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {linkedQuotations.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => onOpenQuotation(q.id)}
                        className="flex w-full items-center justify-between rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-left text-xs hover:border-gold cursor-pointer"
                      >
                        <div>
                          <span className="font-mono font-semibold text-gold">
                            {q.quote_number} (v{q.current_version})
                          </span>
                          <p className="mt-0.5 text-warm-white">{q.title}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-warm-white tabular-nums">
                            {formatMoneyMinor(q.total_amount_minor, q.currency)}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-soft-grey">
                            {formatStatusLabel(q.status)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Status History */}
              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Status Change History
                </p>
                {statusHistory.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No status history yet.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-border-grey/70 text-xs">
                    {statusHistory.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="font-semibold text-warm-white">
                            {h.from_status
                              ? `${formatStatusLabel(h.from_status)} → `
                              : ''}
                            {formatStatusLabel(h.to_status)}
                          </p>
                          {h.note && (
                            <p className="mt-0.5 text-soft-grey">{h.note}</p>
                          )}
                          <p className="mt-0.5 text-[11px] text-soft-grey/75">
                            By {h.changed_by_email || 'system'}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-soft-grey tabular-nums">
                          {formatAdminDate(h.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
