import type { ReactNode } from 'react';

export function LoadingState({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center rounded-xl border border-border-subtle bg-surface p-10">
      <div className="flex items-center gap-3 text-sm text-text-secondary">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent-warm border-t-transparent" />
        <span className="font-mono text-xs">{label}</span>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border-strong bg-surface p-10 text-center">
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-text-secondary">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-50 p-5 text-sm text-red-800 dark:bg-red-950/25 dark:text-red-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-red-400/40 bg-red-100 px-3 py-1 text-xs font-medium text-red-900 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-100 dark:hover:bg-red-900/40 cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function AlertBanner({
  tone = 'success',
  message,
  onClose
}: {
  tone?: 'success' | 'error' | 'info';
  message: string;
  onClose?: () => void;
}) {
  const styles =
    tone === 'error'
      ? 'border-red-500/30 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200'
      : tone === 'info'
        ? 'border-accent-cool/30 bg-surface-elevated text-accent-cool-strong'
        : 'border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/25 dark:text-emerald-200';

  return (
    <div className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${styles}`}>
      <span>{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="font-mono text-xs opacity-75 hover:opacity-100 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function StatusBadge({ value }: { value: string }) {
  const normalized = value.toUpperCase();
  let tone = 'border-border-strong bg-surface-elevated text-accent-cool-strong';

  if (['ACTIVE', 'APPROVED', 'COMPLETED', 'CONFIRMED', 'RESOLVED', 'AVAILABLE'].includes(normalized)) {
    tone = 'border-emerald-500/35 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300';
  } else if (['PENDING_APPROVAL', 'REQUESTED', 'IN_PROGRESS', 'RESPONDED', 'RESCHEDULED', 'RECORDING'].includes(normalized)) {
    tone = 'border-accent-warm/40 bg-accent-warm/10 text-accent-warm';
  } else if (['REJECTED', 'CANCELLED', 'DEACTIVATED', 'INACTIVE', 'BLOCKED', 'FAILED', 'REVOKED', 'HIGH'].includes(normalized)) {
    tone = 'border-red-500/35 bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300';
  }

  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wide ${tone}`}>
      {value.replaceAll('_', ' ')}
    </span>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border-strong bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <h2 className="text-lg font-bold text-text-primary">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border-subtle px-2.5 py-1 font-mono text-xs text-text-secondary hover:text-text-primary cursor-pointer"
          >
            ESC
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
