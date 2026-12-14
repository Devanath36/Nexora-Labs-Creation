import {apiUrl} from '../config/apiBase';
import type {
  AdminNotificationItem,
  AdminQuotationStatus,
  MessageAttachmentItem,
  MilestoneStatus,
  ProjectStatus,
  QuotationLineItemRow,
  QuotationPaymentTerms,
  QuotationResponseRow,
  TaskPriority,
  TaskStatus,
} from './adminWorkspaceService';

export interface ClientPortalUser {
  accountId: string;
  clientId: string;
  email: string;
  fullName: string;
  phone: string | null;
  company: string | null;
}

export interface ClientPortalSession {
  client: ClientPortalUser;
  csrfToken: string;
  expiresAt: string;
  linkedEnquiryReference?: string;
  enquiryLinkError?: string;
}

export interface ClientPortalProjectSummary {
  id: string;
  project_ref: string;
  quotation_id: string | null;
  title: string;
  description: string | null;
  scope: string | null;
  status: ProjectStatus;
  progress_percent: number;
  start_date: string | null;
  deadline: string | null;
  budget_minor: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  quote_number: string | null;
  milestone_count: number;
  completed_milestones: number;
  task_count?: number;
  completed_tasks?: number;
  overdue_tasks: number;
  unread_messages: number;
}

export interface ClientTimelineStage {
  key: string;
  label: string;
  completed: boolean;
  active: boolean;
  timestamp: string | null;
}

export interface ClientPortalProjectDetail {
  project: ClientPortalProjectSummary & {delivery_notes: string | null};
  milestones: Array<{
    id: string;
    title: string;
    description: string | null;
    start_date: string | null;
    due_date: string | null;
    status: MilestoneStatus;
    completion_percent: number;
    sort_order: number;
    completed_at: string | null;
    created_at: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    priority: TaskPriority;
    assigned_to: string | null;
    due_date: string | null;
    status: TaskStatus;
    is_overdue: boolean;
    completed_at: string | null;
    created_at: string;
    updated_at: string;
  }>;
  activityLogs: Array<{
    id: string;
    entity_type: string;
    action: string;
    summary: string;
    actor_type: string;
    created_at: string;
  }>;
  timelineStages: ClientTimelineStage[];
}

export interface ClientPortalQuotationSummary {
  id: string;
  quote_number: string;
  enquiry_reference?: string | null;
  title: string;
  requested_service: string | null;
  current_version: number;
  status: AdminQuotationStatus;
  pdf_mode?: 'GENERATED' | 'UPLOADED';
  pdf_original_name?: string | null;
  pdf_size_bytes?: number | null;
  client_message?: string | null;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  total_amount_minor: number;
  valid_until: string | null;
  sent_at: string | null;
  submitted_at?: string | null;
  responded_at: string | null;
  accepted_version: number | null;
  total_messages?: number;
  unread_messages?: number;
  created_at: string;
  updated_at?: string;
}

export interface ClientPortalQuotationVersionRow {
  version_number: number;
  change_summary: string | null;
  pdf_mode: 'GENERATED' | 'UPLOADED';
  pdf_original_name: string | null;
  pdf_size_bytes: number | null;
  client_message: string | null;
  submitted_at: string | null;
  created_at: string;
  total_amount_minor: number | null;
  currency: string | null;
}

export interface ClientPortalEnquiryItem {
  reference_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  company_or_organization: string | null;
  project_name: string | null;
  service_interest: string;
  budget_range: string;
  target_timeline: string;
  project_summary: string;
  status: string;
  submitted_at: string;
  updated_at: string;
  total_messages?: number;
  unread_messages?: number;
  last_message_preview?: string | null;
  last_message_at?: string | null;
}

export interface ClientPortalEnquiryDetail {
  enquiry: ClientPortalEnquiryItem;
  statusHistory: Array<{
    from_status: string | null;
    to_status: string;
    note: string | null;
    created_at: string;
  }>;
  messages: ClientPortalMessageItem[];
}

export interface ClientPortalConversationItem {
  thread_type?: 'project' | 'enquiry';
  thread_id: string;
  project_id: string | null;
  enquiry_reference?: string | null;
  project_ref: string;
  project_title: string;
  project_status: string;
  reference_code: string;
  thread_title: string;
  thread_status: string;
  last_message_at: string | null;
  total_messages: number;
  unread_count: number;
  last_message_preview: string | null;
}

export interface ClientPortalMessageItem {
  id: string;
  conversation_id?: string | null;
  project_id?: string | null;
  sender_type: 'admin' | 'client';
  sender_label: string;
  body: string;
  read_by_admin: number;
  read_by_client: number;
  created_at: string;
  attachments: MessageAttachmentItem[];
}

let activeClientCsrfToken: string | null = null;

export function setClientCsrfToken(token: string | null) {
  activeClientCsrfToken = token;
}

