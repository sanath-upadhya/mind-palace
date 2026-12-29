import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import {
  BRAIN_VIEWBOX_HEIGHT,
  BRAIN_VIEWBOX_WIDTH,
  BRAIN_Y_OFFSET,
  canonicalSynapseKey,
  getCanvasViewportTransform,
  getEdgeControlPoint,
  getQuadraticPoint,
  hexToRgba,
  hitTestNeuron,
  indexCascade,
  indexShortestPath,
} from '../lib/cascade';
import {
  getHeatColor,
  indexHeatmapByNeuron,
} from '../lib/memoryHeat';
import { BRAIN_LOBES, BRAIN_LOBE_ORDER } from '../types/brain';
import type {
  BrainLobe,
  FireCascade,
  Neuron,
  RecallHeatmap,
  ShortestPath,
  Synapse,
  WorkspaceMode,
} from '../types/brain';
import {
  MemoryHeatLegendBar,
  NeuronHeatTooltipDetails,
} from './MemoryHeatOverlay';

export interface BrainCanvasProps {
  neurons: readonly Neuron[];
  synapses: readonly Synapse[];
  cascade: FireCascade | null;
  shortestPath?: ShortestPath | null;
  connectFromId?: string | null;
  connectToId?: string | null;
  mode?: WorkspaceMode;
  statusReadout: string;
  waveNonce: number;
  motionPaused: boolean;
  isLightTheme: boolean;
  onSelectNeuron: (neuron: Neuron) => void;
  headerControls?: ReactNode;
  memoryHeatEnabled?: boolean;
  heatmap?: RecallHeatmap | null;
  onStartRecall?: (lobe?: BrainLobe) => void;
}

interface TooltipPosition {
  neuron: Neuron;
  x: number;
  y: number;
}

const CORTICAL_FOLDS: readonly [number, number, number, number, number, number][] = [
  [200, 185, 250, 140, 305, 180], // Frontal fold
  [250, 260, 315, 245, 370, 215], // Lateral sulcus
  [375, 110, 395, 175, 360, 240], // Central sulcus hint
  [455, 105, 495, 165, 545, 140], // Parietal fold
  [565, 160, 615, 215, 580, 270], // Parieto-occipital hint
  [255, 325, 335, 345, 430, 320], // Temporal fold
];

