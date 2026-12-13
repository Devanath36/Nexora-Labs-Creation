import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  HardDriveDownload,
  KeyRound,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  adminAuthService,
  type AdminSystemStatus,
} from '../../services/adminAuthService';
import {
  adminWorkspaceService,
  type ActiveSessionInfo,
  type WorkspaceSettings,
} from '../../services/adminWorkspaceService';
import {PasswordInput} from '../common/PasswordInput';
import {formatAdminDateTime} from './adminFormat';

interface AdminSettingsViewProps {
  onLogout: () => Promise<void>;
  onProfileUpdated: (updates: {
    fullName?: string;
    email?: string;
    passwordChangedAt?: string | null;
  }) => void;
}

interface SecurityEventRow {
  id: string;
  action: string;
  ip_address: string | null;
  created_at: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSecurityActionLabel(action: string): string {
  const map: Record<string, string> = {
    'admin.login_success': 'Administrator signed in',
    'admin.login_failed': 'Failed login attempt',
    'admin.email_changed': 'Login email updated',
    'admin.email_change_failed': 'Email change verification failed',
    'admin.password_changed': 'Password updated',
    'admin.password_change_failed': 'Password change verification failed',
    'admin.password_recovered': 'Password reset via recovery token',
    'admin.recovery_requested': 'Password recovery requested',
    'admin.other_sessions_revoked': 'Other active sessions revoked',
    'admin.session_revoked': 'Active session revoked',
  };
  return map[action] || action;
}

export function AdminSettingsView({
  onLogout,
  onProfileUpdated,
}: AdminSettingsViewProps) {
  const [adminEmail, setAdminEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [passwordChangedAt, setPasswordChangedAt] = useState<string | null>(
    null
  );
  const [workspaceSettings, setWorkspaceSettings] =
    useState<WorkspaceSettings | null>(null);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRow[]>([]);
  const [systemStatus, setSystemStatus] = useState<AdminSystemStatus | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Account Security — Change Login Email
  const [newLoginEmail, setNewLoginEmail] = useState('');
  const [emailVerifyPassword, setEmailVerifyPassword] = useState('');
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [emailSecurityMsg, setEmailSecurityMsg] = useState<string | null>(null);
  const [emailSecurityErr, setEmailSecurityErr] = useState<string | null>(null);

  // Account Security — Change Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSecurityMsg, setPasswordSecurityMsg] = useState<string | null>(
    null
  );
  const [passwordSecurityErr, setPasswordSecurityErr] = useState<string | null>(
    null
  );
  const [isRevokingOthers, setIsRevokingOthers] = useState(false);

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [settingsRes, sysRes] = await Promise.all([
        adminWorkspaceService.getSettings(),
        adminAuthService.getSystemStatus(),
      ]);
      setAdminEmail(settingsRes.profile.email);
      setFullName(settingsRes.profile.fullName);
      setPasswordChangedAt(settingsRes.profile.passwordChangedAt ?? null);
      setWorkspaceSettings(settingsRes.workspaceSettings);
      setSessions(settingsRes.sessions);
      setSecurityEvents(settingsRes.securityEvents || []);
      setSystemStatus(sysRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load workspace settings.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!workspaceSettings || isSaving) return;
    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await adminWorkspaceService.updateSettings({
        fullName: fullName.trim(),
        ...workspaceSettings,
      });
      setWorkspaceSettings(res.workspaceSettings);
      onProfileUpdated({fullName: res.profile.fullName});
      setMessage('Studio profile and workspace settings saved.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangeLoginEmail = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isChangingEmail) return;
    setEmailSecurityMsg(null);
    setEmailSecurityErr(null);
    setIsChangingEmail(true);

    try {
      const res = await adminAuthService.changeEmail({
        newEmail: newLoginEmail.trim(),
        currentPassword: emailVerifyPassword,
      });
      setAdminEmail(res.admin.email);
      setNewLoginEmail('');
      setEmailVerifyPassword('');
      onProfileUpdated({email: res.admin.email});
      setEmailSecurityMsg(res.message);
      await loadSettings();
    } catch (err) {
      setEmailSecurityErr(
        err instanceof Error ? err.message : 'Unable to change login email.'
      );
    } finally {
      setIsChangingEmail(false);
    }
  };

  const handleChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isChangingPassword) return;
    setPasswordSecurityMsg(null);
    setPasswordSecurityErr(null);

