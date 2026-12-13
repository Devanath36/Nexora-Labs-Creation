import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {BRAND_INFO} from '../data/studioContent';
import type {AdminNotificationItem} from '../services/adminWorkspaceService';
import {
  clientPortalService,
  type ClientPortalEnquiryDetail,
  type ClientPortalSession,
} from '../services/clientPortalService';
import {
  formatBytes,
  prepareMessageAttachment,
  type PreparedAttachment,
} from '../utils/attachmentHelper';
import {
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from '../components/admin/adminFormat';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandLogo} from '../components/common/BrandLogo';
import {PasswordInput} from '../components/common/PasswordInput';

interface ClientEnquiryDashboardPageProps {
  referenceId?: string;
}

type AuthTab = 'login' | 'register' | 'forgot';

export function ClientEnquiryDashboardPage({
  referenceId,
}: ClientEnquiryDashboardPageProps) {
  const normalizedRef = (referenceId || '').trim().toUpperCase();

  const [lookupInput, setLookupInput] = useState(normalizedRef);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [session, setSession] = useState<ClientPortalSession | null>(null);

  // Auth Gate state (shown when user is not logged in)
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');

  // Dedicated Enquiry Workspace state
  const [isLoadingEnquiry, setIsLoadingEnquiry] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [enquiryDetail, setEnquiryDetail] =
    useState<ClientPortalEnquiryDetail | null>(null);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>(
    []
  );

  // Reply composer state
  const [replyText, setReplyText] = useState('');
  const [pendingAttachment, setPendingAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadWorkspaceData = useCallback(
    async (targetRef: string, options?: {silent?: boolean}) => {
      if (!targetRef) return;
      if (!options?.silent) {
        setIsLoadingEnquiry(true);
      }
      setWorkspaceError(null);
      try {
        await clientPortalService.linkEnquiry(targetRef);
        const [detail, notifRes] = await Promise.all([
          clientPortalService.getEnquiryDetail(targetRef),
          clientPortalService.listNotifications(),
        ]);
        setAccessError(null);
        setEnquiryDetail(detail);
        setNotifications(notifRes.notifications || []);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to verify and load this enquiry reference.';
        setAccessError(message);
        setEnquiryDetail(null);
      } finally {
        if (!options?.silent) {
          setIsLoadingEnquiry(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      setIsLoadingSession(true);
      setAuthError(null);
      setAuthNotice(null);
      setAccessError(null);
      setWorkspaceError(null);
      setEnquiryDetail(null);
      try {
        const existing = await clientPortalService.getSession();
        if (!active) return;
        if (existing) {
          setSession(existing);
          if (normalizedRef) {
            await loadWorkspaceData(normalizedRef);
          }
        } else {
          setSession(null);
        }
      } finally {
        if (active) {
          setIsLoadingSession(false);
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [normalizedRef, loadWorkspaceData]);

  // Poll periodically while tab is active so new studio replies & status updates appear automatically
  useEffect(() => {
    if (!session || !normalizedRef || accessError) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadWorkspaceData(normalizedRef, {silent: true});
      }
    };

    const timer = window.setInterval(refreshIfVisible, 15000);
    window.addEventListener('focus', refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshIfVisible);
    };
  }, [session, normalizedRef, accessError, loadWorkspaceData]);

  const relevantNotifications = useMemo(() => {
    if (!normalizedRef) return [];
    return notifications.filter((n) => {
      const entityMatch =
        (n.entity_id || '').trim().toUpperCase() === normalizedRef;
      const titleMatch = n.title.toUpperCase().includes(normalizedRef);
      const messageMatch = n.message.toUpperCase().includes(normalizedRef);
      return entityMatch || titleMatch || messageMatch;
    });
  }, [notifications, normalizedRef]);

  const unreadRelevantCount = useMemo(
    () => relevantNotifications.filter((n) => n.is_read === 0).length,
    [relevantNotifications]
  );

  const handleLookupSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().toUpperCase();
    if (!cleaned) return;
    window.location.assign(`/track-enquiry/${encodeURIComponent(cleaned)}`);
  };

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setAccessError(null);
    setIsSubmittingAuth(true);
    try {
      const next = await clientPortalService.login({
        email: email.trim(),
        password,
        enquiryReference: normalizedRef || undefined,
      });
      setSession(next);
      setPassword('');
      if (next.enquiryLinkError) {
        setAccessError(next.enquiryLinkError);
        setEnquiryDetail(null);
      } else if (normalizedRef) {
        setWorkspaceNotice(
          `Signed in and verified access to enquiry ${normalizedRef}.`
        );
        await loadWorkspaceData(normalizedRef);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setAccessError(null);

    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const next = await clientPortalService.register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        company: company.trim() || undefined,
        enquiryReference: normalizedRef || undefined,
      });
      setSession(next);
      setPassword('');
      setConfirmPassword('');
      if (next.enquiryLinkError) {
        setAccessError(next.enquiryLinkError);
        setEnquiryDetail(null);
      } else if (normalizedRef) {
        setWorkspaceNotice(
          `Account created and enquiry ${normalizedRef} loaded in this workspace.`
        );
        await loadWorkspaceData(normalizedRef);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsSubmittingAuth(true);
    try {
      const res = await clientPortalService.forgotPassword(email.trim());
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await clientPortalService.logout();
    setSession(null);
    setEnquiryDetail(null);
    setNotifications([]);
    setAccessError(null);
    setWorkspaceError(null);
    setWorkspaceNotice(null);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setWorkspaceError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendReply = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!normalizedRef || isSendingReply) return;
    if (!replyText.trim() && !pendingAttachment) return;

    setIsSendingReply(true);
    setWorkspaceError(null);
    try {
      const res = await clientPortalService.sendEnquiryMessage(normalizedRef, {
        body: replyText.trim(),
        attachment: pendingAttachment
          ? {
              fileName: pendingAttachment.fileName,
              mimeType: pendingAttachment.mimeType,
              dataBase64: pendingAttachment.dataBase64,
            }
          : undefined,
      });
      setEnquiryDetail((prev) =>
        prev ? {...prev, messages: [...prev.messages, res.message]} : prev
      );
      setReplyText('');
      setPendingAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setWorkspaceNotice('Reply sent to Nexora Labs Creation.');
      await loadWorkspaceData(normalizedRef, {silent: true});
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to send reply.'
      );
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await clientPortalService.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? {...n, is_read: 1} : n))
      );
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to mark notification read.'
      );
    }
  };

  const handleMarkRelevantNotificationsRead = async () => {
    const unread = relevantNotifications.filter((n) => n.is_read === 0);
    if (unread.length === 0) return;
    try {
      await Promise.all(
        unread.map((n) => clientPortalService.markNotificationRead(n.id))
      );
      setNotifications((prev) =>
        prev.map((n) =>
          unread.some((u) => u.id === n.id) ? {...n, is_read: 1} : n
        )
      );
    } catch (err) {
      setWorkspaceError(
        err instanceof Error
          ? err.message
          : 'Unable to update notification status.'
      );
    }
  };

  const inputClass =
    'mt-1.5 block w-full rounded-lg border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 transition-colors focus:border-gold focus:outline-none';

  // State 0: Missing reference in URL — allow client to enter a reference number
  if (!normalizedRef) {
    return (
      <section className="relative flex min-h-[82vh] items-center justify-center overflow-hidden bg-obsidian px-4 py-14">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative w-full max-w-md rounded-2xl border border-border-grey bg-charcoal p-7 shadow-2xl sm:p-9">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="symbol" tone="primary" size="md" />
            <p className="mt-4 font-mono text-[11px] font-medium tracking-wider text-gold uppercase">
              {BRAND_INFO.affiliation} · Enquiry Workspace
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white">
              Track My Enquiry
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-soft-grey">
              Enter your enquiry reference number (for example,
              ENQ-MXM05IWT-9A23) to open its dedicated tracking workspace.
            </p>
          </div>
          <form onSubmit={handleLookupSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="lookup-ref"
                className="block text-xs font-semibold text-warm-white"
              >
                Enquiry Reference Number
              </label>
              <input
                id="lookup-ref"
                type="text"
                required
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="ENQ-XXXXXXXX-XXXX"
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Open Enquiry Workspace</span>
            </button>
          </form>
        </div>
      </section>
    );
  }

  // State 1: Loading Session
  if (isLoadingSession) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative rounded-2xl border border-border-grey bg-graphite px-8 py-10 text-center">
          <p className="font-mono text-xs text-gold">
            ENQUIRY TRACKING · {normalizedRef}
          </p>
          <p className="mt-2 text-sm text-soft-grey">
            Verifying your Client Portal session and preparing your enquiry
            dashboard...
          </p>
        </div>
      </section>
    );
  }

  // State 2: Unauthenticated -> Show Login & Registration directly inside this new tab
  if (!session) {
    return (
      <section className="relative flex min-h-[82vh] items-center justify-center overflow-hidden bg-obsidian px-4 py-14">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative w-full max-w-md rounded-2xl border border-border-grey bg-charcoal p-7 shadow-2xl sm:p-9">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="symbol" tone="primary" size="md" />
            <p className="mt-4 font-mono text-[11px] font-medium tracking-wider text-gold uppercase">
              {BRAND_INFO.affiliation} · Enquiry Workspace
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white">
              {authTab === 'register'
                ? 'Create Client Account'
                : authTab === 'forgot'
                  ? 'Reset Password'
                  : 'Sign In to Track Enquiry'}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-soft-grey">
              Sign in or create an account with your enquiry email to open a
              dedicated dashboard for this enquiry.
            </p>
          </div>

          <div className="mt-4 rounded-xl border border-gold/50 bg-obsidian p-3.5 text-left text-xs">
            <p className="font-mono text-[11px] font-semibold text-gold">
              Enquiry Reference: {normalizedRef}
            </p>
            <p className="mt-1 text-soft-grey">
              Once verified, this workspace stays open on {normalizedRef} with
              your enquiry details, status updates, and studio replies.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 rounded-lg border border-border-grey bg-obsidian p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthError(null);
              }}
              className={`rounded-md py-2 font-semibold cursor-pointer ${
                authTab === 'login' || authTab === 'forgot'
                  ? 'bg-gold text-obsidian'
                  : 'text-soft-grey hover:text-warm-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setAuthError(null);
              }}
              className={`rounded-md py-2 font-semibold cursor-pointer ${
                authTab === 'register'
                  ? 'bg-gold text-obsidian'
                  : 'text-soft-grey hover:text-warm-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-200" />
              <span>{authError}</span>
            </div>
          )}

          {authNotice && (
            <div className="mt-5 rounded-lg border border-gold/50 bg-obsidian p-3.5 text-xs text-gold-champagne">
              {authNotice}
            </div>
          )}

          {authTab === 'login' && (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Use the email from your enquiry"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Password
                </label>
                <PasswordInput
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth
                    ? 'Verifying & Opening...'
                    : 'Sign In & Open Enquiry'}
                </span>
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('forgot');
                    setAuthError(null);
                  }}
                  className="text-xs font-medium text-gold hover:underline cursor-pointer"
                >
                  Forgot your password?
                </button>
              </div>
            </form>
          )}

          {authTab === 'register' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Use the email from your enquiry"
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-warm-white">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-warm-white">
                    Company
                  </label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Password (minimum 8 characters)
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Confirm Password
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth
                    ? 'Creating Account...'
                    : 'Create Account & Track Enquiry'}
                </span>
              </button>
            </form>
          )}

          {authTab === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Registered Client Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@company.com"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <span>
                  {isSubmittingAuth ? 'Sending...' : 'Send Reset Instructions'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthError(null);
                  }}
                  className="text-xs font-medium text-gold hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    );
  }

  // State 3: Authenticated, verifying / failed access ownership check (no enquiry data leaked)
  if (isLoadingEnquiry && !enquiryDetail) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative rounded-2xl border border-border-grey bg-graphite px-8 py-10 text-center">
          <p className="font-mono text-xs text-gold">{normalizedRef}</p>
          <p className="mt-2 text-sm text-soft-grey">
            Loading dedicated enquiry workspace for {session.client.email}...
          </p>
        </div>
      </section>
    );
  }

  if (accessError || !enquiryDetail) {
    return (
      <section className="relative flex min-h-[78vh] items-center justify-center bg-obsidian px-4 py-14">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative w-full max-w-lg rounded-2xl border border-red-400/40 bg-charcoal p-7 shadow-2xl sm:p-9">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-red-400/40 bg-red-950/60 p-2.5 text-red-200">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-mono text-[11px] font-semibold text-gold">
                ENQUIRY ACCESS CHECK · {normalizedRef}
              </p>
              <h1 className="mt-1 font-display text-xl font-bold text-warm-white">
                Unable to Open This Enquiry
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-red-100">
                {accessError ||
                  'Unable to link this enquiry reference. Please confirm the reference code and ensure your signed-in email matches the email used when submitting the enquiry.'}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-border-grey bg-obsidian p-3.5 text-xs text-soft-grey">
            Currently signed in as{' '}
            <span className="font-mono font-semibold text-warm-white">
              {session.client.email}
            </span>
            . Only enquiries submitted with this email address can be opened in
            this workspace.
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loadWorkspaceData(normalizedRef)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-4 py-2 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry Verification</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out &amp; Switch Account</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const {enquiry, statusHistory, messages} = enquiryDetail;

  // State 4: Dedicated Separate Client Enquiry Dashboard Workspace
  return (
    <div className="min-h-[85vh] bg-charcoal">
      {/* Dedicated Workspace Top Header */}
      <div className="border-b border-border-grey bg-obsidian">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-gold/40 bg-charcoal px-2.5 py-0.5 font-mono text-[11px] font-semibold text-gold">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Dedicated Enquiry Workspace
              </span>
              <span className="font-mono text-xs font-bold text-gold-champagne tabular-nums">
                {enquiry.reference_id}
              </span>
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                  enquiry.status
                )}`}
              >
                {formatStatusLabel(enquiry.status)}
              </span>
            </div>
            <h1 className="mt-2 font-display text-xl font-bold text-warm-white sm:text-2xl">
              {enquiry.project_name || enquiry.service_interest}
            </h1>
            <p className="mt-1 text-xs text-soft-grey">
              Signed in as{' '}
              <span className="font-semibold text-warm-white">
                {session.client.fullName}
              </span>{' '}
              (<span className="font-mono text-gold">{session.client.email}</span>
              ) · Submitted {formatAdminDateTime(enquiry.submitted_at)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadWorkspaceData(normalizedRef)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-graphite px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-soft-grey hover:border-red-400/60 hover:text-red-200 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Dedicated Enquiry Workspace Body */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {workspaceNotice && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-gold/50 bg-obsidian p-3.5 text-xs text-gold-champagne"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-gold" />
              <span>{workspaceNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceNotice(null)}
              className="text-soft-grey hover:text-warm-white cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {workspaceError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-200" />
              <span>{workspaceError}</span>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceError(null)}
              className="text-red-200 hover:text-warm-white cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Enquiry Details, Status Timeline & Notifications */}
          <div className="space-y-5 lg:col-span-5">
            {/* Enquiry Summary Details */}
            <div className="rounded-xl border border-border-grey bg-graphite p-5">
              <div className="flex items-center justify-between gap-2 border-b border-border-grey pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-gold" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-warm-white">
                    Original Enquiry Details
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                  {enquiry.reference_id}
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-border-grey bg-obsidian p-3">
                  <dt className="text-soft-grey">Primary Service</dt>
                  <dd className="mt-0.5 font-semibold text-gold">
                    {enquiry.service_interest}
                  </dd>
                </div>
                <div className="rounded-lg border border-border-grey bg-obsidian p-3">
                  <dt className="text-soft-grey">Current Status</dt>
                  <dd className="mt-1">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                        enquiry.status
                      )}`}
                    >
                      {formatStatusLabel(enquiry.status)}
                    </span>
                  </dd>
                </div>
                <div className="rounded-lg border border-border-grey bg-obsidian p-3">
                  <dt className="text-soft-grey">Scope / Budget Preference</dt>
                  <dd className="mt-0.5 font-medium text-warm-white">
                    {enquiry.budget_range}
                  </dd>
                </div>
                <div className="rounded-lg border border-border-grey bg-obsidian p-3">
                  <dt className="text-soft-grey">Target Timeline</dt>
                  <dd className="mt-0.5 font-medium text-warm-white">
                    {enquiry.target_timeline || 'Not specified'}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs">
                <div className="flex items-center gap-2 text-warm-white">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-gold" />
                  <span className="truncate font-mono">{enquiry.email}</span>
                </div>
                {enquiry.company_or_organization && (
                  <div className="flex items-center gap-2 text-soft-grey">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-gold" />
                    <span>{enquiry.company_or_organization}</span>
                  </div>
                )}
                {enquiry.phone && (
                  <div className="flex items-center gap-2 text-soft-grey">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-gold" />
                    <span className="font-mono">{enquiry.phone}</span>
                  </div>
                )}
              </div>

              <div className="mt-3 rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs">
                <p className="font-semibold text-warm-white">
                  Project Scope &amp; Goals
                </p>
                <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-soft-grey">
                  {enquiry.project_summary}
                </p>
              </div>
            </div>

            {/* Enquiry Status History */}
            <div className="rounded-xl border border-border-grey bg-graphite p-5">
              <div className="flex items-center gap-2 border-b border-border-grey pb-3">
                <Clock className="h-4 w-4 text-gold" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-warm-white">
                  Status Timeline
                </h2>
              </div>

              {statusHistory.length === 0 ? (
                <p className="mt-3 text-xs text-soft-grey">
                  Enquiry recorded and awaiting initial studio review.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-border-grey/60 text-xs">
                  {statusHistory.map((item, idx) => (
                    <div
                      key={`${item.created_at}-${idx}`}
                      className="py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-warm-white">
                          {item.from_status
                            ? `${formatStatusLabel(item.from_status)} → `
                            : ''}
                          {formatStatusLabel(item.to_status)}
                        </span>
                        <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                          {formatAdminDateTime(item.created_at)}
                        </span>
                      </div>
                      {item.note && (
                        <p className="mt-1 text-soft-grey">{item.note}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications Relevant to This Enquiry */}
            <div className="rounded-xl border border-border-grey bg-graphite p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-grey pb-3">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-gold" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-warm-white">
                    Enquiry Notifications
                  </h2>
                  {unreadRelevantCount > 0 && (
                    <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian tabular-nums">
                      {unreadRelevantCount} new
                    </span>
                  )}
                </div>
                {unreadRelevantCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkRelevantNotificationsRead()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold hover:text-gold-champagne cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark Read</span>
                  </button>
                )}
              </div>

              {relevantNotifications.length === 0 ? (
                <p className="mt-3 text-xs text-soft-grey">
                  No new alerts for {enquiry.reference_id} yet. Studio replies
                  and status changes will appear here.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {relevantNotifications.map((n) => {
                    const isUnread = n.is_read === 0;
                    return (
                      <div
                        key={n.id}
                        className={`rounded-lg border p-3 text-xs ${
                          isUnread
                            ? 'border-gold/50 bg-obsidian'
                            : 'border-border-grey bg-obsidian/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                isUnread ? 'bg-gold' : 'bg-border-grey'
                              }`}
                            />
                            <div>
                              <p className="font-semibold text-warm-white">
                                {n.title}
                              </p>
                              <p className="mt-0.5 text-soft-grey">
                                {n.message}
                              </p>
                              <p className="mt-1 font-mono text-[10px] text-soft-grey/75 tabular-nums">
                                {formatAdminDateTime(n.created_at)}
                              </p>
                            </div>
                          </div>
                          {isUnread && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleMarkNotificationRead(n.id)
                              }
                              className="shrink-0 rounded border border-border-grey px-2 py-1 text-[10px] font-semibold text-gold hover:border-gold cursor-pointer"
                            >
                              Read
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Dedicated Conversation & Reply Workspace */}
          <div className="lg:col-span-7">
            <div className="flex h-full min-h-[620px] flex-col overflow-hidden rounded-xl border border-border-grey bg-graphite">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-grey bg-obsidian px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <MessageSquare
                    className="h-4 w-4 text-gold"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="font-display text-base font-bold text-warm-white">
                      Conversation with Nexora Labs Creation
                    </h2>
                    <p className="text-[11px] text-soft-grey">
                      {messages.length}{' '}
                      {messages.length === 1 ? 'message' : 'messages'} on{' '}
                      <span className="font-mono text-gold">
                        {enquiry.reference_id}
                      </span>
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                  Updated {formatAdminDateTime(enquiry.updated_at)}
                </span>
              </div>

              <div className="flex-1 space-y-3.5 overflow-y-auto bg-obsidian/50 p-5">
                {messages.length === 0 ? (
                  <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-border-grey bg-obsidian/40 px-6 py-10 text-center">
                    <MessageSquare className="h-7 w-7 text-gold/70" />
                    <p className="mt-3 text-sm font-semibold text-warm-white">
                      No studio replies yet
                    </p>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-soft-grey">
                      Our team will reply directly here once your project brief
                      is reviewed. You can also send additional details or files
                      below right away.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isClient = msg.sender_type === 'client';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isClient ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[88%] rounded-xl border px-4 py-3 text-xs ${
                            isClient
                              ? 'border-gold/50 bg-charcoal text-warm-white'
                              : 'border-border-grey bg-graphite text-warm-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 text-[10px] text-soft-grey">
                            <span className="font-semibold text-gold">
                              {msg.sender_label} ({isClient ? 'You' : 'Studio'})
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
                                  <Download className="h-3.5 w-3.5" />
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
                        if (fileInputRef.current)
                          fileInputRef.current.value = '';
                      }}
                      className="text-soft-grey hover:text-warm-white cursor-pointer"
                      aria-label="Remove attachment"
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
                    title="Attach file (max 4 MB)"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-charcoal text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply to Nexora Labs Creation..."
                    className="flex-1 resize-none rounded-lg border border-border-grey bg-charcoal px-3.5 py-2.5 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      isSendingReply ||
                      (!replyText.trim() && !pendingAttachment)
                    }
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSendingReply ? 'Sending...' : 'Send Reply'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
