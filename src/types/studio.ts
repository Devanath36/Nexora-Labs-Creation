export type PageRoute =
  | 'home'
  | 'about'
  | 'services'
  | 'pricing'
  | 'how-it-works'
  | 'contact'
  | 'terms'
  | 'faq'
  | 'gmail'
  | 'studio-control'
  | 'quotation'
  | 'client-portal'
  | 'track-enquiry';

export interface NavigationOptions {
  serviceId?: string;
  service?: string;
  budget?: string;
  token?: string;
  portalMode?: 'login' | 'invite' | 'reset';
  enquiryReference?: string;
}

export type ServiceCategory =
  | 'Web & Full-Stack'
  | 'Design & Commerce'
  | 'AI, Data & Cloud';

export interface ServiceItem {
  id: string;
  index: string;
  title: string;
  category: ServiceCategory;
  startingPriceInr: number;
  shortSummary: string;
  description: string;
  deliverables: string[];
  technologies: string[];
  scopeNote: string;
  idealFor: string;
  imageUrl: string;
  imageAlt: string;
  featuredOnHome?: boolean;
}

export type ProjectCategory =
  | 'All'
  | 'Websites'
  | 'Web Apps'
  | 'E-Commerce'
  | 'Dashboards'
  | 'UI/UX';

export interface CaseStudyTestimonialSample {
  quote: string;
  authorPlaceholder: string;
  rolePlaceholder: string;
  isEditablePlaceholder: boolean;
}

export interface ProjectCaseStudy {
  id: string;
  title: string;
  category: Exclude<ProjectCategory, 'All'>;
  clientLabel: string;
  summary: string;
  challenge: string;
  solution: string;
  deliverySummary: string;
  deliverables: string[];
  stack: string[];
  imageUrl?: string;
  imageAlt: string;
  testimonialSample: CaseStudyTestimonialSample;
  isSampleShowcase: boolean;
  featuredOnHome?: boolean;
}

export interface WorkflowStage {
  step: string;
  title: string;
  summary: string;
  activities: string[];
  clientOutput: string;
  requiresApprovalNote?: string;
}

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface CurrencyOption {
  code: CurrencyCode;
  symbol: string;
  label: string;
  isPrimary: boolean;
}

export interface ServicePricingItem {
  serviceId: string;
  index: string;
  serviceTitle: string;
  category: ServiceCategory;
  shortSummary: string;
  scopeSummary: string;
  startingPriceInr: number;
  deliverables: string[];
}

export interface PackageTier {
  id: string;
  name: string;
  audience: string;
  inrPricePlaceholder: string;
  internationalNote: string;
  summary: string;
  features: string[];
  approvalStatus: string;
  recommended?: boolean;
}

export interface ValuePillar {
  index: string;
  title: string;
  description: string;
}

export interface OwnerContactConfig {
  phone?: string;
  whatsappNumber?: string;
  whatsappChannelUrl?: string;
  email?: string;
  availabilityWindow?: string;
}

export type EnquiryStatus =
  | 'NEW'
  | 'REVIEWED'
  | 'IN_DISCUSSION'
  | 'QUOTATION_PENDING'
  | 'QUOTATION_SENT'
  | 'APPROVED'
  | 'REJECTED'
  | 'CLOSED'
  | 'new'
  | 'reviewing'
  | 'scheduled'
  | 'archived';

export interface ProjectEnquiryPayload {
  fullName: string;
  email: string;
  phone?: string;
  companyOrOrganization: string;
  projectName?: string;
  serviceInterest: string;
  budgetRange: string;
  targetTimeline: string;
  projectSummary: string;
}

export interface EnquiryRecord extends ProjectEnquiryPayload {
  id: string;
  status: EnquiryStatus;
  submittedAt: string;
  sourcePage: PageRoute;
  emailDelivered?: boolean;
  clientAcknowledgementSent?: boolean;
}

export interface EnquiryValidationResult {
  isValid: boolean;
  errors: Partial<Record<keyof ProjectEnquiryPayload, string>>;
}
