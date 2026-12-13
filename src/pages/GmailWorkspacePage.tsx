import {useCallback, useEffect, useState, type FormEvent} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Inbox,
  LogOut,
  Mail,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {BRAND_INFO} from '../data/studioContent';
import {
  gmailApiService,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type SendGmailPayload,
} from '../services/gmailApiService';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../services/gmailAuthService';
import type {PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {GoogleSignInButton} from '../components/auth/GoogleSignInButton';

interface GmailWorkspacePageProps {
  onNavigate: (page: PageRoute) => void;
  embedded?: boolean;
}

const LABEL_TABS = [
  {id: 'INBOX', label: 'Inbox'},
  {id: 'SENT', label: 'Sent'},
  {id: 'DRAFT', label: 'Drafts'},
  {id: 'ALL', label: 'All Mail'},
] as const;

type PendingConfirmation =
  | {type: 'send'; payload: SendGmailPayload}
  | {type: 'trash'; message: GmailMessageSummary};

function formatDateShort(rawDate: string): string {
  if (!rawDate) return '';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return rawDate.slice(0, 16);
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function extractReplyEmail(fromHeader: string): string {
  const bracketed = fromHeader.match(/<([^>]+)>/);
  return (bracketed?.[1] || fromHeader).trim();
}

export function GmailWorkspacePage({
  onNavigate,
  embedded = false,
}: GmailWorkspacePageProps) {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [selectedLabel, setSelectedLabel] = useState<string>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedMessage, setSelectedMessage] =
    useState<GmailMessageDetail | null>(null);

  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMessage, setIsLoadingMessage] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [isComposing, setIsComposing] = useState(false);
  const [composeForm, setComposeForm] = useState<SendGmailPayload>({
    to: '',
    subject: '',
    message: '',
  });
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);

  const loadMessages = useCallback(
    async (labelToLoad: string, queryToLoad: string) => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }

      setIsLoadingList(true);
      setErrorMsg(null);
      try {
        const items = await gmailApiService.listMessages({
          label: labelToLoad,
          query: queryToLoad,
          maxResults: 15,
        });
        setMessages(items);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setNeedsAuth(true);
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Unable to fetch Gmail messages right now.'
          );
        }
      } finally {
        setIsLoadingList(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authUser) => {
        setUser(authUser);
        setNeedsAuth(false);
        void loadMessages(selectedLabel, activeQuery);
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
        setMessages([]);
        setSelectedMessage(null);
      }
    );

    return () => unsubscribe();
  }, [activeQuery, loadMessages, selectedLabel]);

  const handleLogin = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        await loadMessages(selectedLabel, activeQuery);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google sign-in could not be completed. Please allow popups and try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setMessages([]);
    setSelectedMessage(null);
    setIsComposing(false);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleSelectMessage = async (summary: GmailMessageSummary) => {
    setIsComposing(false);
    setIsLoadingMessage(true);
    setErrorMsg(null);
    try {
      const detail = await gmailApiService.getMessage(summary.id);
      setSelectedMessage(detail);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setNeedsAuth(true);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load the selected message.'
        );
      }
    } finally {
      setIsLoadingMessage(false);
    }
  };

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleOpenCompose = () => {
    setSelectedMessage(null);
    setIsComposing(true);
    setStatusMsg(null);
    setErrorMsg(null);
    setComposeForm({
      to: '',
      subject: '',
      message: '',
    });
  };

  const handleReplyToSelected = () => {
    if (!selectedMessage) return;
    const replyTarget = extractReplyEmail(selectedMessage.from);
    const subjectLine = selectedMessage.subject.startsWith('Re:')
      ? selectedMessage.subject
      : `Re: ${selectedMessage.subject}`;

    setComposeForm({
      to: replyTarget,
      subject: subjectLine,
      message: '',
      threadId: selectedMessage.threadId,
    });
    setIsComposing(true);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleComposeSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!composeForm.to.trim() || !composeForm.subject.trim() || !composeForm.message.trim()) {
      setErrorMsg('Recipient email, subject, and message body are all required.');
      return;
    }

    // Require explicit user confirmation before sending any email
    setPendingConfirmation({
      type: 'send',
      payload: {
        to: composeForm.to.trim(),
        subject: composeForm.subject.trim(),
        message: composeForm.message.trim(),
        ...(composeForm.threadId ? {threadId: composeForm.threadId} : {}),
      },
    });
  };

  const handleConfirmMutation = async () => {
    if (!pendingConfirmation) return;

    setIsMutating(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      if (pendingConfirmation.type === 'send') {
        await gmailApiService.sendEmail(pendingConfirmation.payload);
        setStatusMsg(
          `Email sent to ${pendingConfirmation.payload.to} via Gmail.`
        );
        setIsComposing(false);
        setComposeForm({to: '', subject: '', message: ''});
        await loadMessages(selectedLabel, activeQuery);
      } else {
        await gmailApiService.trashMessage(pendingConfirmation.message.id);
        setStatusMsg(
          `Moved "${pendingConfirmation.message.subject}" to Gmail Trash.`
        );
        if (selectedMessage?.id === pendingConfirmation.message.id) {
          setSelectedMessage(null);
        }
        await loadMessages(selectedLabel, activeQuery);
      }
      setPendingConfirmation(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setNeedsAuth(true);
        setPendingConfirmation(null);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'The Gmail operation could not be completed.'
        );
        setPendingConfirmation(null);
      }
    } finally {
      setIsMutating(false);
    }
  };

  const inputClass =
    'mt-1.5 block w-full rounded-lg border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-2 focus:outline-offset-0 focus:outline-gold/60';

  return (
    <div>
      {/* Header */}
      {!embedded ? (
        <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-12 sm:py-16">
          <AmbientBackground variant="subtle" showGeometric={false} />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-gold transition-colors hover:text-gold-champagne cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Contact Page</span>
                </button>

                <p className="mt-4 text-xs font-semibold tracking-wide text-gold">
                  Gmail Workspace · {BRAND_INFO.name}
                </p>
                <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-warm-white sm:text-4xl">
                  Connect Gmail for enquiries and inbox management
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                  Sign in with Google to view inbox messages, search project
                  enquiries, compose replies, or organize threads with your
                  permission.
                </p>
              </div>

              {!needsAuth && user && (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-left md:text-right">
                    <p className="text-xs font-semibold text-warm-white">
                      {user.displayName || 'Connected Google Account'}
                    </p>
                    <p className="text-xs text-soft-grey">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold bg-transparent px-4 py-2 text-xs font-semibold text-warm-white transition-colors hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        !needsAuth &&
        user && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-grey bg-obsidian px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-warm-white">
                {user.displayName || 'Connected Google Account'}
              </p>
              <p className="text-xs text-soft-grey">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gold bg-transparent px-3.5 py-1.5 text-xs font-semibold text-warm-white transition-colors hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Disconnect Gmail</span>
            </button>
          </div>
        )
      )}

      {/* Main Workspace */}
      <section className={embedded ? '' : 'bg-charcoal py-12 sm:py-16'}>
        <div
          className={
            embedded ? '' : 'mx-auto max-w-6xl px-4 sm:px-6 lg:px-8'
          }
        >
          {errorMsg && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-sm text-red-100"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-200"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              aria-live="polite"
              className="mb-6 flex items-start gap-2.5 rounded-xl border border-gold/50 bg-graphite p-4 text-sm text-warm-white"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                aria-hidden="true"
              />
              <span>{statusMsg}</span>
            </div>
          )}

          {needsAuth ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-border-grey bg-graphite p-8 text-center sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-gold/45 bg-obsidian text-gold">
                <Mail className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-bold text-warm-white">
                Sign in with Google to access Gmail
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-soft-grey">
                Your Gmail access token stays strictly in memory for the
                duration of this session. Sending emails or moving messages to
                Trash always asks for your explicit confirmation first.
              </p>

              <div className="mt-7 flex justify-center">
                <GoogleSignInButton
                  onClick={handleLogin}
                  disabled={isSigningIn}
                  label={
                    isSigningIn ? 'Connecting Google...' : 'Sign in with Google'
                  }
                />
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Toolbar */}
              <div className="flex flex-col gap-4 rounded-2xl border border-border-grey bg-graphite p-4 lg:flex-row lg:items-center lg:justify-between">
                <div
                  role="group"
                  aria-label="Filter Gmail folders"
                  className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl border border-border-grey bg-obsidian p-1"
                >
                  {LABEL_TABS.map((tab) => {
                    const isActive = selectedLabel === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSelectedLabel(tab.id);
                          setSelectedMessage(null);
                        }}
                        className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-gold text-obsidian'
                            : 'text-soft-grey hover:text-warm-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <form
                    onSubmit={handleSearchSubmit}
                    className="flex flex-1 items-center gap-2"
                  >
                    <div className="relative flex-1 sm:w-64">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-soft-grey"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search messages or enquiries..."
                        aria-label="Search Gmail messages"
                        className="h-10 w-full rounded-lg border border-border-grey bg-obsidian pr-3 pl-9 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-gold bg-transparent px-3.5 text-xs font-semibold text-warm-white transition-colors hover:border-gold-champagne hover:bg-obsidian hover:text-gold-champagne whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Search
                    </button>
                  </form>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void loadMessages(selectedLabel, activeQuery)
                      }
                      disabled={isLoadingList}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 text-xs font-semibold text-warm-white transition-colors hover:border-gold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isLoadingList ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Refresh</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenCompose}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Compose</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Split Inbox + Reader / Composer */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Message List */}
                <div className="rounded-2xl border border-border-grey bg-graphite lg:col-span-5">
                  <div className="flex items-center justify-between border-b border-border-grey px-5 py-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-warm-white">
                      <Inbox className="h-4 w-4 text-gold" aria-hidden="true" />
                      <span>
                        {LABEL_TABS.find((t) => t.id === selectedLabel)?.label ??
                          'Messages'}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-soft-grey tabular-nums">
                      {messages.length} shown
                    </span>
                  </div>

                  {isLoadingList ? (
                    <div className="p-8 text-center text-sm text-soft-grey">
                      Loading Gmail messages...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="p-8 text-center text-sm text-soft-grey">
                      No messages matched the current folder or search query.
                    </div>
                  ) : (
                    <ul className="divide-y divide-border-grey">
                      {messages.map((item) => {
                        const isSelected = selectedMessage?.id === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => void handleSelectMessage(item)}
                              className={`w-full px-5 py-4 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-obsidian/90'
                                  : 'hover:bg-obsidian/50'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span
                                  className={`truncate ${
                                    item.isUnread
                                      ? 'font-bold text-gold'
                                      : 'font-medium text-soft-grey'
                                  }`}
                                >
                                  {item.from}
                                </span>
                                <span className="shrink-0 font-mono text-[11px] text-soft-grey tabular-nums">
                                  {formatDateShort(item.date)}
                                </span>
                              </div>
                              <p
                                className={`mt-1 truncate text-sm ${
                                  item.isUnread
                                    ? 'font-bold text-warm-white'
                                    : 'font-semibold text-warm-white/90'
                                }`}
                              >
                                {item.isUnread ? 'Unread · ' : ''}
                                {item.subject}
                              </p>
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-soft-grey">
                                {item.snippet}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Reader / Composer Pane */}
                <div className="rounded-2xl border border-border-grey bg-graphite p-6 lg:col-span-7">
                  {isComposing ? (
                    <form onSubmit={handleComposeSubmit} className="space-y-5">
                      <div className="flex items-center justify-between border-b border-border-grey pb-4">
                        <h2 className="font-display text-xl font-bold text-warm-white">
                          Compose Email
                        </h2>
                        <button
                          type="button"
                          onClick={() => setIsComposing(false)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-grey text-warm-white hover:border-gold cursor-pointer"
                          aria-label="Close composer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div>
                        <label
                          htmlFor="gmail-to"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Recipient Email *
                        </label>
                        <input
                          id="gmail-to"
                          type="email"
                          required
                          value={composeForm.to}
                          onChange={(e) =>
                            setComposeForm((prev) => ({
                              ...prev,
                              to: e.target.value,
                            }))
                          }
                          placeholder="client@example.com"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="gmail-subject"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Subject *
                        </label>
                        <input
                          id="gmail-subject"
                          type="text"
                          required
                          value={composeForm.subject}
                          onChange={(e) =>
                            setComposeForm((prev) => ({
                              ...prev,
                              subject: e.target.value,
                            }))
                          }
                          placeholder="Project quotation / follow-up"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="gmail-message"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Message *
                        </label>
                        <textarea
                          id="gmail-message"
                          rows={8}
                          required
                          value={composeForm.message}
                          onChange={(e) =>
                            setComposeForm((prev) => ({
                              ...prev,
                              message: e.target.value,
                            }))
                          }
                          placeholder="Write your email message..."
                          className={inputClass}
                        />
                      </div>

                      <div className="flex items-center justify-end gap-3 border-t border-border-grey pt-4">
                        <button
                          type="button"
                          onClick={() => setIsComposing(false)}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold px-4 py-2 text-xs font-semibold text-warm-white hover:border-gold-champagne hover:bg-obsidian hover:text-gold-champagne cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne whitespace-nowrap cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Review &amp; Send</span>
                        </button>
                      </div>
                    </form>
                  ) : isLoadingMessage ? (
                    <div className="py-16 text-center text-sm text-soft-grey">
                      Loading message content...
                    </div>
                  ) : selectedMessage ? (
                    <div className="space-y-5">
                      <div className="flex flex-col gap-4 border-b border-border-grey pb-5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <h2 className="font-display text-xl font-bold text-warm-white">
                            {selectedMessage.subject}
                          </h2>
                          <p className="mt-2 text-xs text-soft-grey break-all">
                            <span className="font-semibold text-warm-white">
                              From:
                            </span>{' '}
                            {selectedMessage.from}
                          </p>
                          {selectedMessage.to && (
                            <p className="mt-1 text-xs text-soft-grey break-all">
                              <span className="font-semibold text-warm-white">
                                To:
                              </span>{' '}
                              {selectedMessage.to}
                            </p>
                          )}
                          {selectedMessage.date && (
                            <p className="mt-1 font-mono text-xs text-soft-grey">
                              {selectedMessage.date}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={handleReplyToSelected}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne whitespace-nowrap cursor-pointer"
                          >
                            <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Reply</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirmation({
                                type: 'trash',
                                message: selectedMessage,
                              })
                            }
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-400/50 bg-transparent px-3.5 py-2 text-xs font-semibold text-red-200 transition-colors hover:bg-red-950/50 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Move to Trash</span>
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[460px] overflow-y-auto rounded-xl border border-border-grey bg-obsidian p-5 text-sm leading-relaxed whitespace-pre-wrap text-warm-white/95">
                        {selectedMessage.bodyText}
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-80 flex-col items-center justify-center text-center">
                      <Mail
                        className="h-8 w-8 text-gold/70"
                        aria-hidden="true"
                      />
                      <p className="mt-4 font-display text-lg font-bold text-warm-white">
                        Select an email or compose a new message
                      </p>
                      <p className="mt-2 max-w-md text-xs leading-relaxed text-soft-grey">
                        Choose any thread from the list on the left to read its
                        full contents, reply directly, or move it to Trash.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Mandatory Confirmation Modal for Mutating Gmail Operations */}
      {pendingConfirmation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/85 p-4 backdrop-blur-xs"
          onClick={() => !isMutating && setPendingConfirmation(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-gold/50 bg-charcoal p-6 text-warm-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="gmail-confirm-title"
              className="font-display text-xl font-bold text-warm-white"
            >
              {pendingConfirmation.type === 'send'
                ? 'Confirm Send Email via Gmail?'
                : 'Move Email to Gmail Trash?'}
            </h2>

            {pendingConfirmation.type === 'send' ? (
              <div className="mt-4 space-y-2 rounded-xl border border-border-grey bg-obsidian p-4 text-xs leading-relaxed">
                <p>
                  <span className="font-semibold text-gold">To:</span>{' '}
                  {pendingConfirmation.payload.to}
                </p>
                <p>
                  <span className="font-semibold text-gold">Subject:</span>{' '}
                  {pendingConfirmation.payload.subject}
                </p>
                <p className="line-clamp-3 text-soft-grey">
                  {pendingConfirmation.payload.message}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2 rounded-xl border border-border-grey bg-obsidian p-4 text-xs leading-relaxed">
                <p>
                  <span className="font-semibold text-gold">Subject:</span>{' '}
                  {pendingConfirmation.message.subject}
                </p>
                <p>
                  <span className="font-semibold text-gold">From:</span>{' '}
                  {pendingConfirmation.message.from}
                </p>
                <p className="text-soft-grey">
                  This message will be moved to your Gmail Trash folder.
                </p>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setPendingConfirmation(null)}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold px-4 py-2 text-xs font-semibold text-warm-white hover:border-gold-champagne hover:bg-graphite hover:text-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmMutation()}
                className={`inline-flex min-h-10 items-center justify-center rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer ${
                  pendingConfirmation.type === 'send'
                    ? 'bg-gold text-obsidian hover:bg-gold-champagne'
                    : 'bg-red-700 text-white hover:bg-red-600'
                }`}
              >
                {isMutating
                  ? 'Processing...'
                  : pendingConfirmation.type === 'send'
                    ? 'Confirm & Send'
                    : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
