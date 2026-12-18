import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CheckCircle2,
  FileSpreadsheet,
  FolderKanban,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Settings,
  Star,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {BRAND_INFO} from '../data/studioContent';
import {
  adminAuthService,
  type AdminAuthSession,
} from '../services/adminAuthService';
import {
  adminWorkspaceService,
  registerAdminUnauthorizedHandler,
  type AdminEnquiryItem,
} from '../services/adminWorkspaceService';
import type {PageRoute} from '../types/studio';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandLogo} from '../components/common/BrandLogo';
import {PasswordInput} from '../components/common/PasswordInput';
import {AdminAnalyticsView} from '../components/admin/AdminAnalyticsView';
import {AdminClientsView} from '../components/admin/AdminClientsView';
import {AdminEnquiriesView} from '../components/admin/AdminEnquiriesView';
import {
  AdminMessagesView,
  type AdminSelectedMessageThread,
} from '../components/admin/AdminMessagesView';
import {AdminNotificationsView} from '../components/admin/AdminNotificationsView';
import {AdminOverviewView} from '../components/admin/AdminOverviewView';
import {AdminProjectsView} from '../components/admin/AdminProjectsView';
import {AdminQuotationsView} from '../components/admin/AdminQuotationsView';
import {AdminRevenueView} from '../components/admin/AdminRevenueView';
import {AdminReviewsView} from '../components/admin/AdminReviewsView';
import {AdminSettingsView} from '../components/admin/AdminSettingsView';
import {GmailWorkspacePage} from './GmailWorkspacePage';

interface StudioControlPageProps {
  onNavigate: (page: PageRoute) => void;
  recoveryToken?: string;
}

type WorkspaceSection =
  | 'overview'
  | 'analytics'
  | 'enquiries'
  | 'clients'
  | 'quotations'
  | 'projects'
  | 'revenue'
  | 'reviews'
  | 'messages'
  | 'notifications'
  | 'settings'
  | 'gmail';

