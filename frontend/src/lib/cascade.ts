import type {
  FireCascade,
  Neuron,
  QuickTriggerChip,
  ShortestPath,
  Synapse,
  TriggeredNeuron,
} from '../types/brain';
import { DEFAULT_QUICK_CHIPS } from '../types/brain';

export const BRAIN_VIEWBOX_WIDTH = 860;
export const BRAIN_VIEWBOX_HEIGHT = 520;
export const BRAIN_Y_OFFSET = -10;
export const DEFAULT_MAX_HOP2 = 7;

export interface ActiveHopNode {
  hop: 0 | 1 | 2;
  viaNeuronId: string | null;
  viaSynapse: Synapse | null;
  arrivalMs: number;
  effectiveWeight: number;
}

export interface ActiveSynapsePath {
  hop: 1 | 2;
  fromId: string;
  toId: string;
  synapse: Synapse;
  parentArrivalMs: number;
  arrivalMs: number;
  effectiveWeight: number;
}

export function canonicalSynapseKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

export function otherEndpoint(synapse: Synapse, neuronId: string): string | null {
  if (synapse.sourceId === neuronId) {
    return synapse.targetId;
  }
  if (synapse.targetId === neuronId) {
    return synapse.sourceId;
  }
  return null;
}

/**
 * Matches a natural-language topic string against loaded neurons using the same
 * precedence order as backend CascadeEngine.resolveTopic:
 * 1) exact ID match, 2) label/title substring, 3) tag overlap.
 */
export function resolveTopic(rawQuery: string, neurons: readonly Neuron[]): Neuron | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q || neurons.length === 0) {
    return null;
  }

  for (const neuron of neurons) {
    if (neuron.id.toLowerCase() === q) {
      return neuron;
    }
  }

  for (const neuron of neurons) {
    if (
      neuron.label.toLowerCase().includes(q) ||
      neuron.title.toLowerCase().includes(q)
    ) {
      return neuron;
    }
  }

  for (const neuron of neurons) {
    const tagHit = neuron.tags.some((rawTag) => {
      const tag = rawTag.trim().toLowerCase();
      return tag.length > 0 && (q.includes(tag) || tag.includes(q));
    });
    if (tagHit) {
      return neuron;
    }
  }

  return null;
}

/**
 * Computes a 2-hop firing cascade matching backend CascadeEngine.fire.
 */
export function computeCascade(
  origin: Neuron,
  neurons: readonly Neuron[],
  synapses: readonly Synapse[],
  maxHop2: number = DEFAULT_MAX_HOP2,
): FireCascade {
  const byId = new Map<string, Neuron>();
  for (const neuron of neurons) {
    byId.set(neuron.id, neuron);
  }
  byId.set(origin.id, origin);

  const visited = new Set<string>([origin.id]);

  const hop1Edges = synapses
    .filter((synapse) => {
      const other = otherEndpoint(synapse, origin.id);
      return other !== null && byId.has(other);
    })
    .sort((a, b) => b.weight - a.weight);

  const hop1: TriggeredNeuron[] = [];
  for (let i = 0; i < hop1Edges.length; i += 1) {
    const edge = hop1Edges[i];
    const nextId = otherEndpoint(edge, origin.id);
    if (nextId && !visited.has(nextId)) {
      const targetNeuron = byId.get(nextId);
      if (targetNeuron) {
        visited.add(nextId);
        hop1.push({
          neuron: targetNeuron,
          hop: 1,
          viaNeuronId: origin.id,
          viaSynapse: edge,
          effectiveWeight: edge.weight,
          arrivalMs: 380 + i * 90,
        });
      }
    }
  }

  const hop2Candidates: TriggeredNeuron[] = [];
  for (const parent of hop1) {
    const parentId = parent.neuron.id;
    for (const edge of synapses) {
      const nextId = otherEndpoint(edge, parentId);
      if (!nextId || visited.has(nextId)) {
        continue;
      }
      const targetNeuron = byId.get(nextId);
      if (!targetNeuron) {
        continue;
      }
      hop2Candidates.push({
        neuron: targetNeuron,
        hop: 2,
        viaNeuronId: parentId,
        viaSynapse: edge,
        effectiveWeight: parent.effectiveWeight * edge.weight,
        arrivalMs: parent.arrivalMs + 520,
      });
    }
  }

  hop2Candidates.sort((a, b) => b.effectiveWeight - a.effectiveWeight);

  const hop2: TriggeredNeuron[] = [];
  for (const candidate of hop2Candidates) {
    if (hop2.length >= maxHop2) {
      break;
    }
    if (!visited.has(candidate.neuron.id)) {
      visited.add(candidate.neuron.id);
      hop2.push({
        ...candidate,
        arrivalMs: candidate.arrivalMs + hop2.length * 60,
      });
    }
  }

  return {
    origin,
    hop1,
    hop2,
  };
}

