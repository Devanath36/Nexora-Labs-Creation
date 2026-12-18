import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  GitBranch,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {apiUrl} from '../../config/apiBase';
import {
  ADMIN_QUOTATION_STATUSES,
  adminWorkspaceService,
  formatMoneyMinor,
  type AdminClientItem,
  type AdminEnquiryItem,
  type ProjectMessageItem,
  type QuotationInputPayload,
  type QuotationLineItemRow,
  type QuotationPaymentTerms,
  type QuotationPdfMode,
  type QuotationResponseRow,
  type QuotationStatusHistoryRow,
  type QuotationSummaryRow,
  type QuotationVersionRow,
} from '../../services/adminWorkspaceService';
import {
  formatBytes,
  prepareMessageAttachment,
  prepareQuotationPdfFile,
  type PreparedAttachment,
  type PreparedQuotationPdf,
} from '../../utils/attachmentHelper';
import {PdfDocumentViewer} from '../common/PdfDocumentViewer';
import {
  formatAdminDate,
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

interface AdminQuotationsViewProps {
  selectedQuotationId: string | null;
  onSelectQuotation: (id: string | null) => void;
  prefillEnquiry: AdminEnquiryItem | null;
  prefillMode?: 'GENERATED' | 'UPLOADED';
  onConsumePrefillEnquiry: () => void;
  defaultCurrency?: 'INR' | 'USD' | 'EUR' | 'GBP';
}

interface DraftLineItem {
  name: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

type BuilderMode = 'none' | 'create' | 'edit' | 'revision';

function emptyLineItem(): DraftLineItem {
  return {name: '', description: '', quantity: '1', unitPrice: '0'};
}

function defaultValidUntilDate(): string {
  const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function AdminQuotationsView({
  selectedQuotationId,
  onSelectQuotation,
  prefillEnquiry,
  prefillMode = 'GENERATED',
  onConsumePrefillEnquiry,
  defaultCurrency = 'INR',
}: AdminQuotationsViewProps) {
  const [quotations, setQuotations] = useState<QuotationSummaryRow[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    draft: 0,
    sent: 0,
    pendingClientResponse: 0,
    approved: 0,
    rejected: 0,
    revisionRequested: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [createdFrom, setCreatedFrom] = useState('');
  const [expiresBefore, setExpiresBefore] = useState('');

  // Detail state
  const [maxPdfMb, setMaxPdfMb] = useState(10);
  const [detailQuotation, setDetailQuotation] =
    useState<QuotationSummaryRow | null>(null);
  const [detailItems, setDetailItems] = useState<QuotationLineItemRow[]>([]);
  const [detailVersions, setDetailVersions] = useState<QuotationVersionRow[]>(
    []
  );
  const [detailResponses, setDetailResponses] = useState<
    QuotationResponseRow[]
  >([]);
  const [detailHistory, setDetailHistory] = useState<
    QuotationStatusHistoryRow[]
  >([]);
  const [detailMessages, setDetailMessages] = useState<ProjectMessageItem[]>(
    []
  );
  const [hasActiveLink, setHasActiveLink] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showPdfPreview, setShowPdfPreview] = useState(true);
  const [viewerVersion, setViewerVersion] = useState<number>(1);

  // Submission / share link result
  const [sendEmailFlag, setSendEmailFlag] = useState(true);
  const [submitClientMessage, setSubmitClientMessage] = useState('');
  const [submitInternalNotes, setSubmitInternalNotes] = useState('');
  const [sentLinkInfo, setSentLinkInfo] = useState<{
    accessUrl: string;
    accessPath: string;
    expiresAt: string;
    emailSent: boolean;
    emailNote: string | null;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Draft PDF replacement in detail view
  const replacePdfInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingDraftPdf, setIsUploadingDraftPdf] = useState(false);

  // Quotation Discussion composer state
  const [quoteReplyText, setQuoteReplyText] = useState('');
  const [quoteReplyAttachment, setQuoteReplyAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingQuoteReply, setIsSendingQuoteReply] = useState(false);
  const quoteFileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(
    null
  );

  // Builder state
  const [builderMode, setBuilderMode] = useState<BuilderMode>('none');
  const [formPdfMode, setFormPdfMode] = useState<QuotationPdfMode>('GENERATED');
  const [formQuotedTotal, setFormQuotedTotal] = useState('');
  const [formClientMessage, setFormClientMessage] = useState('');
  const [formInternalNotes, setFormInternalNotes] = useState('');
  const [selectedUploadPdf, setSelectedUploadPdf] =
    useState<PreparedQuotationPdf | null>(null);
  const [uploadPdfError, setUploadPdfError] = useState<string | null>(null);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const builderSubmitIntentRef = useRef<'draft' | 'submit'>('draft');
  const builderPdfInputRef = useRef<HTMLInputElement | null>(null);

  const [availableEnquiries, setAvailableEnquiries] = useState<
    AdminEnquiryItem[]
  >([]);
  const [availableClients, setAvailableClients] = useState<AdminClientItem[]>(
    []
  );
  const [formEnquiryId, setFormEnquiryId] = useState<string>('');
  const [formClientId, setFormClientId] = useState<string>('');
  const [formClientName, setFormClientName] = useState('');
  const [formClientCompany, setFormClientCompany] = useState('');
  const [formClientEmail, setFormClientEmail] = useState('');
  const [formClientPhone, setFormClientPhone] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formRequestedService, setFormRequestedService] = useState('');
  const [formProjectDescription, setFormProjectDescription] = useState('');
  const [formScopeSummary, setFormScopeSummary] = useState('');
  const [formExpectedTimeline, setFormExpectedTimeline] = useState('');
  const [formCompletionDate, setFormCompletionDate] = useState('');
  const [formAssumptions, setFormAssumptions] = useState('');
  const [formExclusions, setFormExclusions] = useState('');
  const [formCurrency, setFormCurrency] = useState<
    'INR' | 'USD' | 'EUR' | 'GBP'
  >(defaultCurrency);
  const [formDiscountType, setFormDiscountType] = useState<
    'NONE' | 'FIXED' | 'PERCENT'
  >('NONE');
  const [formDiscountValue, setFormDiscountValue] = useState('0');
  const [formTaxRate, setFormTaxRate] = useState('0');
  const [formValidUntil, setFormValidUntil] = useState(defaultValidUntilDate);
  const [formAdvancePercent, setFormAdvancePercent] = useState('50');
  const [formAdvanceNote, setFormAdvanceNote] = useState(
    '50% advance to initiate architecture and sprint kickoff'
  );
  const [formRemainingTerms, setFormRemainingTerms] = useState(
    '30% on staging sign-off, 20% prior to production deployment'
  );
  const [formMilestones, setFormMilestones] = useState('');
  const [formPaymentInstructions, setFormPaymentInstructions] = useState('');
  const [formConditions, setFormConditions] = useState('');
  const [formChangeSummary, setFormChangeSummary] = useState('');
  const [formItems, setFormItems] = useState<DraftLineItem[]>([
    emptyLineItem(),
  ]);

  const loadList = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminWorkspaceService.listQuotations({
        q: q.trim(),
        status: statusFilter,
        createdFrom,
        expiresBefore,
      });
      if (res.maxPdfMb) setMaxPdfMb(res.maxPdfMb);
      setQuotations(res.quotations);
      setStats(res.stats);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load quotations.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [q, statusFilter, createdFrom, expiresBefore]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [enqRes, cliRes] = await Promise.all([
        adminWorkspaceService.listEnquiries({}),
        adminWorkspaceService.listClients(),
      ]);
      setAvailableEnquiries(enqRes.enquiries);
      setAvailableClients(cliRes.clients);
    } catch {
      // ignore helper load failures
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await adminWorkspaceService.getQuotationDetail(id);
      if (res.maxPdfMb) setMaxPdfMb(res.maxPdfMb);
      setDetailQuotation(res.quotation);
      setDetailItems(res.items);
      setDetailVersions(res.versions);
      setDetailResponses(res.responses);
      setDetailHistory(res.statusHistory);
      setDetailMessages(res.messages || []);
      setHasActiveLink(res.hasActiveClientLink);
      setViewerVersion(res.quotation.current_version);
      setSubmitClientMessage(res.quotation.client_message ?? '');
      setSubmitInternalNotes(res.quotation.internal_notes ?? '');
      setPreviewAttachmentId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to load quotation.'
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedQuotationId && builderMode === 'none') {
      void loadDetail(selectedQuotationId);
    } else if (!selectedQuotationId) {
      setDetailQuotation(null);
      setDetailMessages([]);
    }
  }, [selectedQuotationId, builderMode, loadDetail]);

  const startCreateBuilder = useCallback(
    (sourceEnquiry?: AdminEnquiryItem, mode: QuotationPdfMode = 'GENERATED') => {
      void loadReferenceData();
      setActionError(null);
      setActionMessage(null);
      setSentLinkInfo(null);
      setSelectedUploadPdf(null);
      setUploadPdfError(null);
      setFormPdfMode(mode);
      setFormQuotedTotal('');
      setFormClientMessage('');
      setFormInternalNotes('');
      setBuilderMode('create');

      if (sourceEnquiry) {
        setFormEnquiryId(sourceEnquiry.id);
        setFormClientId(sourceEnquiry.client_id ?? '');
        setFormClientName(sourceEnquiry.full_name);
        setFormClientCompany(sourceEnquiry.company_or_organization ?? '');
        setFormClientEmail(sourceEnquiry.email);
        setFormClientPhone(sourceEnquiry.phone ?? '');
        setFormTitle(
          sourceEnquiry.project_name || `${sourceEnquiry.service_interest} Build`
        );
        setFormRequestedService(sourceEnquiry.service_interest);
        setFormProjectDescription(sourceEnquiry.project_summary);
        setFormScopeSummary(
          mode === 'UPLOADED'
            ? `Prepared quotation PDF for ${sourceEnquiry.service_interest} (${sourceEnquiry.reference_id}).`
            : ''
        );
        setFormExpectedTimeline(sourceEnquiry.target_timeline || '');
        setFormItems([
          {
            name: sourceEnquiry.service_interest,
            description: '',
            quantity: '1',
            unitPrice: '0',
          },
        ]);
      } else {
        setFormEnquiryId('');
        setFormClientId('');
        setFormClientName('');
        setFormClientCompany('');
        setFormClientEmail('');
        setFormClientPhone('');
        setFormTitle('');
        setFormRequestedService('');
        setFormProjectDescription('');
        setFormScopeSummary('');
        setFormExpectedTimeline('');
        setFormItems([emptyLineItem()]);
      }

      setFormCompletionDate('');
      setFormAssumptions('');
      setFormExclusions('');
      setFormCurrency(defaultCurrency);
      setFormDiscountType('NONE');
      setFormDiscountValue('0');
      setFormTaxRate('0');
      setFormValidUntil(defaultValidUntilDate());
      setFormAdvancePercent('');
      setFormAdvanceNote('');
      setFormRemainingTerms('');
      setFormMilestones('');
      setFormPaymentInstructions('');
      setFormConditions('');
      setFormChangeSummary('');
    },
    [defaultCurrency, loadReferenceData]
  );

  useEffect(() => {
    if (prefillEnquiry) {
      startCreateBuilder(prefillEnquiry, prefillMode);
      onConsumePrefillEnquiry();
    }
  }, [prefillEnquiry, prefillMode, startCreateBuilder, onConsumePrefillEnquiry]);

  const startEditOrRevision = (mode: 'edit' | 'revision') => {
    if (!detailQuotation) return;
    setActionError(null);
    setActionMessage(null);
    setSelectedUploadPdf(null);
    setUploadPdfError(null);
    setFormPdfMode(
      detailQuotation.pdf_mode === 'UPLOADED' ? 'UPLOADED' : 'GENERATED'
    );
    setFormQuotedTotal(
      detailQuotation.total_amount_minor > 0
        ? String((detailQuotation.total_amount_minor / 100).toFixed(2))
        : ''
    );
    setFormClientMessage(
      mode === 'revision' ? '' : detailQuotation.client_message ?? ''
    );
    setFormInternalNotes(detailQuotation.internal_notes ?? '');
    setBuilderMode(mode);

    let pt: QuotationPaymentTerms = {};
    if (detailQuotation.payment_terms_json) {
      try {
        pt = JSON.parse(detailQuotation.payment_terms_json);
      } catch {
        pt = {};
      }
    }

    setFormEnquiryId(detailQuotation.enquiry_id ?? '');
    setFormClientId(detailQuotation.client_id ?? '');
    setFormClientName(detailQuotation.client_name);
    setFormClientCompany(detailQuotation.client_company ?? '');
    setFormClientEmail(detailQuotation.client_email);
    setFormClientPhone(detailQuotation.client_phone ?? '');
    setFormTitle(detailQuotation.title);
    setFormRequestedService(detailQuotation.requested_service ?? '');
    setFormProjectDescription(detailQuotation.project_description ?? '');
    setFormScopeSummary(detailQuotation.scope_summary ?? '');
    setFormExpectedTimeline(detailQuotation.expected_timeline ?? '');
    setFormCompletionDate(detailQuotation.estimated_completion_date ?? '');
    setFormAssumptions(detailQuotation.assumptions ?? '');
    setFormExclusions(detailQuotation.exclusions ?? '');
    setFormCurrency(detailQuotation.currency);
    setFormDiscountType(detailQuotation.discount_type ?? 'NONE');
    setFormDiscountValue(String(detailQuotation.discount_value ?? 0));
    setFormTaxRate(String(detailQuotation.tax_rate ?? 0));
    setFormValidUntil(detailQuotation.valid_until || defaultValidUntilDate());
    setFormAdvancePercent(
      pt.advancePercent !== undefined ? String(pt.advancePercent) : '50'
    );
    setFormAdvanceNote(pt.advanceAmountNote ?? '');
    setFormRemainingTerms(pt.remainingTerms ?? '');
    setFormMilestones(pt.milestones ?? '');
    setFormPaymentInstructions(pt.paymentInstructions ?? '');
    setFormConditions(pt.conditions ?? '');
    setFormChangeSummary(
      mode === 'revision'
        ? `Updated quotation v${detailQuotation.current_version + 1}`
        : ''
    );
    setFormItems(
      detailItems.length > 0
        ? detailItems.map((it) => ({
            name: it.name,
            description: it.description ?? '',
            quantity: String(it.quantity),
            unitPrice: String((it.unit_price_minor / 100).toFixed(2)),
          }))
        : [emptyLineItem()]
    );
  };

  // Preview calculation mirroring backend minor-unit rules
  const previewTotals = useMemo(() => {
    let subtotalMinor = 0;
    for (const item of formItems) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const unitMinor = Math.max(
        0,
        Math.round((Number(item.unitPrice) || 0) * 100)
      );
      subtotalMinor += Math.round(qty * unitMinor);
    }
    const rawDisc = Math.max(0, Number(formDiscountValue) || 0);
    let discountAmountMinor = 0;
    if (formDiscountType === 'PERCENT') {
      discountAmountMinor = Math.round(
        (subtotalMinor * Math.min(100, rawDisc)) / 100
      );
    } else if (formDiscountType === 'FIXED') {
      discountAmountMinor = Math.min(subtotalMinor, Math.round(rawDisc * 100));
    }
    const taxableMinor = Math.max(0, subtotalMinor - discountAmountMinor);
    const rate = Math.min(100, Math.max(0, Number(formTaxRate) || 0));
    const taxAmountMinor = Math.round((taxableMinor * rate) / 100);
    const totalAmountMinor = taxableMinor + taxAmountMinor;
    return {
      subtotalMinor,
      discountAmountMinor,
      taxAmountMinor,
      totalAmountMinor,
    };
  }, [formItems, formDiscountType, formDiscountValue, formTaxRate]);

  const handleQuotationPdfFile = async (file: File | null) => {
    if (!file) return;
    setUploadPdfError(null);
    setActionError(null);
    try {
      const prepared = await prepareQuotationPdfFile(file, maxPdfMb);
      setSelectedUploadPdf(prepared);
      if (!formTitle.trim()) {
        setFormTitle(file.name.replace(/\.pdf$/i, ''));
      }
      if (!formScopeSummary.trim()) {
        setFormScopeSummary(`Prepared quotation PDF attached (${file.name}).`);
      }
    } catch (err) {
      setUploadPdfError(
        err instanceof Error ? err.message : 'Unable to read selected PDF.'
      );
    }
  };

  const handleBuilderDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPdf(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    void handleQuotationPdfFile(file);
  };

  const handleBuilderSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isMutating) return;
    setActionError(null);
    setActionMessage(null);
    setUploadPdfError(null);

    const isUploadedMode = formPdfMode === 'UPLOADED';
    const hasExistingDraftPdf =
      builderMode === 'edit' &&
      detailQuotation?.pdf_mode === 'UPLOADED' &&
      Boolean(detailQuotation?.pdf_original_name);

    if (
      isUploadedMode &&
      !selectedUploadPdf &&
      !hasExistingDraftPdf &&
      (builderMode === 'create' ||
        builderMode === 'edit' ||
        builderSubmitIntentRef.current === 'submit')
    ) {
      setUploadPdfError('Please select a valid .pdf quotation file to upload.');
      return;
    }

    setIsMutating(true);

    const parsedQuotedTotal = Number(formQuotedTotal);
    const hasQuotedTotal =
      formQuotedTotal.trim() !== '' &&
      Number.isFinite(parsedQuotedTotal) &&
      parsedQuotedTotal >= 0;

    const payload: QuotationInputPayload = {
      ...(formEnquiryId ? {enquiryId: formEnquiryId} : {}),
      ...(formClientId ? {clientId: formClientId} : {}),
      pdfMode: formPdfMode,
      ...(selectedUploadPdf
        ? {
            uploadedPdf: {
              fileName: selectedUploadPdf.fileName,
              mimeType: selectedUploadPdf.mimeType,
              dataBase64: selectedUploadPdf.dataBase64,
            },
          }
        : {}),
      ...(isUploadedMode && hasQuotedTotal
        ? {quotedTotal: parsedQuotedTotal}
        : {}),
      ...(formClientMessage.trim()
        ? {clientMessage: formClientMessage.trim()}
        : {}),
      ...(formInternalNotes.trim()
        ? {internalNotes: formInternalNotes.trim()}
        : {}),
      clientName: formClientName.trim(),
      clientCompany: formClientCompany.trim(),
      clientEmail: formClientEmail.trim(),
      clientPhone: formClientPhone.trim(),
      title: formTitle.trim(),
      requestedService: formRequestedService.trim(),
      projectDescription: formProjectDescription.trim(),
      scopeSummary: formScopeSummary.trim(),
      expectedTimeline: formExpectedTimeline.trim(),
      estimatedCompletionDate: formCompletionDate.trim(),
      assumptions: formAssumptions.trim(),
      exclusions: formExclusions.trim(),
      currency: formCurrency,
      discountType: isUploadedMode ? 'NONE' : formDiscountType,
      discountValue: isUploadedMode ? 0 : Number(formDiscountValue) || 0,
      taxRate: isUploadedMode ? 0 : Number(formTaxRate) || 0,
      validUntil: formValidUntil.trim(),
      paymentTerms: {
        ...(formAdvancePercent
          ? {advancePercent: Number(formAdvancePercent) || 0}
          : {}),
        advanceAmountNote: formAdvanceNote.trim(),
        remainingTerms: formRemainingTerms.trim(),
        milestones: formMilestones.trim(),
        paymentInstructions: formPaymentInstructions.trim(),
        conditions: formConditions.trim(),
      },
      items: isUploadedMode
        ? []
        : formItems.map((it) => ({
            name: it.name.trim(),
            description: it.description.trim(),
            quantity: Number(it.quantity) || 1,
            unitPrice: Number(it.unitPrice) || 0,
          })),
      ...(builderMode === 'revision' && formChangeSummary.trim()
        ? {changeSummary: formChangeSummary.trim()}
        : {}),
    };

    try {
      let resultId = selectedQuotationId;
      let savedQuoteNumber = detailQuotation?.quote_number ?? '';
      let savedVersion = detailQuotation?.current_version ?? 1;

      if (builderMode === 'create') {
        const res = await adminWorkspaceService.createQuotation(payload);
        resultId = res.quotation.id;
        savedQuoteNumber = res.quotation.quote_number;
        savedVersion = res.quotation.current_version;
      } else if (builderMode === 'edit' && detailQuotation) {
        const res = await adminWorkspaceService.updateDraftQuotation(
          detailQuotation.id,
          payload
        );
        resultId = res.quotation.id;
        savedQuoteNumber = res.quotation.quote_number;
        savedVersion = res.quotation.current_version;
      } else if (builderMode === 'revision' && detailQuotation) {
        const res = await adminWorkspaceService.createQuotationRevision(
          detailQuotation.id,
          payload
        );
        resultId = res.quotation.id;
        savedQuoteNumber = res.quotation.quote_number;
        savedVersion = res.quotation.current_version;
      }

      if (builderSubmitIntentRef.current === 'submit' && resultId) {
        const sendRes = await adminWorkspaceService.submitQuotation(resultId, {
          clientMessage: formClientMessage.trim() || undefined,
          internalNotes: formInternalNotes.trim() || undefined,
          sendEmail: sendEmailFlag,
        });
        setSentLinkInfo({
          accessUrl: sendRes.accessUrl,
          accessPath: sendRes.accessPath,
          expiresAt: sendRes.expiresAt,
          emailSent: sendRes.emailSent,
          emailNote: sendRes.emailNote,
        });
        setBuilderMode('none');
        setSelectedUploadPdf(null);
        await loadList();
        onSelectQuotation(resultId);
        await loadDetail(resultId);
        setActionMessage(
          `Quotation ${savedQuoteNumber} (v${savedVersion}) submitted to Client Portal.`
        );
      } else {
        setBuilderMode('none');
        setSelectedUploadPdf(null);
        await loadList();
        if (resultId) {
          onSelectQuotation(resultId);
          await loadDetail(resultId);
        }
        setActionMessage(
          builderMode === 'create'
            ? `Saved draft quotation ${savedQuoteNumber}.`
            : builderMode === 'edit'
              ? `Updated draft ${savedQuoteNumber}.`
              : `Created draft revision v${savedVersion} for ${savedQuoteNumber}.`
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save quotation.'
      );
    } finally {
      builderSubmitIntentRef.current = 'draft';
      setIsMutating(false);
    }
  };

  const handleSendQuotation = async () => {
    if (!detailQuotation || isMutating) return;
    setIsMutating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await adminWorkspaceService.submitQuotation(
        detailQuotation.id,
        {
          clientMessage: submitClientMessage,
          internalNotes: submitInternalNotes,
          sendEmail: sendEmailFlag,
        }
      );
      setSentLinkInfo({
        accessUrl: res.accessUrl,
        accessPath: res.accessPath,
        expiresAt: res.expiresAt,
        emailSent: res.emailSent,
        emailNote: res.emailNote,
      });
      await Promise.all([loadList(), loadDetail(detailQuotation.id)]);
      setActionMessage(
        res.emailSent
          ? `Quotation submitted to Client Portal and emailed to ${detailQuotation.client_email}.`
          : `Quotation submitted to Client Portal with active client link.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to submit quotation.'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleReplaceDraftPdf = async (file: File | null) => {
    if (!file || !detailQuotation || isUploadingDraftPdf) return;
    setIsUploadingDraftPdf(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const prepared = await prepareQuotationPdfFile(file, maxPdfMb);
      await adminWorkspaceService.uploadDraftQuotationPdf(detailQuotation.id, {
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        dataBase64: prepared.dataBase64,
      });
      await Promise.all([loadList(), loadDetail(detailQuotation.id)]);
      setActionMessage(`Uploaded PDF "${prepared.fileName}" to draft.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to upload quotation PDF.'
      );
    } finally {
      setIsUploadingDraftPdf(false);
      if (replacePdfInputRef.current) replacePdfInputRef.current.value = '';
    }
  };

  const handleRemoveDraftPdf = async () => {
    if (!detailQuotation || isUploadingDraftPdf) return;
    setIsUploadingDraftPdf(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await adminWorkspaceService.removeDraftQuotationPdf(detailQuotation.id);
      await Promise.all([loadList(), loadDetail(detailQuotation.id)]);
      setActionMessage(
        'Removed uploaded PDF. Draft reverted to Branded Generated PDF mode.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remove uploaded PDF.'
      );
    } finally {
      setIsUploadingDraftPdf(false);
    }
  };

  const handleQuoteAttachmentChange = async (file: File | null) => {
    if (!file) return;
    setActionError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setQuoteReplyAttachment(prepared);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendQuoteDiscussion = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailQuotation || isSendingQuoteReply) return;
    if (!quoteReplyText.trim() && !quoteReplyAttachment) return;
    setIsSendingQuoteReply(true);
    setActionError(null);
    try {
      const res = await adminWorkspaceService.sendQuotationMessage(
        detailQuotation.id,
        {
          body: quoteReplyText.trim(),
          attachment: quoteReplyAttachment
            ? {
                fileName: quoteReplyAttachment.fileName,
                mimeType: quoteReplyAttachment.mimeType,
                dataBase64: quoteReplyAttachment.dataBase64,
              }
            : undefined,
        }
      );
      setDetailMessages((prev) => [...prev, res.message]);
      setQuoteReplyText('');
      setQuoteReplyAttachment(null);
      if (quoteFileInputRef.current) quoteFileInputRef.current.value = '';
      await loadList();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to send quotation message.'
      );
    } finally {
      setIsSendingQuoteReply(false);
    }
  };

  const handleCancelQuotation = async () => {
    if (!detailQuotation || isMutating) return;
    setIsMutating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await adminWorkspaceService.cancelQuotation(
        detailQuotation.id,
        'Cancelled by studio administrator'
      );
      setSentLinkInfo(null);
      await Promise.all([loadList(), loadDetail(detailQuotation.id)]);
      setActionMessage('Quotation cancelled and client access links revoked.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to cancel quotation.'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteQuotation = async () => {
    if (!detailQuotation || isMutating) return;
    const deletedNumber = detailQuotation.quote_number;
    setIsMutating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await adminWorkspaceService.deleteQuotation(detailQuotation.id);
      setConfirmDeleteId(null);
      setSentLinkInfo(null);
      setDetailQuotation(null);
      onSelectQuotation(null);
      await loadList();
      setActionMessage(`Deleted quotation ${deletedNumber}.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete quotation.'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopyShareLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // clipboard fallback unavailable
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none';

  if (builderMode !== 'none') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-warm-white">
              {builderMode === 'create'
                ? 'New Client Quotation'
                : builderMode === 'edit'
                  ? `Edit Draft ${detailQuotation?.quote_number ?? ''}`
                  : `Create Revision v${(detailQuotation?.current_version ?? 1) + 1} (${detailQuotation?.quote_number ?? ''})`}
            </h2>
            <p className="mt-1 text-xs text-soft-grey">
              All deliverable line totals, discounts, taxes, and grand totals
              are verified and computed authoritatively on the server.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBuilderMode('none')}
            className="rounded-lg border border-border-grey px-3.5 py-2 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
          >
            Cancel
          </button>
        </div>

        {actionError && (
          <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100">
            {actionError}
          </div>
        )}

        <form onSubmit={handleBuilderSubmit} className="space-y-6">
          {/* Option A vs Option B Selector */}
          <div className="rounded-xl border border-border-grey bg-graphite p-5">
            <h3 className="font-display text-sm font-bold text-warm-white">
              Quotation Document Method
            </h3>
            <p className="mt-1 text-xs text-soft-grey">
              Choose whether to generate an A4 branded Nexora Labs PDF from
              deliverables or upload your own prepared PDF quotation.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setFormPdfMode('GENERATED');
                  setUploadPdfError(null);
                }}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  formPdfMode === 'GENERATED'
                    ? 'border-gold bg-charcoal ring-1 ring-gold/50'
                    : 'border-border-grey bg-obsidian hover:border-gold/50'
                }`}
              >
                <FileText
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    formPdfMode === 'GENERATED' ? 'text-gold' : 'text-soft-grey'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-bold text-warm-white">
                    Option A · Generate Branded PDF
                  </p>
                  <p className="mt-1 text-[11px] text-soft-grey">
                    Enter itemized deliverables, discounts, taxes, and payment
                    terms to generate the official A4 Nexora Labs PDF.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFormPdfMode('UPLOADED');
                  setUploadPdfError(null);
                }}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  formPdfMode === 'UPLOADED'
                    ? 'border-gold bg-charcoal ring-1 ring-gold/50'
                    : 'border-border-grey bg-obsidian hover:border-gold/50'
                }`}
              >
                <FileUp
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    formPdfMode === 'UPLOADED' ? 'text-gold' : 'text-soft-grey'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-bold text-warm-white">
                    Option B · Upload Quotation PDF
                  </p>
                  <p className="mt-1 text-[11px] text-soft-grey">
                    Upload a prepared .pdf proposal directly (max {maxPdfMb} MB)
                    with live preview and optional summary total.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Quick link from existing enquiry/client when creating */}
          {builderMode === 'create' && (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-border-grey bg-graphite p-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Prefill from Enquiry (Optional)
                </label>
                <select
                  value={formEnquiryId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFormEnquiryId(id);
                    const enq = availableEnquiries.find((x) => x.id === id);
                    if (enq) {
                      setFormClientId(enq.client_id ?? '');
                      setFormClientName(enq.full_name);
                      setFormClientCompany(enq.company_or_organization ?? '');
                      setFormClientEmail(enq.email);
                      setFormClientPhone(enq.phone ?? '');
                      setFormTitle(
                        enq.project_name || `${enq.service_interest} Build`
                      );
                      setFormRequestedService(enq.service_interest);
                      setFormProjectDescription(enq.project_summary);
                      setFormExpectedTimeline(enq.target_timeline || '');
                      if (!formScopeSummary) {
                        setFormScopeSummary(
                          `Deliver ${enq.service_interest} per enquiry ${enq.reference_id}.`
                        );
                      }
                    }
                  }}
                  className={inputClass}
                >
                  <option value="">Select enquiry...</option>
                  {availableEnquiries.map((enq) => (
                    <option key={enq.id} value={enq.id}>
                      {enq.reference_id} — {enq.full_name} ({enq.service_interest})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Or Select Existing Client (Optional)
                </label>
                <select
                  value={formClientId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFormClientId(id);
                    const cli = availableClients.find((x) => x.id === id);
                    if (cli) {
                      setFormClientName(cli.full_name);
                      setFormClientCompany(cli.company ?? '');
                      setFormClientEmail(cli.email);
                      setFormClientPhone(cli.phone ?? '');
                    }
                  }}
                  className={inputClass}
                >
                  <option value="">Select client...</option>
                  {availableClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {builderMode === 'revision' && (
            <div className="rounded-xl border border-gold/40 bg-graphite p-4">
              <label className="block text-xs font-semibold text-gold">
                Revision Change Summary
              </label>
              <input
                type="text"
                value={formChangeSummary}
                onChange={(e) => setFormChangeSummary(e.target.value)}
                placeholder="Describe what changed in this revision..."
                className={inputClass}
              />
            </div>
          )}

          {/* Client Snapshot */}
          <div className="rounded-xl border border-border-grey bg-graphite p-5">
            <h3 className="font-display text-sm font-bold text-warm-white">
              Client Details (Snapshot for Quotation)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Client Name *
                </label>
                <input
                  type="text"
                  required
                  value={formClientName}
                  onChange={(e) => setFormClientName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Client Email *
                </label>
                <input
                  type="email"
                  required
                  value={formClientEmail}
                  onChange={(e) => setFormClientEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Company
                </label>
                <input
                  type="text"
                  value={formClientCompany}
                  onChange={(e) => setFormClientCompany(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Phone
                </label>
                <input
                  type="text"
                  value={formClientPhone}
                  onChange={(e) => setFormClientPhone(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Option B: PDF Upload + Preview OR Option A: Scope, Line Items & Terms */}
          {formPdfMode === 'UPLOADED' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-border-grey bg-graphite p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-warm-white">
                      Upload Quotation PDF Document *
                    </h3>
                    <p className="mt-0.5 text-[11px] text-soft-grey">
                      Strict validation: .pdf file only, verified %PDF- header,
                      max {maxPdfMb} MB.
                    </p>
                  </div>
                  {(selectedUploadPdf ||
                    (builderMode === 'edit' &&
                      detailQuotation?.pdf_mode === 'UPLOADED' &&
                      detailQuotation.pdf_original_name)) && (
                    <button
                      type="button"
                      onClick={() => builderPdfInputRef.current?.click()}
                      className="rounded-lg border border-gold/70 bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal cursor-pointer"
                    >
                      Replace PDF
                    </button>
                  )}
                </div>

                <input
                  ref={builderPdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) =>
                    void handleQuotationPdfFile(e.target.files?.[0] ?? null)
                  }
                  className="hidden"
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingPdf(true);
                  }}
                  onDragLeave={() => setIsDraggingPdf(false)}
                  onDrop={handleBuilderDrop}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                    isDraggingPdf
                      ? 'border-gold bg-charcoal'
                      : 'border-border-grey bg-obsidian'
                  }`}
                >
                  <Upload className="h-7 w-7 text-gold" aria-hidden="true" />
                  <p className="mt-2 text-xs font-semibold text-warm-white">
                    Drag &amp; drop your prepared quotation PDF here
                  </p>
                  <p className="mt-1 text-[11px] text-soft-grey">
                    or select a file from your computer (max {maxPdfMb} MB)
                  </p>
                  <button
                    type="button"
                    onClick={() => builderPdfInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Browse PDF File</span>
                  </button>
                </div>

                {uploadPdfError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100"
                  >
                    {uploadPdfError}
                  </div>
                )}

                {selectedUploadPdf ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gold/50 bg-obsidian px-4 py-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-4 w-4 shrink-0 text-gold" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-warm-white">
                            {selectedUploadPdf.fileName}
                          </p>
                          <p className="font-mono text-[11px] text-soft-grey">
                            {formatBytes(selectedUploadPdf.sizeBytes)} · Valid
                            PDF Ready
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUploadPdf(null);
                          if (builderPdfInputRef.current)
                            builderPdfInputRef.current.value = '';
                        }}
                        className="inline-flex items-center gap-1 rounded border border-red-400/40 px-2.5 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-950/50 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        <span>Clear Selection</span>
                      </button>
                    </div>
                    <PdfDocumentViewer
                      pdfBytes={selectedUploadPdf.bytes}
                      fileName={selectedUploadPdf.fileName}
                      title="Pre-Submission Quotation PDF Preview"
                      maxHeightClass="max-h-[460px]"
                    />
                  </div>
                ) : builderMode === 'edit' &&
                  detailQuotation?.pdf_mode === 'UPLOADED' &&
                  detailQuotation.pdf_original_name ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-grey bg-obsidian px-4 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-warm-white">
                          Current Draft PDF: {detailQuotation.pdf_original_name}
                        </p>
                        {detailQuotation.pdf_size_bytes && (
                          <p className="font-mono text-[11px] text-soft-grey">
                            {formatBytes(detailQuotation.pdf_size_bytes)}
                          </p>
                        )}
                      </div>
                    </div>
                    <PdfDocumentViewer
                      pdfUrl={adminWorkspaceService.getQuotationPdfUrl(
                        detailQuotation.id,
                        {
                          version: detailQuotation.current_version,
                          disposition: 'inline',
                        }
                      )}
                      fileName={detailQuotation.pdf_original_name}
                      title="Current Draft PDF Preview"
                      maxHeightClass="max-h-[460px]"
                    />
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 border-t border-border-grey pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Quotation / Project Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g., Enterprise Web Platform Proposal"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Quoted Total (Optional Summary)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formQuotedTotal}
                      onChange={(e) => setFormQuotedTotal(e.target.value)}
                      placeholder="0.00"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Currency
                    </label>
                    <select
                      value={formCurrency}
                      onChange={(e) =>
                        setFormCurrency(
                          e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP'
                        )
                      }
                      className={inputClass}
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Valid Until Date
                    </label>
                    <input
                      type="date"
                      value={formValidUntil}
                      onChange={(e) => setFormValidUntil(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-warm-white">
                    Scope Summary / Cover Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={formScopeSummary}
                    onChange={(e) => setFormScopeSummary(e.target.value)}
                    placeholder="Summary note shown alongside the uploaded PDF..."
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Option A: Scope & Timeline */}
              <div className="rounded-xl border border-border-grey bg-graphite p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-warm-white">
                  Project Scope &amp; Timeline
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-warm-white">
                      Quotation / Project Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g., E-Commerce Storefront & Admin Suite"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Service Category
                    </label>
                    <input
                      type="text"
                      value={formRequestedService}
                      onChange={(e) => setFormRequestedService(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Expected Timeline
                    </label>
                    <input
                      type="text"
                      value={formExpectedTimeline}
                      onChange={(e) => setFormExpectedTimeline(e.target.value)}
                      placeholder="e.g., 4-6 weeks"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Scope Summary *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={formScopeSummary}
                      onChange={(e) => setFormScopeSummary(e.target.value)}
                      placeholder="Clear scope summary visible on PDF and client portal..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Project Description
                    </label>
                    <textarea
                      rows={3}
                      value={formProjectDescription}
                      onChange={(e) => setFormProjectDescription(e.target.value)}
                      placeholder="Detailed objectives or architecture overview..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Assumptions
                    </label>
                    <textarea
                      rows={2}
                      value={formAssumptions}
                      onChange={(e) => setFormAssumptions(e.target.value)}
                      placeholder="Client supplies copy, logo assets, domain DNS access..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Exclusions
                    </label>
                    <textarea
                      rows={2}
                      value={formExclusions}
                      onChange={(e) => setFormExclusions(e.target.value)}
                      placeholder="Third-party SaaS fees, paid stock photography..."
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Line Items & Pricing */}
              <div className="rounded-xl border border-border-grey bg-graphite p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-sm font-bold text-warm-white">
                    Deliverables &amp; Pricing Breakdown
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setFormItems((prev) => [...prev, emptyLineItem()])
                    }
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-gold px-3 py-1 text-xs font-semibold text-gold hover:bg-obsidian cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Deliverable</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {formItems.map((item, idx) => {
                    const rowMinor = Math.round(
                      Math.max(0, Number(item.quantity) || 0) *
                        Math.max(
                          0,
                          Math.round((Number(item.unitPrice) || 0) * 100)
                        )
                    );
                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2.5 rounded-lg border border-border-grey bg-obsidian p-3 sm:grid-cols-12 sm:items-end"
                      >
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-soft-grey">
                            Deliverable Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={item.name}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? {...x, name: e.target.value} : x
                                )
                              )
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-soft-grey">
                            Description
                          </label>
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {...x, description: e.target.value}
                                    : x
                                )
                              )
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="block text-[11px] font-semibold text-soft-grey">
                            Qty
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={item.quantity}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {...x, quantity: e.target.value}
                                    : x
                                )
                              )
                            }
                            className={`${inputClass} font-mono`}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-soft-grey">
                            Unit Price ({formCurrency})
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={item.unitPrice}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {...x, unitPrice: e.target.value}
                                    : x
                                )
                              )
                            }
                            className={`${inputClass} font-mono`}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 sm:col-span-2">
                          <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                            {formatMoneyMinor(rowMinor, formCurrency)}
                          </span>
                          {formItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormItems((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded border border-red-400/40 p-1.5 text-red-200 hover:bg-red-950/60 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-3 border-t border-border-grey pt-4 sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Currency
                    </label>
                    <select
                      value={formCurrency}
                      onChange={(e) =>
                        setFormCurrency(
                          e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP'
                        )
                      }
                      className={inputClass}
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Discount Type
                    </label>
                    <select
                      value={formDiscountType}
                      onChange={(e) =>
                        setFormDiscountType(
                          e.target.value as 'NONE' | 'FIXED' | 'PERCENT'
                        )
                      }
                      className={inputClass}
                    >
                      <option value="NONE">No Discount</option>
                      <option value="PERCENT">Percentage (%)</option>
                      <option value="FIXED">Fixed Amount</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Discount Value
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={formDiscountType === 'NONE'}
                      value={formDiscountValue}
                      onChange={(e) => setFormDiscountValue(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Tax / GST Rate (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={formTaxRate}
                      onChange={(e) => setFormTaxRate(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Valid Until Date
                    </label>
                    <input
                      type="date"
                      value={formValidUntil}
                      onChange={(e) => setFormValidUntil(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-6 rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                  <div>
                    <span className="text-soft-grey">Subtotal: </span>
                    <span className="font-mono font-semibold text-warm-white tabular-nums">
                      {formatMoneyMinor(
                        previewTotals.subtotalMinor,
                        formCurrency
                      )}
                    </span>
                  </div>
                  {previewTotals.discountAmountMinor > 0 && (
                    <div>
                      <span className="text-soft-grey">Discount: </span>
                      <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                        -
                        {formatMoneyMinor(
                          previewTotals.discountAmountMinor,
                          formCurrency
                        )}
                      </span>
                    </div>
                  )}
                  {previewTotals.taxAmountMinor > 0 && (
                    <div>
                      <span className="text-soft-grey">Tax: </span>
                      <span className="font-mono font-semibold text-warm-white tabular-nums">
                        +
                        {formatMoneyMinor(
                          previewTotals.taxAmountMinor,
                          formCurrency
                        )}
                      </span>
                    </div>
                  )}
                  <div className="text-sm">
                    <span className="font-semibold text-soft-grey">
                      Total:{' '}
                    </span>
                    <span className="font-mono font-bold text-gold tabular-nums">
                      {formatMoneyMinor(
                        previewTotals.totalAmountMinor,
                        formCurrency
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Terms */}
              <div className="rounded-xl border border-border-grey bg-graphite p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-warm-white">
                  Payment Terms &amp; Validity
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Advance Payment (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={formAdvancePercent}
                      onChange={(e) => setFormAdvancePercent(e.target.value)}
                      placeholder="e.g. 50"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Estimated Completion Date
                    </label>
                    <input
                      type="date"
                      value={formCompletionDate}
                      onChange={(e) => setFormCompletionDate(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Advance Note
                    </label>
                    <input
                      type="text"
                      value={formAdvanceNote}
                      onChange={(e) => setFormAdvanceNote(e.target.value)}
                      placeholder="Optional advance payment note"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Remaining Payment Terms
                    </label>
                    <input
                      type="text"
                      value={formRemainingTerms}
                      onChange={(e) => setFormRemainingTerms(e.target.value)}
                      placeholder="Milestone-based balance schedule"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Payment Instructions
                    </label>
                    <input
                      type="text"
                      value={formPaymentInstructions}
                      onChange={(e) =>
                        setFormPaymentInstructions(e.target.value)
                      }
                      placeholder="Bank transfer / UPI details provided upon approval"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Milestone Schedule
                    </label>
                    <textarea
                      rows={2}
                      value={formMilestones}
                      onChange={(e) => setFormMilestones(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Terms &amp; Conditions
                    </label>
                    <textarea
                      rows={2}
                      value={formConditions}
                      onChange={(e) => setFormConditions(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Client Message & Admin Internal Notes */}
          <div className="rounded-xl border border-border-grey bg-graphite p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-warm-white">
              Communication &amp; Studio Notes
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Message to Client (Visible in Client Portal &amp; Email)
                </label>
                <textarea
                  rows={2}
                  value={formClientMessage}
                  onChange={(e) => setFormClientMessage(e.target.value)}
                  placeholder="Optional cover note or key highlights for the client..."
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Internal Studio Notes (Admin-Only, Private)
                </label>
                <textarea
                  rows={2}
                  value={formInternalNotes}
                  onChange={(e) => setFormInternalNotes(e.target.value)}
                  placeholder="Internal pricing margin notes or review reminders..."
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setBuilderMode('none')}
              className="rounded-lg border border-border-grey px-5 py-2.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isMutating}
              onClick={() => {
                builderSubmitIntentRef.current = 'draft';
              }}
              className="rounded-lg border border-gold bg-obsidian px-5 py-2.5 text-xs font-semibold text-gold hover:bg-charcoal disabled:opacity-60 cursor-pointer"
            >
              {isMutating
                ? 'Saving...'
                : builderMode === 'create'
                  ? 'Save Draft Quotation'
                  : builderMode === 'edit'
                    ? 'Save Draft Changes'
                    : 'Save Revision Draft'}
            </button>
            <button
              type="submit"
              disabled={isMutating}
              onClick={() => {
                builderSubmitIntentRef.current = 'submit';
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-6 py-2.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isMutating
                  ? 'Submitting...'
                  : 'Save & Submit Quotation to Client'}
              </span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-warm-white">
            Quotation Management
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Draft custom project proposals, export branded PDFs, issue secure
            client links, and track approvals or revisions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => startCreateBuilder(undefined, 'GENERATED')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-gold-champagne cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Quotation</span>
          </button>
          <button
            type="button"
            onClick={() => startCreateBuilder(undefined, 'UPLOADED')}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gold/70 bg-obsidian px-4 py-2 text-xs font-semibold text-gold transition-colors hover:bg-charcoal cursor-pointer"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>Upload Quotation PDF</span>
          </button>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Total</p>
          <p className="mt-1 font-mono text-lg font-bold text-warm-white tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Drafts</p>
          <p className="mt-1 font-mono text-lg font-bold text-warm-white tabular-nums">
            {stats.draft}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Sent / Viewed</p>
          <p className="mt-1 font-mono text-lg font-bold text-gold tabular-nums">
            {stats.sent}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Approved</p>
          <p className="mt-1 font-mono text-lg font-bold text-emerald-300 tabular-nums">
            {stats.approved}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Revisions</p>
          <p className="mt-1 font-mono text-lg font-bold text-amber-200 tabular-nums">
            {stats.revisionRequested}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
          <p className="text-[11px] text-soft-grey">Rejected</p>
          <p className="mt-1 font-mono text-lg font-bold text-red-200 tabular-nums">
            {stats.rejected}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-grey bg-graphite p-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-5">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-soft-grey"
            aria-hidden="true"
          />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search quote number, client, email, project..."
            className="w-full rounded-lg border border-border-grey bg-obsidian py-2 pr-3 pl-8 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
          />
        </div>
        <div className="lg:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter quotations by status"
            className="w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            {ADMIN_QUOTATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2">
          <input
            type="date"
            value={createdFrom}
            onChange={(e) => setCreatedFrom(e.target.value)}
            title="Created from"
            className="w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 font-mono text-xs text-warm-white focus:border-gold focus:outline-none"
          />
        </div>
        <div className="lg:col-span-2">
          <input
            type="date"
            value={expiresBefore}
            onChange={(e) => setExpiresBefore(e.target.value)}
            title="Expires on or before"
            className="w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 font-mono text-xs text-warm-white focus:border-gold focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-border-grey bg-graphite">
            <div className="border-b border-border-grey px-4 py-3 text-xs font-semibold text-warm-white">
              Quotations ({quotations.length})
            </div>

            {isLoading ? (
              <p className="p-6 text-xs text-soft-grey">
                Loading quotations...
              </p>
            ) : quotations.length === 0 ? (
              <p className="p-6 text-xs text-soft-grey">
                {q || statusFilter !== 'ALL' || createdFrom || expiresBefore
                  ? 'No quotations match your filters.'
                  : 'No quotations yet.'}
              </p>
            ) : (
              <div className="max-h-[680px] divide-y divide-border-grey overflow-y-auto">
                {quotations.map((item) => {
                  const isSelected = selectedQuotationId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSentLinkInfo(null);
                        onSelectQuotation(item.id);
                      }}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-charcoal ring-1 ring-inset ring-gold/60'
                          : 'hover:bg-obsidian/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-gold tabular-nums">
                            {item.quote_number} · v{item.current_version}
                          </span>
                          <span className="rounded border border-border-grey bg-obsidian px-1.5 py-0.5 font-mono text-[9px] text-soft-grey">
                            {item.pdf_mode === 'UPLOADED'
                              ? 'PDF Uploaded'
                              : 'Branded PDF'}
                          </span>
                          {(item.unread_client_messages || 0) > 0 && (
                            <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[9px] font-bold text-obsidian tabular-nums">
                              {item.unread_client_messages} new msg
                            </span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                            item.status
                          )}`}
                        >
                          {formatStatusLabel(item.status)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-warm-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-soft-grey">
                        {item.client_name} ({item.client_email})
                      </p>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-warm-white tabular-nums">
                          {item.total_amount_minor > 0
                            ? formatMoneyMinor(
                                item.total_amount_minor,
                                item.currency
                              )
                            : item.pdf_mode === 'UPLOADED'
                              ? 'See PDF'
                              : formatMoneyMinor(0, item.currency)}
                        </span>
                        <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                          {item.valid_until
                            ? `Valid ${formatAdminDate(item.valid_until)}`
                            : formatAdminDate(item.created_at)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-7">
          {!selectedQuotationId ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
              Select a quotation to view details or create a new quotation.
            </div>
          ) : detailLoading && !detailQuotation ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-xs text-soft-grey">
              Loading quotation details...
            </div>
          ) : detailQuotation ? (
            <div className="space-y-5 rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-grey pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-gold tabular-nums">
                      {detailQuotation.quote_number} · v
                      {detailQuotation.current_version}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${getStatusAccentClass(
                        detailQuotation.status
                      )}`}
                    >
                      {formatStatusLabel(detailQuotation.status)}
                    </span>
                    <span className="rounded border border-border-grey bg-obsidian px-2 py-0.5 font-mono text-[10px] text-soft-grey">
                      {detailQuotation.pdf_mode === 'UPLOADED'
                        ? 'Uploaded PDF'
                        : 'Generated Branded PDF'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-warm-white">
                    {detailQuotation.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-soft-grey">
                    {detailQuotation.client_name} ·{' '}
                    {detailQuotation.client_email}
                    {detailQuotation.enquiry_reference
                      ? ` · Enquiry ${detailQuotation.enquiry_reference}`
                      : ''}
                  </p>
                  {detailQuotation.pdf_original_name && (
                    <p className="mt-1 font-mono text-[11px] text-gold-champagne">
                      Document: {detailQuotation.pdf_original_name}
                      {detailQuotation.pdf_size_bytes
                        ? ` (${formatBytes(detailQuotation.pdf_size_bytes)})`
                        : ''}
                    </p>
                  )}
                  {detailQuotation.submitted_at && (
                    <p className="mt-0.5 font-mono text-[11px] text-soft-grey">
                      Submitted {formatAdminDateTime(detailQuotation.submitted_at)}
                      {detailQuotation.submitted_by_email
                        ? ` by ${detailQuotation.submitted_by_email}`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <p className="font-mono text-xl font-bold text-gold tabular-nums">
                    {detailQuotation.total_amount_minor > 0
                      ? formatMoneyMinor(
                          detailQuotation.total_amount_minor,
                          detailQuotation.currency
                        )
                      : detailQuotation.pdf_mode === 'UPLOADED'
                        ? 'See PDF'
                        : formatMoneyMinor(0, detailQuotation.currency)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-soft-grey tabular-nums">
                    Valid until:{' '}
                    {detailQuotation.valid_until
                      ? formatAdminDate(detailQuotation.valid_until)
                      : 'Open'}
                  </p>
                </div>
              </div>

              {actionMessage && (
                <div className="rounded-lg border border-gold/50 bg-obsidian p-3 text-xs text-gold-champagne">
                  {actionMessage}
                </div>
              )}
              {actionError && (
                <div className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100">
                  {actionError}
                </div>
              )}

              {/* Actions Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPdfPreview((p) => !p)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gold/70 bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {showPdfPreview ? 'Hide PDF Preview' : 'View PDF'}
                  </span>
                </button>

                <a
                  href={adminWorkspaceService.getQuotationPdfUrl(
                    detailQuotation.id,
                    {version: viewerVersion, disposition: 'attachment'}
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold"
                >
                  <Download className="h-3.5 w-3.5 text-gold" />
                  <span>Download PDF (v{viewerVersion})</span>
                </a>

                {detailQuotation.status === 'DRAFT' && (
                  <>
                    <button
                      type="button"
                      onClick={() => startEditOrRevision('edit')}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-gold" />
                      <span>Edit Draft</span>
                    </button>

                    <input
                      ref={replacePdfInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) =>
                        void handleReplaceDraftPdf(e.target.files?.[0] ?? null)
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingDraftPdf}
                      onClick={() => replacePdfInputRef.current?.click()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold disabled:opacity-60 cursor-pointer"
                    >
                      <FileUp className="h-3.5 w-3.5 text-gold" />
                      <span>
                        {isUploadingDraftPdf
                          ? 'Uploading...'
                          : detailQuotation.pdf_mode === 'UPLOADED'
                            ? 'Replace Draft PDF'
                            : 'Attach Uploaded PDF'}
                      </span>
                    </button>

                    {detailQuotation.pdf_mode === 'UPLOADED' && (
                      <button
                        type="button"
                        disabled={isUploadingDraftPdf}
                        onClick={() => void handleRemoveDraftPdf()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-soft-grey hover:border-gold hover:text-warm-white disabled:opacity-60 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Revert to Generated PDF</span>
                      </button>
                    )}
                  </>
                )}

                {detailQuotation.status !== 'DRAFT' &&
                  detailQuotation.status !== 'APPROVED' &&
                  detailQuotation.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => startEditOrRevision('revision')}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                    >
                      <GitBranch className="h-3.5 w-3.5 text-gold" />
                      <span>
                        Create Revision (v{detailQuotation.current_version + 1})
                      </span>
                    </button>
                  )}

                {detailQuotation.status !== 'APPROVED' &&
                  detailQuotation.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => void handleCancelQuotation()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-400/40 bg-obsidian px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-950/60 disabled:opacity-60 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}

                {(detailQuotation.status === 'DRAFT' ||
                  detailQuotation.status === 'CANCELLED') &&
                  (confirmDeleteId === detailQuotation.id ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/60 bg-red-950/50 px-2.5 py-1 text-xs">
                      <span className="text-red-100">Confirm delete?</span>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => void handleDeleteQuotation()}
                        className="rounded bg-red-500/80 px-2 py-0.5 font-semibold text-white hover:bg-red-500 disabled:opacity-60 cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-border-grey px-2 py-0.5 text-soft-grey hover:text-warm-white cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => setConfirmDeleteId(detailQuotation.id)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-400/40 bg-obsidian px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-950/60 disabled:opacity-60 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  ))}
              </div>

              {/* Submit Quotation Workflow Card */}
              {detailQuotation.status !== 'APPROVED' &&
                detailQuotation.status !== 'CANCELLED' &&
                detailQuotation.status !== 'REJECTED' && (
                  <div className="rounded-lg border border-gold/40 bg-obsidian p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-gold">
                          {detailQuotation.status === 'DRAFT'
                            ? 'Submit Quotation PDF to Client'
                            : 'Re-Submit / Issue Fresh Client Access'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-soft-grey">
                          Publishes v{detailQuotation.current_version} to the
                          client’s Client Portal, locks this version PDF
                          immutably, and notifies the client.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => void handleSendQuotation()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          {isMutating
                            ? 'Submitting...'
                            : detailQuotation.status === 'DRAFT'
                              ? 'Submit Quotation to Client'
                              : hasActiveLink
                                ? 'Re-Submit & Issue Fresh Link'
                                : 'Submit Quotation to Client'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-warm-white">
                          Client Message (Included in Portal &amp; Email)
                        </label>
                        <textarea
                          rows={2}
                          value={submitClientMessage}
                          onChange={(e) =>
                            setSubmitClientMessage(e.target.value)
                          }
                          placeholder="Optional cover message for the client..."
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-warm-white">
                          Internal Studio Notes (Admin Only)
                        </label>
                        <textarea
                          rows={2}
                          value={submitInternalNotes}
                          onChange={(e) =>
                            setSubmitInternalNotes(e.target.value)
                          }
                          placeholder="Private notes not shared with client..."
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-soft-grey">
                      <input
                        type="checkbox"
                        checked={sendEmailFlag}
                        onChange={(e) => setSendEmailFlag(e.target.checked)}
                        className="accent-gold"
                      />
                      <span>
                        Attempt automated SMTP email notification (Client Portal
                        delivery always succeeds cleanly)
                      </span>
                    </label>
                  </div>
                )}

              {sentLinkInfo && (
                <div className="rounded-lg border border-gold/50 bg-obsidian p-4 text-xs space-y-2">
                  <p className="font-semibold text-gold">
                    Secure Client Quotation Link Issued (expires{' '}
                    {formatAdminDateTime(sentLinkInfo.expiresAt)})
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="flex-1 rounded bg-charcoal px-2.5 py-1.5 font-mono text-[11px] text-warm-white break-all">
                      {sentLinkInfo.accessUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyShareLink(sentLinkInfo.accessUrl)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-gold px-2.5 py-1.5 font-semibold text-gold hover:bg-charcoal cursor-pointer"
                    >
                      {copiedLink ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href={sentLinkInfo.accessPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-gold px-2.5 py-1.5 font-semibold text-obsidian hover:bg-gold-champagne"
                    >
                      <span>Open Client View</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  {!sentLinkInfo.emailSent && sentLinkInfo.emailNote && (
                    <p className="text-[11px] text-soft-grey">
                      Email note: {sentLinkInfo.emailNote}
                    </p>
                  )}
                </div>
              )}

              {/* Embedded PDF Preview with Version Switcher */}
              {showPdfPreview && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-warm-white">
                      Quotation PDF Viewer
                    </p>
                    {detailVersions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-soft-grey">
                          Version:
                        </span>
                        {detailVersions.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setViewerVersion(v.version_number)}
                            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold cursor-pointer ${
                              viewerVersion === v.version_number
                                ? 'border-gold bg-gold text-obsidian'
                                : 'border-border-grey bg-obsidian text-soft-grey hover:border-gold hover:text-warm-white'
                            }`}
                          >
                            v{v.version_number}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <PdfDocumentViewer
                    pdfUrl={adminWorkspaceService.getQuotationPdfUrl(
                      detailQuotation.id,
                      {version: viewerVersion, disposition: 'inline'}
                    )}
                    downloadUrl={adminWorkspaceService.getQuotationPdfUrl(
                      detailQuotation.id,
                      {version: viewerVersion, disposition: 'attachment'}
                    )}
                    fileName={
                      detailVersions.find(
                        (v) => v.version_number === viewerVersion
                      )?.pdf_original_name ||
                      `${detailQuotation.quote_number}-v${viewerVersion}.pdf`
                    }
                    title={`${detailQuotation.quote_number} v${viewerVersion}`}
                  />
                </div>
              )}

              {/* Scope & Deliverables */}
              <div className="rounded-lg border border-border-grey bg-obsidian p-4 space-y-3 text-xs">
                {detailQuotation.client_message && (
                  <div className="rounded-lg border border-gold/40 bg-charcoal p-3">
                    <p className="font-semibold text-gold">
                      Client Message Shown on Quotation
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-warm-white">
                      {detailQuotation.client_message}
                    </p>
                  </div>
                )}

                {detailQuotation.internal_notes && (
                  <div className="rounded-lg border border-border-grey bg-charcoal/60 p-3">
                    <p className="font-semibold text-soft-grey">
                      Internal Studio Notes (Private)
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-soft-grey">
                      {detailQuotation.internal_notes}
                    </p>
                  </div>
                )}

                <div>
                  <p className="font-semibold text-warm-white">Scope Summary</p>
                  <p className="mt-1 whitespace-pre-wrap text-soft-grey">
                    {detailQuotation.scope_summary}
                  </p>
                </div>

                {detailItems.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border-grey text-[11px] text-soft-grey">
                          <th className="py-2 pr-3 font-semibold">
                            Deliverable
                          </th>
                          <th className="py-2 px-2 text-right font-semibold">
                            Qty
                          </th>
                          <th className="py-2 px-2 text-right font-semibold">
                            Unit
                          </th>
                          <th className="py-2 pl-2 text-right font-semibold">
                            Line Total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-grey">
                        {detailItems.map((it, i) => (
                          <tr key={it.id ?? i}>
                            <td className="py-2.5 pr-3">
                              <p className="font-semibold text-warm-white">
                                {it.name}
                              </p>
                              {it.description && (
                                <p className="mt-0.5 text-[11px] text-soft-grey">
                                  {it.description}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-warm-white tabular-nums">
                              {it.quantity}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-soft-grey tabular-nums">
                              {formatMoneyMinor(
                                it.unit_price_minor,
                                detailQuotation.currency
                              )}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-semibold text-warm-white tabular-nums">
                              {formatMoneyMinor(
                                it.line_total_minor,
                                detailQuotation.currency
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex flex-col items-end gap-1 border-t border-border-grey pt-3 font-mono text-xs tabular-nums">
                  {detailItems.length > 0 && (
                    <p className="text-soft-grey">
                      Subtotal:{' '}
                      <span className="text-warm-white">
                        {formatMoneyMinor(
                          detailQuotation.subtotal_minor,
                          detailQuotation.currency
                        )}
                      </span>
                    </p>
                  )}
                  {detailQuotation.discount_amount_minor > 0 && (
                    <p className="text-emerald-300">
                      Discount: -
                      {formatMoneyMinor(
                        detailQuotation.discount_amount_minor,
                        detailQuotation.currency
                      )}
                    </p>
                  )}
                  {detailQuotation.tax_amount_minor > 0 && (
                    <p className="text-soft-grey">
                      Tax ({detailQuotation.tax_rate}%): +
                      {formatMoneyMinor(
                        detailQuotation.tax_amount_minor,
                        detailQuotation.currency
                      )}
                    </p>
                  )}
                  <p className="text-sm font-bold text-gold">
                    {detailQuotation.pdf_mode === 'UPLOADED' &&
                    detailQuotation.total_amount_minor === 0
                      ? 'Quoted Total: Per Attached PDF'
                      : `Grand Total: ${formatMoneyMinor(
                          detailQuotation.total_amount_minor,
                          detailQuotation.currency
                        )}`}
                  </p>
                </div>
              </div>

              {/* Quotation Discussion Thread */}
              <div className="rounded-lg border border-border-grey bg-obsidian p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-gold" />
                    <p className="font-semibold text-warm-white">
                      Quotation Discussion ({detailMessages.length})
                    </p>
                  </div>
                  <span className="text-[11px] text-soft-grey">
                    Synced with Client Portal · Supports PDF attachments
                  </span>
                </div>

                {detailMessages.length === 0 ? (
                  <p className="rounded border border-border-grey/60 bg-charcoal/50 p-4 text-center text-soft-grey">
                    No client questions or comments on this quotation yet.
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                    {detailMessages.map((msg) => {
                      const isAdmin = msg.sender_type === 'admin';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-lg border p-3 ${
                            isAdmin
                              ? 'border-gold/40 bg-charcoal'
                              : 'border-border-grey bg-graphite'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-soft-grey">
                            <span className="font-semibold text-gold">
                              {msg.sender_label}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatAdminDateTime(msg.created_at)}
                            </span>
                          </div>
                          {msg.body && (
                            <p className="mt-1.5 whitespace-pre-wrap text-warm-white leading-relaxed">
                              {msg.body}
                            </p>
                          )}
                          {msg.attachments.length > 0 && (
                            <div className="mt-2 space-y-2 border-t border-border-grey/60 pt-2">
                              {msg.attachments.map((att) => {
                                const isPdf =
                                  att.mimeType === 'application/pdf' ||
                                  att.originalName
                                    .toLowerCase()
                                    .endsWith('.pdf');
                                const isPreviewing =
                                  previewAttachmentId === att.id;
                                return (
                                  <div key={att.id} className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <a
                                        href={apiUrl(att.downloadUrl)}
                                        className="inline-flex items-center gap-1.5 rounded border border-border-grey bg-obsidian px-2.5 py-1 text-[11px] font-medium text-gold hover:border-gold"
                                      >
                                        <Download className="h-3 w-3" />
                                        <span>{att.originalName}</span>
                                        <span className="font-mono text-[10px] text-soft-grey">
                                          ({formatBytes(att.sizeBytes)})
                                        </span>
                                      </a>
                                      {isPdf && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewAttachmentId(
                                              isPreviewing ? null : att.id
                                            )
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-gold/60 bg-obsidian px-2.5 py-1 text-[11px] font-semibold text-gold hover:bg-charcoal cursor-pointer"
                                        >
                                          <Eye className="h-3 w-3" />
                                          <span>
                                            {isPreviewing
                                              ? 'Hide PDF'
                                              : 'Preview PDF'}
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                    {isPdf && isPreviewing && (
                                      <PdfDocumentViewer
                                        pdfUrl={att.downloadUrl}
                                        downloadUrl={att.downloadUrl}
                                        fileName={att.originalName}
                                        maxHeightClass="max-h-[400px]"
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleSendQuoteDiscussion}
                  className="space-y-2 border-t border-border-grey pt-3"
                >
                  {quoteReplyAttachment && (
                    <div className="flex items-center justify-between rounded border border-gold/40 bg-charcoal px-3 py-1.5 text-xs">
                      <span className="truncate text-gold-champagne">
                        Attached: {quoteReplyAttachment.fileName} (
                        {formatBytes(quoteReplyAttachment.sizeBytes)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuoteReplyAttachment(null);
                          if (quoteFileInputRef.current)
                            quoteFileInputRef.current.value = '';
                        }}
                        className="text-soft-grey hover:text-warm-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <input
                      ref={quoteFileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                      onChange={(e) =>
                        void handleQuoteAttachmentChange(
                          e.target.files?.[0] ?? null
                        )
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => quoteFileInputRef.current?.click()}
                      title="Attach supporting file or PDF (max 4 MB)"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-charcoal text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    <textarea
                      rows={2}
                      value={quoteReplyText}
                      onChange={(e) => setQuoteReplyText(e.target.value)}
                      placeholder="Reply to client on this quotation..."
                      className="flex-1 resize-none rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={
                        isSendingQuoteReply ||
                        (!quoteReplyText.trim() && !quoteReplyAttachment)
                      }
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {isSendingQuoteReply ? 'Sending...' : 'Send Reply'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Client Responses */}
              {detailResponses.length > 0 && (
                <div className="rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                  <p className="font-semibold text-warm-white">
                    Client Activity &amp; Responses
                  </p>
                  <div className="mt-2.5 divide-y divide-border-grey/70">
                    {detailResponses.map((r, i) => (
                      <div
                        key={r.id ?? i}
                        className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="font-semibold text-warm-white">
                            v{r.version_number} · {formatStatusLabel(r.action)}
                          </p>
                          {r.message && (
                            <p className="mt-0.5 text-soft-grey">{r.message}</p>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-soft-grey tabular-nums">
                          {formatAdminDateTime(r.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Immutable Versions & Status History */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                  <p className="font-semibold text-warm-white">
                    Immutable Version Snapshots ({detailVersions.length})
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {detailVersions.map((v) => (
                      <div
                        key={v.id}
                        className={`rounded border p-2.5 ${
                          viewerVersion === v.version_number
                            ? 'border-gold bg-charcoal'
                            : 'border-border-grey bg-charcoal/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="font-semibold text-gold">
                            v{v.version_number} ·{' '}
                            {v.pdf_mode === 'UPLOADED'
                              ? 'Uploaded PDF'
                              : 'Branded PDF'}
                          </span>
                          <span className="text-soft-grey tabular-nums">
                            {formatAdminDate(v.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-soft-grey">
                          {v.change_summary || 'Snapshot archived'}
                        </p>
                        {v.pdf_original_name && (
                          <p className="mt-0.5 truncate font-mono text-[10px] text-soft-grey/80">
                            File: {v.pdf_original_name}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setViewerVersion(v.version_number);
                              setShowPdfPreview(true);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-border-grey bg-obsidian px-2 py-0.5 text-[11px] font-semibold text-gold hover:border-gold cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View PDF</span>
                          </button>
                          <a
                            href={adminWorkspaceService.getQuotationPdfUrl(
                              detailQuotation.id,
                              {
                                version: v.version_number,
                                disposition: 'attachment',
                              }
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-border-grey bg-obsidian px-2 py-0.5 text-[11px] font-semibold text-warm-white hover:border-gold"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                  <p className="font-semibold text-warm-white">
                    Status Audit Log
                  </p>
                  <div className="mt-2.5 divide-y divide-border-grey/70">
                    {detailHistory.map((h) => (
                      <div
                        key={h.id}
                        className="py-2 first:pt-0 last:pb-0"
                      >
                        <p className="font-semibold text-warm-white">
                          {h.from_status
                            ? `${formatStatusLabel(h.from_status)} → `
                            : ''}
                          {formatStatusLabel(h.to_status)}
                        </p>
                        {h.note && (
                          <p className="mt-0.5 text-soft-grey">{h.note}</p>
                        )}
                        <p className="mt-0.5 font-mono text-[10px] text-soft-grey/75">
                          {h.actor_type} · {formatAdminDateTime(h.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
