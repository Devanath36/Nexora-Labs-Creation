import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitBranch,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  Settings,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {BRAND_INFO} from '../data/studioContent';
import {
  formatMoneyMinor,
  type AdminNotificationItem,
  type QuotationLineItemRow,
  type QuotationPaymentTerms,
  type QuotationResponseRow,
} from '../services/adminWorkspaceService';
import {
  clientPortalService,
  type ClientPortalConversationItem,
  type ClientPortalEnquiryDetail,
  type ClientPortalEnquiryItem,
  type ClientPortalMessageItem,
  type ClientPortalProjectDetail,
  type ClientPortalProjectSummary,
  type ClientPortalQuotationSummary,
  type ClientPortalQuotationVersionRow,
  type ClientPortalSession,
} from '../services/clientPortalService';
import {
  formatBytes,
  prepareMessageAttachment,
  type PreparedAttachment,
} from '../utils/attachmentHelper';
import {
  formatAdminDate,
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from '../components/admin/adminFormat';
import {AmbientBackground} from '../components/common/AmbientBackground';
import {BrandLogo} from '../components/common/BrandLogo';
import {PasswordInput} from '../components/common/PasswordInput';
import {PdfDocumentViewer} from '../components/common/PdfDocumentViewer';

interface ClientPortalPageProps {
  portalMode?: 'login' | 'invite' | 'reset';
  portalToken?: string;
  enquiryReference?: string;
}

type PortalSection =
  | 'dashboard'
  | 'enquiries'
  | 'projects'
  | 'quotations'
  | 'messages'
  | 'notifications'
  | 'settings';

type SelectedMessageThread = {
  threadType: 'project' | 'enquiry';
  threadId: string;
};

type AuthTab = 'login' | 'register' | 'forgot' | 'invite' | 'reset';

export function ClientPortalPage({
  portalMode,
  portalToken,
  enquiryReference,
}: ClientPortalPageProps) {
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [session, setSession] = useState<ClientPortalSession | null>(null);
  const [pendingReference, setPendingReference] = useState<string | undefined>(
    enquiryReference
  );
  const [authTab, setAuthTab] = useState<AuthTab>(
    portalMode === 'invite' && portalToken
      ? 'invite'
      : portalMode === 'reset' && portalToken
        ? 'reset'
        : 'login'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  // Auth inputs
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');

  // Invite verification info
  const [inviteValid, setInviteValid] = useState(false);

  // Portal workspace state
  const [activeSection, setActiveSection] = useState<PortalSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dashboard + Enquiries + Projects
  const [stats, setStats] = useState<{
    totalEnquiries: number;
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    totalQuotations: number;
    unreadMessages: number;
    unreadEnquiryReplies: number;
    unreadNotifications: number;
  } | null>(null);
  const [enquiries, setEnquiries] = useState<ClientPortalEnquiryItem[]>([]);
  const [selectedEnquiryRef, setSelectedEnquiryRef] = useState<string | null>(
    null
  );
  const [enquiryDetail, setEnquiryDetail] =
    useState<ClientPortalEnquiryDetail | null>(null);
  const [isLoadingEnquiryDetail, setIsLoadingEnquiryDetail] = useState(false);
  const [enquiryReplyText, setEnquiryReplyText] = useState('');
  const [enquiryAttachment, setEnquiryAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingEnquiryReply, setIsSendingEnquiryReply] = useState(false);
  const enquiryFileInputRef = useRef<HTMLInputElement | null>(null);
  const [manualReferenceInput, setManualReferenceInput] = useState('');
  const [isLinkingReference, setIsLinkingReference] = useState(false);

  const [projects, setProjects] = useState<ClientPortalProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [projectDetail, setProjectDetail] =
    useState<ClientPortalProjectDetail | null>(null);

  // Quotations
  const [quotations, setQuotations] = useState<ClientPortalQuotationSummary[]>(
    []
  );
  const [selectedQuotationId, setSelectedQuotationId] = useState<string | null>(
    null
  );
  const [quotationDetail, setQuotationDetail] = useState<{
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
  } | null>(null);
  const [showClientPdfViewer, setShowClientPdfViewer] = useState(true);
  const [quoteViewerVersion, setQuoteViewerVersion] = useState<number>(1);
  const [quoteDiscussionText, setQuoteDiscussionText] = useState('');
  const [quoteDiscussionAttachment, setQuoteDiscussionAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingQuoteDiscussion, setIsSendingQuoteDiscussion] =
    useState(false);
  const quoteDiscussionFileRef = useRef<HTMLInputElement | null>(null);
  const [previewQuoteAttId, setPreviewQuoteAttId] = useState<string | null>(
    null
  );
  const [quoteDecisionAction, setQuoteDecisionAction] = useState<
    'none' | 'accept' | 'revision' | 'reject'
  >('none');
  const [quoteDecisionNote, setQuoteDecisionNote] = useState('');
  const [isSubmittingQuoteDecision, setIsSubmittingQuoteDecision] =
    useState(false);

  // Messages (unified project + enquiry threads)
  const [conversations, setConversations] = useState<
    ClientPortalConversationItem[]
  >([]);
  const [selectedThread, setSelectedThread] =
    useState<SelectedMessageThread | null>(null);
  const [messages, setMessages] = useState<ClientPortalMessageItem[]>([]);
  const [replyText, setReplyText] = useState('');
  const [pendingAttachment, setPendingAttachment] =
    useState<PreparedAttachment | null>(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Notifications
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>(
    []
  );
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Account settings
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileCompany, setProfileCompany] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  useEffect(() => {
    if (enquiryReference) {
      setPendingReference(enquiryReference);
    }
  }, [enquiryReference]);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await clientPortalService.getDashboard();
      setStats(data.stats);
      setEnquiries(data.enquiries || []);
      setProjects(data.projects);
      setUnreadNotifications(data.stats.unreadNotifications);
      setProfileName(data.client.fullName);
      setProfilePhone(data.client.phone || '');
      setProfileCompany(data.client.company || '');
      if (!selectedEnquiryRef && data.enquiries?.length > 0) {
        setSelectedEnquiryRef(data.enquiries[0].reference_id);
      }
      if (!selectedProjectId && data.projects.length > 0) {
        setSelectedProjectId(data.projects[0].id);
      }
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load Client Portal.'
      );
    }
  }, [selectedEnquiryRef, selectedProjectId]);

  const loadEnquiries = useCallback(async () => {
    try {
      const res = await clientPortalService.listEnquiries();
      setEnquiries(res.enquiries);
      if (!selectedEnquiryRef && res.enquiries.length > 0) {
        setSelectedEnquiryRef(res.enquiries[0].reference_id);
      }
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load enquiries.'
      );
    }
  }, [selectedEnquiryRef]);

  const loadEnquiryDetail = useCallback(
    async (referenceId: string) => {
      setIsLoadingEnquiryDetail(true);
      try {
        const detail = await clientPortalService.getEnquiryDetail(referenceId);
        setEnquiryDetail(detail);
        setEnquiries((prev) =>
          prev.map((e) =>
            e.reference_id === referenceId ? {...e, unread_messages: 0} : e
          )
        );
        void loadDashboard();
      } catch (err) {
        setPortalError(
          err instanceof Error
            ? err.message
            : 'Unable to load enquiry conversation.'
        );
      } finally {
        setIsLoadingEnquiryDetail(false);
      }
    },
    [loadDashboard]
  );

  const loadProjectDetail = useCallback(async (projectId: string) => {
    try {
      const detail = await clientPortalService.getProjectDetail(projectId);
      setProjectDetail(detail);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load project details.'
      );
    }
  }, []);

  const loadQuotations = useCallback(async () => {
    try {
      const res = await clientPortalService.listQuotations();
      setQuotations(res.quotations);
      if (!selectedQuotationId && res.quotations.length > 0) {
        setSelectedQuotationId(res.quotations[0].id);
      }
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load quotations.'
      );
    }
  }, [selectedQuotationId]);

  const loadQuotationDetail = useCallback(
    async (quotationId: string) => {
      try {
        const detail = await clientPortalService.getQuotationDetail(quotationId);
        setQuotationDetail(detail);
        setQuoteViewerVersion(detail.quotation.current_version);
        setQuoteDecisionAction('none');
        setQuoteDecisionNote('');
        setPreviewQuoteAttId(null);
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === quotationId
              ? {...q, status: detail.quotation.status, unread_messages: 0}
              : q
          )
        );
        void loadDashboard();
      } catch (err) {
        setPortalError(
          err instanceof Error ? err.message : 'Unable to load quotation.'
        );
      }
    },
    [loadDashboard]
  );

  const loadConversations = useCallback(async () => {
    try {
      const res = await clientPortalService.listConversations();
      setConversations(res.conversations);
      if (!selectedThread && res.conversations.length > 0) {
        const first = res.conversations[0];
        setSelectedThread({
          threadType: first.thread_type === 'enquiry' ? 'enquiry' : 'project',
          threadId: first.thread_id || first.project_id || first.reference_code,
        });
      }
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load conversations.'
      );
    }
  }, [selectedThread]);

  const loadMessageThread = useCallback(
    async (thread: SelectedMessageThread) => {
      try {
        if (thread.threadType === 'enquiry') {
          const res = await clientPortalService.getEnquiryMessages(
            thread.threadId
          );
          setMessages(res.messages);
        } else {
          const res = await clientPortalService.getProjectMessages(
            thread.threadId
          );
          setMessages(res.messages);
        }
        setConversations((prev) =>
          prev.map((c) =>
            (c.thread_type || 'project') === thread.threadType &&
            (c.thread_id || c.project_id) === thread.threadId
              ? {...c, unread_count: 0}
              : c
          )
        );
        void loadDashboard();
      } catch (err) {
        setPortalError(
          err instanceof Error ? err.message : 'Unable to load messages.'
        );
      }
    },
    [loadDashboard]
  );

  const loadNotifications = useCallback(async () => {
    try {
      const res = await clientPortalService.listNotifications();
      setNotifications(res.notifications);
      setUnreadNotifications(res.unreadCount);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to load notifications.'
      );
    }
  }, []);

  const linkPendingReferenceIfPresent = useCallback(
    async (refToLink: string | undefined) => {
      if (!refToLink) return;
      setPortalError(null);
      setPortalNotice(null);
      try {
        const res = await clientPortalService.linkEnquiry(refToLink);
        setSelectedEnquiryRef(res.referenceId);
        setActiveSection('enquiries');
        setPortalNotice(
          `Enquiry ${res.referenceId} is verified and ready for tracking.`
        );
      } catch (err) {
        setPortalError(
          err instanceof Error
            ? err.message
            : 'Unable to link this enquiry reference.'
        );
      } finally {
        setPendingReference(undefined);
        if (window.location.search.includes('reference=')) {
          window.history.replaceState(null, '', '/client-portal');
        }
      }
    },
    []
  );

  useEffect(() => {
    const init = async () => {
      setIsLoadingSession(true);
      setAuthError(null);
      try {
        const existing = await clientPortalService.getSession();
        if (existing) {
          setSession(existing);
          if (pendingReference) {
            await linkPendingReferenceIfPresent(pendingReference);
          }
          await loadDashboard();
          return;
        }

        if (portalMode === 'invite' && portalToken) {
          setAuthTab('invite');
          try {
            const info = await clientPortalService.validateInviteToken(
              portalToken
            );
            setInviteValid(info.valid);
            setEmail(info.email);
            setFullName(info.fullName || '');
            setPhone(info.phone || '');
            setCompany(info.company || '');
          } catch (err) {
            setInviteValid(false);
            setAuthError(
              err instanceof Error
                ? err.message
                : 'Invitation link is invalid or expired.'
            );
          }
        } else if (portalMode === 'reset' && portalToken) {
          setAuthTab('reset');
        }
      } finally {
        setIsLoadingSession(false);
      }
    };
    void init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalMode, portalToken]);

  useEffect(() => {
    if (session && pendingReference) {
      void (async () => {
        await linkPendingReferenceIfPresent(pendingReference);
        await loadDashboard();
      })();
    }
  }, [session, pendingReference, linkPendingReferenceIfPresent, loadDashboard]);

  useEffect(() => {
    if (!session) return;
    if (activeSection === 'enquiries') {
      void loadEnquiries();
    }
    if (activeSection === 'projects' && selectedProjectId) {
      void loadProjectDetail(selectedProjectId);
    }
    if (activeSection === 'quotations') {
      void loadQuotations();
    }
    if (activeSection === 'messages') {
      void loadConversations();
    }
    if (activeSection === 'notifications') {
      void loadNotifications();
    }
  }, [
    session,
    activeSection,
    selectedProjectId,
    loadEnquiries,
    loadProjectDetail,
    loadQuotations,
    loadConversations,
    loadNotifications,
  ]);

  useEffect(() => {
    if (session && activeSection === 'enquiries' && selectedEnquiryRef) {
      void loadEnquiryDetail(selectedEnquiryRef);
    }
  }, [session, activeSection, selectedEnquiryRef, loadEnquiryDetail]);

  useEffect(() => {
    if (session && activeSection === 'quotations' && selectedQuotationId) {
      void loadQuotationDetail(selectedQuotationId);
    }
  }, [session, activeSection, selectedQuotationId, loadQuotationDetail]);

  useEffect(() => {
    if (session && activeSection === 'messages' && selectedThread) {
      void loadMessageThread(selectedThread);
    }
  }, [session, activeSection, selectedThread, loadMessageThread]);

  const applyPostAuthLinkResult = (next: ClientPortalSession) => {
    if (next.linkedEnquiryReference) {
      setSelectedEnquiryRef(next.linkedEnquiryReference);
      setActiveSection('enquiries');
      setPortalNotice(
        `Enquiry ${next.linkedEnquiryReference} has been linked to your account.`
      );
      setPendingReference(undefined);
      if (window.location.search.includes('reference=')) {
        window.history.replaceState(null, '', '/client-portal');
      }
    } else if (next.enquiryLinkError) {
      setPortalError(next.enquiryLinkError);
      setPendingReference(undefined);
      if (window.location.search.includes('reference=')) {
        window.history.replaceState(null, '', '/client-portal');
      }
    }
  };

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setPortalError(null);
    setPortalNotice(null);
    setIsSubmittingAuth(true);
    try {
      const next = await clientPortalService.login({
        email: email.trim(),
        password,
        enquiryReference: pendingReference,
      });
      setSession(next);
      setPassword('');
      applyPostAuthLinkResult(next);
      await loadDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setPortalError(null);
    setPortalNotice(null);
    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const next = await clientPortalService.register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        company: company.trim() || undefined,
        enquiryReference: pendingReference,
      });
      setSession(next);
      setPassword('');
      setConfirmPassword('');
      applyPostAuthLinkResult(next);
      await loadDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleAcceptInvite = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!portalToken || isSubmittingAuth) return;
    setAuthError(null);
    setPortalError(null);
    setPortalNotice(null);
    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const next = await clientPortalService.acceptInvite({
        token: portalToken,
        password,
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
        company: company.trim() || undefined,
        enquiryReference: pendingReference,
      });
      setSession(next);
      setPassword('');
      setConfirmPassword('');
      applyPostAuthLinkResult(next);
      await loadDashboard();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to activate account.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    setIsSubmittingAuth(true);
    try {
      const res = await clientPortalService.forgotPassword(email.trim());
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleResetPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!portalToken || isSubmittingAuth) return;
    setAuthError(null);
    if (password.length < 8) {
      setAuthError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await clientPortalService.resetPassword(portalToken, password);
      setAuthNotice(res.message);
      setAuthTab('login');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Password reset failed.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await clientPortalService.logout();
    setSession(null);
    setEnquiries([]);
    setEnquiryDetail(null);
    setSelectedEnquiryRef(null);
    setProjects([]);
    setProjectDetail(null);
    setQuotations([]);
    setConversations([]);
    setSelectedThread(null);
    setMessages([]);
    setNotifications([]);
    setPortalNotice(null);
    setPortalError(null);
    setActiveSection('dashboard');
  };

  const handleLinkManualEnquiry = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = manualReferenceInput.trim();
    if (!cleaned || isLinkingReference) return;
    setIsLinkingReference(true);
    setPortalError(null);
    setPortalNotice(null);
    try {
      const res = await clientPortalService.linkEnquiry(cleaned);
      setManualReferenceInput('');
      setPortalNotice(`Enquiry ${res.referenceId} verified under your account.`);
      setSelectedEnquiryRef(res.referenceId);
      setActiveSection('enquiries');
      await Promise.all([loadEnquiries(), loadDashboard()]);
    } catch (err) {
      setPortalError(
        err instanceof Error
          ? err.message
          : 'Unable to link this enquiry reference.'
      );
    } finally {
      setIsLinkingReference(false);
    }
  };

  const handleEnquiryFileChange = async (file: File | null) => {
    if (!file) return;
    setPortalError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setEnquiryAttachment(prepared);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendEnquiryReply = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedEnquiryRef || isSendingEnquiryReply) return;
    if (!enquiryReplyText.trim() && !enquiryAttachment) return;

    setIsSendingEnquiryReply(true);
    setPortalError(null);
    try {
      const res = await clientPortalService.sendEnquiryMessage(
        selectedEnquiryRef,
        {
          body: enquiryReplyText.trim(),
          attachment: enquiryAttachment
            ? {
                fileName: enquiryAttachment.fileName,
                mimeType: enquiryAttachment.mimeType,
                dataBase64: enquiryAttachment.dataBase64,
              }
            : undefined,
        }
      );
      setEnquiryDetail((prev) =>
        prev ? {...prev, messages: [...prev.messages, res.message]} : prev
      );
      setEnquiryReplyText('');
      setEnquiryAttachment(null);
      if (enquiryFileInputRef.current) enquiryFileInputRef.current.value = '';
      await Promise.all([loadEnquiries(), loadDashboard()]);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to send reply.'
      );
    } finally {
      setIsSendingEnquiryReply(false);
    }
  };

  const handleQuoteDiscussionFileChange = async (file: File | null) => {
    if (!file) return;
    setPortalError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setQuoteDiscussionAttachment(prepared);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendQuoteDiscussion = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedQuotationId || isSendingQuoteDiscussion) return;
    if (!quoteDiscussionText.trim() && !quoteDiscussionAttachment) return;

    setIsSendingQuoteDiscussion(true);
    setPortalError(null);
    try {
      const res = await clientPortalService.sendQuotationMessage(
        selectedQuotationId,
        {
          body: quoteDiscussionText.trim(),
          attachment: quoteDiscussionAttachment
            ? {
                fileName: quoteDiscussionAttachment.fileName,
                mimeType: quoteDiscussionAttachment.mimeType,
                dataBase64: quoteDiscussionAttachment.dataBase64,
              }
            : undefined,
        }
      );
      setQuotationDetail((prev) =>
        prev ? {...prev, messages: [...prev.messages, res.message]} : prev
      );
      setQuoteDiscussionText('');
      setQuoteDiscussionAttachment(null);
      if (quoteDiscussionFileRef.current)
        quoteDiscussionFileRef.current.value = '';
      await Promise.all([loadQuotations(), loadDashboard()]);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to send quotation message.'
      );
    } finally {
      setIsSendingQuoteDiscussion(false);
    }
  };

  const handleQuoteDecisionSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (
      !quotationDetail ||
      quoteDecisionAction === 'none' ||
      isSubmittingQuoteDecision
    )
      return;

    setIsSubmittingQuoteDecision(true);
    setPortalError(null);
    setPortalNotice(null);
    try {
      const qId = quotationDetail.quotation.id;
      if (quoteDecisionAction === 'accept') {
        await clientPortalService.acceptQuotation(
          qId,
          quoteDecisionNote.trim() || undefined
        );
        setPortalNotice(
          `Quotation ${quotationDetail.quotation.quote_number} has been accepted.`
        );
      } else if (quoteDecisionAction === 'revision') {
        await clientPortalService.requestQuotationRevision(
          qId,
          quoteDecisionNote.trim()
        );
        setPortalNotice(
          `Revision request submitted for ${quotationDetail.quotation.quote_number}.`
        );
      } else if (quoteDecisionAction === 'reject') {
        await clientPortalService.rejectQuotation(
          qId,
          quoteDecisionNote.trim()
        );
        setPortalNotice(
          `Quotation ${quotationDetail.quotation.quote_number} declined.`
        );
      }
      setQuoteDecisionAction('none');
      setQuoteDecisionNote('');
      await Promise.all([
        loadQuotationDetail(qId),
        loadQuotations(),
        loadDashboard(),
      ]);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to submit response.'
      );
    } finally {
      setIsSubmittingQuoteDecision(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setPortalError(null);
    try {
      const prepared = await prepareMessageAttachment(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Invalid attachment selected.'
      );
    }
  };

  const handleSendMessage = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedThread || isSendingMessage) return;
    if (!replyText.trim() && !pendingAttachment) return;

    setIsSendingMessage(true);
    setPortalError(null);
    try {
      const attachmentPayload = pendingAttachment
        ? {
            fileName: pendingAttachment.fileName,
            mimeType: pendingAttachment.mimeType,
            dataBase64: pendingAttachment.dataBase64,
          }
        : undefined;
      const res =
        selectedThread.threadType === 'enquiry'
          ? await clientPortalService.sendEnquiryThreadMessage(
              selectedThread.threadId,
              {body: replyText.trim(), attachment: attachmentPayload}
            )
          : await clientPortalService.sendProjectMessage(
              selectedThread.threadId,
              {body: replyText.trim(), attachment: attachmentPayload}
            );
      setMessages((prev) => [...prev, res.message]);
      setReplyText('');
      setPendingAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadConversations(), loadDashboard()]);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : 'Unable to send message.'
      );
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSettingsError(null);
    try {
      const res = await clientPortalService.updateProfile({
        fullName: profileName.trim(),
        phone: profilePhone.trim() || undefined,
        company: profileCompany.trim() || undefined,
      });
      setSession((prev) =>
        prev
          ? {
              ...prev,
              client: {
                ...prev.client,
                fullName: res.profile.full_name,
                phone: res.profile.phone,
                company: res.profile.company,
              },
            }
          : null
      );
      setSettingsMsg('Account profile updated.');
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Unable to save profile.'
      );
    }
  };

  const handleChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSettingsError(null);
    try {
      const res = await clientPortalService.changePassword(
        currentPassword,
        newPassword
      );
      setCurrentPassword('');
      setNewPassword('');
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    }
  };

  const inputClass =
    'mt-1.5 block w-full rounded-lg border border-border-grey bg-obsidian px-3.5 py-2.5 text-sm text-warm-white placeholder:text-soft-grey/60 transition-colors focus:border-gold focus:outline-none';

  if (isLoadingSession) {
    return (
      <section className="relative flex min-h-[75vh] items-center justify-center bg-obsidian px-4 py-16">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative rounded-2xl border border-border-grey bg-graphite px-8 py-10 text-center">
          <p className="font-mono text-xs text-gold">CLIENT PORTAL</p>
          <p className="mt-2 text-sm text-soft-grey">
            Verifying your Client Portal session...
          </p>
        </div>
      </section>
    );
  }

  // Unauthenticated Client Portal Auth Gate
  if (!session) {
    return (
      <section className="relative flex min-h-[82vh] items-center justify-center overflow-hidden bg-obsidian px-4 py-14">
        <AmbientBackground variant="subtle" showGeometric={false} />
        <div className="relative w-full max-w-md rounded-2xl border border-border-grey bg-charcoal p-7 shadow-2xl sm:p-9">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="symbol" tone="primary" size="md" />
            <p className="mt-4 font-mono text-[11px] font-medium tracking-wider text-gold uppercase">
              {BRAND_INFO.affiliation} · Client Portal
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-warm-white">
              {authTab === 'invite'
                ? 'Activate Portal Account'
                : authTab === 'reset'
                  ? 'Set New Password'
                  : authTab === 'register'
                    ? 'Create Client Account'
                    : authTab === 'forgot'
                      ? 'Reset Password'
                      : 'Client Portal Sign In'}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-soft-grey">
              Track your project enquiries, live milestones, quotations, and
              direct messages with Nexora Labs Creation.
            </p>
          </div>

          {pendingReference && (
            <div className="mt-4 rounded-xl border border-gold/50 bg-obsidian p-3.5 text-left text-xs">
              <p className="font-mono text-[11px] font-semibold text-gold">
                Tracking Reference: {pendingReference}
              </p>
              <p className="mt-1 text-soft-grey">
                Sign in or create a Client Portal account using the email address
                from your enquiry to view status updates and studio replies.
              </p>
            </div>
          )}

          {authTab !== 'invite' && authTab !== 'reset' && (
            <div className="mt-5 grid grid-cols-2 rounded-lg border border-border-grey bg-obsidian p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthError(null);
                }}
                className={`rounded-md py-2 font-semibold cursor-pointer ${
                  authTab === 'login' || authTab === 'forgot'
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthError(null);
                }}
                className={`rounded-md py-2 font-semibold cursor-pointer ${
                  authTab === 'register'
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-400/50 bg-red-950/60 p-3.5 text-xs text-red-100"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-200" />
              <span>{authError}</span>
            </div>
          )}

          {authNotice && (
            <div className="mt-5 rounded-lg border border-gold/50 bg-obsidian p-3.5 text-xs text-gold-champagne">
              {authNotice}
            </div>
          )}

          {authTab === 'login' && (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@company.com"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Password
                </label>
                <PasswordInput
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth ? 'Signing In...' : 'Sign In to Portal'}
                </span>
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('forgot');
                    setAuthError(null);
                  }}
                  className="text-xs font-medium text-gold hover:underline cursor-pointer"
                >
                  Forgot your password?
                </button>
              </div>
            </form>
          )}

          {authTab === 'register' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Use the email from your enquiry/quotation"
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-warm-white">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Optional"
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
                    placeholder="Optional"
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Password (minimum 8 characters)
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Confirm Password
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmittingAuth ? 'Creating Account...' : 'Create Account'}
                </span>
              </button>
            </form>
          )}

          {authTab === 'invite' && (
            <form onSubmit={handleAcceptInvite} className="mt-5 space-y-3.5">
              {!inviteValid ? (
                <p className="text-center text-xs text-soft-grey">
                  Please request a fresh Client Portal invitation link from
                  Nexora Labs Creation, or sign in if you already activated your
                  account.
                </p>
              ) : (
                <>
                  <div className="rounded-lg border border-border-grey bg-obsidian p-3 text-xs">
                    <p className="text-soft-grey">Invited Email</p>
                    <p className="font-mono font-semibold text-gold">{email}</p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Full Name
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
                      Choose Password (minimum 8 characters)
                    </label>
                    <PasswordInput
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-warm-white">
                      Confirm Password
                    </label>
                    <PasswordInput
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>
                      {isSubmittingAuth
                        ? 'Activating...'
                        : 'Activate Portal Account'}
                    </span>
                  </button>
                </>
              )}
            </form>
          )}

          {authTab === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Registered Client Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <span>
                  {isSubmittingAuth ? 'Sending...' : 'Send Reset Instructions'}
                </span>
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className="text-xs text-soft-grey hover:text-warm-white cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {authTab === 'reset' && (
            <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  New Password (minimum 8 characters)
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Confirm New Password
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
              >
                <span>
                  {isSubmittingAuth ? 'Updating...' : 'Update Password'}
                </span>
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const navItems: Array<{
    id: PortalSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
    {
      id: 'enquiries',
      label: 'My Enquiries',
      icon: Inbox,
      badge:
        stats && stats.unreadEnquiryReplies > 0
          ? stats.unreadEnquiryReplies
          : undefined,
    },
    {id: 'projects', label: 'My Projects', icon: FolderKanban},
    {id: 'quotations', label: 'Quotations', icon: FileSpreadsheet},
    {
      id: 'messages',
      label: 'Messages',
      icon: MessageSquare,
      badge: stats && stats.unreadMessages > 0 ? stats.unreadMessages : undefined,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    {id: 'settings', label: 'Account Settings', icon: Settings},
  ];

  // Authenticated Client Portal Shell
  return (
    <div className="min-h-[85vh] bg-charcoal">
      {/* Top Bar */}
      <div className="border-b border-border-grey bg-obsidian">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle client portal menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-grey text-warm-white lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
            <div>
              <p className="font-mono text-[11px] font-semibold text-gold">
                NEXORA LABS CREATION · CLIENT PORTAL
              </p>
              <p className="text-xs text-soft-grey">
                Welcome,{' '}
                <span className="font-semibold text-warm-white">
                  {session.client.fullName}
                </span>{' '}
                ({session.client.email})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gold bg-transparent px-3.5 py-1.5 text-xs font-semibold text-warm-white hover:bg-graphite hover:text-gold-champagne cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row">
          {/* Sidebar */}
          <aside
            className={`lg:w-64 lg:shrink-0 ${
              mobileMenuOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <nav
              aria-label="Client Portal Navigation"
              className="space-y-1 rounded-xl border border-border-grey bg-obsidian p-3"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-gold text-obsidian'
                        : 'text-soft-grey hover:bg-graphite hover:text-warm-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-obsidian text-gold'
                            : 'bg-gold text-obsidian'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Content */}
          <div className="min-w-0 flex-1">
            {portalNotice && (
              <div
                role="status"
                className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-gold/50 bg-obsidian p-4 text-xs text-gold-champagne"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-gold" />
                  <span>{portalNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPortalNotice(null)}
                  className="text-soft-grey hover:text-warm-white cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {portalError && (
              <div
                role="alert"
                className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-200" />
                  <span>{portalError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPortalError(null)}
                  className="text-red-200 hover:text-warm-white cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* DASHBOARD */}
            {activeSection === 'dashboard' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-warm-white">
                      Client Dashboard
                    </h2>
                    <p className="mt-1 text-xs text-soft-grey">
                      Real-time overview of your enquiries, studio replies,
                      projects, and quotations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDashboard()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>

                {stats && stats.unreadEnquiryReplies > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/60 bg-obsidian p-4 text-xs">
                    <div className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 shrink-0 text-gold" />
                      <div>
                        <p className="font-semibold text-warm-white">
                          New Studio Reply Received
                        </p>
                        <p className="mt-0.5 text-soft-grey">
                          You have {stats.unreadEnquiryReplies} unread studio{' '}
                          {stats.unreadEnquiryReplies === 1
                            ? 'reply'
                            : 'replies'}{' '}
                          on your enquiry thread.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const firstUnread = enquiries.find(
                          (e) => (e.unread_messages || 0) > 0
                        );
                        if (firstUnread) {
                          setSelectedEnquiryRef(firstUnread.reference_id);
                        }
                        setActiveSection('enquiries');
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                    >
                      <span>Open Reply</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {stats && (
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                    <div className="rounded-xl border border-border-grey bg-graphite p-4">
                      <p className="text-xs text-soft-grey">My Enquiries</p>
                      <p className="mt-1.5 font-mono text-2xl font-bold text-warm-white tabular-nums">
                        {stats.totalEnquiries}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-grey bg-graphite p-4">
                      <p className="text-xs text-soft-grey">Total Projects</p>
                      <p className="mt-1.5 font-mono text-2xl font-bold text-warm-white tabular-nums">
                        {stats.totalProjects}
                      </p>
                    </div>
                    <div className="rounded-xl border border-sky-400/40 bg-graphite p-4">
                      <p className="text-xs text-sky-200">Active Projects</p>
                      <p className="mt-1.5 font-mono text-2xl font-bold text-sky-100 tabular-nums">
                        {stats.activeProjects}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border-grey bg-graphite p-4">
                      <p className="text-xs text-soft-grey">Quotations</p>
                      <p className="mt-1.5 font-mono text-2xl font-bold text-warm-white tabular-nums">
                        {stats.totalQuotations}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-xl border border-gold/40 bg-graphite p-4 lg:col-span-1">
                      <p className="text-xs text-gold">Unread Replies</p>
                      <p className="mt-1.5 font-mono text-2xl font-bold text-gold-champagne tabular-nums">
                        {stats.unreadMessages}
                      </p>
                    </div>
                  </div>
                )}

                {/* Your Enquiries */}
                <div className="rounded-xl border border-border-grey bg-graphite p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-display text-base font-bold text-warm-white">
                      Your Enquiries
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveSection('enquiries')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-gold hover:text-gold-champagne cursor-pointer"
                    >
                      <span>View all enquiries</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {enquiries.length === 0 ? (
                    <p className="mt-3 text-xs text-soft-grey">
                      No enquiries linked yet. Open My Enquiries to track an
                      enquiry by reference number.
                    </p>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {enquiries.slice(0, 4).map((enq) => (
                        <div
                          key={enq.reference_id}
                          className="rounded-xl border border-border-grey bg-obsidian p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                                  {enq.reference_id}
                                </span>
                                {(enq.unread_messages || 0) > 0 && (
                                  <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian tabular-nums">
                                    {enq.unread_messages} new
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-sm font-bold text-warm-white">
                                {enq.project_name || enq.service_interest}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                enq.status
                              )}`}
                            >
                              {formatStatusLabel(enq.status)}
                            </span>
                          </div>
                          {enq.last_message_preview ? (
                            <p className="mt-2 truncate text-xs text-soft-grey">
                              Latest: {enq.last_message_preview}
                            </p>
                          ) : (
                            <p className="mt-2 line-clamp-2 text-xs text-soft-grey">
                              {enq.project_summary}
                            </p>
                          )}
                          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                              Submitted {formatAdminDate(enq.submitted_at)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEnquiryRef(enq.reference_id);
                                setActiveSection('enquiries');
                              }}
                              className="rounded-lg bg-gold px-3 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                            >
                              View &amp; Reply
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-border-grey bg-graphite p-5">
                  <h3 className="font-display text-base font-bold text-warm-white">
                    Your Projects
                  </h3>
                  {projects.length === 0 ? (
                    <p className="mt-3 text-xs text-soft-grey">
                      No projects assigned to your account yet. Approved
                      quotations will appear here once initialized by the studio.
                    </p>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {projects.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl border border-border-grey bg-obsidian p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                                {p.project_ref}
                              </p>
                              <p className="mt-0.5 text-sm font-bold text-warm-white">
                                {p.title}
                              </p>
                            </div>
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                p.status
                              )}`}
                            >
                              {formatStatusLabel(p.status)}
                            </span>
                          </div>
                          <div className="mt-3">
                            <div className="flex justify-between text-xs text-soft-grey">
                              <span>Completion</span>
                              <span className="font-mono font-semibold text-warm-white tabular-nums">
                                {p.progress_percent}%
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-charcoal">
                              <div
                                className="h-full bg-gold"
                                style={{width: `${p.progress_percent}%`}}
                              />
                            </div>
                          </div>
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                              Target: {formatAdminDate(p.deadline)}
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProjectId(p.id);
                                  setActiveSection('projects');
                                }}
                                className="rounded-lg border border-border-grey px-2.5 py-1 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                              >
                                View Timeline
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedThread({
                                    threadType: 'project',
                                    threadId: p.id,
                                  });
                                  setActiveSection('messages');
                                }}
                                className="rounded-lg bg-gold px-2.5 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                              >
                                Message
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MY ENQUIRIES & STUDIO CONVERSATION */}
            {activeSection === 'enquiries' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-warm-white">
                      My Enquiries &amp; Studio Replies
                    </h2>
                    <p className="mt-1 text-xs text-soft-grey">
                      Track enquiry progress, read replies from Nexora Labs
                      Creation, and respond directly without re-entering your
                      reference number.
                    </p>
                  </div>

                  <form
                    onSubmit={handleLinkManualEnquiry}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={manualReferenceInput}
                      onChange={(e) => setManualReferenceInput(e.target.value)}
                      placeholder="Link ENQ-... reference"
                      aria-label="Link enquiry reference number"
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-2 font-mono text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={
                        isLinkingReference || !manualReferenceInput.trim()
                      }
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gold bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal disabled:opacity-50 cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isLinkingReference ? 'Linking...' : 'Track'}</span>
                    </button>
                  </form>
                </div>

                {enquiries.length === 0 ? (
                  <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
                    No enquiries found for your email ({session.client.email})
                    yet. Submit a project enquiry on the Contact page or enter a
                    matching ENQ reference above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-2 lg:col-span-4">
                      {enquiries.map((enq) => {
                        const isSelected = selectedEnquiryRef === enq.reference_id;
                        return (
                          <button
                            key={enq.reference_id}
                            type="button"
                            onClick={() =>
                              setSelectedEnquiryRef(enq.reference_id)
                            }
                            className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-gold bg-graphite'
                                : 'border-border-grey bg-obsidian hover:border-gold/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                                {enq.reference_id}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {(enq.unread_messages || 0) > 0 && (
                                  <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian tabular-nums">
                                    {enq.unread_messages} new
                                  </span>
                                )}
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                    enq.status
                                  )}`}
                                >
                                  {formatStatusLabel(enq.status)}
                                </span>
                              </div>
                            </div>
                            <p className="mt-1 truncate text-sm font-semibold text-warm-white">
                              {enq.project_name || enq.service_interest}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-soft-grey tabular-nums">
                              {formatAdminDateTime(enq.submitted_at)}
                            </p>
                            {enq.last_message_preview && (
                              <p className="mt-1.5 truncate text-[11px] text-soft-grey/85">
                                {enq.last_message_preview}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="lg:col-span-8">
                      {isLoadingEnquiryDetail && !enquiryDetail ? (
                        <div className="rounded-xl border border-border-grey bg-graphite p-8 text-xs text-soft-grey">
                          Loading enquiry details...
                        </div>
                      ) : enquiryDetail ? (
                        <div className="space-y-5 rounded-xl border border-border-grey bg-graphite p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-grey pb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-gold tabular-nums">
                                  {enquiryDetail.enquiry.reference_id}
                                </span>
                                <span
                                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                    enquiryDetail.enquiry.status
                                  )}`}
                                >
                                  {formatStatusLabel(
                                    enquiryDetail.enquiry.status
                                  )}
                                </span>
                              </div>
                              <h3 className="mt-1 font-display text-lg font-bold text-warm-white">
                                {enquiryDetail.enquiry.project_name ||
                                  enquiryDetail.enquiry.service_interest}
                              </h3>
                              <p className="mt-0.5 font-mono text-[11px] text-soft-grey tabular-nums">
                                Submitted{' '}
                                {formatAdminDateTime(
                                  enquiryDetail.enquiry.submitted_at
                                )}
                              </p>
                            </div>
                          </div>

                          <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border-grey bg-obsidian p-4 text-xs sm:grid-cols-3">
                            <div>
                              <dt className="text-soft-grey">Service</dt>
                              <dd className="mt-0.5 font-semibold text-gold">
                                {enquiryDetail.enquiry.service_interest}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-soft-grey">
                                Budget Preference
                              </dt>
                              <dd className="mt-0.5 text-warm-white">
                                {enquiryDetail.enquiry.budget_range}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-soft-grey">
                                Target Timeline
                              </dt>
                              <dd className="mt-0.5 text-warm-white">
                                {enquiryDetail.enquiry.target_timeline ||
                                  'Not specified'}
                              </dd>
                            </div>
                          </dl>

                          <div className="rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                            <p className="font-semibold text-warm-white">
                              Original Project Brief
                            </p>
                            <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-soft-grey">
                              {enquiryDetail.enquiry.project_summary}
                            </p>
                          </div>

                          {/* Studio Conversation History & Reply Form */}
                          <div className="overflow-hidden rounded-xl border border-border-grey bg-obsidian">
                            <div className="border-b border-border-grey px-4 py-3 text-xs font-semibold text-warm-white">
                              Conversation with Studio (
                              {enquiryDetail.messages.length})
                            </div>

                            <div className="max-h-[380px] space-y-3 overflow-y-auto p-4">
                              {enquiryDetail.messages.length === 0 ? (
                                <p className="py-6 text-center text-xs text-soft-grey">
                                  No replies yet. Send a follow-up message to
                                  our studio team below.
                                </p>
                              ) : (
                                enquiryDetail.messages.map((msg) => {
                                  const isClient = msg.sender_type === 'client';
                                  return (
                                    <div
                                      key={msg.id}
                                      className={`flex flex-col ${
                                        isClient ? 'items-end' : 'items-start'
                                      }`}
                                    >
                                      <div
                                        className={`max-w-[88%] rounded-xl border px-4 py-3 text-xs ${
                                          isClient
                                            ? 'border-gold/50 bg-charcoal text-warm-white'
                                            : 'border-border-grey bg-graphite text-warm-white'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-4 text-[10px] text-soft-grey">
                                          <span className="font-semibold text-gold">
                                            {msg.sender_label} (
                                            {isClient ? 'You' : 'Studio'})
                                          </span>
                                          <span className="font-mono tabular-nums">
                                            {formatAdminDateTime(msg.created_at)}
                                          </span>
                                        </div>
                                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                                          {msg.body}
                                        </p>
                                        {msg.attachments.length > 0 && (
                                          <div className="mt-2.5 space-y-1.5 border-t border-border-grey/60 pt-2">
                                            {msg.attachments.map((att) => (
                                              <a
                                                key={att.id}
                                                href={att.downloadUrl}
                                                className="inline-flex items-center gap-2 rounded-lg border border-border-grey bg-obsidian px-2.5 py-1.5 text-[11px] font-medium text-gold hover:border-gold"
                                              >
                                                <Download className="h-3.5 w-3.5" />
                                                <span>{att.originalName}</span>
                                                <span className="font-mono text-[10px] text-soft-grey">
                                                  ({formatBytes(att.sizeBytes)})
                                                </span>
                                              </a>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>

                            <form
                              onSubmit={handleSendEnquiryReply}
                              className="space-y-2 border-t border-border-grey bg-charcoal/50 p-3.5"
                            >
                              {enquiryAttachment && (
                                <div className="flex items-center justify-between rounded-lg border border-gold/40 bg-obsidian px-3 py-1.5 text-xs">
                                  <span className="truncate text-gold-champagne">
                                    Attached: {enquiryAttachment.fileName} (
                                    {formatBytes(enquiryAttachment.sizeBytes)})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEnquiryAttachment(null);
                                      if (enquiryFileInputRef.current)
                                        enquiryFileInputRef.current.value = '';
                                    }}
                                    className="text-soft-grey hover:text-warm-white cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                              <div className="flex items-end gap-2">
                                <input
                                  ref={enquiryFileInputRef}
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                                  onChange={(e) =>
                                    void handleEnquiryFileChange(
                                      e.target.files?.[0] ?? null
                                    )
                                  }
                                  className="hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    enquiryFileInputRef.current?.click()
                                  }
                                  title="Attach file (max 4 MB)"
                                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-obsidian text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                                >
                                  <Paperclip className="h-4 w-4" />
                                </button>
                                <textarea
                                  rows={2}
                                  value={enquiryReplyText}
                                  onChange={(e) =>
                                    setEnquiryReplyText(e.target.value)
                                  }
                                  placeholder="Write a reply to Nexora Labs Creation..."
                                  className="flex-1 resize-none rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={
                                    isSendingEnquiryReply ||
                                    (!enquiryReplyText.trim() &&
                                      !enquiryAttachment)
                                  }
                                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  <span>
                                    {isSendingEnquiryReply
                                      ? 'Sending...'
                                      : 'Send Reply'}
                                  </span>
                                </button>
                              </div>
                            </form>
                          </div>

                          {enquiryDetail.statusHistory.length > 0 && (
                            <div className="rounded-lg border border-border-grey bg-obsidian p-4 text-xs">
                              <p className="font-semibold text-warm-white">
                                Status Updates
                              </p>
                              <div className="mt-2 divide-y divide-border-grey/60">
                                {enquiryDetail.statusHistory.map((h, i) => (
                                  <div
                                    key={`${h.created_at}-${i}`}
                                    className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                                  >
                                    <span className="font-medium text-warm-white">
                                      {h.from_status
                                        ? `${formatStatusLabel(h.from_status)} → `
                                        : ''}
                                      {formatStatusLabel(h.to_status)}
                                    </span>
                                    <span className="font-mono text-[11px] text-soft-grey tabular-nums">
                                      {formatAdminDate(h.created_at)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PROJECTS + TIMELINE + MILESTONES + TASKS */}
            {activeSection === 'projects' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-warm-white">
                      My Projects & Delivery Timeline
                    </h2>
                    <p className="mt-1 text-xs text-soft-grey">
                      Track progress stages, milestones, deliverables, and
                      target deadlines.
                    </p>
                  </div>
                  {projects.length > 0 && (
                    <select
                      value={selectedProjectId || ''}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      aria-label="Select project"
                      className="rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.project_ref} — {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {projects.length === 0 ? (
                  <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
                    No projects assigned to your account yet.
                  </div>
                ) : projectDetail ? (
                  <div className="space-y-6">
                    {/* Summary Header */}
                    <div className="rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                              {projectDetail.project.project_ref}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                projectDetail.project.status
                              )}`}
                            >
                              {formatStatusLabel(projectDetail.project.status)}
                            </span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-warm-white">
                            {projectDetail.project.title}
                          </h3>
                          {projectDetail.project.description && (
                            <p className="mt-2 text-xs leading-relaxed text-soft-grey">
                              {projectDetail.project.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedThread({
                              threadType: 'project',
                              threadId: projectDetail.project.id,
                            });
                            setActiveSection('messages');
                          }}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-4 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Message Studio</span>
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-grey pt-4 text-xs sm:grid-cols-4">
                        <div>
                          <p className="text-[11px] text-soft-grey">Progress</p>
                          <p className="mt-0.5 font-mono text-base font-bold text-gold tabular-nums">
                            {projectDetail.project.progress_percent}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-soft-grey">
                            Start Date
                          </p>
                          <p className="mt-0.5 font-mono text-warm-white tabular-nums">
                            {formatAdminDate(projectDetail.project.start_date)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-soft-grey">
                            Target Completion
                          </p>
                          <p className="mt-0.5 font-mono text-warm-white tabular-nums">
                            {formatAdminDate(projectDetail.project.deadline)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-soft-grey">Budget</p>
                          <p className="mt-0.5 font-mono font-semibold text-warm-white tabular-nums">
                            {formatMoneyMinor(
                              projectDetail.project.budget_minor,
                              projectDetail.project.currency
                            )}
                          </p>
                        </div>
                      </div>

                      {/* 6-Stage Project Timeline */}
                      <div className="mt-5 border-t border-border-grey pt-5">
                        <p className="text-xs font-semibold text-warm-white">
                          Delivery Progress Timeline
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                          {projectDetail.timelineStages.map((stage, idx) => (
                            <div
                              key={stage.key}
                              className={`rounded-lg border p-3 ${
                                stage.completed
                                  ? 'border-emerald-400/50 bg-emerald-950/20'
                                  : stage.active
                                    ? 'border-gold/60 bg-gold/10'
                                    : 'border-border-grey bg-obsidian'
                              }`}
                            >
                              <div className="flex items-center justify-between font-mono text-[10px]">
                                <span className="text-soft-grey">
                                  0{idx + 1}
                                </span>
                                {stage.completed && (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                                )}
                              </div>
                              <p className="mt-1.5 text-xs font-semibold text-warm-white">
                                {stage.label}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {projectDetail.project.delivery_notes && (
                        <div className="mt-4 rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs">
                          <p className="font-semibold text-gold">
                            Delivery Notes
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-soft-grey">
                            {projectDetail.project.delivery_notes}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Milestones */}
                    <div className="rounded-xl border border-border-grey bg-graphite p-5">
                      <h3 className="font-display text-base font-bold text-warm-white">
                        Milestones ({projectDetail.milestones.length})
                      </h3>
                      {projectDetail.milestones.length === 0 ? (
                        <p className="mt-3 text-xs text-soft-grey">
                          No milestones scheduled yet.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2.5">
                          {projectDetail.milestones.map((m) => (
                            <div
                              key={m.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs"
                            >
                              <div>
                                <p className="font-semibold text-warm-white">
                                  {m.title}
                                </p>
                                {m.description && (
                                  <p className="mt-0.5 text-soft-grey">
                                    {m.description}
                                  </p>
                                )}
                                <p className="mt-1 font-mono text-[11px] text-soft-grey tabular-nums">
                                  Deadline: {formatAdminDate(m.due_date)}
                                </p>
                              </div>
                              <div className="text-right">
                                <span
                                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                    m.status
                                  )}`}
                                >
                                  {formatStatusLabel(m.status)}
                                </span>
                                <p className="mt-1 font-mono text-[11px] font-bold text-gold tabular-nums">
                                  {m.completion_percent}%
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Client-Visible Tasks & Deadlines */}
                    <div className="rounded-xl border border-border-grey bg-graphite p-5">
                      <h3 className="font-display text-base font-bold text-warm-white">
                        Deliverables & Scheduled Tasks (
                        {projectDetail.tasks.length})
                      </h3>
                      {projectDetail.tasks.length === 0 ? (
                        <p className="mt-3 text-xs text-soft-grey">
                          No deliverable tasks listed yet.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-2.5">
                          {projectDetail.tasks.map((t) => (
                            <div
                              key={t.id}
                              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 text-xs ${
                                t.is_overdue
                                  ? 'border-red-400/50 bg-red-950/20'
                                  : 'border-border-grey bg-obsidian'
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-semibold text-warm-white">
                                    {t.title}
                                  </p>
                                  {t.is_overdue && (
                                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-red-300">
                                      <AlertTriangle className="h-3 w-3" />
                                      OVERDUE
                                    </span>
                                  )}
                                </div>
                                {t.description && (
                                  <p className="mt-0.5 text-soft-grey">
                                    {t.description}
                                  </p>
                                )}
                                <p className="mt-1 font-mono text-[11px] text-soft-grey tabular-nums">
                                  Target: {formatAdminDate(t.due_date)}
                                </p>
                              </div>
                              <span
                                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                  t.status
                                )}`}
                              >
                                {formatStatusLabel(t.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* QUOTATIONS */}
            {activeSection === 'quotations' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-warm-white">
                      My Quotations
                    </h2>
                    <p className="mt-1 text-xs text-soft-grey">
                      Inspect submitted quotation PDFs, review version history,
                      discuss details with the studio, and submit your decision.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void loadQuotations();
                      if (selectedQuotationId) {
                        void loadQuotationDetail(selectedQuotationId);
                      }
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>

                {quotations.length === 0 ? (
                  <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
                    No quotations have been issued to your account yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-4">
                      {quotations.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setSelectedQuotationId(q.id)}
                          className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                            selectedQuotationId === q.id
                              ? 'border-gold bg-graphite'
                              : 'border-border-grey bg-obsidian hover:border-gold/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                                {q.quote_number} · v{q.current_version}
                              </span>
                              {(q.unread_messages || 0) > 0 && (
                                <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[9px] font-bold text-obsidian tabular-nums">
                                  {q.unread_messages} new
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                q.status
                              )}`}
                            >
                              {formatStatusLabel(q.status)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm font-semibold text-warm-white">
                            {q.title}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-bold text-warm-white tabular-nums">
                              {q.total_amount_minor > 0
                                ? formatMoneyMinor(
                                    q.total_amount_minor,
                                    q.currency
                                  )
                                : q.pdf_mode === 'UPLOADED'
                                  ? 'See PDF'
                                  : formatMoneyMinor(0, q.currency)}
                            </span>
                            <span className="font-mono text-[10px] text-soft-grey tabular-nums">
                              {formatAdminDate(q.submitted_at || q.created_at)}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>

                    <div className="lg:col-span-8">
                      {quotationDetail && (
                        <div className="space-y-5 rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-grey pb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                                  {quotationDetail.quotation.quote_number} · v
                                  {quotationDetail.quotation.current_version}
                                </span>
                                <span
                                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                    quotationDetail.quotation.status
                                  )}`}
                                >
                                  {formatStatusLabel(
                                    quotationDetail.quotation.status
                                  )}
                                </span>
                                <span className="rounded border border-border-grey bg-obsidian px-2 py-0.5 font-mono text-[10px] text-soft-grey">
                                  {quotationDetail.quotation.pdf_mode ===
                                  'UPLOADED'
                                    ? 'Studio PDF Document'
                                    : 'Official Branded PDF'}
                                </span>
                              </div>
                              <h3 className="mt-1.5 font-display text-lg font-bold text-warm-white">
                                {quotationDetail.quotation.title}
                              </h3>
                              <p className="mt-0.5 text-xs text-soft-grey">
                                {quotationDetail.quotation.enquiry_reference
                                  ? `Enquiry ${quotationDetail.quotation.enquiry_reference} · `
                                  : ''}
                                Submitted{' '}
                                {formatAdminDateTime(
                                  quotationDetail.quotation.submitted_at ||
                                    quotationDetail.quotation.sent_at ||
                                    quotationDetail.quotation.created_at
                                )}
                                {quotationDetail.quotation.valid_until
                                  ? ` · Valid until ${formatAdminDate(
                                      quotationDetail.quotation.valid_until
                                    )}`
                                  : ''}
                              </p>
                              {quotationDetail.quotation.pdf_original_name && (
                                <p className="mt-1 font-mono text-[11px] text-gold-champagne">
                                  File:{' '}
                                  {quotationDetail.quotation.pdf_original_name}
                                  {quotationDetail.quotation.pdf_size_bytes
                                    ? ` (${formatBytes(
                                        quotationDetail.quotation.pdf_size_bytes
                                      )})`
                                    : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setShowClientPdfViewer((prev) => !prev)
                                }
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gold/70 bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>
                                  {showClientPdfViewer
                                    ? 'Hide PDF Viewer'
                                    : 'View PDF'}
                                </span>
                              </button>
                              <a
                                href={clientPortalService.getQuotationPdfUrl(
                                  quotationDetail.quotation.id,
                                  {
                                    version: quoteViewerVersion,
                                    disposition: 'attachment',
                                  }
                                )}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Download PDF (v{quoteViewerVersion})</span>
                              </a>
                            </div>
                          </div>

                          {quotationDetail.quotation.client_message && (
                            <div className="rounded-lg border border-gold/50 bg-obsidian p-4 text-xs">
                              <p className="font-semibold text-gold">
                                Message from Nexora Labs Creation
                              </p>
                              <p className="mt-1 whitespace-pre-wrap text-warm-white leading-relaxed">
                                {quotationDetail.quotation.client_message}
                              </p>
                            </div>
                          )}

                          {/* Inline PDF Viewer + Version Switcher */}
                          {showClientPdfViewer && (
                            <div className="space-y-2.5">
                              {quotationDetail.versions &&
                                quotationDetail.versions.length > 0 && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-warm-white">
                                      Viewing Version v{quoteViewerVersion}
                                      {quoteViewerVersion ===
                                      quotationDetail.quotation.current_version
                                        ? ' (Latest)'
                                        : ' (Archived)'}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {quotationDetail.versions.map((ver) => (
                                        <button
                                          key={ver.version_number}
                                          type="button"
                                          onClick={() =>
                                            setQuoteViewerVersion(
                                              ver.version_number
                                            )
                                          }
                                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold cursor-pointer ${
                                            quoteViewerVersion ===
                                            ver.version_number
                                              ? 'border-gold bg-gold text-obsidian'
                                              : 'border-border-grey bg-obsidian text-soft-grey hover:border-gold hover:text-warm-white'
                                          }`}
                                        >
                                          v{ver.version_number}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}

                              <PdfDocumentViewer
                                pdfUrl={clientPortalService.getQuotationPdfUrl(
                                  quotationDetail.quotation.id,
                                  {
                                    version: quoteViewerVersion,
                                    disposition: 'inline',
                                  }
                                )}
                                downloadUrl={clientPortalService.getQuotationPdfUrl(
                                  quotationDetail.quotation.id,
                                  {
                                    version: quoteViewerVersion,
                                    disposition: 'attachment',
                                  }
                                )}
                                fileName={
                                  quotationDetail.versions?.find(
                                    (v) =>
                                      v.version_number === quoteViewerVersion
                                  )?.pdf_original_name ||
                                  `${quotationDetail.quotation.quote_number}-v${quoteViewerVersion}.pdf`
                                }
                                title={`${quotationDetail.quotation.quote_number} v${quoteViewerVersion}`}
                              />
                            </div>
                          )}

                          {/* Client Decision Controls */}
                          {(quotationDetail.quotation.status === 'SENT' ||
                            quotationDetail.quotation.status === 'VIEWED' ||
                            quotationDetail.quotation.status ===
                              'REVISION_REQUESTED') && (
                            <div className="rounded-lg border border-gold/40 bg-obsidian p-4 space-y-3 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-warm-white">
                                    Quotation Decision
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-soft-grey">
                                    Approve this quotation to move forward,
                                    request adjustments, or decline.
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {(quotationDetail.quotation.status ===
                                    'SENT' ||
                                    quotationDetail.quotation.status ===
                                      'VIEWED') && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setQuoteDecisionAction('accept');
                                          setQuoteDecisionNote('');
                                        }}
                                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        <span>Accept Quotation</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setQuoteDecisionAction('revision');
                                          setQuoteDecisionNote('');
                                        }}
                                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gold/70 bg-charcoal px-3.5 py-1.5 font-semibold text-gold hover:bg-obsidian cursor-pointer"
                                      >
                                        <GitBranch className="h-3.5 w-3.5" />
                                        <span>Request Revision</span>
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuoteDecisionAction('reject');
                                      setQuoteDecisionNote('');
                                    }}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-400/40 bg-charcoal px-3 py-1.5 font-semibold text-red-200 hover:bg-red-950/60 cursor-pointer"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>Decline</span>
                                  </button>
                                </div>
                              </div>

                              {quoteDecisionAction !== 'none' && (
                                <form
                                  onSubmit={handleQuoteDecisionSubmit}
                                  className="space-y-3 border-t border-border-grey pt-3"
                                >
                                  <div>
                                    <label className="block font-semibold text-warm-white">
                                      {quoteDecisionAction === 'accept'
                                        ? 'Acceptance Confirmation Note (Optional)'
                                        : quoteDecisionAction === 'revision'
                                          ? 'Requested Changes * (min 5 characters)'
                                          : 'Reason for Declining * (min 3 characters)'}
                                    </label>
                                    <textarea
                                      rows={2}
                                      required={
                                        quoteDecisionAction !== 'accept'
                                      }
                                      minLength={
                                        quoteDecisionAction === 'revision'
                                          ? 5
                                          : quoteDecisionAction === 'reject'
                                            ? 3
                                            : undefined
                                      }
                                      value={quoteDecisionNote}
                                      onChange={(e) =>
                                        setQuoteDecisionNote(e.target.value)
                                      }
                                      placeholder={
                                        quoteDecisionAction === 'accept'
                                          ? 'Optional note or kickoff preference...'
                                          : quoteDecisionAction === 'revision'
                                            ? 'Specify scope, timeline, or pricing changes requested...'
                                            : 'Let us know why this proposal is declined...'
                                      }
                                      className={inputClass}
                                    />
                                  </div>
                                  <div className="flex flex-wrap justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setQuoteDecisionAction('none');
                                        setQuoteDecisionNote('');
                                      }}
                                      className="rounded-lg border border-border-grey px-3 py-1.5 font-semibold text-soft-grey hover:border-gold hover:text-warm-white cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={isSubmittingQuoteDecision}
                                      className={`rounded-lg px-4 py-1.5 font-semibold cursor-pointer disabled:opacity-60 ${
                                        quoteDecisionAction === 'reject'
                                          ? 'bg-red-700 text-white hover:bg-red-600'
                                          : 'bg-gold text-obsidian hover:bg-gold-champagne'
                                      }`}
                                    >
                                      {isSubmittingQuoteDecision
                                        ? 'Submitting...'
                                        : quoteDecisionAction === 'accept'
                                          ? 'Confirm Acceptance'
                                          : quoteDecisionAction === 'revision'
                                            ? 'Submit Revision Request'
                                            : 'Confirm Decline'}
                                    </button>
                                  </div>
                                </form>
                              )}
                            </div>
                          )}

                          {/* Scope & Deliverables */}
                          <div className="rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs text-soft-grey space-y-2">
                            <p className="font-semibold text-warm-white">
                              Scope Summary
                            </p>
                            <p className="whitespace-pre-wrap">
                              {quotationDetail.quotation.scope_summary}
                            </p>
                          </div>

                          {quotationDetail.items.length > 0 ? (
                            <div className="divide-y divide-border-grey rounded-lg border border-border-grey bg-obsidian text-xs">
                              {quotationDetail.items.map((item, idx) => (
                                <div
                                  key={`${item.name}-${idx}`}
                                  className="flex items-center justify-between gap-3 p-3"
                                >
                                  <div>
                                    <p className="font-semibold text-warm-white">
                                      {item.name}
                                    </p>
                                    <p className="text-[11px] text-soft-grey">
                                      Qty {item.quantity} ×{' '}
                                      {formatMoneyMinor(
                                        item.unit_price_minor,
                                        quotationDetail.quotation.currency
                                      )}
                                    </p>
                                  </div>
                                  <span className="font-mono font-semibold text-warm-white tabular-nums">
                                    {formatMoneyMinor(
                                      item.line_total_minor,
                                      quotationDetail.quotation.currency
                                    )}
                                  </span>
                                </div>
                              ))}
                              <div className="flex items-center justify-between bg-charcoal p-3 font-bold text-gold">
                                <span>Total</span>
                                <span className="font-mono tabular-nums">
                                  {formatMoneyMinor(
                                    quotationDetail.quotation
                                      .total_amount_minor,
                                    quotationDetail.quotation.currency
                                  )}
                                </span>
                              </div>
                            </div>
                          ) : (
                            quotationDetail.quotation.total_amount_minor > 0 && (
                              <div className="flex items-center justify-between rounded-lg border border-border-grey bg-charcoal p-3 text-xs font-bold text-gold">
                                <span>Quoted Total</span>
                                <span className="font-mono tabular-nums">
                                  {formatMoneyMinor(
                                    quotationDetail.quotation
                                      .total_amount_minor,
                                    quotationDetail.quotation.currency
                                  )}
                                </span>
                              </div>
                            )
                          )}

                          {/* Quotation Discussion Thread */}
                          <div className="rounded-lg border border-border-grey bg-obsidian p-4 space-y-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <MessageSquare className="h-4 w-4 text-gold" />
                                <p className="font-semibold text-warm-white">
                                  Quotation Discussion (
                                  {quotationDetail.messages?.length || 0})
                                </p>
                              </div>
                              <span className="text-[11px] text-soft-grey">
                                Ask questions or attach supporting PDFs (max 4
                                MB)
                              </span>
                            </div>

                            {!quotationDetail.messages ||
                            quotationDetail.messages.length === 0 ? (
                              <p className="rounded border border-border-grey/60 bg-charcoal/50 p-4 text-center text-soft-grey">
                                No questions posted on this quotation yet. Use
                                the form below to message Nexora Labs Creation.
                              </p>
                            ) : (
                              <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                                {quotationDetail.messages.map((msg) => {
                                  const isClient = msg.sender_type === 'client';
                                  return (
                                    <div
                                      key={msg.id}
                                      className={`flex flex-col ${
                                        isClient ? 'items-end' : 'items-start'
                                      }`}
                                    >
                                      <div
                                        className={`max-w-[90%] rounded-xl border px-4 py-3 text-xs ${
                                          isClient
                                            ? 'border-gold/50 bg-charcoal text-warm-white'
                                            : 'border-border-grey bg-graphite text-warm-white'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-4 text-[10px] text-soft-grey">
                                          <span className="font-semibold text-gold">
                                            {msg.sender_label}
                                          </span>
                                          <span className="font-mono tabular-nums">
                                            {formatAdminDateTime(msg.created_at)}
                                          </span>
                                        </div>
                                        {msg.body && (
                                          <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                                            {msg.body}
                                          </p>
                                        )}
                                        {msg.attachments.length > 0 && (
                                          <div className="mt-2.5 space-y-2 border-t border-border-grey/60 pt-2">
                                            {msg.attachments.map((att) => {
                                              const isPdf =
                                                att.mimeType ===
                                                  'application/pdf' ||
                                                att.originalName
                                                  .toLowerCase()
                                                  .endsWith('.pdf');
                                              const isPreviewing =
                                                previewQuoteAttId === att.id;
                                              return (
                                                <div
                                                  key={att.id}
                                                  className="space-y-2"
                                                >
                                                  <div className="flex flex-wrap items-center gap-2">
                                                    <a
                                                      href={att.downloadUrl}
                                                      className="inline-flex items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-2.5 py-1 text-[11px] font-medium text-gold hover:border-gold"
                                                    >
                                                      <Download className="h-3 w-3" />
                                                      <span>
                                                        {att.originalName}
                                                      </span>
                                                      <span className="font-mono text-[10px] text-soft-grey">
                                                        (
                                                        {formatBytes(
                                                          att.sizeBytes
                                                        )}
                                                        )
                                                      </span>
                                                    </a>
                                                    {isPdf && (
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setPreviewQuoteAttId(
                                                            isPreviewing
                                                              ? null
                                                              : att.id
                                                          )
                                                        }
                                                        className="inline-flex items-center gap-1 rounded-lg border border-gold/60 bg-obsidian px-2.5 py-1 text-[11px] font-semibold text-gold hover:bg-charcoal cursor-pointer"
                                                      >
                                                        <FileText className="h-3 w-3" />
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
                                                      downloadUrl={
                                                        att.downloadUrl
                                                      }
                                                      fileName={
                                                        att.originalName
                                                      }
                                                      maxHeightClass="max-h-[380px]"
                                                    />
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <form
                              onSubmit={handleSendQuoteDiscussion}
                              className="space-y-2 border-t border-border-grey pt-3"
                            >
                              {quoteDiscussionAttachment && (
                                <div className="flex items-center justify-between rounded-lg border border-gold/40 bg-charcoal px-3 py-1.5 text-xs">
                                  <span className="truncate text-gold-champagne">
                                    Attached:{' '}
                                    {quoteDiscussionAttachment.fileName} (
                                    {formatBytes(
                                      quoteDiscussionAttachment.sizeBytes
                                    )}
                                    )
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuoteDiscussionAttachment(null);
                                      if (quoteDiscussionFileRef.current)
                                        quoteDiscussionFileRef.current.value =
                                          '';
                                    }}
                                    className="text-soft-grey hover:text-warm-white cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                              <div className="flex items-end gap-2">
                                <input
                                  ref={quoteDiscussionFileRef}
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                                  onChange={(e) =>
                                    void handleQuoteDiscussionFileChange(
                                      e.target.files?.[0] ?? null
                                    )
                                  }
                                  className="hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    quoteDiscussionFileRef.current?.click()
                                  }
                                  title="Attach supporting PDF or file (max 4 MB)"
                                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-charcoal text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                                >
                                  <Paperclip className="h-4 w-4" />
                                </button>
                                <textarea
                                  rows={2}
                                  value={quoteDiscussionText}
                                  onChange={(e) =>
                                    setQuoteDiscussionText(e.target.value)
                                  }
                                  placeholder="Ask a question or leave feedback on this quotation..."
                                  className="flex-1 resize-none rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={
                                    isSendingQuoteDiscussion ||
                                    (!quoteDiscussionText.trim() &&
                                      !quoteDiscussionAttachment)
                                  }
                                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  <span>
                                    {isSendingQuoteDiscussion
                                      ? 'Sending...'
                                      : 'Send'}
                                  </span>
                                </button>
                              </div>
                            </form>
                          </div>

                          {/* Responses / Audit */}
                          {quotationDetail.responses.length > 0 && (
                            <div className="rounded-lg border border-border-grey bg-obsidian p-3.5 text-xs">
                              <p className="font-semibold text-warm-white">
                                Quotation Activity
                              </p>
                              <div className="mt-2 divide-y divide-border-grey/60">
                                {quotationDetail.responses.map((r, i) => (
                                  <div
                                    key={r.id ?? i}
                                    className="flex items-start justify-between gap-3 py-1.5 first:pt-0 last:pb-0"
                                  >
                                    <div>
                                      <span className="font-semibold text-gold">
                                        v{r.version_number} ·{' '}
                                        {formatStatusLabel(r.action)}
                                      </span>
                                      {r.message && (
                                        <p className="mt-0.5 text-soft-grey">
                                          {r.message}
                                        </p>
                                      )}
                                    </div>
                                    <span className="shrink-0 font-mono text-[10px] text-soft-grey tabular-nums">
                                      {formatAdminDateTime(r.created_at)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MESSAGES */}
            {activeSection === 'messages' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-xl font-bold text-warm-white">
                    Direct Messages
                  </h2>
                  <p className="mt-1 text-xs text-soft-grey">
                    Communicate directly with Nexora Labs Creation across your
                    enquiries and active projects.
                  </p>
                </div>

                {conversations.length === 0 ? (
                  <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
                    No active enquiry or project conversations yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-2 lg:col-span-4">
                      {conversations.map((c) => {
                        const threadType =
                          c.thread_type === 'enquiry' ? 'enquiry' : 'project';
                        const threadId =
                          c.thread_id || c.project_id || c.reference_code;
                        const isSelected =
                          selectedThread?.threadType === threadType &&
                          selectedThread?.threadId === threadId;
                        return (
                          <button
                            key={`${threadType}-${threadId}`}
                            type="button"
                            onClick={() =>
                              setSelectedThread({threadType, threadId})
                            }
                            className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-gold bg-graphite'
                                : 'border-border-grey bg-obsidian hover:border-gold/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded border border-border-grey bg-charcoal px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-soft-grey">
                                  {threadType === 'enquiry'
                                    ? 'Enquiry'
                                    : 'Project'}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                                  {c.reference_code || c.project_ref}
                                </span>
                              </div>
                              {c.unread_count > 0 && (
                                <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-obsidian">
                                  {c.unread_count} new
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate text-sm font-semibold text-warm-white">
                              {c.thread_title || c.project_title}
                            </p>
                            {c.last_message_preview && (
                              <p className="mt-1 truncate text-[11px] text-soft-grey">
                                {c.last_message_preview}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="lg:col-span-8">
                      <div className="flex h-[580px] flex-col rounded-xl border border-border-grey bg-graphite">
                        <div className="flex-1 space-y-3 overflow-y-auto bg-obsidian/50 p-5">
                          {messages.length === 0 ? (
                            <p className="py-12 text-center text-xs text-soft-grey">
                              No messages yet. Start the conversation below.
                            </p>
                          ) : (
                            messages.map((msg) => {
                              const isClient = msg.sender_type === 'client';
                              return (
                                <div
                                  key={msg.id}
                                  className={`flex flex-col ${
                                    isClient ? 'items-end' : 'items-start'
                                  }`}
                                >
                                  <div
                                    className={`max-w-[85%] rounded-xl border px-4 py-3 text-xs ${
                                      isClient
                                        ? 'border-gold/50 bg-charcoal text-warm-white'
                                        : 'border-border-grey bg-graphite text-warm-white'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-4 text-[10px] text-soft-grey">
                                      <span className="font-semibold text-gold">
                                        {msg.sender_label}
                                      </span>
                                      <span className="font-mono tabular-nums">
                                        {formatAdminDateTime(msg.created_at)}
                                      </span>
                                    </div>
                                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                                      {msg.body}
                                    </p>
                                    {msg.attachments.length > 0 && (
                                      <div className="mt-2.5 space-y-1.5 border-t border-border-grey/60 pt-2">
                                        {msg.attachments.map((att) => (
                                          <a
                                            key={att.id}
                                            href={att.downloadUrl}
                                            className="inline-flex items-center gap-2 rounded-lg border border-border-grey bg-obsidian px-2.5 py-1.5 text-[11px] font-medium text-gold hover:border-gold"
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                            <span>{att.originalName}</span>
                                            <span className="font-mono text-[10px] text-soft-grey">
                                              ({formatBytes(att.sizeBytes)})
                                            </span>
                                          </a>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>

                        <form
                          onSubmit={handleSendMessage}
                          className="space-y-2 border-t border-border-grey bg-obsidian p-4"
                        >
                          {pendingAttachment && (
                            <div className="flex items-center justify-between rounded-lg border border-gold/40 bg-charcoal px-3 py-1.5 text-xs">
                              <span className="truncate text-gold-champagne">
                                Attached: {pendingAttachment.fileName} (
                                {formatBytes(pendingAttachment.sizeBytes)})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingAttachment(null);
                                  if (fileInputRef.current)
                                    fileInputRef.current.value = '';
                                }}
                                className="text-soft-grey hover:text-warm-white cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                          <div className="flex items-end gap-2">
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                              onChange={(e) =>
                                void handleFileChange(
                                  e.target.files?.[0] ?? null
                                )
                              }
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              title="Attach file (max 4 MB)"
                              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-grey bg-charcoal text-soft-grey hover:border-gold hover:text-gold cursor-pointer"
                            >
                              <Paperclip className="h-4 w-4" />
                            </button>
                            <textarea
                              rows={2}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder="Write a message to Nexora Labs Creation..."
                              className="flex-1 resize-none rounded-lg border border-border-grey bg-charcoal px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={
                                isSendingMessage ||
                                (!replyText.trim() && !pendingAttachment)
                              }
                              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-gold px-4 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>
                                {isSendingMessage ? 'Sending...' : 'Send'}
                              </span>
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* NOTIFICATIONS */}
            {activeSection === 'notifications' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-warm-white">
                      Notifications
                    </h2>
                    <p className="mt-1 text-xs text-soft-grey">
                      Updates on project milestones, deliverables, deadlines,
                      and studio replies ({unreadNotifications} unread).
                    </p>
                  </div>
                  {unreadNotifications > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await clientPortalService.markAllNotificationsRead();
                        await loadNotifications();
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Mark All Read</span>
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
                    No notifications yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border-grey rounded-xl border border-border-grey bg-graphite">
                    {notifications.map((n) => {
                      const isUnread = n.is_read === 0;
                      return (
                        <div
                          key={n.id}
                          className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
                            isUnread ? 'bg-charcoal/80' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                                isUnread ? 'bg-gold' : 'bg-border-grey'
                              }`}
                            />
                            <div>
                              <p className="text-sm font-semibold text-warm-white">
                                {n.title}
                              </p>
                              <p className="mt-0.5 text-xs text-soft-grey">
                                {n.message}
                              </p>
                              <p className="mt-1 font-mono text-[11px] text-soft-grey/75 tabular-nums">
                                {formatAdminDateTime(n.created_at)}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {n.entity_type === 'quotation' && n.entity_id && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isUnread) {
                                    await clientPortalService.markNotificationRead(
                                      n.id
                                    );
                                  }
                                  setSelectedQuotationId(n.entity_id!);
                                  setActiveSection('quotations');
                                  await Promise.all([
                                    loadNotifications(),
                                    loadDashboard(),
                                  ]);
                                }}
                                className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                              >
                                Open Quotation
                              </button>
                            )}
                            {(n.entity_type === 'enquiry_message' ||
                              n.entity_type === 'enquiry') &&
                              n.entity_id && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (isUnread) {
                                      await clientPortalService.markNotificationRead(
                                        n.id
                                      );
                                    }
                                    setSelectedEnquiryRef(n.entity_id!);
                                    setActiveSection('enquiries');
                                    await loadDashboard();
                                  }}
                                  className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                                >
                                  Open Enquiry
                                </button>
                              )}
                            {n.entity_type === 'message' && n.entity_id && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isUnread) {
                                    await clientPortalService.markNotificationRead(
                                      n.id
                                    );
                                  }
                                  setSelectedThread({
                                    threadType: 'project',
                                    threadId: n.entity_id!,
                                  });
                                  setActiveSection('messages');
                                  await loadDashboard();
                                }}
                                className="rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-gold hover:border-gold cursor-pointer"
                              >
                                Open Messages
                              </button>
                            )}
                            {isUnread && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await clientPortalService.markNotificationRead(
                                    n.id
                                  );
                                  await Promise.all([
                                    loadNotifications(),
                                    loadDashboard(),
                                  ]);
                                }}
                                className="rounded-lg border border-border-grey px-3 py-1.5 text-xs font-semibold text-soft-grey hover:border-gold hover:text-warm-white cursor-pointer"
                              >
                                Mark Read
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ACCOUNT SETTINGS */}
            {activeSection === 'settings' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-xl font-bold text-warm-white">
                    Account Settings
                  </h2>
                  <p className="mt-1 text-xs text-soft-grey">
                    Manage your Client Portal profile and password security.
                  </p>
                </div>

                {settingsMsg && (
                  <div className="rounded-lg border border-gold/50 bg-obsidian p-3 text-xs text-gold-champagne">
                    {settingsMsg}
                  </div>
                )}
                {settingsError && (
                  <div className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100">
                    {settingsError}
                  </div>
                )}

                <form
                  onSubmit={handleSaveProfile}
                  className="space-y-4 rounded-xl border border-border-grey bg-graphite p-5"
                >
                  <h3 className="font-display text-base font-bold text-warm-white">
                    Profile Information
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-warm-white">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-warm-white">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-warm-white">
                        Company
                      </label>
                      <input
                        type="text"
                        value={profileCompany}
                        onChange={(e) => setProfileCompany(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                  >
                    Save Profile
                  </button>
                </form>

                <form
                  onSubmit={handleChangePassword}
                  className="space-y-4 rounded-xl border border-border-grey bg-graphite p-5"
                >
                  <h3 className="font-display text-base font-bold text-warm-white">
                    Change Password
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-warm-white">
                        Current Password
                      </label>
                      <PasswordInput
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-warm-white">
                        New Password (minimum 8 characters)
                      </label>
                      <PasswordInput
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg border border-gold bg-obsidian px-4 py-2 text-xs font-semibold text-gold hover:bg-charcoal cursor-pointer"
                  >
                    Update Password
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
