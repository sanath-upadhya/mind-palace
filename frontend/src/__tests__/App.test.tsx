import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { computeCascade, resolveTopic } from '../lib/cascade';
import { TEST_NEURONS, TEST_SNAPSHOT, TEST_SYNAPSES } from '../test/fixtures';

function mockLiveBackend() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.startsWith('/api/brain/ai-config')) {
      return new Response(
        JSON.stringify({
          embeddingProvider: 'precomputed',
          threaderProvider: 'precomputed',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.startsWith('/api/brain/fire')) {
      const parsed = new URL(url, 'http://localhost');
      const topic = parsed.searchParams.get('topic') ?? '';
      const matched = resolveTopic(topic, TEST_NEURONS);
      if (!matched) {
        return new Response('', { status: 404 });
      }
      const cascade = computeCascade(matched, TEST_NEURONS, TEST_SYNAPSES);
      return new Response(JSON.stringify(cascade), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.startsWith('/api/brain')) {
      return new Response(JSON.stringify(TEST_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('', { status: 404 });
  });
}

describe('App integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the brain graph, boots with Poker cascade, fires topics, and reports unmatched queries', async () => {
    const user = userEvent.setup();
    mockLiveBackend();

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });

    expect(
      screen.getByText(/8 learned topics · 7 weighted synapses/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId('ai-config-badge')).toHaveTextContent('AI: precomputed');
    expect(
      screen.getByRole('heading', { name: "Texas Hold'em Poker" }),
    ).toBeInTheDocument();

    // Fire Raft topic via prompt input
    const input = screen.getByLabelText(/say or type a topic to fire/i);
    await user.clear(input);
    await user.type(input, 'raft');
    await user.click(screen.getByRole('button', { name: /fire signal/i }));

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent(
        'Firing: Raft Consensus',
      );
    });
    expect(
      screen.getByRole('heading', { name: 'Raft / Quorum Consensus' }),
    ).toBeInTheDocument();

    // Unmatched topic shows polite status message without losing inspector stability
    await user.clear(input);
    await user.type(input, 'atlantis');
    await user.click(screen.getByRole('button', { name: /fire signal/i }));

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent(
        'No neuron matched "atlantis"',
      );
    });
  });

  it('renders a graceful error state when the backend is unreachable and recovers on Retry', async () => {
    const user = userEvent.setup();
    let backendOnline = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (!backendOnline) {
        throw new TypeError('Failed to fetch');
      }
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/brain/ai-config')) {
        return new Response(
          JSON.stringify({
            embeddingProvider: 'precomputed',
            threaderProvider: 'precomputed',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/brain/fire')) {
        const cascade = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);
        return new Response(JSON.stringify(cascade), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(TEST_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('brain-error-state')).toBeInTheDocument();
    });
    expect(
      screen.getByText('Mind Palace Backend Unreachable'),
    ).toBeInTheDocument();

    backendOnline = true;
    await user.click(screen.getByRole('button', { name: /retry connection/i }));

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });
  });

  it('renders a graceful empty state when the backend returns zero neurons', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/brain/ai-config')) {
        return new Response(
          JSON.stringify({
            embeddingProvider: 'precomputed',
            threaderProvider: 'precomputed',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ neurons: [], synapses: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('brain-empty-state')).toBeInTheDocument();
    });
    expect(screen.getByText('No Neurons in This View Yet')).toBeInTheDocument();
  });

  it('hides Enrich Pending in precomputed mode and runs batch enrichment when PENDING neurons exist in ollama/api mode', async () => {
    const user = userEvent.setup();
    let providerMode = 'precomputed';
    let pendingEnriched = false;

    const pendingNeuron = {
      ...TEST_NEURONS[0],
      id: 'kalman',
      label: 'Kalman Filter',
      title: 'Kalman State Estimation',
      enrichmentStatus: 'PENDING' as const,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/brain/ai-config')) {
        return new Response(
          JSON.stringify({
            embeddingProvider: providerMode,
            threaderProvider: providerMode,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.startsWith('/api/enrichment/run') && method === 'POST') {
        pendingEnriched = true;
        return new Response(
          JSON.stringify({
            embeddingProvider: 'ollama',
            threaderProvider: 'ollama',
            totalPending: 1,
            enrichedCount: 1,
            failedCount: 0,
            synapsesCreated: 1,
            results: [],
            failures: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      const currentNeurons = [
        ...TEST_NEURONS,
        {
          ...pendingNeuron,
          enrichmentStatus: pendingEnriched ? ('READY' as const) : ('PENDING' as const),
        },
      ];
      const currentSynapses = pendingEnriched
        ? [
            ...TEST_SYNAPSES,
            {
              sourceId: 'kalman',
              targetId: 'ptp',
              weight: 0.84,
              kind: 'Math',
              explanation: 'Filtering noisy clock and sensor drift.',
            },
          ]
        : TEST_SYNAPSES;

      if (url.startsWith('/api/brain/fire')) {
        const cascade = computeCascade(TEST_NEURONS[0], currentNeurons, currentSynapses);
        return new Response(JSON.stringify(cascade), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({ neurons: currentNeurons, synapses: currentSynapses }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });
    // Hidden in precomputed mode even when a PENDING neuron exists
    expect(screen.queryByTestId('enrich-pending-button')).toBeNull();
    unmount();

    // Switch active provider to ollama -> Enrich Pending (1) button appears
    providerMode = 'ollama';
    render(<App />);

    const enrichBtn = await screen.findByTestId('enrich-pending-button');
    expect(enrichBtn).toHaveTextContent('Enrich Pending (1)');

    await user.click(enrichBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('enrich-pending-button')).toBeNull();
    });
    expect(screen.getByTestId('status-readout')).toHaveTextContent(
      'Enriched 1 topic (+1 synapse)',
    );
    expect(
      screen.getByText(/9 learned topics · 8 weighted synapses/i),
    ).toBeInTheDocument();
  });
});
