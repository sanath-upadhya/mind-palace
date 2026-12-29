import type { BrainLobe, Neuron } from '../types/brain';
import { BRAIN_VIEWBOX_HEIGHT, BRAIN_VIEWBOX_WIDTH } from './cascade';

export interface Brain3DPoint {
  x: number;
  y: number;
  z: number;
  hemisphere: 'left' | 'right';
}

export interface EllipsoidBounds {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
}

/**
 * Shared anatomical dimensions used by both the 3D brain shell renderer and
 * neuron projection so nodes always remain nested inside the translucent cortex
 * and cerebellum.
 *
 * Coordinate frame (matches the 2D side view facing LEFT):
 *   - X: anterior (-X, frontal) to posterior (+X, occipital)
 *   - Y: inferior (-Y, temporal/cerebellum/brainstem) to superior (+Y, parietal)
 *   - Z: left hemisphere (-Z) to right hemisphere (+Z)
 */
export const BRAIN_3D_SHELL = {
  cerebrum: {
    centerY: 0.48,
    hemisphereOffsetZ: 1.04,
    rx: 3.15,
    ry: 1.88,
    rz: 1.24,
  },
  cerebellum: {
    centerX: 1.92,
    centerY: -1.16,
    hemisphereOffsetZ: 0.72,
    rx: 1.08,
    ry: 0.66,
    rz: 0.86,
  },
  brainstem: {
    topX: 0.62,
    topY: -0.92,
    bottomX: 1.02,
    bottomY: -2.65,
    topRadius: 0.46,
    bottomRadius: 0.34,
  },
} as const;

/**
 * Overall outer bounding box guaranteed to contain every projected neuron.
 */
export const BRAIN_3D_BOUNDS = {
  minX: -3.2,
  maxX: 3.2,
  minY: -2.1,
  maxY: 2.4,
  minZ: -2.4,
  maxZ: 2.4,
} as const;

interface LobeAnchor {
  cx: number;
  cy: number;
  spreadX: number;
  spreadY: number;
  minAbsZ: number;
  maxAbsZ: number;
  region: 'cerebrum' | 'cerebellum';
}

export const LOBE_3D_ANCHORS: Record<BrainLobe, LobeAnchor> = {
  FRONTAL: {
    cx: -1.68,
    cy: 0.68,
    spreadX: 0.95,
    spreadY: 0.78,
    minAbsZ: 0.48,
    maxAbsZ: 1.65,
    region: 'cerebrum',
  },
  PARIETAL: {
    cx: 0.25,
    cy: 1.32,
    spreadX: 1.05,
    spreadY: 0.62,
    minAbsZ: 0.48,
    maxAbsZ: 1.62,
    region: 'cerebrum',
  },
  TEMPORAL: {
    cx: -0.18,
    cy: -0.26,
    spreadX: 1.15,
    spreadY: 0.54,
    minAbsZ: 1.05,
    maxAbsZ: 1.92,
    region: 'cerebrum',
  },
  OCCIPITAL: {
    cx: 2.02,
    cy: 0.56,
    spreadX: 0.72,
    spreadY: 0.68,
    minAbsZ: 0.44,
    maxAbsZ: 1.48,
    region: 'cerebrum',
  },
  CEREBELLUM: {
    cx: 1.92,
    cy: -1.16,
    spreadX: 0.68,
    spreadY: 0.36,
    minAbsZ: 0.34,
    maxAbsZ: 1.18,
    region: 'cerebellum',
  },
};

/**
 * Deterministic 32-bit FNV-1a hash returning an unsigned integer.
 */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Maps a deterministic seed integer and channel salt to [0, 1).
 */
function seededUnit(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 0x100000000;
}

