import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainApiError,
  fetchAiConfig,
  fetchBrainSnapshot,
  fetchFireCascade,
} from './api/brainApi';
import { BrainCanvas } from './components/BrainCanvas';
import { BrainEmptyErrorState } from './components/BrainEmptyErrorState';
import { HeaderBar } from './components/HeaderBar';
import { SynapticTraceInspector } from './components/SynapticTraceInspector';
import { TopicPromptBar } from './components/TopicPromptBar';
import { computeCascade, resolveTopic, selectQuickChips } from './lib/cascade';
import type { AiConfig, BrainSnapshot, FireCascade, Neuron } from './types/brain';

const DEFAULT_BOOT_TOPIC = 'poker';

export function App() {
  const [snapshot, setSnapshot] = useState<BrainSnapshot | null>(null);
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null);
  const [cascade, setCascade] = useState<FireCascade | null>(null);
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

  const fireRequestSeqRef = useRef(0);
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
        setStatusReadout(`Firing: ${resolvedCascade.origin.label}`);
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

  const handleFireTopic = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed || !snapshot) {
        return;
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
        // Fallback to client-side cascade calculation if the graph snapshot is already loaded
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
    [publishedOnly, snapshot],
  );

  const handleSelectNeuron = useCallback(
    (neuron: Neuron) => {
      void handleFireTopic(neuron.id);
    },
    [handleFireTopic],
  );

  const handleSelectNeuronId = useCallback(
    (neuronId: string) => {
      void handleFireTopic(neuronId);
    },
    [handleFireTopic],
  );

  const handleReplayWave = useCallback(() => {
    setWaveNonce((prev) => prev + 1);
    if (cascade) {
      setStatusReadout(`Firing: ${cascade.origin.label}`);
    }
  }, [cascade]);

  const hasNeurons = Boolean(snapshot && snapshot.neurons.length > 0);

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
        publishedOnly={publishedOnly}
        onTogglePublishedOnly={setPublishedOnly}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme((prev) => !prev)}
      />

      <main
        id="brain-workspace"
        tabIndex={-1}
        className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0"
      >
        <div className="lg:col-span-8 p-4 sm:p-5 flex flex-col gap-3 min-w-0">
          <TopicPromptBar
            quickChips={quickChips}
            activeOriginId={cascade?.origin.id ?? null}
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
              onRetry={() => {
                void loadBrain();
              }}
            />
          )}

          {loadState === 'ready' && snapshot && hasNeurons && (
            <BrainCanvas
              neurons={snapshot.neurons}
              synapses={snapshot.synapses}
              cascade={cascade}
              statusReadout={statusReadout}
              waveNonce={waveNonce}
              motionPaused={motionPaused}
              isLightTheme={isLightTheme}
              onSelectNeuron={handleSelectNeuron}
            />
          )}
        </div>

        <SynapticTraceInspector
          cascade={loadState === 'ready' && hasNeurons ? cascade : null}
          neuronsById={neuronsById}
          onSelectNeuronId={handleSelectNeuronId}
        />
      </main>
    </div>
  );
}

export default App;
