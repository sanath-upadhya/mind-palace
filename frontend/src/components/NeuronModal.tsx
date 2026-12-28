import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BrainApiError } from '../api/brainApi';
import {
  BRAIN_LOBES,
  BRAIN_LOBE_ORDER,
  NEURON_SOURCE_TYPES,
} from '../types/brain';
import type {
  BrainLobe,
  CreateNeuronPayload,
  Neuron,
  UpdateNeuronPayload,
} from '../types/brain';

export interface NeuronModalProps {
  isOpen: boolean;
  initialNeuron?: Neuron | null;
  onClose: () => void;
  onCreate: (payload: CreateNeuronPayload) => Promise<void>;
  onUpdate: (id: string, payload: UpdateNeuronPayload) => Promise<void>;
}

function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function NeuronModal({
  isOpen,
  initialNeuron = null,
  onClose,
  onCreate,
  onUpdate,
}: NeuronModalProps) {
  const isEditMode = Boolean(initialNeuron);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headingId = useId();
  const labelId = useId();
  const titleId = useId();
  const lobeId = useId();
  const sourceTypeId = useId();
  const summaryId = useId();
  const tagsId = useId();
  const tagsHintId = useId();
  const sourceUrlId = useId();
  const publishedId = useId();

  const [label, setLabel] = useState('');
  const [title, setTitle] = useState('');
  const [lobe, setLobe] = useState<BrainLobe>('FRONTAL');
  const [sourceType, setSourceType] = useState('concept');
  const [summary, setSummary] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [published, setPublished] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (initialNeuron) {
      setLabel(initialNeuron.label);
      setTitle(initialNeuron.title);
      setLobe(initialNeuron.lobe);
      setSourceType(initialNeuron.sourceType || 'concept');
      setSummary(initialNeuron.summary);
      setTagsInput(initialNeuron.tags.join(', '));
      setSourceUrl(initialNeuron.sourceUrl ?? '');
      setPublished(initialNeuron.published);
    } else {
      setLabel('');
      setTitle('');
      setLobe('FRONTAL');
      setSourceType('concept');
      setSummary('');
      setTagsInput('');
      setSourceUrl('');
      setPublished(false);
    }
    setErrorMessage(null);
    setIsSaving(false);
  }, [initialNeuron, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isOpen]);

  const sourceTypeOptions = useMemo(() => {
    if (
      initialNeuron?.sourceType &&
      !NEURON_SOURCE_TYPES.includes(initialNeuron.sourceType)
    ) {
      return [initialNeuron.sourceType, ...NEURON_SOURCE_TYPES];
    }
    return [...NEURON_SOURCE_TYPES];
  }, [initialNeuron]);

  const handleNativeClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    if (isOpen) {
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanLabel = label.trim();
    const cleanTitle = title.trim();
    const cleanSummary = summary.trim();
    const cleanUrl = sourceUrl.trim();

    if (!cleanLabel) {
      setErrorMessage('Label is required.');
      return;
    }
    if (!cleanSummary) {
      setErrorMessage('Summary is required.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const parsedTags = parseTags(tagsInput);
      if (initialNeuron) {
        await onUpdate(initialNeuron.id, {
          label: cleanLabel,
          title: cleanTitle || cleanLabel,
          summary: cleanSummary,
          lobe,
          tags: parsedTags,
          sourceType: sourceType.trim() || 'concept',
          // Passing "" clears an existing URL via backend normalizeOptionalUrl
          sourceUrl: cleanUrl,
          published,
        });
      } else {
        await onCreate({
          label: cleanLabel,
          title: cleanTitle || undefined,
          summary: cleanSummary,
          lobe,
          tags: parsedTags,
          sourceType: sourceType.trim() || 'concept',
          sourceUrl: cleanUrl || null,
          published,
        });
      }
      onClose();
    } catch (err) {
      const detail =
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : err instanceof Error
            ? err.message
            : 'Failed to save neuron.';
      setErrorMessage(detail);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleNativeClose}
      data-testid="neuron-modal"
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] p-0 shadow-2xl"
    >
      {isOpen && (
        <form
          method="post"
          action="/api/neurons"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div>
              <h1 id={headingId} className="text-base font-semibold">
                {isEditMode
                  ? `Edit Neuron · ${initialNeuron?.label}`
                  : 'Capture Note into Mind Palace'}
              </h1>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                {isEditMode
                  ? 'Update note metadata, cognitive lobe, or public visibility.'
                  : 'Anchor a new concept, book, paper, or project inside its cognitive lobe.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              ✕
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="neuron-modal-error"
              className="rounded-lg border border-[var(--error)]/60 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--foreground)]"
            >
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={labelId} className="text-xs font-medium">
                Short canvas label <span aria-hidden="true">*</span>
              </label>
              <input
                id={labelId}
                name="label"
                type="text"
                required
                maxLength={64}
                autoFocus
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                placeholder="e.g. Bayesian Priors"
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={titleId} className="text-xs font-medium">
                Full title
              </label>
              <input
                id={titleId}
                name="title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Defaults to short label"
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={lobeId} className="text-xs font-medium">
                Cognitive lobe <span aria-hidden="true">*</span>
              </label>
              <select
                id={lobeId}
                name="lobe"
                required
                value={lobe}
                onChange={(event) => setLobe(event.target.value as BrainLobe)}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
              >
                {BRAIN_LOBE_ORDER.map((lobeKey) => (
                  <option key={lobeKey} value={lobeKey}>
                    {BRAIN_LOBES[lobeKey].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={sourceTypeId} className="text-xs font-medium">
                Source type
              </label>
              <select
                id={sourceTypeId}
                name="sourceType"
                value={sourceType}
                onChange={(event) => setSourceType(event.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
              >
                {sourceTypeOptions.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={summaryId} className="text-xs font-medium">
              Summary / core takeaway <span aria-hidden="true">*</span>
            </label>
            <textarea
              id={summaryId}
              name="summary"
              required
              maxLength={1000}
              rows={3}
              value={summary}
              onChange={(event) => {
                setSummary(event.target.value);
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              placeholder="Distill the core mental model or lesson in 1–2 sentences…"
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={tagsId} className="text-xs font-medium">
                Tags
              </label>
              <span id={tagsHintId} className="text-[11px] text-[var(--muted-foreground)]">
                Comma-separated keywords
              </span>
              <input
                id={tagsId}
                name="tags"
                type="text"
                aria-describedby={tagsHintId}
                value={tagsInput}
                onChange={(event) => setTagsInput(event.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="bayes, odds, inference"
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={sourceUrlId} className="text-xs font-medium">
                Source URL
              </label>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                Optional reference link
              </span>
              <input
                id={sourceUrlId}
                name="sourceUrl"
                type="url"
                maxLength={512}
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="https://example.com/paper"
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              id={publishedId}
              name="published"
              type="checkbox"
              checked={published}
              onChange={(event) => setPublished(event.target.checked)}
              className="accent-[var(--primary)] w-4 h-4 rounded cursor-pointer"
            />
            <label htmlFor={publishedId} className="text-xs font-medium cursor-pointer">
              Published (include in public Mind Palace view)
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-medium hover:border-[var(--primary)] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {isSaving
                ? 'Saving…'
                : isEditMode
                  ? 'Save Changes'
                  : 'Capture Neuron'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
