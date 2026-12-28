import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainApiError,
  createNeuron,
  createRecallPrompt,
  createSynapse,
  deleteNeuron,
  deleteSynapse,
  fetchAiConfig,
  fetchBrainSnapshot,
  fetchFireCascade,
  fetchNextRecallChallenge,
  fetchRecallStats,
  runBatchEnrichment,
  submitRecallAnswer,
  updateNeuron,
} from './api/brainApi';
import { BrainCanvas } from './components/BrainCanvas';
import { BrainEmptyErrorState } from './components/BrainEmptyErrorState';
import { HeaderBar } from './components/HeaderBar';
import { NeuronModal } from './components/NeuronModal';
import { RecallChallengePanel } from './components/RecallChallengePanel';
import { SynapticTraceInspector } from './components/SynapticTraceInspector';
import { TopicPromptBar } from './components/TopicPromptBar';
import { computeCascade, resolveTopic, selectQuickChips } from './lib/cascade';
import type {
  AiConfig,
  BrainSnapshot,
  CreateNeuronPayload,
  CreateRecallPromptPayload,
  CreateSynapsePayload,
  FireCascade,
  Neuron,
  NextRecallChallenge,
  RecallAnswerResult,
  RecallStats,
  UpdateNeuronPayload,
  WorkspaceMode,
} from './types/brain';

const DEFAULT_BOOT_TOPIC = 'poker';