export function StudioControlPage({
  onNavigate,
  recoveryToken,
}: StudioControlPageProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [session, setSession] = useState<AdminAuthSession | null>(null);
  const [activeSection, setActiveSection] =
    useState<WorkspaceSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Cross-module selection state
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string | null>(
    null
  );
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedQuotationId, setSelectedQuotationId] = useState<string | null>(
    null
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [selectedMessageThread, setSelectedMessageThread] =
    useState<AdminSelectedMessageThread | null>(null);
  const [prefillEnquiryForQuote, setPrefillEnquiryForQuote] =
    useState<AdminEnquiryItem | null>(null);
  const [prefillQuotationMode, setPrefillQuotationMode] = useState<
    'GENERATED' | 'UPLOADED'
  >('GENERATED');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [defaultCurrency, setDefaultCurrency] = useState<
    'INR' | 'USD' | 'EUR' | 'GBP'
  >('INR');

  // Auth form state
  const [authView, setAuthView] = useState<'login' | 'forgot' | 'recover'>(
    recoveryToken ? 'recover' : 'login'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [recoveryMaskedEmail, setRecoveryMaskedEmail] = useState<string | null>(
    null
  );
  const [recoveryTokenValid, setRecoveryTokenValid] = useState(false);

  const loadWorkspaceBadges = useCallback(async () => {
    try {
      const [ov, settings] = await Promise.all([
        adminWorkspaceService.getOverview(),
        adminWorkspaceService.getSettings(),
      ]);
      setUnreadNotifications(ov.stats.unreadNotifications);
      setUnreadMessages(ov.stats.unreadMessages);
      setDefaultCurrency(settings.workspaceSettings.defaultCurrency);
    } catch {
      // ignore badge fetch issues
    }
  }, []);

  const initializeAuthGate = useCallback(async () => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const existing = await adminAuthService.getSession();
      if (existing) {
        setSession(existing);
        setSetupRequired(false);
        await loadWorkspaceBadges();
        return;
      }

      const status = await adminAuthService.getStatus();
      setSession(null);
      setSetupRequired(status.setupRequired);

      if (!status.setupRequired && recoveryToken) {
        setAuthView('recover');
        try {
          const check =
            await adminAuthService.validateRecoveryToken(recoveryToken);
          setRecoveryTokenValid(check.valid);
          setRecoveryMaskedEmail(check.maskedEmail);
        } catch (err) {
          setRecoveryTokenValid(false);
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Recovery link is invalid or expired.'
          );
        }
      }
    } catch (err) {
      setSession(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to authentication server.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [loadWorkspaceBadges, recoveryToken]);

  useEffect(() => {
    void initializeAuthGate();
  }, [initializeAuthGate]);

  useEffect(() => {
    return registerAdminUnauthorizedHandler((message) => {
      setSession(null);
      setAuthError(
        message || 'Administrator authentication required. Please sign in.'
      );
    });
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleSetupSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);

    if (password.length < 10) {
      setAuthError(
        'Administrator password must be at least 10 characters with uppercase, lowercase, number, and symbol.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const created = await adminAuthService.setupInitialAdmin({
        email: email.trim(),
        fullName: fullName.trim() || 'Studio Administrator',
        password,
      });
      setSession(created);
      setSetupRequired(false);
      setPassword('');
      setConfirmPassword('');
      await loadWorkspaceBadges();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Initial setup failed.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsSubmittingAuth(true);

    try {
      const authenticated = await adminAuthService.login({
        email: email.trim(),
        password,
      });
      setSession(authenticated);
      setPassword('');
      await loadWorkspaceBadges();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsSubmittingAuth(true);

    try {
      const res = await adminAuthService.forgotPassword(email.trim());
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to send recovery instructions.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRecoveryResetSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!recoveryToken || isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);

    if (password !== confirmPassword) {
      setAuthError('New password and confirmation do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await adminAuthService.resetPasswordWithRecoveryToken({
        token: recoveryToken,
        newPassword: password,
        confirmPassword,
      });
      setPassword('');
      setConfirmPassword('');
      setAuthNotice(res.message);
      setAuthView('login');
      if (window.location.pathname.startsWith('/studio-control/recover')) {
        window.history.replaceState(null, '', '/studio-control');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reset password.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await adminAuthService.logout();
    setSession(null);
    setActiveSection('overview');
    setSelectedEnquiryId(null);
    setSelectedClientId(null);
    setSelectedQuotationId(null);
    setSelectedProjectId(null);
    setSelectedMessageThread(null);
    const status = await adminAuthService.getStatus().catch(() => ({
      setupRequired: false,
    }));
    setSetupRequired(status.setupRequired);
  };

  const openEnquiry = (enquiryId: string) => {
    setSelectedEnquiryId(enquiryId);
    setActiveSection('enquiries');
    setMobileMenuOpen(false);
  };

  const openClient = (clientId: string) => {
    setSelectedClientId(clientId);
    setActiveSection('clients');
    setMobileMenuOpen(false);
  };

  const openQuotation = (quotationId: string) => {
    setSelectedQuotationId(quotationId);
    setActiveSection('quotations');
    setMobileMenuOpen(false);
  };

  const openProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setActiveSection('projects');
    setMobileMenuOpen(false);
  };

  const openProjectMessages = (projectId: string) => {
    setSelectedMessageThread({threadType: 'project', threadId: projectId});
    setActiveSection('messages');
    setMobileMenuOpen(false);
  };

  const handleCreateQuotationFromEnquiry = (
    enquiry: AdminEnquiryItem,
    mode: 'GENERATED' | 'UPLOADED' = 'GENERATED'
  ) => {
    setPrefillEnquiryForQuote(enquiry);
    setPrefillQuotationMode(mode);
    setActiveSection('quotations');
    setMobileMenuOpen(false);
  };

  const inputClass =
    'mt-1.5 block w-full rounded-lg border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 transition-colors focus:border-gold focus:outline-2 focus:outline-offset-0 focus:outline-gold/60';

  if (isLoading) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative rounded-2xl border border-border-grey bg-graphite px-8 py-10 text-center">
          <p className="font-mono text-xs text-gold">STUDIO CONTROL</p>
          <p className="mt-2 text-sm text-soft-grey">
            Verifying administrator session...
          </p>
        </div>
      </section>
    );
  }

  // Unauthenticated gate: ONLY Setup or Login is ever rendered
  if (!session) {
    return (
      <section className="relative flex min-h-[82vh] items-center justify-center overflow-hidden bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative w-full max-w-md rounded-2xl border border-border-grey bg-charcoal p-7 shadow-2xl sm:p-9">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="symbol" tone="primary" size="md" />
            <p className="mt-4 font-mono text-[11px] font-medium tracking-wider text-gold uppercase">
              {BRAND_INFO.affiliation} · Private Access
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white">
              {setupRequired
                ? 'Initial Administrator Setup'
                : authView === 'forgot'
                  ? 'Administrator Account Recovery'
                  : authView === 'recover'
                    ? 'Reset Administrator Password'
                    : 'Studio Control Sign In'}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-soft-grey">
              {setupRequired
                ? 'One-time provisioning to claim the sole administrator account for Nexora Labs Creation. Setup locks permanently once completed.'
                : authView === 'forgot'
                  ? 'Enter your registered Studio Control administrator email to receive a secure one-time password recovery link.'
                  : authView === 'recover'
                    ? 'Choose a strong new administrator password. All active sessions will be revoked upon completion.'
                    : 'Authorized administrator credentials required to access D Hub Studios operations.'}
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-200"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-gold/50 bg-obsidian p-3.5 text-xs text-gold-champagne"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                aria-hidden="true"
              />
              <span>{authNotice}</span>
            </div>
          )}

          {setupRequired ? (
            <form onSubmit={handleSetupSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-setup-name"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Administrator Name
                </label>
                <input
                  id="admin-setup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Studio Administrator"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-email"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Administrator Email
                </label>
                <input
                  id="admin-setup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@domain.com"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-password"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Password (10+ chars, upper, lower, number, symbol)
                </label>
                <PasswordInput
                  id="admin-setup-password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-confirm"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Confirm Password
                </label>
                <PasswordInput
                  id="admin-setup-confirm"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth
                    ? 'Provisioning Administrator...'
                    : 'Create Administrator Account'}
                </span>
              </button>
            </form>
          ) : authView === 'forgot' ? (
            <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-forgot-email"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Registered Administrator Email
                </label>
                <input
                  id="admin-forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@domain.com"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth
                    ? 'Sending Recovery Link...'
                    : 'Send One-Time Recovery Link'}
                </span>
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthView('login');
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="text-xs font-medium text-soft-grey hover:text-gold cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          ) : authView === 'recover' ? (
            <form
              onSubmit={handleRecoveryResetSubmit}
              className="mt-6 space-y-4"
            >
              {!recoveryTokenValid ? (
                <div className="space-y-4 text-center">
                  <p className="text-xs text-soft-grey">
                    Please request a fresh administrator password recovery link
                    from the sign-in page.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthView('forgot');
                      setAuthError(null);
                      if (
                        window.location.pathname.startsWith(
                          '/studio-control/recover'
                        )
                      ) {
                        window.history.replaceState(
                          null,
                          '',
                          '/studio-control'
                        );
                      }
                    }}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gold px-4 py-2 text-xs font-semibold text-gold hover:bg-obsidian cursor-pointer"
                  >
                    Request New Recovery Link
                  </button>
                </div>
              ) : (
                <>
                  {recoveryMaskedEmail && (
                    <div className="rounded-lg border border-border-grey bg-obsidian px-3.5 py-2.5 text-xs">
                      <p className="text-soft-grey">Recovering Account</p>
                      <p className="font-mono font-semibold text-gold">
                        {recoveryMaskedEmail}
                      </p>
                    </div>
                  )}
                  <div>
                    <label
                      htmlFor="admin-recover-password"
                      className="block text-xs font-semibold text-warm-white"
                    >
                      New Password (10+ chars, upper, lower, number, symbol)
                    </label>
                    <PasswordInput
                      id="admin-recover-password"
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-recover-confirm"
                      className="block text-xs font-semibold text-warm-white"
                    >
                      Confirm New Password
                    </label>
                    <PasswordInput
                      id="admin-recover-confirm"
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isSubmittingAuth
                        ? 'Updating Password...'
                        : 'Set New Administrator Password'}
                    </span>
                  </button>
                </>
              )}
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthView('login');
                    setAuthError(null);
                  }}
                  className="text-xs font-medium text-soft-grey hover:text-gold cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-login-email"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Administrator Email
                </label>
                <input
                  id="admin-login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@domain.com"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-login-password"
                  className="block text-xs font-semibold text-warm-white"
                >
                  Password
                </label>
                <PasswordInput
                  id="admin-login-password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth ? 'Verifying...' : 'Sign In to Workspace'}
                </span>
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthView('forgot');
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="text-xs font-medium text-gold hover:underline cursor-pointer"
                >
                  Forgot administrator password?
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    );
  }

  const navItems: Array<{
    id: WorkspaceSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    {id: 'overview', label: 'Overview', icon: LayoutDashboard},
    {id: 'analytics', label: 'Analytics', icon: BarChart3},
    {id: 'enquiries', label: 'Enquiries', icon: Inbox},
    {id: 'clients', label: 'Clients', icon: Users},
    {id: 'quotations', label: 'Quotations', icon: FileSpreadsheet},
    {id: 'projects', label: 'Projects', icon: FolderKanban},
    {id: 'revenue', label: 'Revenue & Payments', icon: Wallet},
    {id: 'reviews', label: 'Client Reviews', icon: Star},
    {
      id: 'messages',
      label: 'Messages',
      icon: MessageSquare,
      badge: unreadMessages > 0 ? unreadMessages : undefined,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    {id: 'settings', label: 'Settings', icon: Settings},
  ];

  // Authenticated Studio Control Shell (Sidebar + Main Operational Area)
  const renderSidebarContent = () => (
    <>
      <div className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setActiveSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg px-3.5 py-2 text-left text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-gold font-semibold text-obsidian'
                  : 'font-medium text-soft-grey hover:bg-graphite hover:text-warm-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    active ? 'bg-obsidian text-gold' : 'bg-gold text-obsidian'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Preserved Studio Gmail Tool */}
      <div className="mt-3 border-t border-border-grey pt-3">
        <button
          type="button"
          aria-current={activeSection === 'gmail' ? 'page' : undefined}
          onClick={() => {
            setActiveSection('gmail');
            setMobileMenuOpen(false);
          }}
          className={`flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg px-3.5 py-2 text-left text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'gmail'
              ? 'bg-gold font-semibold text-obsidian'
              : 'font-medium text-soft-grey hover:bg-graphite hover:text-warm-white'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Gmail Workspace</span>
          </span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-[85vh] overflow-x-clip bg-charcoal">
      {/* Admin Identity Header (visually distinct from public header) */}
      <div className="border-b border-border-grey bg-graphite/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-controls="studio-control-drawer"
              aria-label="Open workspace navigation"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-obsidian text-warm-white transition-colors hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate font-mono text-[11px] font-semibold tracking-wider text-gold uppercase">
                D HUB STUDIOS · STUDIO CONTROL
              </p>
              <p className="mt-0.5 truncate text-xs text-soft-grey">
                <span className="font-semibold text-warm-white">
                  {session.admin.fullName}
                </span>
                <span className="mx-1.5 text-border-grey" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] text-soft-grey">
                  {session.admin.email}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-gold/80 bg-obsidian px-4 py-2 text-xs font-semibold text-warm-white transition-colors hover:border-gold hover:bg-charcoal hover:text-gold-champagne whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Collapsible Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-obsidian/80 backdrop-blur-xs"
          />
          <aside
            id="studio-control-drawer"
            aria-label="Studio Control Mobile Navigation"
            className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border-grey bg-obsidian shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border-grey px-4 py-3.5">
              <div className="min-w-0">
                <p className="truncate font-mono text-[11px] font-semibold tracking-wider text-gold uppercase">
                  Studio Control
                </p>
                <p className="truncate text-xs text-soft-grey">
                  {session.admin.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close workspace navigation"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border-grey text-warm-white hover:border-gold cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav
              aria-label="Studio Control Sections"
              className="flex-1 overflow-y-auto p-3"
            >
              {renderSidebarContent()}
            </nav>
            <div className="border-t border-border-grey p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleLogout();
                }}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-gold/80 bg-charcoal px-4 py-2 text-xs font-semibold text-warm-white hover:border-gold hover:text-gold-champagne cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-24">
            <nav
              aria-label="Studio Control Sections"
              className="rounded-xl border border-border-grey bg-obsidian p-3"
            >
              {renderSidebarContent()}
            </nav>
          </aside>

          {/* Main Operational Viewport */}
          <div className="min-w-0 flex-1">
            {activeSection === 'overview' && (
              <AdminOverviewView
                onOpenEnquiry={openEnquiry}
                onOpenQuotation={openQuotation}
                onOpenProject={openProject}
                onOpenProjectMessages={openProjectMessages}
                onSwitchSection={(section) => setActiveSection(section)}
              />
            )}

            {activeSection === 'analytics' && <AdminAnalyticsView />}

            {activeSection === 'enquiries' && (
              <AdminEnquiriesView
                selectedEnquiryId={selectedEnquiryId}
                onSelectEnquiry={setSelectedEnquiryId}
                onCreateQuotationFromEnquiry={handleCreateQuotationFromEnquiry}
                onOpenQuotation={openQuotation}
                onOpenClient={openClient}
                onMessagesRead={() => void loadWorkspaceBadges()}
              />
            )}

            {activeSection === 'clients' && (
              <AdminClientsView
                selectedClientId={selectedClientId}
                onSelectClient={setSelectedClientId}
                onOpenEnquiry={openEnquiry}
                onOpenQuotation={openQuotation}
                onOpenProject={openProject}
              />
            )}

            {activeSection === 'quotations' && (
              <AdminQuotationsView
                selectedQuotationId={selectedQuotationId}
                onSelectQuotation={setSelectedQuotationId}
                prefillEnquiry={prefillEnquiryForQuote}
                prefillMode={prefillQuotationMode}
                onConsumePrefillEnquiry={() => {
                  setPrefillEnquiryForQuote(null);
                  setPrefillQuotationMode('GENERATED');
                }}
                defaultCurrency={defaultCurrency}
              />
            )}

            {activeSection === 'projects' && (
              <AdminProjectsView
                selectedProjectId={selectedProjectId}
                onSelectProject={setSelectedProjectId}
                onOpenClient={openClient}
                onOpenQuotation={openQuotation}
                onOpenProjectMessages={openProjectMessages}
                defaultCurrency={defaultCurrency}
              />
            )}

            {activeSection === 'revenue' && <AdminRevenueView />}

            {activeSection === 'reviews' && <AdminReviewsView />}

            {activeSection === 'messages' && (
              <AdminMessagesView
                selectedThread={selectedMessageThread}
                onSelectThread={setSelectedMessageThread}
                onMessagesRead={() => void loadWorkspaceBadges()}
              />
            )}

            {activeSection === 'notifications' && (
              <AdminNotificationsView
                onOpenEnquiry={openEnquiry}
                onOpenQuotation={openQuotation}
                onOpenProject={openProject}
                onOpenProjectMessages={openProjectMessages}
                onUnreadCountChange={setUnreadNotifications}
              />
            )}

            {activeSection === 'gmail' && (
              <GmailWorkspacePage embedded onNavigate={onNavigate} />
            )}

            {activeSection === 'settings' && (
              <AdminSettingsView
                onLogout={handleLogout}
                onProfileUpdated={(updates) =>
                  setSession((prev) =>
                    prev
                      ? {
                          ...prev,
                          admin: {
                            ...prev.admin,
                            ...(updates.fullName
                              ? {fullName: updates.fullName}
                              : {}),
                            ...(updates.email ? {email: updates.email} : {}),
                            ...(updates.passwordChangedAt !== undefined
                              ? {passwordChangedAt: updates.passwordChangedAt}
                              : {}),
                          },
                        }
                      : null
                  )
                }
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
