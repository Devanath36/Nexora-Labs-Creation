import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import {apiUrl} from '../config/apiBase';
import {
  clientQuotationService,
  formatMoneyMinor,
  type ClientQuotationPayload,
} from '../services/adminWorkspaceService';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandLogo} from '../components/common/BrandLogo';
import {
  formatAdminDate,
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from '../components/admin/adminFormat';

interface ClientQuotationPageProps {
  token: string;
}

export function ClientQuotationPage({token}: ClientQuotationPageProps) {
  const [data, setData] = useState<ClientQuotationPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Client decision states
  const [activeAction, setActiveAction] = useState<
    'none' | 'accept' | 'revision' | 'reject'
  >('none');
  const [acceptConfirmed, setAcceptConfirmed] = useState(false);
  const [acceptNote, setAcceptNote] = useState('');
  const [revisionMessage, setRevisionMessage] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const loadQuotation = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const payload = await clientQuotationService.fetchQuotation(token);
      setData(payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This quotation link is unavailable or has expired.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadQuotation();
  }, [loadQuotation]);

  const handleAccept = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!acceptConfirmed || isSubmitting) return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      const res = await clientQuotationService.acceptQuotation(
        token,
        acceptNote.trim() || undefined
      );
      setActionSuccess(
        `Quotation v${res.acceptedVersion} accepted on ${formatAdminDateTime(
          res.respondedAt
        )}. Nexora Labs Creation has been notified.`
      );
      setActiveAction('none');
      await loadQuotation();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to accept quotation.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevision = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      await clientQuotationService.requestRevision(
        token,
        revisionMessage.trim()
      );
      setActionSuccess(
        'Your revision request has been sent to Nexora Labs Creation.'
      );
      setRevisionMessage('');
      setActiveAction('none');
      await loadQuotation();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to submit revision request.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      await clientQuotationService.rejectQuotation(token, rejectReason.trim());
      setActionSuccess('Quotation declined. Thank you for letting us know.');
      setRejectReason('');
      setActiveAction('none');
      await loadQuotation();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to decline quotation.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative rounded-2xl border border-border-grey bg-graphite px-8 py-10 text-center">
          <p className="font-mono text-xs text-gold">CLIENT QUOTATION PORTAL</p>
          <p className="mt-2 text-sm text-soft-grey">
            Verifying secure quotation link...
          </p>
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative max-w-lg rounded-2xl border border-border-grey bg-graphite p-8 text-center">
          <AlertCircle
            className="mx-auto h-8 w-8 text-gold"
            aria-hidden="true"
          />
          <h1 className="mt-4 font-display text-2xl font-bold text-warm-white">
            Quotation Unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-soft-grey">
            {error ||
              'This quotation link is invalid, expired, or has been superseded by a newer revision.'}
          </p>
          <p className="mt-5 text-xs text-soft-grey">
            Contact Nexora Labs Creation at{' '}
            <a
              href="mailto:Devanathdevanath36@gmail.com"
              className="font-semibold text-gold hover:underline"
            >
              Devanathdevanath36@gmail.com
            </a>{' '}
            or{' '}
            <a
              href="tel:6380866798"
              className="font-mono font-semibold text-gold hover:underline"
            >
              6380866798
            </a>{' '}
            for an updated link.
          </p>
        </div>
      </section>
    );
  }

  const {quotation: q, business} = data;
  const canRespond = q.status === 'SENT' || q.status === 'VIEWED';

  return (
    <div className="bg-charcoal pb-16">
      {/* Header Banner */}
      <section className="relative overflow-hidden border-b border-border-grey bg-obsidian py-10">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <BrandLogo variant="symbol" tone="primary" size="md" />
                <div>
                  <p className="font-mono text-xs font-semibold text-gold">
                    {business.brandName} · {business.parentBrand}
                  </p>
                  <p className="text-[11px] text-soft-grey">
                    {business.tagline}
                  </p>
                </div>
              </div>
              <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-warm-white sm:text-3xl">
                {q.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs">
                <span className="font-mono font-semibold text-gold tabular-nums">
                  {q.quoteNumber} · v{q.version}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${getStatusAccentClass(
                    q.status
                  )}`}
                >
                  {formatStatusLabel(q.status)}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-start gap-3 sm:items-end">
              <div className="sm:text-right">
                <p className="text-xs text-soft-grey">Quoted Total</p>
                <p className="font-mono text-2xl font-bold text-gold tabular-nums">
                  {formatMoneyMinor(q.totalAmountMinor, q.currency)}
                </p>
              </div>
              <a
                href={apiUrl(`/api/client/quotations/${encodeURIComponent(token)}/pdf`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold bg-transparent px-4 py-2 text-xs font-semibold text-warm-white transition-colors hover:bg-gold hover:text-obsidian"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Branded PDF</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="space-y-6">
          {actionSuccess && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-400/50 bg-emerald-950/50 p-4 text-sm text-emerald-100"
            >
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300"
                aria-hidden="true"
              />
              <span>{actionSuccess}</span>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-sm text-red-100"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-red-200"
                aria-hidden="true"
              />
              <span>{actionError}</span>
            </div>
          )}

          {/* Client & Timeline Cards */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-border-grey bg-graphite p-5 text-xs">
              <p className="font-semibold text-gold">Prepared For</p>
              <p className="mt-2 text-base font-bold text-warm-white">
                {q.clientName}
              </p>
              {q.clientCompany && (
                <p className="mt-0.5 text-warm-white/90">{q.clientCompany}</p>
              )}
              <p className="mt-1 font-mono text-soft-grey">{q.clientEmail}</p>
              {q.clientPhone && (
                <p className="mt-0.5 font-mono text-soft-grey">
                  {q.clientPhone}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border-grey bg-graphite p-5 text-xs">
              <p className="font-semibold text-gold">Quotation Metadata</p>
              <dl className="mt-2 grid grid-cols-2 gap-2.5">
                <div>
                  <dt className="text-soft-grey">Issued Date</dt>
                  <dd className="mt-0.5 font-mono text-warm-white tabular-nums">
                    {formatAdminDate(q.issuedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Valid Until</dt>
                  <dd className="mt-0.5 font-mono text-warm-white tabular-nums">
                    {q.validUntil ? formatAdminDate(q.validUntil) : 'Open'}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Expected Timeline</dt>
                  <dd className="mt-0.5 text-warm-white">
                    {q.expectedTimeline || 'Custom Schedule'}
                  </dd>
                </div>
                <div>
                  <dt className="text-soft-grey">Enquiry Reference</dt>
                  <dd className="mt-0.5 font-mono text-gold">
                    {q.enquiryReference || 'Direct Proposal'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Scope Overview */}
          <div className="rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-gold" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-warm-white">
                Scope &amp; Deliverables Summary
              </h2>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-soft-grey">
              {q.scopeSummary}
            </p>
            {q.projectDescription && (
              <p className="mt-3 border-t border-border-grey pt-3 whitespace-pre-wrap text-xs leading-relaxed text-soft-grey">
                {q.projectDescription}
              </p>
            )}
          </div>

          {/* Line Items & Pricing */}
          <div className="rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
            <h2 className="font-display text-base font-bold text-warm-white">
              Pricing Schedule ({q.currency})
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border-grey text-soft-grey">
                    <th className="py-2.5 pr-4 font-semibold">Deliverable</th>
                    <th className="py-2.5 px-3 text-right font-semibold">
                      Qty
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold">
                      Unit Price
                    </th>
                    <th className="py-2.5 pl-3 text-right font-semibold">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-grey">
                  {q.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-warm-white">
                          {it.name}
                        </p>
                        {it.description && (
                          <p className="mt-0.5 text-soft-grey">
                            {it.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-warm-white tabular-nums">
                        {it.quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-soft-grey tabular-nums">
                        {formatMoneyMinor(it.unit_price_minor, q.currency)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono font-semibold text-warm-white tabular-nums">
                        {formatMoneyMinor(it.line_total_minor, q.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-col items-end gap-1.5 border-t border-border-grey pt-4 font-mono text-xs tabular-nums">
              <p className="text-soft-grey">
                Subtotal:{' '}
                <span className="text-warm-white">
                  {formatMoneyMinor(q.subtotalMinor, q.currency)}
                </span>
              </p>
              {q.discountAmountMinor > 0 && (
                <p className="text-emerald-300">
                  Discount: -
                  {formatMoneyMinor(q.discountAmountMinor, q.currency)}
                </p>
              )}
              {q.taxAmountMinor > 0 && (
                <p className="text-soft-grey">
                  Tax ({q.taxRate}%): +
                  {formatMoneyMinor(q.taxAmountMinor, q.currency)}
                </p>
              )}
              <p className="mt-1 text-base font-bold text-gold">
                Total Amount: {formatMoneyMinor(q.totalAmountMinor, q.currency)}
              </p>
            </div>
          </div>

          {/* Payment Terms & Conditions */}
          {(q.paymentTerms.advanceAmountNote ||
            q.paymentTerms.remainingTerms ||
            q.paymentTerms.milestones ||
            q.assumptions ||
            q.exclusions) && (
            <div className="rounded-xl border border-border-grey bg-graphite p-5 sm:p-6 text-xs space-y-3">
              <h2 className="font-display text-base font-bold text-warm-white">
                Payment Terms &amp; Project Notes
              </h2>
              {q.paymentTerms.advanceAmountNote && (
                <p className="text-soft-grey">
                  <strong className="text-warm-white">Advance: </strong>
                  {q.paymentTerms.advanceAmountNote}
                </p>
              )}
              {q.paymentTerms.remainingTerms && (
                <p className="text-soft-grey">
                  <strong className="text-warm-white">Balance: </strong>
                  {q.paymentTerms.remainingTerms}
                </p>
              )}
              {q.paymentTerms.milestones && (
                <p className="text-soft-grey whitespace-pre-wrap">
                  <strong className="text-warm-white">Milestones: </strong>
                  {q.paymentTerms.milestones}
                </p>
              )}
              {q.paymentTerms.paymentInstructions && (
                <p className="text-soft-grey whitespace-pre-wrap">
                  <strong className="text-warm-white">
                    Payment Instructions:{' '}
                  </strong>
                  {q.paymentTerms.paymentInstructions}
                </p>
              )}
              {q.assumptions && (
                <p className="text-soft-grey whitespace-pre-wrap">
                  <strong className="text-warm-white">Assumptions: </strong>
                  {q.assumptions}
                </p>
              )}
              {q.exclusions && (
                <p className="text-soft-grey whitespace-pre-wrap">
                  <strong className="text-warm-white">Exclusions: </strong>
                  {q.exclusions}
                </p>
              )}
            </div>
          )}

          {/* Client Decision Panel */}
          <div className="rounded-xl border border-gold/40 bg-obsidian p-6">
            {q.status === 'APPROVED' ? (
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                <div>
                  <h2 className="font-display text-lg font-bold text-warm-white">
                    Quotation Approved (v{q.acceptedVersion ?? q.version})
                  </h2>
                  <p className="mt-1 text-xs text-soft-grey">
                    Accepted on {formatAdminDateTime(q.respondedAt)}. Thank you
                    for choosing Nexora Labs Creation.
                  </p>
                </div>
              </div>
            ) : !canRespond ? (
              <div>
                <h2 className="font-display text-base font-bold text-warm-white">
                  Current Status: {formatStatusLabel(q.status)}
                </h2>
                <p className="mt-1 text-xs text-soft-grey">
                  {q.status === 'REVISION_REQUESTED'
                    ? 'Your revision notes have been sent to Nexora Labs Creation. An updated quotation version will be shared shortly.'
                    : 'This quotation is currently closed to new responses.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-warm-white">
                    Respond to Quotation
                  </h2>
                  <p className="mt-1 text-xs text-soft-grey">
                    Review all deliverables and pricing above, then approve this
                    quotation, request adjustments, or decline.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveAction('accept')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Accept Quotation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAction('revision')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border-grey bg-graphite px-4 py-2 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4 text-gold" aria-hidden="true" />
                    <span>Request Revision</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAction('reject')}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-400/40 bg-graphite px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-950/50 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Reject Quotation</span>
                  </button>
                </div>

                {activeAction === 'accept' && (
                  <form
                    onSubmit={handleAccept}
                    className="space-y-3 rounded-lg border border-gold/40 bg-graphite p-4 text-xs"
                  >
                    <p className="font-semibold text-warm-white">
                      Confirm Acceptance of {q.quoteNumber} (v{q.version}) —{' '}
                      {formatMoneyMinor(q.totalAmountMinor, q.currency)}
                    </p>
                    <label className="flex items-start gap-2 text-soft-grey">
                      <input
                        type="checkbox"
                        required
                        checked={acceptConfirmed}
                        onChange={(e) => setAcceptConfirmed(e.target.checked)}
                        className="mt-0.5 accent-gold"
                      />
                      <span>
                        I confirm approval of the scope, deliverables, pricing,
                        and payment terms stated in this quotation.
                      </span>
                    </label>
                    <textarea
                      rows={2}
                      value={acceptNote}
                      onChange={(e) => setAcceptNote(e.target.value)}
                      placeholder="Optional kickoff note or preferred start date..."
                      className="w-full rounded-lg border border-border-grey bg-obsidian p-2.5 text-warm-white focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!acceptConfirmed || isSubmitting}
                      className="rounded-lg bg-gold px-4 py-2 font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmitting ? 'Submitting...' : 'Confirm & Accept'}
                    </button>
                  </form>
                )}

                {activeAction === 'revision' && (
                  <form
                    onSubmit={handleRevision}
                    className="space-y-3 rounded-lg border border-amber-400/40 bg-graphite p-4 text-xs"
                  >
                    <p className="font-semibold text-warm-white">
                      Request Scope or Pricing Revision
                    </p>
                    <textarea
                      rows={3}
                      required
                      minLength={5}
                      value={revisionMessage}
                      onChange={(e) => setRevisionMessage(e.target.value)}
                      placeholder="Specify deliverables, timeline, or budget adjustments you would like us to revise..."
                      className="w-full rounded-lg border border-border-grey bg-obsidian p-2.5 text-warm-white focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg bg-gold px-4 py-2 font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmitting ? 'Sending...' : 'Submit Revision Request'}
                    </button>
                  </form>
                )}

                {activeAction === 'reject' && (
                  <form
                    onSubmit={handleReject}
                    className="space-y-3 rounded-lg border border-red-400/40 bg-graphite p-4 text-xs"
                  >
                    <p className="font-semibold text-warm-white">
                      Decline Quotation
                    </p>
                    <textarea
                      rows={2}
                      required
                      minLength={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Please let us know why this quotation is not moving forward..."
                      className="w-full rounded-lg border border-border-grey bg-obsidian p-2.5 text-warm-white focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg border border-red-400/60 bg-red-950/60 px-4 py-2 font-semibold text-red-100 hover:bg-red-900/60 disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmitting ? 'Submitting...' : 'Confirm Rejection'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
