import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FolderPlus,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {
  adminWorkspaceService,
  formatMoneyMinor,
  MILESTONE_STATUSES,
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type AdminClientItem,
  type AdminProjectItem,
  type MilestoneStatus,
  type ProjectActivityItem,
  type ProjectDashboardStats,
  type ProjectMilestoneItem,
  type ProjectStatus,
  type ProjectTaskItem,
  type TaskPriority,
  type TaskStatus,
} from '../../services/adminWorkspaceService';
import {
  formatAdminDate,
  formatAdminDateTime,
  formatStatusLabel,
  getStatusAccentClass,
} from './adminFormat';

interface AdminProjectsViewProps {
  selectedProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onOpenClient: (clientId: string) => void;
  onOpenQuotation: (quotationId: string) => void;
  onOpenProjectMessages: (projectId: string) => void;
  defaultCurrency: 'INR' | 'USD' | 'EUR' | 'GBP';
}

export function AdminProjectsView({
  selectedProjectId,
  onSelectProject,
  onOpenClient,
  onOpenQuotation,
  onOpenProjectMessages,
  defaultCurrency,
}: AdminProjectsViewProps) {
  const [projects, setProjects] = useState<AdminProjectItem[]>([]);
  const [stats, setStats] = useState<ProjectDashboardStats | null>(null);
  const [upcomingMilestones, setUpcomingMilestones] = useState<
    Array<{
      id: string;
      project_id: string;
      title: string;
      due_date: string;
      status: MilestoneStatus;
      completion_percent: number;
      project_ref: string;
      project_title: string;
      client_name: string | null;
    }>
  >([]);
  const [approvedQuotes, setApprovedQuotes] = useState<
    Array<{
      id: string;
      quote_number: string;
      client_id: string | null;
      title: string;
      client_name: string;
      client_company: string | null;
      scope_summary: string;
      total_amount_minor: number;
      currency: 'INR' | 'USD' | 'EUR' | 'GBP';
      estimated_completion_date: string | null;
    }>
  >([]);
  const [clientsList, setClientsList] = useState<AdminClientItem[]>([]);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create project panel
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [sourceMode, setSourceMode] = useState<'quotation' | 'client'>('quotation');
  const [createQuotationId, setCreateQuotationId] = useState('');
  const [createClientId, setCreateClientId] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createScope, setCreateScope] = useState('');
  const [createRequirements, setCreateRequirements] = useState('');
  const [createTechnologies, setCreateTechnologies] = useState('');
  const [createStartDate, setCreateStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [createDeadline, setCreateDeadline] = useState('');
  const [createBudget, setCreateBudget] = useState('');
  const [createCurrency, setCreateCurrency] = useState<
    'INR' | 'USD' | 'EUR' | 'GBP'
  >(defaultCurrency);
  const [createStatus, setCreateStatus] = useState<ProjectStatus>('NEW_ENQUIRY');
  const [initialMilestoneTitle, setInitialMilestoneTitle] = useState('');
  const [initialMilestoneDue, setInitialMilestoneDue] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Selected project detail
  const [detailProject, setDetailProject] = useState<AdminProjectItem | null>(
    null
  );
  const [detailClient, setDetailClient] = useState<AdminClientItem | null>(null);
  const [detailQuotation, setDetailQuotation] = useState<{
    id: string;
    quote_number: string;
    title: string;
    status: string;
    total_amount_minor: number;
    currency: string;
    current_version: number;
  } | null>(null);
  const [milestones, setMilestones] = useState<ProjectMilestoneItem[]>([]);
  const [tasks, setTasks] = useState<ProjectTaskItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ProjectActivityItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Edit project metadata state
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editRequirements, setEditRequirements] = useState('');
  const [editTechnologies, setEditTechnologies] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editStatus, setEditStatus] = useState<ProjectStatus>('NEW_ENQUIRY');
  const [editStartDate, setEditStartDate] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editCompletedAt, setEditCompletedAt] = useState('');
  const [editDeliveryNotes, setEditDeliveryNotes] = useState('');
  const [editInternalNotes, setEditInternalNotes] = useState('');
  const [isSavingProject, setIsSavingProject] = useState(false);

  // New milestone form
  const [msTitle, setMsTitle] = useState('');
  const [msDescription, setMsDescription] = useState('');
  const [msStartDate, setMsStartDate] = useState('');
  const [msDueDate, setMsDueDate] = useState('');
  const [isAddingMs, setIsAddingMs] = useState(false);

  // New task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('MEDIUM');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskClientVisible, setTaskClientVisible] = useState(true);
  const [isAddingTask, setIsAddingTask] = useState(false);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [projRes, cliRes] = await Promise.all([
        adminWorkspaceService.listProjects({
          q: q.trim(),
          status: statusFilter,
          overdueOnly,
        }),
        adminWorkspaceService.listClients(),
      ]);
      setProjects(projRes.projects);
      setStats(projRes.stats);
      setUpcomingMilestones(projRes.upcomingMilestones);
      setApprovedQuotes(projRes.approvedQuotationsAvailable);
      setClientsList(cliRes.clients);

      if (
        projRes.approvedQuotationsAvailable.length > 0 &&
        !createQuotationId
      ) {
        setSourceMode('quotation');
      } else if (projRes.approvedQuotationsAvailable.length === 0) {
        setSourceMode('client');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load projects.');
    } finally {
      setIsLoading(false);
    }
  }, [q, statusFilter, overdueOnly, createQuotationId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setActionError(null);
    try {
      const res = await adminWorkspaceService.getProjectDetail(id);
      setDetailProject(res.project);
      setDetailClient(res.client);
      setDetailQuotation(res.quotation);
      setMilestones(res.milestones);
      setTasks(res.tasks);
      setActivityLogs(res.activityLogs);

      setEditTitle(res.project.title);
      setEditDescription(res.project.description || '');
      setEditRequirements(res.project.requirements || res.project.scope || '');
      setEditTechnologies(res.project.technologies || '');
      setEditBudget(
        res.project.budget_minor ? String(res.project.budget_minor / 100) : ''
      );
      setEditStatus(res.project.status);
      setEditStartDate(res.project.start_date || '');
      setEditDeadline(res.project.deadline || '');
      setEditCompletedAt(
        res.project.completed_at ? res.project.completed_at.slice(0, 10) : ''
      );
      setEditDeliveryNotes(res.project.delivery_notes || '');
      setEditInternalNotes(res.project.internal_notes || '');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to load project detail.'
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      void loadDetail(selectedProjectId);
    } else {
      setDetailProject(null);
    }
  }, [selectedProjectId, loadDetail]);

  const handleSelectQuotationForCreate = (quoteId: string) => {
    setCreateQuotationId(quoteId);
    const quote = approvedQuotes.find((item) => item.id === quoteId);
    if (quote) {
      setCreateClientId(quote.client_id || '');
      setCreateTitle(quote.title);
      setCreateScope(quote.scope_summary || '');
      setCreateBudget(String((quote.total_amount_minor || 0) / 100));
      setCreateCurrency(quote.currency);
      setCreateDeadline(quote.estimated_completion_date || '');
    }
  };

  const handleCreateProject = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isCreating) return;
    setActionError(null);
    setActionMessage(null);
    setIsCreating(true);
    try {
      const res = await adminWorkspaceService.createProject({
        quotationId:
          sourceMode === 'quotation' && createQuotationId
            ? createQuotationId
            : undefined,
        clientId: createClientId || undefined,
        title: createTitle.trim(),
        description: createDescription.trim() || undefined,
        scope: createScope.trim() || undefined,
        requirements: createRequirements.trim() || undefined,
        technologies: createTechnologies.trim() || undefined,
        startDate: createStartDate || undefined,
        deadline: createDeadline || undefined,
        budget: createBudget ? Number(createBudget) : undefined,
        currency: createCurrency,
        status: createStatus,
        initialMilestones: initialMilestoneTitle.trim()
          ? [
              {
                title: initialMilestoneTitle.trim(),
                dueDate: initialMilestoneDue || undefined,
              },
            ]
          : undefined,
      });

      setShowCreateForm(false);
      setCreateQuotationId('');
      setCreateTitle('');
      setCreateDescription('');
      setCreateScope('');
      setCreateRequirements('');
      setCreateTechnologies('');
      setCreateDeadline('');
      setCreateBudget('');
      setInitialMilestoneTitle('');
      setInitialMilestoneDue('');
      setActionMessage(`Project ${res.project.project_ref} created.`);
      await loadProjects();
      onSelectProject(res.project.id);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to create project.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveProject = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailProject || isSavingProject) return;
    setIsSavingProject(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await adminWorkspaceService.updateProject(detailProject.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        requirements: editRequirements.trim(),
        technologies: editTechnologies.trim(),
        budget: editBudget !== '' ? Number(editBudget) : undefined,
        status: editStatus,
        startDate: editStartDate || undefined,
        deadline: editDeadline || undefined,
        completedAt: editCompletedAt || undefined,
        deliveryNotes: editDeliveryNotes,
        internalNotes: editInternalNotes,
      });
      setActionMessage('Project details updated.');
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update project.'
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleAddMilestone = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailProject || isAddingMs || !msTitle.trim()) return;
    setIsAddingMs(true);
    setActionError(null);
    try {
      await adminWorkspaceService.createMilestone(detailProject.id, {
        title: msTitle.trim(),
        description: msDescription.trim() || undefined,
        startDate: msStartDate || undefined,
        dueDate: msDueDate || undefined,
      });
      setMsTitle('');
      setMsDescription('');
      setMsStartDate('');
      setMsDueDate('');
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to add milestone.'
      );
    } finally {
      setIsAddingMs(false);
    }
  };

  const handleUpdateMilestoneStatus = async (
    milestone: ProjectMilestoneItem,
    status: MilestoneStatus
  ) => {
    if (!detailProject) return;
    setActionError(null);
    try {
      await adminWorkspaceService.updateMilestone(
        detailProject.id,
        milestone.id,
        {
          status,
          completionPercent:
            status === 'COMPLETED'
              ? 100
              : status === 'IN_PROGRESS'
                ? Math.max(25, milestone.completion_percent || 25)
                : 0,
        }
      );
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update milestone.'
      );
    }
  };

  const handleDeleteMilestone = async (milestoneId: string) => {
    if (!detailProject) return;
    try {
      await adminWorkspaceService.deleteMilestone(detailProject.id, milestoneId);
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remove milestone.'
      );
    }
  };

  const handleAddTask = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailProject || isAddingTask || !taskTitle.trim()) return;
    setIsAddingTask(true);
    setActionError(null);
    try {
      await adminWorkspaceService.createTask(detailProject.id, {
        title: taskTitle.trim(),
        description: taskDesc.trim() || undefined,
        priority: taskPriority,
        assignedTo: taskAssignee.trim() || undefined,
        dueDate: taskDueDate || undefined,
        isClientVisible: taskClientVisible,
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskPriority('MEDIUM');
      setTaskAssignee('');
      setTaskDueDate('');
      setTaskClientVisible(true);
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to add task.');
    } finally {
      setIsAddingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (
    task: ProjectTaskItem,
    status: TaskStatus
  ) => {
    if (!detailProject) return;
    try {
      await adminWorkspaceService.updateTask(detailProject.id, task.id, {
        status,
      });
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update task.'
      );
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!detailProject) return;
    try {
      await adminWorkspaceService.deleteTask(detailProject.id, taskId);
      await Promise.all([loadProjects(), loadDetail(detailProject.id)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remove task.'
      );
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-warm-white">
            Project Management
          </h2>
          <p className="mt-1 text-xs text-soft-grey">
            Manage delivery projects from approved quotations or client profiles,
            track milestones, tasks, deadlines, and client-portal visibility.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadProjects()}
            disabled={isLoading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((prev) => !prev);
              setActionError(null);
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-4 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showCreateForm ? 'Close Form' : 'New Project'}</span>
          </button>
        </div>
      </div>

      {/* Live Project Dashboard Metrics */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-border-grey bg-graphite p-3.5">
            <p className="text-[11px] text-soft-grey">Total Projects</p>
            <p className="mt-1 font-mono text-xl font-bold text-warm-white tabular-nums">
              {stats.totalProjects}
            </p>
          </div>
          <div className="rounded-xl border border-sky-400/40 bg-graphite p-3.5">
            <p className="text-[11px] text-sky-200">Active</p>
            <p className="mt-1 font-mono text-xl font-bold text-sky-100 tabular-nums">
              {stats.activeProjects}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-400/40 bg-graphite p-3.5">
            <p className="text-[11px] text-emerald-200">Completed</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-100 tabular-nums">
              {stats.completedProjects}
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/40 bg-graphite p-3.5">
            <p className="text-[11px] text-amber-200">On Hold</p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-100 tabular-nums">
              {stats.onHoldProjects}
            </p>
          </div>
          <div className="rounded-xl border border-red-400/40 bg-graphite p-3.5">
            <p className="text-[11px] text-red-200">Overdue</p>
            <p className="mt-1 font-mono text-xl font-bold text-red-100 tabular-nums">
              {stats.overdueProjects}
            </p>
          </div>
          <div className="rounded-xl border border-gold/40 bg-graphite p-3.5">
            <p className="text-[11px] text-gold">Overall Completion</p>
            <p className="mt-1 font-mono text-xl font-bold text-gold-champagne tabular-nums">
              {stats.overallCompletionPercent}%
            </p>
          </div>
        </div>
      )}

      {/* Create Project Panel */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateProject}
          className="space-y-4 rounded-xl border border-gold/50 bg-graphite p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-grey pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-warm-white">
                Initialize New Project
              </h3>
              <p className="text-xs text-soft-grey">
                Create from an approved quotation or assign directly to an
                existing client.
              </p>
            </div>
            <div className="flex rounded-lg border border-border-grey bg-obsidian p-1 text-xs">
              <button
                type="button"
                onClick={() => setSourceMode('quotation')}
                className={`rounded-md px-3 py-1 font-semibold cursor-pointer ${
                  sourceMode === 'quotation'
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                From Approved Quotation ({approvedQuotes.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('client')}
                className={`rounded-md px-3 py-1 font-semibold cursor-pointer ${
                  sourceMode === 'client'
                    ? 'bg-gold text-obsidian'
                    : 'text-soft-grey hover:text-warm-white'
                }`}
              >
                Direct Client Project
              </button>
            </div>
          </div>

          {actionError && (
            <div className="rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-100">
              {actionError}
            </div>
          )}

          {sourceMode === 'quotation' ? (
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Select Approved Quotation
              </label>
              {approvedQuotes.length === 0 ? (
                <p className="mt-1.5 rounded-lg border border-border-grey bg-obsidian p-3 text-xs text-soft-grey">
                  No unconverted approved quotations available right now. Switch
                  to "Direct Client Project" or approve a quotation first.
                </p>
              ) : (
                <select
                  required
                  value={createQuotationId}
                  onChange={(e) => handleSelectQuotationForCreate(e.target.value)}
                  className={inputClass}
                >
                  <option value="">-- Choose an approved quotation --</option>
                  {approvedQuotes.map((qItem) => (
                    <option key={qItem.id} value={qItem.id}>
                      {qItem.quote_number} · {qItem.client_name} · {qItem.title} (
                      {formatMoneyMinor(
                        qItem.total_amount_minor,
                        qItem.currency
                      )}
                      )
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Select Client
              </label>
              <select
                required
                value={createClientId}
                onChange={(e) => setCreateClientId(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Choose an existing client --</option>
                {clientsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.email})
                    {c.company ? ` — ${c.company}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-warm-white">
                Project Title
              </label>
              <input
                type="text"
                required
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Enterprise SaaS Web Application"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Initial Status
              </label>
              <select
                value={createStatus}
                onChange={(e) =>
                  setCreateStatus(e.target.value as ProjectStatus)
                }
                className={inputClass}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Budget
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={createBudget}
                  onChange={(e) => setCreateBudget(e.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-warm-white">
                  Currency
                </label>
                <select
                  value={createCurrency}
                  onChange={(e) =>
                    setCreateCurrency(
                      e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP'
                    )
                  }
                  className={inputClass}
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Start Date
              </label>
              <input
                type="date"
                value={createStartDate}
                onChange={(e) => setCreateStartDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Expected Completion Date
              </label>
              <input
                type="date"
                value={createDeadline}
                onChange={(e) => setCreateDeadline(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Project Description
              </label>
              <textarea
                rows={2}
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="High-level summary and goals..."
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Requirements & Deliverables
              </label>
              <textarea
                rows={2}
                value={createRequirements}
                onChange={(e) => setCreateRequirements(e.target.value)}
                placeholder="Key functional requirements and acceptance criteria..."
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Technologies (Comma-Separated)
              </label>
              <input
                type="text"
                value={createTechnologies}
                onChange={(e) => setCreateTechnologies(e.target.value)}
                placeholder="React, TypeScript, Node.js, PostgreSQL"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Technical Scope Summary
              </label>
              <input
                type="text"
                value={createScope}
                onChange={(e) => setCreateScope(e.target.value)}
                placeholder="Architecture & deployment scope..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border-grey bg-obsidian p-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-warm-white">
                Optional First Milestone Title
              </label>
              <input
                type="text"
                value={initialMilestoneTitle}
                onChange={(e) => setInitialMilestoneTitle(e.target.value)}
                placeholder="Phase 1: Discovery & Architecture Blueprint"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-warm-white">
                Milestone Deadline
              </label>
              <input
                type="date"
                value={initialMilestoneDue}
                onChange={(e) => setInitialMilestoneDue(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-lg border border-border-grey bg-obsidian px-4 py-2 text-xs font-semibold text-soft-grey hover:text-warm-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-lg bg-gold px-5 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
            >
              {isCreating ? 'Creating Project...' : 'Create Project'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-soft-grey"
            aria-hidden="true"
          />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by ref (NLC-PRJ...), title, client, or quote number..."
            className="w-full rounded-lg border border-border-grey bg-obsidian py-2 pr-3 pl-8 text-xs text-warm-white placeholder:text-soft-grey/60 focus:border-gold focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter projects by status"
          className="rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatStatusLabel(s)}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white cursor-pointer">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="accent-gold"
          />
          <span>Overdue Only</span>
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-950/60 p-4 text-xs text-red-100">
          {error}
        </div>
      )}

      {/* Master-Detail Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List + Upcoming Milestones */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-border-grey bg-graphite">
            <div className="border-b border-border-grey px-4 py-3 text-xs font-semibold text-warm-white">
              Projects ({projects.length})
            </div>
            {isLoading && projects.length === 0 ? (
              <p className="p-6 text-xs text-soft-grey">Loading projects...</p>
            ) : projects.length === 0 ? (
              <div className="p-6 text-center text-xs text-soft-grey">
                {q || statusFilter !== 'ALL' || overdueOnly
                  ? 'No projects match the current filter.'
                  : 'No projects yet.'}
              </div>
            ) : (
              <div className="max-h-[580px] divide-y divide-border-grey overflow-y-auto">
                {projects.map((p) => {
                  const isSelected = selectedProjectId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProject(p.id)}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-charcoal ring-1 ring-inset ring-gold/60'
                          : 'hover:bg-obsidian/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-[11px] font-semibold text-gold tabular-nums">
                            {p.project_ref}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-warm-white">
                            {p.title}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                            p.status
                          )}`}
                        >
                          {formatStatusLabel(p.status)}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-soft-grey">
                        {p.client_name || 'Client'}
                        {p.quote_number ? ` · ${p.quote_number}` : ''}
                        {p.budget_minor > 0
                          ? ` · ${formatMoneyMinor(p.budget_minor, p.currency)}`
                          : ''}
                      </p>

                      {p.technologies && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.technologies
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean)
                            .slice(0, 4)
                            .map((tech) => (
                              <span
                                key={tech}
                                className="rounded border border-border-grey bg-obsidian px-1.5 py-0.5 font-mono text-[9px] text-soft-grey"
                              >
                                {tech}
                              </span>
                            ))}
                        </div>
                      )}

                      {/* Progress bar */}
                      <div className="mt-2.5">
                        <div className="flex items-center justify-between text-[11px] text-soft-grey">
                          <span>Progress</span>
                          <span className="font-mono font-semibold text-warm-white tabular-nums">
                            {p.progress_percent}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-obsidian">
                          <div
                            className="h-full bg-gold transition-all"
                            style={{width: `${p.progress_percent}%`}}
                          />
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-soft-grey tabular-nums">
                        <span>
                          Milestones {p.completed_milestones ?? 0}/
                          {p.milestone_count ?? 0} · Tasks {p.completed_tasks ?? 0}
                          /{p.task_count ?? 0}
                        </span>
                        {(p.overdue_tasks ?? 0) > 0 && (
                          <span className="text-red-300">
                            {p.overdue_tasks} overdue
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {upcomingMilestones.length > 0 && (
            <div className="rounded-xl border border-border-grey bg-graphite p-4">
              <div className="flex items-center gap-2">
                <CalendarClock
                  className="h-4 w-4 text-gold"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-semibold text-warm-white">
                  Upcoming Milestones ({upcomingMilestones.length})
                </h3>
              </div>
              <div className="mt-3 space-y-2">
                {upcomingMilestones.slice(0, 5).map((ms) => (
                  <button
                    key={ms.id}
                    type="button"
                    onClick={() => onSelectProject(ms.project_id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-left text-xs hover:border-gold cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-warm-white">
                        {ms.title}
                      </p>
                      <p className="truncate text-[11px] text-soft-grey">
                        {ms.project_ref} · {ms.client_name}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-gold tabular-nums">
                      {formatAdminDate(ms.due_date)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7">
          {!selectedProjectId ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-center text-sm text-soft-grey">
              Select a project to view details, milestones, and tasks.
            </div>
          ) : detailLoading && !detailProject ? (
            <div className="rounded-xl border border-border-grey bg-graphite p-8 text-xs text-soft-grey">
              Loading project workspace...
            </div>
          ) : detailProject ? (
            <div className="space-y-6 rounded-xl border border-border-grey bg-graphite p-5 sm:p-6">
              {/* Project Header & Quick Links */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-grey pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-gold tabular-nums">
                      {detailProject.project_ref}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                        detailProject.status
                      )}`}
                    >
                      {formatStatusLabel(detailProject.status)}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-warm-white">
                    {detailProject.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-soft-grey">
                    {detailClient && (
                      <button
                        type="button"
                        onClick={() => onOpenClient(detailClient.id)}
                        className="text-gold hover:underline cursor-pointer"
                      >
                        Client: {detailClient.full_name}
                      </button>
                    )}
                    {detailQuotation && (
                      <button
                        type="button"
                        onClick={() => onOpenQuotation(detailQuotation.id)}
                        className="text-gold hover:underline cursor-pointer"
                      >
                        Quote: {detailQuotation.quote_number}
                      </button>
                    )}
                    <span className="font-mono text-warm-white tabular-nums">
                      Budget:{' '}
                      {formatMoneyMinor(
                        detailProject.budget_minor,
                        detailProject.currency
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProjectMessages(detailProject.id)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gold bg-obsidian px-3.5 py-1.5 text-xs font-semibold text-gold hover:bg-charcoal cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Messages</span>
                  </button>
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

              {/* Project Status & Metadata Form */}
              <form
                onSubmit={handleSaveProject}
                className="space-y-3 rounded-lg border border-border-grey bg-obsidian p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-warm-white">
                    Project Status & Timeline
                  </p>
                  <span className="font-mono text-xs font-bold text-gold tabular-nums">
                    {detailProject.progress_percent}% Complete
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Project Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Project Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as ProjectStatus)
                      }
                      className={inputClass}
                    >
                      {!PROJECT_STATUSES.includes(
                        editStatus as (typeof PROJECT_STATUSES)[number]
                      ) && (
                        <option value={editStatus}>
                          {formatStatusLabel(editStatus)}
                        </option>
                      )}
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {formatStatusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Agreed Price ({detailProject.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editBudget}
                      onChange={(e) => setEditBudget(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Technologies (Comma-Separated)
                    </label>
                    <input
                      type="text"
                      value={editTechnologies}
                      onChange={(e) => setEditTechnologies(e.target.value)}
                      placeholder="React, TypeScript, Node.js, SQLite"
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                    <div>
                      <label className="block text-[11px] text-soft-grey">
                        Start Date
                      </label>
                      <input
                        type="date"
                        value={editStartDate}
                        onChange={(e) => setEditStartDate(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-soft-grey">
                        Delivery Deadline
                      </label>
                      <input
                        type="date"
                        value={editDeadline}
                        onChange={(e) => setEditDeadline(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-soft-grey">
                        Completion Date
                      </label>
                      <input
                        type="date"
                        value={editCompletedAt}
                        onChange={(e) => setEditCompletedAt(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-soft-grey">
                      Project Description
                    </label>
                    <textarea
                      rows={2}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Project overview..."
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-soft-grey">
                      Requirements
                    </label>
                    <textarea
                      rows={2}
                      value={editRequirements}
                      onChange={(e) => setEditRequirements(e.target.value)}
                      placeholder="Detailed client requirements..."
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Client-Visible Delivery Notes
                    </label>
                    <textarea
                      rows={2}
                      value={editDeliveryNotes}
                      onChange={(e) => setEditDeliveryNotes(e.target.value)}
                      placeholder="Visible to client in Client Portal..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-soft-grey">
                      Internal Studio Notes (Admin Only)
                    </label>
                    <textarea
                      rows={2}
                      value={editInternalNotes}
                      onChange={(e) => setEditInternalNotes(e.target.value)}
                      placeholder="Hidden from Client Portal..."
                      className={inputClass}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingProject}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSavingProject ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </form>

              {/* Milestones Section */}
              <div className="space-y-3 rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Project Milestones ({milestones.length})
                </p>

                {milestones.length === 0 ? (
                  <p className="text-xs text-soft-grey">
                    No milestones yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {milestones.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-lg border border-border-grey bg-charcoal p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-warm-white">
                              {m.title}
                            </p>
                            {m.description && (
                              <p className="mt-0.5 text-[11px] text-soft-grey">
                                {m.description}
                              </p>
                            )}
                            <p className="mt-1 font-mono text-[10px] text-soft-grey tabular-nums">
                              {m.start_date
                                ? `Start: ${formatAdminDate(m.start_date)} · `
                                : ''}
                              Deadline: {formatAdminDate(m.due_date)} ·{' '}
                              {m.completion_percent}%
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={m.status}
                              onChange={(e) =>
                                void handleUpdateMilestoneStatus(
                                  m,
                                  e.target.value as MilestoneStatus
                                )
                              }
                              aria-label={`Milestone status for ${m.title}`}
                              className="rounded border border-border-grey bg-obsidian px-2 py-1 font-mono text-[11px] text-warm-white focus:border-gold focus:outline-none"
                            >
                              {MILESTONE_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {formatStatusLabel(s)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMilestone(m.id)}
                              aria-label={`Delete milestone ${m.title}`}
                              className="rounded border border-border-grey p-1 text-soft-grey hover:border-red-400/60 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddMilestone}
                  className="grid grid-cols-1 gap-2 border-t border-border-grey pt-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    placeholder="New milestone title..."
                    className="rounded-lg border border-border-grey bg-charcoal px-3 py-1.5 text-xs text-warm-white sm:col-span-5"
                  />
                  <input
                    type="date"
                    value={msStartDate}
                    onChange={(e) => setMsStartDate(e.target.value)}
                    title="Start Date"
                    className="rounded-lg border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white sm:col-span-2"
                  />
                  <input
                    type="date"
                    value={msDueDate}
                    onChange={(e) => setMsDueDate(e.target.value)}
                    title="Deadline"
                    className="rounded-lg border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white sm:col-span-3"
                  />
                  <button
                    type="submit"
                    disabled={isAddingMs}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-gold px-3 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 sm:col-span-2 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                  <input
                    type="text"
                    value={msDescription}
                    onChange={(e) => setMsDescription(e.target.value)}
                    placeholder="Optional milestone deliverables description..."
                    className="rounded-lg border border-border-grey bg-charcoal px-3 py-1.5 text-xs text-warm-white sm:col-span-12"
                  />
                </form>
              </div>

              {/* Tasks Section */}
              <div className="space-y-3 rounded-lg border border-border-grey bg-obsidian p-4">
                <p className="text-xs font-semibold text-warm-white">
                  Project Tasks ({tasks.length})
                </p>

                {tasks.length === 0 ? (
                  <p className="text-xs text-soft-grey">
                    No tasks yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((t) => (
                      <div
                        key={t.id}
                        className={`rounded-lg border p-3 ${
                          t.is_overdue
                            ? 'border-red-400/50 bg-red-950/20'
                            : 'border-border-grey bg-charcoal'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-xs font-semibold text-warm-white">
                                {t.title}
                              </p>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                                  t.priority
                                )}`}
                              >
                                {t.priority}
                              </span>
                              {t.is_overdue && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-red-300">
                                  <AlertTriangle className="h-3 w-3" />
                                  OVERDUE
                                </span>
                              )}
                              {t.is_client_visible === 0 && (
                                <span className="rounded border border-border-grey px-1.5 py-0.5 font-mono text-[10px] text-soft-grey">
                                  INTERNAL
                                </span>
                              )}
                            </div>
                            {t.description && (
                              <p className="mt-0.5 text-[11px] text-soft-grey">
                                {t.description}
                              </p>
                            )}
                            <p className="mt-1 font-mono text-[10px] text-soft-grey tabular-nums">
                              {t.assigned_to ? `Assigned: ${t.assigned_to} · ` : ''}
                              Due: {formatAdminDate(t.due_date)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={t.status}
                              onChange={(e) =>
                                void handleUpdateTaskStatus(
                                  t,
                                  e.target.value as TaskStatus
                                )
                              }
                              aria-label={`Task status for ${t.title}`}
                              className="rounded border border-border-grey bg-obsidian px-2 py-1 font-mono text-[11px] text-warm-white focus:border-gold focus:outline-none"
                            >
                              {TASK_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {formatStatusLabel(s)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(t.id)}
                              aria-label={`Delete task ${t.title}`}
                              className="rounded border border-border-grey p-1 text-soft-grey hover:border-red-400/60 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddTask}
                  className="grid grid-cols-1 gap-2 border-t border-border-grey pt-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="New task title..."
                    className="rounded-lg border border-border-grey bg-charcoal px-3 py-1.5 text-xs text-warm-white sm:col-span-5"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) =>
                      setTaskPriority(e.target.value as TaskPriority)
                    }
                    className="rounded-lg border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white sm:col-span-2"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    placeholder="Assignee"
                    className="rounded-lg border border-border-grey bg-charcoal px-2.5 py-1.5 text-xs text-warm-white sm:col-span-3"
                  />
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="rounded-lg border border-border-grey bg-charcoal px-2 py-1.5 text-xs text-warm-white sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    placeholder="Task details..."
                    className="rounded-lg border border-border-grey bg-charcoal px-3 py-1.5 text-xs text-warm-white sm:col-span-6"
                  />
                  <label className="inline-flex items-center gap-2 px-1 text-xs text-soft-grey sm:col-span-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taskClientVisible}
                      onChange={(e) => setTaskClientVisible(e.target.checked)}
                      className="accent-gold"
                    />
                    <span>Visible in Client Portal</span>
                  </label>
                  <button
                    type="submit"
                    disabled={isAddingTask}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-gold px-3 py-1.5 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 sm:col-span-2 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Task</span>
                  </button>
                </form>
              </div>

              {/* Activity History */}
              <div className="rounded-lg border border-border-grey bg-obsidian p-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 text-gold"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-warm-white">
                    Activity History ({activityLogs.length})
                  </p>
                </div>
                {activityLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-soft-grey">
                    No activity yet.
                  </p>
                ) : (
                  <div className="mt-3 max-h-56 divide-y divide-border-grey/70 overflow-y-auto">
                    {activityLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="text-warm-white">{log.summary}</p>
                          <p className="text-[11px] text-soft-grey">
                            {log.actor_label || log.actor_type}
                            {log.is_client_visible === 0 ? ' · Internal' : ''}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-soft-grey tabular-nums">
                          {formatAdminDateTime(log.created_at)}
                        </span>
                      </div>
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
