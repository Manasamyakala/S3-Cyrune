import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(paise: number | null | undefined): string {
  const amount = (paise ?? 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTimeRemaining(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const mins = Math.floor(diff / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusTone(status: string): 'crystal' | 'emerald' | 'amber' | 'rose' | 'slate' {
  const s = status.toLowerCase();
  if (['active', 'accepted', 'verified', 'paid', 'clean', 'qualified', 'delivered', 'reconciled', 'ready', 'resolved', 'approved'].includes(s)) {
    return 'emerald';
  }
  if (['submitted', 'in_review', 'pending', 'pending_review', 'pending_approval', 'leased', 'processing', 'in_progress', 'funded', 'under_review'].includes(s)) {
    return 'crystal';
  }
  if (['rework', 'paused', 'overdue', 'escalated', 'open', 'incomplete', 'issued', 'draft'].includes(s)) {
    return 'amber';
  }
  if (['rejected', 'failed', 'suspended', 'revoked', 'cancelled', 'expired', 'disputed', 'quarantined'].includes(s)) {
    return 'rose';
  }
  return 'slate';
}
