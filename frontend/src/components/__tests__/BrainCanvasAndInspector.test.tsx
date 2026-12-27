import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  BRAIN_VIEWBOX_HEIGHT,
  BRAIN_VIEWBOX_WIDTH,
  BRAIN_Y_OFFSET,
  computeCascade,
} from '../../lib/cascade';
import { TEST_NEURONS, TEST_SYNAPSES } from '../../test/fixtures';
import { BrainCanvas } from '../BrainCanvas';
import { SynapticTraceInspector } from '../SynapticTraceInspector';

describe('BrainCanvas and SynapticTraceInspector', () => {
  it('shows hover tooltip over a neuron and fires on click or keyboard activation', async () => {
    const user = userEvent.setup();
    const onSelectNeuron = vi.fn();
    const cascade = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);

    render(
      <BrainCanvas
        neurons={TEST_NEURONS}
        synapses={TEST_SYNAPSES}
        cascade={cascade}
        statusReadout="Firing: Poker"
        waveNonce={1}
        motionPaused={true}
        isLightTheme={false}
        onSelectNeuron={onSelectNeuron}
      />,
    );

    expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    expect(screen.getByText('Frontal · Strategy')).toBeInTheDocument();
    expect(screen.getByText('Cerebellum · Craft')).toBeInTheDocument();

    const canvas = screen.getByTestId('brain-canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: BRAIN_VIEWBOX_WIDTH,
      bottom: BRAIN_VIEWBOX_HEIGHT,
      width: BRAIN_VIEWBOX_WIDTH,
      height: BRAIN_VIEWBOX_HEIGHT,
      toJSON: () => ({}),
    });

    // Hover over Raft Consensus at (420, 120) -> screen y = 120 + BRAIN_Y_OFFSET (110)
    fireEvent.mouseMove(canvas, { clientX: 420, clientY: 120 + BRAIN_Y_OFFSET });
    const tooltip = screen.getByTestId('neuron-tooltip');
    expect(tooltip).toHaveTextContent('Raft / Quorum Consensus');
    expect(tooltip).toHaveTextContent('paper');

    // Click Raft neuron on canvas
    fireEvent.click(canvas, { clientX: 420, clientY: 120 + BRAIN_Y_OFFSET });
    expect(onSelectNeuron).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'raft' }),
    );

    // Mouse leave clears tooltip
    fireEvent.mouseLeave(canvas);
    expect(screen.queryByTestId('neuron-tooltip')).toBeNull();

    // Keyboard button also triggers neuron selection
    const kbdButton = screen.getByRole('button', {
      name: /Fire IPL Cricket Predictor/i,
    });
    await user.click(kbdButton);
    expect(onSelectNeuron).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cricket' }),
    );
  });

  it('renders Origin, Hop 1 direct triggers, and Hop 2 secondary echoes in SynapticTraceInspector', async () => {
    const user = userEvent.setup();
    const onSelectNeuronId = vi.fn();
    const cascade = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);
    const neuronsById = new Map(TEST_NEURONS.map((n) => [n.id, n]));

    render(
      <SynapticTraceInspector
        cascade={cascade}
        neuronsById={neuronsById}
        onSelectNeuronId={onSelectNeuronId}
      />,
    );

    expect(screen.getByText('Frontal Lobe (Strategy & Decisions)')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: "Texas Hold'em Poker" }),
    ).toBeInTheDocument();
    expect(screen.getByText('Direct Triggers · Hop 1 (3)')).toBeInTheDocument();
    expect(screen.getByText('Secondary Echoes · Hop 2 (4)')).toBeInTheDocument();

    // Check connection type, strength %, and explanation
    expect(screen.getByText('96%')).toBeInTheDocument();
    expect(screen.getByText('Math')).toBeInTheDocument();
    expect(
      screen.getByText(/Every call, fold, or bluff is weighed against pot odds/i),
    ).toBeInTheDocument();

    // Check Hop 2 pathway chain
    expect(
      screen.getByText('Poker → Imperfect Info → Three-Body'),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Expected Value & Variance/i }),
    );
    expect(onSelectNeuronId).toHaveBeenCalledWith('ev');

    await user.click(
      screen.getByRole('button', { name: /The Three-Body Problem/i }),
    );
    expect(onSelectNeuronId).toHaveBeenCalledWith('threebody');
  });
});
