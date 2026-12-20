import { AlertTriangle, Inbox, RefreshCw, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '../lib/api';

export function ErrorBanner({
  error,
  title,
  onRetry,
  className = '',
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const isApi = error instanceof ApiError;
  const isForbidden = isApi && error.status === 403;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'An unexpected error occurred.';
  const requestId = isApi ? error.requestId : null;
  const code = isApi ? error.code : null;

  return (
    <div
      role="alert"
      className={`rounded-card border px-4 py-3 text-sm ${
        isForbidden
          ? 'border-[#D99B26]/30 bg-[#D99B26]/10 text-[#F0D49B]'
          : 'border-[#D64545]/30 bg-[#D64545]/10 text-[#F0B4B4]'
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {isForbidden ? (
            <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-[#E8B44B]" strokeWidth={1.6} />
          ) : (
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[#EA7272]" strokeWidth={1.6} />
          )}
          <div className="min-w-0">
            <div className="font-medium text-ink">
              {title ?? (isForbidden ? 'Access restricted (403)' : 'Request failed')}
            </div>
            <p className="mt-0.5 text-[13px] text-ink/85 break-words">{message}</p>
            {(code || requestId) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted tabular">
                {code && <span>Code: {code}</span>}
                {requestId && <span>Request ID: {requestId}</span>}
              </div>
            )}
          </div>
        </div>
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn-secondary shrink-0 py-1.5 px-2.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-card border border-dashed border-border-strong bg-surface-sunken px-6 py-12 text-center ${className}`}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-control border border-border bg-surface text-ink-muted">
        {icon ?? <Inbox className="h-5 w-5" strokeWidth={1.5} />}
      </div>
      <h3 className="text-sm font-medium text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-ink-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-border" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className="grid gap-4 px-4 py-3.5"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, cIdx) => (
            <div
              key={cIdx}
              className={`skeleton h-4 ${cIdx === 0 ? 'w-3/4' : cIdx === cols - 1 ? 'w-1/2 ml-auto' : 'w-2/3'}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ height = 'h-24' }: { height?: string }) {
  return <div className={`card ${height} p-4 skeleton`} aria-busy="true" />;
}