    if (newPassword !== confirmNewPassword) {
      setPasswordSecurityErr('New password and confirmation do not match.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await adminAuthService.changePassword({
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordChangedAt(res.passwordChangedAt);
      onProfileUpdated({passwordChangedAt: res.passwordChangedAt});
      setPasswordSecurityMsg(res.message);
      await loadSettings();
    } catch (err) {
      setPasswordSecurityErr(
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setMessage(null);
    setError(null);
    try {
      await adminWorkspaceService.revokeSession(sessionId);
      setMessage('Session revoked.');
      await loadSettings();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to revoke session.'
      );
    }
  };

  const handleRevokeOtherSessions = async () => {
    if (isRevokingOthers) return;
    setIsRevokingOthers(true);
    setMessage(null);
    setError(null);
    try {
      const res = await adminWorkspaceService.revokeOtherSessions();
      setMessage(
        res.revokedCount > 0
          ? `Revoked ${res.revokedCount} other active administrator session(s).`
          : 'No other active sessions found.'
      );
      await loadSettings();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to revoke other sessions.'
      );
    } finally {
      setIsRevokingOthers(false);
    }
  };

  const handleCreateBackup = async () => {
    if (isBackingUp) return;
    setIsBackingUp(true);
    setMessage(null);
    setError(null);
    try {
      const res = await adminAuthService.createBackup();
      setSystemStatus((prev) =>
        prev ? {...prev, backups: res.backups} : prev
      );
      setMessage(
        `SQLite backup created: ${res.backup.fileName} (${formatBytes(
          res.backup.sizeBytes
        )})`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create SQLite backup.'
      );
    } finally {
      setIsBackingUp(false);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none';

  if (isLoading || !workspaceSettings) {
    return (
      <div className="rounded-xl border border-border-grey bg-graphite p-6 text-xs text-soft-grey">
        Loading workspace settings...
      </div>
    );
  }

  const otherSessionCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-warm-white">
          Workspace Settings &amp; Account Security
        </h2>
        <p className="mt-1 text-xs text-soft-grey">
          Manage administrator credentials, active sessions, studio profile,
          notifications, and database backups.
        </p>
      </div>

      {message && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-gold/50 bg-graphite p-3.5 text-xs text-warm-white"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-gold"
            aria-hidden="true"
          />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-200"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      {/* Account Security Section */}
      <div className="space-y-5 rounded-xl border border-gold/30 bg-graphite p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-grey pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gold/40 bg-obsidian text-gold">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-warm-white">
                Account Security
              </h3>
              <p className="mt-0.5 text-xs text-soft-grey">
                Update your Studio Control login email, rotate your password, or
                review recent security activity.
              </p>
            </div>
          </div>

          <div className="grid w-full grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:w-auto">
            <div className="min-w-0 rounded-lg border border-border-grey bg-obsidian px-3.5 py-2">
              <p className="text-[11px] text-soft-grey">
                Registered Login Email
              </p>
              <p className="mt-0.5 break-all font-mono font-semibold text-gold">
                {adminEmail}
              </p>
            </div>
            <div className="min-w-0 rounded-lg border border-border-grey bg-obsidian px-3.5 py-2">
              <p className="text-[11px] text-soft-grey">Last Password Change</p>
              <p className="mt-0.5 font-mono text-warm-white tabular-nums">
                {passwordChangedAt
                  ? formatAdminDateTime(passwordChangedAt)
                  : 'Not changed since setup'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Change Login Email */}
          <form
            onSubmit={handleChangeLoginEmail}
            className="space-y-3.5 rounded-xl border border-border-grey bg-charcoal p-4"
          >
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-gold" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-warm-white">
                Change Login Email
              </h4>
            </div>
            <p className="text-[11px] text-soft-grey">
              Updates your Studio Control sign-in identifier on the existing
              administrator account. Current password required.
            </p>

            {emailSecurityMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-gold/50 bg-obsidian p-2.5 text-xs text-gold-champagne"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>{emailSecurityMsg}</span>
              </div>
            )}

            {emailSecurityErr && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-400/50 bg-red-950/60 p-2.5 text-xs text-red-100"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-200"
                  aria-hidden="true"
                />
                <span>{emailSecurityErr}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-current-login-email"
                className="block text-xs font-semibold text-warm-white"
              >
                Current Login Email
              </label>
              <input
                id="admin-current-login-email"
                type="email"
                disabled
                value={adminEmail}
                className={`${inputClass} opacity-70`}
              />
            </div>

            <div>
              <label
                htmlFor="admin-new-login-email"
                className="block text-xs font-semibold text-warm-white"
              >
                New Login Email
              </label>
              <input
                id="admin-new-login-email"
                type="email"
                required
                autoComplete="email"
                value={newLoginEmail}
                onChange={(e) => setNewLoginEmail(e.target.value)}
                placeholder="new-admin@domain.com"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="admin-email-verify-password"
                className="block text-xs font-semibold text-warm-white"
              >
                Current Password (Verification)
              </label>
              <PasswordInput
                id="admin-email-verify-password"
                required
                autoComplete="current-password"
                value={emailVerifyPassword}
                onChange={(e) => setEmailVerifyPassword(e.target.value)}
                placeholder="Enter current password"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={isChangingEmail}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isChangingEmail ? 'Updating Email...' : 'Update Login Email'}
              </span>
            </button>
          </form>

          {/* Change Password */}
          <form
            onSubmit={handleChangePassword}
            className="space-y-3.5 rounded-xl border border-border-grey bg-charcoal p-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-gold" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-warm-white">
                Change Password
              </h4>
            </div>
            <p className="text-[11px] text-soft-grey">
              Minimum 10 characters including uppercase, lowercase, number, and
              special symbol. All other active sessions are signed out
              automatically.
            </p>

            {passwordSecurityMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-gold/50 bg-obsidian p-2.5 text-xs text-gold-champagne"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold"
                  aria-hidden="true"
                />
                <span>{passwordSecurityMsg}</span>
              </div>
            )}

            {passwordSecurityErr && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-400/50 bg-red-950/60 p-2.5 text-xs text-red-100"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-200"
                  aria-hidden="true"
                />
                <span>{passwordSecurityErr}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-sec-current-password"
                className="block text-xs font-semibold text-warm-white"
              >
                Current Password
              </label>
              <PasswordInput
                id="admin-sec-current-password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="admin-sec-new-password"
                className="block text-xs font-semibold text-warm-white"
              >
                New Password
              </label>
              <PasswordInput
                id="admin-sec-new-password"
                required
                minLength={10}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="10+ chars with symbol & number"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="admin-sec-confirm-password"
                className="block text-xs font-semibold text-warm-white"
              >
                Confirm New Password
              </label>
              <PasswordInput
                id="admin-sec-confirm-password"
                required
                minLength={10}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={isChangingPassword}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gold bg-obsidian px-4 py-2 text-xs font-semibold text-gold hover:bg-graphite disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isChangingPassword ? 'Updating Password...' : 'Update Password'}
              </span>
            </button>
          </form>
        </div>

        {/* Recent Security Activity */}
        {securityEvents.length > 0 && (
          <div className="rounded-xl border border-border-grey bg-charcoal p-4">
            <h4 className="font-display text-xs font-bold tracking-wider text-gold uppercase">
              Recent Account Security Activity
            </h4>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {securityEvents.slice(0, 6).map((evt) => (
                <div
                  key={evt.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-warm-white">
                      {formatSecurityActionLabel(evt.action)}
                    </p>
                    <p className="font-mono text-[10px] text-soft-grey">
                      {evt.ip_address || 'server'}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-soft-grey tabular-nums">
                    {formatAdminDateTime(evt.created_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveSettings}
          className="space-y-4 rounded-xl border border-border-grey bg-graphite p-5 lg:col-span-7"
        >
          <h3 className="font-display text-base font-bold text-warm-white">
            Administrator &amp; Studio Profile
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Administrator Email
              </label>
              <input
                type="text"
                disabled
                value={adminEmail}
                className={`${inputClass} opacity-70`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Display Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Business Brand Name
              </label>
              <input
                type="text"
                value={workspaceSettings.businessName}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    businessName: e.target.value,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Parent Brand
              </label>
              <input
                type="text"
                value={workspaceSettings.parentBrand}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    parentBrand: e.target.value,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Studio Contact Email
              </label>
              <input
                type="email"
                value={workspaceSettings.contactEmail}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    contactEmail: e.target.value,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Default Quotation Currency
              </label>
              <select
                value={workspaceSettings.defaultCurrency}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    defaultCurrency: e.target
                      .value as WorkspaceSettings['defaultCurrency'],
                  })
                }
                className={inputClass}
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border-t border-border-grey pt-4 text-xs">
            <p className="font-semibold text-warm-white">
              Notification Preferences
            </p>
            <label className="flex items-center gap-2 text-soft-grey">
              <input
                type="checkbox"
                checked={workspaceSettings.notifyNewEnquiry}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    notifyNewEnquiry: e.target.checked,
                  })
                }
                className="accent-gold"
              />
              <span>Create alert on new public enquiries</span>
            </label>
            <label className="flex items-center gap-2 text-soft-grey">
              <input
                type="checkbox"
                checked={workspaceSettings.notifyQuotationActivity}
                onChange={(e) =>
                  setWorkspaceSettings({
                    ...workspaceSettings,
                    notifyQuotationActivity: e.target.checked,
                  })
                }
                className="accent-gold"
              />
              <span>
                Alert on client quotation views, acceptances &amp; revisions
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isSaving ? 'Saving...' : 'Save Workspace Settings'}</span>
          </button>
        </form>

        {/* Database & Session Security */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-border-grey bg-graphite p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-gold" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-warm-white">
                  Database &amp; Backups
                </h3>
              </div>
              <button
                type="button"
                disabled={isBackingUp}
                onClick={() => void handleCreateBackup()}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-gold px-3 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <HardDriveDownload
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                <span>{isBackingUp ? 'Backing up...' : 'Backup'}</span>
              </button>
            </div>

            {systemStatus && (
              <dl className="mt-4 space-y-2 rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-soft-grey">Engine</dt>
                  <dd className="font-mono text-warm-white">
                    {systemStatus.database.engine}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-soft-grey">Migration Version</dt>
                  <dd className="font-mono text-gold">
                    v{systemStatus.database.migrationVersion}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-soft-grey">SMTP Delivery</dt>
                  <dd className="text-warm-white">
                    {systemStatus.smtpConfigured
                      ? 'Configured via Secret'
                      : 'Optional (Not Set)'}
                  </dd>
                </div>
              </dl>
            )}

            {systemStatus?.database.ephemeralWarning && (
              <p className="mt-3 rounded-lg border border-amber-400/40 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
                {systemStatus.database.ephemeralWarning}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border-grey bg-graphite p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-warm-white">
                Active Admin Sessions ({sessions.length})
              </h3>
              <div className="flex items-center gap-2">
                {otherSessionCount > 0 && (
                  <button
                    type="button"
                    disabled={isRevokingOthers}
                    onClick={() => void handleRevokeOtherSessions()}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-400/50 px-2.5 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-950/60 disabled:opacity-60 cursor-pointer"
                  >
                    <span>
                      {isRevokingOthers
                        ? 'Revoking...'
                        : `Revoke Others (${otherSessionCount})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-gold px-3 py-1 text-xs font-semibold text-warm-white hover:bg-obsidian cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
            <div className="mt-3 space-y-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-warm-white">
                      {s.isCurrent ? 'Current Session' : 'Other Session'} ·{' '}
                      {s.ip_address || 'unknown'}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-soft-grey">
                      Expires {formatAdminDateTime(s.expires_at)}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      aria-label="Revoke session"
                      className="rounded border border-red-400/40 px-2 py-1 text-[11px] text-red-200 hover:bg-red-950/60 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
