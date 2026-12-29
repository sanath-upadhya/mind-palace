import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { fetchRecallHeatmap } from '../../api/brainApi';
import { computeCascade } from '../../lib/cascade';
import {
  formatHeatPercent,
  formatLastReviewed,
  getHeatColor,
  indexHeatmapByNeuron,
  selectLobeNeedingRefresh,
} from '../../lib/memoryHeat';
import { TEST_NEURONS, TEST_SYNAPSES } from '../../test/fixtures';
import type { RecallHeatmap } from '../../types/brain';
import { Brain3DCanvas } from '../Brain3DCanvas';
import { BrainCanvas } from '../BrainCanvas';
import { SynapticTraceInspector } from '../SynapticTraceInspector';

const sampleNeurons = TEST_NEURONS;
const sampleSynapses = TEST_SYNAPSES;
const sampleCascade = computeCascade(sampleNeurons[0], sampleNeurons, sampleSynapses);

const sampleHeatmap: RecallHeatmap = {
  generatedAt: '2026-12-29T00:00:00Z',
  neurons: [
    {
      neuronId: sampleNeurons[0].id,
      lobe: sampleNeurons[0].lobe,
      heat: 0.92,
      status: 'STRONG',
      promptCount: 2,
      dueCount: 0,
      bestStreak: 4,
      lastReviewedAt: '2026-12-28T23:30:00Z',
      nextReviewAt: '2026-12-31T23:30:00Z',
    },
    {
      neuronId: sampleNeurons[1].id,
      lobe: sampleNeurons[1].lobe,
      heat: 0.42,
      status: 'DUE',
      promptCount: 1,
      dueCount: 1,
      bestStreak: 2,
      lastReviewedAt: '2026-12-27T00:00:00Z',
      nextReviewAt: '2026-12-28T00:00:00Z',
    },
  ],
  lobes: [
    { lobe: 'FRONTAL', averageHeat: 0.92, trackedCount: 1, dueCount: 0, untrackedCount: 0 },
    { lobe: 'PARIETAL', averageHeat: 0.42, trackedCount: 1, dueCount: 1, untrackedCount: 0 },
    { lobe: 'TEMPORAL', averageHeat: 0, trackedCount: 0, dueCount: 0, untrackedCount: 1 },
    { lobe: 'OCCIPITAL', averageHeat: 0, trackedCount: 0, dueCount: 0, untrackedCount: 1 },
    { lobe: 'CEREBELLUM', averageHeat: 0, trackedCount: 0, dueCount: 0, untrackedCount: 1 },
  ],
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('memoryHeat helpers & fetchRecallHeatmap', () => {
  it('fetches /api/recall/heatmap with publishedOnly query parameter', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeJsonResponse(sampleHeatmap));

    const result = await fetchRecallHeatmap({ publishedOnly: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('/api/recall/heatmap?publishedOnly=true');
    expect(result.neurons).toHaveLength(2);
    expect(result.lobes).toHaveLength(5);
  });

  it('formats heat percentages, relative review times, and color-blind-friendly palette', () => {
    expect(formatHeatPercent(0.876)).toBe('88%');
    expect(formatHeatPercent(-1)).toBe('0%');
    expect(formatHeatPercent(1.5)).toBe('100%');

    const now = Date.parse('2026-12-29T00:00:00Z');
    expect(formatLastReviewed(null, now)).toBe('Never reviewed');
    expect(formatLastReviewed('2026-12-28T23:59:30Z', now)).toBe('Just now');
    expect(formatLastReviewed('2026-12-28T23:45:00Z', now)).toBe('15m ago');
    expect(formatLastReviewed('2026-12-28T20:00:00Z', now)).toBe('4h ago');
    expect(formatLastReviewed('2026-12-26T00:00:00Z', now)).toBe('3d ago');

    const colors = new Set([
      getHeatColor('STRONG', false),
      getHeatColor('FADING', false),
      getHeatColor('DUE', false),
      getHeatColor('UNTRACKED', false),
    ]);
    expect(colors.size).toBe(4);
  });

  it('selects the lobe with the highest dueCount, then lowest averageHeat', () => {
    expect(selectLobeNeedingRefresh(sampleHeatmap.lobes)?.lobe).toBe('PARIETAL');

    const noDue = sampleHeatmap.lobes.map((l) => ({ ...l, dueCount: 0 }));
    expect(selectLobeNeedingRefresh(noDue)?.lobe).toBe('PARIETAL');

    const indexed = indexHeatmapByNeuron(sampleHeatmap);
    expect(indexed.get(sampleNeurons[0].id)?.status).toBe('STRONG');
  });
});

describe('Memory Heat UI components & App integration', () => {
  it('renders legend, priority lobe pill, Start Recall action, and tooltip heat details in BrainCanvas', () => {
    const onStartRecall = vi.fn();
    render(
      <BrainCanvas
        neurons={sampleNeurons}
        synapses={sampleSynapses}
        cascade={sampleCascade}
        statusReadout="Ready"
        waveNonce={1}
        motionPaused
        isLightTheme={false}
        onSelectNeuron={vi.fn()}
        memoryHeatEnabled
        heatmap={sampleHeatmap}
        onStartRecall={onStartRecall}
      />,
    );

    expect(screen.getByTestId('memory-heat-legend')).toBeInTheDocument();
    expect(screen.getByText('Strong')).toBeInTheDocument();
    expect(screen.getByText('Fading')).toBeInTheDocument();
    expect(screen.getByText('Due')).toBeInTheDocument();
    expect(screen.getByText('Untracked')).toBeInTheDocument();
    expect(screen.getByTestId('memory-heat-lobe-summary')).toHaveTextContent('Parietal');
    expect(screen.getByTestId('memory-heat-lobe-summary')).toHaveTextContent('1 due');

    fireEvent.click(screen.getByTestId('memory-heat-start-recall'));
    expect(onStartRecall).toHaveBeenCalledWith('PARIETAL');

    // Focus the first keyboard neuron button to trigger the tooltip
    const firstTrigger = screen.getByRole('button', {
      name: new RegExp(sampleNeurons[0].title),
    });
    fireEvent.focus(firstTrigger);

    const tooltip = screen.getByTestId('tooltip-memory-heat');
    expect(tooltip).toHaveTextContent('Strong');
    expect(tooltip).toHaveTextContent('Heat 92%');
    expect(tooltip).toHaveTextContent('0 due');
  });

  it('wires Memory Heat legend and Start Recall action into Brain3DCanvas', () => {
    const onStartRecall = vi.fn();
    render(
      <Brain3DCanvas
        neurons={sampleNeurons}
        synapses={sampleSynapses}
        cascade={sampleCascade}
        statusReadout="Ready 3D"
        waveNonce={1}
        motionPaused
        isLightTheme={false}
        onSelectNeuron={vi.fn()}
        memoryHeatEnabled
        heatmap={sampleHeatmap}
        onStartRecall={onStartRecall}
      />,
    );

    expect(screen.getByTestId('memory-heat-legend')).toBeInTheDocument();
    expect(screen.getByTestId('memory-heat-lobe-summary')).toHaveTextContent('Parietal');
    fireEvent.click(screen.getByTestId('memory-heat-start-recall'));
    expect(onStartRecall).toHaveBeenCalledWith('PARIETAL');
  });

  it('renders memory heat score, status badge, lastReviewedAt, and dueCount in SynapticTraceInspector', () => {
    const neuronsById = new Map(sampleNeurons.map((n) => [n.id, n]));
    render(
      <SynapticTraceInspector
        cascade={sampleCascade}
        neuronsById={neuronsById}
        onSelectNeuronId={vi.fn()}
        memoryHeatEnabled
        originHeat={sampleHeatmap.neurons[1]}
      />,
    );

    expect(screen.getByTestId('inspector-memory-heat')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-memory-heat-score')).toHaveTextContent('42%');
    expect(screen.getByTestId('inspector-memory-heat-status')).toHaveTextContent('Due');
    expect(screen.getByTestId('inspector-memory-last-reviewed')).toHaveTextContent(
      'Last reviewed:',
    );
    expect(screen.getByTestId('inspector-memory-due-count')).toHaveTextContent('1 due');
  });

  it('toggles Memory Heat in App header, fetches heatmap, and jumps to Recall Challenge', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return makeJsonResponse({
          status: 'UP',
          authEnabled: false,
          authenticated: true,
          publishedOnly: false,
        });
      }
      if (url.includes('/api/brain/ai-config')) {
        return makeJsonResponse({
          embeddingProvider: 'precomputed',
          threaderProvider: 'precomputed',
        });
      }
      if (url.includes('/api/brain/fire')) {
        return makeJsonResponse(sampleCascade);
      }
      if (url.includes('/api/recall/heatmap')) {
        return makeJsonResponse(sampleHeatmap);
      }
      if (url.includes('/api/recall/next')) {
        return makeJsonResponse({
          promptId: 'recall-1',
          prompt: 'Which concept links here?',
          hint: 'Think Parietal.',
          streak: 0,
          bestStreak: 0,
          attempts: 0,
          correctCount: 0,
          masteryScore: 0,
          lastReviewedAt: null,
          nextReviewAt: null,
          stats: {
            totalPrompts: 2,
            masteredPrompts: 1,
            duePrompts: 1,
            averageMastery: 0.5,
            currentGlobalStreak: 0,
            totalAttempts: 1,
            totalCorrect: 1,
          },
        });
      }
      if (url.includes('/api/recall/stats')) {
        return makeJsonResponse({
          totalPrompts: 2,
          masteredPrompts: 1,
          duePrompts: 1,
          averageMastery: 0.5,
          currentGlobalStreak: 0,
          totalAttempts: 1,
          totalCorrect: 1,
        });
      }
      return makeJsonResponse({ neurons: sampleNeurons, synapses: sampleSynapses });
    });

    render(<App />);

    const toggle = await screen.findByTestId('memory-heat-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('memory-heat-legend')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await waitFor(() => {
      expect(screen.getByTestId('memory-heat-legend')).toBeInTheDocument();
      expect(screen.getByTestId('memory-heat-lobe-summary')).toHaveTextContent('Parietal');
    });

    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/api/recall/heatmap')),
    ).toBe(true);

    // Jump into Recall Challenge via the Start Recall button
    fireEvent.click(screen.getByTestId('memory-heat-start-recall'));
    await waitFor(() => {
      expect(screen.getByText('Which concept links here?')).toBeInTheDocument();
    });
  });
});
