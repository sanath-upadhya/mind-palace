import { describe, expect, it } from 'vitest';
import {
  BRAIN_VIEWBOX_HEIGHT,
  BRAIN_VIEWBOX_WIDTH,
  BRAIN_Y_OFFSET,
  PATH_STEP_MS,
  canonicalSynapseKey,
  computeCascade,
  computeShortestPath,
  formatStrengthPercent,
  getQuadraticPoint,
  hexToRgba,
  hitTestNeuron,
  indexCascade,
  indexShortestPath,
  resolveTopic,
  selectQuickChips,
} from '../cascade';
import { TEST_NEURONS, TEST_SYNAPSES } from '../../test/fixtures';

describe('cascade & topic matching helpers', () => {
  it('resolves topics by exact ID, label/title substring, and tag overlap', () => {
    expect(resolveTopic('POKER', TEST_NEURONS)?.id).toBe('poker');
    expect(resolveTopic('quorum consensus', TEST_NEURONS)?.id).toBe('raft');
    expect(resolveTopic('dark forest', TEST_NEURONS)?.id).toBe('threebody');
    expect(resolveTopic('clock sync', TEST_NEURONS)?.id).toBe('ptp');
    expect(resolveTopic('   ', TEST_NEURONS)).toBeNull();
    expect(resolveTopic('quantum-teleportation', TEST_NEURONS)).toBeNull();
  });

  it('computes sorted 2-hop cascades with arrival timings and effective weights', () => {
    const poker = TEST_NEURONS[0];
    const cascade = computeCascade(poker, TEST_NEURONS, TEST_SYNAPSES);

    expect(cascade.origin.id).toBe('poker');
    expect(cascade.hop1.map((item) => item.neuron.id)).toEqual([
      'ev',
      'imperfect',
      'raft',
    ]);
    expect(cascade.hop1.map((item) => item.arrivalMs)).toEqual([380, 470, 560]);

    // Hop 2 sorted by parent.weight * edge.weight:
    // ev->cricket (0.8736), imperfect->threebody (0.8272), raft->ddia (0.6696), raft->ptp (0.5832)
    expect(cascade.hop2.map((item) => item.neuron.id)).toEqual([
      'cricket',
      'threebody',
      'ddia',
      'ptp',
    ]);
    expect(cascade.hop2[0].viaNeuronId).toBe('ev');
    expect(cascade.hop2[0].effectiveWeight).toBeCloseTo(0.96 * 0.91, 4);
    expect(cascade.hop2[0].arrivalMs).toBe(380 + 520);
  });

  it('caps secondary echoes to maxHop2 and avoids revisiting hop1 nodes', () => {
    const poker = TEST_NEURONS[0];
    const extraTriangles = [
      ...TEST_SYNAPSES,
      {
        sourceId: 'ev',
        targetId: 'imperfect',
        weight: 0.99,
        kind: 'Bridge',
        explanation: 'Already in hop 1, should not be duplicated in hop 2.',
      },
    ];
    const cascade = computeCascade(poker, TEST_NEURONS, extraTriangles, 2);

    expect(cascade.hop2).toHaveLength(2);
    expect(cascade.hop2.map((h) => h.neuron.id)).toEqual(['cricket', 'threebody']);
  });

  it('indexes cascade nodes and undirected synapse keys regardless of JSON object identity', () => {
    const poker = TEST_NEURONS[0];
    const rawCascade = computeCascade(poker, TEST_NEURONS, TEST_SYNAPSES);
    const deserializedCascade = JSON.parse(JSON.stringify(rawCascade));

    const { nodeMap, edgeMap } = indexCascade(deserializedCascade);
    expect(nodeMap.get('poker')?.hop).toBe(0);
    expect(nodeMap.get('ev')?.hop).toBe(1);
    expect(nodeMap.get('cricket')?.hop).toBe(2);

    const hop1Edge = edgeMap.get(canonicalSynapseKey('ev', 'poker'));
    expect(hop1Edge?.fromId).toBe('poker');
    expect(hop1Edge?.toId).toBe('ev');
    expect(hop1Edge?.hop).toBe(1);
  });

  it('selects quick chips present in the graph or falls back to available neurons', () => {
    const chips = selectQuickChips(TEST_NEURONS);
    expect(chips.map((c) => c.query)).toEqual(['poker', 'cricket', 'raft', 'ptp']);

    const customChips = selectQuickChips([
      {
        ...TEST_NEURONS[0],
        id: 'Compilers',
        label: 'Compilers',
        title: 'LLVM & Compilers',
        tags: ['llvm'],
      },
    ]);
    expect(customChips).toEqual([{ label: 'compilers', query: 'Compilers' }]);
  });

  it('formats strength percentages, colors, quadratic points, and hit-tests neurons accurately', () => {
    expect(formatStrengthPercent(0.956)).toBe('96%');
    expect(hexToRgba('#38bdf8', 0.5)).toBe('rgba(56, 189, 248, 0.5)');
    expect(hexToRgba('rgb(10, 20, 30)', 0.25)).toBe('rgba(10, 20, 30, 0.25)');

    const mid = getQuadraticPoint({ x: 0, y: 0 }, { cx: 50, cy: 100 }, { x: 100, y: 0 }, 0.5);
    expect(mid).toEqual({ x: 50, y: 50 });

    const rect = {
      left: 0,
      top: 0,
      width: BRAIN_VIEWBOX_WIDTH,
      height: BRAIN_VIEWBOX_HEIGHT,
    };
    // Poker is at (195, 215), rendered with BRAIN_Y_OFFSET (-10) -> y = 205 on 1:1 canvas
    const hit = hitTestNeuron(195, 215 + BRAIN_Y_OFFSET, rect, TEST_NEURONS);
    expect(hit?.id).toBe('poker');
    expect(hitTestNeuron(20, 20, rect, TEST_NEURONS)).toBeNull();
  });

  it('computes shortest weighted bridges and indexes sequential pulse timings', () => {
    const poker = TEST_NEURONS.find((n) => n.id === 'poker')!;
    const ev = TEST_NEURONS.find((n) => n.id === 'ev')!;
    const cricket = TEST_NEURONS.find((n) => n.id === 'cricket')!;

    // Direct 1-hop link (undirected in both directions)
    const direct = computeShortestPath(ev, poker, TEST_NEURONS, TEST_SYNAPSES);
    expect(direct.connected).toBe(true);
    expect(direct.totalHops).toBe(1);
    expect(direct.neurons.map((n) => n.id)).toEqual(['ev', 'poker']);
    expect(direct.cumulativeStrength).toBeCloseTo(0.96, 6);

    // Multi-hop bridge: poker -> ev -> cricket
    const multiHop = computeShortestPath(poker, cricket, TEST_NEURONS, TEST_SYNAPSES);
    expect(multiHop.connected).toBe(true);
    expect(multiHop.totalHops).toBe(2);
    expect(multiHop.neurons.map((n) => n.id)).toEqual(['poker', 'ev', 'cricket']);
    expect(multiHop.edges).toHaveLength(2);
    expect(multiHop.cumulativeStrength).toBeCloseTo(0.96 * 0.91, 6);

    const indexed = indexShortestPath(multiHop);
    expect(indexed.nodeMap.get('poker')?.arrivalMs).toBe(0);
    expect(indexed.nodeMap.get('ev')?.arrivalMs).toBe(PATH_STEP_MS);
    expect(indexed.nodeMap.get('cricket')?.arrivalMs).toBe(PATH_STEP_MS * 2);
    const leg1 = indexed.edgeMap.get(canonicalSynapseKey('poker', 'ev'));
    expect(leg1?.fromId).toBe('poker');
    expect(leg1?.toId).toBe('ev');
    expect(leg1?.startMs).toBe(0);
    expect(leg1?.arrivalMs).toBe(PATH_STEP_MS);

    // Same-node trivial path
    const self = computeShortestPath(poker, poker, TEST_NEURONS, TEST_SYNAPSES);
    expect(self.connected).toBe(true);
    expect(self.totalHops).toBe(0);
    expect(self.cumulativeStrength).toBe(1);
    expect(self.neurons.map((n) => n.id)).toEqual(['poker']);
    expect(self.edges).toHaveLength(0);

    // Disconnected graph
    const isolated = { ...poker, id: 'island', label: 'Island' };
    const disconnected = computeShortestPath(
      poker,
      isolated,
      [...TEST_NEURONS, isolated],
      TEST_SYNAPSES,
    );
    expect(disconnected.connected).toBe(false);
    expect(disconnected.totalHops).toBe(0);
    expect(disconnected.cumulativeStrength).toBe(0);
    expect(disconnected.neurons).toHaveLength(0);
    expect(disconnected.edges).toHaveLength(0);
  });

  it('breaks equal-hop ties by highest cumulative strength and prefers fewer hops', () => {
    const start = { ...TEST_NEURONS[0], id: 's', label: 'S' };
    const weakMid = { ...TEST_NEURONS[1], id: 'w', label: 'W' };
    const strongMid = { ...TEST_NEURONS[2], id: 'm', label: 'M' };
    const end = { ...TEST_NEURONS[3], id: 'e', label: 'E' };
    const nodes = [start, weakMid, strongMid, end];

    const tieEdges = [
      { sourceId: 's', targetId: 'w', weight: 0.4, kind: 'Weak', explanation: 'w1' },
      { sourceId: 'w', targetId: 'e', weight: 0.5, kind: 'Weak', explanation: 'w2' },
      { sourceId: 's', targetId: 'm', weight: 0.9, kind: 'Strong', explanation: 's1' },
      { sourceId: 'm', targetId: 'e', weight: 0.8, kind: 'Strong', explanation: 's2' },
    ];
    const tieWinner = computeShortestPath(start, end, nodes, tieEdges);
    expect(tieWinner.neurons.map((n) => n.id)).toEqual(['s', 'm', 'e']);
    expect(tieWinner.cumulativeStrength).toBeCloseTo(0.72, 6);

    const directWeakEdge = [
      ...tieEdges,
      { sourceId: 's', targetId: 'e', weight: 0.3, kind: 'Direct', explanation: 'd' },
    ];
    const hopWinner = computeShortestPath(start, end, nodes, directWeakEdge);
    expect(hopWinner.totalHops).toBe(1);
    expect(hopWinner.neurons.map((n) => n.id)).toEqual(['s', 'e']);
    expect(hopWinner.cumulativeStrength).toBeCloseTo(0.3, 6);
  });
});
