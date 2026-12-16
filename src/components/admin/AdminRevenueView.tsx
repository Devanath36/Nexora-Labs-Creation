import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  adminWorkspaceService,
  formatMoneyMinor,
  INVOICE_STATUSES,
  PAYMENT_TYPES,
  type CurrencyRevenueBucket,
  type InvoiceStatus,
  type PaymentTransactionItem,
  type PaymentType,
  type ProjectInvoiceItem,
  type UninvoicedProjectOption,
} from '../../services/adminWorkspaceService';
import {formatAdminDate, formatStatusLabel, getStatusAccentClass} from './adminFormat';

export const AdminRevenueView: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [byCurrency, setByCurrency] = useState<
    Record<string, CurrencyRevenueBucket>
  >({});
  const [invoices, setInvoices] = useState<ProjectInvoiceItem[]>([]);
  const [recentPayments, setRecentPayments] = useState<
    PaymentTransactionItem[]
  >([]);
  const [projectsWithoutInvoice, setProjectsWithoutInvoice] = useState<
    UninvoicedProjectOption[]
  >([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    null
  );
  const [invoicePayments, setInvoicePayments] = useState<
    PaymentTransactionItem[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // New invoice form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [invProjectName, setInvProjectName] = useState('');
  const [invClientName, setInvClientName] = useState('');
  const [invCurrency, setInvCurrency] = useState<'INR' | 'USD' | 'EUR' | 'GBP'>(
    'INR'
  );
  const [invQuoted, setInvQuoted] = useState('');
  const [invAgreed, setInvAgreed] = useState('');
  const [invAdvance, setInvAdvance] = useState('');
  const [invStatus, setInvStatus] = useState<InvoiceStatus>('ISSUED');
  const [invDueDate, setInvDueDate] = useState('');
  const [invPayMethod, setInvPayMethod] = useState('Bank Transfer');
  const [invPayDate, setInvPayDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [invRefCode, setInvRefCode] = useState('');
  const [invNotes, setInvNotes] = useState('');
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);

  // Record payment form
  const [payAmount, setPayAmount] = useState('');
  const [payType, setPayType] = useState<PaymentType>('MILESTONE');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payRefCode, setPayRefCode] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);

  // Invoice status editing
  const [editInvoiceStatus, setEditInvoiceStatus] =
    useState<InvoiceStatus>('ISSUED');
  const [editDueDate, setEditDueDate] = useState('');
  const [isUpdatingInvoice, setIsUpdatingInvoice] = useState(false);

  const loadRevenue = useCallback(async (filter: string) => {
    setIsLoading(true);
    setError('');
    try {
      const data = await adminWorkspaceService.getRevenue(filter);
      setByCurrency(data.byCurrency);
      setInvoices(data.invoices);
      setRecentPayments(data.recentPayments);
      setProjectsWithoutInvoice(data.projectsWithoutInvoice);
      setSelectedInvoiceId((prev) =>
        prev && data.invoices.some((inv) => inv.id === prev)
          ? prev
          : data.invoices[0]?.id ?? null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load revenue data.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRevenue(statusFilter);
  }, [statusFilter, loadRevenue]);

  const selectedInvoice =
    invoices.find((inv) => inv.id === selectedInvoiceId) || null;

  const loadPaymentsForInvoice = useCallback(async (invoiceId: string) => {
    try {
      const res = await adminWorkspaceService.getInvoicePayments(invoiceId);
      setInvoicePayments(res.payments);
    } catch {
      setInvoicePayments([]);
    }
  }, []);

  useEffect(() => {
    if (selectedInvoice) {
      setEditInvoiceStatus(selectedInvoice.invoice_status);
      setEditDueDate(selectedInvoice.due_date || '');
      void loadPaymentsForInvoice(selectedInvoice.id);
    } else {
      setInvoicePayments([]);
    }
  }, [selectedInvoice, loadPaymentsForInvoice]);

  const handleSelectProjectPrefill = (projectId: string) => {
    setSelectedProjectId(projectId);
    const match = projectsWithoutInvoice.find((p) => p.id === projectId);
    if (match) {
      setInvProjectName(match.title);
      setInvClientName(match.client_name || 'Client');
      setInvCurrency(match.currency || 'INR');
      setInvQuoted(
        match.quoted_amount_minor != null
          ? String(match.quoted_amount_minor / 100)
          : match.budget_minor
            ? String(match.budget_minor / 100)
            : ''
      );
      setInvAgreed(match.budget_minor ? String(match.budget_minor / 100) : '');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setIsCreatingInvoice(true);
    try {
      const res = await adminWorkspaceService.createInvoice({
        projectId: selectedProjectId || null,
        projectName: invProjectName,
        clientName: invClientName,
        currency: invCurrency,
        quotedAmount: invQuoted || 0,
        agreedAmount: invAgreed || 0,
        advanceAmount: invAdvance || 0,
        invoiceStatus: invStatus,
        dueDate: invDueDate || undefined,
        paymentMethod: invPayMethod || undefined,
        paymentDate: invPayDate || undefined,
        referenceCode: invRefCode || undefined,
        notes: invNotes || undefined,
      });
      setFeedback(`Created invoice ${res.invoice.invoice_number}.`);
      setShowCreateForm(false);
      setSelectedProjectId('');
      setInvProjectName('');
      setInvClientName('');
      setInvQuoted('');
      setInvAgreed('');
      setInvAdvance('');
      setInvRefCode('');
      setInvNotes('');
      await loadRevenue(statusFilter);
      setSelectedInvoiceId(res.invoice.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create invoice record.'
      );
    } finally {
      setIsCreatingInvoice(false);
    }
  };

  const handleUpdateInvoiceStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setError('');
    setFeedback('');
    setIsUpdatingInvoice(true);
    try {
      await adminWorkspaceService.updateInvoice(selectedInvoice.id, {
        invoiceStatus: editInvoiceStatus,
        dueDate: editDueDate || undefined,
      });
      setFeedback(`Updated invoice ${selectedInvoice.invoice_number}.`);
      await loadRevenue(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update invoice status.'
      );
    } finally {
      setIsUpdatingInvoice(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setError('');
    setFeedback('');
    setIsRecordingPayment(true);
    try {
      await adminWorkspaceService.recordPayment(selectedInvoice.id, {
        amount: payAmount,
        paymentType: payType,
        paymentMethod: payMethod,
        paymentDate: payDate,
        referenceCode: payRefCode || undefined,
        notes: payNotes || undefined,
      });
      setFeedback('Verified payment recorded.');
      setPayAmount('');
      setPayRefCode('');
      setPayNotes('');
      await loadRevenue(statusFilter);
      await loadPaymentsForInvoice(selectedInvoice.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to record payment.'
      );
    } finally {
      setIsRecordingPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!selectedInvoice) return;
    setError('');
    setFeedback('');
    try {
      await adminWorkspaceService.deletePayment(selectedInvoice.id, paymentId);
      setFeedback('Payment entry removed and invoice balance recalculated.');
      await loadRevenue(statusFilter);
      await loadPaymentsForInvoice(selectedInvoice.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove payment entry.'
      );
    }
  };

  const currencyBuckets: CurrencyRevenueBucket[] =
    Object.values(byCurrency).length > 0
      ? Object.values(byCurrency)
      : [
          {
            currency: 'INR',
            quotedTotalMinor: 0,
            agreedTotalMinor: 0,
            advanceTotalMinor: 0,
            receivedRevenueMinor: 0,
            pendingPaymentsMinor: 0,
            invoiceCount: 0,
            paidInvoiceCount: 0,
            overdueInvoiceCount: 0,
          },
        ];

  return (
    <div className="space-y-6">
      {/* Header & Strict Accounting Notice */}
      <div className="flex flex-col gap-4 rounded-xl border border-border-grey bg-charcoal p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-gold" aria-hidden="true" />
            <h2 className="text-base font-bold text-warm-white">
              Revenue & Payment Tracking
            </h2>
          </div>
          <p className="mt-1 text-xs text-soft-grey">
            Quoted amounts, agreed project values, advances, pending balances,
            and actual received payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadRevenue(statusFilter)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-soft-grey hover:border-gold/50 hover:text-warm-white cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showCreateForm ? 'Close Form' : 'New Invoice Record'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-xs text-soft-grey">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
        <p>
          <span className="font-semibold text-warm-white">
            Accounting Integrity Rule:
          </span>{' '}
          Quotations and unpaid balances are tracked separately as pipeline/pending
          amounts and are never counted as received revenue. Actual Received
          Revenue sums only verified payment entries.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200"
        >
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Currency Summary Cards */}
      {currencyBuckets.map((bucket) => (
        <div key={bucket.currency} className="space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft-grey">
            Financial Summary ({bucket.currency}) · {bucket.invoiceCount}{' '}
            invoices ({bucket.paidInvoiceCount} paid
            {bucket.overdueInvoiceCount > 0
              ? `, ${bucket.overdueInvoiceCount} overdue`
              : ''}
            )
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-emerald-400/40 bg-charcoal p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-200">
                Actual Received Revenue
              </p>
              <p className="mt-2 font-mono text-xl font-bold text-emerald-200 tabular-nums">
                {formatMoneyMinor(bucket.receivedRevenueMinor, bucket.currency)}
              </p>
              <p className="mt-1 text-[11px] text-soft-grey">
                Verified received payments only
              </p>
            </div>

            <div className="rounded-xl border border-amber-400/40 bg-charcoal p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-amber-200">
                Pending Payments
              </p>
              <p className="mt-2 font-mono text-xl font-bold text-amber-200 tabular-nums">
                {formatMoneyMinor(bucket.pendingPaymentsMinor, bucket.currency)}
              </p>
              <p className="mt-1 text-[11px] text-soft-grey">
                Unpaid balance on active invoices
              </p>
            </div>

            <div className="rounded-xl border border-border-grey bg-charcoal p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Agreed Project Value
              </p>
              <p className="mt-2 font-mono text-xl font-bold text-warm-white tabular-nums">
                {formatMoneyMinor(bucket.agreedTotalMinor, bucket.currency)}
              </p>
              <p className="mt-1 text-[11px] text-soft-grey">
                Contracted project totals
              </p>
            </div>

            <div className="rounded-xl border border-border-grey bg-charcoal p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Advance Payments
              </p>
              <p className="mt-2 font-mono text-xl font-bold text-sky-200 tabular-nums">
                {formatMoneyMinor(bucket.advanceTotalMinor, bucket.currency)}
              </p>
              <p className="mt-1 text-[11px] text-soft-grey">
                Included in received revenue
              </p>
            </div>

            <div className="rounded-xl border border-border-grey bg-charcoal p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Quoted Amount
              </p>
              <p className="mt-2 font-mono text-xl font-bold text-gold-champagne tabular-nums">
                {formatMoneyMinor(bucket.quotedTotalMinor, bucket.currency)}
              </p>
              <p className="mt-1 text-[11px] text-soft-grey">
                Reference quote value (non-revenue)
              </p>
            </div>
          </div>
        </div>
      ))}

      {/* Create Invoice Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateInvoice}
          className="space-y-4 rounded-xl border border-gold/40 bg-charcoal p-5"
        >
          <h3 className="text-sm font-semibold text-warm-white">
            Create Project Invoice / Payment Tracker
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projectsWithoutInvoice.length > 0 && (
              <div className="lg:col-span-3">
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                  Link Existing Project (Optional)
                </label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => handleSelectProjectPrefill(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
                >
                  <option value="">
                    — Create standalone / custom invoice —
                  </option>
                  {projectsWithoutInvoice.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_ref} — {p.title} ({p.client_name || 'No client'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Project Name *
              </label>
              <input
                type="text"
                required
                value={invProjectName}
                onChange={(e) => setInvProjectName(e.target.value)}
                placeholder="e.g., E-Commerce Web Platform"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Client Name *
              </label>
              <input
                type="text"
                required
                value={invClientName}
                onChange={(e) => setInvClientName(e.target.value)}
                placeholder="Client full name or studio"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Currency
              </label>
              <select
                value={invCurrency}
                onChange={(e) =>
                  setInvCurrency(
                    e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP'
                  )
                }
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Quoted Amount
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invQuoted}
                onChange={(e) => setInvQuoted(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Agreed Project Amount *
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={invAgreed}
                onChange={(e) => setInvAgreed(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Advance Received Now (Optional)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invAdvance}
                onChange={(e) => setInvAdvance(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Invoice Status
              </label>
              <select
                value={invStatus}
                onChange={(e) => setInvStatus(e.target.value as InvoiceStatus)}
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              >
                {INVOICE_STATUSES.map((s) => (
                  <option
                    key={s}
                    value={s}
                    disabled={
                      s === 'PAID' &&
                      Number(invAgreed || 0) > 0 &&
                      Number(invAdvance || 0) < Number(invAgreed || 0)
                    }
                  >
                    {formatStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Due Date
              </label>
              <input
                type="date"
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            {Number(invAdvance || 0) > 0 && (
              <>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                    Advance Method
                  </label>
                  <input
                    type="text"
                    value={invPayMethod}
                    onChange={(e) => setInvPayMethod(e.target.value)}
                    placeholder="UPI / Bank Transfer"
                    className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                    Advance Date
                  </label>
                  <input
                    type="date"
                    value={invPayDate}
                    onChange={(e) => setInvPayDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                    Transaction Ref
                  </label>
                  <input
                    type="text"
                    value={invRefCode}
                    onChange={(e) => setInvRefCode(e.target.value)}
                    placeholder="UTR / Txn ID"
                    className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Billing / Milestone Notes
              </label>
              <input
                type="text"
                value={invNotes}
                onChange={(e) => setInvNotes(e.target.value)}
                placeholder="Payment schedule or invoice terms..."
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-lg border border-border-grey px-3 py-2 text-xs text-soft-grey hover:text-warm-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreatingInvoice}
              className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
            >
              {isCreatingInvoice ? 'Saving...' : 'Create Invoice Record'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar & Project-Wise Breakdown + Detail Panel */}
      <div className="flex flex-wrap items-center gap-2">
        {['ALL', ...INVOICE_STATUSES].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
              statusFilter === st
                ? 'border-gold bg-gold text-obsidian'
                : 'border-border-grey bg-charcoal text-soft-grey hover:text-warm-white'
            }`}
          >
            {formatStatusLabel(st)}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Project-Wise Revenue List */}
        <div className="rounded-xl border border-border-grey bg-charcoal lg:col-span-7">
          <div className="border-b border-border-grey px-5 py-3.5">
            <h3 className="text-sm font-semibold text-warm-white">
              Project-Wise Revenue & Invoices ({invoices.length})
            </h3>
          </div>

          {invoices.length === 0 ? (
            <p className="p-5 text-xs text-soft-grey">
              No project invoice records match the current filter. Click{' '}
              <span className="text-warm-white font-medium">
                New Invoice Record
              </span>{' '}
              to track a project’s agreed value and verified payments.
            </p>
          ) : (
            <div className="divide-y divide-border-grey/80">
              {invoices.map((inv) => {
                const isSelected = inv.id === selectedInvoice?.id;
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setSelectedInvoiceId(inv.id)}
                    className={`block w-full px-5 py-4 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-obsidian/80' : 'hover:bg-obsidian/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-gold-champagne">
                            {inv.invoice_number}
                          </span>
                          {inv.project_ref && (
                            <span className="font-mono text-[10px] text-soft-grey">
                              {inv.project_ref}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-warm-white">
                          {inv.project_name_snapshot}
                        </p>
                        <p className="text-xs text-soft-grey">
                          {inv.client_name_snapshot}
                          {inv.client_company ? ` · ${inv.client_company}` : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                          inv.invoice_status
                        )}`}
                      >
                        {formatStatusLabel(inv.invoice_status)}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-border-grey/60 bg-obsidian p-2.5 font-mono text-[11px] sm:grid-cols-4 tabular-nums">
                      <div>
                        <span className="block text-[9px] uppercase text-soft-grey">
                          Quoted
                        </span>
                        <span className="text-soft-grey">
                          {formatMoneyMinor(
                            inv.quoted_amount_minor,
                            inv.currency
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-soft-grey">
                          Agreed
                        </span>
                        <span className="text-warm-white">
                          {formatMoneyMinor(
                            inv.agreed_amount_minor,
                            inv.currency
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-soft-grey">
                          Received
                        </span>
                        <span className="text-emerald-200">
                          {formatMoneyMinor(
                            inv.received_amount_minor,
                            inv.currency
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-soft-grey">
                          Balance
                        </span>
                        <span className="text-amber-200">
                          {formatMoneyMinor(
                            inv.remaining_balance_minor,
                            inv.currency
                          )}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Invoice & Payment Recorder */}
        <div className="rounded-xl border border-border-grey bg-charcoal p-5 lg:col-span-5">
          {!selectedInvoice ? (
            <p className="py-12 text-center text-xs text-soft-grey">
              Select a project invoice to view payment entries, update status,
              or record a received payment.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border-grey pb-4">
                <div>
                  <p className="font-mono text-xs text-gold-champagne">
                    {selectedInvoice.invoice_number}
                  </p>
                  <h3 className="mt-1 text-base font-bold text-warm-white">
                    {selectedInvoice.project_name_snapshot}
                  </h3>
                  <p className="text-xs text-soft-grey">
                    Client: {selectedInvoice.client_name_snapshot}
                  </p>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                    selectedInvoice.invoice_status
                  )}`}
                >
                  {formatStatusLabel(selectedInvoice.invoice_status)}
                </span>
              </div>

              {/* Financial Breakdown */}
              <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border-grey bg-obsidian p-3 font-mono text-xs tabular-nums">
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Quoted Amount
                  </span>
                  <p className="text-soft-grey">
                    {formatMoneyMinor(
                      selectedInvoice.quoted_amount_minor,
                      selectedInvoice.currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Agreed Amount
                  </span>
                  <p className="text-warm-white font-semibold">
                    {formatMoneyMinor(
                      selectedInvoice.agreed_amount_minor,
                      selectedInvoice.currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Advance Received
                  </span>
                  <p className="text-sky-200">
                    {formatMoneyMinor(
                      selectedInvoice.advance_amount_minor,
                      selectedInvoice.currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Total Received
                  </span>
                  <p className="text-emerald-200 font-semibold">
                    {formatMoneyMinor(
                      selectedInvoice.received_amount_minor,
                      selectedInvoice.currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Remaining Balance
                  </span>
                  <p className="text-amber-200 font-semibold">
                    {formatMoneyMinor(
                      selectedInvoice.remaining_balance_minor,
                      selectedInvoice.currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-soft-grey">
                    Due Date
                  </span>
                  <p className="text-warm-white">
                    {formatAdminDate(selectedInvoice.due_date)}
                  </p>
                </div>
              </div>

              {/* Update Invoice Status / Due Date */}
              <form
                onSubmit={handleUpdateInvoiceStatus}
                className="grid grid-cols-1 gap-2 rounded-lg border border-border-grey bg-obsidian p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <label className="block font-mono text-[10px] uppercase text-soft-grey">
                    Status
                  </label>
                  <select
                    value={editInvoiceStatus}
                    onChange={(e) =>
                      setEditInvoiceStatus(e.target.value as InvoiceStatus)
                    }
                    className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                  >
                    {INVOICE_STATUSES.map((s) => (
                      <option
                        key={s}
                        value={s}
                        disabled={
                          s === 'PAID' &&
                          selectedInvoice.agreed_amount_minor > 0 &&
                          selectedInvoice.received_amount_minor <
                            selectedInvoice.agreed_amount_minor
                        }
                      >
                        {formatStatusLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-mono text-[10px] uppercase text-soft-grey">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                  />
                </div>
                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    disabled={isUpdatingInvoice}
                    className="w-full rounded border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold hover:text-gold-champagne cursor-pointer"
                  >
                    {isUpdatingInvoice ? '...' : 'Update'}
                  </button>
                </div>
              </form>

              {/* Record Payment Form */}
              {selectedInvoice.invoice_status !== 'CANCELLED' &&
                selectedInvoice.remaining_balance_minor > 0 && (
                  <form
                    onSubmit={handleRecordPayment}
                    className="space-y-3 rounded-lg border border-gold/40 bg-obsidian p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard
                        className="h-3.5 w-3.5 text-gold"
                        aria-hidden="true"
                      />
                      <p className="text-xs font-semibold text-warm-white">
                        Record Verified Payment
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-soft-grey">
                          Amount ({selectedInvoice.currency}) *
                        </label>
                        <input
                          type="number"
                          required
                          min="0.01"
                          step="0.01"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder={String(
                            (
                              selectedInvoice.remaining_balance_minor / 100
                            ).toFixed(2)
                          )}
                          className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-soft-grey">
                          Type
                        </label>
                        <select
                          value={payType}
                          onChange={(e) =>
                            setPayType(e.target.value as PaymentType)
                          }
                          className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                        >
                          {PAYMENT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-soft-grey">
                          Method
                        </label>
                        <input
                          type="text"
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value)}
                          className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-soft-grey">
                          Date
                        </label>
                        <input
                          type="date"
                          value={payDate}
                          onChange={(e) => setPayDate(e.target.value)}
                          className="mt-1 w-full rounded border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        value={payRefCode}
                        onChange={(e) => setPayRefCode(e.target.value)}
                        placeholder="Reference / UTR / Receipt code"
                        className="col-span-2 rounded border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                      />
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder="Payment note (optional)"
                        className="col-span-2 rounded border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white focus:border-gold focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isRecordingPayment}
                      className="w-full rounded-lg bg-gold py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                    >
                      {isRecordingPayment
                        ? 'Recording...'
                        : 'Record Received Payment'}
                    </button>
                  </form>
                )}

              {/* Payment History for Selected Invoice */}
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                  Verified Payments ({invoicePayments.length})
                </p>
                {invoicePayments.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No payments recorded on this invoice yet.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {invoicePayments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-border-grey bg-obsidian p-2.5 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-emerald-200 tabular-nums">
                            {formatMoneyMinor(p.amount_minor, p.currency)} ·{' '}
                            <span className="text-[10px] text-gold-champagne">
                              {p.payment_type}
                            </span>
                          </p>
                          <p className="text-[11px] text-soft-grey">
                            {formatAdminDate(p.payment_date)} · {p.payment_method}
                            {p.reference_code ? ` · Ref: ${p.reference_code}` : ''}
                          </p>
                          {p.notes && (
                            <p className="mt-0.5 text-[11px] text-soft-grey">
                              {p.notes}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeletePayment(p.id)}
                          aria-label="Remove payment entry"
                          className="rounded border border-border-grey p-1 text-soft-grey hover:border-red-400/60 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Payments Ledger */}
      {recentPayments.length > 0 && (
        <div className="rounded-xl border border-border-grey bg-charcoal p-5">
          <h3 className="text-sm font-semibold text-warm-white">
            Recent Payment Ledger
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-grey font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                  <th className="pb-2 pr-3">Date</th>
                  <th className="pb-2 pr-3">Invoice</th>
                  <th className="pb-2 pr-3">Project / Client</th>
                  <th className="pb-2 pr-3">Type / Method</th>
                  <th className="pb-2 text-right">Amount Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-grey/60">
                {recentPayments.map((pt) => (
                  <tr key={pt.id}>
                    <td className="py-2 pr-3 font-mono text-soft-grey tabular-nums">
                      {formatAdminDate(pt.payment_date)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-gold-champagne">
                      {pt.invoice_number}
                    </td>
                    <td className="py-2 pr-3 text-warm-white">
                      {pt.project_name_snapshot}{' '}
                      <span className="text-soft-grey">
                        ({pt.client_name_snapshot})
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-soft-grey">
                      {pt.payment_type} · {pt.payment_method}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-emerald-200 tabular-nums">
                      {formatMoneyMinor(pt.amount_minor, pt.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
