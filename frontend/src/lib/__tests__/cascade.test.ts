import { describe, expect, it } from 'vitest';
import {
  BRAIN_VIEWBOX_HEIGHT,
  BRAIN_VIEWBOX_WIDTH,
  BRAIN_Y_OFFSET,
  canonicalSynapseKey,
  computeCascade,
  formatStrengthPercent,
  getQuadraticPoint,
  hexToRgba,
  hitTestNeuron,
  indexCascade,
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
});
