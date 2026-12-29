import { useId, useMemo, useState } from 'react';
import { formatStrengthPercent } from '../lib/cascade';
import { BRAIN_LOBES } from '../types/brain';
import type { Neuron, ShortestPath } from '../types/brain';

export interface ConnectBridgePanelProps {
  neurons: readonly Neuron[];
  fromId: string | null;
  toId: string | null;
  shortestPath: ShortestPath | null;
  isLoading: boolean;
  errorMessage: string | null;
  onChangeFrom: (neuronId: string | null) => void;
  onChangeTo: (neuronId: string | null) => void;
  onSwap: () => void;
  onReset: () => void;
  onInspectNeuron?: (neuronId: string) => void;
}

interface TopicPickerProps {
  label: string;
  badge: string;
  placeholder: string;
  neurons: readonly Neuron[];
  selectedId: string | null;
  onSelect: (neuronId: string | null) => void;
  testIdPrefix: string;
}

function TopicPicker({
  label,
  badge,
  placeholder,
  neurons,
  selectedId,
  onSelect,
  testIdPrefix,
}: TopicPickerProps) {
  const inputId = useId();
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  const selectedNeuron = useMemo(
    () => (selectedId ? neurons.find((n) => n.id === selectedId) ?? null : null),
    [neurons, selectedId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return neurons;
    }
    return neurons.filter(
      (n) =>
        n.id.toLowerCase().includes(q) ||
        n.label.toLowerCase().includes(q) ||
        n.title.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [neurons, search]);

  return (
    <div className="space-y-1.5 relative">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={inputId} className="font-semibold flex items-center gap-1.5">
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md border border-[var(--primary)]/50 bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] font-bold">
            {badge}
          </span>
          <span>{label}</span>
        </label>
        {selectedNeuron && (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setSearch('');
            }}
            className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {selectedNeuron && !isOpen ? (
        <button
          type="button"
          id={inputId}
          data-testid={`${testIdPrefix}-selected`}
          onClick={() => {
            setSearch('');
            setIsOpen(true);
          }}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: `var(${BRAIN_LOBES[selectedNeuron.lobe].token})` }}
            />
            <span className="font-semibold text-[var(--foreground)] truncate">
              {selectedNeuron.title}
            </span>
          </span>
          <span className="text-[10px] text-[var(--muted-foreground)] shrink-0">
            Change
          </span>
        </button>
      ) : (
        <div className="space-y-1">
          <input
            id={inputId}
            type="search"
            data-testid={`${testIdPrefix}-input`}
            value={search}
            onFocus={() => setIsOpen(true)}
            onChange={(event) => {
              setSearch(event.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setIsOpen(false);
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-[var(--placeholder)] focus:border-[var(--primary)]"
          />

          {isOpen && (
            <div
              role="listbox"
              aria-label={`${label} options`}
              data-testid={`${testIdPrefix}-options`}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-lg max-h-44 overflow-y-auto divide-y divide-[var(--border)]/60 z-20"
            >
              {filtered.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[var(--muted-foreground)]">
                  No matching topics.
                </div>
              ) : (
                filtered.map((neuron) => {
                  const isSelected = neuron.id === selectedId;
                  return (
                    <button
                      key={neuron.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelect(neuron.id);
                        setSearch('');
                        setIsOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--primary)]/15 text-[var(--foreground)]'
                          : 'hover:bg-[var(--background)] text-[var(--foreground)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: `var(${BRAIN_LOBES[neuron.lobe].token})` }}
                        />
                        <span className="truncate font-medium">{neuron.title}</span>
                      </span>
                      <span className="text-[10px] text-[var(--muted-foreground)] shrink-0">
                        {neuron.label}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ConnectBridgePanel({
  neurons,
  fromId,
  toId,
  shortestPath,
  isLoading,
  errorMessage,
  onChangeFrom,
  onChangeTo,
  onSwap,
  onReset,
  onInspectNeuron,
}: ConnectBridgePanelProps) {
  const canSwapOrReset = Boolean(fromId || toId);

  return (
    <aside
      aria-label="Shortest-Path Bridge Inspector"
      data-testid="connect-bridge-panel"
      className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 overflow-y-auto flex flex-col gap-4"
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Bridge Inspector</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSwap}
              disabled={!fromId && !toId}
              data-testid="bridge-swap-button"
              aria-label="Swap From and To topics"
              className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium disabled:opacity-40 transition-colors cursor-pointer"
            >
              Swap ⇄
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={!canSwapOrReset && !shortestPath}
              data-testid="bridge-reset-button"
              className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          Search below or click neurons directly on the 2D or 3D brain to trace the
          shortest, strongest associative bridge.
        </p>
      </div>

      {/* From & To Pickers */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--background)]/50 p-3.5 space-y-3">
        <TopicPicker
          label="From"
          badge="A"
          placeholder="Search starting topic… e.g. poker"
          neurons={neurons}
          selectedId={fromId}
          onSelect={onChangeFrom}
          testIdPrefix="bridge-from"
        />

        <TopicPicker
          label="To"
          badge="B"
          placeholder="Search target topic… e.g. memento"
          neurons={neurons}
          selectedId={toId}
          onSelect={onChangeTo}
          testIdPrefix="bridge-to"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          data-testid="bridge-error-alert"
          className="rounded-xl border border-[var(--error)]/50 bg-[var(--error)]/10 p-3 text-xs text-[var(--foreground)]"
        >
          {errorMessage}
        </div>
      )}

      {isLoading && (
        <div
          data-testid="bridge-loading"
          className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-xs text-[var(--muted-foreground)] text-center"
        >
          Tracing shortest synaptic bridge…
        </div>
      )}

      {!isLoading && !errorMessage && (!fromId || !toId) && (
        <div
          data-testid="bridge-empty-prompt"
          className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/40 p-4 text-xs text-[var(--muted-foreground)] leading-relaxed space-y-1.5"
        >
          <p className="font-medium text-[var(--foreground)]">
            {!fromId && !toId
              ? 'Choose Topic A and Topic B'
              : !fromId
                ? 'Choose starting Topic A'
                : 'Choose target Topic B'}
          </p>
          <p>
            Tip: Click any two neurons on the brain canvas to fill the slots
            automatically.
          </p>
        </div>
      )}

      {!isLoading && !errorMessage && shortestPath && !shortestPath.connected && (
        <div
          data-testid="bridge-disconnected"
          className="rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/10 p-4 text-xs space-y-1.5"
        >
          <p className="font-semibold text-[var(--foreground)]">
            No synaptic bridge found
          </p>
          <p className="text-[var(--muted-foreground)] leading-relaxed">
            <strong>{shortestPath.from.title}</strong> and{' '}
            <strong>{shortestPath.to.title}</strong> are currently in disconnected
            components of the visible graph.
          </p>
        </div>
      )}

      {!isLoading && !errorMessage && shortestPath && shortestPath.connected && (
        <div data-testid="bridge-result" className="space-y-3">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[11px] text-[var(--muted-foreground)]">Total hops</div>
              <div
                data-testid="bridge-hop-count"
                className="text-lg font-bold font-mono text-[var(--foreground)]"
              >
                {shortestPath.totalHops}{' '}
                <span className="text-xs font-normal text-[var(--muted-foreground)]">
                  {shortestPath.totalHops === 1 ? 'hop' : 'hops'}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="text-[11px] text-[var(--muted-foreground)]">
                Combined strength
              </div>
              <div
                data-testid="bridge-strength"
                className="text-lg font-bold font-mono text-[var(--primary)]"
              >
                {formatStrengthPercent(shortestPath.cumulativeStrength)}
              </div>
            </div>
          </div>

          {/* Step-by-step bridge chain */}
          <ol
            aria-label="Shortest path steps"
            data-testid="bridge-steps-list"
            className="space-y-2"
          >
            {shortestPath.neurons.map((neuron, index) => {
              const lobe = BRAIN_LOBES[neuron.lobe];
              const isStart = index === 0;
              const isEnd = index === shortestPath.neurons.length - 1;
              const outgoingEdge =
                index < shortestPath.edges.length ? shortestPath.edges[index] : null;

              return (
                <li key={`${neuron.id}-${index}`} className="space-y-2">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-semibold text-[var(--muted-foreground)]">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: `var(${lobe.token})` }}
                        />
                        <span>
                          {isStart && isEnd
                            ? 'Same Topic (A = B)'
                            : isStart
                              ? 'Start · A'
                              : isEnd
                                ? `End · B`
                                : `Step ${index}`}
                        </span>
                        <span className="font-normal">· {lobe.shortLabel}</span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                        {neuron.title}
                      </div>
                    </div>

                    {onInspectNeuron && (
                      <button
                        type="button"
                        onClick={() => onInspectNeuron(neuron.id)}
                        className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)] shrink-0 cursor-pointer"
                      >
                        Inspect
                      </button>
                    )}
                  </div>

                  {outgoingEdge && (
                    <div className="ml-3 pl-3 border-l-2 border-[var(--primary)]/60 py-1 space-y-0.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-block px-1.5 py-0.2 rounded border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[10px] font-semibold text-[var(--foreground)]">
                          {outgoingEdge.kind}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--primary)] font-semibold">
                          {formatStrengthPercent(outgoingEdge.weight)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
                        {outgoingEdge.explanation}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </aside>
  );
}
