export function formatAdminDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatAdminDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getStatusAccentClass(status: string): string {
  const s = (status || '').toUpperCase();
  switch (s) {
    case 'NEW':
    case 'SENT':
    case 'UNDER_REVIEW':
    case 'REVIEW':
      return 'border-gold/60 bg-gold/10 text-gold-champagne';
    case 'REVIEWED':
    case 'VIEWED':
    case 'IN_PROGRESS':
    case 'ACTIVE':
      return 'border-sky-400/40 bg-sky-950/50 text-sky-200';
    case 'IN_DISCUSSION':
    case 'QUOTATION_PENDING':
    case 'REVISION_REQUESTED':
    case 'ON_HOLD':
    case 'HIGH':
    case 'INVITED':
      return 'border-amber-400/50 bg-amber-950/50 text-amber-200';
    case 'QUOTATION_SENT':
      return 'border-indigo-400/40 bg-indigo-950/50 text-indigo-200';
    case 'APPROVED':
    case 'COMPLETED':
      return 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200';
    case 'REJECTED':
    case 'CANCELLED':
    case 'EXPIRED':
    case 'URGENT':
      return 'border-red-400/50 bg-red-950/50 text-red-200';
    default:
      return 'border-border-grey bg-obsidian text-soft-grey';
  }
}

export function formatStatusLabel(status: string): string {
  return (status || 'UNKNOWN').replace(/_/g, ' ');
}
