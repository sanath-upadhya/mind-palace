import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BRAIN_3D_SHELL,
  getAxonControlPoint3D,
  projectNeuronsTo3D,
} from '../lib/brain3dLayout';
import { reportClientError } from '../lib/errorReporting';
import type { Brain3DPoint } from '../lib/brain3dLayout';
import { canonicalSynapseKey, indexCascade, indexShortestPath } from '../lib/cascade';
import { getHeatColor, indexHeatmapByNeuron } from '../lib/memoryHeat';
import { BRAIN_LOBES, BRAIN_LOBE_ORDER } from '../types/brain';
import type { BrainLobe, Neuron } from '../types/brain';
import type { BrainCanvasProps } from './BrainCanvas';
import {
  MemoryHeatLegendBar,
  NeuronHeatTooltipDetails,
} from './MemoryHeatOverlay';

export interface Brain3DCanvasProps extends BrainCanvasProps {
  onSwitchTo2D?: () => void;
}

interface TooltipPosition {
  neuron: Neuron;
  x: number;
  y: number;
}

interface NeuronVisual {
  neuron: Neuron;
  point: Brain3DPoint;
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  halo: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  baseColor: THREE.Color;
}

interface EdgeVisual {
  key: string;
  sourceId: string;
  targetId: string;
  weight: number;
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  activeTube: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
  pulse: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  pulseGlow: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(-1.15, 1.15, 9.2);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0.18, 0.05, 0);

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

/**
 * Probes WebGL availability safely without throwing in headless or jsdom hosts.
 */
function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const probeCanvas = document.createElement('canvas');
    const ctx =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl') ||
      probeCanvas.getContext('experimental-webgl');
    if (!ctx) {
      return false;
    }
    // Verify it is actually a WebGL context and not a generic 2D test mock.
    return (
      typeof (ctx as WebGLRenderingContext).getShaderPrecisionFormat === 'function' ||
      typeof (ctx as WebGLRenderingContext).getParameter === 'function'
    );
  } catch {
    return false;
  }
}

function createHemisphereGeometry(side: -1 | 1): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;
  const { rx, ry, rz } = BRAIN_3D_SHELL.cerebrum;

  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Flatten the medial wall slightly along the longitudinal fissure.
    if (side < 0 && z > 0.25) {
      z = 0.25 + (z - 0.25) * 0.42;
    } else if (side > 0 && z < -0.25) {
      z = -0.25 + (z + 0.25) * 0.42;
    }

    // Subtle anatomical tapering: narrower frontal pole, fuller parietal dome,
    // gentle temporal fullness lower-laterally.
    const frontalTaper = x < 0 ? 1 - Math.abs(x) * 0.14 : 1 - x * 0.08;
    const lowerTuck = y < -0.2 ? 1 - (Math.abs(y) - 0.2) * 0.22 : 1;
    const sulciRipple =
      1 +
      0.028 * Math.sin(x * 7.2 + y * 3.1) * Math.cos(z * 5.4 + side * 0.7) +
      0.015 * Math.sin(y * 9.5 - x * 4.4);

    // Slight arch in the middle for an unmistakable cerebral silhouette.
    const archY = 0.14 * (1 - x * x);

    x = x * rx * sulciRipple;
    y = (y * ry * lowerTuck + archY) * sulciRipple;
    z = z * rz * frontalTaper * sulciRipple;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

function createCerebellumLobeGeometry(): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const pos = geo.attributes.position;
  const { rx, ry, rz } = BRAIN_3D_SHELL.cerebellum;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Horizontal cerebellar folia ridges
    const folia = 1 + 0.032 * Math.sin(y * 18.0);
    pos.setXYZ(i, x * rx * folia, y * ry, z * rz * folia);
  }

  geo.computeVertexNormals();
  return geo;
}

