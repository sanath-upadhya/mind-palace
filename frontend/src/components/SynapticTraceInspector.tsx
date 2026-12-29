import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { BrainApiError } from '../api/brainApi';
import { formatStrengthPercent } from '../lib/cascade';
import {
  MEMORY_HEAT_META,
  formatHeatPercent,
  formatLastReviewed,
} from '../lib/memoryHeat';
import { BRAIN_LOBES, SYNAPSE_KIND_SUGGESTIONS } from '../types/brain';
import type {
  CreateRecallPromptPayload,
  CreateSynapsePayload,
  EnrichmentStatus,
  FireCascade,
  Neuron,
  NeuronHeat,
} from '../types/brain';

export interface SynapticTraceInspectorProps {
  cascade: FireCascade | null;
  neuronsById: ReadonlyMap<string, Neuron>;
  allNeurons?: readonly Neuron[];
  onSelectNeuronId: (neuronId: string) => void;
  onEditNeuron?: (neuron: Neuron) => void;
  onDeleteNeuron?: (neuron: Neuron) => Promise<void>;
  onCreateSynapse?: (payload: CreateSynapsePayload) => Promise<void>;
  onDeleteSynapse?: (sourceId: string, targetId: string) => Promise<void>;
  onCreateRecallPrompt?: (payload: CreateRecallPromptPayload) => Promise<void>;
  memoryHeatEnabled?: boolean;
  originHeat?: NeuronHeat | null;
}

const ENRICHMENT_META: Record<
  EnrichmentStatus,
  { label: EnrichmentStatus; description: string; classes: string }
> = {
  READY: {
    label: 'READY',
    description: 'Embeddings & associative threads ready',
    classes:
      'border-[var(--success)]/50 bg-[var(--success)]/15 text-[var(--success)]',
  },
  PENDING: {
    label: 'PENDING',
    description: 'Queued for batch Ollama / API enrichment',
    classes:
      'border-[var(--warning)]/50 bg-[var(--warning)]/15 text-[var(--warning)]',
  },
  MANUAL: {
    label: 'MANUAL',
    description: 'Manually curated note (precomputed mode)',
    classes:
      'border-[var(--primary)]/50 bg-[var(--primary)]/15 text-[var(--primary)]',
  },
};

