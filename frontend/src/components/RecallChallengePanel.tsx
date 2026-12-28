import { formatStrengthPercent } from '../lib/cascade';
import type {
  Neuron,
  NextRecallChallenge,
  RecallAnswerResult,
  RecallStats,
} from '../types/brain';

export interface RecallChallengePanelProps {
  challenge: NextRecallChallenge | null;
  stats: RecallStats | null;
  lastResult: RecallAnswerResult | null;
  isLoading: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  hintVisible: boolean;
  neuronsById: ReadonlyMap<string, Neuron>;
  onToggleHint: () => void;
  onRetryCurrent: () => void;
  onAdvancePrompt: (excludePromptId?: string) => void;
  onReloadRecall: () => void;
  onInspectCascade?: () => void;
}

const EMPTY_STATS: RecallStats = {
  totalPrompts: 0,
  masteredPrompts: 0,
  duePrompts: 0,
  averageMastery: 0,
  currentGlobalStreak: 0,
  totalAttempts: 0,
  totalCorrect: 0,
};

export function RecallChallengePanel({
  challenge,
  stats,
  lastResult,
  isLoading,
  isSubmitting,
  errorMessage,
  hintVisible,
  neuronsById,
  onToggleHint,
  onRetryCurrent,
  onAdvancePrompt,
  onReloadRecall,
  onInspectCascade,
}: RecallChallengePanelProps) {
  const effectiveStats = lastResult?.stats ?? stats ?? challenge?.stats ?? EMPTY_STATS;
  const activePromptStreak = lastResult?.streak ?? challenge?.streak ?? 0;
  const activeBestStreak = lastResult?.bestStreak ?? challenge?.bestStreak ?? 0;
  const activeMastery = lastResult?.masteryScore ?? challenge?.masteryScore ?? 0;
  const activeHint = lastResult?.hint ?? challenge?.hint ?? '';
  const showHintBox = hintVisible || Boolean(lastResult && !lastResult.correct);

  const accuracyPercent =
    effectiveStats.totalAttempts > 0
      ? Math.round((effectiveStats.totalCorrect / effectiveStats.totalAttempts) * 100)
      : 0;

  return (
    <aside
      aria-label="Active Recall Challenge"
      data-testid="recall-challenge-panel"
      className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 overflow-y-auto flex flex-col gap-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border)]">
        <div>
          <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--primary)]">
            Active Recall Mode
          </div>
          <h2 className="text-base font-semibold leading-snug">
            Fire the Right Neuron
          </h2>
        </div>

        <span
          data-testid="recall-global-streak"
          className="text-xs font-mono px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] shrink-0"
        >
          Streak: {effectiveStats.currentGlobalStreak}
        </span>
      </div>

      {/* Aggregate Mastery & Streak Stats */}
      <div
        data-testid="recall-stats-summary"
        className="grid grid-cols-3 gap-2 text-center"
      >
        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2">
          <div className="text-[11px] text-[var(--muted-foreground)]">Mastered</div>
          <div className="text-sm font-semibold font-mono">
            {effectiveStats.masteredPrompts}/{effectiveStats.totalPrompts}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2">
          <div className="text-[11px] text-[var(--muted-foreground)]">Avg Mastery</div>
          <div className="text-sm font-semibold font-mono">
            {formatStrengthPercent(effectiveStats.averageMastery)}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2">
          <div className="text-[11px] text-[var(--muted-foreground)]">Due / Acc</div>
          <div className="text-sm font-semibold font-mono">
            {effectiveStats.duePrompts} · {accuracyPercent}%
          </div>
        </div>
      </div>

      {isLoading && (
        <div
          data-testid="recall-loading"
          className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-5 text-center space-y-2"
        >
          <div
            aria-hidden="true"
            className="w-7 h-7 mx-auto rounded-full border-2 border-[var(--border)] border-t-[var(--primary)] motion-safe:animate-spin"
          />
          <p className="text-xs text-[var(--muted-foreground)]">
            Loading next recall prompt…
          </p>
        </div>
      )}

      {!isLoading && errorMessage && (
        <div
          role="alert"
          data-testid="recall-error"
          className="rounded-xl border border-[var(--error)]/50 bg-[var(--error)]/10 p-4 space-y-2.5 text-xs"
        >
          <p className="font-medium text-[var(--foreground)]">{errorMessage}</p>
          <button
            type="button"
            onClick={onReloadRecall}
            className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 transition-opacity"
          >
            Retry Recall Load
          </button>
        </div>
      )}

      {!isLoading && !errorMessage && !challenge && (
        <div
          data-testid="recall-empty"
          className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-2 text-xs text-[var(--muted-foreground)]"
        >
          <p className="font-semibold text-[var(--foreground)]">
            No recall prompts available in this view.
          </p>
          <p className="leading-relaxed">
            Switch to Trigger Wave mode, inspect any neuron, and click{' '}
            <strong className="text-[var(--foreground)]">+ Add Recall Prompt</strong> to
            author new spaced-repetition clues.
          </p>
        </div>
      )}

      {!isLoading && !errorMessage && challenge && (
        <>
          {/* Clue / Prompt Card */}
          <div
            data-testid="recall-clue-card"
            className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--muted-foreground)]">
              <span data-testid="recall-prompt-streaks">
                Prompt streak: {activePromptStreak} · Best: {activeBestStreak}
              </span>
              <span>Mastery: {formatStrengthPercent(activeMastery)}</span>
            </div>

            <p
              data-testid="recall-prompt-text"
              className="text-sm font-medium leading-relaxed text-[var(--foreground)]"
            >
              {challenge.prompt}
            </p>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                aria-expanded={showHintBox}
                onClick={onToggleHint}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                {showHintBox ? 'Hide hint' : 'Show hint'}
              </button>

              {isSubmitting && (
                <span className="text-[11px] font-mono text-[var(--muted-foreground)]">
                  Checking neuron…
                </span>
              )}
            </div>

            {showHintBox && activeHint && (
              <div
                data-testid="recall-hint-box"
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--muted-foreground)] leading-snug"
              >
                <span className="font-semibold text-[var(--foreground)]">Hint: </span>
                <span>{activeHint}</span>
              </div>
            )}
          </div>

          {/* Instruction or Answer Feedback */}
          {!lastResult && (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                Click or keyboard-select the matching neuron directly inside the brain
                canvas to fire its pathway.
              </p>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onAdvancePrompt(challenge.promptId)}
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium transition-colors disabled:opacity-50"
              >
                Skip Prompt →
              </button>
            </div>
          )}

          {lastResult && !lastResult.correct && (
            <div
              role="status"
              aria-live="polite"
              data-testid="recall-feedback-miss"
              className="rounded-xl border border-[var(--error)]/60 bg-[var(--error)]/10 p-3.5 space-y-3 text-xs"
            >
              <div className="space-y-1">
                <div className="font-semibold text-[var(--error)]">
                  Not quite — try another neuron
                </div>
                <p className="text-[var(--foreground)] leading-relaxed">
                  {lastResult.feedback}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onRetryCurrent}
                  className="flex-1 py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] font-medium transition-colors disabled:opacity-50"
                >
                  Retry Prompt
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onAdvancePrompt(challenge.promptId)}
                  className="flex-1 py-2 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  Skip Prompt →
                </button>
              </div>
            </div>
          )}

          {lastResult && lastResult.correct && (
            <div
              role="status"
              aria-live="polite"
              data-testid="recall-feedback-correct"
              className="rounded-xl border border-[var(--success)]/60 bg-[var(--success)]/10 p-3.5 space-y-3 text-xs"
            >
              <div className="space-y-1">
                <div className="font-semibold text-[var(--success)]">
                  Synaptic Cascade Fired!
                </div>
                <p className="text-[var(--foreground)] leading-relaxed">
                  {lastResult.feedback}
                </p>
                {lastResult.cascade && (
                  <p className="text-[11px] font-mono text-[var(--muted-foreground)]">
                    Origin:{' '}
                    {neuronsById.get(lastResult.cascade.origin.id)?.label ??
                      lastResult.cascade.origin.label}{' '}
                    · {lastResult.cascade.hop1.length} direct ·{' '}
                    {lastResult.cascade.hop2.length} secondary echoes
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onAdvancePrompt(challenge.promptId)}
                  className="flex-1 py-2 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  Next Prompt →
                </button>
                {onInspectCascade && lastResult.cascade && (
                  <button
                    type="button"
                    onClick={onInspectCascade}
                    className="py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] font-medium transition-colors"
                  >
                    Inspect Trace
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
