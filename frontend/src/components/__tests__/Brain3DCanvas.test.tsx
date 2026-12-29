import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { computeCascade } from '../../lib/cascade';
import { TEST_NEURONS, TEST_SNAPSHOT, TEST_SYNAPSES } from '../../test/fixtures';
import { Brain3DCanvas } from '../Brain3DCanvas';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Brain3DCanvas and 2D | 3D toggle', () => {
  it('renders a graceful WebGL fallback with Switch to 2D button and retains keyboard neuron access', async () => {
    const user = userEvent.setup();
    const onSelectNeuron = vi.fn();
    const onSwitchTo2D = vi.fn();
    const cascade = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);

    render(
      <Brain3DCanvas
        neurons={TEST_NEURONS}
        synapses={TEST_SYNAPSES}
        cascade={cascade}
        statusReadout="Firing: Poker"
        waveNonce={1}
        motionPaused={true}
        isLightTheme={false}
        onSelectNeuron={onSelectNeuron}
        onSwitchTo2D={onSwitchTo2D}
      />,
    );

    const fallback = screen.getByTestId('webgl-fallback');
    expect(fallback).toBeInTheDocument();
    expect(fallback).toHaveTextContent(/WebGL is unavailable/i);
    expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');

    await user.click(screen.getByRole('button', { name: /Switch to 2D view/i }));
    expect(onSwitchTo2D).toHaveBeenCalledTimes(1);

    // Keyboard-accessible neuron triggers still fire in fallback mode
    const kbdButton = screen.getByRole('button', {
      name: /Fire IPL Cricket Predictor/i,
    });
    await user.click(kbdButton);
    expect(onSelectNeuron).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cricket' }),
    );
  });

  it('defaults to 2D canvas in App, lazy-loads 3D view on toggle, and returns cleanly to 2D', async () => {
    const user = userEvent.setup();
    const pokerCascade = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);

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
      if (url.startsWith('/api/brain/fire')) {
        return new Response(JSON.stringify(pokerCascade), {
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
      if (url.startsWith('/api/health')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            authEnabled: false,
            authenticated: true,
            publishedOnly: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('', { status: 404 });
    });

    render(<App />);

    // Default view is the 2D HTML5 canvas
    const canvas2d = await screen.findByTestId('brain-canvas');
    expect(canvas2d).toBeInTheDocument();

    const toggle = screen.getByTestId('brain-view-toggle');
    const btn2d = toggle.querySelector('button:first-of-type')!;
    const btn3d = toggle.querySelector('button:last-of-type')!;
    expect(btn2d).toHaveAttribute('aria-pressed', 'true');
    expect(btn3d).toHaveAttribute('aria-pressed', 'false');

    // Switch to 3D mode (lazy-loaded via React.lazy + Suspense)
    await user.click(btn3d);

    await waitFor(() => {
      expect(screen.getByTestId('webgl-fallback')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('brain-canvas')).toBeNull();

    // Return to 2D view via fallback button
    await user.click(screen.getByRole('button', { name: /Switch to 2D view/i }));
    await waitFor(() => {
      expect(screen.getByTestId('brain-canvas')).toBeInTheDocument();
    });
  });
});
