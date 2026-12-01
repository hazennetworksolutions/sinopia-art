"use client";

import { Component, type ReactNode } from "react";
import { describeError } from "@/chain/errors";

export function Skeleton({ className = "", label }: { className?: string; label?: string }) {
  return <div className={`skeleton ${className}`} role={label ? "status" : undefined} aria-label={label} aria-busy={label ? true : undefined} />;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel flex flex-col items-center gap-3 px-6 py-12 text-center">
      <svg aria-hidden="true" viewBox="0 0 48 48" className="h-10 w-10 text-muted">
        <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 5" />
        <circle cx="24" cy="24" r="3" fill="currentColor" />
      </svg>
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <div className="max-w-prose text-sm text-ink-2">{children}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact = false }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const f = describeError(error);
  return (
    <div role="alert" className={`panel border-danger/40 ${compact ? "p-4" : "px-6 py-10"} flex flex-col gap-2 ${compact ? "" : "items-center text-center"}`}>
      <p className="font-semibold text-danger">{f.title}</p>
      <p className="max-w-prose text-sm text-ink-2">{f.detail}</p>
      {onRetry && f.retryable && (
        <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

interface BoundaryProps {
  children: ReactNode;
  fallback?: (error: unknown, reset: () => void) => ReactNode;
}

/** Contains a render crash to one card/panel instead of the whole page. */
export class ErrorBoundary extends Component<BoundaryProps, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  reset = () => this.setState({ error: null });
  render() {
    if (this.state.error) {
      return this.props.fallback ? this.props.fallback(this.state.error, this.reset) : <ErrorState error={this.state.error} onRetry={this.reset} compact />;
    }
    return this.props.children;
  }
}
