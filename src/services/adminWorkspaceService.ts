import {apiUrl} from '../config/apiBase';
import {getAdminCsrfToken} from './adminAuthService';

export const ADMIN_ENQUIRY_STATUSES = [
  'NEW',
  'REVIEWED',
  'IN_DISCUSSION',
  'QUOTATION_PENDING',
  'QUOTATION_SENT',
  'APPROVED',
  'REJECTED',
  'CLOSED',
] as const;

export type AdminEnquiryStatus = (typeof ADMIN_ENQUIRY_STATUSES)[number];

export const ADMIN_QUOTATION_STATUSES = [
  'DRAFT',
  'SENT',
  'VIEWED',
  'REVISION_REQUESTED',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
] as const;

export type AdminQuotationStatus = (typeof ADMIN_QUOTATION_STATUSES)[number];

export const CLIENT_STATUSES = [
  'LEAD',
  'ACTIVE',
  'COMPLETED',
  'INACTIVE',
] as const;

export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export interface CurrencyRevenueBucket {
  currency: string;
  quotedTotalMinor: number;
  agreedTotalMinor: number;
  advanceTotalMinor: number;
  receivedRevenueMinor: number;
  pendingPaymentsMinor: number;
  invoiceCount: number;
  paidInvoiceCount: number;
  overdueInvoiceCount: number;
}

export interface OverviewStats {
  totalEnquiries: number;
  newEnquiries: number;
  reviewedEnquiries: number;
  pendingEnquiries: number;
  totalClients: number;
  activeClients: number;
  totalQuotations: number;
  draftQuotations: number;
  sentQuotations: number;
  pendingClientResponses: number;
  approvedQuotations: number;
  rejectedQuotations: number;
  revisionRequestedQuotations: number;
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
  totalWebsiteVisitors: number;
  uniqueWebsiteVisitors: number;
  unreadMessages: number;
  unreadNotifications: number;
  defaultCurrency: 'INR' | 'USD' | 'EUR' | 'GBP';
  revenueByCurrency: Record<string, CurrencyRevenueBucket>;
}

export interface RecentFeedbackSummaryItem {
  id: string;
  client_name: string;
  project_name: string;
  rating: number;
  feedback_text: string;
  review_date: string;
  permission_to_publish: number;
  publication_status: ReviewPublicationStatus;
}

export interface AdminEnquiryItem {
  id: string;
  reference_id: string;
  client_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  company_or_organization: string | null;
  project_name: string | null;
  service_interest: string;
  budget_range: string;
  target_timeline: string | null;
  project_summary: string;
  status: AdminEnquiryStatus;
  smtp_message_id: string | null;
  client_ack_sent: number;
  submitted_at: string;
  updated_at: string;
  client_record_name?: string | null;
  total_messages?: number;
  unread_messages?: number;
  last_message_preview?: string | null;
  last_message_at?: string | null;
}

export interface AdminEnquiryStatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  changed_by_email: string | null;
  created_at: string;
}

export interface AdminClientItem {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  secondary_contact: string | null;
  company: string | null;
  status: ClientStatus;
  project_requirements: string | null;
  communication_notes: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  total_enquiries?: number;
  first_enquiry_date?: string | null;
  last_enquiry_date?: string | null;
  total_quotations?: number;
  total_projects?: number;
  portal_status?: 'ACTIVE' | 'INVITED' | 'NOT_INVITED';
  last_portal_login_at?: string | null;
}

export const PROJECT_STATUSES = [
  'NEW_ENQUIRY',
  'REQUIREMENT_DISCUSSION',
  'PROPOSAL_SENT',
  'APPROVED',
  'IN_PROGRESS',
  'REVIEW',
  'COMPLETED',
  'CANCELLED',
] as const;

export const LEGACY_PROJECT_STATUSES = [
  'NOT_STARTED',
  'ON_HOLD',
  'UNDER_REVIEW',
] as const;

export type ProjectStatus =
  | (typeof PROJECT_STATUSES)[number]
  | (typeof LEGACY_PROJECT_STATUSES)[number];

export const MILESTONE_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
] as const;

