import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { computeCascade, computeShortestPath, resolveTopic } from '../../lib/cascade';
import { TEST_NEURONS, TEST_SNAPSHOT, TEST_SYNAPSES } from '../../test/fixtures';
import { ConnectBridgePanel } from '../ConnectBridgePanel';

afterEach(() => {
  vi.restoreAllMocks();
});

function mockBackendWithPath() {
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

    if (url.startsWith('/api/health')) {
      return new Response(
        JSON.stringify({
          status: 'UP',
          authEnabled: false,
          authenticated: true,
          publishedOnly: false,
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
      return new Response(
        JSON.stringify(computeCascade(matched, TEST_NEURONS, TEST_SYNAPSES)),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.startsWith('/api/brain/path')) {
      const parsed = new URL(url, 'http://localhost');
      const from = resolveTopic(parsed.searchParams.get('from') ?? '', TEST_NEURONS);
      const to = resolveTopic(parsed.searchParams.get('to') ?? '', TEST_NEURONS);
      if (!from || !to) {
        return new Response('', { status: 404 });
      }
      return new Response(
        JSON.stringify(computeShortestPath(from, to, TEST_NEURONS, TEST_SYNAPSES)),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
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

describe('Connect A → B Shortest-Path Finder UI', () => {
  it('renders hop count, combined strength, explanations, Swap, and Reset in ConnectBridgePanel', async () => {
    const user = userEvent.setup();
    const poker = TEST_NEURONS.find((n) => n.id === 'poker')!;
    const cricket = TEST_NEURONS.find((n) => n.id === 'cricket')!;
    const bridge = computeShortestPath(poker, cricket, TEST_NEURONS, TEST_SYNAPSES);

    const onChangeFrom = vi.fn();
    const onChangeTo = vi.fn();
    const onSwap = vi.fn();
    const onReset = vi.fn();

    render(
      <ConnectBridgePanel
        neurons={TEST_NEURONS}
        fromId="poker"
        toId="cricket"
        shortestPath={bridge}
        isLoading={false}
        errorMessage={null}
        onChangeFrom={onChangeFrom}
        onChangeTo={onChangeTo}
        onSwap={onSwap}
        onReset={onReset}
      />,
    );

    expect(screen.getByTestId('bridge-hop-count')).toHaveTextContent('2 hops');
    expect(screen.getByTestId('bridge-strength')).toHaveTextContent('87%');
    expect(screen.getByTestId('bridge-steps-list')).toHaveTextContent(
      TEST_SYNAPSES[0].explanation,
    );

    await user.click(screen.getByTestId('bridge-swap-button'));
    expect(onSwap).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('bridge-reset-button'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('switches to Connect mode in App, fills slots via searchable picker and canvas clicks, and works in 3D view', async () => {
    const user = userEvent.setup();
    mockBackendWithPath();

    render(<App />);

    await screen.findByTestId('brain-canvas');
    await user.click(screen.getByTestId('mode-connect-button'));

    expect(screen.getByTestId('connect-bridge-panel')).toBeInTheDocument();
    expect(screen.getByTestId('bridge-empty-prompt')).toBeInTheDocument();

    // Fill From via searchable picker
    const fromInput = screen.getByTestId('bridge-from-input');
    await user.click(fromInput);
    await user.type(fromInput, 'poker');
    await user.click(screen.getByRole('option', { name: /Texas Hold'em Poker/i }));

    // Fill To by clicking the keyboard-accessible neuron button on the 2D brain
    await user.click(
      screen.getByRole('button', { name: /Select for bridge: IPL Cricket Predictor/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('bridge-result')).toBeInTheDocument();
    });
    expect(screen.getByTestId('bridge-hop-count')).toHaveTextContent('2 hops');
    expect(screen.getByTestId('status-readout')).toHaveTextContent(
      'Bridge: Poker → Cricket ML (2 hops)',
    );

    // Swap endpoints
    await user.click(screen.getByTestId('bridge-swap-button'));
    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent(
        'Bridge: Cricket ML → Poker (2 hops)',
      );
    });

    // Switch to 3D brain view and verify Connect mode props wire through cleanly
    const toggle = screen.getByTestId('brain-view-toggle');
    await user.click(toggle.querySelector('button:last-of-type')!);
    await waitFor(() => {
      expect(screen.getByTestId('webgl-fallback')).toBeInTheDocument();
    });
    expect(screen.getByTestId('connect-bridge-panel')).toBeInTheDocument();

    // Reset clears both slots
    await user.click(screen.getByTestId('bridge-reset-button'));
    await waitFor(() => {
      expect(screen.getByTestId('bridge-empty-prompt')).toBeInTheDocument();
    });
  });

  it('shows disconnected alert cleanly when no bridge exists', () => {
    const poker = TEST_NEURONS[0];
    const island = { ...TEST_NEURONS[1], id: 'island', label: 'Island', title: 'Island' };
    const disconnected = computeShortestPath(poker, island, [poker, island], []);

    render(
      <ConnectBridgePanel
        neurons={[poker, island]}
        fromId="poker"
        toId="island"
        shortestPath={disconnected}
        isLoading={false}
        errorMessage={null}
        onChangeFrom={vi.fn()}
        onChangeTo={vi.fn()}
        onSwap={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(screen.getByTestId('bridge-disconnected')).toHaveTextContent(
      /No synaptic bridge found/i,
    );
  });
});
