import {useEffect, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import {
  BRAND_INFO,
  BUDGET_OPTIONS,
  OWNER_CONTACT_CONFIG,
  SERVICES,
  TIMELINE_OPTIONS,
} from '../data/studioContent';
import {enquiryService, validateEnquiry} from '../services/enquiryService';
import {AmbientBackground} from '../components/common/AmbientBackground';
import type {
  EnquiryRecord,
  NavigationOptions,
  PageRoute,
  ProjectEnquiryPayload,
} from '../types/studio';

interface ContactPageProps {
  initialService?: string;
  initialBudget?: string;
  onNavigate?: (page: PageRoute, options?: NavigationOptions) => void;
}

const INITIAL_FORM: ProjectEnquiryPayload = {
  fullName: '',
  email: '',
  phone: '',
  companyOrOrganization: '',
  projectName: '',
  serviceInterest: SERVICES[0].title,
  budgetRange: BUDGET_OPTIONS[0],
  targetTimeline: TIMELINE_OPTIONS[0],
  projectSummary: '',
};

function createSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ContactPage({
  initialService,
  initialBudget,
  onNavigate,
}: ContactPageProps) {
  const [form, setForm] = useState<ProjectEnquiryPayload>({
    ...INITIAL_FORM,
    serviceInterest: initialService || INITIAL_FORM.serviceInterest,
    budgetRange: initialBudget || INITIAL_FORM.budgetRange,
  });

  const [errors, setErrors] = useState<
    Partial<Record<keyof ProjectEnquiryPayload, string>>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<EnquiryRecord | null>(
    null
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createSubmissionKey()
  );

  useEffect(() => {
    if (initialService || initialBudget) {
      setForm((prev) => ({
        ...prev,
        ...(initialService ? {serviceInterest: initialService} : {}),
        ...(initialBudget ? {budgetRange: initialBudget} : {}),
      }));
      setIdempotencyKey(createSubmissionKey());
    }
  }, [initialService, initialBudget]);

  const updateField = <K extends keyof ProjectEnquiryPayload>(
    key: K,
    value: ProjectEnquiryPayload[K]
  ) => {
    setForm((prev) => ({...prev, [key]: value}));
    setIdempotencyKey(createSubmissionKey());
    if (submitError) {
      setSubmitError(null);
    }
    if (errors[key]) {
      setErrors((prev) => {
        const next = {...prev};
        delete next[key];
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);

    const validation = validateEnquiry(form);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const record = await enquiryService.submitEnquiry(
        form,
        'contact',
        idempotencyKey,
        companyWebsite
      );
      setSubmittedRecord(record);
      setErrors({});
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'We could not submit your enquiry right now. Please try again or reach us directly via phone, WhatsApp, or email.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmittedRecord(null);
    setSubmitError(null);
    setCopiedRef(false);
    setForm(INITIAL_FORM);
    setCompanyWebsite('');
    setErrors({});
    setIdempotencyKey(createSubmissionKey());
  };

  const handleCopyReference = async () => {
    if (!submittedRecord?.id) return;
    try {
      await navigator.clipboard.writeText(submittedRecord.id);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      setCopiedRef(false);
    }
  };

  const inputBaseClass =
    'mt-1.5 block w-full rounded-lg border bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 transition-colors focus:border-gold focus:outline-2 focus:outline-offset-0 focus:outline-gold/60';

  const phoneNumber = OWNER_CONTACT_CONFIG.phone ?? '6380866798';
  const whatsappDigits = (
    OWNER_CONTACT_CONFIG.whatsappNumber ?? '916380866798'
  ).replace(/[^\d]/g, '');
  const whatsappDisplay = phoneNumber;
  const whatsappHref = `https://wa.me/${whatsappDigits}`;
  const whatsappChannelHref =
    OWNER_CONTACT_CONFIG.whatsappChannelUrl ??
    'https://whatsapp.com/channel/0029Vb9XH5M35fLpgGlcsw1V';
  const emailAddress =
    OWNER_CONTACT_CONFIG.email ?? 'Devanathdevanath36@gmail.com';

  return (
    <div>
      {/* Header & Studio Invitation */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-16 sm:py-20">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wide text-gold">
              Contact · {BRAND_INFO.name}
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-warm-white sm:text-5xl">
              Let&apos;s Build Something Great Together
            </h1>
            <p className="mt-5 text-base leading-relaxed text-soft-grey sm:text-lg">
              Have a project idea or need a digital solution for your business?
              Tell us about your requirements. Nexora Labs Creation is ready to
              help turn your ideas into meaningful digital experiences.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-warm-white/90 sm:text-base">
              Reach out through phone, WhatsApp, or email, or submit the project
              enquiry form. We&apos;ll review your requirements and get back to
              you.
            </p>
          </div>
        </div>
      </section>

      {/* Direct Contact Channels & Project Enquiry Form */}
      <section className="bg-charcoal py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            {/* Left Column: Direct Contact Channels */}
            <div className="space-y-6 lg:col-span-4">
              <div className="rounded-2xl border border-border-grey bg-graphite p-6">
                <h2 className="font-display text-lg font-bold text-warm-white">
                  Direct Contact Channels
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-soft-grey">
                  Reach out directly via phone, WhatsApp, or email for project
                  discussions and quotations.
                </p>

                <div className="mt-6 space-y-5 text-sm">
                  {/* Phone */}
                  <div className="flex items-start gap-3">
                    <Phone
                      className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-warm-white">Phone</p>
                      <a
                        href={`tel:${phoneNumber}`}
                        className="mt-0.5 inline-flex min-h-9 items-center font-mono text-sm font-medium text-gold transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold break-all"
                      >
                        {phoneNumber}
                      </a>
                    </div>
                  </div>

                  {/* WhatsApp */}
                  <div className="flex items-start gap-3">
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Message Nexora Labs Creation on WhatsApp"
                      className="mt-0.5 shrink-0 text-gold transition-colors hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </a>
                    <div className="min-w-0">
                      <p className="font-semibold text-warm-white">WhatsApp</p>
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex min-h-9 items-center font-mono text-sm font-medium text-gold transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold break-all"
                      >
                        {whatsappDisplay}
                      </a>
                    </div>
                  </div>

                  {/* Official WhatsApp Channel */}
                  <div className="flex items-start gap-3">
                    <a
                      href={whatsappChannelHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open Nexora Labs Creation Official WhatsApp Channel"
                      className="mt-0.5 shrink-0 text-gold transition-colors hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </a>
                    <div className="min-w-0">
                      <p className="font-semibold text-warm-white">
                        WhatsApp Channel
                      </p>
                      <a
                        href={whatsappChannelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-gold transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                      >
                        <span>Follow Official Channel</span>
                        <ExternalLink
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  </div>

                  {/* Email */}
                  <div className="flex items-start gap-3">
                    <Mail
                      className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-warm-white">Email</p>
                      <a
                        href={`mailto:${emailAddress}`}
                        className="mt-0.5 inline-flex min-h-9 items-center text-sm font-medium text-gold transition-colors hover:text-gold-champagne hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold break-all"
                      >
                        {emailAddress}
                      </a>
                    </div>
                  </div>

                  {/* Studio Identity */}
                  <div className="flex items-start gap-3 border-t border-border-grey pt-4">
                    <ShieldCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-gold"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-warm-white">
                        Studio Identity
                      </p>
                      <p className="mt-0.5 text-xs text-warm-white/90">
                        {BRAND_INFO.name}
                      </p>
                      <p className="mt-0.5 text-xs text-soft-grey">
                        {BRAND_INFO.affiliation}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border-grey bg-graphite p-6">
                <h2 className="font-display text-base font-bold text-warm-white">
                  What happens after you submit?
                </h2>
                <ol className="mt-4 space-y-3 text-sm text-soft-grey">
                  <li>
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      01.
                    </span>{' '}
                    Your project brief is delivered directly to our studio
                    inbox for review.
                  </li>
                  <li>
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      02.
                    </span>{' '}
                    We follow up via email, phone, or WhatsApp to clarify goals
                    and deliverables.
                  </li>
                  <li>
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      03.
                    </span>{' '}
                    A tailored INR (₹) or international quotation and milestone
                    plan is shared.
                  </li>
                </ol>
              </div>
            </div>

            {/* Right Column: Project Enquiry Form */}
            <div className="lg:col-span-8">
              <div className="rounded-2xl border border-border-grey bg-graphite p-6 sm:p-8">
                {submittedRecord ? (
                  <div role="status" aria-live="polite" className="py-6">
                    <div className="flex items-center gap-3 text-gold">
                      <CheckCircle2
                        className="h-6 w-6 shrink-0"
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-2xl font-bold text-warm-white">
                        Enquiry Received
                      </h2>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-soft-grey sm:text-base">
                      Thank you, {submittedRecord.fullName}. Your project
                      enquiry has been recorded with Nexora Labs Creation. Our
                      studio team will review your requirements and follow up
                      shortly.
                    </p>
                    {submittedRecord.clientAcknowledgementSent && (
                      <p className="mt-2 text-xs font-medium text-gold/90">
                        An automated confirmation email has been sent to{' '}
                        {submittedRecord.email}.
                      </p>
                    )}

                    <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-border-grey bg-obsidian p-5 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-medium text-soft-grey">
                          Enquiry Reference Number
                        </dt>
                        <dd className="mt-1 font-mono font-semibold text-gold tabular-nums">
                          {submittedRecord.id}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-soft-grey">
                          Selected Service
                        </dt>
                        <dd className="mt-1 font-semibold text-warm-white">
                          {submittedRecord.serviceInterest}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-soft-grey">
                          Scope / Budget Preference
                        </dt>
                        <dd className="mt-1 font-semibold text-warm-white">
                          {submittedRecord.budgetRange}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-soft-grey">
                          Target Timeline
                        </dt>
                        <dd className="mt-1 font-semibold text-warm-white">
                          {submittedRecord.targetTimeline}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5 rounded-xl border border-gold/40 bg-obsidian p-4 text-xs text-soft-grey">
                      <p className="font-semibold text-warm-white">
                        Track Enquiry Status &amp; Studio Replies
                      </p>
                      <p className="mt-1 leading-relaxed">
                        Save your reference number or click{' '}
                        <span className="font-semibold text-warm-white">
                          Track My Enquiry
                        </span>{' '}
                        to open a fresh, dedicated enquiry workspace in a new
                        tab using{' '}
                        <span className="font-mono text-gold">
                          {submittedRecord.email}
                        </span>
                        .
                      </p>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <a
                        href={`/track-enquiry/${encodeURIComponent(submittedRecord.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap cursor-pointer"
                      >
                        <span>Track My Enquiry</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleCopyReference()}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gold/70 bg-obsidian px-4 py-2.5 text-sm font-semibold text-warm-white transition-colors hover:border-gold hover:text-gold-champagne focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap cursor-pointer"
                      >
                        {copiedRef ? (
                          <>
                            <Check className="h-4 w-4 text-gold" aria-hidden="true" />
                            <span>Reference Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4 text-gold" aria-hidden="true" />
                            <span>Copy Reference Number</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-grey bg-transparent px-4 py-2.5 text-sm font-semibold text-soft-grey transition-colors hover:border-gold hover:text-warm-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap cursor-pointer"
                      >
                        Submit Another Enquiry
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate className="space-y-6">
                    <div className="sr-only" aria-hidden="true">
                      <label htmlFor="companyWebsite">Company Website</label>
                      <input
                        id="companyWebsite"
                        name="companyWebsite"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={companyWebsite}
                        onChange={(e) => setCompanyWebsite(e.target.value)}
                      />
                    </div>

                    <div>
                      <h2 className="font-display text-xl font-bold text-warm-white">
                        Project Enquiry Form
                      </h2>
                      <p className="mt-1 text-sm text-soft-grey">
                        Fields marked with * are required.
                      </p>
                    </div>

                    {submitError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-red-400/50 bg-red-950/60 p-3.5 text-sm text-red-100"
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-red-200"
                            aria-hidden="true"
                          />
                          <div>
                            <p>{submitError}</p>
                            <p className="mt-2 text-xs text-red-200/90">
                              You can also reach us directly by phone (
                              <a
                                href={`tel:${phoneNumber}`}
                                className="font-semibold text-gold underline-offset-2 hover:underline"
                              >
                                {phoneNumber}
                              </a>
                              ),{' '}
                              <a
                                href={whatsappHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-gold underline-offset-2 hover:underline"
                              >
                                WhatsApp
                              </a>
                              , or email at{' '}
                              <a
                                href={`mailto:${emailAddress}`}
                                className="font-semibold text-gold underline-offset-2 hover:underline"
                              >
                                {emailAddress}
                              </a>
                              .
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="fullName"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Full Name *
                        </label>
                        <input
                          id="fullName"
                          name="fullName"
                          type="text"
                          required
                          value={form.fullName}
                          onChange={(e) =>
                            updateField('fullName', e.target.value)
                          }
                          aria-invalid={Boolean(errors.fullName)}
                          aria-describedby={
                            errors.fullName ? 'fullName-error' : undefined
                          }
                          placeholder="Your name"
                          className={`${inputBaseClass} ${
                            errors.fullName
                              ? 'border-red-400'
                              : 'border-border-grey'
                          }`}
                        />
                        {errors.fullName && (
                          <p
                            id="fullName-error"
                            className="mt-1.5 text-xs font-medium text-red-200"
                          >
                            {errors.fullName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="email"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Email Address *
                        </label>
                        <input
                          id="email"
                          name="email"
                          type="email"
                          required
                          value={form.email}
                          onChange={(e) => updateField('email', e.target.value)}
                          aria-invalid={Boolean(errors.email)}
                          aria-describedby={
                            errors.email ? 'email-error' : undefined
                          }
                          placeholder="you@company.com"
                          className={`${inputBaseClass} ${
                            errors.email
                              ? 'border-red-400'
                              : 'border-border-grey'
                          }`}
                        />
                        {errors.email && (
                          <p
                            id="email-error"
                            className="mt-1.5 text-xs font-medium text-red-200"
                          >
                            {errors.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="companyOrOrganization"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Company or Organization
                        </label>
                        <input
                          id="companyOrOrganization"
                          name="companyOrOrganization"
                          type="text"
                          value={form.companyOrOrganization}
                          onChange={(e) =>
                            updateField('companyOrOrganization', e.target.value)
                          }
                          placeholder="Optional"
                          className={`${inputBaseClass} border-border-grey`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="serviceInterest"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Primary Service Needed *
                        </label>
                        <select
                          id="serviceInterest"
                          name="serviceInterest"
                          value={form.serviceInterest}
                          onChange={(e) =>
                            updateField('serviceInterest', e.target.value)
                          }
                          className={`${inputBaseClass} border-border-grey`}
                        >
                          {SERVICES.map((service) => (
                            <option key={service.id} value={service.title}>
                              {service.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="budgetRange"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Scope / Budget Preference *
                        </label>
                        <select
                          id="budgetRange"
                          name="budgetRange"
                          value={form.budgetRange}
                          onChange={(e) =>
                            updateField('budgetRange', e.target.value)
                          }
                          className={`${inputBaseClass} border-border-grey`}
                        >
                          {initialBudget &&
                            !BUDGET_OPTIONS.includes(initialBudget) && (
                              <option value={initialBudget}>
                                {initialBudget}
                              </option>
                            )}
                          {BUDGET_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="targetTimeline"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Target Timeline
                        </label>
                        <select
                          id="targetTimeline"
                          name="targetTimeline"
                          value={form.targetTimeline}
                          onChange={(e) =>
                            updateField('targetTimeline', e.target.value)
                          }
                          className={`${inputBaseClass} border-border-grey`}
                        >
                          {TIMELINE_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="phone"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Phone / WhatsApp Number
                        </label>
                        <input
                          id="phone"
                          name="phone"
                          type="tel"
                          value={form.phone ?? ''}
                          onChange={(e) => updateField('phone', e.target.value)}
                          placeholder="Optional"
                          className={`${inputBaseClass} border-border-grey`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="projectName"
                          className="block text-sm font-semibold text-warm-white"
                        >
                          Project Name
                        </label>
                        <input
                          id="projectName"
                          name="projectName"
                          type="text"
                          value={form.projectName ?? ''}
                          onChange={(e) =>
                            updateField('projectName', e.target.value)
                          }
                          placeholder="e.g., Corporate Website Redesign (Optional)"
                          className={`${inputBaseClass} border-border-grey`}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="projectSummary"
                        className="block text-sm font-semibold text-warm-white"
                      >
                        Project Scope &amp; Goals *
                      </label>
                      <textarea
                        id="projectSummary"
                        name="projectSummary"
                        rows={5}
                        required
                        value={form.projectSummary}
                        onChange={(e) =>
                          updateField('projectSummary', e.target.value)
                        }
                        aria-invalid={Boolean(errors.projectSummary)}
                        aria-describedby={
                          errors.projectSummary
                            ? 'projectSummary-error'
                            : undefined
                        }
                        placeholder="Describe what you want to build, key features, or links to any existing site..."
                        className={`${inputBaseClass} ${
                          errors.projectSummary
                            ? 'border-red-400'
                            : 'border-border-grey'
                        }`}
                      />
                      {errors.projectSummary && (
                        <p
                          id="projectSummary-error"
                          className="mt-1.5 text-xs font-medium text-red-200"
                        >
                          {errors.projectSummary}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-soft-grey">
                        Your details are used strictly to respond to your
                        project enquiry.
                      </p>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-gold px-6 py-3 text-sm font-semibold text-obsidian transition-colors duration-150 hover:bg-gold-champagne disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSubmitting ? 'Sending Enquiry...' : 'Send Project Enquiry'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
