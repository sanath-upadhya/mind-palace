import {
  MEMORY_HEAT_META,
  MEMORY_HEAT_ORDER,
  formatHeatPercent,
  formatLastReviewed,
  getShortLobeName,
  selectLobeNeedingRefresh,
} from '../lib/memoryHeat';
import type { BrainLobe, NeuronHeat, RecallHeatmap } from '../types/brain';

export interface MemoryHeatLegendBarProps {
  heatmap: RecallHeatmap | null;
  isLightTheme: boolean;
  onStartRecall?: (lobe?: BrainLobe) => void;
}

/**
 * Compact legend + refresh-priority lobe pill displayed inside the brain stage
 * when the Memory Heat overlay is active.
 */
export function MemoryHeatLegendBar({
  heatmap,
  isLightTheme,
  onStartRecall,
}: MemoryHeatLegendBarProps) {
  const priorityLobe = selectLobeNeedingRefresh(heatmap?.lobes);

  return (
    <div
      data-testid="memory-heat-legend"
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 border-b border-[var(--border)] bg-[var(--background)]/50 text-[11px] text-[var(--muted-foreground)]"
    >
      <div className="flex flex-wrap items-center gap-3" aria-label="Memory heat legend">
        {MEMORY_HEAT_ORDER.map((status) => {
          const meta = MEMORY_HEAT_META[status];
          const color = isLightTheme ? meta.lightColor : meta.darkColor;
          return (
            <span key={status} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="font-bold leading-none"
                style={{ color }}
              >
                {meta.symbol}
              </span>
              <span>{meta.shortLabel}</span>
            </span>
          );
        })}
      </div>

      {priorityLobe && (
        <div
          data-testid="memory-heat-lobe-summary"
          className="inline-flex flex-wrap items-center gap-2 ml-auto"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] text-[var(--foreground)]">
            <span className="text-[var(--muted-foreground)]">Needs refresh:</span>
            <strong className="font-semibold">{getShortLobeName(priorityLobe.lobe)}</strong>
            <span className="text-[var(--muted-foreground)]">
              {priorityLobe.dueCount > 0
                ? `(${priorityLobe.dueCount} due)`
                : priorityLobe.trackedCount > 0
                  ? `(${formatHeatPercent(priorityLobe.averageHeat)} heat)`
                  : `(${priorityLobe.untrackedCount} untracked)`}
            </span>
          </span>
          {onStartRecall && (
            <button
              type="button"
              data-testid="memory-heat-start-recall"
              onClick={() => onStartRecall(priorityLobe.lobe)}
              className="rounded-full border border-[var(--primary)]/50 bg-[var(--primary)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)]/20 transition-colors cursor-pointer"
            >
              Start Recall
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface NeuronHeatTooltipDetailsProps {
  heat: NeuronHeat;
}

/**
 * Compact memory health readout shown inside 2D and 3D hover/focus tooltips
 * when Memory Heat is enabled.
 */
export function NeuronHeatTooltipDetails({ heat }: NeuronHeatTooltipDetailsProps) {
  const meta = MEMORY_HEAT_META[heat.status] ?? MEMORY_HEAT_META.UNTRACKED;

  return (
    <div
      data-testid="tooltip-memory-heat"
      className="pt-1 mt-1 border-t border-[var(--border)] flex flex-col gap-0.5 text-[10px]"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-semibold uppercase tracking-wide ${meta.badgeClasses}`}
        >
          <span aria-hidden="true">{meta.symbol}</span>
          <span>{meta.label}</span>
        </span>
        <span className="font-mono text-[var(--foreground)] font-semibold">
          Heat {formatHeatPercent(heat.heat)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-[var(--muted-foreground)]">
        <span>{formatLastReviewed(heat.lastReviewedAt)}</span>
        <span>
          {heat.dueCount} due{heat.promptCount > 0 ? ` · ${heat.promptCount} prompt${heat.promptCount === 1 ? '' : 's'}` : ''}
        </span>
      </div>
    </div>
  );
}
