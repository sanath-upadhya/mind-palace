import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainApiError,
  clearOwnerToken,
  createNeuron,
  createRecallPrompt,
  createSynapse,
  deleteNeuron,
  deleteSynapse,
  fetchAiConfig,
  fetchBrainSnapshot,
  fetchFireCascade,
  fetchHealthStatus,
  fetchNextRecallChallenge,
  fetchRecallHeatmap,
  fetchRecallStats,
  fetchShortestPath,
  runBatchEnrichment,
  setOwnerToken,
  submitRecallAnswer,
  updateNeuron,
  verifyOwnerToken,
} from './api/brainApi';
import { BrainCanvas } from './components/BrainCanvas';

const Brain3DCanvas = lazy(() => import('./components/Brain3DCanvas'));
import { BrainEmptyErrorState } from './components/BrainEmptyErrorState';
import { ConnectBridgePanel } from './components/ConnectBridgePanel';
import { HeaderBar } from './components/HeaderBar';
import { NeuronModal } from './components/NeuronModal';
import { OwnerAuthModal } from './components/OwnerAuthModal';
import { RecallChallengePanel } from './components/RecallChallengePanel';
import { SynapticTraceInspector } from './components/SynapticTraceInspector';
import { TopicPromptBar } from './components/TopicPromptBar';
import {
  computeCascade,
  computeShortestPath,
  resolveTopic,
  selectQuickChips,
} from './lib/cascade';
import { indexHeatmapByNeuron } from './lib/memoryHeat';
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
  RecallHeatmap,
  RecallStats,
  ShortestPath,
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
  const [authEnabled, setAuthEnabled] = useState<boolean>(false);
  const [isOwnerAuthenticated, setIsOwnerAuthenticated] = useState<boolean>(true);
  const [isOwnerAuthModalOpen, setIsOwnerAuthModalOpen] = useState<boolean>(false);
  const [isFiring, setIsFiring] = useState<boolean>(false);
  const [waveNonce, setWaveNonce] = useState<number>(0);
  const [motionPaused, setMotionPaused] = useState<boolean>(false);
  const [viewDimension, setViewDimension] = useState<'2d' | '3d'>('2d');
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

  // Shortest-Path Connect Mode state
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [connectToId, setConnectToId] = useState<string | null>(null);
  const [shortestPath, setShortestPath] = useState<ShortestPath | null>(null);
  const [isPathLoading, setIsPathLoading] = useState<boolean>(false);
  const [pathError, setPathError] = useState<string | null>(null);

  // Memory Heat / Decay Overlay state
  const [memoryHeatEnabled, setMemoryHeatEnabled] = useState<boolean>(false);
  const [heatmap, setHeatmap] = useState<RecallHeatmap | null>(null);

  const fireRequestSeqRef = useRef(0);
  const recallRequestSeqRef = useRef(0);
  const pathRequestSeqRef = useRef(0);
  const heatmapRequestSeqRef = useRef(0);
  const activeOriginIdRef = useRef<string | null>(null);

  const isReadOnly = authEnabled && !isOwnerAuthenticated;
  const effectivePublishedOnly = isReadOnly || publishedOnly;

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

  const heatmapByNeuron = useMemo(() => indexHeatmapByNeuron(heatmap), [heatmap]);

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
        const [brainData, aiData, healthData] = await Promise.all([
          fetchBrainSnapshot({ publishedOnly, signal }),
          fetchAiConfig({ signal }).catch(() => null),
          fetchHealthStatus({ signal }).catch(() => null),
        ]);

        if (signal?.aborted) {
          return;
        }

        let resolvedReadOnly = false;
        if (healthData) {
          setAuthEnabled(healthData.authEnabled);
          setIsOwnerAuthenticated(healthData.authenticated);
          resolvedReadOnly = healthData.authEnabled && !healthData.authenticated;
          if (resolvedReadOnly) {
            clearOwnerToken();
          }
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
          publishedOnly: resolvedReadOnly || publishedOnly,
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
      const effectivePublished = overridePublishedOnly ?? effectivePublishedOnly;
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
    [effectivePublishedOnly],
  );

  const loadRecallChallenge = useCallback(
    async (excludePromptId?: string, overridePublishedOnly?: boolean) => {
      const seq = recallRequestSeqRef.current + 1;
      recallRequestSeqRef.current = seq;
      setIsRecallLoading(true);
      setRecallError(null);
      setRecallResult(null);
      setRecallCascade(null);
      setRecallHintVisible(false);

      const queryPublishedOnly = overridePublishedOnly ?? effectivePublishedOnly;

      try {
        const [nextPrompt, latestStats] = await Promise.all([
          fetchNextRecallChallenge({
            publishedOnly: queryPublishedOnly,
            excludePromptId,
          }),
          fetchRecallStats({ publishedOnly: queryPublishedOnly }),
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
    [effectivePublishedOnly],
  );

  useEffect(() => {
    if (mode === 'recall') {
      void loadRecallChallenge();
    }
  }, [mode, loadRecallChallenge]);

  const loadRecallHeatmap = useCallback(
    async (overridePublishedOnly?: boolean) => {
      const seq = heatmapRequestSeqRef.current + 1;
      heatmapRequestSeqRef.current = seq;
      const queryPublishedOnly = overridePublishedOnly ?? effectivePublishedOnly;
      try {
        const data = await fetchRecallHeatmap({ publishedOnly: queryPublishedOnly });
        if (seq === heatmapRequestSeqRef.current) {
          setHeatmap(data);
        }
      } catch {
        // Keep the last loaded heatmap (or null) on transient errors.
      }
    },
    [effectivePublishedOnly],
  );

  useEffect(() => {
    if (memoryHeatEnabled) {
      void loadRecallHeatmap();
    }
  }, [memoryHeatEnabled, loadRecallHeatmap]);

  useEffect(() => {
    if (mode !== 'connect') {
      return;
    }
    if (!connectFromId || !connectToId || !snapshot) {
      setShortestPath(null);
      setIsPathLoading(false);
      setPathError(null);
      return;
    }

    const fromNeuron = neuronsById.get(connectFromId);
    const toNeuron = neuronsById.get(connectToId);
    if (!fromNeuron || !toNeuron) {
      setShortestPath(null);
      setIsPathLoading(false);
      setPathError('One of the selected topics is not available in this view.');
      return;
    }

    const seq = pathRequestSeqRef.current + 1;
    pathRequestSeqRef.current = seq;
    setIsPathLoading(true);
    setPathError(null);

    const controller = new AbortController();
    void fetchShortestPath(connectFromId, connectToId, {
      publishedOnly: effectivePublishedOnly,
      signal: controller.signal,
    })
      .then((apiPath) => {
        if (seq !== pathRequestSeqRef.current) {
          return;
        }
        if (!apiPath) {
          setShortestPath(null);
          setPathError('Could not find one or both topics in this view.');
          setStatusReadout('Connect Mode: topic not found');
          return;
        }
        setShortestPath(apiPath);
        setWaveNonce((prev) => prev + 1);
        setStatusReadout(
          apiPath.connected
            ? `Bridge: ${apiPath.from.label} → ${apiPath.to.label} (${apiPath.totalHops} ${apiPath.totalHops === 1 ? 'hop' : 'hops'})`
            : `No bridge between ${apiPath.from.label} and ${apiPath.to.label}`,
        );
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (seq !== pathRequestSeqRef.current) {
          return;
        }
        const fallback = computeShortestPath(
          fromNeuron,
          toNeuron,
          snapshot.neurons,
          snapshot.synapses,
        );
        setShortestPath(fallback);
        setWaveNonce((prev) => prev + 1);
        setStatusReadout(
          fallback.connected
            ? `Bridge: ${fallback.from.label} → ${fallback.to.label} (${fallback.totalHops} ${fallback.totalHops === 1 ? 'hop' : 'hops'}, cached graph)`
            : `No bridge between ${fallback.from.label} and ${fallback.to.label}`,
        );
      })
      .finally(() => {
        if (seq === pathRequestSeqRef.current) {
          setIsPathLoading(false);
        }
      });

    return () => controller.abort();
  }, [connectFromId, connectToId, effectivePublishedOnly, mode, neuronsById, snapshot]);

  const handleUnauthorizedMutation = useCallback(
    (err: unknown) => {
      if (err instanceof BrainApiError && err.status === 401) {
        clearOwnerToken();
        setAuthEnabled(true);
        setIsOwnerAuthenticated(false);
        setIsNeuronModalOpen(false);
        setEditingNeuron(null);
        setIsOwnerAuthModalOpen(true);
        void refreshBrainGraph(activeOriginIdRef.current, true).catch(() => undefined);
      }
    },
    [refreshBrainGraph],
  );

  const handleOwnerSignIn = useCallback(
    async (candidateToken: string) => {
      const verified = await verifyOwnerToken(candidateToken);
      setOwnerToken(candidateToken);
      setAuthEnabled(verified.authEnabled || true);
      setIsOwnerAuthenticated(true);
      setPublishedOnly(false);
      await refreshBrainGraph(activeOriginIdRef.current, false);
      if (mode === 'recall') {
        await loadRecallChallenge(undefined, false);
      }
    },
    [loadRecallChallenge, mode, refreshBrainGraph],
  );

  const handleOwnerSignOut = useCallback(() => {
    clearOwnerToken();
    setIsOwnerAuthenticated(false);
    setIsNeuronModalOpen(false);
    setEditingNeuron(null);
    setEnrichmentError(null);
    void refreshBrainGraph(activeOriginIdRef.current, true).catch(() => undefined);
    if (mode === 'recall') {
      void loadRecallChallenge(undefined, true);
    }
  }, [loadRecallChallenge, mode, refreshBrainGraph]);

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
      } else if (nextMode === 'connect') {
        setRecallResult(null);
        setRecallCascade(null);
        setStatusReadout(
          connectFromId && connectToId && shortestPath
            ? shortestPath.connected
              ? `Bridge: ${shortestPath.from.label} → ${shortestPath.to.label} (${shortestPath.totalHops} ${shortestPath.totalHops === 1 ? 'hop' : 'hops'})`
              : `No bridge between ${shortestPath.from.label} and ${shortestPath.to.label}`
            : 'Connect Mode: select From (A) and To (B)',
        );
      }
    },
    [cascade, connectFromId, connectToId, mode, shortestPath],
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
        const result = await fetchFireCascade(trimmed, {
          publishedOnly: effectivePublishedOnly,
        });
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
    [effectivePublishedOnly, mode, snapshot],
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
          { publishedOnly: effectivePublishedOnly },
        );

        setRecallResult(answer);
        setRecallStats(answer.stats);
        if (memoryHeatEnabled) {
          void loadRecallHeatmap();
        }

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
    [
      effectivePublishedOnly,
      isRecallSubmitting,
      loadRecallHeatmap,
      memoryHeatEnabled,
      recallChallenge,
      recallResult,
      snapshot,
    ],
  );

  const handleSelectNeuron = useCallback(
    (neuron: Neuron) => {
      if (mode === 'recall') {
        void handleSubmitRecallGuess(neuron);
        return;
      }
      if (mode === 'connect') {
        if (!connectFromId) {
          setConnectFromId(neuron.id);
          setStatusReadout(`From (A): ${neuron.label} — now pick To (B)`);
        } else {
          setConnectToId(neuron.id);
          setStatusReadout(`Tracing bridge to ${neuron.label}…`);
        }
        return;
      }
      void handleFireTopic(neuron.id);
    },
    [connectFromId, handleFireTopic, handleSubmitRecallGuess, mode],
  );

  const handleSwapBridge = useCallback(() => {
    setConnectFromId(connectToId);
    setConnectToId(connectFromId);
  }, [connectFromId, connectToId]);

  const handleResetBridge = useCallback(() => {
    setConnectFromId(null);
    setConnectToId(null);
    setShortestPath(null);
    setPathError(null);
    setStatusReadout('Connect Mode: select From (A) and To (B)');
  }, []);

  const handleSelectNeuronId = useCallback(
    (neuronId: string) => {
      void handleFireTopic(neuronId);
    },
    [handleFireTopic],
  );

  const handleReplayWave = useCallback(() => {
    setWaveNonce((prev) => prev + 1);
    if (mode === 'connect' && shortestPath?.connected) {
      setStatusReadout(
        `Bridge: ${shortestPath.from.label} → ${shortestPath.to.label} (${shortestPath.totalHops} ${shortestPath.totalHops === 1 ? 'hop' : 'hops'})`,
      );
      return;
    }
    const activeWave = mode === 'recall' ? recallCascade : cascade;
    if (activeWave) {
      setStatusReadout(`Firing: ${activeWave.origin.label}`);
    }
  }, [cascade, mode, recallCascade, shortestPath]);

  const handleCreateNeuron = useCallback(
    async (payload: CreateNeuronPayload) => {
      try {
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
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [handleUnauthorizedMutation, mode, publishedOnly, refreshBrainGraph],
  );

  const handleUpdateNeuron = useCallback(
    async (id: string, payload: UpdateNeuronPayload) => {
      try {
        const updated = await updateNeuron(id, payload);
        const nextPublishedOnly =
          publishedOnly && !updated.published ? false : publishedOnly;
        if (nextPublishedOnly !== publishedOnly) {
          setPublishedOnly(false);
        }
        await refreshBrainGraph(updated.id, nextPublishedOnly);
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [handleUnauthorizedMutation, publishedOnly, refreshBrainGraph],
  );

  const handleDeleteNeuron = useCallback(
    async (neuron: Neuron) => {
      try {
        await deleteNeuron(neuron.id);
        if (activeOriginIdRef.current === neuron.id) {
          activeOriginIdRef.current = null;
        }
        await refreshBrainGraph(null);
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [handleUnauthorizedMutation, refreshBrainGraph],
  );

  const handleCreateSynapse = useCallback(
    async (payload: CreateSynapsePayload) => {
      try {
        await createSynapse(payload);
        await refreshBrainGraph(payload.sourceId);
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [handleUnauthorizedMutation, refreshBrainGraph],
  );

  const handleDeleteSynapse = useCallback(
    async (sourceId: string, targetId: string) => {
      try {
        await deleteSynapse(sourceId, targetId);
        await refreshBrainGraph(activeOriginIdRef.current ?? sourceId);
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [handleUnauthorizedMutation, refreshBrainGraph],
  );

  const handleCreateRecallPrompt = useCallback(
    async (payload: CreateRecallPromptPayload) => {
      try {
        await createRecallPrompt(payload);
        void fetchRecallStats({ publishedOnly: effectivePublishedOnly })
          .then((freshStats) => setRecallStats(freshStats))
          .catch(() => undefined);
        if (memoryHeatEnabled) {
          void loadRecallHeatmap();
        }
      } catch (err) {
        handleUnauthorizedMutation(err);
        throw err;
      }
    },
    [effectivePublishedOnly, handleUnauthorizedMutation, loadRecallHeatmap, memoryHeatEnabled],
  );

  const pendingCount = useMemo(
    () =>
      (snapshot?.neurons ?? []).filter((n) => n.enrichmentStatus === 'PENDING').length,
    [snapshot],
  );

  const handleEnrichPending = useCallback(async () => {
    if (isEnriching || isReadOnly) {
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
      handleUnauthorizedMutation(err);
      const detail =
        err instanceof BrainApiError
          ? (err.detail ?? err.message)
          : 'Batch enrichment failed.';
      setEnrichmentError(detail);
    } finally {
      setIsEnriching(false);
    }
  }, [handleUnauthorizedMutation, isEnriching, isReadOnly, refreshBrainGraph]);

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
        onEnrichPending={
          isReadOnly
            ? undefined
            : () => {
                void handleEnrichPending();
              }
        }
        mode={mode}
        onChangeMode={handleChangeMode}
        onOpenCapture={() => {
          if (isReadOnly) {
            return;
          }
          setEditingNeuron(null);
          setIsNeuronModalOpen(true);
        }}
        publishedOnly={effectivePublishedOnly}
        onTogglePublishedOnly={setPublishedOnly}
        isReadOnly={isReadOnly}
        authEnabled={authEnabled}
        isOwnerAuthenticated={isOwnerAuthenticated}
        onOpenOwnerSignIn={() => setIsOwnerAuthModalOpen(true)}
        onOwnerSignOut={handleOwnerSignOut}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme((prev) => !prev)}
      />

      {enrichmentError && !isReadOnly && (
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
              publishedOnly={effectivePublishedOnly}
              onShowAllTopics={isReadOnly ? undefined : () => setPublishedOnly(false)}
              onOpenCapture={
                isReadOnly
                  ? undefined
                  : () => {
                      setEditingNeuron(null);
                      setIsNeuronModalOpen(true);
                    }
              }
              onRetry={() => {
                void loadBrain();
              }}
            />
          )}

          {loadState === 'ready' && snapshot && hasNeurons && (() => {
            const viewToggle = (
              <div className="inline-flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="memory-heat-toggle"
                  aria-pressed={memoryHeatEnabled}
                  onClick={() => setMemoryHeatEnabled((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    memoryHeatEnabled
                      ? 'border-teal-500/60 bg-teal-500/15 text-teal-700 dark:text-teal-300'
                      : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)]/50'
                  }`}
                >
                  <span aria-hidden="true">◉</span>
                  <span>Memory Heat</span>
                </button>

                <div
                  role="group"
                  aria-label="Brain view dimension"
                  data-testid="brain-view-toggle"
                  className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px] font-medium shrink-0"
                >
                  <button
                    type="button"
                    aria-pressed={viewDimension === '2d'}
                    onClick={() => setViewDimension('2d')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      viewDimension === '2d'
                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    2D
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewDimension === '3d'}
                    onClick={() => setViewDimension('3d')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      viewDimension === '3d'
                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    3D
                  </button>
                </div>
              </div>
            );

            return viewDimension === '3d' ? (
              <Suspense
                fallback={
                  <div
                    data-testid="brain-3d-loading"
                    className="rounded-2xl border border-[var(--border)] bg-[var(--card)] flex-1 min-h-[420px] flex items-center justify-center text-xs text-[var(--muted-foreground)]"
                  >
                    Loading 3D anatomical brain…
                  </div>
                }
              >
                <Brain3DCanvas
                  neurons={snapshot.neurons}
                  synapses={snapshot.synapses}
                  cascade={displayedCascade}
                  shortestPath={mode === 'connect' ? shortestPath : null}
                  connectFromId={mode === 'connect' ? connectFromId : null}
                  connectToId={mode === 'connect' ? connectToId : null}
                  mode={mode}
                  statusReadout={statusReadout}
                  waveNonce={waveNonce}
                  motionPaused={motionPaused}
                  isLightTheme={isLightTheme}
                  onSelectNeuron={handleSelectNeuron}
                  headerControls={viewToggle}
                  memoryHeatEnabled={memoryHeatEnabled}
                  heatmap={heatmap}
                  onStartRecall={() => handleChangeMode('recall')}
                  onSwitchTo2D={() => setViewDimension('2d')}
                />
              </Suspense>
            ) : (
              <BrainCanvas
                neurons={snapshot.neurons}
                synapses={snapshot.synapses}
                cascade={displayedCascade}
                shortestPath={mode === 'connect' ? shortestPath : null}
                connectFromId={mode === 'connect' ? connectFromId : null}
                connectToId={mode === 'connect' ? connectToId : null}
                mode={mode}
                statusReadout={statusReadout}
                waveNonce={waveNonce}
                motionPaused={motionPaused}
                isLightTheme={isLightTheme}
                onSelectNeuron={handleSelectNeuron}
                headerControls={viewToggle}
                memoryHeatEnabled={memoryHeatEnabled}
                heatmap={heatmap}
                onStartRecall={() => handleChangeMode('recall')}
              />
            );
          })()}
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
        ) : mode === 'connect' ? (
          <ConnectBridgePanel
            neurons={snapshot?.neurons ?? []}
            fromId={connectFromId}
            toId={connectToId}
            shortestPath={shortestPath}
            isLoading={isPathLoading}
            errorMessage={pathError}
            onChangeFrom={(id) => {
              setConnectFromId(id);
              if (!id) {
                setShortestPath(null);
              }
            }}
            onChangeTo={(id) => {
              setConnectToId(id);
              if (!id) {
                setShortestPath(null);
              }
            }}
            onSwap={handleSwapBridge}
            onReset={handleResetBridge}
            onInspectNeuron={handleSelectNeuronId}
          />
        ) : (
          <SynapticTraceInspector
            cascade={loadState === 'ready' && hasNeurons ? cascade : null}
            neuronsById={neuronsById}
            allNeurons={snapshot?.neurons}
            onSelectNeuronId={handleSelectNeuronId}
            onEditNeuron={
              isReadOnly
                ? undefined
                : (neuron) => {
                    setEditingNeuron(neuron);
                    setIsNeuronModalOpen(true);
                  }
            }
            onDeleteNeuron={isReadOnly ? undefined : handleDeleteNeuron}
            onCreateSynapse={isReadOnly ? undefined : handleCreateSynapse}
            onDeleteSynapse={isReadOnly ? undefined : handleDeleteSynapse}
            onCreateRecallPrompt={isReadOnly ? undefined : handleCreateRecallPrompt}
            memoryHeatEnabled={memoryHeatEnabled}
            originHeat={
              cascade ? (heatmapByNeuron.get(cascade.origin.id) ?? null) : null
            }
          />
        )}
      </main>

      <NeuronModal
        isOpen={!isReadOnly && isNeuronModalOpen}
        initialNeuron={editingNeuron}
        onClose={() => {
          setIsNeuronModalOpen(false);
          setEditingNeuron(null);
        }}
        onCreate={handleCreateNeuron}
        onUpdate={handleUpdateNeuron}
      />

      <OwnerAuthModal
        isOpen={isOwnerAuthModalOpen}
        onClose={() => setIsOwnerAuthModalOpen(false)}
        onSignIn={handleOwnerSignIn}
      />
    </div>
  );
}

export default App;
