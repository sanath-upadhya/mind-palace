import type { AiConfig, WorkspaceMode } from '../types/brain';

export interface HeaderBarProps {
  neuronCount: number;
  synapseCount: number;
  isLoaded: boolean;
  aiConfig: AiConfig | null;
  pendingCount?: number;
  isEnriching?: boolean;
  onEnrichPending?: () => void;
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  onOpenCapture: () => void;
  publishedOnly: boolean;
  onTogglePublishedOnly: (next: boolean) => void;
  isReadOnly?: boolean;
  authEnabled?: boolean;
  isOwnerAuthenticated?: boolean;
  onOpenOwnerSignIn?: () => void;
  onOwnerSignOut?: () => void;
  isLightTheme: boolean;
  onToggleTheme: () => void;
}

function formatAiBadge(aiConfig: AiConfig): string {
  if (aiConfig.embeddingProvider === aiConfig.threaderProvider) {
    return `AI: ${aiConfig.embeddingProvider}`;
  }
  return `AI: ${aiConfig.embeddingProvider} / ${aiConfig.threaderProvider}`;
}

function hasLiveEnrichmentProvider(aiConfig: AiConfig | null): boolean {
  if (!aiConfig) {
    return false;
  }
  const isLive = (provider: string) =>
    provider !== 'precomputed' && provider !== 'unknown' && provider.trim().length > 0;
  return isLive(aiConfig.embeddingProvider) || isLive(aiConfig.threaderProvider);
}

export function HeaderBar({
  neuronCount,
  synapseCount,
  isLoaded,
  aiConfig,
  pendingCount = 0,
  isEnriching = false,
  onEnrichPending,
  mode,
  onChangeMode,
  onOpenCapture,
  publishedOnly,
  onTogglePublishedOnly,
  isReadOnly = false,
  authEnabled = false,
  isOwnerAuthenticated = true,
  onOpenOwnerSignIn,
  onOwnerSignOut,
  isLightTheme,
  onToggleTheme,
}: HeaderBarProps) {
  const showEnrichPending =
    !isReadOnly &&
    pendingCount > 0 &&
    hasLiveEnrichmentProvider(aiConfig) &&
    Boolean(onEnrichPending);

  return (
    <header className="border-b border-[var(--border)] bg-[var(--card)] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0 shadow-sm">
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
            <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
            <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
          </svg>
        </div>
        <div className="min-w-0">
          <h1 className="font-semibold text-sm sm:text-base truncate">
            Mind Palace · Neural Brain
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] truncate">
            {isLoaded
              ? `${neuronCount} learned ${neuronCount === 1 ? 'topic' : 'topics'} · ${synapseCount} weighted ${synapseCount === 1 ? 'synapse' : 'synapses'} · ${
                  mode === 'recall'
                    ? 'click the matching neuron to answer'
                    : mode === 'connect'
                      ? 'pick two topics to trace their shortest bridge'
                      : 'say a topic to watch it fire'
                }`
              : 'Connecting to your neural graph…'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div
          role="group"
          aria-label="Workspace mode"
          data-testid="mode-switcher"
          className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === 'trigger'}
            onClick={() => onChangeMode('trigger')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              mode === 'trigger'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            Trigger Wave
          </button>
          <button
            type="button"
            aria-pressed={mode === 'recall'}
            onClick={() => onChangeMode('recall')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              mode === 'recall'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            Recall Challenge
          </button>
          <button
            type="button"
            aria-pressed={mode === 'connect'}
            onClick={() => onChangeMode('connect')}
            data-testid="mode-connect-button"
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              mode === 'connect'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            Connect A → B
          </button>
        </div>

        {!isReadOnly && (
          <button
            type="button"
            onClick={onOpenCapture}
            data-testid="open-capture-button"
            className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 transition-opacity"
          >
            + Capture
          </button>
        )}

        {showEnrichPending && (
          <button
            type="button"
            onClick={onEnrichPending}
            disabled={isEnriching}
            data-testid="enrich-pending-button"
            className="px-2.5 py-1 rounded-full border border-[var(--warning)]/60 bg-[var(--warning)]/15 text-[var(--warning)] font-semibold hover:bg-[var(--warning)]/25 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {isEnriching
              ? `Enriching (${pendingCount})…`
              : `Enrich Pending (${pendingCount})`}
          </button>
        )}

        {!isReadOnly && aiConfig && (
          <span
            data-testid="ai-config-badge"
            className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] font-mono text-[var(--muted-foreground)]"
          >
            {formatAiBadge(aiConfig)}
          </span>
        )}

        {isReadOnly ? (
          <span
            data-testid="public-readonly-badge"
            className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] font-medium"
          >
            Public · Read-only
          </span>
        ) : (
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer select-none transition-colors">
            <input
              type="checkbox"
              name="publishedOnly"
              checked={publishedOnly}
              onChange={(event) => onTogglePublishedOnly(event.target.checked)}
              className="accent-[var(--primary)] rounded"
            />
            <span>Published only</span>
          </label>
        )}

        {authEnabled && !isOwnerAuthenticated && onOpenOwnerSignIn && (
          <button
            type="button"
            onClick={onOpenOwnerSignIn}
            data-testid="owner-sign-in-button"
            className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:border-[var(--primary)] font-medium transition-colors"
          >
            Owner Sign In
          </button>
        )}

        {authEnabled && isOwnerAuthenticated && onOwnerSignOut && (
          <button
            type="button"
            onClick={onOwnerSignOut}
            data-testid="owner-sign-out-button"
            className="px-2.5 py-1 rounded-lg border border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--foreground)] hover:border-[var(--primary)] font-medium transition-colors"
          >
            Owner Sign Out
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)] transition-colors"
        >
          {isLightTheme ? 'Dark theme' : 'Light theme'}
        </button>
      </div>
    </header>
  );
}
