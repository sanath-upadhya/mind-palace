import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import {
  BRAIN_VIEWBOX_HEIGHT,
  BRAIN_VIEWBOX_WIDTH,
  BRAIN_Y_OFFSET,
  canonicalSynapseKey,
  computeCascade,
  resolveTopic,
} from '../lib/cascade';
import { TEST_NEURONS, TEST_SYNAPSES } from '../test/fixtures';
import type {
  CreateNeuronPayload,
  CreateRecallPromptPayload,
  CreateSynapsePayload,
  EnrichmentStatus,
  Neuron,
  RecallPrompt,
  RecallStats,
  SubmitRecallAnswerPayload,
  Synapse,
  UpdateNeuronPayload,
} from '../types/brain';

interface StatefulBackendOptions {
  defaultEnrichmentStatus?: EnrichmentStatus;
}

function createStatefulBackendMock(options?: StatefulBackendOptions) {
  let neurons: Neuron[] = TEST_NEURONS.map((n) => ({ ...n, tags: [...n.tags] }));
  let synapses: Synapse[] = TEST_SYNAPSES.map((s) => ({ ...s }));
  let globalStreak = 1;
  let totalAttempts = 3;
  let totalCorrect = 2;

  const prompts: RecallPrompt[] = [
    {
      id: 'recall-raft',
      prompt:
        "You're playing Poker and think of how to prevent players from stalling forever. Which systems neuron should fire?",
      answerNeuronId: 'raft',
      hint: 'Look in the Parietal lobe (top) for randomized timeouts.',
      streak: 1,
      bestStreak: 2,
      attempts: 2,
      correctCount: 1,
      masteryScore: 0.5,
      lastReviewedAt: null,
      nextReviewAt: null,
    },
    {
      id: 'recall-ptp',
      prompt:
        "A note about 'untrusted local memory' triggers which Precision Time networking protocol?",
      answerNeuronId: 'ptp',
      hint: 'Check the Parietal lobe for sub-microsecond clock sync.',
      streak: 0,
      bestStreak: 1,
      attempts: 1,
      correctCount: 1,
      masteryScore: 0.35,
      lastReviewedAt: null,
      nextReviewAt: null,
    },
  ];

  function buildStats(): RecallStats {
    const mastered = prompts.filter((p) => p.masteryScore >= 0.8).length;
    const avg =
      prompts.length > 0
        ? prompts.reduce((acc, p) => acc + p.masteryScore, 0) / prompts.length
        : 0;
    return {
      totalPrompts: prompts.length,
      masteredPrompts: mastered,
      duePrompts: Math.max(0, prompts.length - mastered),
      averageMastery: avg,
      currentGlobalStreak: globalStreak,
      totalAttempts,
      totalCorrect,
    };
  }

  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(rawUrl, 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const publishedOnly = parsed.searchParams.get('publishedOnly') === 'true';

      const visibleNeurons = () =>
        publishedOnly ? neurons.filter((n) => n.published) : neurons;
      const visibleSynapses = () => {
        if (!publishedOnly) {
          return synapses;
        }
        const ids = new Set(visibleNeurons().map((n) => n.id));
        return synapses.filter((s) => ids.has(s.sourceId) && ids.has(s.targetId));
      };

      if (parsed.pathname === '/api/brain/ai-config' && method === 'GET') {
        return new Response(
          JSON.stringify({
            embeddingProvider:
              options?.defaultEnrichmentStatus === 'PENDING' ? 'ollama' : 'precomputed',
            threaderProvider:
              options?.defaultEnrichmentStatus === 'PENDING' ? 'ollama' : 'precomputed',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (parsed.pathname === '/api/brain' && method === 'GET') {
        return new Response(
          JSON.stringify({
            neurons: visibleNeurons(),
            synapses: visibleSynapses(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (parsed.pathname === '/api/brain/fire' && method === 'GET') {
        const topic = parsed.searchParams.get('topic') ?? '';
        const pool = visibleNeurons();
        const origin =
          pool.find((n) => n.id === topic) ?? resolveTopic(topic, pool) ?? null;
        if (!origin) {
          return new Response('', { status: 404 });
        }
        return new Response(
          JSON.stringify(computeCascade(origin, pool, visibleSynapses())),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (parsed.pathname === '/api/neurons' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as CreateNeuronPayload;
        const slug =
          body.label
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'neuron';
        const created: Neuron = {
          id: slug,
          label: body.label.trim(),
          title: body.title?.trim() || body.label.trim(),
          summary: body.summary.trim(),
          lobe: body.lobe,
          x: 260,
          y: 185,
          tags: body.tags ?? [],
          sourceType: body.sourceType ?? 'concept',
          sourceUrl: body.sourceUrl ?? null,
          published: body.published,
          enrichmentStatus: options?.defaultEnrichmentStatus ?? 'MANUAL',
        };
        neurons = [...neurons, created];
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsed.pathname.startsWith('/api/neurons/') && method === 'PATCH') {
        const id = decodeURIComponent(parsed.pathname.replace('/api/neurons/', ''));
        const body = JSON.parse(String(init?.body ?? '{}')) as UpdateNeuronPayload;
        const existing = neurons.find((n) => n.id === id);
        if (!existing) {
          return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
        }
        const updated: Neuron = {
          ...existing,
          label: body.label ?? existing.label,
          title: body.title ?? existing.title,
          summary: body.summary ?? existing.summary,
          lobe: body.lobe ?? existing.lobe,
          tags: body.tags ?? existing.tags,
          sourceType: body.sourceType ?? existing.sourceType,
          sourceUrl:
            body.sourceUrl !== undefined
              ? body.sourceUrl
                ? body.sourceUrl
                : null
              : existing.sourceUrl,
          published: body.published ?? existing.published,
          enrichmentStatus: body.enrichmentStatus ?? existing.enrichmentStatus,
        };
        neurons = neurons.map((n) => (n.id === id ? updated : n));
        return new Response(JSON.stringify(updated), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsed.pathname.startsWith('/api/neurons/') && method === 'DELETE') {
        const id = decodeURIComponent(parsed.pathname.replace('/api/neurons/', ''));
        neurons = neurons.filter((n) => n.id !== id);
        synapses = synapses.filter((s) => s.sourceId !== id && s.targetId !== id);
        return new Response(null, { status: 204 });
      }

      if (parsed.pathname === '/api/synapses' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as CreateSynapsePayload;
        const targetKey = canonicalSynapseKey(body.sourceId, body.targetId);
        const exists = synapses.some(
          (s) => canonicalSynapseKey(s.sourceId, s.targetId) === targetKey,
        );
        if (exists) {
          return new Response(
            JSON.stringify({
              status: 409,
              error: 'Conflict',
              message: `Synapse already exists between ${body.sourceId} and ${body.targetId}`,
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        const created: Synapse = {
          sourceId: body.sourceId,
          targetId: body.targetId,
          weight: body.weight,
          kind: body.kind,
          explanation: body.explanation,
        };
        synapses = [...synapses, created];
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsed.pathname === '/api/synapses' && method === 'DELETE') {
        const sourceId = parsed.searchParams.get('sourceId') ?? '';
        const targetId = parsed.searchParams.get('targetId') ?? '';
        const keyToDelete = canonicalSynapseKey(sourceId, targetId);
        synapses = synapses.filter(
          (s) => canonicalSynapseKey(s.sourceId, s.targetId) !== keyToDelete,
        );
        return new Response(null, { status: 204 });
      }

      if (parsed.pathname === '/api/recall/stats' && method === 'GET') {
        return new Response(JSON.stringify(buildStats()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsed.pathname === '/api/recall/next' && method === 'GET') {
        const excludeId = parsed.searchParams.get('excludePromptId');
        const chosen =
          prompts.find((p) => p.id !== excludeId) ?? prompts[0] ?? null;
        if (!chosen) {
          return new Response(
            JSON.stringify({ message: 'No recall prompts available' }),
            { status: 404, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            promptId: chosen.id,
            prompt: chosen.prompt,
            hint: chosen.hint,
            streak: chosen.streak,
            bestStreak: chosen.bestStreak,
            attempts: chosen.attempts,
            correctCount: chosen.correctCount,
            masteryScore: chosen.masteryScore,
            lastReviewedAt: chosen.lastReviewedAt,
            nextReviewAt: chosen.nextReviewAt,
            stats: buildStats(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (parsed.pathname === '/api/recall/answer' && method === 'POST') {
        const body = JSON.parse(
          String(init?.body ?? '{}'),
        ) as SubmitRecallAnswerPayload;
        const promptObj = prompts.find((p) => p.id === body.promptId);
        const guessedNeuron = neurons.find((n) => n.id === body.neuronId);
        if (!promptObj || !guessedNeuron) {
          return new Response(JSON.stringify({ message: 'Not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        const correct = promptObj.answerNeuronId === guessedNeuron.id;
        totalAttempts += 1;
        promptObj.attempts += 1;
        if (correct) {
          totalCorrect += 1;
          globalStreak += 1;
          promptObj.streak += 1;
          promptObj.bestStreak = Math.max(promptObj.bestStreak, promptObj.streak);
          promptObj.correctCount += 1;
          promptObj.masteryScore = Math.min(1, promptObj.masteryScore + 0.35);
        } else {
          globalStreak = 0;
          promptObj.streak = 0;
          promptObj.masteryScore = Math.max(0, promptObj.masteryScore - 0.15);
        }

        const cascade = correct
          ? computeCascade(guessedNeuron, visibleNeurons(), visibleSynapses())
          : null;

        return new Response(
          JSON.stringify({
            promptId: promptObj.id,
            correct,
            guessedNeuronId: guessedNeuron.id,
            expectedNeuronId: correct ? promptObj.answerNeuronId : null,
            hint: promptObj.hint,
            feedback: correct
              ? `Correct! ${guessedNeuron.title} fired right on cue.`
              : `Not ${guessedNeuron.label}. ${promptObj.hint}`,
            streak: promptObj.streak,
            bestStreak: promptObj.bestStreak,
            attempts: promptObj.attempts,
            correctCount: promptObj.correctCount,
            masteryScore: promptObj.masteryScore,
            lastReviewedAt: null,
            nextReviewAt: null,
            cascade,
            stats: buildStats(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (parsed.pathname === '/api/recall/prompts' && method === 'POST') {
        const body = JSON.parse(
          String(init?.body ?? '{}'),
        ) as CreateRecallPromptPayload;
        const created: RecallPrompt = {
          id: `recall-${prompts.length + 1}`,
          prompt: body.prompt,
          answerNeuronId: body.answerNeuronId,
          hint: body.hint,
          streak: 0,
          bestStreak: 0,
          attempts: 0,
          correctCount: 0,
          masteryScore: 0,
          lastReviewedAt: null,
          nextReviewAt: null,
        };
        prompts.push(created);
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('', { status: 404 });
    });

  return { fetchSpy, getPrompts: () => prompts };
}

describe('Recall Challenge, Note Capture, and Manual Synapse Wiring UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs Active Recall Challenge mode: toggles hints, handles misses with retry/skip (excludePromptId), and fires live cascade on correct canvas click or keyboard selection', async () => {
    const user = userEvent.setup();
    const { fetchSpy } = createStatefulBackendMock();

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });

    // Switch to Recall Challenge mode
    await user.click(screen.getByRole('button', { name: /recall challenge/i }));

    await waitFor(() => {
      expect(screen.getByTestId('recall-challenge-panel')).toBeInTheDocument();
      expect(screen.getByTestId('recall-prompt-text')).toHaveTextContent(
        /prevent players from stalling forever/i,
      );
    });

    // Verify stats and streaks are displayed
    expect(screen.getByTestId('recall-global-streak')).toHaveTextContent('Streak: 1');
    expect(screen.getByTestId('recall-prompt-streaks')).toHaveTextContent(
      'Prompt streak: 1 · Best: 2',
    );
    expect(screen.getByTestId('recall-stats-summary')).toHaveTextContent('0/2');

    // Toggle hint open and closed
    expect(screen.queryByTestId('recall-hint-box')).toBeNull();
    await user.click(screen.getByRole('button', { name: /show hint/i }));
    expect(screen.getByTestId('recall-hint-box')).toHaveTextContent(
      /Look in the Parietal lobe/i,
    );
    await user.click(screen.getByRole('button', { name: /hide hint/i }));
    expect(screen.queryByTestId('recall-hint-box')).toBeNull();

    // Configure canvas bounding rect for pointer click testing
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

    // Click an incorrect neuron (Poker at 195, 215) -> shows miss feedback & hint
    fireEvent.click(canvas, { clientX: 195, clientY: 215 + BRAIN_Y_OFFSET });

    await waitFor(() => {
      expect(screen.getByTestId('recall-feedback-miss')).toHaveTextContent(
        /Not Poker\. Look in the Parietal lobe/i,
      );
    });
    expect(screen.getByTestId('recall-hint-box')).toBeInTheDocument();
    expect(screen.getByTestId('recall-global-streak')).toHaveTextContent('Streak: 0');

    // Click Retry Prompt, then answer correctly by clicking Raft on BrainCanvas (420, 120)
    await user.click(screen.getByRole('button', { name: /retry prompt/i }));
    expect(screen.queryByTestId('recall-feedback-miss')).toBeNull();

    fireEvent.click(canvas, { clientX: 420, clientY: 120 + BRAIN_Y_OFFSET });

    await waitFor(() => {
      expect(screen.getByTestId('recall-feedback-correct')).toHaveTextContent(
        /Correct! Raft \/ Quorum Consensus fired right on cue/i,
      );
    });
    expect(screen.getByTestId('status-readout')).toHaveTextContent(
      'Correct! Firing: Raft Consensus',
    );
    expect(screen.getByTestId('recall-global-streak')).toHaveTextContent('Streak: 1');

    // Advance to next prompt (verifies excludePromptId=recall-raft is passed)
    await user.click(screen.getByRole('button', { name: /next prompt/i }));

    await waitFor(() => {
      expect(screen.getByTestId('recall-prompt-text')).toHaveTextContent(
        /Precision Time networking protocol/i,
      );
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/recall/next?publishedOnly=false&excludePromptId=recall-raft'),
      expect.any(Object),
    );

    // Answer second prompt via keyboard-accessible neuron button
    await user.click(
      screen.getByRole('button', {
        name: /Answer with Precision Time Protocol/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('recall-feedback-correct')).toHaveTextContent(
        /Correct! Precision Time Protocol fired right on cue/i,
      );
    });
  });

  it('captures a new neuron via + Capture modal, refreshes the graph immediately, displays enrichmentStatus badge, and supports editing, adding recall prompts, and deleting', async () => {
    const user = userEvent.setup();
    const { getPrompts } = createStatefulBackendMock({
      defaultEnrichmentStatus: 'PENDING',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });
    expect(screen.getByTestId('neuron-enrichment-badge')).toHaveTextContent('READY');

    // Open + Capture modal
    await user.click(screen.getByTestId('open-capture-button'));
    const modal = screen.getByTestId('neuron-modal');
    expect(
      within(modal).getByRole('heading', { name: /Capture Note into Mind Palace/i }),
    ).toBeInTheDocument();

    await user.type(
      within(modal).getByLabelText(/Short canvas label/i),
      'Bayesian Priors',
    );
    await user.type(
      within(modal).getByLabelText(/Full title/i),
      'Bayesian Prior Updating',
    );
    await user.selectOptions(
      within(modal).getByLabelText(/Cognitive lobe/i),
      'OCCIPITAL',
    );
    await user.selectOptions(within(modal).getByLabelText(/Source type/i), 'paper');
    await user.type(
      within(modal).getByLabelText(/Summary \/ core takeaway/i),
      'Posterior odds equal prior odds multiplied by the likelihood ratio.',
    );
    await user.type(within(modal).getByLabelText(/^Tags$/i), 'bayes, inference');
    await user.type(
      within(modal).getByLabelText(/Source URL/i),
      'https://example.org/bayes',
    );
    await user.click(within(modal).getByLabelText(/Published/i));

    await user.click(within(modal).getByRole('button', { name: /Capture Neuron/i }));

    // Graph refreshes immediately, selects the captured neuron, and shows PENDING enrichmentStatus badge
    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent(
        'Firing: Bayesian Priors',
      );
    });
    expect(
      screen.getByText(/9 learned topics · 7 weighted synapses/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Bayesian Prior Updating' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('neuron-enrichment-badge')).toHaveTextContent('PENDING');
    expect(screen.getByTestId('neuron-visibility-badge')).toHaveTextContent(
      'Published',
    );

    // Edit the inspected neuron via PATCH /api/neurons/{id}
    await user.click(screen.getByRole('button', { name: /Edit Neuron/i }));
    const editModal = screen.getByTestId('neuron-modal');
    const titleInput = within(editModal).getByLabelText(/Full title/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Bayes Theorem & Priors');
    await user.click(within(editModal).getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Bayes Theorem & Priors' }),
      ).toBeInTheDocument();
    });

    // Add a new recall prompt from the inspected neuron (POST /api/recall/prompts)
    await user.click(screen.getByRole('button', { name: /\+ Add Recall Prompt/i }));
    const promptForm = screen.getByTestId('add-recall-prompt-form');
    await user.type(
      within(promptForm).getByLabelText(/Recall clue \/ scenario/i),
      'Which Occipital neuron updates prior odds with a likelihood ratio?',
    );
    await user.type(
      within(promptForm).getByLabelText(/^Hint$/i),
      'Named after Reverend Thomas Bayes.',
    );
    await user.click(
      within(promptForm).getByRole('button', { name: /Save Recall Prompt/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('inspector-status-toast')).toHaveTextContent(
        'Added recall prompt for Bayesian Priors.',
      );
    });
    expect(getPrompts()).toHaveLength(3);
    expect(getPrompts()[2].answerNeuronId).toBe('bayesian-priors');

    // Delete the neuron via DELETE /api/neurons/{id}
    await user.click(screen.getByRole('button', { name: /Delete Neuron/i }));
    await user.click(screen.getByRole('button', { name: /Confirm Delete/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/8 learned topics · 7 weighted synapses/i),
      ).toBeInTheDocument();
    });
  });

  it('wires manual synapses via + Link Neuron, surfaces 409 Conflict errors cleanly on duplicates, and unlinks synapses', async () => {
    const user = userEvent.setup();
    createStatefulBackendMock();

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('status-readout')).toHaveTextContent('Firing: Poker');
    });
    expect(screen.getByText('Direct Triggers · Hop 1 (3)')).toBeInTheDocument();

    // Open + Link Neuron form on Poker
    await user.click(screen.getByRole('button', { name: /\+ Link Neuron/i }));
    const linkForm = screen.getByTestId('link-neuron-form');

    // First attempt: link Poker -> Expected Value & Variance (ev), which already exists -> 409 Conflict!
    await user.selectOptions(
      within(linkForm).getByLabelText(/Target neuron/i),
      'ev',
    );
    await user.type(
      within(linkForm).getByLabelText(/1-line explanation/i),
      'Duplicate pot-odds edge.',
    );
    await user.click(within(linkForm).getByRole('button', { name: /Wire Synapse/i }));

    await waitFor(() => {
      expect(screen.getByTestId('synapse-conflict-alert')).toHaveTextContent(
        /Synapse already exists between poker and ev/i,
      );
    });

    // Second attempt: choose an unwired neuron (cricket) and submit -> 201 Created!
    await user.selectOptions(
      within(linkForm).getByLabelText(/Target neuron/i),
      'cricket',
    );
    const kindInput = within(linkForm).getByLabelText(/Connection kind/i);
    await user.clear(kindInput);
    await user.type(kindInput, 'Simulation');

    const weightInput = within(linkForm).getByLabelText(/Weight/i);
    await user.clear(weightInput);
    await user.type(weightInput, '0.85');

    const explanationInput = within(linkForm).getByLabelText(/1-line explanation/i);
    await user.clear(explanationInput);
    await user.type(
      explanationInput,
      'Monte Carlo rollouts estimate win equity in both Poker and IPL Cricket.',
    );

    await user.click(within(linkForm).getByRole('button', { name: /Wire Synapse/i }));

    await waitFor(() => {
      expect(screen.getByText('Direct Triggers · Hop 1 (4)')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/8 learned topics · 8 weighted synapses/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Monte Carlo rollouts estimate win equity in both Poker and IPL Cricket/i,
      ),
    ).toBeInTheDocument();

    // Unlink the newly created synapse via DELETE /api/synapses
    await user.click(
      screen.getByRole('button', { name: /Unlink IPL Cricket Predictor/i }),
    );

    await waitFor(() => {
      expect(screen.getByText('Direct Triggers · Hop 1 (3)')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/8 learned topics · 7 weighted synapses/i),
    ).toBeInTheDocument();
  });
});