/**
 * Indexes an active FireCascade into O(1) lookup maps for Canvas rendering.
 */
export function indexCascade(cascade: FireCascade | null): {
  nodeMap: Map<string, ActiveHopNode>;
  edgeMap: Map<string, ActiveSynapsePath>;
} {
  const nodeMap = new Map<string, ActiveHopNode>();
  const edgeMap = new Map<string, ActiveSynapsePath>();

  if (!cascade) {
    return { nodeMap, edgeMap };
  }

  nodeMap.set(cascade.origin.id, {
    hop: 0,
    viaNeuronId: null,
    viaSynapse: null,
    arrivalMs: 0,
    effectiveWeight: 1,
  });

  for (const item of cascade.hop1) {
    nodeMap.set(item.neuron.id, {
      hop: 1,
      viaNeuronId: item.viaNeuronId,
      viaSynapse: item.viaSynapse,
      arrivalMs: item.arrivalMs,
      effectiveWeight: item.effectiveWeight,
    });
    edgeMap.set(canonicalSynapseKey(item.viaNeuronId, item.neuron.id), {
      hop: 1,
      fromId: item.viaNeuronId,
      toId: item.neuron.id,
      synapse: item.viaSynapse,
      parentArrivalMs: 0,
      arrivalMs: item.arrivalMs,
      effectiveWeight: item.effectiveWeight,
    });
  }

  for (const item of cascade.hop2) {
    const parentArrivalMs = nodeMap.get(item.viaNeuronId)?.arrivalMs ?? 380;
    nodeMap.set(item.neuron.id, {
      hop: 2,
      viaNeuronId: item.viaNeuronId,
      viaSynapse: item.viaSynapse,
      arrivalMs: item.arrivalMs,
      effectiveWeight: item.effectiveWeight,
    });
    const key = canonicalSynapseKey(item.viaNeuronId, item.neuron.id);
    if (!edgeMap.has(key)) {
      edgeMap.set(key, {
        hop: 2,
        fromId: item.viaNeuronId,
        toId: item.neuron.id,
        synapse: item.viaSynapse,
        parentArrivalMs,
        arrivalMs: item.arrivalMs,
        effectiveWeight: item.effectiveWeight,
      });
    }
  }

  return { nodeMap, edgeMap };
}

export const PATH_STEP_MS = 520;

export interface ActivePathNode {
  stepIndex: number;
  totalHops: number;
  isFrom: boolean;
  isTo: boolean;
  arrivalMs: number;
}

export interface ActivePathEdge {
  stepIndex: number;
  fromId: string;
  toId: string;
  synapse: Synapse;
  startMs: number;
  arrivalMs: number;
}

/**
 * Computes the shortest path between two neurons over undirected weighted synapses,
 * preferring fewest hops first and tie-breaking by highest cumulative product strength.
 * Matches backend CascadeEngine.shortestPath.
 */
