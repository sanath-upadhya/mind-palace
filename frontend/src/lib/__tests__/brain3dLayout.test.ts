import { describe, expect, it } from 'vitest';
import {
  BRAIN_3D_BOUNDS,
  BRAIN_3D_SHELL,
  LOBE_3D_ANCHORS,
  getAxonControlPoint3D,
  projectNeuronTo3D,
  projectNeuronsTo3D,
} from '../brain3dLayout';
import type { BrainLobe, Neuron } from '../../types/brain';
import { TEST_NEURONS } from '../../test/fixtures';

function makeNeuron(
  id: string,
  lobe: BrainLobe,
  x: number,
  y: number,
): Neuron {
  return {
    id,
    label: id,
    title: id,
    summary: `Summary for ${id}`,
    lobe,
    x,
    y,
    tags: [lobe.toLowerCase()],
    sourceType: 'concept',
    sourceUrl: null,
    published: true,
    enrichmentStatus: 'READY',
  };
}

describe('brain3dLayout', () => {
  it('is deterministic and independent of input array ordering', () => {
    const first = projectNeuronTo3D(TEST_NEURONS[0]);
    const second = projectNeuronTo3D(TEST_NEURONS[0]);
    expect(first).toEqual(second);

    const forward = projectNeuronsTo3D(TEST_NEURONS);
    const reversed = projectNeuronsTo3D([...TEST_NEURONS].reverse());

    expect(forward.size).toBe(TEST_NEURONS.length);
    for (const neuron of TEST_NEURONS) {
      expect(forward.get(neuron.id)).toEqual(reversed.get(neuron.id));
    }
  });

  it('keeps every projected neuron strictly inside BRAIN_3D_BOUNDS and its target ellipsoid', () => {
    const synthetic: Neuron[] = [
      makeNeuron('f1', 'FRONTAL', 100, 100),
      makeNeuron('f2', 'FRONTAL', 240, 220),
      makeNeuron('p1', 'PARIETAL', 420, 80),
      makeNeuron('t1', 'TEMPORAL', 280, 390),
      makeNeuron('o1', 'OCCIPITAL', 720, 190),
      makeNeuron('c1', 'CEREBELLUM', 620, 440),
      // Extreme edge coordinates to verify clamping
      makeNeuron('edge-low', 'FRONTAL', 0, 0),
      makeNeuron('edge-high', 'OCCIPITAL', 860, 520),
    ];

    const projected = projectNeuronsTo3D([...TEST_NEURONS, ...synthetic]);
    for (const neuron of [...TEST_NEURONS, ...synthetic]) {
      const pt = projected.get(neuron.id);
      expect(pt).toBeDefined();
      if (!pt) {
        continue;
      }

      expect(pt.x).toBeGreaterThanOrEqual(BRAIN_3D_BOUNDS.minX);
      expect(pt.x).toBeLessThanOrEqual(BRAIN_3D_BOUNDS.maxX);
      expect(pt.y).toBeGreaterThanOrEqual(BRAIN_3D_BOUNDS.minY);
      expect(pt.y).toBeLessThanOrEqual(BRAIN_3D_BOUNDS.maxY);
      expect(pt.z).toBeGreaterThanOrEqual(BRAIN_3D_BOUNDS.minZ);
      expect(pt.z).toBeLessThanOrEqual(BRAIN_3D_BOUNDS.maxZ);

      const side = pt.hemisphere === 'left' ? -1 : 1;
      const isCerebellum = neuron.lobe === 'CEREBELLUM';
      const cx = isCerebellum ? BRAIN_3D_SHELL.cerebellum.centerX : 0;
      const cy = isCerebellum
        ? BRAIN_3D_SHELL.cerebellum.centerY
        : BRAIN_3D_SHELL.cerebrum.centerY;
      const cz =
        side *
        (isCerebellum
          ? BRAIN_3D_SHELL.cerebellum.hemisphereOffsetZ
          : BRAIN_3D_SHELL.cerebrum.hemisphereOffsetZ);
      const rx = isCerebellum ? BRAIN_3D_SHELL.cerebellum.rx : BRAIN_3D_SHELL.cerebrum.rx;
      const ry = isCerebellum ? BRAIN_3D_SHELL.cerebellum.ry : BRAIN_3D_SHELL.cerebrum.ry;
      const rz = isCerebellum ? BRAIN_3D_SHELL.cerebellum.rz : BRAIN_3D_SHELL.cerebrum.rz;

      const norm = Math.sqrt(
        ((pt.x - cx) / rx) ** 2 + ((pt.y - cy) / ry) ** 2 + ((pt.z - cz) / rz) ** 2,
      );
      expect(norm).toBeLessThanOrEqual(0.95);
    }
  });

  it('clusters neurons by anatomical lobe along anterior-posterior and superior-inferior axes', () => {
    const frontal = [
      makeNeuron('fr-1', 'FRONTAL', 200, 180),
      makeNeuron('fr-2', 'FRONTAL', 250, 200),
      makeNeuron('fr-3', 'FRONTAL', 220, 150),
    ];
    const parietal = [
      makeNeuron('pa-1', 'PARIETAL', 430, 110),
      makeNeuron('pa-2', 'PARIETAL', 470, 130),
    ];
    const temporal = [
      makeNeuron('te-1', 'TEMPORAL', 300, 340),
      makeNeuron('te-2', 'TEMPORAL', 340, 360),
    ];
    const occipital = [
      makeNeuron('oc-1', 'OCCIPITAL', 620, 170),
      makeNeuron('oc-2', 'OCCIPITAL', 660, 200),
    ];
    const cerebellum = [
      makeNeuron('ce-1', 'CEREBELLUM', 590, 385),
      makeNeuron('ce-2', 'CEREBELLUM', 630, 405),
    ];

    const avg = (items: Neuron[], axis: 'x' | 'y') =>
      items.reduce((sum, n) => sum + projectNeuronTo3D(n)[axis], 0) / items.length;

    expect(avg(frontal, 'x')).toBeLessThan(avg(parietal, 'x'));
    expect(avg(parietal, 'x')).toBeLessThan(avg(occipital, 'x'));
    expect(avg(parietal, 'y')).toBeGreaterThan(avg(temporal, 'y'));
    expect(avg(cerebellum, 'y')).toBeLessThan(avg(temporal, 'y'));
    expect(avg(cerebellum, 'x')).toBeGreaterThan(0);
  });

  it('separates left and right hemispheres away from the mid-sagittal plane', () => {
    const many = Array.from({ length: 24 }, (_, idx) =>
      makeNeuron(`node-${idx}`, 'FRONTAL', 220 + (idx % 5) * 18, 170 + (idx % 4) * 20),
    );
    const map = projectNeuronsTo3D(many);

    let leftCount = 0;
    let rightCount = 0;
    for (const neuron of many) {
      const pt = map.get(neuron.id)!;
      expect(Math.abs(pt.z)).toBeGreaterThanOrEqual(LOBE_3D_ANCHORS.FRONTAL.minAbsZ - 0.001);
      if (pt.hemisphere === 'left') {
        expect(pt.z).toBeLessThan(0);
        leftCount += 1;
      } else {
        expect(pt.z).toBeGreaterThan(0);
        rightCount += 1;
      }
    }

    expect(leftCount).toBeGreaterThan(0);
    expect(rightCount).toBeGreaterThan(0);
  });

  it('computes a smooth finite outward control point for curved 3D axons', () => {
    const a = projectNeuronTo3D(TEST_NEURONS[0]);
    const b = projectNeuronTo3D(TEST_NEURONS[7]);
    const ctrl = getAxonControlPoint3D(a, b);
    const midY = (a.y + b.y) / 2;

    expect(Number.isFinite(ctrl.x)).toBe(true);
    expect(Number.isFinite(ctrl.y)).toBe(true);
    expect(Number.isFinite(ctrl.z)).toBe(true);
    expect(ctrl.y).toBeGreaterThan(midY);
  });
});