export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const TASK_STATUSES = [
  'TODO',
  'IN_PROGRESS',
  'REVIEW',
  'COMPLETED',
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface AdminProjectItem {
  id: string;
  project_ref: string;
  client_id: string | null;
  quotation_id: string | null;
  enquiry_id: string | null;
  title: string;
  description: string | null;
  scope: string | null;
  requirements: string | null;
  technologies: string | null;
  status: ProjectStatus;
  progress_percent: number;
  delivery_notes: string | null;
  internal_notes?: string | null;
  start_date: string | null;
  deadline: string | null;
  budget_minor: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  client_name?: string | null;
  client_email?: string | null;
  client_company?: string | null;
  quote_number?: string | null;
  milestone_count?: number;
  completed_milestones?: number;
  task_count?: number;
  completed_tasks?: number;
  overdue_tasks?: number;
  unread_messages?: number;
}

export interface ProjectMilestoneItem {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  start_date: string | null;
  due_date: string | null;
  status: MilestoneStatus;
  completion_percent: number;
  sort_order: number;
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectTaskItem {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  assigned_to: string | null;
  due_date: string | null;
  status: TaskStatus;
  is_client_visible: number;
  is_overdue?: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectActivityItem {
  id: string;
  entity_type: string;
  entity_id: string | null;
  action: string;
  summary: string;
  is_client_visible: number;
  actor_type: string;
  actor_label: string | null;
  created_at: string;
}

export interface ProjectDashboardStats {
  totalProjects: number;
  activeProjects: number;
  notStartedProjects: number;
  onHoldProjects: number;
  completedProjects: number;
  cancelledProjects: number;
  overdueProjects: number;
  overallCompletionPercent: number;
  upcomingMilestonesCount: number;
  overdueTasksCount: number;
}

export interface MessageAttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  createdAt: string;
}

export interface ProjectMessageItem {
  id: string;
  conversation_id: string | null;
  client_id: string;
  project_id?: string | null;
  enquiry_id?: string | null;
  sender_type: 'admin' | 'client';
  sender_label: string;
  body: string;
  read_by_admin: number;
  read_by_client: number;
  created_at: string;
  attachments: MessageAttachmentItem[];
}

export interface AdminConversationItem {
  thread_type?: 'project' | 'enquiry';
  thread_id: string;
  project_id: string | null;
  enquiry_id?: string | null;
  project_ref: string;
  project_title: string;
  project_status: string;
  reference_code: string;
  thread_title: string;
  thread_status: string;
  client_id: string | null;
  client_name: string;
  client_email: string;
  client_company: string | null;
  conversation_id: string | null;
  last_message_at: string | null;
  total_messages: number;
  unread_count: number;
  last_message_preview: string | null;
}

export interface AdminNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: number;
  created_at: string;
}

export interface WorkspaceSettings {
  businessName: string;
  parentBrand: string;
  contactEmail: string;
  contactPhone: string;
  defaultCurrency: 'INR' | 'USD' | 'EUR' | 'GBP';
  notifyNewEnquiry: boolean;
  notifyEnquiryStatusChange: boolean;
  notifyQuotationActivity: boolean;
}

export interface AnalyticsTrendPoint {
  key: string;
  label: string;
  visitors: number;
  uniqueVisitors: number;
  pageViews: number;
  enquiries: number;
}

export interface AnalyticsDashboardResponse {
  rangeDays: number;
  ga4: {
    configured: boolean;
    measurementId: string | null;
  };
  summary: {
    totalVisitors: number;
    uniqueVisitors: number;
    returningVisitors: number;
    pageViews: number;
    avgEngagementSeconds: number;
    avgPagesPerVisit: number;
    enquiriesInRange: number;
    enquiryConversionRate: number;
    allTimeTotalVisitors: number;
    allTimeUniqueVisitors: number;
    allTimePageViews: number;
  };
  trends: {
    daily: AnalyticsTrendPoint[];
    weekly: AnalyticsTrendPoint[];
    monthly: AnalyticsTrendPoint[];
  };
  trafficSources: Array<{
    source: string;
    visitors: number;
    uniqueVisitors: number;
    pageViews: number;
    sharePercent: number;
  }>;
  topPages: Array<{
    path: string;
    pageViews: number;
    uniqueVisitors: number;
    avgEngagementSeconds: number;
  }>;
  deviceBreakdown: Array<{
    device: string;
    visitors: number;
  }>;
}

export const INVOICE_STATUSES = [
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_TYPES = ['ADVANCE', 'MILESTONE', 'PARTIAL', 'FINAL'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export interface ProjectInvoiceItem {
  id: string;
  invoice_number: string;
  project_id: string | null;
  client_id: string | null;
  quotation_id: string | null;
  project_name_snapshot: string;
  client_name_snapshot: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  quoted_amount_minor: number;
  agreed_amount_minor: number;
  advance_amount_minor: number;
  received_amount_minor: number;
  remaining_balance_minor: number;
  pending_payment_minor: number;
  invoice_status: InvoiceStatus;
  issued_at: string | null;
  due_date: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  project_ref?: string | null;
  project_title?: string | null;
  project_status?: string | null;
  client_name?: string | null;
  client_email?: string | null;
  client_company?: string | null;
  quote_number?: string | null;
}

export interface PaymentTransactionItem {
  id: string;
  invoice_id: string;
  project_id: string | null;
  client_id: string | null;
  payment_type: PaymentType;
  amount_minor: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  payment_method: string;
  reference_code: string | null;
  payment_date: string;
  notes: string | null;
  created_at: string;
  invoice_number?: string;
  project_name_snapshot?: string;
  client_name_snapshot?: string;
}

export interface UninvoicedProjectOption {
  id: string;
  project_ref: string;
  title: string;
  client_id: string | null;
  quotation_id: string | null;
  budget_minor: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  status: string;
  client_name: string | null;
  quoted_amount_minor: number | null;
  quote_number: string | null;
}

export const REVIEW_PUBLICATION_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED',
] as const;

export type ReviewPublicationStatus =
  (typeof REVIEW_PUBLICATION_STATUSES)[number];

export interface ClientReviewItem {
  id: string;
  client_id: string | null;
  project_id: string | null;
  client_name: string;
  project_name: string;
  rating: number;
  feedback_text: string;
  review_date: string;
  permission_to_publish: number;
  publication_status: ReviewPublicationStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  project_ref?: string | null;
  client_email?: string | null;
  client_company?: string | null;
}

export interface ActiveSessionInfo {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  created_at: string;
  last_seen_at: string;
  isCurrent: boolean;
}

export interface QuotationPaymentTerms {
  advancePercent?: number;
  advanceAmountNote?: string;
  remainingTerms?: string;
  milestones?: string;
  paymentInstructions?: string;
  conditions?: string;
}

export type QuotationPdfMode = 'GENERATED' | 'UPLOADED';

export interface UploadedPdfInput {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface QuotationSummaryRow {
  id: string;
  quote_number: string;
  client_id: string | null;
  enquiry_id: string | null;
  enquiry_reference: string | null;
  current_version: number;
  client_name: string;
  client_company: string | null;
  client_email: string;
  client_phone?: string | null;
  title: string;
  requested_service: string | null;
  project_description?: string | null;
  scope_summary?: string;
  expected_timeline?: string | null;
  estimated_completion_date?: string | null;
  assumptions?: string | null;
  exclusions?: string | null;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  subtotal_minor: number;
  discount_type?: 'NONE' | 'FIXED' | 'PERCENT';
  discount_value?: number;
  discount_amount_minor: number;
  tax_rate?: number;
  tax_amount_minor: number;
  total_amount_minor: number;
  payment_terms_json?: string | null;
  valid_until: string | null;
  status: AdminQuotationStatus;
  pdf_mode?: QuotationPdfMode;
  pdf_original_name?: string | null;
  pdf_size_bytes?: number | null;
  client_message?: string | null;
  internal_notes?: string | null;
  submitted_by_email?: string | null;
  submitted_at?: string | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  responded_at: string | null;
  accepted_version: number | null;
  total_messages?: number;
  unread_client_messages?: number;
  created_at: string;
  updated_at: string;
}

export interface QuotationLineItemRow {
  id?: string;
  version_number?: number;
  sort_order: number;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_minor: number;
  line_total_minor: number;
}

export interface QuotationVersionRow {
  id: string;
  version_number: number;
  snapshot_json: string;
  change_summary: string | null;
  pdf_mode?: QuotationPdfMode;
  pdf_original_name?: string | null;
  pdf_size_bytes?: number | null;
  client_message?: string | null;
  internal_notes?: string | null;
  submitted_by_email?: string | null;
  submitted_at?: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface QuotationResponseRow {
  id?: string;
  version_number: number;
  action: string;
  message: string | null;
  actor_identity?: string | null;
  created_at: string;
}

export interface QuotationStatusHistoryRow {
  id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  actor_type: string;
  actor_label: string | null;
  created_at: string;
}

export interface QuotationInputPayload {
  enquiryId?: string | null;
  clientId?: string | null;
  enquiryReference?: string | null;
  pdfMode?: QuotationPdfMode;
  uploadedPdf?: UploadedPdfInput;
  quotedTotal?: number;
  clientMessage?: string;
  internalNotes?: string;
  clientName: string;
  clientCompany?: string;
  clientEmail: string;
  clientPhone?: string;
  title: string;
  requestedService?: string;
  projectDescription?: string;
  scopeSummary: string;
  expectedTimeline?: string;
  estimatedCompletionDate?: string;
  assumptions?: string;
  exclusions?: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  discountType: 'NONE' | 'FIXED' | 'PERCENT';
  discountValue: number;
  taxRate: number;
  validUntil?: string;
  paymentTerms: QuotationPaymentTerms;
  items: Array<{
    name: string;
    description?: string;
    quantity: number;
    unitPrice: number;
  }>;
  changeSummary?: string;
}

export interface ClientQuotationPayload {
  quotation: {
    quoteNumber: string;
    version: number;
    status: AdminQuotationStatus;
    issuedAt: string;
    sentAt: string | null;
    validUntil: string | null;
    respondedAt: string | null;
    acceptedVersion: number | null;
    clientName: string;
    clientCompany: string | null;
    clientEmail: string;
    clientPhone: string | null;
    enquiryReference: string | null;
    title: string;
    requestedService: string | null;
    projectDescription: string | null;
    scopeSummary: string;
    expectedTimeline: string | null;
    estimatedCompletionDate: string | null;
    assumptions: string | null;
    exclusions: string | null;
    currency: 'INR' | 'USD' | 'EUR' | 'GBP';
    subtotalMinor: number;
    discountType: 'NONE' | 'FIXED' | 'PERCENT';
    discountValue: number;
    discountAmountMinor: number;
    taxRate: number;
    taxAmountMinor: number;
    totalAmountMinor: number;
    paymentTerms: QuotationPaymentTerms;
    items: QuotationLineItemRow[];
    responses: QuotationResponseRow[];
  };
  business: {
    brandName: string;
    parentBrand: string;
    tagline: string;
    email: string;
    phone: string;
  };
}

export function formatMoneyMinor(minor: number, currency: string): string {
  const major = (Number(minor) || 0) / 100;
  const normalized = (currency || 'INR').toUpperCase();
  try {
    return new Intl.NumberFormat(normalized === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: normalized,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${normalized} ${major.toFixed(2)}`;
  }
}

type UnauthorizedHandler = (message: string) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function registerAdminUnauthorizedHandler(
  handler: UnauthorizedHandler | null
): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

async function adminRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const csrf = getAdminCsrfToken();
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.body ? {'Content-Type': 'application/json'} : {}),
    ...(method !== 'GET' && method !== 'HEAD' && csrf
      ? {'X-CSRF-Token': csrf}
      : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(apiUrl(path), {
    ...options,
    credentials: 'include',
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  let data = {} as T & {error?: string};
  if (contentType.includes('application/json')) {
    data = (await res.json().catch(() => ({}))) as T & {error?: string};
  } else {
    const text = await res.text().catch(() => '');
    if (text.trim().startsWith('{')) {
      try {
        data = JSON.parse(text) as T & {error?: string};
      } catch {
        data = {} as T & {error?: string};
      }
    }
  }

  if (!res.ok) {
    const errorMessage =
      data.error ||
      (res.status === 401
        ? 'Administrator authentication required.'
        : `Request failed (${res.status}).`);
    if (res.status === 401) {
      unauthorizedHandler?.(errorMessage);
    }
    throw new Error(errorMessage);
  }
  return data;
}

export const adminWorkspaceService = {
  getOverview() {
    return adminRequest<{
      stats: OverviewStats;
      latestSubmissions: AdminEnquiryItem[];
      recentActivity: AdminNotificationItem[];
      recentFeedback: RecentFeedbackSummaryItem[];
    }>('/api/admin/overview');
  },

  listEnquiries(filters: {
    q?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status && filters.status !== 'ALL') {
      params.set('status', filters.status);
    }
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.set('dateTo', filters.dateTo);
    const qs = params.toString();
    return adminRequest<{enquiries: AdminEnquiryItem[]}>(
      `/api/admin/enquiries${qs ? `?${qs}` : ''}`
    );
  },

  getEnquiryDetail(id: string) {
    return adminRequest<{
      enquiry: AdminEnquiryItem;
      client: AdminClientItem | null;
      statusHistory: AdminEnquiryStatusHistoryItem[];
      quotations: Array<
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
      >;
      messages: ProjectMessageItem[];
    }>(`/api/admin/enquiries/${encodeURIComponent(id)}`);
  },

  sendEnquiryMessage(
    enquiryId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return adminRequest<{message: ProjectMessageItem}>(
      `/api/admin/enquiries/${encodeURIComponent(enquiryId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  updateEnquiryStatus(id: string, status: AdminEnquiryStatus, note?: string) {
    return adminRequest<{ok: boolean; status: AdminEnquiryStatus; updatedAt: string}>(
      `/api/admin/enquiries/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({status, note}),
      }
    );
  },

  assignEnquiryClient(enquiryId: string, clientId: string) {
    return adminRequest<{ok: boolean; client: {id: string; full_name: string; email: string}}>(
      `/api/admin/enquiries/${encodeURIComponent(enquiryId)}/assign-client`,
      {
        method: 'PATCH',
        body: JSON.stringify({clientId}),
      }
    );
  },

  listClients(q?: string, status?: string) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status && status !== 'ALL') params.set('status', status);
    const qs = params.toString();
    return adminRequest<{clients: AdminClientItem[]}>(
      `/api/admin/clients${qs ? `?${qs}` : ''}`
    );
  },

  createClient(payload: {
    fullName: string;
    email: string;
    phone?: string;
    secondaryContact?: string;
    company?: string;
    status?: ClientStatus;
    projectRequirements?: string;
    communicationNotes?: string;
    notes?: string;
  }) {
    return adminRequest<{client: AdminClientItem}>('/api/admin/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getClientDetail(id: string) {
    return adminRequest<{
      client: AdminClientItem;
      enquiries: AdminEnquiryItem[];
      quotations: QuotationSummaryRow[];
      projects: AdminProjectItem[];
    }>(`/api/admin/clients/${encodeURIComponent(id)}`);
  },

  inviteClientToPortal(id: string, sendEmail = true) {
    return adminRequest<{
      inviteUrl: string;
      invitePath: string;
      expiresAt: string;
      emailSent: boolean;
      emailNote: string | null;
      clientEmail: string;
    }>(`/api/admin/clients/${encodeURIComponent(id)}/invite`, {
      method: 'POST',
      body: JSON.stringify({sendEmail}),
    });
  },

  updateClient(
    id: string,
    payload: {
      fullName: string;
      phone?: string;
      secondaryContact?: string;
      company?: string;
      status?: ClientStatus;
      projectRequirements?: string;
      communicationNotes?: string;
      notes?: string;
    }
  ) {
    return adminRequest<{client: AdminClientItem}>(
      `/api/admin/clients/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  listNotifications() {
    return adminRequest<{
      notifications: AdminNotificationItem[];
      unreadCount: number;
    }>('/api/admin/notifications');
  },

  markNotificationRead(id: string) {
    return adminRequest<{ok: boolean}>(
      `/api/admin/notifications/${encodeURIComponent(id)}/read`,
      {method: 'PATCH'}
    );
  },

  markAllNotificationsRead() {
    return adminRequest<{ok: boolean}>('/api/admin/notifications/read-all', {
      method: 'POST',
    });
  },

  getSettings() {
    return adminRequest<{
      profile: {
        id: string;
        email: string;
        fullName: string;
        role: string;
        passwordChangedAt?: string | null;
      };
      workspaceSettings: WorkspaceSettings;
      sessions: ActiveSessionInfo[];
      securityEvents: Array<{
        id: string;
        action: string;
        ip_address: string | null;
        created_at: string;
      }>;
      smtpConfigured: boolean;
    }>('/api/admin/settings');
  },

  updateSettings(payload: Partial<WorkspaceSettings> & {fullName?: string}) {
    return adminRequest<{
      ok: boolean;
      profile: {
        id: string;
        email: string;
        fullName: string;
        role: string;
        passwordChangedAt?: string | null;
      };
      workspaceSettings: WorkspaceSettings;
    }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  revokeOtherSessions() {
    return adminRequest<{ok: boolean; revokedCount: number}>(
      '/api/admin/settings/sessions/revoke-others',
      {method: 'POST'}
    );
  },

  revokeSession(sessionId: string) {
    return adminRequest<{ok: boolean}>(
      `/api/admin/settings/sessions/${encodeURIComponent(sessionId)}`,
      {method: 'DELETE'}
    );
  },

  listQuotations(filters: {
    q?: string;
    status?: string;
    enquiryId?: string;
    createdFrom?: string;
    createdTo?: string;
    expiresBefore?: string;
  }) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status && filters.status !== 'ALL') {
      params.set('status', filters.status);
    }
    if (filters.enquiryId) params.set('enquiryId', filters.enquiryId);
    if (filters.createdFrom) params.set('createdFrom', filters.createdFrom);
    if (filters.createdTo) params.set('createdTo', filters.createdTo);
    if (filters.expiresBefore) {
      params.set('expiresBefore', filters.expiresBefore);
    }
    const qs = params.toString();
    return adminRequest<{
      maxPdfMb?: number;
      stats: {
        total: number;
        draft: number;
        sent: number;
        pendingClientResponse: number;
        approved: number;
        rejected: number;
        revisionRequested: number;
      };
      quotations: QuotationSummaryRow[];
    }>(`/api/admin/quotations${qs ? `?${qs}` : ''}`);
  },

  createQuotation(payload: QuotationInputPayload) {
    return adminRequest<{quotation: QuotationSummaryRow}>(
      '/api/admin/quotations',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getQuotationDetail(id: string) {
    return adminRequest<{
      maxPdfMb?: number;
      quotation: QuotationSummaryRow;
      items: QuotationLineItemRow[];
      versions: QuotationVersionRow[];
      responses: QuotationResponseRow[];
      statusHistory: QuotationStatusHistoryRow[];
      messages: ProjectMessageItem[];
      hasActiveClientLink: boolean;
    }>(`/api/admin/quotations/${encodeURIComponent(id)}`);
  },

  updateDraftQuotation(id: string, payload: QuotationInputPayload) {
    return adminRequest<{quotation: QuotationSummaryRow}>(
      `/api/admin/quotations/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  uploadDraftQuotationPdf(id: string, payload: UploadedPdfInput) {
    return adminRequest<{quotation: QuotationSummaryRow}>(
      `/api/admin/quotations/${encodeURIComponent(id)}/upload-pdf`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  removeDraftQuotationPdf(id: string) {
    return adminRequest<{quotation: QuotationSummaryRow}>(
      `/api/admin/quotations/${encodeURIComponent(id)}/upload-pdf`,
      {
        method: 'DELETE',
      }
    );
  },

  createQuotationRevision(id: string, payload: QuotationInputPayload) {
    return adminRequest<{quotation: QuotationSummaryRow}>(
      `/api/admin/quotations/${encodeURIComponent(id)}/revisions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  submitQuotation(
    id: string,
    options?: {
      clientMessage?: string;
      internalNotes?: string;
      sendEmail?: boolean;
    }
  ) {
    return adminRequest<{
      quotation: QuotationSummaryRow;
      accessPath: string;
      accessUrl: string;
      portalUrl?: string;
      expiresAt: string;
      emailSent: boolean;
      emailNote: string | null;
    }>(`/api/admin/quotations/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        sendEmail: options?.sendEmail ?? true,
        ...(options?.clientMessage !== undefined
          ? {clientMessage: options.clientMessage}
          : {}),
        ...(options?.internalNotes !== undefined
          ? {internalNotes: options.internalNotes}
          : {}),
      }),
    });
  },

  sendQuotation(id: string, sendEmail = true) {
    return this.submitQuotation(id, {sendEmail});
  },

  getQuotationMessages(id: string) {
    return adminRequest<{
      quotation: {id: string; quote_number: string; title: string};
      messages: ProjectMessageItem[];
    }>(`/api/admin/quotations/${encodeURIComponent(id)}/messages`);
  },

  sendQuotationMessage(
    id: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return adminRequest<{message: ProjectMessageItem}>(
      `/api/admin/quotations/${encodeURIComponent(id)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getQuotationPdfUrl(
    id: string,
    opts?: {version?: number; disposition?: 'inline' | 'attachment'}
  ) {
    const params = new URLSearchParams();
    if (opts?.version) params.set('version', String(opts.version));
    if (opts?.disposition) params.set('disposition', opts.disposition);
    const qs = params.toString();
    return apiUrl(`/api/admin/quotations/${encodeURIComponent(id)}/pdf${qs ? `?${qs}` : ''}`);
  },

  cancelQuotation(id: string, reason?: string) {
    return adminRequest<{ok: boolean; status: AdminQuotationStatus}>(
      `/api/admin/quotations/${encodeURIComponent(id)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({reason}),
      }
    );
  },

  deleteQuotation(id: string) {
    return adminRequest<{ok: boolean; deletedId: string}>(
      `/api/admin/quotations/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
  },

  // =========================================================================
  // PHASE 5: PROJECT MANAGEMENT
  // =========================================================================
  listProjects(filters: {
    q?: string;
    status?: string;
    clientId?: string;
    overdueOnly?: boolean;
  }) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status && filters.status !== 'ALL') {
      params.set('status', filters.status);
    }
    if (filters.clientId) params.set('clientId', filters.clientId);
    if (filters.overdueOnly) params.set('overdueOnly', 'true');
    const qs = params.toString();
    return adminRequest<{
      stats: ProjectDashboardStats;
      upcomingMilestones: Array<{
        id: string;
        project_id: string;
        title: string;
        due_date: string;
        status: MilestoneStatus;
        completion_percent: number;
        project_ref: string;
        project_title: string;
        client_name: string | null;
      }>;
      approvedQuotationsAvailable: Array<{
        id: string;
        quote_number: string;
        client_id: string | null;
        enquiry_id: string | null;
        title: string;
        client_name: string;
        client_company: string | null;
        scope_summary: string;
        total_amount_minor: number;
        currency: 'INR' | 'USD' | 'EUR' | 'GBP';
        estimated_completion_date: string | null;
      }>;
      projects: AdminProjectItem[];
    }>(`/api/admin/projects${qs ? `?${qs}` : ''}`);
  },

  createProject(payload: {
    quotationId?: string | null;
    clientId?: string | null;
    title?: string;
    description?: string;
    scope?: string;
    requirements?: string;
    technologies?: string;
    startDate?: string;
    deadline?: string;
    completedAt?: string;
    budget?: number | string;
    currency?: string;
    status?: ProjectStatus;
    deliveryNotes?: string;
    internalNotes?: string;
    initialMilestones?: Array<{
      title: string;
      description?: string;
      startDate?: string;
      dueDate?: string;
    }>;
  }) {
    return adminRequest<{project: AdminProjectItem}>('/api/admin/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getProjectDetail(id: string) {
    return adminRequest<{
      project: AdminProjectItem;
      client: AdminClientItem & {portal_active?: number} | null;
      quotation: Pick<
        QuotationSummaryRow,
        | 'id'
        | 'quote_number'
        | 'title'
        | 'status'
        | 'total_amount_minor'
        | 'currency'
        | 'current_version'
      > | null;
      milestones: ProjectMilestoneItem[];
      tasks: ProjectTaskItem[];
      activityLogs: ProjectActivityItem[];
      conversation: {
        id: string;
        subject: string;
        last_message_at: string | null;
        message_count: number;
        unread_count: number;
      } | null;
    }>(`/api/admin/projects/${encodeURIComponent(id)}`);
  },

  updateProject(
    id: string,
    payload: {
      title?: string;
      description?: string;
      scope?: string;
      requirements?: string;
      technologies?: string;
      status?: ProjectStatus;
      startDate?: string;
      deadline?: string;
      completedAt?: string;
      budget?: number;
      currency?: string;
      deliveryNotes?: string;
      internalNotes?: string;
      progressPercent?: number;
    }
  ) {
    return adminRequest<{project: AdminProjectItem}>(
      `/api/admin/projects/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  createMilestone(
    projectId: string,
    payload: {
      title: string;
      description?: string;
      startDate?: string;
      dueDate?: string;
      completionPercent?: number;
      status?: MilestoneStatus;
      notes?: string;
    }
  ) {
    return adminRequest<{
      milestone: ProjectMilestoneItem;
      projectProgress: number;
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/milestones`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMilestone(
    projectId: string,
    milestoneId: string,
    payload: {
      title?: string;
      description?: string;
      startDate?: string;
      dueDate?: string;
      status?: MilestoneStatus;
      completionPercent?: number;
      notes?: string;
    }
  ) {
    return adminRequest<{
      milestone: ProjectMilestoneItem;
      projectProgress: number;
    }>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteMilestone(projectId: string, milestoneId: string) {
    return adminRequest<{ok: boolean; projectProgress: number}>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
      {method: 'DELETE'}
    );
  },

  createTask(
    projectId: string,
    payload: {
      title: string;
      description?: string;
      priority?: TaskPriority;
      assignedTo?: string;
      dueDate?: string;
      status?: TaskStatus;
      isClientVisible?: boolean;
    }
  ) {
    return adminRequest<{task: ProjectTaskItem; projectProgress: number}>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/tasks`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  updateTask(
    projectId: string,
    taskId: string,
    payload: {
      title?: string;
      description?: string;
      priority?: TaskPriority;
      assignedTo?: string;
      dueDate?: string;
      status?: TaskStatus;
      isClientVisible?: boolean;
    }
  ) {
    return adminRequest<{task: ProjectTaskItem; projectProgress: number}>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteTask(projectId: string, taskId: string) {
    return adminRequest<{ok: boolean; projectProgress: number}>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      {method: 'DELETE'}
    );
  },

  // =========================================================================
  // PHASE 6: ADMIN MESSAGING
  // =========================================================================
  listMessageConversations() {
    return adminRequest<{conversations: AdminConversationItem[]}>(
      '/api/admin/messages/conversations'
    );
  },

  getEnquiryMessages(enquiryId: string) {
    return adminRequest<{
      enquiry: {
        id: string;
        reference_id: string;
        title: string;
        status: string;
        service_interest: string;
        project_summary: string;
        submitted_at: string;
        client_id: string | null;
        client_name: string;
        client_email: string;
        client_company: string | null;
      };
      messages: ProjectMessageItem[];
    }>(`/api/admin/messages/enquiries/${encodeURIComponent(enquiryId)}`);
  },

  sendEnquiryThreadMessage(
    enquiryId: string,
    payload: {
      body: string;
      attachment?: {
        fileName: string;
        mimeType: string;
        dataBase64: string;
      };
    }
  ) {
    return adminRequest<{message: ProjectMessageItem}>(
      `/api/admin/messages/enquiries/${encodeURIComponent(enquiryId)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getProjectMessages(projectId: string) {
    return adminRequest<{
      project: {
        id: string;
        project_ref: string;
        title: string;
        status: ProjectStatus;
        client_id: string | null;
        client_name: string | null;
        client_email: string | null;
      };
      messages: ProjectMessageItem[];
    }>(`/api/admin/messages/projects/${encodeURIComponent(projectId)}`);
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
    return adminRequest<{message: ProjectMessageItem}>(
      `/api/admin/messages/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  // =========================================================================
  // WEBSITE ANALYTICS
  // =========================================================================
  getAnalytics(days: 7 | 30 | 90 | 365 = 30) {
    return adminRequest<AnalyticsDashboardResponse>(
      `/api/admin/analytics?days=${days}`
    );
  },

  // =========================================================================
  // REVENUE & PAYMENT TRACKING
  // =========================================================================
  getRevenue(status?: string) {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    const qs = params.toString();
    return adminRequest<{
      byCurrency: Record<string, CurrencyRevenueBucket>;
      invoices: ProjectInvoiceItem[];
      recentPayments: PaymentTransactionItem[];
      projectsWithoutInvoice: UninvoicedProjectOption[];
    }>(`/api/admin/revenue${qs ? `?${qs}` : ''}`);
  },

  createInvoice(payload: {
    projectId?: string | null;
    clientId?: string | null;
    quotationId?: string | null;
    projectName?: string;
    clientName?: string;
    currency?: 'INR' | 'USD' | 'EUR' | 'GBP';
    quotedAmount?: number | string;
    agreedAmount?: number | string;
    advanceAmount?: number | string;
    invoiceStatus?: InvoiceStatus;
    dueDate?: string;
    paymentMethod?: string;
    paymentDate?: string;
    referenceCode?: string;
    notes?: string;
  }) {
    return adminRequest<{invoice: ProjectInvoiceItem}>(
      '/api/admin/revenue/invoices',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  updateInvoice(
    id: string,
    payload: {
      quotedAmount?: number | string;
      agreedAmount?: number | string;
      invoiceStatus?: InvoiceStatus;
      dueDate?: string;
      notes?: string;
    }
  ) {
    return adminRequest<{invoice: ProjectInvoiceItem}>(
      `/api/admin/revenue/invoices/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  getInvoicePayments(invoiceId: string) {
    return adminRequest<{payments: PaymentTransactionItem[]}>(
      `/api/admin/revenue/invoices/${encodeURIComponent(invoiceId)}/payments`
    );
  },

  recordPayment(
    invoiceId: string,
    payload: {
      amount: number | string;
      paymentType?: PaymentType;
      paymentMethod?: string;
      referenceCode?: string;
      paymentDate?: string;
      notes?: string;
    }
  ) {
    return adminRequest<{
      payment: PaymentTransactionItem;
      invoice: ProjectInvoiceItem;
    }>(`/api/admin/revenue/invoices/${encodeURIComponent(invoiceId)}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deletePayment(invoiceId: string, paymentId: string) {
    return adminRequest<{ok: boolean; invoice: ProjectInvoiceItem}>(
      `/api/admin/revenue/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}`,
      {method: 'DELETE'}
    );
  },

  // =========================================================================
  // CLIENT REVIEWS & TESTIMONIALS
  // =========================================================================
  listReviews(status?: string) {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    const qs = params.toString();
    return adminRequest<{
      stats: {
        total: number;
        published: number;
        draft: number;
        archived: number;
        withPermission: number;
        averageRating: number;
      };
      reviews: ClientReviewItem[];
    }>(`/api/admin/reviews${qs ? `?${qs}` : ''}`);
  },

  createReview(payload: {
    clientId?: string | null;
    projectId?: string | null;
    clientName: string;
    projectName: string;
    rating: number;
    feedbackText: string;
    reviewDate?: string;
    permissionToPublish: boolean;
    publicationStatus: ReviewPublicationStatus;
  }) {
    return adminRequest<{review: ClientReviewItem}>('/api/admin/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateReview(
    id: string,
    payload: {
      clientName?: string;
      projectName?: string;
      rating?: number;
      feedbackText?: string;
      reviewDate?: string;
      permissionToPublish?: boolean;
      publicationStatus?: ReviewPublicationStatus;
    }
  ) {
    return adminRequest<{review: ClientReviewItem}>(
      `/api/admin/reviews/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteReview(id: string) {
    return adminRequest<{ok: boolean}>(
      `/api/admin/reviews/${encodeURIComponent(id)}`,
      {method: 'DELETE'}
    );
  },
};

export const clientQuotationService = {
  async fetchQuotation(token: string): Promise<ClientQuotationPayload> {
    const res = await fetch(
      apiUrl(`/api/client/quotations/${encodeURIComponent(token)}`),
      {cache: 'no-store'}
    );
    const data = (await res.json().catch(() => ({}))) as ClientQuotationPayload & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Quotation link is unavailable.');
    }
    return data;
  },

  async acceptQuotation(
    token: string,
    note?: string
  ): Promise<{ok: boolean; status: string; acceptedVersion: number; respondedAt: string}> {
    const res = await fetch(
      apiUrl(`/api/client/quotations/${encodeURIComponent(token)}/accept`),
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({confirmed: true, note}),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok: boolean;
      status: string;
      acceptedVersion: number;
      respondedAt: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to accept quotation.');
    }
    return data;
  },

  async requestRevision(
    token: string,
    message: string
  ): Promise<{ok: boolean; status: string; respondedAt: string}> {
    const res = await fetch(
      apiUrl(`/api/client/quotations/${encodeURIComponent(token)}/revision`),
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({message}),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok: boolean;
      status: string;
      respondedAt: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to submit revision request.');
    }
    return data;
  },

  async rejectQuotation(
    token: string,
    reason: string
  ): Promise<{ok: boolean; status: string; respondedAt: string}> {
    const res = await fetch(
      apiUrl(`/api/client/quotations/${encodeURIComponent(token)}/reject`),
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({reason}),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok: boolean;
      status: string;
      respondedAt: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to submit rejection.');
    }
    return data;
  },
};