export function App() {
  const [snapshot, setSnapshot] = useState<BrainSnapshot | null>(null);
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null);
  const [cascade, setCascade] = useState<FireCascade | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('trigger');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusReadout, setStatusReadout] = useState<string>('Loading neural graph…');
  const [publishedOnly, setPublishedOnly] = useState<boolean>(false);
  const [isFiring, setIsFiring] = useState<boolean>(false);
  const [waveNonce, setWaveNonce] = useState<number>(0);
  const [motionPaused, setMotionPaused] = useState<boolean>(false);
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() => {
    if (typeof document === 'undefined') {
      return false;
    }
    return document.documentElement.classList.contains('light');
  });

  // Capture / Edit Neuron Modal & AI Batch Enrichment state
  const [isNeuronModalOpen, setIsNeuronModalOpen] = useState<boolean>(false);
  const [editingNeuron, setEditingNeuron] = useState<Neuron | null>(null);
  const [isEnriching, setIsEnriching] = useState<boolean>(false);
  const [enrichmentError, setEnrichmentError] = useState<string | null>(null);

  // Active Recall Mode state
  const [recallChallenge, setRecallChallenge] = useState<NextRecallChallenge | null>(
    null,
  );
  const [recallStats, setRecallStats] = useState<RecallStats | null>(null);
  const [recallResult, setRecallResult] = useState<RecallAnswerResult | null>(null);
  const [recallCascade, setRecallCascade] = useState<FireCascade | null>(null);
  const [recallHintVisible, setRecallHintVisible] = useState<boolean>(false);
  const [isRecallLoading, setIsRecallLoading] = useState<boolean>(false);
  const [isRecallSubmitting, setIsRecallSubmitting] = useState<boolean>(false);
  const [recallError, setRecallError] = useState<string | null>(null);

  const fireRequestSeqRef = useRef(0);
  const recallRequestSeqRef = useRef(0);
  const activeOriginIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.classList.toggle('light', isLightTheme);
  }, [isLightTheme]);

  const neuronsById = useMemo(() => {
    const map = new Map<string, Neuron>();
    for (const neuron of snapshot?.neurons ?? []) {
      map.set(neuron.id, neuron);
    }
    return map;
  }, [snapshot]);

  const quickChips = useMemo(
    () => selectQuickChips(snapshot?.neurons ?? []),
    [snapshot],
  );

  const loadBrain = useCallback(
    async (signal?: AbortSignal) => {
      setLoadState('loading');
      setErrorMessage(null);
      setStatusReadout('Loading neural graph…');

      try {
        const [brainData, aiData] = await Promise.all([
          fetchBrainSnapshot({ publishedOnly, signal }),
          fetchAiConfig({ signal }).catch(() => null),
        ]);

        if (signal?.aborted) {
          return;
        }

        setSnapshot(brainData);
        if (aiData) {
          setAiConfig(aiData);
        }

        if (brainData.neurons.length === 0) {
          setCascade(null);
          activeOriginIdRef.current = null;
          setStatusReadout('No neurons available');
          setLoadState('ready');
          return;
        }

        const preferredTopic =
          (activeOriginIdRef.current &&
            resolveTopic(activeOriginIdRef.current, brainData.neurons)?.id) ??
          resolveTopic(DEFAULT_BOOT_TOPIC, brainData.neurons)?.id ??
          brainData.neurons[0].id;

        const apiCascade = await fetchFireCascade(preferredTopic, {
          publishedOnly,
          signal,
        }).catch(() => null);

        if (signal?.aborted) {
          return;
        }

        const resolvedCascade =
          apiCascade ??
          computeCascade(
            resolveTopic(preferredTopic, brainData.neurons) ?? brainData.neurons[0],
            brainData.neurons,
            brainData.synapses,
          );

        activeOriginIdRef.current = resolvedCascade.origin.id;
        setCascade(resolvedCascade);
        setWaveNonce((prev) => prev + 1);
        setStatusReadout((prev) =>
          prev.startsWith('Recall Mode:')
            ? prev
            : `Firing: ${resolvedCascade.origin.label}`,
        );
        setLoadState('ready');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof BrainApiError
            ? err.message
            : 'Failed to load neural brain snapshot from the backend.';
        setErrorMessage(message);
        setStatusReadout('Backend offline');
        setLoadState('error');
      }
    },
    [publishedOnly],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadBrain(controller.signal);
    return () => controller.abort();
  }, [loadBrain]);

  const refreshBrainGraph = useCallback(
    async (
      preferredOriginId?: string | null,
      overridePublishedOnly?: boolean,
    ): Promise<void> => {
      const effectivePublished = overridePublishedOnly ?? publishedOnly;
      const freshSnapshot = await fetchBrainSnapshot({
        publishedOnly: effectivePublished,
      });
      setSnapshot(freshSnapshot);
      setLoadState('ready');
      setErrorMessage(null);

      if (freshSnapshot.neurons.length === 0) {
        setCascade(null);
        activeOriginIdRef.current = null;
        setStatusReadout('No neurons available');
        return;
      }

      const targetId =
        (preferredOriginId &&
          (freshSnapshot.neurons.find((n) => n.id === preferredOriginId)?.id ??
            resolveTopic(preferredOriginId, freshSnapshot.neurons)?.id)) ??
        (activeOriginIdRef.current &&
          freshSnapshot.neurons.find((n) => n.id === activeOriginIdRef.current)?.id) ??
        resolveTopic(DEFAULT_BOOT_TOPIC, freshSnapshot.neurons)?.id ??
        freshSnapshot.neurons[0].id;

      const apiCascade = await fetchFireCascade(targetId, {
        publishedOnly: effectivePublished,
      }).catch(() => null);

      const fallbackOrigin =
        freshSnapshot.neurons.find((n) => n.id === targetId) ??
        freshSnapshot.neurons[0];
      const nextCascade =
        apiCascade ??
        computeCascade(fallbackOrigin, freshSnapshot.neurons, freshSnapshot.synapses);

      activeOriginIdRef.current = nextCascade.origin.id;
      setCascade(nextCascade);
      setWaveNonce((prev) => prev + 1);
      setStatusReadout(`Firing: ${nextCascade.origin.label}`);
    },
    [publishedOnly],
  );

  const loadRecallChallenge = useCallback(
    async (excludePromptId?: string) => {
      const seq = recallRequestSeqRef.current + 1;
      recallRequestSeqRef.current = seq;
      setIsRecallLoading(true);
      setRecallError(null);
      setRecallResult(null);
      setRecallCascade(null);
      setRecallHintVisible(false);

      try {
        const [nextPrompt, latestStats] = await Promise.all([
          fetchNextRecallChallenge({ publishedOnly, excludePromptId }),
          fetchRecallStats({ publishedOnly }),
        ]);

        if (seq !== recallRequestSeqRef.current) {
          return;
        }

        setRecallChallenge(nextPrompt);
        setRecallStats(nextPrompt?.stats ?? latestStats);
        setStatusReadout(
          nextPrompt
            ? 'Recall Mode: click the matching neuron'
            : 'Recall Mode: no prompts available',
        );
      } catch (err) {
        if (seq !== recallRequestSeqRef.current) {
          return;
        }
        const detail =
          err instanceof BrainApiError
            ? (err.detail ?? err.message)
            : 'Could not load Active Recall challenge.';
        setRecallError(detail);
        setStatusReadout('Recall Mode: error');
      } finally {
        if (seq === recallRequestSeqRef.current) {
          setIsRecallLoading(false);
        }
      }
    },
    [publishedOnly],
  );

  useEffect(() => {
    if (mode === 'recall') {
      void loadRecallChallenge();
    }
  }, [mode, loadRecallChallenge]);

  const handleChangeMode = useCallback(
    (nextMode: WorkspaceMode) => {
      if (nextMode === mode) {
        return;
      }
      setMode(nextMode);
      if (nextMode === 'trigger') {
        setRecallResult(null);
        setRecallCascade(null);
        if (cascade) {
          setStatusReadout(`Firing: ${cascade.origin.label}`);
        }
      }
    },
    [cascade, mode],
  );

  const handleFireTopic = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed || !snapshot) {
        return;
      }

      if (mode !== 'trigger') {
        setMode('trigger');
        setRecallResult(null);
        setRecallCascade(null);
      }

      const seq = fireRequestSeqRef.current + 1;
      fireRequestSeqRef.current = seq;
      setIsFiring(true);

      try {
        const result = await fetchFireCascade(trimmed, { publishedOnly });
        if (seq !== fireRequestSeqRef.current) {
          return;
        }

        if (!result) {
          setStatusReadout(`No neuron matched "${trimmed}"`);
          return;
        }

        activeOriginIdRef.current = result.origin.id;
        setCascade(result);
        setWaveNonce((prev) => prev + 1);
        setStatusReadout(`Firing: ${result.origin.label}`);
      } catch {
        if (seq !== fireRequestSeqRef.current) {
          return;
        }
        const localMatch = resolveTopic(trimmed, snapshot.neurons);
        if (localMatch) {
          const fallbackCascade = computeCascade(
            localMatch,
            snapshot.neurons,
            snapshot.synapses,
          );
          activeOriginIdRef.current = fallbackCascade.origin.id;
          setCascade(fallbackCascade);
          setWaveNonce((prev) => prev + 1);
          setStatusReadout(`Firing: ${fallbackCascade.origin.label} (cached graph)`);
        } else {
          setStatusReadout(`No neuron matched "${trimmed}"`);
        }
      } finally {
        if (seq === fireRequestSeqRef.current) {
          setIsFiring(false);
        }
      }
    },
    [mode, publishedOnly, snapshot],
  );

  const handleSubmitRecallGuess = useCallback(
    async (neuron: Neuron) => {
      if (!recallChallenge || isRecallSubmitting || recallResult?.correct) {
        return;
      }

      setIsRecallSubmitting(true);
      setRecallError(null);

      try {
        const answer = await submitRecallAnswer(
          {
            promptId: recallChallenge.promptId,
            neuronId: neuron.id,
          },
          { publishedOnly },
        );

        setRecallResult(answer);
        setRecallStats(answer.stats);

        if (answer.correct) {
          const resolvedCascade =
            answer.cascade ??
            (snapshot
              ? computeCascade(neuron, snapshot.neurons, snapshot.synapses)
              : null);
          setRecallCascade(resolvedCascade);
          if (resolvedCascade) {
            activeOriginIdRef.current = resolvedCascade.origin.id;
            setCascade(resolvedCascade);
            setWaveNonce((prev) => prev + 1);
          }
          setStatusReadout(`Correct! Firing: ${neuron.label}`);
        } else {
          setRecallCascade(null);
          setRecallHintVisible(true);
          setStatusReadout(`Not ${neuron.label} — check hint & retry`);
        }
      } catch (err) {
        const detail =
          err instanceof BrainApiError
            ? (err.detail ?? err.message)
            : 'Failed to evaluate recall answer.';
        setRecallError(detail);
      } finally {
        setIsRecallSubmitting(false);
      }
    },
    [isRecallSubmitting, publishedOnly, recallChallenge, recallResult, snapshot],
  );

  const handleSelectNeuron = useCallback(
    (neuron: Neuron) => {
      if (mode === 'recall') {
        void handleSubmitRecallGuess(neuron);
        return;
      }
      void handleFireTopic(neuron.id);
    },
    [handleFireTopic, handleSubmitRecallGuess, mode],
  );

  const handleSelectNeuronId = useCallback(
    (neuronId: string) => {
      void handleFireTopic(neuronId);
    },
    [handleFireTopic],
  );

  const handleReplayWave = useCallback(() => {
    setWaveNonce((prev) => prev + 1);
    const activeWave = mode === 'recall' ? recallCascade : cascade;
    if (activeWave) {
      setStatusReadout(`Firing: ${activeWave.origin.label}`);
    }
  }, [cascade, mode, recallCascade]);

  const handleCreateNeuron = useCallback(
    async (payload: CreateNeuronPayload) => {
      const created = await createNeuron(payload);
      const nextPublishedOnly =
        publishedOnly && !created.published ? false : publishedOnly;
      if (nextPublishedOnly !== publishedOnly) {
        setPublishedOnly(false);
      }
      if (mode !== 'trigger') {
        setMode('trigger');
        setRecallResult(null);
        setRecallCascade(null);
      }
      await refreshBrainGraph(created.id, nextPublishedOnly);
    },
    [mode, publishedOnly, refreshBrainGraph],
  );

  const handleUpdateNeuron = useCallback(
    async (id: string, payload: UpdateNeuronPayload) => {
      const updated = await updateNeuron(id, payload);
      const nextPublishedOnly =
        publishedOnly && !updated.published ? false : publishedOnly;
      if (nextPublishedOnly !== publishedOnly) {
        setPublishedOnly(false);
      }
      await refreshBrainGraph(updated.id, nextPublishedOnly);
    },
    [publishedOnly, refreshBrainGraph],
  );

  const handleDeleteNeuron = useCallback(
    async (neuron: Neuron) => {
      await deleteNeuron(neuron.id);
      if (activeOriginIdRef.current === neuron.id) {
        activeOriginIdRef.current = null;
      }
      await refreshBrainGraph(null);
    },
    [refreshBrainGraph],
  );

  const handleCreateSynapse = useCallback(
    async (payload: CreateSynapsePayload) => {
      await createSynapse(payload);
      await refreshBrainGraph(payload.sourceId);
    },
    [refreshBrainGraph],
  );

  const handleDeleteSynapse = useCallback(
    async (sourceId: string, targetId: string) => {
      await deleteSynapse(sourceId, targetId);
      await refreshBrainGraph(activeOriginIdRef.current ?? sourceId);
    },
    [refreshBrainGraph],
  );

  const handleCreateRecallPrompt = useCallback(
    async (payload: CreateRecallPromptPayload) => {
      await createRecallPrompt(payload);
      void fetchRecallStats({ publishedOnly })
        .then((freshStats) => setRecallStats(freshStats))
        .catch(() => undefined);
    },
    [publishedOnly],
  );

  const pendingCount = useMemo(
    () =>
      (snapshot?.neurons ?? []).filter((n) => n.enrichmentStatus === 'PENDING').length,
    [snapshot],
  );

  const handleEnrichPending = useCallback(async () => {
    if (isEnriching) {
      return;
    }
    setIsEnriching(true);
    setEnrichmentError(null);
    try {
      const result = await runBatchEnrichment();
      await refreshBrainGraph(activeOriginIdRef.current);
      setStatusReadout(
        `Enriched ${result.enrichedCount} ${result.enrichedCount === 1 ? 'topic' : 'topics'} (+${result.synapsesCreated} ${result.synapsesCreated === 1 ? 'synapse' : 'synapses'})`,
      );
    } catch (err) {
      const detail =
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : 'Batch enrichment failed.';
      setEnrichmentError(detail);
    } finally {
      setIsEnriching(false);
    }
  }, [isEnriching, refreshBrainGraph]);

  const hasNeurons = Boolean(snapshot && snapshot.neurons.length > 0);
  const displayedCascade = mode === 'recall' ? recallCascade : cascade;

  return (
    <div className="bg-[var(--background)] text-[var(--foreground)] antialiased min-h-screen flex flex-col">
      <a
        href="#brain-workspace"
        className="visually-hidden focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-[var(--primary)] focus:text-[var(--primary-foreground)] focus:text-xs focus:font-semibold"
      >
        Skip to brain workspace
      </a>

      <HeaderBar
        neuronCount={snapshot?.neurons.length ?? 0}
        synapseCount={snapshot?.synapses.length ?? 0}
        isLoaded={loadState === 'ready'}
        aiConfig={aiConfig}
        pendingCount={pendingCount}
        isEnriching={isEnriching}
        onEnrichPending={() => {
          void handleEnrichPending();
        }}
        mode={mode}
        onChangeMode={handleChangeMode}
        onOpenCapture={() => {
          setEditingNeuron(null);
          setIsNeuronModalOpen(true);
        }}
        publishedOnly={publishedOnly}
        onTogglePublishedOnly={setPublishedOnly}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme((prev) => !prev)}
      />

      {enrichmentError && (
        <div
          role="alert"
          data-testid="enrichment-error-banner"
          className="border-b border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 sm:px-6 py-2 text-xs text-[var(--warning)] flex items-center justify-between gap-3"
        >
          <span>AI enrichment unavailable: {enrichmentError}</span>
          <button
            type="button"
            onClick={() => setEnrichmentError(null)}
            className="px-2 py-0.5 rounded border border-[var(--warning)]/40 hover:bg-[var(--warning)]/20 transition-colors shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <main
        id="brain-workspace"
        tabIndex={-1}
        className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0"
      >
        <div className="lg:col-span-8 p-4 sm:p-5 flex flex-col gap-3 min-w-0">
          <TopicPromptBar
            quickChips={quickChips}
            activeOriginId={displayedCascade?.origin.id ?? null}
            disabled={loadState !== 'ready' || !hasNeurons}
            isFiring={isFiring}
            onFireTopic={(query) => {
              void handleFireTopic(query);
            }}
            onReplayWave={handleReplayWave}
            motionPaused={motionPaused}
            onToggleMotionPaused={() => setMotionPaused((prev) => !prev)}
          />

          {loadState === 'loading' && (
            <BrainEmptyErrorState
              kind="loading"
              onRetry={() => {
                void loadBrain();
              }}
            />
          )}

          {loadState === 'error' && (
            <BrainEmptyErrorState
              kind="error"
              errorMessage={errorMessage}
              onRetry={() => {
                void loadBrain();
              }}
            />
          )}

          {loadState === 'ready' && !hasNeurons && (
            <BrainEmptyErrorState
              kind="empty"
              publishedOnly={publishedOnly}
              onShowAllTopics={() => setPublishedOnly(false)}
              onOpenCapture={() => {
                setEditingNeuron(null);
                setIsNeuronModalOpen(true);
              }}
              onRetry={() => {
                void loadBrain();
              }}
            />
          )}

          {loadState === 'ready' && snapshot && hasNeurons && (
            <BrainCanvas
              neurons={snapshot.neurons}
              synapses={snapshot.synapses}
              cascade={displayedCascade}
              mode={mode}
              statusReadout={statusReadout}
              waveNonce={waveNonce}
              motionPaused={motionPaused}
              isLightTheme={isLightTheme}
              onSelectNeuron={handleSelectNeuron}
            />
          )}
        </div>

        {mode === 'recall' ? (
          <RecallChallengePanel
            challenge={recallChallenge}
            stats={recallStats}
            lastResult={recallResult}
            isLoading={isRecallLoading}
            isSubmitting={isRecallSubmitting}
            errorMessage={recallError}
            hintVisible={recallHintVisible}
            neuronsById={neuronsById}
            onToggleHint={() => setRecallHintVisible((prev) => !prev)}
            onRetryCurrent={() => {
              setRecallResult(null);
              setStatusReadout('Recall Mode: click the matching neuron');
            }}
            onAdvancePrompt={(excludeId) => {
              void loadRecallChallenge(excludeId);
            }}
            onReloadRecall={() => {
              void loadRecallChallenge();
            }}
            onInspectCascade={() => handleChangeMode('trigger')}
          />
        ) : (
          <SynapticTraceInspector
            cascade={loadState === 'ready' && hasNeurons ? cascade : null}
            neuronsById={neuronsById}
            allNeurons={snapshot?.neurons}
            onSelectNeuronId={handleSelectNeuronId}
            onEditNeuron={(neuron) => {
              setEditingNeuron(neuron);
              setIsNeuronModalOpen(true);
            }}
            onDeleteNeuron={handleDeleteNeuron}
            onCreateSynapse={handleCreateSynapse}
            onDeleteSynapse={handleDeleteSynapse}
            onCreateRecallPrompt={handleCreateRecallPrompt}
          />
        )}
      </main>

      <NeuronModal
        isOpen={isNeuronModalOpen}
        initialNeuron={editingNeuron}
        onClose={() => {
          setIsNeuronModalOpen(false);
          setEditingNeuron(null);
        }}
        onCreate={handleCreateNeuron}
        onUpdate={handleUpdateNeuron}
      />
    </div>
  );
}

export default App;
