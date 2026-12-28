import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { OWNER_TOKEN_STORAGE_KEY, clearOwnerToken } from '../api/brainApi';
import { computeCascade, resolveTopic } from '../lib/cascade';
import { TEST_NEURONS, TEST_SYNAPSES } from '../test/fixtures';
import type { Neuron, Synapse } from '../types/brain';

const VALID_TOKEN = 'prod-owner-secret-99';

function mockAuthEnabledBackend() {
  const privateNeuron: Neuron = {
    ...TEST_NEURONS[0],
    id: 'secret-note',
    label: 'Secret Note',
    title: 'Private Architecture Memo',
    summary: 'Draft note visible only when signed in as owner.',
    published: false,
    enrichmentStatus: 'PENDING',
  };

  const neurons: Neuron[] = [...TEST_NEURONS, privateNeuron];
  const synapses: Synapse[] = [
    ...TEST_SYNAPSES,
    {
      sourceId: 'poker',
      targetId: 'secret-note',
      weight: 0.77,
      kind: 'Strategy',
      explanation: 'Private edge only visible in owner mode.',
    },
  ];

  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input.toString();
    const parsed = new URL(rawUrl, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const authHeader = headers.get('Authorization') ?? '';
    const isOwner = authHeader === `Bearer ${VALID_TOKEN}`;

    const requestedPublishedOnly = parsed.searchParams.get('publishedOnly') === 'true';
    const effectivePublishedOnly = !isOwner || requestedPublishedOnly;

    const visibleNeurons = effectivePublishedOnly
      ? neurons.filter((n) => n.published)
      : neurons;
    const visibleIds = new Set(visibleNeurons.map((n) => n.id));
    const visibleSynapses = effectivePublishedOnly
      ? synapses.filter((s) => visibleIds.has(s.sourceId) && visibleIds.has(s.targetId))
      : synapses;

    if (parsed.pathname === '/api/health' && method === 'GET') {
      return new Response(
        JSON.stringify({
          status: 'UP',
          authEnabled: true,
          authenticated: isOwner,
          publishedOnly: !isOwner,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (parsed.pathname === '/api/auth/verify' && method === 'GET') {
      if (!isOwner) {
        return new Response(
          JSON.stringify({
            status: 401,
            error: 'Unauthorized',
            message: 'Owner authentication required',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ authEnabled: true, authenticated: true }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (parsed.pathname === '/api/brain/ai-config' && method === 'GET') {
      return new Response(
        JSON.stringify({
          embeddingProvider: 'ollama',
          threaderProvider: 'ollama',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (parsed.pathname === '/api/brain' && method === 'GET') {
      return new Response(
        JSON.stringify({
          neurons: visibleNeurons,
          synapses: visibleSynapses,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (parsed.pathname === '/api/brain/fire' && method === 'GET') {
      const topic = parsed.searchParams.get('topic') ?? '';
      const matched =
        visibleNeurons.find((n) => n.id === topic) ??
        resolveTopic(topic, visibleNeurons);
      if (!matched) {
        return new Response('', { status: 404 });
      }
      return new Response(
        JSON.stringify(computeCascade(matched, visibleNeurons, visibleSynapses)),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('', { status: 404 });
  });
}

describe('Public Read-Only vs. Owner Authentication UI', () => {
  afterEach(() => {
    clearOwnerToken();
    vi.restoreAllMocks();
  });

  it('hides all capture, edit, synapse-wiring, and enrichment controls in public read-only mode, rejects bad tokens, and unlocks owner mode without logging secrets', async () => {
    const user = userEvent.setup();
    const logSpy = vi.spyOn(console, 'log');
    const warnSpy = vi.spyOn(console, 'warn');
    const errorSpy = vi.spyOn(console, 'error');
    mockAuthEnabledBackend();

    const publishedTestNeuronCount = TEST_NEURONS.filter((n) => n.published).length;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });

    // 1. Public Read-Only Mode assertions
    expect(screen.getByTestId('public-readonly-badge')).toHaveTextContent(
      'Public · Read-only',
    );
    expect(screen.getByTestId('owner-sign-in-button')).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(`${publishedTestNeuronCount} learned topics`, 'i'),
      ),
    ).toBeInTheDocument();

    // Mutating / owner controls must all be hidden
    expect(screen.queryByTestId('open-capture-button')).toBeNull();
    expect(screen.queryByTestId('enrich-pending-button')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /published only/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /edit neuron/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /\+ link neuron/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /\+ add recall prompt/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete neuron/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /unlink/i })).toBeNull();

    // 2. Rejects invalid token cleanly without storing in sessionStorage
    await user.click(screen.getByTestId('owner-sign-in-button'));
    const authModal = screen.getByTestId('owner-auth-modal');
    expect(
      within(authModal).getByRole('heading', { name: 'Owner Sign In' }),
    ).toBeInTheDocument();

    const tokenInput = within(authModal).getByLabelText(/Owner token/i);
    await user.type(tokenInput, 'wrong-secret');
    await user.click(within(authModal).getByRole('button', { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('owner-auth-error')).toHaveTextContent(
        /Invalid owner token/i,
      );
    });
    expect(window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.queryByTestId('open-capture-button')).toBeNull();

    // 3. Sign in with valid owner token -> unlocks private neurons & authoring controls
    await user.clear(tokenInput);
    await user.type(tokenInput, VALID_TOKEN);
    await user.click(within(authModal).getByRole('button', { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('owner-sign-out-button')).toBeInTheDocument();
    });

    expect(window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY)).toBe(VALID_TOKEN);
    expect(screen.queryByTestId('public-readonly-badge')).toBeNull();
    expect(screen.getByTestId('open-capture-button')).toBeInTheDocument();
    expect(screen.getByTestId('enrich-pending-button')).toHaveTextContent(
      'Enrich Pending (1)',
    );
    expect(screen.getByRole('checkbox', { name: /published only/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit neuron/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ link neuron/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /\+ add recall prompt/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete neuron/i })).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`${TEST_NEURONS.length + 1} learned topics`, 'i')),
    ).toBeInTheDocument();
    expect(screen.getByText('Private Architecture Memo')).toBeInTheDocument();

    // Token must never be printed to console
    for (const spy of [logSpy, warnSpy, errorSpy]) {
      const output = spy.mock.calls.flat().map(String).join(' ');
      expect(output).not.toContain(VALID_TOKEN);
      expect(output).not.toContain('wrong-secret');
    }

    // 4. Sign out clears sessionStorage and returns immediately to public read-only mode
    await user.click(screen.getByTestId('owner-sign-out-button'));

    await waitFor(() => {
      expect(screen.getByTestId('public-readonly-badge')).toBeInTheDocument();
    });
    expect(window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('owner-sign-in-button')).toBeInTheDocument();
    expect(screen.queryByTestId('open-capture-button')).toBeNull();
    expect(screen.queryByTestId('enrich-pending-button')).toBeNull();
    expect(screen.queryByRole('button', { name: /edit neuron/i })).toBeNull();
    expect(screen.queryByText('Private Architecture Memo')).toBeNull();
  });
});
