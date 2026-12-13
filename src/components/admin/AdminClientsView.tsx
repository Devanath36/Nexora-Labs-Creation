import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Copy, KeyRound, Save, Search} from 'lucide-react';
import {
  adminWorkspaceService,
  formatMoneyMinor,
  type AdminClientItem,
  type AdminEnquiryItem,
  type AdminProjectItem,
  type QuotationSummaryRow,
} from '../../services/adminWorkspaceService';
import {
  formatAdminDate,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

interface AdminClientsViewProps {
  selectedClientId: string | null;
  onSelectClient: (id: string | null) => void;
  onOpenEnquiry: (enquiryId: string) => void;
  onOpenQuotation: (quotationId: string) => void;
  onOpenProject?: (projectId: string) => void;
}

export function AdminClientsView({
  selectedClientId,
  onSelectClient,
  onOpenEnquiry,
  onOpenQuotation,
  onOpenProject,
}: AdminClientsViewProps) {
  const [clients, setClients] = useState<AdminClientItem[]>([]);
  const [q, setQ] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailClient, setDetailClient] = useState<AdminClientItem | null>(
    null
  );
  const [clientEnquiries, setClientEnquiries] = useState<AdminEnquiryItem[]>(
    []
  );
  const [clientQuotations, setClientQuotations] = useState<
    QuotationSummaryRow[]
  >([]);
  const [clientProjects, setClientProjects] = useState<AdminProjectItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isInviting, setIsInviting] = useState(false);
  const [inviteInfo, setInviteInfo] = useState<{
    inviteUrl: string;
    emailNote: string | null;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Edit profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminWorkspaceService.listClients(q.trim());
      setClients(res.clients);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load client directory.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [q]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const loadClientDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setSaveMessage(null);
    setSaveError(null);
    setInviteInfo(null);
    setCopiedInvite(false);
    try {
      const res = await adminWorkspaceService.getClientDetail(id);
      setDetailClient(res.client);
      setClientEnquiries(res.enquiries);
      setClientQuotations(res.quotations);
      setClientProjects(res.projects || []);
      setFullName(res.client.full_name);
      setPhone(res.client.phone ?? '');
      setCompany(res.client.company ?? '');
      setNotes(res.client.notes ?? '');
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to load client profile.'
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedClientId) {
      void loadClientDetail(selectedClientId);
    } else {
      setDetailClient(null);
    }
  }, [selectedClientId, loadClientDetail]);

  const handleInviteToPortal = async () => {
    if (!detailClient || isInviting) return;
    setIsInviting(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const res = await adminWorkspaceService.inviteClientToPortal(
        detailClient.id,
        true
      );
      setInviteInfo({
        inviteUrl: res.inviteUrl,
        emailNote: res.emailNote,
      });
      await Promise.all([loadClients(), loadClientDetail(detailClient.id)]);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Unable to issue Client Portal invitation.'
      );
    } finally {
      setIsInviting(false);
    }
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailClient || isSaving) return;
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await adminWorkspaceService.updateClient(detailClient.id, {
        fullName: fullName.trim(),
        phone: phone.trim(),
        company: company.trim(),
        notes: notes.trim(),
      });
      setSaveMessage('Client record updated.');
      await Promise.all([loadClients(), loadClientDetail(detailClient.id)]);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to update client.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-warm-white">
          Client Management
        </h2>
        <p className="mt-1 text-xs text-soft-grey">
          Unique client profiles deduplicated by email across all enquiries and
          quotations.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-soft-grey"
          aria-hidden="true"
        />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search client name, email, company, or phone..."
          aria-label="Search clients"
          className="w-full rounded-lg border border-border-grey bg-obsidian py-2 pr-3 pl-8 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-border-grey bg-graphite">
            <div className="border-b border-border-grey px-4 py-3 text-xs font-semibold text-warm-white">
              Clients ({clients.length})
            </div>

            {isLoading ? (
              <p className="p-6 text-xs text-soft-grey">Loading clients...</p>
            ) : clients.length === 0 ? (
              <p className="p-6 text-xs text-soft-grey">
                {q.trim() ? 'No clients match your search.' : 'No clients yet.'}
              </p>
            ) : (
              <div className="max-h-[640px] divide-y divide-border-grey overflow-y-auto">
                {clients.map((c) => {
                  const isSelected = selectedClientId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClient(c.id)}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-charcoal ring-1 ring-inset ring-gold/60'
                          : 'hover:bg-obsidian/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-warm-white">
                          {c.full_name}
                        </p>
                        <span className="font-mono text-[11px] text-gold tabular-nums">
                          {c.total_enquiries ?? 0} enq
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-soft-grey truncate">
                        {c.email}
                      </p>
                      {c.company && (
                        <p className="mt-1 text-xs text-warm-white/80">
                          {c.company}
                        </p>
                      )}
                      <p className="mt-1 font-mono text-[11px] text-soft-grey/75 tabular-nums">
                        First enquiry: {formatAdminDate(c.first_enquiry_date)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          {!selectedClientId ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
              Select a client to view details.
            </div>
          ) : detailLoading && !detailClient ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-xs text-soft-grey">
              Loading client profile...
            </div>
          ) : detailClient ? (
            <div className="space-y-5 rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-grey pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-warm-white">
                      {detailClient.full_name}
                    </h3>
                    {detailClient.portal_status && (
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                          detailClient.portal_status
                        )}`}
                      >
                        Portal: {formatStatusLabel(detailClient.portal_status)}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-gold">
                    {detailClient.email}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleInviteToPortal()}
                    disabled={isInviting}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-gold bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isInviting
                        ? 'Issuing Invite...'
                        : detailClient.portal_status === 'ACTIVE'
                          ? 'Reset / Re-Invite Portal'
                          : 'Invite to Client Portal'}
                    </span>
                  </button>
                  <p className="font-mono text-[11px] text-soft-grey tabular-nums">
                    {detailClient.total_enquiries ?? 0} enq · First:{' '}
                    {formatAdminDate(detailClient.first_enquiry_date)}
                  </p>
                </div>
              </div>

              {inviteInfo && (
                <div className="space-y-2 rounded-lg border border-gold/50 bg-obsidian p-3.5 text-xs">
                  <p className="font-semibold text-gold-champagne">
                    Client Portal Invite Ready
                  </p>
                  {inviteInfo.emailNote && (
                    <p className="text-soft-grey">{inviteInfo.emailNote}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="flex-1 truncate rounded border border-border-grey bg-charcoal px-2.5 py-1.5 font-mono text-[11px] text-warm-white">
                      {inviteInfo.inviteUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(inviteInfo.inviteUrl);
                        setCopiedInvite(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-gold px-3 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedInvite ? 'Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>
              )}

              {saveMessage && (
                <div className="rounded-lg border border-gold/50 bg-obsidian p-3 text-xs text-gold-champagne">
                  {saveMessage}
                </div>
              )}
              {saveError && (
                <div className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100">
                  {saveError}
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Contact Name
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
                      Phone
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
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
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-warm-white">
                    Internal Studio Notes
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Private notes about communication preferences, requirements, or scope..."
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-4 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSaving ? 'Saving...' : 'Save Client Profile'}</span>
                </button>
              </form>

              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Enquiry History ({clientEnquiries.length})
                </p>
                {clientEnquiries.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No enquiries yet.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {clientEnquiries.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => onOpenEnquiry(e.id)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-left text-xs hover:border-gold cursor-pointer"
                      >
                        <div>
                          <span className="font-mono font-semibold text-gold">
                            {e.reference_id}
                          </span>
                          <p className="mt-0.5 text-warm-white">
                            {e.project_name || e.service_interest}
                          </p>
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                            e.status
                          )}`}
                        >
                          {formatStatusLabel(e.status)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Associated Quotations ({clientQuotations.length})
                </p>
                {clientQuotations.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No quotations yet.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {clientQuotations.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => onOpenQuotation(q.id)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-left text-xs hover:border-gold cursor-pointer"
                      >
                        <div>
                          <span className="font-mono font-semibold text-gold">
                            {q.quote_number} (v{q.current_version})
                          </span>
                          <p className="mt-0.5 text-warm-white">{q.title}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-warm-white tabular-nums">
                            {formatMoneyMinor(q.total_amount_minor, q.currency)}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-soft-grey">
                            {formatStatusLabel(q.status)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Associated Projects ({clientProjects.length})
                </p>
                {clientProjects.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No projects yet.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {clientProjects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenProject?.(p.id)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-left text-xs hover:border-gold cursor-pointer"
                      >
                        <div>
                          <span className="font-mono font-semibold text-gold">
                            {p.project_ref}
                          </span>
                          <p className="mt-0.5 text-warm-white">{p.title}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-warm-white tabular-nums">
                            {p.progress_percent}%
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-soft-grey">
                            {formatStatusLabel(p.status)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
