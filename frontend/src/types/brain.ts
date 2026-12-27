export type BrainLobe =
  | 'FRONTAL'
  | 'PARIETAL'
  | 'TEMPORAL'
  | 'OCCIPITAL'
  | 'CEREBELLUM';

export type EnrichmentStatus = 'READY' | 'PENDING' | 'MANUAL';

export interface Neuron {
  id: string;
  label: string;
  title: string;
  summary: string;
  lobe: BrainLobe;
  x: number;
  y: number;
  tags: string[];
  sourceType: string;
  sourceUrl: string | null;
  published: boolean;
  enrichmentStatus: EnrichmentStatus;
}

export interface Synapse {
  sourceId: string;
  targetId: string;
  weight: number;
  kind: string;
  explanation: string;
}

export interface BrainSnapshot {
  neurons: Neuron[];
  synapses: Synapse[];
}

export interface TriggeredNeuron {
  neuron: Neuron;
  hop: number;
  viaNeuronId: string;
  viaSynapse: Synapse;
  effectiveWeight: number;
  arrivalMs: number;
}

export interface FireCascade {
  origin: Neuron;
  hop1: TriggeredNeuron[];
  hop2: TriggeredNeuron[];
}

export interface AiConfig {
  embeddingProvider: string;
  threaderProvider: string;
}

export interface LobeMeta {
  key: BrainLobe;
  label: string;
  shortLabel: string;
  token: string;
  fallbackColor: string;
}

export const BRAIN_LOBE_ORDER: readonly BrainLobe[] = [
  'FRONTAL',
  'PARIETAL',
  'TEMPORAL',
  'OCCIPITAL',
  'CEREBELLUM',
] as const;

export const BRAIN_LOBES: Record<BrainLobe, LobeMeta> = {
  FRONTAL: {
    key: 'FRONTAL',
    label: 'Frontal Lobe (Strategy & Decisions)',
    shortLabel: 'Frontal · Strategy',
    token: '--chart-1',
    fallbackColor: '#fb7185',
  },
  PARIETAL: {
    key: 'PARIETAL',
    label: 'Parietal Lobe (Systems & Consensus)',
    shortLabel: 'Parietal · Systems',
    token: '--chart-2',
    fallbackColor: '#38bdf8',
  },
  TEMPORAL: {
    key: 'TEMPORAL',
    label: 'Temporal Lobe (Stories, Books & Film)',
    shortLabel: 'Temporal · Stories',
    token: '--chart-3',
    fallbackColor: '#fbbf24',
  },
  OCCIPITAL: {
    key: 'OCCIPITAL',
    label: 'Occipital Lobe (ML & Prediction)',
    shortLabel: 'Occipital · Models/AI',
    token: '--chart-4',
    fallbackColor: '#a78bfa',
  },
  CEREBELLUM: {
    key: 'CEREBELLUM',
    label: 'Cerebellum (Engineering Craft)',
    shortLabel: 'Cerebellum · Craft',
    token: '--chart-5',
    fallbackColor: '#34d399',
  },
};

export interface QuickTriggerChip {
  label: string;
  query: string;
}

export const DEFAULT_QUICK_CHIPS: readonly QuickTriggerChip[] = [
  { label: 'poker', query: 'poker' },
  { label: 'cricket', query: 'cricket' },
  { label: 'raft', query: 'raft' },
  { label: 'churn of ages', query: 'churn' },
  { label: 'clock sync', query: 'ptp' },
  { label: 'memento', query: 'memento' },
  { label: 'ai agents', query: 'agents' },
] as const;
