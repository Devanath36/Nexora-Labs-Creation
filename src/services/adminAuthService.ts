import {apiUrl} from '../config/apiBase';

export interface AdminUserProfile {
  id: string;
  email: string;
  fullName: string;
  role: string;
  passwordChangedAt?: string | null;
}

export interface AdminAuthSession {
  authenticated: boolean;
  admin: AdminUserProfile;
  csrfToken: string;
  expiresAt: string;
}

export interface AdminSystemStatus {
  database: {
    engine: string;
    driver: string;
    dbPath: string;
    ephemeralWarning: string | null;
    migrationVersion: number;
    appliedMigrations: string[];
  };
  counts: {
    admins: number;
    clients: number;
    enquiries: number;
    quotations: number;
    projects: number;
    notifications: number;
  };
  backups: Array<{
    fileName: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  smtpConfigured: boolean;
}

// Stored strictly in memory (never in localStorage or sessionStorage)
let inMemoryCsrfToken: string | null = null;

export function getAdminCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

async function parseApiJson<T>(res: Response, fallback: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = (await res.json().catch(() => ({}))) as T & {error?: string};
    if (!res.ok) {
      throw new Error(data.error || fallback);
    }
    return data;
  }

  const text = await res.text().catch(() => '');
  let parsed: (T & {error?: string}) | null = null;
  if (text.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(text) as T & {error?: string};
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    if (parsed?.error) {
      throw new Error(parsed.error);
    }
    if (res.status === 404) {
      throw new Error(
        'Backend authentication endpoint returned 404 (not JSON). Ensure the Express server is deployed and VITE_API_BASE_URL or /api proxy rewrites are configured.'
      );
    }
    throw new Error(fallback);
  }

  if (!parsed) {
    throw new Error(
      'Received an unexpected non-JSON response from the authentication endpoint.'
    );
  }
  return parsed;
}

export const adminAuthService = {
  async getStatus(): Promise<{setupRequired: boolean}> {
    const res = await fetch(apiUrl('/api/admin/auth/status'), {
      credentials: 'include',
    });
    return parseApiJson<{setupRequired: boolean}>(
      res,
      'Unable to check studio workspace status.'
    );
  },

  async getSession(): Promise<AdminAuthSession | null> {
    const res = await fetch(apiUrl('/api/admin/auth/me'), {
      credentials: 'include',
    });
    if (res.status === 401 || res.status === 403) {
      inMemoryCsrfToken = null;
      return null;
    }
    const data = await parseApiJson<AdminAuthSession>(
      res,
      'Unable to verify administrator session.'
    );
    inMemoryCsrfToken = data.csrfToken || null;
    return data;
  },

  async setupInitialAdmin(payload: {
    email: string;
    fullName: string;
    password: string;
  }): Promise<AdminAuthSession> {
    const res = await fetch(apiUrl('/api/admin/auth/setup'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await parseApiJson<{
      admin: AdminUserProfile;
      csrfToken: string;
      expiresAt: string;
    }>(res, 'Initial administrator setup failed.');
    inMemoryCsrfToken = data.csrfToken;
    return {
      authenticated: true,
      admin: data.admin,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
    };
  },

  async login(payload: {
    email: string;
    password: string;
  }): Promise<AdminAuthSession> {
    const res = await fetch(apiUrl('/api/admin/auth/login'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await parseApiJson<{
      admin: AdminUserProfile;
      csrfToken: string;
      expiresAt: string;
    }>(res, 'Sign in failed.');
    inMemoryCsrfToken = data.csrfToken;
    return {
      authenticated: true,
      admin: data.admin,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
    };
  },

  async logout(): Promise<void> {
    const csrf = inMemoryCsrfToken;
    try {
      await fetch(apiUrl('/api/admin/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(csrf ? {'X-CSRF-Token': csrf} : {}),
        },
      });
    } finally {
      inMemoryCsrfToken = null;
    }
  },

  async changeEmail(payload: {
    newEmail: string;
    currentPassword: string;
  }): Promise<{
    ok: boolean;
    admin: AdminUserProfile;
    message: string;
  }> {
    const csrf = inMemoryCsrfToken;
    const res = await fetch(apiUrl('/api/admin/auth/change-email'), {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? {'X-CSRF-Token': csrf} : {}),
      },
      body: JSON.stringify(payload),
    });
    return parseApiJson(res, 'Unable to update administrator email.');
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{
    ok: boolean;
    csrfToken: string;
    expiresAt: string;
    passwordChangedAt: string;
    revokedOtherSessions: number;
    message: string;
  }> {
    const csrf = inMemoryCsrfToken;
    const res = await fetch(apiUrl('/api/admin/auth/change-password'), {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? {'X-CSRF-Token': csrf} : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await parseApiJson<{
      ok: boolean;
      csrfToken: string;
      expiresAt: string;
      passwordChangedAt: string;
      revokedOtherSessions: number;
      message: string;
    }>(res, 'Unable to update administrator password.');
    if (data.csrfToken) {
      inMemoryCsrfToken = data.csrfToken;
    }
    return data;
  },

  async forgotPassword(email: string): Promise<{ok: boolean; message: string}> {
    const res = await fetch(apiUrl('/api/admin/auth/forgot-password'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({email}),
    });
    return parseApiJson(res, 'Unable to process recovery request.');
  },

  async validateRecoveryToken(token: string): Promise<{
    valid: boolean;
    maskedEmail: string;
    expiresAt: string;
  }> {
    const res = await fetch(
      apiUrl(`/api/admin/auth/recovery/${encodeURIComponent(token)}`),
      {
        credentials: 'include',
      }
    );
    return parseApiJson(res, 'Invalid or expired recovery link.');
  },

  async resetPasswordWithRecoveryToken(payload: {
    token: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ok: boolean; message: string}> {
    const res = await fetch(apiUrl('/api/admin/auth/recovery/reset'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return parseApiJson(res, 'Unable to reset administrator password.');
  },

  async getSystemStatus(): Promise<AdminSystemStatus> {
    const res = await fetch(apiUrl('/api/admin/system/status'), {
      credentials: 'include',
    });
    return parseApiJson<AdminSystemStatus>(
      res,
      'Unable to load studio system status.'
    );
  },

  async createBackup(): Promise<{
    backup: {fileName: string; sizeBytes: number; createdAt: string};
    backups: AdminSystemStatus['backups'];
  }> {
    const csrf = inMemoryCsrfToken;
    const res = await fetch(apiUrl('/api/admin/system/backup'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(csrf ? {'X-CSRF-Token': csrf} : {}),
      },
    });
    return parseApiJson(res, 'Unable to create database backup.');
  },
};