function readThemeVar(varName: string, fallback: string): string {
  if (typeof document === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  return value || fallback;
}

function readLobeColor(lobe: BrainLobe): string {
  const meta = BRAIN_LOBES[lobe];
  return readThemeVar(meta.token, meta.fallbackColor);
}

export function BrainCanvas({
  neurons,
  synapses,
  cascade,
  shortestPath = null,
  connectFromId = null,
  connectToId = null,
  mode = 'trigger',
  statusReadout,
  waveNonce,
  motionPaused,
  isLightTheme,
  onSelectNeuron,
  headerControls,
  memoryHeatEnabled = false,
  heatmap = null,
  onStartRecall,
}: BrainCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveStartRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0,
  );
  const [tooltip, setTooltip] = useState<TooltipPosition | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ?? false;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!mediaQuery || typeof mediaQuery.addEventListener !== 'function') {
      return undefined;
    }
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    waveStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
  }, [cascade, shortestPath, waveNonce]);

  const neuronsById = useMemo(() => {
    const map = new Map<string, Neuron>();
    for (const neuron of neurons) {
      map.set(neuron.id, neuron);
    }
    return map;
  }, [neurons]);

  const heatmapByNeuron = useMemo(() => indexHeatmapByNeuron(heatmap), [heatmap]);

  const { nodeMap, edgeMap } = useMemo(() => indexCascade(cascade), [cascade]);
  const {
    nodeMap: pathNodeMap,
    edgeMap: pathEdgeMap,
    cycleMs: pathCycleMs,
  } = useMemo(() => indexShortestPath(shortestPath), [shortestPath]);
  const isConnectMode = mode === 'connect';
  const hasConnectedBridge = Boolean(isConnectMode && shortestPath?.connected);
  const hoveredId = tooltip?.neuron.id ?? null;
  const reduceMotion = motionPaused || prefersReducedMotion;

  const drawScene = useCallback(
    (timestamp: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const cssWidth = rect.width > 0 ? rect.width : BRAIN_VIEWBOX_WIDTH;
      const cssHeight = rect.height > 0 ? rect.height : BRAIN_VIEWBOX_HEIGHT;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

      const targetW = Math.round(cssWidth * dpr);
      const targetH = Math.round(cssHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const { scale, offsetX, offsetY } = getCanvasViewportTransform(cssWidth, cssHeight);
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      const borderCol = readThemeVar('--border', isLightTheme ? '#cbd5e1' : '#243247');
      const fgCol = readThemeVar('--foreground', isLightTheme ? '#0f172a' : '#f1f5f9');
      const mutedCol = readThemeVar(
        '--muted-foreground',
        isLightTheme ? '#475569' : '#94a3b8',
      );
      const primaryCol = readThemeVar('--primary', isLightTheme ? '#0284c7' : '#38bdf8');
      const elapsedMs = reduceMotion
        ? Number.POSITIVE_INFINITY
        : Math.max(0, timestamp - waveStartRef.current);

      // 1. Anatomical Side-View Human Brain Silhouette (facing LEFT)
      ctx.save();
      ctx.translate(0, BRAIN_Y_OFFSET);

      // Brainstem
      ctx.beginPath();
      ctx.moveTo(455, 385);
      ctx.quadraticCurveTo(465, 445, 480, 495);
      ctx.lineTo(525, 490);
      ctx.quadraticCurveTo(510, 430, 515, 378);
      ctx.closePath();
      ctx.fillStyle = isLightTheme
        ? 'rgba(100, 116, 139, 0.10)'
        : 'rgba(148, 163, 184, 0.08)';
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Cerebellum (bottom-right)
      ctx.beginPath();
      ctx.moveTo(500, 355);
      ctx.bezierCurveTo(510, 435, 620, 455, 680, 395);
      ctx.bezierCurveTo(705, 370, 695, 325, 650, 320);
      ctx.bezierCurveTo(600, 315, 535, 325, 500, 355);
      ctx.closePath();
      ctx.fillStyle = isLightTheme
        ? 'rgba(100, 116, 139, 0.11)'
        : 'rgba(148, 163, 184, 0.09)';
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Cerebellum horizontal folia ridges
      ctx.strokeStyle = mutedCol;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1;
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.moveTo(525 + i * 8, 355 + i * 14);
        ctx.quadraticCurveTo(600, 370 + i * 11, 675 - i * 10, 352 + i * 13);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Main Cerebral Cortex silhouette
      ctx.beginPath();
      ctx.moveTo(155, 290);
      ctx.bezierCurveTo(125, 240, 145, 165, 205, 130);
      ctx.bezierCurveTo(255, 95, 330, 75, 420, 72);
      ctx.bezierCurveTo(520, 70, 610, 95, 670, 150);
      ctx.bezierCurveTo(725, 200, 728, 285, 675, 322);
      ctx.bezierCurveTo(620, 345, 540, 335, 495, 355);
      ctx.bezierCurveTo(445, 395, 335, 405, 255, 375);
      ctx.bezierCurveTo(195, 355, 175, 325, 155, 290);
      ctx.closePath();

      ctx.fillStyle = isLightTheme
        ? 'rgba(15, 23, 42, 0.03)'
        : 'rgba(255, 255, 255, 0.03)';
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Cortical sulci / gyri curves
      ctx.strokeStyle = mutedCol;
      ctx.globalAlpha = isLightTheme ? 0.22 : 0.16;
      ctx.lineWidth = 1.4;
      for (const [x1, y1, cx, cy, x2, y2] of CORTICAL_FOLDS) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(cx, cy, x2, y2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Soft glowing regional halos around firing or bridged neurons
      for (const neuron of neurons) {
        if (isConnectMode) {
          const isBridgeNode = pathNodeMap.has(neuron.id);
          const isEndpoint = neuron.id === connectFromId || neuron.id === connectToId;
          if (!isBridgeNode && !isEndpoint) {
            continue;
          }
          const lobeColor = isEndpoint ? primaryCol : readLobeColor(neuron.lobe);
          const intensity = isEndpoint ? 0.28 : 0.16;
          const radius = isEndpoint ? 84 : 58;
          const grad = ctx.createRadialGradient(
            neuron.x,
            neuron.y,
            6,
            neuron.x,
            neuron.y,
            radius,
          );
          grad.addColorStop(0, hexToRgba(lobeColor, intensity));
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(neuron.x, neuron.y, radius, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const hopInfo = nodeMap.get(neuron.id);
        if (!hopInfo || elapsedMs < hopInfo.arrivalMs) {
          continue;
        }
        const lobeColor = readLobeColor(neuron.lobe);
        const intensity = hopInfo.hop === 0 ? 0.22 : hopInfo.hop === 1 ? 0.12 : 0.07;
        const radius = hopInfo.hop === 0 ? 92 : 64;
        const grad = ctx.createRadialGradient(
          neuron.x,
          neuron.y,
          6,
          neuron.x,
          neuron.y,
          radius,
        );
        grad.addColorStop(0, hexToRgba(lobeColor, intensity));
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(neuron.x, neuron.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      const cycleElapsedMs = reduceMotion ? Number.POSITIVE_INFINITY : elapsedMs % pathCycleMs;

      // 2. Synaptic Axons (Curved quadratic Bézier edges)
      for (const synapse of synapses) {
        const a = neuronsById.get(synapse.sourceId);
        const b = neuronsById.get(synapse.targetId);
        if (!a || !b) {
          continue;
        }

        const control = getEdgeControlPoint(a, b);
        const edgeKey = canonicalSynapseKey(synapse.sourceId, synapse.targetId);
        const activeBridgeEdge = isConnectMode ? pathEdgeMap.get(edgeKey) : undefined;
        const activeEdge = isConnectMode ? undefined : edgeMap.get(edgeKey);

        ctx.beginPath();
        ctx.moveTo(a.x, a.y + BRAIN_Y_OFFSET);
        ctx.quadraticCurveTo(
          control.cx,
          control.cy + BRAIN_Y_OFFSET,
          b.x,
          b.y + BRAIN_Y_OFFSET,
        );

        if (activeBridgeEdge) {
          const startNode = activeBridgeEdge.fromId === a.id ? a : b;
          const endNode = activeBridgeEdge.fromId === a.id ? b : a;
          ctx.strokeStyle = hexToRgba(primaryCol, 0.92);
          ctx.lineWidth = 3.2;
          ctx.stroke();

          // Sequential traveling pulse marching from A -> ... -> B
          if (
            !reduceMotion &&
            cycleElapsedMs >= activeBridgeEdge.startMs &&
            cycleElapsedMs <= activeBridgeEdge.arrivalMs
          ) {
            const legDuration = Math.max(120, activeBridgeEdge.arrivalMs - activeBridgeEdge.startMs);
            const legT = (cycleElapsedMs - activeBridgeEdge.startMs) / legDuration;
            const pt = getQuadraticPoint(
              { x: startNode.x, y: startNode.y + BRAIN_Y_OFFSET },
              { cx: control.cx, cy: control.cy + BRAIN_Y_OFFSET },
              { x: endNode.x, y: endNode.y + BRAIN_Y_OFFSET },
              legT,
            );
            const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 13);
            glow.addColorStop(0, '#ffffff');
            glow.addColorStop(0.38, primaryCol);
            glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (activeEdge) {
          const startNode = activeEdge.fromId === a.id ? a : b;
          const endNode = activeEdge.fromId === a.id ? b : a;
          const travelControl = getEdgeControlPoint(a, b);
          const duration = Math.max(220, activeEdge.arrivalMs - activeEdge.parentArrivalMs);
          const progress = reduceMotion
            ? 1
            : Math.max(
                0,
                Math.min(1, (elapsedMs - activeEdge.parentArrivalMs) / duration),
              );

          const pulseColor =
            activeEdge.hop === 1 ? primaryCol : readLobeColor(endNode.lobe);

          ctx.strokeStyle = hexToRgba(pulseColor, 0.24 + progress * 0.66);
          ctx.lineWidth = activeEdge.hop === 1 ? 2.6 : 1.9;
          ctx.stroke();

          // Traveling action-potential pulse (omitted when motion is paused or reduced)
          if (!reduceMotion && elapsedMs >= activeEdge.parentArrivalMs) {
            const pulseT =
              progress < 1 ? progress : ((elapsedMs / 1500 + synapse.weight) % 1);
            const pt = getQuadraticPoint(
              { x: startNode.x, y: startNode.y + BRAIN_Y_OFFSET },
              { cx: travelControl.cx, cy: travelControl.cy + BRAIN_Y_OFFSET },
              { x: endNode.x, y: endNode.y + BRAIN_Y_OFFSET },
              pulseT,
            );
            const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 9);
            glow.addColorStop(0, pulseColor);
            glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = hexToRgba(borderCol, hasConnectedBridge ? 0.14 : 0.35);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // 3. Neurons (Nodes & labels)
      const originId = isConnectMode ? null : (cascade?.origin.id ?? null);
      for (const neuron of neurons) {
        const y = neuron.y + BRAIN_Y_OFFSET;
        const lobeCol = readLobeColor(neuron.lobe);
        const pathInfo = isConnectMode ? pathNodeMap.get(neuron.id) : undefined;
        const isFrom = isConnectMode && neuron.id === connectFromId;
        const isTo = isConnectMode && neuron.id === connectToId;
        const isEndpoint = isFrom || isTo;
        const hopInfo = isConnectMode ? undefined : nodeMap.get(neuron.id);
        const isLit = Boolean(hopInfo && elapsedMs >= hopInfo.arrivalMs);
        const isOrigin = neuron.id === originId;
        const isHovered = neuron.id === hoveredId;
        const heatInfo = memoryHeatEnabled ? heatmapByNeuron.get(neuron.id) : undefined;
        const heatStatus = heatInfo?.status ?? 'UNTRACKED';
        const heatCol = memoryHeatEnabled
          ? getHeatColor(heatStatus, isLightTheme)
          : lobeCol;

        let radius = 6.5;
        if (isConnectMode) {
          if (isEndpoint) {
            radius = 11;
          } else if (pathInfo) {
            radius = 9;
          }
        } else if (isOrigin) {
          radius = 10.5;
        } else if (isLit && hopInfo?.hop === 1) {
          radius = 8.5;
        } else if (isLit && hopInfo?.hop === 2) {
          radius = 7.2;
        } else if (memoryHeatEnabled && heatStatus === 'STRONG') {
          radius = 7.5;
        } else if (memoryHeatEnabled && heatStatus === 'UNTRACKED') {
          radius = 5.5;
        }
        if (isHovered) {
          radius += 2;
        }

        // Memory Heat ambient glow halo (bright for STRONG, softer amber for FADING)
        if (memoryHeatEnabled && heatStatus !== 'UNTRACKED') {
          const haloRadius =
            heatStatus === 'STRONG' ? radius * 2.6 : heatStatus === 'DUE' ? radius * 2.2 : radius * 2.0;
          const haloAlpha =
            heatStatus === 'STRONG'
              ? 0.28 + (heatInfo?.heat ?? 0.8) * 0.22
              : heatStatus === 'FADING'
                ? 0.2
                : 0.22;
          const haloGrad = ctx.createRadialGradient(
            neuron.x,
            y,
            radius * 0.4,
            neuron.x,
            y,
            haloRadius,
          );
          haloGrad.addColorStop(0, hexToRgba(heatCol, haloAlpha));
          haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(neuron.x, y, haloRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Soft pulsing/outlined ring for DUE neurons when Memory Heat is on
        if (memoryHeatEnabled && heatStatus === 'DUE') {
          const pulse = reduceMotion
            ? 0.5
            : 0.5 + 0.5 * Math.sin((timestamp / 550) + (neuron.x * 0.03));
          ctx.save();
          ctx.beginPath();
          if (typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([4, 3]);
          }
          ctx.arc(neuron.x, y, radius + 4.5 + pulse * 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(heatCol, 0.55 + pulse * 0.35);
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }

        // Expanding ripple on origin, bridge endpoints, or newly arrived neurons
        if (!reduceMotion) {
          if (isEndpoint) {
            const ringProgress = (elapsedMs % 2000) / 2000;
            ctx.beginPath();
            ctx.arc(neuron.x, y, radius + ringProgress * 17, 0, Math.PI * 2);
            ctx.strokeStyle = hexToRgba(primaryCol, (1 - ringProgress) * 0.65);
            ctx.lineWidth = 1.8;
            ctx.stroke();
          } else if (isConnectMode && pathInfo) {
            const delta = cycleElapsedMs - pathInfo.arrivalMs;
            if (delta >= 0 && delta < 600) {
              const ringProgress = delta / 600;
              ctx.beginPath();
              ctx.arc(neuron.x, y, radius + ringProgress * 14, 0, Math.PI * 2);
              ctx.strokeStyle = hexToRgba(primaryCol, (1 - ringProgress) * 0.7);
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }
          } else if (isOrigin) {
            const ringProgress = (elapsedMs % 2000) / 2000;
            ctx.beginPath();
            ctx.arc(neuron.x, y, radius + ringProgress * 18, 0, Math.PI * 2);
            ctx.strokeStyle = hexToRgba(memoryHeatEnabled ? heatCol : lobeCol, (1 - ringProgress) * 0.55);
            ctx.lineWidth = 1.6;
            ctx.stroke();
          } else if (isLit && hopInfo && elapsedMs - hopInfo.arrivalMs < 700) {
            const ringProgress = (elapsedMs - hopInfo.arrivalMs) / 700;
            ctx.beginPath();
            ctx.arc(neuron.x, y, radius + ringProgress * 14, 0, Math.PI * 2);
            ctx.strokeStyle = hexToRgba(memoryHeatEnabled ? heatCol : lobeCol, (1 - ringProgress) * 0.65);
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }

        // Core neuron soma
        const isRecallCandidateView = mode === 'recall' && !cascade;
        const isConnectCandidateView = isConnectMode && !hasConnectedBridge;
        ctx.beginPath();
        ctx.arc(neuron.x, y, radius, 0, Math.PI * 2);
        if (isConnectMode) {
          if (isEndpoint) {
            ctx.fillStyle = primaryCol;
            ctx.globalAlpha = 1;
          } else if (pathInfo) {
            ctx.fillStyle = memoryHeatEnabled ? heatCol : lobeCol;
            ctx.globalAlpha = 1;
          } else if (isHovered) {
            ctx.fillStyle = memoryHeatEnabled ? heatCol : lobeCol;
            ctx.globalAlpha = 0.9;
          } else if (memoryHeatEnabled) {
            ctx.fillStyle = heatCol;
            ctx.globalAlpha = heatStatus === 'UNTRACKED' ? 0.34 : 0.85;
          } else if (isConnectCandidateView) {
            ctx.fillStyle = lobeCol;
            ctx.globalAlpha = 0.62;
          } else {
            ctx.fillStyle = mutedCol;
            ctx.globalAlpha = 0.22;
          }
        } else if (memoryHeatEnabled) {
          ctx.fillStyle = heatCol;
          ctx.globalAlpha =
            isOrigin || isHovered
              ? 1
              : heatStatus === 'STRONG'
                ? 0.98
                : heatStatus === 'DUE'
                  ? 0.92
                  : heatStatus === 'FADING'
                    ? 0.8
                    : 0.35;
        } else if (isRecallCandidateView) {
          ctx.fillStyle = isHovered ? primaryCol : lobeCol;
          ctx.globalAlpha = isHovered ? 1 : 0.76;
        } else if (isOrigin || isLit) {
          ctx.fillStyle = lobeCol;
          ctx.globalAlpha = hopInfo?.hop === 2 ? 0.88 : 1;
        } else if (isHovered) {
          ctx.fillStyle = lobeCol;
          ctx.globalAlpha = 0.85;
        } else {
          ctx.fillStyle = mutedCol;
          ctx.globalAlpha = 0.3;
        }
        ctx.fill();
        ctx.globalAlpha = 1;

        if (isOrigin || isEndpoint || isHovered) {
          ctx.strokeStyle = fgCol;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (memoryHeatEnabled && heatStatus === 'DUE') {
          ctx.strokeStyle = heatCol;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Label
        const isBridgeLabel = isConnectMode && Boolean(isEndpoint || pathInfo);
        const isPrimaryLabel = isOrigin || isBridgeLabel || (isLit && hopInfo?.hop === 1);
        ctx.font = `${isPrimaryLabel ? '600' : '500'} 12px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle =
          isRecallCandidateView ||
          isConnectCandidateView ||
          isOrigin ||
          isLit ||
          isBridgeLabel ||
          isHovered ||
          (memoryHeatEnabled && heatStatus !== 'UNTRACKED')
            ? fgCol
            : mutedCol;
        ctx.globalAlpha =
          isBridgeLabel || isOrigin || isHovered || isRecallCandidateView
            ? 1
            : memoryHeatEnabled
              ? heatStatus === 'UNTRACKED'
                ? 0.42
                : 0.92
              : isLit
                ? hopInfo?.hop === 2
                  ? 0.86
                  : 1
                : isConnectCandidateView
                  ? 0.72
                  : hasConnectedBridge
                    ? 0.28
                    : 0.45;
        const prefix = isFrom && isTo ? 'A/B · ' : isFrom ? 'A · ' : isTo ? 'B · ' : '';
        ctx.fillText(`${prefix}${neuron.label}`, neuron.x, y - radius - 6);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    },
    [
      cascade,
      connectFromId,
      connectToId,
      edgeMap,
      hasConnectedBridge,
      heatmapByNeuron,
      hoveredId,
      isConnectMode,
      isLightTheme,
      memoryHeatEnabled,
      mode,
      neurons,
      neuronsById,
      nodeMap,
      pathCycleMs,
      pathEdgeMap,
      pathNodeMap,
      reduceMotion,
      synapses,
    ],
  );

  useEffect(() => {
    if (reduceMotion) {
      drawScene(typeof performance !== 'undefined' ? performance.now() : 0);
      return undefined;
    }

    let rafId = 0;
    const tick = (now: number) => {
      drawScene(now);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [drawScene, reduceMotion]);

  const handleMouseMove = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestNeuron(event.clientX, event.clientY, rect, neurons);
    if (!hit) {
      setTooltip(null);
      return;
    }

    const maxLeft = Math.max(8, rect.width - 230);
    const maxTop = Math.max(8, rect.height - 96);
    const nextX = Math.min(maxLeft, Math.max(8, event.clientX - rect.left + 14));
    const nextY = Math.min(maxTop, Math.max(8, event.clientY - rect.top - 12));
    setTooltip({
      neuron: hit,
      x: nextX,
      y: nextY,
    });
  };

  const handleMouseLeave = () => {
    setTooltip(null);
  };

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestNeuron(event.clientX, event.clientY, rect, neurons);
    if (hit) {
      onSelectNeuron(hit);
    }
  };

  const handleKeyboardFocus = (neuron: Neuron) => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      setTooltip({ neuron, x: 16, y: 16 });
      return;
    }
    const { scale, offsetX, offsetY } = getCanvasViewportTransform(rect.width, rect.height);
    const px = offsetX + neuron.x * scale;
    const py = offsetY + (neuron.y + BRAIN_Y_OFFSET) * scale;
    setTooltip({
      neuron,
      x: Math.min(Math.max(8, rect.width - 230), Math.max(8, px + 14)),
      y: Math.min(Math.max(8, rect.height - 96), Math.max(8, py - 14)),
    });
  };

  return (
    <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden flex-1 min-h-[420px] flex flex-col">
      {/* Region Legend Overlay */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[var(--border)] text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-3">
          {BRAIN_LOBE_ORDER.map((lobeKey) => {
            const meta = BRAIN_LOBES[lobeKey];
            return (
              <span key={lobeKey} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: `var(${meta.token})` }}
                />
                <span>{meta.shortLabel}</span>
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-3 ml-auto">
          {headerControls}
          <span
            role="status"
            aria-live="polite"
            data-testid="status-readout"
            className="font-mono text-[var(--foreground)]"
          >
            {statusReadout}
          </span>
        </div>
      </div>

      {memoryHeatEnabled && (
        <MemoryHeatLegendBar
          heatmap={heatmap}
          isLightTheme={isLightTheme}
          onStartRecall={onStartRecall}
        />
      )}

      {/* Interactive Anatomical Canvas Stage */}
      <div className="relative w-full flex-1 min-h-[380px]">
        <canvas
          ref={canvasRef}
          data-testid="brain-canvas"
          role="img"
          aria-label={`Anatomical human brain neural network showing ${neurons.length} neurons across five cognitive lobes. ${statusReadout}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onClick={handleClick}
          className={`w-full h-full block ${hoveredId ? 'cursor-pointer' : 'cursor-default'}`}
        />

        {/* Keyboard-accessible neuron list so keyboard and assistive-tech users can inspect and trigger every neuron */}
        <div
          className="visually-hidden"
          aria-label="Keyboard neuron triggers"
        >
          {neurons.map((neuron) => (
            <button
              key={neuron.id}
              type="button"
              onFocus={() => handleKeyboardFocus(neuron)}
              onBlur={() => setTooltip(null)}
              onClick={() => onSelectNeuron(neuron)}
            >
              {mode === 'recall'
                ? 'Answer with'
                : mode === 'connect'
                  ? 'Select for bridge:'
                  : 'Fire'}{' '}
              {neuron.title} ({BRAIN_LOBES[neuron.lobe].shortLabel})
            </button>
          ))}
        </div>

        {/* Hover / Focus Tooltip */}
        {tooltip && (
          <div
            data-testid="neuron-tooltip"
            style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
            className="pointer-events-none absolute z-10 rounded-lg border border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xs px-3 py-2 shadow-lg text-xs max-w-[224px] space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--foreground)] truncate">
                {tooltip.neuron.title}
              </span>
              <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] shrink-0">
                {tooltip.neuron.sourceType}
              </span>
            </div>
            <div className="text-[11px] flex items-center gap-1.5 text-[var(--muted-foreground)]">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: `var(${BRAIN_LOBES[tooltip.neuron.lobe].token})`,
                }}
              />
              <span className="truncate">
                {BRAIN_LOBES[tooltip.neuron.lobe].shortLabel}
              </span>
            </div>
            <p className="text-[var(--muted-foreground)] leading-snug">
              {tooltip.neuron.summary}
            </p>
            {memoryHeatEnabled && heatmapByNeuron.get(tooltip.neuron.id) && (
              <NeuronHeatTooltipDetails heat={heatmapByNeuron.get(tooltip.neuron.id)!} />
            )}
          </div>
        )}
      </div>

      {/* Footer Legend */}
      <div className="px-4 py-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <span className="flex items-center gap-3">
          {isConnectMode ? (
            <>
              <span>● A / B endpoint</span>
              <span>━ Shortest bridge</span>
              <span>✦ Sequential pulse</span>
            </>
          ) : (
            <>
              <span>● Origin</span>
              <span>◉ Hop 1 (Direct trigger)</span>
              <span>○ Hop 2 (Secondary echo)</span>
            </>
          )}
        </span>
        <span>
          {mode === 'recall'
            ? 'Click or select the matching neuron to answer'
            : mode === 'connect'
              ? 'Click neurons to fill From (A) and To (B)'
              : 'Click any neuron to fire from it'}
        </span>
      </div>
    </div>
  );
}