function createLabelTexture(
  canvas: HTMLCanvasElement,
  text: string,
  color: string,
  bold: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  const font = `${bold ? '600' : '500'} 26px system-ui, -apple-system, sans-serif`;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else {
        mat.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}

function buildAnatomicalShell(isLightTheme: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = 'anatomical-brain-shell';

  const shellColor = new THREE.Color(isLightTheme ? '#475569' : '#94a3b8');
  const wireColor = new THREE.Color(isLightTheme ? '#64748b' : '#cbd5e1');
  const rimColor = new THREE.Color(isLightTheme ? '#0284c7' : '#38bdf8');

  const cortexMaterial = new THREE.MeshPhysicalMaterial({
    color: shellColor,
    transparent: true,
    opacity: isLightTheme ? 0.08 : 0.075,
    roughness: 0.65,
    metalness: 0.05,
    depthWrite: false,
    side: THREE.FrontSide,
    emissive: rimColor,
    emissiveIntensity: isLightTheme ? 0.04 : 0.08,
  });

  const wireMaterial = new THREE.MeshBasicMaterial({
    color: wireColor,
    wireframe: true,
    transparent: true,
    opacity: isLightTheme ? 0.09 : 0.065,
    depthWrite: false,
  });

  // Left & Right Cerebral Hemispheres
  for (const side of [-1, 1] as const) {
    const hemiGeo = createHemisphereGeometry(side);
    const hemiMesh = new THREE.Mesh(hemiGeo, cortexMaterial.clone());
    hemiMesh.position.set(
      0,
      BRAIN_3D_SHELL.cerebrum.centerY,
      side * BRAIN_3D_SHELL.cerebrum.hemisphereOffsetZ,
    );
    group.add(hemiMesh);

    const hemiWire = new THREE.Mesh(hemiGeo.clone(), wireMaterial.clone());
    hemiWire.position.copy(hemiMesh.position);
    hemiWire.scale.setScalar(1.003);
    group.add(hemiWire);
  }

  // Subtle Corpus Callosum bridge
  const callosumGeo = new THREE.CapsuleGeometry(0.32, 1.35, 8, 16);
  callosumGeo.rotateZ(Math.PI / 2);
  const callosumMat = new THREE.MeshBasicMaterial({
    color: rimColor,
    transparent: true,
    opacity: isLightTheme ? 0.07 : 0.06,
    depthWrite: false,
  });
  const callosum = new THREE.Mesh(callosumGeo, callosumMat);
  callosum.position.set(0.05, 0.35, 0);
  callosum.scale.set(1.2, 0.55, 1.15);
  group.add(callosum);

  // Cerebellum (left & right tucked lobes with folia texture)
  const cerebellumMat = new THREE.MeshPhysicalMaterial({
    color: shellColor,
    transparent: true,
    opacity: isLightTheme ? 0.11 : 0.095,
    roughness: 0.72,
    metalness: 0.04,
    depthWrite: false,
  });
  const cerebellumWireMat = new THREE.MeshBasicMaterial({
    color: wireColor,
    wireframe: true,
    transparent: true,
    opacity: isLightTheme ? 0.11 : 0.08,
    depthWrite: false,
  });
  for (const side of [-1, 1] as const) {
    const cereGeo = createCerebellumLobeGeometry();
    const cereMesh = new THREE.Mesh(cereGeo, cerebellumMat.clone());
    cereMesh.position.set(
      BRAIN_3D_SHELL.cerebellum.centerX,
      BRAIN_3D_SHELL.cerebellum.centerY,
      side * BRAIN_3D_SHELL.cerebellum.hemisphereOffsetZ,
    );
    group.add(cereMesh);

    const cereWire = new THREE.Mesh(cereGeo.clone(), cerebellumWireMat.clone());
    cereWire.position.copy(cereMesh.position);
    cereWire.scale.setScalar(1.004);
    group.add(cereWire);
  }

  // Brainstem (tapered gentle backward tilt)
  const stemHeight = BRAIN_3D_SHELL.brainstem.topY - BRAIN_3D_SHELL.brainstem.bottomY;
  const stemGeo = new THREE.CylinderGeometry(
    BRAIN_3D_SHELL.brainstem.topRadius,
    BRAIN_3D_SHELL.brainstem.bottomRadius,
    stemHeight,
    18,
    1,
    false,
  );
  const stemMat = new THREE.MeshPhysicalMaterial({
    color: shellColor,
    transparent: true,
    opacity: isLightTheme ? 0.11 : 0.09,
    roughness: 0.75,
    metalness: 0.04,
    depthWrite: false,
  });
  const stemMesh = new THREE.Mesh(stemGeo, stemMat);
  stemMesh.position.set(
    (BRAIN_3D_SHELL.brainstem.topX + BRAIN_3D_SHELL.brainstem.bottomX) / 2,
    (BRAIN_3D_SHELL.brainstem.topY + BRAIN_3D_SHELL.brainstem.bottomY) / 2,
    0,
  );
  stemMesh.rotation.z = -0.22;
  group.add(stemMesh);

  cortexMaterial.dispose();
  wireMaterial.dispose();
  cerebellumMat.dispose();
  cerebellumWireMat.dispose();

  return group;
}

export function Brain3DCanvas({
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
  onSwitchTo2D,
}: Brain3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const shellGroupRef = useRef<THREE.Group | null>(null);
  const graphGroupRef = useRef<THREE.Group | null>(null);
  const neuronVisualsRef = useRef<Map<string, NeuronVisual>>(new Map());
  const edgeVisualsRef = useRef<EdgeVisual[]>([]);
  const waveStartRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0,
  );
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredIdRef = useRef<string | null>(null);

  const [webglSupported, setWebglSupported] = useState<boolean>(() => isWebGLAvailable());
  const [tooltip, setTooltip] = useState<TooltipPosition | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ?? false;
  });

  const positions3D = useMemo(() => projectNeuronsTo3D(neurons), [neurons]);
  const heatmapByNeuron = useMemo(() => indexHeatmapByNeuron(heatmap), [heatmap]);
  const { nodeMap, edgeMap } = useMemo(() => indexCascade(cascade), [cascade]);
  const {
    nodeMap: pathNodeMap,
    edgeMap: pathEdgeMap,
    cycleMs: pathCycleMs,
  } = useMemo(() => indexShortestPath(shortestPath), [shortestPath]);
  const isConnectMode = mode === 'connect';
  const reduceMotion = motionPaused || prefersReducedMotion;

  // Keep latest reactive values accessible inside the persistent animation loop
  const stateRef = useRef({
    cascade,
    shortestPath,
    connectFromId,
    connectToId,
    nodeMap,
    edgeMap,
    pathNodeMap,
    pathEdgeMap,
    pathCycleMs,
    memoryHeatEnabled,
    heatmapByNeuron,
    mode,
    reduceMotion,
    isLightTheme,
    onSelectNeuron,
  });
  useEffect(() => {
    stateRef.current = {
      cascade,
      shortestPath,
      connectFromId,
      connectToId,
      nodeMap,
      edgeMap,
      pathNodeMap,
      pathEdgeMap,
      pathCycleMs,
      memoryHeatEnabled,
      heatmapByNeuron,
      mode,
      reduceMotion,
      isLightTheme,
      onSelectNeuron,
    };
  }, [
    cascade,
    connectFromId,
    connectToId,
    edgeMap,
    heatmapByNeuron,
    isLightTheme,
    memoryHeatEnabled,
    mode,
    nodeMap,
    onSelectNeuron,
    pathCycleMs,
    pathEdgeMap,
    pathNodeMap,
    reduceMotion,
    shortestPath,
  ]);

  useEffect(() => {
    waveStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
  }, [cascade, shortestPath, waveNonce]);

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

  const resetCameraView = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) {
      return;
    }
    camera.position.copy(DEFAULT_CAMERA_POS);
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.update();
  }, []);

  // Initialize Three.js scene, renderer, lights, and OrbitControls once.
  useEffect(() => {
    if (!webglSupported) {
      return undefined;
    }
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      return undefined;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      reportClientError('WEBGL_INIT_FAILED', err);
      setWebglSupported(false);
      return undefined;
    }

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    renderer.setPixelRatio(dpr);
    const width = Math.max(1, container.clientWidth || 860);
    const height = Math.max(1, container.clientHeight || 420);
    renderer.setSize(width, height, false);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.copy(DEFAULT_CAMERA_POS);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 16;
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.update();
    controlsRef.current = controls;

    // Soft studio lighting
    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
    keyLight.position.set(-5, 6, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(6, -3, -6);
    scene.add(rimLight);

    const graphGroup = new THREE.Group();
    graphGroup.name = 'neural-graph-3d';
    scene.add(graphGroup);
    graphGroupRef.current = graphGroup;

    // ResizeObserver for crisp responsive viewport
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) {
              return;
            }
            const nextW = Math.max(1, entry.contentRect.width);
            const nextH = Math.max(1, entry.contentRect.height);
            camera.aspect = nextW / nextH;
            camera.updateProjectionMatrix();
            renderer.setSize(nextW, nextH, false);
          })
        : null;
    resizeObserver?.observe(container);

    const mutedColorTmp = new THREE.Color();
    const fgColorTmp = new THREE.Color();
    const primaryColorTmp = new THREE.Color();
    const pulsePosTmp = new THREE.Vector3();
    const borderColorTmp = new THREE.Color();
    const heatColorTmp = new THREE.Color();

    let rafId = 0;
    const renderFrame = (timestamp: number) => {
      controls.update();

      const current = stateRef.current;
      const elapsedMs = current.reduceMotion
        ? Number.POSITIVE_INFINITY
        : Math.max(0, timestamp - waveStartRef.current);
      const originId = current.mode === 'connect' ? null : (current.cascade?.origin.id ?? null);
      const hoveredId = hoveredIdRef.current;
      const isConnectModeFrame = current.mode === 'connect';
      const hasConnectedBridge = Boolean(isConnectModeFrame && current.shortestPath?.connected);
      const isConnectCandidateView = isConnectModeFrame && !hasConnectedBridge;
      const isRecallCandidateView = current.mode === 'recall' && !current.cascade;
      const cycleElapsedMs = current.reduceMotion
        ? Number.POSITIVE_INFINITY
        : elapsedMs % current.pathCycleMs;

      mutedColorTmp.set(
        readThemeVar(
          '--muted-foreground',
          current.isLightTheme ? '#475569' : '#94a3b8',
        ),
      );
      fgColorTmp.set(
        readThemeVar('--foreground', current.isLightTheme ? '#0f172a' : '#f1f5f9'),
      );
      primaryColorTmp.set(
        readThemeVar('--primary', current.isLightTheme ? '#0284c7' : '#38bdf8'),
      );
      borderColorTmp.set(
        readThemeVar('--border', current.isLightTheme ? '#cbd5e1' : '#243247'),
      );

      // Adjust light balance gently for light/dark themes
      hemiLight.intensity = current.isLightTheme ? 1.25 : 0.9;
      rimLight.intensity = current.isLightTheme ? 0.35 : 0.6;

      // Update synapses and traveling action-potential pulses
      for (const edge of edgeVisualsRef.current) {
        const activeBridgeEdge = isConnectModeFrame
          ? current.pathEdgeMap.get(edge.key)
          : undefined;
        const activeEdge = isConnectModeFrame ? undefined : current.edgeMap.get(edge.key);

        if (activeBridgeEdge) {
          edge.line.visible = false;
          edge.activeTube.visible = true;
          edge.activeTube.material.color.copy(primaryColorTmp);
          edge.activeTube.material.opacity = 0.92;

          if (
            !current.reduceMotion &&
            cycleElapsedMs >= activeBridgeEdge.startMs &&
            cycleElapsedMs <= activeBridgeEdge.arrivalMs
          ) {
            const legDuration = Math.max(
              120,
              activeBridgeEdge.arrivalMs - activeBridgeEdge.startMs,
            );
            const rawT = (cycleElapsedMs - activeBridgeEdge.startMs) / legDuration;
            const orientedT =
              activeBridgeEdge.fromId === edge.sourceId ? rawT : 1 - rawT;

            edge.curve.getPoint(orientedT, pulsePosTmp);
            edge.pulse.visible = true;
            edge.pulse.position.copy(pulsePosTmp);
            edge.pulse.material.color.set(0xffffff);

            edge.pulseGlow.visible = true;
            edge.pulseGlow.position.copy(pulsePosTmp);
            edge.pulseGlow.material.color.copy(primaryColorTmp);
          } else {
            edge.pulse.visible = false;
            edge.pulseGlow.visible = false;
          }
        } else if (activeEdge) {
          const endVisual = neuronVisualsRef.current.get(activeEdge.toId);
          const pulseColor =
            activeEdge.hop === 1
              ? primaryColorTmp
              : (endVisual?.baseColor ?? primaryColorTmp);

          const duration = Math.max(
            220,
            activeEdge.arrivalMs - activeEdge.parentArrivalMs,
          );
          const progress = current.reduceMotion
            ? 1
            : Math.max(
                0,
                Math.min(1, (elapsedMs - activeEdge.parentArrivalMs) / duration),
              );

          edge.line.visible = false;
          edge.activeTube.visible = true;
          edge.activeTube.material.color.copy(pulseColor);
          edge.activeTube.material.opacity = 0.28 + progress * 0.66;

          if (!current.reduceMotion && elapsedMs >= activeEdge.parentArrivalMs) {
            const rawT =
              progress < 1
                ? progress
                : (elapsedMs / 1500 + edge.weight) % 1;
            const orientedT =
              activeEdge.fromId === edge.sourceId ? rawT : 1 - rawT;

            edge.curve.getPoint(orientedT, pulsePosTmp);
            edge.pulse.visible = true;
            edge.pulse.position.copy(pulsePosTmp);
            edge.pulse.material.color.set(0xffffff);

            edge.pulseGlow.visible = true;
            edge.pulseGlow.position.copy(pulsePosTmp);
            edge.pulseGlow.material.color.copy(pulseColor);
          } else {
            edge.pulse.visible = false;
            edge.pulseGlow.visible = false;
          }
        } else {
          edge.line.visible = true;
          edge.line.material.color.copy(borderColorTmp);
          edge.line.material.opacity = hasConnectedBridge
            ? current.isLightTheme
              ? 0.14
              : 0.1
            : current.cascade
              ? current.isLightTheme
                ? 0.22
                : 0.16
              : current.isLightTheme
                ? 0.36
                : 0.28;
          edge.activeTube.visible = false;
          edge.pulse.visible = false;
          edge.pulseGlow.visible = false;
        }
      }

      // Update neurons (lobe color, memory heat overlay, cascade/bridge glow, dimming, hover, ripples)
      for (const visual of neuronVisualsRef.current.values()) {
        const pathInfo = isConnectModeFrame
          ? current.pathNodeMap.get(visual.neuron.id)
          : undefined;
        const isEndpoint =
          isConnectModeFrame &&
          (visual.neuron.id === current.connectFromId ||
            visual.neuron.id === current.connectToId);
        const hopInfo = isConnectModeFrame ? undefined : current.nodeMap.get(visual.neuron.id);
        const isLit = Boolean(hopInfo && elapsedMs >= hopInfo.arrivalMs);
        const isOrigin = visual.neuron.id === originId;
        const isHovered = visual.neuron.id === hoveredId;
        const heatEnabled = current.memoryHeatEnabled;
        const heatInfo = heatEnabled
          ? current.heatmapByNeuron.get(visual.neuron.id)
          : undefined;
        const heatStatus = heatInfo?.status ?? 'UNTRACKED';
        if (heatEnabled) {
          heatColorTmp.set(getHeatColor(heatStatus, current.isLightTheme));
        }

        let targetScale = 1.0;
        if (isConnectModeFrame) {
          if (isEndpoint) {
            targetScale = 1.58;
          } else if (pathInfo) {
            targetScale = 1.3;
          }
        } else if (isOrigin) {
          targetScale = 1.55;
        } else if (isLit && hopInfo?.hop === 1) {
          targetScale = 1.28;
        } else if (isLit && hopInfo?.hop === 2) {
          targetScale = 1.1;
        } else if (heatEnabled && heatStatus === 'STRONG') {
          targetScale = 1.18;
        } else if (heatEnabled && heatStatus === 'UNTRACKED') {
          targetScale = 0.84;
        }
        if (isHovered) {
          targetScale += 0.25;
        }
        visual.mesh.scale.setScalar(targetScale);

        if (isConnectModeFrame) {
          if (isEndpoint) {
            visual.mesh.material.color.copy(primaryColorTmp);
            visual.mesh.material.emissive.copy(primaryColorTmp);
            visual.mesh.material.emissiveIntensity = 0.92;
            visual.mesh.material.opacity = 1;
          } else if (pathInfo) {
            const c = heatEnabled ? heatColorTmp : visual.baseColor;
            visual.mesh.material.color.copy(c);
            visual.mesh.material.emissive.copy(c);
            visual.mesh.material.emissiveIntensity = 0.65;
            visual.mesh.material.opacity = 1;
          } else if (isHovered) {
            const c = heatEnabled ? heatColorTmp : visual.baseColor;
            visual.mesh.material.color.copy(c);
            visual.mesh.material.emissive.copy(c);
            visual.mesh.material.emissiveIntensity = 0.45;
            visual.mesh.material.opacity = 0.92;
          } else if (heatEnabled) {
            visual.mesh.material.color.copy(heatColorTmp);
            visual.mesh.material.emissive.copy(heatColorTmp);
            visual.mesh.material.emissiveIntensity =
              heatStatus === 'STRONG' ? 0.52 : heatStatus === 'DUE' ? 0.34 : heatStatus === 'FADING' ? 0.22 : 0;
            visual.mesh.material.opacity = heatStatus === 'UNTRACKED' ? 0.32 : 0.86;
          } else if (isConnectCandidateView) {
            visual.mesh.material.color.copy(visual.baseColor);
            visual.mesh.material.emissive.copy(visual.baseColor);
            visual.mesh.material.emissiveIntensity = 0.18;
            visual.mesh.material.opacity = 0.72;
          } else {
            visual.mesh.material.color.copy(mutedColorTmp);
            visual.mesh.material.emissive.set(0x000000);
            visual.mesh.material.emissiveIntensity = 0;
            visual.mesh.material.opacity = 0.2;
          }
        } else if (heatEnabled) {
          visual.mesh.material.color.copy(heatColorTmp);
          visual.mesh.material.emissive.copy(heatColorTmp);
          visual.mesh.material.emissiveIntensity = isOrigin
            ? 0.9
            : heatStatus === 'STRONG'
              ? 0.55 + (heatInfo?.heat ?? 0.8) * 0.35
              : heatStatus === 'DUE'
                ? 0.4
                : heatStatus === 'FADING'
                  ? 0.24
                  : 0;
          visual.mesh.material.opacity =
            isOrigin || isHovered
              ? 1
              : heatStatus === 'STRONG'
                ? 0.98
                : heatStatus === 'DUE'
                  ? 0.92
                  : heatStatus === 'FADING'
                    ? 0.82
                    : 0.34;
        } else if (isRecallCandidateView) {
          visual.mesh.material.color.copy(isHovered ? primaryColorTmp : visual.baseColor);
          visual.mesh.material.emissive.copy(isHovered ? primaryColorTmp : visual.baseColor);
          visual.mesh.material.emissiveIntensity = isHovered ? 0.55 : 0.24;
          visual.mesh.material.opacity = isHovered ? 1 : 0.88;
        } else if (isOrigin || isLit) {
          visual.mesh.material.color.copy(visual.baseColor);
          visual.mesh.material.emissive.copy(visual.baseColor);
          visual.mesh.material.emissiveIntensity = isOrigin
            ? 0.85
            : hopInfo?.hop === 1
              ? 0.58
              : 0.36;
          visual.mesh.material.opacity = hopInfo?.hop === 2 ? 0.92 : 1;
        } else if (isHovered) {
          visual.mesh.material.color.copy(visual.baseColor);
          visual.mesh.material.emissive.copy(visual.baseColor);
          visual.mesh.material.emissiveIntensity = 0.45;
          visual.mesh.material.opacity = 0.92;
        } else {
          visual.mesh.material.color.copy(mutedColorTmp);
          visual.mesh.material.emissive.set(0x000000);
          visual.mesh.material.emissiveIntensity = 0;
          visual.mesh.material.opacity = current.cascade ? 0.28 : 0.58;
        }

        // Soft volumetric halo
        const showHeatHalo = heatEnabled && heatStatus !== 'UNTRACKED';
        if (isOrigin || isEndpoint || pathInfo || isLit || isHovered || showHeatHalo) {
          visual.halo.visible = true;
          visual.halo.material.color.copy(
            isEndpoint || (isRecallCandidateView && isHovered)
              ? primaryColorTmp
              : heatEnabled
                ? heatColorTmp
                : visual.baseColor,
          );
          visual.halo.material.opacity = isEndpoint || isOrigin
            ? 0.28
            : showHeatHalo
              ? heatStatus === 'STRONG'
                ? 0.24
                : 0.14
              : pathInfo || hopInfo?.hop === 1
                ? 0.18
                : 0.11;
          visual.halo.scale.setScalar(
            isEndpoint || isOrigin ? 2.65 : heatEnabled && heatStatus === 'STRONG' ? 2.3 : 1.95,
          );
        } else {
          visual.halo.visible = false;
        }

        // Expanding ripple / soft DUE pulse ring facing camera
        const showConnectStepRipple =
          !current.reduceMotion &&
          isConnectModeFrame &&
          pathInfo &&
          cycleElapsedMs >= pathInfo.arrivalMs &&
          cycleElapsedMs - pathInfo.arrivalMs < 650;
        const showDueHeatRing = heatEnabled && heatStatus === 'DUE';

        if (
          !current.reduceMotion &&
          (isEndpoint ||
            showConnectStepRipple ||
            isOrigin ||
            (isLit && hopInfo && elapsedMs - hopInfo.arrivalMs < 750))
        ) {
          const ringProgress = isEndpoint || isOrigin
            ? (elapsedMs % 2000) / 2000
            : showConnectStepRipple
              ? (cycleElapsedMs - (pathInfo?.arrivalMs ?? 0)) / 650
              : (elapsedMs - (hopInfo?.arrivalMs ?? 0)) / 750;
          visual.ring.visible = true;
          visual.ring.quaternion.copy(camera.quaternion);
          visual.ring.scale.setScalar(1 + ringProgress * (isEndpoint || isOrigin ? 2.4 : 1.8));
          visual.ring.material.color.copy(
            isEndpoint || showConnectStepRipple
              ? primaryColorTmp
              : heatEnabled
                ? heatColorTmp
                : visual.baseColor,
          );
          visual.ring.material.opacity = (1 - ringProgress) * 0.65;
        } else if (showDueHeatRing) {
          const pulse = current.reduceMotion
            ? 0.5
            : 0.5 + 0.5 * Math.sin((timestamp / 550) + (visual.point.x * 1.4));
          visual.ring.visible = true;
          visual.ring.quaternion.copy(camera.quaternion);
          visual.ring.scale.setScalar(1.18 + pulse * 0.42);
          visual.ring.material.color.copy(heatColorTmp);
          visual.ring.material.opacity = 0.45 + pulse * 0.35;
        } else {
          visual.ring.visible = false;
        }

        // Billboard label opacity
        const isBridgeLabel = isConnectModeFrame && Boolean(isEndpoint || pathInfo);
        const isPrimaryLabel = isOrigin || isBridgeLabel || (isLit && hopInfo?.hop === 1);
        const labelActive =
          isRecallCandidateView ||
          isConnectCandidateView ||
          isOrigin ||
          isLit ||
          isBridgeLabel ||
          isHovered ||
          (heatEnabled && heatStatus !== 'UNTRACKED');
        visual.labelSprite.material.opacity = labelActive
          ? isPrimaryLabel || isHovered
            ? 1
            : heatEnabled && heatStatus !== 'UNTRACKED'
              ? 0.92
              : isConnectCandidateView
                ? 0.72
                : 0.86
          : hasConnectedBridge
            ? 0.24
            : 0.36;
        visual.labelSprite.position.set(
          visual.point.x,
          visual.point.y + (isOrigin || isEndpoint ? 0.36 : 0.28),
          visual.point.z,
        );
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      controls.dispose();
      if (shellGroupRef.current) {
        disposeObjectTree(shellGroupRef.current);
        shellGroupRef.current = null;
      }
      if (graphGroupRef.current) {
        disposeObjectTree(graphGroupRef.current);
        graphGroupRef.current = null;
      }
      neuronVisualsRef.current.clear();
      edgeVisualsRef.current = [];
      renderer.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [webglSupported]);

  // Rebuild translucent anatomical shell when theme changes.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !webglSupported) {
      return;
    }
    if (shellGroupRef.current) {
      scene.remove(shellGroupRef.current);
      disposeObjectTree(shellGroupRef.current);
      shellGroupRef.current = null;
    }
    const shell = buildAnatomicalShell(isLightTheme);
    scene.add(shell);
    shellGroupRef.current = shell;
  }, [isLightTheme, webglSupported]);

  // Rebuild 3D neuron meshes, labels, and curved axon arcs when graph or theme changes.
  useEffect(() => {
    const group = graphGroupRef.current;
    if (!group || !webglSupported) {
      return;
    }

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    disposeObjectTree(group);
    neuronVisualsRef.current.clear();
    edgeVisualsRef.current = [];

    const fgCol = readThemeVar('--foreground', isLightTheme ? '#0f172a' : '#f1f5f9');
    const borderCol = readThemeVar('--border', isLightTheme ? '#cbd5e1' : '#243247');
    const primaryCol = readThemeVar('--primary', isLightTheme ? '#0284c7' : '#38bdf8');

    // 1. Curved 3D Axon Arcs + Action-Potential Pulse Spheres
    const newEdges: EdgeVisual[] = [];
    for (const synapse of synapses) {
      const a = positions3D.get(synapse.sourceId);
      const b = positions3D.get(synapse.targetId);
      if (!a || !b) {
        continue;
      }

      const startVec = new THREE.Vector3(a.x, a.y, a.z);
      const endVec = new THREE.Vector3(b.x, b.y, b.z);
      const ctrl = getAxonControlPoint3D(a, b);
      const ctrlVec = new THREE.Vector3(ctrl.x, ctrl.y, ctrl.z);
      const curve = new THREE.QuadraticBezierCurve3(startVec, ctrlVec, endVec);

      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
      const lineMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(borderCol),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      group.add(line);

      const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.026, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(primaryCol),
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const activeTube = new THREE.Mesh(tubeGeo, tubeMat);
      activeTube.visible = false;
      group.add(activeTube);

      const pulseGeo = new THREE.SphereGeometry(0.055, 10, 10);
      const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const pulse = new THREE.Mesh(pulseGeo, pulseMat);
      pulse.visible = false;
      group.add(pulse);

      const pulseGlowGeo = new THREE.SphereGeometry(0.115, 10, 10);
      const pulseGlowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(primaryCol),
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      });
      const pulseGlow = new THREE.Mesh(pulseGlowGeo, pulseGlowMat);
      pulseGlow.visible = false;
      group.add(pulseGlow);

      newEdges.push({
        key: canonicalSynapseKey(synapse.sourceId, synapse.targetId),
        sourceId: synapse.sourceId,
        targetId: synapse.targetId,
        weight: synapse.weight,
        curve,
        line,
        activeTube,
        pulse,
        pulseGlow,
      });
    }
    edgeVisualsRef.current = newEdges;

    // 2. Neurons (Soma, Halo, Ripple Ring, Billboard Label)
    const newNeuronVisuals = new Map<string, NeuronVisual>();
    for (const neuron of neurons) {
      const point = positions3D.get(neuron.id);
      if (!point) {
        continue;
      }
      const baseColor = new THREE.Color(readLobeColor(neuron.lobe));

      const sphereGeo = new THREE.SphereGeometry(0.14, 20, 16);
      const sphereMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(sphereGeo, sphereMat);
      mesh.position.set(point.x, point.y, point.z);
      mesh.userData = { neuronId: neuron.id };
      group.add(mesh);

      const haloGeo = new THREE.SphereGeometry(0.16, 14, 12);
      const haloMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.copy(mesh.position);
      halo.visible = false;
      group.add(halo);

      const ringGeo = new THREE.RingGeometry(0.18, 0.22, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(mesh.position);
      ring.visible = false;
      group.add(ring);

      const labelCanvas = document.createElement('canvas');
      labelCanvas.width = 512;
      labelCanvas.height = 64;
      createLabelTexture(labelCanvas, neuron.label, fgCol, false);
      const labelTexture = new THREE.CanvasTexture(labelCanvas);
      labelTexture.needsUpdate = true;
      const spriteMat = new THREE.SpriteMaterial({
        map: labelTexture,
        transparent: true,
        depthTest: false,
      });
      const labelSprite = new THREE.Sprite(spriteMat);
      labelSprite.scale.set(1.85, 0.23, 1);
      labelSprite.position.set(point.x, point.y + 0.28, point.z);
      group.add(labelSprite);

      newNeuronVisuals.set(neuron.id, {
        neuron,
        point,
        mesh,
        halo,
        ring,
        labelSprite,
        labelCanvas,
        labelTexture,
        baseColor,
      });
    }
    neuronVisualsRef.current = newNeuronVisuals;
  }, [isLightTheme, neurons, positions3D, synapses, webglSupported]);

  const raycastNeuron = useCallback((clientX: number, clientY: number): Neuron | null => {
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);

    const meshes = Array.from(neuronVisualsRef.current.values()).map((v) => v.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) {
      return null;
    }
    const neuronId = hits[0].object.userData.neuronId as string | undefined;
    if (!neuronId) {
      return null;
    }
    return neuronVisualsRef.current.get(neuronId)?.neuron ?? null;
  }, []);

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!webglSupported) {
      return;
    }
    const hit = raycastNeuron(event.clientX, event.clientY);
    if (!hit) {
      hoveredIdRef.current = null;
      setTooltip(null);
      return;
    }
    hoveredIdRef.current = hit.id;
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    const maxLeft = Math.max(8, rect.width - 230);
    const maxTop = Math.max(8, rect.height - 96);
    setTooltip({
      neuron: hit,
      x: Math.min(maxLeft, Math.max(8, event.clientX - rect.left + 14)),
      y: Math.min(maxTop, Math.max(8, event.clientY - rect.top - 12)),
    });
  };

  const handlePointerLeave = () => {
    hoveredIdRef.current = null;
    setTooltip(null);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointerDownPosRef.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!start) {
      return;
    }
    // Only treat as a click if the user didn't drag to orbit.
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
      return;
    }
    const hit = raycastNeuron(event.clientX, event.clientY);
    if (hit) {
      onSelectNeuron(hit);
    }
  };

  const handleKeyboardFocus = (neuron: Neuron) => {
    hoveredIdRef.current = neuron.id;
    setTooltip({ neuron, x: 16, y: 16 });
  };

  const handleKeyboardBlur = () => {
    hoveredIdRef.current = null;
    setTooltip(null);
  };

  return (
    <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden flex-1 min-h-[420px] flex flex-col">
      {/* Region Legend Overlay + Optional 2D | 3D Toggle + Status Readout */}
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

      {/* Interactive 3D WebGL Brain Stage */}
      <div
        ref={containerRef}
        className="relative w-full flex-1 min-h-[380px]"
      >
        {webglSupported ? (
          <>
            <canvas
              ref={canvasRef}
              data-testid="brain-3d-canvas"
              role="img"
              aria-label={`Interactive 3D anatomical human brain neural network showing ${neurons.length} neurons across five cognitive lobes. Drag to orbit, scroll to zoom, double-click to reset view. ${statusReadout}`}
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onDoubleClick={resetCameraView}
              className={`w-full h-full block ${tooltip ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
            />

            <button
              type="button"
              onClick={resetCameraView}
              data-testid="reset-3d-view"
              className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)]/90 backdrop-blur-xs text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--background)] transition-colors cursor-pointer"
            >
              Reset view
            </button>
          </>
        ) : (
          <div
            data-testid="webgl-fallback"
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[var(--background)]/40"
          >
            <div className="w-10 h-10 rounded-full border border-[var(--border)] bg-[var(--card)] flex items-center justify-center text-lg">
              3D
            </div>
            <div className="max-w-sm space-y-1">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                WebGL is unavailable in this browser
              </h3>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                3D Rotatable Brain Mode requires hardware or software WebGL support.
                You can continue exploring cascades in the 2D anatomical brain view.
              </p>
            </div>
            {onSwitchTo2D && (
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Switch to 2D view
              </button>
            )}
          </div>
        )}

        {/* Keyboard-accessible neuron list so keyboard and assistive-tech users can inspect and trigger every neuron */}
        <div className="visually-hidden" aria-label="Keyboard neuron triggers">
          {neurons.map((neuron) => (
            <button
              key={neuron.id}
              type="button"
              onFocus={() => handleKeyboardFocus(neuron)}
              onBlur={handleKeyboardBlur}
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
        {tooltip && webglSupported && (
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
          {webglSupported
            ? 'Drag to orbit · Scroll to zoom · Double-click to reset'
            : mode === 'recall'
              ? 'Click or select the matching neuron to answer'
              : mode === 'connect'
                ? 'Click neurons to fill From (A) and To (B)'
                : 'Click any neuron to fire from it'}
        </span>
      </div>
    </div>
  );
}

export default Brain3DCanvas;
