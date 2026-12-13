import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {
  Download,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import {
  adminWorkspaceService,
  type AdminConversationItem,
  type ProjectMessageItem,
} from '../../services/adminWorkspaceService';
import {
  formatBytes,
  prepareMessageAttachment,
  type PreparedAttachment,
} from '../../utils/attachmentHelper';
import {
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

export interface AdminSelectedMessageThread {
  threadType: 'project' | 'enquiry';
  threadId: string;
}

interface AdminMessagesViewProps {
  selectedThread: AdminSelectedMessageThread | null;
  onSelectThread: (thread: AdminSelectedMessageThread | null) => void;
  onMessagesRead?: () => void;
}

interface ActiveThreadMeta {
  threadType: 'project' | 'enquiry';
  referenceCode: string;
  title: string;
  status: string;
  clientName: string | null;
  clientEmail: string | null;
  clientCompany?: string | null;
}

export function AdminMessagesView({
  selectedThread,
  onSelectThread,
  onMessagesRead,
}: AdminMessagesViewProps) {
  const [conversations, setConversations] = useState<AdminConversationItem[]>(
    []
  );
  const [threadFilter, setThreadFilter] = useState<'ALL' | 'enquiry' | 'project'>(
    'ALL'
  );
  const [messages, setMessages] = useState<ProjectMessageItem[]>([]);
  const [activeMeta, setActiveMeta] = useState<ActiveThreadMeta | null>(null);

  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [pendingAttachment, setPendingAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSending, setIsSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadConversations = useCallback(async () => {
    setIsLoadingList(true);
    setError(null);
    try {
      const res = await adminWorkspaceService.listMessageConversations();
      setConversations(res.conversations);
      if (!selectedThread && res.conversations.length > 0) {
        const first = res.conversations[0];
        onSelectThread({
          threadType: first.thread_type === 'enquiry' ? 'enquiry' : 'project',
          threadId: first.thread_id || first.project_id || first.reference_code,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load conversations.'
      );
    } finally {
      setIsLoadingList(false);
    }
  }, [selectedThread, onSelectThread]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const loadThread = useCallback(
    async (thread: AdminSelectedMessageThread) => {
      setIsLoadingThread(true);
      setError(null);
      try {
        if (thread.threadType === 'enquiry') {
          const res = await adminWorkspaceService.getEnquiryMessages(
            thread.threadId
          );
          setActiveMeta({
            threadType: 'enquiry',
            referenceCode: res.enquiry.reference_id,
            title: res.enquiry.title,
            status: res.enquiry.status,
            clientName: res.enquiry.client_name,
            clientEmail: res.enquiry.client_email,
            clientCompany: res.enquiry.client_company,
          });
          setMessages(res.messages);
        } else {
          const res = await adminWorkspaceService.getProjectMessages(
            thread.threadId
          );
          setActiveMeta({
            threadType: 'project',
            referenceCode: res.project.project_ref,
            title: res.project.title,
            status: res.project.status,
            clientName: res.project.client_name,
            clientEmail: res.project.client_email,
          });
          setMessages(res.messages);
        }

        onMessagesRead?.();
        setConversations((prev) =>
          prev.map((c) => {
            const cType = c.thread_type === 'enquiry' ? 'enquiry' : 'project';
            const cId = c.thread_id || c.project_id || c.reference_code;
            return cType === thread.threadType && cId === thread.threadId
              ? {...c, unread_count: 0}
              : c;
          })
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load messages.'
        );
      } finally {
        setIsLoadingThread(false);
      }
    },
    [onMessagesRead]
  );

  useEffect(() => {
    if (selectedThread) {
      void loadThread(selectedThread);
    } else {
      setActiveMeta(null);
      setMessages([]);
    }
  }, [selectedThread, loadThread]);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSend = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedThread || isSending) return;
    if (!replyText.trim() && !pendingAttachment) return;

    setIsSending(true);
    setError(null);
    try {
      const attachmentPayload = pendingAttachment
        ? {
            fileName: pendingAttachment.fileName,
            mimeType: pendingAttachment.mimeType,
            dataBase64: pendingAttachment.dataBase64,
          }
        : undefined;
      const res =
        selectedThread.threadType === 'enquiry'
          ? await adminWorkspaceService.sendEnquiryThreadMessage(
              selectedThread.threadId,
              {body: replyText.trim(), attachment: attachmentPayload}
            )
          : await adminWorkspaceService.sendProjectMessage(
              selectedThread.threadId,
              {body: replyText.trim(), attachment: attachmentPayload}
            );
      setMessages((prev) => [...prev, res.message]);
      setReplyText('');
      setPendingAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadConversations();
      onMessagesRead?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send message.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (threadFilter === 'ALL') return true;
    const cType = c.thread_type === 'enquiry' ? 'enquiry' : 'project';
    return cType === threadFilter;
  });

  const enquiryCount = conversations.filter(
    (c) => c.thread_type === 'enquiry'
  ).length;
  const projectCount = conversations.filter(
    (c) => c.thread_type !== 'enquiry'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-warm-white">
            Client–Studio Messages
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Unified enquiry and project conversations with read status and file
            attachments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadConversations();
            if (selectedThread) void loadThread(selectedThread);
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Conversation List */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-border-grey bg-graphite">
            <div className="border-b border-border-grey p-3">
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-border-grey bg-obsidian p-1 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setThreadFilter('ALL')}
                  className={`rounded-md py-1.5 cursor-pointer ${
                    threadFilter === 'ALL'
                      ? 'bg-gold text-obsidian'
                      : 'text-soft-grey hover:text-warm-white'
                  }`}
                >
                  All ({conversations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setThreadFilter('enquiry')}
                  className={`rounded-md py-1.5 cursor-pointer ${
                    threadFilter === 'enquiry'
                      ? 'bg-gold text-obsidian'
                      : 'text-soft-grey hover:text-warm-white'
                  }`}
                >
                  Enquiries ({enquiryCount})
                </button>
                <button
                  type="button"
                  onClick={() => setThreadFilter('project')}
                  className={`rounded-md py-1.5 cursor-pointer ${
                    threadFilter === 'project'
                      ? 'bg-gold text-obsidian'
                      : 'text-soft-grey hover:text-warm-white'
                  }`}
                >
                  Projects ({projectCount})
                </button>
              </div>
            </div>

            {isLoadingList && conversations.length === 0 ? (
              <p className="p-6 text-xs text-soft-grey">
                Loading conversations...
              </p>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-soft-grey">
                No conversations match this filter yet.
              </div>
            ) : (
              <div className="max-h-[600px] divide-y divide-border-grey overflow-y-auto">
                {filteredConversations.map((c) => {
                  const threadType =
                    c.thread_type === 'enquiry' ? 'enquiry' : 'project';
                  const threadId =
                    c.thread_id || c.project_id || c.reference_code;
                  const isSelected =
                    selectedThread?.threadType === threadType &&
                    selectedThread?.threadId === threadId;
                  return (
                    <button
                      key={`${threadType}-${threadId}`}
                      type="button"
                      onClick={() => onSelectThread({threadType, threadId})}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-charcoal ring-1 ring-inset ring-gold/60'
                          : 'hover:bg-obsidian/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded border border-border-grey bg-obsidian px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-soft-grey">
                            {threadType === 'enquiry' ? 'Enquiry' : 'Project'}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                            {c.reference_code || c.project_ref}
                          </span>
                        </div>
                        {c.unread_count > 0 && (
                          <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian tabular-nums">
                            {c.unread_count} new
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-warm-white">
                        {c.thread_title || c.project_title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-soft-grey">
                        {c.client_name}
                        {c.client_company ? ` (${c.client_company})` : ''} ·{' '}
                        {c.total_messages} msgs
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-soft-grey/75">
                        {c.client_email}
                      </p>
                      {c.last_message_preview && (
                        <p className="mt-1.5 truncate text-[11px] text-soft-grey/90">
                          {c.last_message_preview}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Thread View */}
        <div className="lg:col-span-8">
          {!selectedThread || !activeMeta ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-border-grey bg-graphite p-8 text-center">
              <MessageSquare
                className="h-8 w-8 text-gold/60"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm text-soft-grey">
                Select a conversation to view messages.
              </p>
            </div>
          ) : (
            <div className="flex h-[640px] flex-col rounded-xl border border-border-grey bg-graphite">
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-grey px-5 py-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-border-grey bg-obsidian px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-soft-grey">
                      {activeMeta.threadType === 'enquiry'
                        ? 'Enquiry'
                        : 'Project'}
                    </span>
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      {activeMeta.referenceCode}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                        activeMeta.status
                      )}`}
                    >
                      {formatStatusLabel(activeMeta.status)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-bold text-warm-white">
                    {activeMeta.title}
                  </p>
                </div>
                <div className="text-right text-xs text-soft-grey">
                  <p className="font-medium text-warm-white">
                    {activeMeta.clientName}
                    {activeMeta.clientCompany
                      ? ` · ${activeMeta.clientCompany}`
                      : ''}
                  </p>
                  <p className="font-mono text-[11px]">{activeMeta.clientEmail}</p>
                </div>
              </div>

              {/* Message List */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-obsidian/50 p-5">
                {isLoadingThread ? (
                  <p className="text-xs text-soft-grey">
                    Loading message thread...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="py-12 text-center text-xs text-soft-grey">
                    No messages yet. Send a reply below to notify the client.
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isAdmin = msg.sender_type === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isAdmin ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl border px-4 py-3 text-xs ${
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
                            <div className="mt-2.5 space-y-1.5 border-t border-border-grey/60 pt-2">
                              {msg.attachments.map((att) => (
                                <a
                                  key={att.id}
                                  href={att.downloadUrl}
                                  className="inline-flex items-center gap-2 rounded-lg border border-border-grey bg-obsidian px-2.5 py-1.5 text-[11px] font-medium text-gold hover:border-gold"
                                >
                                  <Download
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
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

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="space-y-2.5 border-t border-border-grey bg-obsidian p-4"
              >
                {pendingAttachment && (
                  <div className="flex items-center justify-between rounded-lg border border-gold/40 bg-charcoal px-3 py-1.5 text-xs">
                    <span className="truncate text-gold-champagne">
                      Attached: {pendingAttachment.fileName} (
                      {formatBytes(pendingAttachment.sizeBytes)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAttachment(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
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
                      void handleFileChange(e.target.files?.[0] ?? null)
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach file (PDF, PNG, JPG, WEBP, TXT, CSV, ZIP · max 4 MB)"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-charcoal text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a message to the client..."
                    className="flex-1 resize-none rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      isSending || (!replyText.trim() && !pendingAttachment)
                    }
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSending ? 'Sending...' : 'Send'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