function getHemisphereBounds(
  region: 'cerebrum' | 'cerebellum',
  side: -1 | 1,
): EllipsoidBounds {
  if (region === 'cerebellum') {
    return {
      cx: BRAIN_3D_SHELL.cerebellum.centerX,
      cy: BRAIN_3D_SHELL.cerebellum.centerY,
      cz: side * BRAIN_3D_SHELL.cerebellum.hemisphereOffsetZ,
      rx: BRAIN_3D_SHELL.cerebellum.rx,
      ry: BRAIN_3D_SHELL.cerebellum.ry,
      rz: BRAIN_3D_SHELL.cerebellum.rz,
    };
  }
  return {
    cx: 0,
    cy: BRAIN_3D_SHELL.cerebrum.centerY,
    cz: side * BRAIN_3D_SHELL.cerebrum.hemisphereOffsetZ,
    rx: BRAIN_3D_SHELL.cerebrum.rx,
    ry: BRAIN_3D_SHELL.cerebrum.ry,
    rz: BRAIN_3D_SHELL.cerebrum.rz,
  };
}

/**
 * Clamps a 3D point strictly inside the target hemisphere ellipsoid while
 * preserving separation from the mid-sagittal fissure (z = 0).
 */
function clampInsideHemisphere(
  x: number,
  y: number,
  z: number,
  lobe: BrainLobe,
  side: -1 | 1,
  maxRadiusFactor = 0.86,
): { x: number; y: number; z: number } {
  const anchor = LOBE_3D_ANCHORS[lobe];
  const bounds = getHemisphereBounds(anchor.region, side);

  const minZ = side * anchor.minAbsZ;
  let clampedZ = side < 0 ? Math.min(z, minZ) : Math.max(z, minZ);

  const dx = (x - bounds.cx) / bounds.rx;
  const dy = (y - bounds.cy) / bounds.ry;
  const dz = (clampedZ - bounds.cz) / bounds.rz;
  const norm = Math.sqrt(dx * dx + dy * dy + dz * dz);

  let nextX = x;
  let nextY = y;
  if (norm > maxRadiusFactor && norm > 0) {
    const scale = maxRadiusFactor / norm;
    nextX = bounds.cx + dx * scale * bounds.rx;
    nextY = bounds.cy + dy * scale * bounds.ry;
    clampedZ = bounds.cz + dz * scale * bounds.rz;
  }

  // Re-enforce hemisphere separation without breaching shell radius.
  if (side < 0 && clampedZ > minZ) {
    clampedZ = minZ;
  } else if (side > 0 && clampedZ < minZ) {
    clampedZ = minZ;
  }

  // Final safety clamp within overall box.
  nextX = Math.max(BRAIN_3D_BOUNDS.minX, Math.min(BRAIN_3D_BOUNDS.maxX, nextX));
  nextY = Math.max(BRAIN_3D_BOUNDS.minY, Math.min(BRAIN_3D_BOUNDS.maxY, nextY));
  clampedZ = Math.max(BRAIN_3D_BOUNDS.minZ, Math.min(BRAIN_3D_BOUNDS.maxZ, clampedZ));

  return { x: nextX, y: nextY, z: clampedZ };
}

/**
 * Deterministically projects a single neuron from its lobe and 2D (x, y)
 * canvas coordinates into an organic 3D coordinate nested inside the brain shell.
 */
export function projectNeuronTo3D(neuron: Neuron): Brain3DPoint {
  const seed = hashString(`${neuron.id}::${neuron.lobe}`);
  const anchor = LOBE_3D_ANCHORS[neuron.lobe];

  // Assign left/right hemisphere deterministically so neurons populate both sides.
  const side: -1 | 1 = seededUnit(seed, 0) < 0.5 ? -1 : 1;

  // Normalize existing 2D coordinates into [-1, 1] relative to the brain viewbox.
  const norm2DX = ((neuron.x / BRAIN_VIEWBOX_WIDTH) - 0.5) * 2;
  const norm2DY = (0.5 - (neuron.y / BRAIN_VIEWBOX_HEIGHT)) * 2;

  // Blend 2D layout signal with anatomical lobe anchor so each lobe forms a clear 3D cluster.
  const mappedX = norm2DX * 2.75;
  const mappedY = norm2DY * 1.65 + 0.35;

  const jitterX = (seededUnit(seed, 1) - 0.5) * 0.42;
  const jitterY = (seededUnit(seed, 2) - 0.5) * 0.36;

  const rawX = anchor.cx * 0.62 + mappedX * 0.38 + jitterX * anchor.spreadX * 0.5;
  const rawY = anchor.cy * 0.62 + mappedY * 0.38 + jitterY * anchor.spreadY * 0.5;

  // Depth distributed organically across the assigned hemisphere.
  const depthFactor = seededUnit(seed, 3);
  const absZ = anchor.minAbsZ + depthFactor * (anchor.maxAbsZ - anchor.minAbsZ);
  const rawZ = side * absZ;

  const clamped = clampInsideHemisphere(rawX, rawY, rawZ, neuron.lobe, side);

  return {
    x: Number(clamped.x.toFixed(4)),
    y: Number(clamped.y.toFixed(4)),
    z: Number(clamped.z.toFixed(4)),
    hemisphere: side < 0 ? 'left' : 'right',
  };
}

