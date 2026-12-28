export interface BrainEmptyErrorStateProps {
  kind: 'loading' | 'error' | 'empty';
  errorMessage?: string | null;
  publishedOnly?: boolean;
  onRetry: () => void;
  onShowAllTopics?: () => void;
  onOpenCapture?: () => void;
}

export function BrainEmptyErrorState({
  kind,
  errorMessage,
  publishedOnly = false,
  onRetry,
  onShowAllTopics,
  onOpenCapture,
}: BrainEmptyErrorStateProps) {
  if (kind === 'loading') {
    return (
      <div
        data-testid="brain-loading-state"
        className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 flex-1 min-h-[420px] flex flex-col items-center justify-center text-center gap-3"
      >
        <div
          aria-hidden="true"
          className="w-10 h-10 rounded-full border-2 border-[var(--border)] border-t-[var(--primary)] motion-safe:animate-spin"
        />
        <h2 className="text-base font-semibold">Awakening Mind Palace…</h2>
        <p className="text-xs text-[var(--muted-foreground)] max-w-sm">
          Loading learned neurons and weighted synaptic pathways from the brain API.
        </p>
      </div>
    );
  }

  if (kind === 'error') {
    return (
      <div
        role="alert"
        data-testid="brain-error-state"
        className="rounded-2xl border border-[var(--error)]/40 bg-[var(--card)] p-6 sm:p-8 flex-1 min-h-[420px] flex flex-col items-center justify-center text-center gap-4"
      >
        <div className="w-12 h-12 rounded-2xl bg-[var(--error)]/15 text-[var(--error)] flex items-center justify-center">
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
        </div>

        <div className="space-y-1.5 max-w-md">
          <h2 className="text-base font-semibold">Mind Palace Backend Unreachable</h2>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            {errorMessage ??
              'Could not connect to GET /api/brain on http://localhost:8080.'}
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left text-xs font-mono text-[var(--muted-foreground)] max-w-md w-full space-y-1">
          <div className="text-[11px] uppercase tracking-wide text-[var(--foreground)] font-sans font-semibold">
            Start local backend
          </div>
          <div>docker compose up -d</div>
          <div>cd backend &amp;&amp; mvn spring-boot:run</div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="brain-empty-state"
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8 flex-1 min-h-[420px] flex flex-col items-center justify-center text-center gap-4"
    >
      <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center">
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
          <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
        </svg>
      </div>

      <div className="space-y-1.5 max-w-md">
        <h2 className="text-base font-semibold">No Neurons in This View Yet</h2>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {publishedOnly
            ? 'No published neurons matched the current filter. Switch back to all neurons or capture and publish topics.'
            : 'The Mind Palace database returned an empty neural graph. Capture your first neuron or enable seeding.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {onOpenCapture && (
          <button
            type="button"
            onClick={onOpenCapture}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            + Capture Neuron
          </button>
        )}
        {publishedOnly && onShowAllTopics && (
          <button
            type="button"
            onClick={onShowAllTopics}
            className="px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-semibold transition-colors"
          >
            Show All Topics
          </button>
        )}
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium transition-colors"
        >
          Refresh Brain
        </button>
      </div>
    </div>
  );
}
