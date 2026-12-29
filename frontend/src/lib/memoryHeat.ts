import type {
  BrainLobe,
  LobeHeatSummary,
  MemoryHeatStatus,
  NeuronHeat,
  RecallHeatmap,
} from '../types/brain';

export interface HeatVisualMeta {
  status: MemoryHeatStatus;
  label: string;
  shortLabel: string;
  symbol: string;
  darkColor: string;
  lightColor: string;
  badgeClasses: string;
}

/**
 * Color-blind-friendly (Okabe-Ito inspired) palette and paired glyph symbols
 * so Strong / Fading / Due / Untracked remain distinguishable without relying on red/green hue.
 */
export const MEMORY_HEAT_META: Record<MemoryHeatStatus, HeatVisualMeta> = {
  STRONG: {
    status: 'STRONG',
    label: 'Strong',
    shortLabel: 'Strong',
    symbol: '●',
    darkColor: '#2dd4bf',
    lightColor: '#0f766e',
    badgeClasses: 'border-teal-500/50 bg-teal-500/15 text-teal-700 dark:text-teal-300',
  },
  FADING: {
    status: 'FADING',
    label: 'Fading',
    shortLabel: 'Fading',
    symbol: '◐',
    darkColor: '#fbbf24',
    lightColor: '#b45309',
    badgeClasses: 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  DUE: {
    status: 'DUE',
    label: 'Due',
    shortLabel: 'Due',
    symbol: '◎',
    darkColor: '#fb923c',
    lightColor: '#c2410c',
    badgeClasses: 'border-orange-500/60 bg-orange-500/15 text-orange-800 dark:text-orange-300',
  },
  UNTRACKED: {
    status: 'UNTRACKED',
    label: 'Untracked',
    shortLabel: 'Untracked',
    symbol: '○',
    darkColor: '#64748b',
    lightColor: '#94a3b8',
    badgeClasses:
      'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]',
  },
};

export const MEMORY_HEAT_ORDER: readonly MemoryHeatStatus[] = [
  'STRONG',
  'FADING',
  'DUE',
  'UNTRACKED',
] as const;

export function getHeatColor(status: MemoryHeatStatus, isLightTheme: boolean): string {
  const meta = MEMORY_HEAT_META[status] ?? MEMORY_HEAT_META.UNTRACKED;
  return isLightTheme ? meta.lightColor : meta.darkColor;
}

export function formatHeatPercent(heat: number): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(heat) ? heat : 0));
  return `${Math.round(clamped * 100)}%`;
}

export function formatLastReviewed(iso: string | null, nowMs: number = Date.now()): string {
  if (!iso) {
    return 'Never reviewed';
  }
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) {
    return 'Unknown';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) {
    return 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr}h ago`;
  }
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function indexHeatmapByNeuron(
  heatmap: RecallHeatmap | null | undefined,
): Map<string, NeuronHeat> {
  const map = new Map<string, NeuronHeat>();
  if (!heatmap?.neurons) {
    return map;
  }
  for (const entry of heatmap.neurons) {
    map.set(entry.neuronId, entry);
  }
  return map;
}

/**
 * Selects the lobe that most needs an Active Recall refresh:
 * 1) Highest dueCount
 * 2) Lowest averageHeat among lobes with tracked neurons
 * 3) Highest untrackedCount if nothing is tracked yet
 */
export function selectLobeNeedingRefresh(
  lobes: readonly LobeHeatSummary[] | undefined,
): LobeHeatSummary | null {
  if (!lobes || lobes.length === 0) {
    return null;
  }

  const withDue = lobes.filter((l) => l.dueCount > 0);
  if (withDue.length > 0) {
    return [...withDue].sort((a, b) => {
      if (b.dueCount !== a.dueCount) {
        return b.dueCount - a.dueCount;
      }
      return a.averageHeat - b.averageHeat;
    })[0];
  }

  const tracked = lobes.filter((l) => l.trackedCount > 0);
  if (tracked.length > 0) {
    return [...tracked].sort((a, b) => a.averageHeat - b.averageHeat)[0];
  }

  const withUntracked = lobes.filter((l) => l.untrackedCount > 0);
  if (withUntracked.length > 0) {
    return [...withUntracked].sort((a, b) => b.untrackedCount - a.untrackedCount)[0];
  }

  return lobes[0];
}

export function getShortLobeName(lobe: BrainLobe): string {
  switch (lobe) {
    case 'FRONTAL':
      return 'Frontal';
    case 'PARIETAL':
      return 'Parietal';
    case 'TEMPORAL':
      return 'Temporal';
    case 'OCCIPITAL':
      return 'Occipital';
    case 'CEREBELLUM':
      return 'Cerebellum';
  }
}