/**
 * Projects a collection of neurons deterministically into 3D positions inside
 * the brain shell, applying a light deterministic relaxation pass so nearby
 * neurons in the same lobe/hemisphere do not overlap.
 */
export function projectNeuronsTo3D(
  neurons: readonly Neuron[],
): Map<string, Brain3DPoint> {
  // Sort by ID so output positions never depend on input array order.
  const sorted = [...neurons].sort((a, b) => a.id.localeCompare(b.id));
  const points = new Map<string, Brain3DPoint>();
  const working: { neuron: Neuron; x: number; y: number; z: number; side: -1 | 1 }[] = [];

  for (const neuron of sorted) {
    const pt = projectNeuronTo3D(neuron);
    working.push({
      neuron,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      side: pt.hemisphere === 'left' ? -1 : 1,
    });
  }

  const minDistance = 0.58;
  const iterations = 6;
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < working.length; i += 1) {
      for (let j = i + 1; j < working.length; j += 1) {
        const a = working[i];
        const b = working[j];
        if (a.side !== b.side) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < minDistance) {
          const safeDist = dist > 1e-4 ? dist : 1e-4;
          const push = (minDistance - safeDist) * 0.35;
          const nx = dx / safeDist;
          const ny = dy / safeDist;
          const nz = dz / safeDist;

          const nextA = clampInsideHemisphere(
            a.x - nx * push,
            a.y - ny * push,
            a.z - nz * push,
            a.neuron.lobe,
            a.side,
          );
          const nextB = clampInsideHemisphere(
            b.x + nx * push,
            b.y + ny * push,
            b.z + nz * push,
            b.neuron.lobe,
            b.side,
          );

          a.x = nextA.x;
          a.y = nextA.y;
          a.z = nextA.z;
          b.x = nextB.x;
          b.y = nextB.y;
          b.z = nextB.z;
        }
      }
    }
  }

  for (const item of working) {
    points.set(item.neuron.id, {
      x: Number(item.x.toFixed(4)),
      y: Number(item.y.toFixed(4)),
      z: Number(item.z.toFixed(4)),
      hemisphere: item.side < 0 ? 'left' : 'right',
    });
  }

  return points;
}

/**
 * Computes a smooth outward-bowed control point for a 3D quadratic Bezier axon
 * curve between two neurons so edges arc organically across the cortex.
 */
export function getAxonControlPoint3D(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const mz = (a.z + b.z) / 2;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  // Subtle upward + outward lift proportional to connection length.
  const lift = Math.min(0.95, dist * 0.18 + 0.12);
  const centerDist = Math.sqrt(mx * mx + (my - 0.35) * (my - 0.35) + mz * mz);

  if (centerDist < 1e-4) {
    return { x: mx, y: my + lift, z: mz };
  }

  const outX = mx / centerDist;
  const outY = (my - 0.35) / centerDist;
  const outZ = mz / centerDist;

  return {
    x: mx + outX * lift * 0.55,
    y: my + Math.max(0.2, outY + 0.35) * lift * 0.6,
    z: mz + outZ * lift * 0.55,
  };
}