export function computeShortestPath(
  from: Neuron,
  to: Neuron,
  neurons: readonly Neuron[],
  synapses: readonly Synapse[],
): ShortestPath {
  if (from.id === to.id) {
    return {
      from,
      to,
      connected: true,
      neurons: [from],
      edges: [],
      totalHops: 0,
      cumulativeStrength: 1.0,
    };
  }

  const byId = new Map<string, Neuron>();
  for (const neuron of neurons) {
    byId.set(neuron.id, neuron);
  }
  if (!byId.has(from.id) || !byId.has(to.id)) {
    return {
      from,
      to,
      connected: false,
      neurons: [],
      edges: [],
      totalHops: 0,
      cumulativeStrength: 0,
    };
  }

  const adjacency = new Map<string, Synapse[]>();
  for (const edge of synapses) {
    if (byId.has(edge.sourceId) && byId.has(edge.targetId)) {
      const sList = adjacency.get(edge.sourceId) ?? [];
      sList.push(edge);
      adjacency.set(edge.sourceId, sList);
      const tList = adjacency.get(edge.targetId) ?? [];
      tList.push(edge);
      adjacency.set(edge.targetId, tList);
    }
  }

  interface PathState {
    neuronId: string;
    hops: number;
    strength: number;
  }

  const compareStates = (a: PathState, b: PathState): number => {
    if (a.hops !== b.hops) {
      return a.hops - b.hops;
    }
    if (a.strength !== b.strength) {
      return b.strength - a.strength;
    }
    return a.neuronId.localeCompare(b.neuronId);
  };

  const queue: PathState[] = [{ neuronId: from.id, hops: 0, strength: 1.0 }];
  const best = new Map<string, PathState>([[from.id, queue[0]]]);
  const prevNeuron = new Map<string, string>();
  const prevEdge = new Map<string, Synapse>();
  const settled = new Set<string>();

  while (queue.length > 0) {
    queue.sort(compareStates);
    const current = queue.shift()!;
    if (settled.has(current.neuronId)) {
      continue;
    }
    settled.add(current.neuronId);

    if (current.neuronId === to.id) {
      const pathNeurons: Neuron[] = [];
      const pathEdges: Synapse[] = [];
      let cursor: string | undefined = to.id;
      while (cursor !== undefined) {
        const node = byId.get(cursor);
        if (node) {
          pathNeurons.push(node);
        }
        const edge = prevEdge.get(cursor);
        if (edge) {
          pathEdges.push(edge);
        }
        cursor = prevNeuron.get(cursor);
      }
      pathNeurons.reverse();
      pathEdges.reverse();
      return {
        from,
        to,
        connected: true,
        neurons: pathNeurons,
        edges: pathEdges,
        totalHops: pathEdges.length,
        cumulativeStrength: current.strength,
      };
    }

    const incident = adjacency.get(current.neuronId) ?? [];
    for (const edge of incident) {
      const nextId = otherEndpoint(edge, current.neuronId);
      if (!nextId || settled.has(nextId)) {
        continue;
      }
      const nextHops = current.hops + 1;
      const nextStrength = current.strength * edge.weight;
      const existing = best.get(nextId);
      const isBetter =
        !existing ||
        nextHops < existing.hops ||
        (nextHops === existing.hops && nextStrength > existing.strength);
      if (isBetter) {
        const nextState: PathState = {
          neuronId: nextId,
          hops: nextHops,
          strength: nextStrength,
        };
        best.set(nextId, nextState);
        prevNeuron.set(nextId, current.neuronId);
        prevEdge.set(nextId, edge);
        queue.push(nextState);
      }
    }
  }

  return {
    from,
    to,
    connected: false,
    neurons: [],
    edges: [],
    totalHops: 0,
    cumulativeStrength: 0,
  };
}

/**
 * Indexes an active ShortestPath into O(1) lookup maps for 2D/3D Canvas rendering
 * with sequential arrival timings from A -> ... -> B.
 */
