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

export interface ShortestPath {
  from: Neuron;
  to: Neuron;
  connected: boolean;
  neurons: Neuron[];
  edges: Synapse[];
  totalHops: number;
  cumulativeStrength: number;
}

export interface AiConfig {
  embeddingProvider: string;
  threaderProvider: string;
}

export interface HealthAuthStatus {
  status: string;
  authEnabled: boolean;
  authenticated: boolean;
  publishedOnly: boolean;
}

export interface NeuronEnrichmentResult {
  neuron: Neuron;
  embeddingUpdated: boolean;
  candidatesEvaluated: number;
  createdSynapses: Synapse[];
}

export interface EnrichmentFailure {
  neuronId: string;
  error: string;
}

export interface BatchEnrichmentResult {
  embeddingProvider: string;
  threaderProvider: string;
  totalPending: number;
  enrichedCount: number;
  failedCount: number;
  synapsesCreated: number;
  results: NeuronEnrichmentResult[];
  failures: EnrichmentFailure[];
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

export type WorkspaceMode = 'trigger' | 'recall' | 'connect';

export interface RecallStats {
  totalPrompts: number;
  masteredPrompts: number;
  duePrompts: number;
  averageMastery: number;
  currentGlobalStreak: number;
  totalAttempts: number;
  totalCorrect: number;
}

export type MemoryHeatStatus = 'STRONG' | 'FADING' | 'DUE' | 'UNTRACKED';

export interface NeuronHeat {
  neuronId: string;
  lobe: BrainLobe;
  heat: number;
  status: MemoryHeatStatus;
  promptCount: number;
  dueCount: number;
  bestStreak: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
}

export interface LobeHeatSummary {
  lobe: BrainLobe;
  averageHeat: number;
  trackedCount: number;
  dueCount: number;
  untrackedCount: number;
}

export interface RecallHeatmap {
  generatedAt: string;
  neurons: NeuronHeat[];
  lobes: LobeHeatSummary[];
}

export interface RecallPrompt {
  id: string;
  prompt: string;
  answerNeuronId: string;
  hint: string;
  streak: number;
  bestStreak: number;
  attempts: number;
  correctCount: number;
  masteryScore: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
}

export interface NextRecallChallenge {
  promptId: string;
  prompt: string;
  hint: string;
  streak: number;
  bestStreak: number;
  attempts: number;
  correctCount: number;
  masteryScore: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  stats: RecallStats;
}

export interface RecallAnswerResult {
  promptId: string;
  correct: boolean;
  guessedNeuronId: string;
  expectedNeuronId: string | null;
  hint: string;
  feedback: string;
  streak: number;
  bestStreak: number;
  attempts: number;
  correctCount: number;
  masteryScore: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  cascade: FireCascade | null;
  stats: RecallStats;
}

export interface CreateNeuronPayload {
  label: string;
  title?: string;
  summary: string;
  lobe: BrainLobe;
  tags?: string[];
  sourceType?: string;
  sourceUrl?: string | null;
  published: boolean;
}

export interface UpdateNeuronPayload {
  label?: string;
  title?: string;
  summary?: string;
  lobe?: BrainLobe;
  x?: number;
  y?: number;
  tags?: string[];
  sourceType?: string;
  sourceUrl?: string | null;
  published?: boolean;
  enrichmentStatus?: EnrichmentStatus;
}

export interface CreateSynapsePayload {
  sourceId: string;
  targetId: string;
  weight: number;
  kind: string;
  explanation: string;
}

export interface CreateRecallPromptPayload {
  prompt: string;
  answerNeuronId: string;
  hint: string;
}

export interface SubmitRecallAnswerPayload {
  promptId: string;
  neuronId: string;
}

export const NEURON_SOURCE_TYPES: readonly string[] = [
  'concept',
  'book',
  'paper',
  'game',
  'film',
  'project',
  'article',
  'note',
] as const;

export const SYNAPSE_KIND_SUGGESTIONS: readonly string[] = [
  'Analogy',
  'Math',
  'Core',
  'Strategy',
  'Arch',
  'Source',
  'Model',
  'Infra',
  'Concept',
  'Theme',
  'Security',
] as const;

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