async function portalRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.body ? {'Content-Type': 'application/json'} : {}),
    ...(method !== 'GET' && method !== 'HEAD' && activeClientCsrfToken
      ? {'X-CSRF-Token': activeClientCsrfToken}
      : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(apiUrl(path), {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & {error?: string};
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}

export const clientPortalService = {
  async getSession(): Promise<ClientPortalSession | null> {
    const res = await fetch(apiUrl('/api/portal/auth/session'), {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      activeClientCsrfToken = null;
      return null;
    }
    const data = (await res.json()) as {
      authenticated: boolean;
      client?: ClientPortalUser;
      csrfToken?: string;
      expiresAt?: string;
    };
    if (!data.authenticated || !data.client || !data.csrfToken) {
      activeClientCsrfToken = null;
      return null;
    }
    activeClientCsrfToken = data.csrfToken;
    return {
      client: data.client,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt || '',
    };
  },

  async login(payload: {
    email: string;
    password: string;
    enquiryReference?: string;
  }): Promise<ClientPortalSession> {
    const data = await portalRequest<{
      authenticated: boolean;
      client: ClientPortalUser;
      csrfToken: string;
      expiresAt: string;
      linkedEnquiryReference?: string;
      enquiryLinkError?: string;
    }>('/api/portal/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    activeClientCsrfToken = data.csrfToken;
    return {
      client: data.client,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
      linkedEnquiryReference: data.linkedEnquiryReference,
      enquiryLinkError: data.enquiryLinkError,
    };
  },

  async register(payload: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    company?: string;
    enquiryReference?: string;
  }): Promise<ClientPortalSession> {
    const data = await portalRequest<{
      authenticated: boolean;
      client: ClientPortalUser;
      csrfToken: string;
      expiresAt: string;
      linkedEnquiryReference?: string;
      enquiryLinkError?: string;
    }>('/api/portal/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    activeClientCsrfToken = data.csrfToken;
    return {
      client: data.client,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
      linkedEnquiryReference: data.linkedEnquiryReference,
      enquiryLinkError: data.enquiryLinkError,
    };
  },

  validateInviteToken(token: string) {
    return portalRequest<{
      valid: boolean;
      email: string;
      fullName: string;
      company: string | null;
      phone: string | null;
      expiresAt: string;
    }>(`/api/portal/auth/invite/${encodeURIComponent(token)}`);
  },

  async acceptInvite(payload: {
    token: string;
    password: string;
    fullName?: string;
    phone?: string;
    company?: string;
    enquiryReference?: string;
  }): Promise<ClientPortalSession> {
    const data = await portalRequest<{
      authenticated: boolean;
      client: ClientPortalUser;
      csrfToken: string;
      expiresAt: string;
      linkedEnquiryReference?: string;
      enquiryLinkError?: string;
    }>('/api/portal/auth/invite/accept', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    activeClientCsrfToken = data.csrfToken;
    return {
      client: data.client,
      csrfToken: data.csrfToken,
      expiresAt: data.expiresAt,
      linkedEnquiryReference: data.linkedEnquiryReference,
      enquiryLinkError: data.enquiryLinkError,
    };
  },

  forgotPassword(email: string) {
    return portalRequest<{ok: boolean; message: string}>(
      '/api/portal/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({email}),
      }
    );
  },

  resetPassword(token: string, newPassword: string) {
    return portalRequest<{ok: boolean; message: string}>(
      '/api/portal/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({token, newPassword}),
      }
    );
  },

  async logout(): Promise<void> {
    try {
      await portalRequest('/api/portal/auth/logout', {method: 'POST'});
    } finally {
      activeClientCsrfToken = null;
    }
  },

  getDashboard() {
    return portalRequest<{
      client: ClientPortalUser;
      stats: {
        totalEnquiries: number;
        totalProjects: number;
        activeProjects: number;
        completedProjects: number;
        totalQuotations: number;
        unreadMessages: number;
        unreadEnquiryReplies: number;
        unreadNotifications: number;
      };
      enquiries: ClientPortalEnquiryItem[];
      projects: ClientPortalProjectSummary[];
      recentNotifications: AdminNotificationItem[];
    }>('/api/portal/dashboard');
  },

  linkEnquiry(referenceId: string) {
    return portalRequest<{ok: boolean; referenceId: string}>(
      '/api/portal/enquiries/link',
      {
        method: 'POST',
        body: JSON.stringify({referenceId}),
      }
    );
  },

  listEnquiries() {
    return portalRequest<{enquiries: ClientPortalEnquiryItem[]}>(
      '/api/portal/enquiries'
    );
  },

  getEnquiryDetail(referenceId: string) {
    return portalRequest<ClientPortalEnquiryDetail>(
      `/api/portal/enquiries/${encodeURIComponent(referenceId)}`
    );
  },

  sendEnquiryMessage(
    referenceId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return portalRequest<{message: ClientPortalMessageItem}>(
      `/api/portal/enquiries/${encodeURIComponent(referenceId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getProfile() {
    return portalRequest<{
      profile: {
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        company: string | null;
        created_at: string;
        last_login_at: string | null;
      };
    }>('/api/portal/profile');
  },

  updateProfile(payload: {fullName: string; phone?: string; company?: string}) {
    return portalRequest<{
      profile: {
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        company: string | null;
      };
    }>('/api/portal/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  changePassword(currentPassword: string, newPassword: string) {
    return portalRequest<{ok: boolean; message: string}>(
      '/api/portal/profile/change-password',
      {
        method: 'POST',
        body: JSON.stringify({currentPassword, newPassword}),
      }
    );
  },

  listProjects() {
    return portalRequest<{projects: ClientPortalProjectSummary[]}>(
      '/api/portal/projects'
    );
  },

  getProjectDetail(projectId: string) {
    return portalRequest<ClientPortalProjectDetail>(
      `/api/portal/projects/${encodeURIComponent(projectId)}`
    );
  },

  listQuotations() {
    return portalRequest<{quotations: ClientPortalQuotationSummary[]}>(
      '/api/portal/quotations'
    );
  },

  getQuotationDetail(quotationId: string) {
    return portalRequest<{
      quotation: ClientPortalQuotationSummary & {
        scope_summary: string;
        project_description: string | null;
        expected_timeline: string | null;
        estimated_completion_date: string | null;
        assumptions: string | null;
        exclusions: string | null;
        subtotal_minor: number;
        discount_type: string;
        discount_value: number;
        discount_amount_minor: number;
        tax_rate: number;
        tax_amount_minor: number;
        paymentTerms: QuotationPaymentTerms;
      };
      items: QuotationLineItemRow[];
      responses: QuotationResponseRow[];
      versions: ClientPortalQuotationVersionRow[];
      messages: ClientPortalMessageItem[];
    }>(`/api/portal/quotations/${encodeURIComponent(quotationId)}`);
  },

  getQuotationPdfUrl(
    quotationId: string,
    opts?: {version?: number; disposition?: 'inline' | 'attachment'}
  ) {
    const params = new URLSearchParams();
    if (opts?.version) params.set('version', String(opts.version));
    if (opts?.disposition) params.set('disposition', opts.disposition);
    const qs = params.toString();
    return apiUrl(`/api/portal/quotations/${encodeURIComponent(quotationId)}/pdf${qs ? `?${qs}` : ''}`);
  },

  sendQuotationMessage(
    quotationId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return portalRequest<{message: ClientPortalMessageItem}>(
      `/api/portal/quotations/${encodeURIComponent(quotationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  acceptQuotation(quotationId: string, note?: string) {
    return portalRequest<{
      ok: boolean;
      status: AdminQuotationStatus;
      acceptedVersion: number;
      respondedAt: string;
    }>(`/api/portal/quotations/${encodeURIComponent(quotationId)}/accept`, {
      method: 'POST',
      body: JSON.stringify({confirmed: true, note}),
    });
  },

  requestQuotationRevision(quotationId: string, message: string) {
    return portalRequest<{
      ok: boolean;
      status: AdminQuotationStatus;
      respondedAt: string;
    }>(
      `/api/portal/quotations/${encodeURIComponent(quotationId)}/revision`,
      {
        method: 'POST',
        body: JSON.stringify({message}),
      }
    );
  },

  rejectQuotation(quotationId: string, reason: string) {
    return portalRequest<{
      ok: boolean;
      status: AdminQuotationStatus;
      respondedAt: string;
    }>(`/api/portal/quotations/${encodeURIComponent(quotationId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({reason}),
    });
  },

  listConversations() {
    return portalRequest<{conversations: ClientPortalConversationItem[]}>(
      '/api/portal/messages/conversations'
    );
  },

  getEnquiryMessages(referenceId: string) {
    return portalRequest<{
      enquiry: {
        reference_id: string;
        title: string;
        status: string;
        service_interest: string;
        project_summary: string;
        submitted_at: string;
      };
      messages: ClientPortalMessageItem[];
    }>(`/api/portal/messages/enquiries/${encodeURIComponent(referenceId)}`);
  },

  sendEnquiryThreadMessage(
    referenceId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return portalRequest<{message: ClientPortalMessageItem}>(
      `/api/portal/messages/enquiries/${encodeURIComponent(referenceId)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getProjectMessages(projectId: string) {
    return portalRequest<{
      project: {
        id: string;
        project_ref: string;
        title: string;
        status: ProjectStatus;
      };
      messages: ClientPortalMessageItem[];
    }>(`/api/portal/messages/projects/${encodeURIComponent(projectId)}`);
  },

  sendProjectMessage(
    projectId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return portalRequest<{message: ClientPortalMessageItem}>(
      `/api/portal/messages/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  listNotifications() {
    return portalRequest<{
      notifications: AdminNotificationItem[];
      unreadCount: number;
    }>('/api/portal/notifications');
  },

  markNotificationRead(id: string) {
    return portalRequest<{ok: boolean}>(
      `/api/portal/notifications/${encodeURIComponent(id)}/read`,
      {method: 'PATCH'}
    );
  },

  markAllNotificationsRead() {
    return portalRequest<{ok: boolean}>('/api/portal/notifications/read-all', {
      method: 'POST',
    });
  },
};