export function indexShortestPath(path: ShortestPath | null): {
  nodeMap: Map<string, ActivePathNode>;
  edgeMap: Map<string, ActivePathEdge>;
  cycleMs: number;
} {
  const nodeMap = new Map<string, ActivePathNode>();
  const edgeMap = new Map<string, ActivePathEdge>();

  if (!path || !path.connected || path.neurons.length === 0) {
    return { nodeMap, edgeMap, cycleMs: PATH_STEP_MS };
  }

  const totalHops = path.edges.length;
  for (let i = 0; i < path.neurons.length; i += 1) {
    const neuron = path.neurons[i];
    nodeMap.set(neuron.id, {
      stepIndex: i,
      totalHops,
      isFrom: i === 0,
      isTo: i === path.neurons.length - 1,
      arrivalMs: i * PATH_STEP_MS,
    });
  }

  for (let i = 0; i < path.edges.length; i += 1) {
    const fromNeuron = path.neurons[i];
    const toNeuron = path.neurons[i + 1];
    const edge = path.edges[i];
    if (!fromNeuron || !toNeuron) {
      continue;
    }
    edgeMap.set(canonicalSynapseKey(fromNeuron.id, toNeuron.id), {
      stepIndex: i,
      fromId: fromNeuron.id,
      toId: toNeuron.id,
      synapse: edge,
      startMs: i * PATH_STEP_MS,
      arrivalMs: (i + 1) * PATH_STEP_MS,
    });
  }

  const cycleMs = Math.max(1, totalHops) * PATH_STEP_MS + 700;
  return { nodeMap, edgeMap, cycleMs };
}

/**
 * Selects quick-trigger chips that exist in the current brain graph, falling back
 * to the first loaded neurons if custom graph data doesn't include the seeded topics.
 */
export function selectQuickChips(neurons: readonly Neuron[]): QuickTriggerChip[] {
  if (neurons.length === 0) {
    return [...DEFAULT_QUICK_CHIPS];
  }
  const matched = DEFAULT_QUICK_CHIPS.filter(
    (chip) => resolveTopic(chip.query, neurons) !== null,
  );
  if (matched.length > 0) {
    return matched;
  }
  return neurons.slice(0, 7).map((neuron) => ({
    label: neuron.label.toLowerCase(),
    query: neuron.id,
  }));
}

export function formatStrengthPercent(weight: number): string {
  return `${Math.round(weight * 100)}%`;
}

export function hexToRgba(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (trimmed.startsWith('rgb')) {
    const nums = trimmed.match(/\d+/g);
    if (nums && nums.length >= 3) {
      return `rgba(${nums[0]}, ${nums[1]}, ${nums[2]}, ${alpha})`;
    }
  }
  let hex = trimmed.replace('#', '');
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (hex.length !== 6) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  const parsed = Number.parseInt(hex, 16);
  if (Number.isNaN(parsed)) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  return `rgba(${(parsed >> 16) & 255}, ${(parsed >> 8) & 255}, ${parsed & 255}, ${alpha})`;
}

export function getEdgeControlPoint(
  a: { x: number; y: number },
  b: { x: number; y: number },
): { cx: number; cy: number } {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    cx: mx - dy * 0.12,
    cy: my + dx * 0.12,
  };
}

export function getQuadraticPoint(
  a: { x: number; y: number },
  c: { cx: number; cy: number },
  b: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const mt = 1 - clamped;
  return {
    x: mt * mt * a.x + 2 * mt * clamped * c.cx + clamped * clamped * b.x,
    y: mt * mt * a.y + 2 * mt * clamped * c.cy + clamped * clamped * b.y,
  };
}

export function getCanvasViewportTransform(width: number, height: number): {
  scale: number;
  offsetX: number;
  offsetY: number;
} {
  const scale = Math.min(width / BRAIN_VIEWBOX_WIDTH, height / BRAIN_VIEWBOX_HEIGHT);
  const offsetX = (width - BRAIN_VIEWBOX_WIDTH * scale) / 2;
  const offsetY = (height - BRAIN_VIEWBOX_HEIGHT * scale) / 2;
  return { scale, offsetX, offsetY };
}

export function hitTestNeuron(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  neurons: readonly Neuron[],
  hitRadius = 24,
): Neuron | null {
  if (rect.width <= 0 || rect.height <= 0 || neurons.length === 0) {
    return null;
  }
  const { scale, offsetX, offsetY } = getCanvasViewportTransform(rect.width, rect.height);
  const logicalX = (clientX - rect.left - offsetX) / scale;
  const logicalY = (clientY - rect.top - offsetY) / scale - BRAIN_Y_OFFSET;

  let closest: Neuron | null = null;
  let closestDist = hitRadius;
  for (const neuron of neurons) {
    const dist = Math.hypot(neuron.x - logicalX, neuron.y - logicalY);
    if (dist < closestDist) {
      closestDist = dist;
      closest = neuron;
    }
  }
  return closest;
}
