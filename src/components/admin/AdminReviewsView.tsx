import React, {useCallback, useEffect, useState} from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import {
  adminWorkspaceService,
  REVIEW_PUBLICATION_STATUSES,
  type AdminClientItem,
  type AdminProjectItem,
  type ClientReviewItem,
  type ReviewPublicationStatus,
} from '../../services/adminWorkspaceService';
import {formatAdminDate, getStatusAccentClass} from './adminFormat';

function renderStars(rating: number) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`h-3.5 w-3.5 ${
            star <= rating
              ? 'fill-gold text-gold'
              : 'text-border-grey'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export const AdminReviewsView: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [reviews, setReviews] = useState<ClientReviewItem[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    published: 0,
    draft: 0,
    archived: 0,
    withPermission: 0,
    averageRating: 0,
  });
  const [clients, setClients] = useState<AdminClientItem[]>([]);
  const [projects, setProjects] = useState<AdminProjectItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Create form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [clientName, setClientName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [rating, setRating] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [reviewDate, setReviewDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [permissionToPublish, setPermissionToPublish] = useState(false);
  const [publicationStatus, setPublicationStatus] =
    useState<ReviewPublicationStatus>('DRAFT');
  const [isSaving, setIsSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editClientName, setEditClientName] = useState('');
  const [editProjectName, setEditProjectName] = useState('');
  const [editRating, setEditRating] = useState(5);
  const [editFeedbackText, setEditFeedbackText] = useState('');
  const [editReviewDate, setEditReviewDate] = useState('');
  const [editPermission, setEditPermission] = useState(false);
  const [editStatus, setEditStatus] =
    useState<ReviewPublicationStatus>('DRAFT');

  const loadData = useCallback(async (filter: string) => {
    setIsLoading(true);
    setError('');
    try {
      const [revRes, cliRes, prjRes] = await Promise.all([
        adminWorkspaceService.listReviews(filter),
        adminWorkspaceService.listClients(),
        adminWorkspaceService.listProjects({}),
      ]);
      setReviews(revRes.reviews);
      setStats(revRes.stats);
      setClients(cliRes.clients);
      setProjects(prjRes.projects);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load client reviews.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(statusFilter);
  }, [statusFilter, loadData]);

  const handleProjectPick = (pickedProjectId: string) => {
    setProjectId(pickedProjectId);
    const prj = projects.find((p) => p.id === pickedProjectId);
    if (prj) {
      setProjectName(prj.title);
      if (prj.client_id) setClientId(prj.client_id);
      if (prj.client_name) setClientName(prj.client_name);
    }
  };

  const handleClientPick = (pickedClientId: string) => {
    setClientId(pickedClientId);
    const cli = clients.find((c) => c.id === pickedClientId);
    if (cli) {
      setClientName(cli.full_name);
    }
  };

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');

    if (publicationStatus === 'PUBLISHED' && !permissionToPublish) {
      setError(
        'A review cannot be published without explicit client permission to publish.'
      );
      return;
    }

    setIsSaving(true);
    try {
      await adminWorkspaceService.createReview({
        clientId: clientId || null,
        projectId: projectId || null,
        clientName,
        projectName,
        rating,
        feedbackText,
        reviewDate,
        permissionToPublish,
        publicationStatus: permissionToPublish ? publicationStatus : 'DRAFT',
      });
      setFeedback('Client review saved.');
      setShowCreateForm(false);
      setClientId('');
      setProjectId('');
      setClientName('');
      setProjectName('');
      setRating(5);
      setFeedbackText('');
      setPermissionToPublish(false);
      setPublicationStatus('DRAFT');
      await loadData(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create review.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (rev: ClientReviewItem) => {
    setEditingId(rev.id);
    setEditClientName(rev.client_name);
    setEditProjectName(rev.project_name);
    setEditRating(rev.rating);
    setEditFeedbackText(rev.feedback_text);
    setEditReviewDate(rev.review_date);
    setEditPermission(rev.permission_to_publish === 1);
    setEditStatus(rev.publication_status);
  };

  const handleSaveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (editStatus === 'PUBLISHED' && !editPermission) {
      setError(
        'Cannot publish a review until client permission to publish is confirmed.'
      );
      return;
    }

    setIsSaving(true);
    try {
      await adminWorkspaceService.updateReview(id, {
        clientName: editClientName,
        projectName: editProjectName,
        rating: editRating,
        feedbackText: editFeedbackText,
        reviewDate: editReviewDate,
        permissionToPublish: editPermission,
        publicationStatus: editStatus,
      });
      setFeedback('Client review updated.');
      setEditingId(null);
      await loadData(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update client review.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickPublishToggle = async (rev: ClientReviewItem) => {
    setError('');
    setFeedback('');
    const nextStatus: ReviewPublicationStatus =
      rev.publication_status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';

    if (nextStatus === 'PUBLISHED' && rev.permission_to_publish !== 1) {
      setError(
        'Enable client permission to publish before publishing this testimonial.'
      );
      return;
    }

    try {
      await adminWorkspaceService.updateReview(rev.id, {
        publicationStatus: nextStatus,
      });
      setFeedback(
        nextStatus === 'PUBLISHED'
          ? 'Testimonial published.'
          : 'Testimonial moved to draft.'
      );
      await loadData(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update publish status.'
      );
    }
  };

  const handleDeleteReview = async (id: string) => {
    setError('');
    setFeedback('');
    try {
      await adminWorkspaceService.deleteReview(id);
      setFeedback('Review deleted.');
      await loadData(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete review.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-border-grey bg-charcoal p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-gold" aria-hidden="true" />
            <h2 className="text-base font-bold text-warm-white">
              Client Reviews & Testimonials
            </h2>
          </div>
          <p className="mt-1 text-xs text-soft-grey">
            Collect authentic client feedback, verify rating and permission,
            and manage approved portfolio testimonials.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData(statusFilter)}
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
            <span>{showCreateForm ? 'Close Form' : 'Add Client Review'}</span>
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
            Total Reviews
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-400/40 bg-charcoal p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-200">
            Published Testimonials
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-200 tabular-nums">
            {stats.published}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
            With Publish Permission
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-gold-champagne tabular-nums">
            {stats.withPermission}
          </p>
        </div>
        <div className="rounded-xl border border-border-grey bg-charcoal p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
            Average Rating
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-warm-white tabular-nums">
            {stats.averageRating.toFixed(1)} / 5
          </p>
        </div>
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

      {/* Create Review Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateReview}
          className="space-y-4 rounded-xl border border-gold/40 bg-charcoal p-5"
        >
          <h3 className="text-sm font-semibold text-warm-white">
            Record Client Review / Testimonial
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Link Project (Optional)
              </label>
              <select
                value={projectId}
                onChange={(e) => handleProjectPick(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              >
                <option value="">— Select project —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_ref} — {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Link Client (Optional)
              </label>
              <select
                value={clientId}
                onChange={(e) => handleClientPick(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              >
                <option value="">— Select client —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Client Name *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client full name"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Project Name *
              </label>
              <input
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Project name"
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Rating (1–5) *
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="rounded border border-border-grey bg-obsidian p-1.5 hover:border-gold cursor-pointer"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`h-4 w-4 ${
                        star <= rating
                          ? 'fill-gold text-gold'
                          : 'text-soft-grey'
                      }`}
                    />
                  </button>
                ))}
                <span className="font-mono text-xs text-warm-white">
                  {rating}/5
                </span>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Review Date
              </label>
              <input
                type="date"
                value={reviewDate}
                onChange={(e) => setReviewDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Written Feedback *
              </label>
              <textarea
                rows={4}
                required
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Enter exact feedback received from the client..."
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5 rounded-lg border border-border-grey bg-obsidian px-3 py-2.5">
              <input
                id="new-review-permission"
                type="checkbox"
                checked={permissionToPublish}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPermissionToPublish(checked);
                  if (!checked && publicationStatus === 'PUBLISHED') {
                    setPublicationStatus('DRAFT');
                  }
                }}
                className="accent-gold"
              />
              <label
                htmlFor="new-review-permission"
                className="text-xs text-warm-white cursor-pointer"
              >
                Client gave explicit permission to publish testimonial
              </label>
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-soft-grey">
                Publication Status
              </label>
              <select
                value={publicationStatus}
                onChange={(e) =>
                  setPublicationStatus(e.target.value as ReviewPublicationStatus)
                }
                className="mt-1 w-full rounded-lg border border-border-grey bg-obsidian px-3 py-2 text-xs text-warm-white focus:border-gold focus:outline-none"
              >
                {REVIEW_PUBLICATION_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={st === 'PUBLISHED' && !permissionToPublish}
                  >
                    {st}
                    {st === 'PUBLISHED' && !permissionToPublish
                      ? ' (Requires permission)'
                      : ''}
                  </option>
                ))}
              </select>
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
              disabled={isSaving}
              className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-obsidian hover:bg-gold-champagne disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Save Review'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {['ALL', ...REVIEW_PUBLICATION_STATUSES].map((st) => (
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
            {st}
          </button>
        ))}
      </div>

      {/* Reviews List */}
      {reviews.length === 0 ? (
        <div className="rounded-xl border border-border-grey bg-charcoal p-6 text-center text-xs text-soft-grey">
          No client reviews recorded under this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="rounded-xl border border-border-grey bg-charcoal p-5"
            >
              {editingId === rev.id ? (
                <form
                  onSubmit={(e) => void handleSaveEdit(e, rev.id)}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={editClientName}
                      onChange={(e) => setEditClientName(e.target.value)}
                      className="rounded border border-border-grey bg-obsidian px-2.5 py-1.5 text-xs text-warm-white"
                      placeholder="Client Name"
                    />
                    <input
                      type="text"
                      required
                      value={editProjectName}
                      onChange={(e) => setEditProjectName(e.target.value)}
                      className="rounded border border-border-grey bg-obsidian px-2.5 py-1.5 text-xs text-warm-white"
                      placeholder="Project Name"
                    />
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setEditRating(star)}
                          className="rounded border border-border-grey bg-obsidian p-1 cursor-pointer"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              star <= editRating
                                ? 'fill-gold text-gold'
                                : 'text-soft-grey'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="date"
                      value={editReviewDate}
                      onChange={(e) => setEditReviewDate(e.target.value)}
                      className="rounded border border-border-grey bg-obsidian px-2.5 py-1.5 text-xs text-warm-white"
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={editFeedbackText}
                    onChange={(e) => setEditFeedbackText(e.target.value)}
                    className="w-full rounded border border-border-grey bg-obsidian px-2.5 py-1.5 text-xs text-warm-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-warm-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editPermission}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditPermission(checked);
                          if (!checked && editStatus === 'PUBLISHED') {
                            setEditStatus('DRAFT');
                          }
                        }}
                        className="accent-gold"
                      />
                      <span>Permission to publish</span>
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as ReviewPublicationStatus)
                      }
                      className="rounded border border-border-grey bg-obsidian px-2.5 py-1 text-xs text-warm-white"
                    >
                      {REVIEW_PUBLICATION_STATUSES.map((st) => (
                        <option
                          key={st}
                          value={st}
                          disabled={st === 'PUBLISHED' && !editPermission}
                        >
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded border border-border-grey px-3 py-1 text-xs text-soft-grey hover:text-warm-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="rounded bg-gold px-3 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-warm-white">
                        {rev.client_name}
                      </p>
                      <p className="text-xs text-soft-grey">
                        {rev.project_name}
                        {rev.project_ref ? ` · ${rev.project_ref}` : ''} ·{' '}
                        {formatAdminDate(rev.review_date)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderStars(rev.rating)}
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${getStatusAccentClass(
                          rev.publication_status
                        )}`}
                      >
                        {rev.publication_status}
                      </span>
                    </div>
                  </div>

                  <p className="rounded-lg border border-border-grey/60 bg-obsidian p-3 text-xs leading-relaxed text-warm-white">
                    “{rev.feedback_text}”
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] ${
                        rev.permission_to_publish === 1
                          ? 'border-emerald-400/40 bg-emerald-950/30 text-emerald-200'
                          : 'border-amber-400/40 bg-amber-950/30 text-amber-200'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {rev.permission_to_publish === 1
                        ? 'Permission Granted'
                        : 'No Publish Permission'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleQuickPublishToggle(rev)}
                        disabled={
                          rev.publication_status !== 'PUBLISHED' &&
                          rev.permission_to_publish !== 1
                        }
                        title={
                          rev.permission_to_publish !== 1
                            ? 'Client permission required before publishing'
                            : ''
                        }
                        className="rounded border border-border-grey bg-obsidian px-2.5 py-1 font-mono text-[10px] font-semibold text-warm-white hover:border-gold/60 disabled:opacity-45 cursor-pointer"
                      >
                        {rev.publication_status === 'PUBLISHED'
                          ? 'Unpublish'
                          : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(rev)}
                        aria-label={`Edit review from ${rev.client_name}`}
                        className="rounded border border-border-grey bg-obsidian p-1.5 text-soft-grey hover:border-gold/60 hover:text-warm-white cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteReview(rev.id)}
                        aria-label={`Delete review from ${rev.client_name}`}
                        className="rounded border border-border-grey bg-obsidian p-1.5 text-soft-grey hover:border-red-400/60 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
