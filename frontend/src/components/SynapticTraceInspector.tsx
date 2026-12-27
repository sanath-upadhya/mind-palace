import { formatStrengthPercent } from '../lib/cascade';
import { BRAIN_LOBES } from '../types/brain';
import type { FireCascade, Neuron } from '../types/brain';

export interface SynapticTraceInspectorProps {
  cascade: FireCascade | null;
  neuronsById: ReadonlyMap<string, Neuron>;
  onSelectNeuronId: (neuronId: string) => void;
}

export function SynapticTraceInspector({
  cascade,
  neuronsById,
  onSelectNeuronId,
}: SynapticTraceInspectorProps) {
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

  return (
    <aside
      aria-label="Synaptic Trace Inspector"
      data-testid="synaptic-trace-inspector"
      className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 overflow-y-auto flex flex-col gap-4"
    >
      {/* Origin Neuron Header */}
      <div className="pb-3.5 border-b border-[var(--border)] space-y-2">
        <div className="text-xs text-[var(--muted-foreground)] flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: `var(${originLobe.token})` }}
          />
          <span>{originLobe.label}</span>
        </div>

        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold leading-snug">{origin.title}</h2>
          <span className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] shrink-0">
            {origin.sourceType}
          </span>
        </div>

        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {origin.summary}
        </p>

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
      </div>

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
                <button
                  key={item.neuron.id}
                  type="button"
                  onClick={() => onSelectNeuronId(item.neuron.id)}
                  className="trace-item w-full text-left rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 hover:border-[var(--primary)] transition-colors space-y-1.5"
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