export function SynapticTraceInspector({
  cascade,
  neuronsById,
  allNeurons,
  onSelectNeuronId,
  onEditNeuron,
  onDeleteNeuron,
  onCreateSynapse,
  onDeleteSynapse,
  onCreateRecallPrompt,
  memoryHeatEnabled = false,
  originHeat = null,
}: SynapticTraceInspectorProps) {
  const originId = cascade?.origin.id ?? null;

  // Delete confirmation state
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // + Link Neuron form state
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [synapseKind, setSynapseKind] = useState('Analogy');
  const [synapseWeight, setSynapseWeight] = useState('0.85');
  const [synapseExplanation, setSynapseExplanation] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkError, setLinkError] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);
  const [unlinkingTargetId, setUnlinkingTargetId] = useState<string | null>(null);

  // + Add Recall Prompt form state
  const [isPromptOpen, setIsPromptOpen] = useState(false);
  const [recallClue, setRecallClue] = useState('');
  const [recallHint, setRecallHint] = useState('');
  const [isSavingPrompt, setIsSavingPrompt] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const targetSelectId = useId();
  const kindInputId = useId();
  const kindDatalistId = useId();
  const weightInputId = useId();
  const explanationInputId = useId();
  const recallClueId = useId();
  const recallHintId = useId();

  const candidateTargets = useMemo(() => {
    const sourcePool = allNeurons ?? [...neuronsById.values()];
    return sourcePool.filter((n) => n.id !== originId);
  }, [allNeurons, neuronsById, originId]);

  useEffect(() => {
    setConfirmingDelete(false);
    setDeleteError(null);
    setIsLinkOpen(false);
    setLinkError(null);
    setIsPromptOpen(false);
    setPromptError(null);
    setStatusToast(null);
  }, [originId]);

  useEffect(() => {
    if (isLinkOpen && candidateTargets.length > 0) {
      const stillValid = candidateTargets.some((n) => n.id === targetId);
      if (!stillValid) {
        setTargetId(candidateTargets[0].id);
      }
    }
  }, [candidateTargets, isLinkOpen, targetId]);

  if (!cascade) {
    return (
      <aside
        aria-label="Synaptic Trace Inspector"
        className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 overflow-y-auto flex flex-col justify-center items-center text-center gap-2 min-h-[260px]"
      >
        <h2 className="text-sm font-semibold">Synaptic Trace Inspector</h2>
        <p className="text-xs text-[var(--muted-foreground)] max-w-xs leading-relaxed">
          Select a neuron inside the brain or say a topic above to inspect its direct
          Hop 1 triggers and secondary Hop 2 echoes.
        </p>
      </aside>
    );
  }

  const { origin, hop1, hop2 } = cascade;
  const originLobe = BRAIN_LOBES[origin.lobe];
  const enrichment =
    ENRICHMENT_META[origin.enrichmentStatus] ?? ENRICHMENT_META.READY;

  const handleConfirmDelete = async () => {
    if (!onDeleteNeuron) {
      return;
    }
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteNeuron(origin);
    } catch (err) {
      setDeleteError(
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : 'Failed to delete neuron.',
      );
      setIsDeleting(false);
    }
  };

  const handleSubmitSynapse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onCreateSynapse) {
      return;
    }
    const cleanTarget = targetId.trim();
    const cleanKind = synapseKind.trim();
    const cleanExplanation = synapseExplanation.trim();
    const parsedWeight = Number(synapseWeight);

    if (!cleanTarget) {
      setLinkError({ message: 'Select a target neuron.', isConflict: false });
      return;
    }
    if (!cleanKind) {
      setLinkError({ message: 'Enter a connection kind.', isConflict: false });
      return;
    }
    if (Number.isNaN(parsedWeight) || parsedWeight <= 0 || parsedWeight > 1) {
      setLinkError({
        message: 'Weight must be greater than 0 and at most 1.0.',
        isConflict: false,
      });
      return;
    }
    if (!cleanExplanation) {
      setLinkError({
        message: 'Provide a 1-line explanation of how these neurons connect.',
        isConflict: false,
      });
      return;
    }

    setIsLinking(true);
    setLinkError(null);
    try {
      await onCreateSynapse({
        sourceId: origin.id,
        targetId: cleanTarget,
        weight: parsedWeight,
        kind: cleanKind,
        explanation: cleanExplanation,
      });
      const linkedTitle = neuronsById.get(cleanTarget)?.title ?? cleanTarget;
      setSynapseExplanation('');
      setIsLinkOpen(false);
      setStatusToast(`Wired synapse to ${linkedTitle}.`);
    } catch (err) {
      if (err instanceof BrainApiError && err.status === 409) {
        setLinkError({
          message:
            err.detail ??
            `A synapse already connects ${origin.label} and that target neuron.`,
          isConflict: true,
        });
      } else {
        setLinkError({
          message:
            err instanceof BrainApiError
              ? (err.detail ?? err.message)
              : 'Failed to create synapse.',
          isConflict: false,
        });
      }
    } finally {
      setIsLinking(false);
    }
  };

  const handleUnlinkSynapse = async (sourceId: string, targetIdToRemove: string) => {
    if (!onDeleteSynapse) {
      return;
    }
    setUnlinkingTargetId(targetIdToRemove);
    setDeleteError(null);
    try {
      await onDeleteSynapse(sourceId, targetIdToRemove);
      setStatusToast('Removed synapse connection.');
    } catch (err) {
      setDeleteError(
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : 'Failed to remove synapse.',
      );
    } finally {
      setUnlinkingTargetId(null);
    }
  };

  const handleSubmitRecallPrompt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onCreateRecallPrompt) {
      return;
    }
    const cleanPrompt = recallClue.trim();
    const cleanHint = recallHint.trim();
    if (!cleanPrompt || !cleanHint) {
      setPromptError('Both a recall clue and a hint are required.');
      return;
    }

    setIsSavingPrompt(true);
    setPromptError(null);
    try {
      await onCreateRecallPrompt({
        prompt: cleanPrompt,
        answerNeuronId: origin.id,
        hint: cleanHint,
      });
      setRecallClue('');
      setRecallHint('');
      setIsPromptOpen(false);
      setStatusToast(`Added recall prompt for ${origin.label}.`);
    } catch (err) {
      setPromptError(
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : 'Failed to create recall prompt.',
      );
    } finally {
      setIsSavingPrompt(false);
    }
  };

  const hasAuthoringActions = Boolean(
    onEditNeuron || onDeleteNeuron || onCreateSynapse || onCreateRecallPrompt,
  );

  return (
    <aside
      aria-label="Synaptic Trace Inspector"
      data-testid="synaptic-trace-inspector"
      className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 overflow-y-auto flex flex-col gap-4"
    >
      {/* Origin Neuron Header */}
      <div className="pb-3.5 border-b border-[var(--border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-[var(--muted-foreground)]">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: `var(${originLobe.token})` }}
            />
            <span>{originLobe.label}</span>
          </span>

          <span
            data-testid="neuron-enrichment-badge"
            className={`text-[10px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${enrichment.classes}`}
          >
            {enrichment.label}
          </span>
        </div>

        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold leading-snug">{origin.title}</h2>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]">
              {origin.sourceType}
            </span>
            <span
              data-testid="neuron-visibility-badge"
              className="text-[11px] px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]"
            >
              {origin.published ? 'Published' : 'Private'}
            </span>
          </div>
        </div>

        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {origin.summary}
        </p>

        <p className="text-[11px] text-[var(--muted-foreground)]">
          Enrichment: {enrichment.description}
        </p>

        {memoryHeatEnabled && originHeat && (() => {
          const heatMeta =
            MEMORY_HEAT_META[originHeat.status] ?? MEMORY_HEAT_META.UNTRACKED;
          return (
            <div
              data-testid="inspector-memory-heat"
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 flex flex-col gap-1.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)] font-medium">
                  Memory Heat
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    data-testid="inspector-memory-heat-score"
                    className="font-mono font-semibold text-[var(--foreground)]"
                  >
                    {formatHeatPercent(originHeat.heat)}
                  </span>
                  <span
                    data-testid="inspector-memory-heat-status"
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${heatMeta.badgeClasses}`}
                  >
                    <span aria-hidden="true">{heatMeta.symbol}</span>
                    <span>{heatMeta.label}</span>
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--muted-foreground)]">
                <span data-testid="inspector-memory-last-reviewed">
                  Last reviewed: {formatLastReviewed(originHeat.lastReviewedAt)}
                </span>
                <span data-testid="inspector-memory-due-count">
                  {originHeat.dueCount} due
                  {originHeat.bestStreak > 0 ? ` · Best streak ${originHeat.bestStreak}` : ''}
                </span>
              </div>
            </div>
          );
        })()}

        {origin.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {origin.tags.map((tag) => (
              <span
                key={tag}
                className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)]"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {origin.sourceUrl && (
          <div className="pt-0.5">
            <a
              href={origin.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--primary)] hover:underline font-medium"
            >
              <span>View source reference</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        )}

        {hasAuthoringActions && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
            {onEditNeuron && (
              <button
                type="button"
                onClick={() => onEditNeuron(origin)}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium transition-colors"
              >
                Edit Neuron
              </button>
            )}

            {onCreateSynapse && (
              <button
                type="button"
                aria-expanded={isLinkOpen}
                onClick={() => {
                  setIsLinkOpen((prev) => !prev);
                  setLinkError(null);
                  setStatusToast(null);
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium transition-colors"
              >
                + Link Neuron
              </button>
            )}

            {onCreateRecallPrompt && (
              <button
                type="button"
                aria-expanded={isPromptOpen}
                onClick={() => {
                  setIsPromptOpen((prev) => !prev);
                  setPromptError(null);
                  setStatusToast(null);
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium transition-colors"
              >
                + Add Recall Prompt
              </button>
            )}

            {onDeleteNeuron && !confirmingDelete && (
              <button
                type="button"
                onClick={() => {
                  setConfirmingDelete(true);
                  setDeleteError(null);
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--error)]/40 bg-[var(--background)] text-[var(--error)] hover:border-[var(--error)] text-xs font-medium transition-colors"
              >
                Delete Neuron
              </button>
            )}
          </div>
        )}

        {confirmingDelete && (
          <div
            role="group"
            aria-label={`Confirm deletion of ${origin.title}`}
            data-testid="confirm-delete-neuron"
            className="rounded-xl border border-[var(--error)]/60 bg-[var(--error)]/10 p-3 space-y-2 text-xs"
          >
            <p className="text-[var(--foreground)] font-medium">
              Delete &ldquo;{origin.title}&rdquo; and all of its connected synapses?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={isDeleting}
                onClick={() => setConfirmingDelete(false)}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  void handleConfirmDelete();
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--error)] text-white font-semibold disabled:opacity-50"
              >
                {isDeleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}

        {deleteError && (
          <p role="alert" className="text-xs text-[var(--error)]">
            {deleteError}
          </p>
        )}

        {statusToast && (
          <p
            role="status"
            aria-live="polite"
            data-testid="inspector-status-toast"
            className="text-xs text-[var(--success)] font-medium"
          >
            {statusToast}
          </p>
        )}
      </div>

      {/* Inline Manual Synapse Wiring Form (+ Link Neuron) */}
      {isLinkOpen && onCreateSynapse && (
        <form
          method="post"
          action="/api/synapses"
          aria-label="Wire manual synapse"
          data-testid="link-neuron-form"
          onSubmit={(event) => {
            void handleSubmitSynapse(event);
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--foreground)]">
              Wire Synapse from {origin.label}
            </span>
            <button
              type="button"
              onClick={() => setIsLinkOpen(false)}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Close
            </button>
          </div>

          {linkError && (
            <div
              role="alert"
              data-testid={
                linkError.isConflict ? 'synapse-conflict-alert' : 'synapse-error-alert'
              }
              className="rounded-lg border border-[var(--error)]/60 bg-[var(--error)]/10 px-2.5 py-2 text-[var(--foreground)]"
            >
              {linkError.isConflict && (
                <strong className="text-[var(--error)] mr-1">
                  Duplicate synapse (409):
                </strong>
              )}
              <span>{linkError.message}</span>
            </div>
          )}

          {candidateTargets.length === 0 ? (
            <p className="text-[var(--muted-foreground)]">
              Capture at least one more neuron before wiring a synapse.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor={targetSelectId} className="font-medium">
                  Target neuron
                </label>
                <select
                  id={targetSelectId}
                  name="targetId"
                  required
                  value={targetId}
                  onChange={(event) => {
                    setTargetId(event.target.value);
                    if (linkError) {
                      setLinkError(null);
                    }
                  }}
                  className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                >
                  {candidateTargets.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.title} ({BRAIN_LOBES[candidate.lobe].shortLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor={kindInputId} className="font-medium">
                    Connection kind
                  </label>
                  <input
                    id={kindInputId}
                    name="kind"
                    type="text"
                    list={kindDatalistId}
                    required
                    maxLength={32}
                    value={synapseKind}
                    onChange={(event) => setSynapseKind(event.target.value)}
                    placeholder="e.g. Analogy"
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                  />
                  <datalist id={kindDatalistId}>
                    {SYNAPSE_KIND_SUGGESTIONS.map((suggestion) => (
                      <option key={suggestion} value={suggestion} />
                    ))}
                  </datalist>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor={weightInputId} className="font-medium">
                    Weight (0–1)
                  </label>
                  <input
                    id={weightInputId}
                    name="weight"
                    type="number"
                    min="0.05"
                    max="1"
                    step="0.05"
                    required
                    value={synapseWeight}
                    onChange={(event) => setSynapseWeight(event.target.value)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor={explanationInputId} className="font-medium">
                  1-line explanation
                </label>
                <input
                  id={explanationInputId}
                  name="explanation"
                  type="text"
                  required
                  maxLength={500}
                  value={synapseExplanation}
                  onChange={(event) => {
                    setSynapseExplanation(event.target.value);
                    if (linkError) {
                      setLinkError(null);
                    }
                  }}
                  placeholder="How does this topic trigger or reinforce the target?"
                  className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsLinkOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLinking}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {isLinking ? 'Wiring…' : 'Wire Synapse'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* Minimal Recall Prompt Creation Form (+ Add Recall Prompt) */}
      {isPromptOpen && onCreateRecallPrompt && (
        <form
          method="post"
          action="/api/recall/prompts"
          aria-label="Create recall prompt"
          data-testid="add-recall-prompt-form"
          onSubmit={(event) => {
            void handleSubmitRecallPrompt(event);
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--foreground)]">
              New Recall Prompt · Answer: {origin.label}
            </span>
            <button
              type="button"
              onClick={() => setIsPromptOpen(false)}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Close
            </button>
          </div>

          {promptError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--error)]/60 bg-[var(--error)]/10 px-2.5 py-2 text-[var(--foreground)]"
            >
              {promptError}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={recallClueId} className="font-medium">
              Recall clue / scenario
            </label>
            <textarea
              id={recallClueId}
              name="prompt"
              required
              maxLength={1000}
              rows={2}
              value={recallClue}
              onChange={(event) => setRecallClue(event.target.value)}
              placeholder={`Write a scenario clue whose answer is ${origin.title}…`}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={recallHintId} className="font-medium">
              Hint
            </label>
            <input
              id={recallHintId}
              name="hint"
              type="text"
              required
              maxLength={500}
              value={recallHint}
              onChange={(event) => setRecallHint(event.target.value)}
              placeholder={`e.g. Check ${originLobe.shortLabel}`}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsPromptOpen(false)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingPrompt}
              className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {isSavingPrompt ? 'Saving…' : 'Save Recall Prompt'}
            </button>
          </div>
        </form>
      )}

      {/* Hop 1: Direct Triggers */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-semibold text-[var(--foreground)]">
            Direct Triggers · Hop 1 ({hop1.length})
          </h3>
          <span className="text-[var(--muted-foreground)]">Strength</span>
        </div>

        {hop1.length === 0 ? (
          <p className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--muted-foreground)]">
            No direct synaptic triggers wired to {origin.label} yet.
          </p>
        ) : (
          <div className="space-y-2">
            {hop1.map((item) => {
              const targetLobe = BRAIN_LOBES[item.neuron.lobe];
              return (
                <div
                  key={item.neuron.id}
                  className="trace-item rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] transition-colors flex items-stretch"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNeuronId(item.neuron.id)}
                    className="flex-1 min-w-0 text-left p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold flex items-center gap-1.5 truncate">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: `var(${targetLobe.token})` }}
                        />
                        <span className="truncate">{item.neuron.title}</span>
                      </span>
                      <span className="font-mono text-[var(--muted-foreground)] shrink-0">
                        {formatStrengthPercent(item.effectiveWeight)}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                      <span className="inline-block px-1.5 py-0.2 mr-1.5 rounded border border-[var(--border)] bg-[var(--card)] text-[11px] font-semibold text-[var(--foreground)]">
                        {item.viaSynapse.kind}
                      </span>
                      <span>{item.viaSynapse.explanation}</span>
                    </div>
                  </button>

                  {onDeleteSynapse && (
                    <button
                      type="button"
                      disabled={unlinkingTargetId === item.neuron.id}
                      aria-label={`Unlink ${item.neuron.title}`}
                      onClick={() => {
                        void handleUnlinkSynapse(
                          item.viaSynapse.sourceId,
                          item.viaSynapse.targetId,
                        );
                      }}
                      className="px-2.5 border-l border-[var(--border)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--error)] transition-colors shrink-0 disabled:opacity-50"
                    >
                      Unlink
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hop 2: Secondary Echoes */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-semibold text-[var(--foreground)]">
            Secondary Echoes · Hop 2 ({hop2.length})
          </h3>
          <span className="text-[var(--muted-foreground)]">Echo</span>
        </div>

        {hop2.length === 0 ? (
          <p className="rounded-lg border border-[var(--border)] bg-[var(--background)]/70 p-3 text-xs text-[var(--muted-foreground)]">
            No secondary 2-hop echoes triggered from this pathway.
          </p>
        ) : (
          <div className="space-y-1.5">
            {hop2.map((item) => {
              const viaNeuron = neuronsById.get(item.viaNeuronId);
              const viaLabel = viaNeuron?.label ?? item.viaNeuronId;
              const targetLobe = BRAIN_LOBES[item.neuron.lobe];

              return (
                <button
                  key={item.neuron.id}
                  type="button"
                  onClick={() => onSelectNeuronId(item.neuron.id)}
                  className="trace-item w-full text-left rounded-lg border border-[var(--border)] bg-[var(--background)]/75 px-2.5 py-2 hover:border-[var(--primary)] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium flex items-center gap-1.5 truncate">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: `var(${targetLobe.token})` }}
                      />
                      <span className="truncate">{item.neuron.title}</span>
                    </span>
                    <span className="font-mono text-[var(--muted-foreground)] shrink-0">
                      {formatStrengthPercent(item.effectiveWeight)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)] font-mono">
                    <span className="px-1.5 py-0.2 rounded border border-[var(--border)] bg-[var(--card)] font-sans font-medium text-[var(--foreground)]">
                      {item.viaSynapse.kind}
                    </span>
                    <span className="truncate">
                      {origin.label} → {viaLabel} → {item.neuron.label}
                    </span>
                  </div>

                  <div className="text-[11px] text-[var(--muted-foreground)] leading-snug">
                    {item.viaSynapse.explanation}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
