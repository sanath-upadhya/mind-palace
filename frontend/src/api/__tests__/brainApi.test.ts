import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BrainApiError,
  OWNER_TOKEN_STORAGE_KEY,
  clearOwnerToken,
  createNeuron,
  createRecallPrompt,
  createSynapse,
  deleteNeuron,
  deleteSynapse,
  enrichNeuron,
  fetchAiConfig,
  fetchBrainSnapshot,
  fetchFireCascade,
  fetchHealthStatus,
  fetchNextRecallChallenge,
  fetchRecallStats,
  fetchShortestPath,
  getOwnerToken,
  runBatchEnrichment,
  setOwnerToken,
  submitRecallAnswer,
  updateNeuron,
  verifyOwnerToken,
} from '../brainApi';
import { computeCascade } from '../../lib/cascade';
import { TEST_NEURONS, TEST_SNAPSHOT, TEST_SYNAPSES } from '../../test/fixtures';

describe('brainApi client', () => {
  afterEach(() => {
    clearOwnerToken();
    vi.restoreAllMocks();
  });

  it('fetches brain snapshot with publishedOnly query param', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(TEST_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const snapshot = await fetchBrainSnapshot({ publishedOnly: true });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/brain?publishedOnly=true',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(snapshot.neurons).toHaveLength(TEST_NEURONS.length);
    expect(snapshot.synapses).toHaveLength(TEST_SYNAPSES.length);
  });

  it('fetches 2-hop firing cascade and returns null cleanly on 404 topic miss', async () => {
    const cascadePayload = computeCascade(TEST_NEURONS[0], TEST_NEURONS, TEST_SYNAPSES);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(cascadePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('', { status: 404 }));

    const hit = await fetchFireCascade('poker');
    expect(hit?.origin.id).toBe('poker');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/brain/fire?topic=poker&publishedOnly=false',
      expect.any(Object),
    );

    const miss = await fetchFireCascade('nonexistent-topic');
    expect(miss).toBeNull();

    // Blank query avoids hitting the network altogether
    const blank = await fetchFireCascade('   ');
    expect(blank).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches shortest path from /api/brain/path and handles 404 or blank params cleanly', async () => {
    const pathPayload = {
      from: TEST_NEURONS[0],
      to: TEST_NEURONS[1],
      connected: true,
      neurons: [TEST_NEURONS[0], TEST_NEURONS[1]],
      edges: [TEST_SYNAPSES[0]],
      totalHops: 1,
      cumulativeStrength: 0.96,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(pathPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('', { status: 404 }));

    const hit = await fetchShortestPath('poker', 'ev', { publishedOnly: true });
    expect(hit?.connected).toBe(true);
    expect(hit?.totalHops).toBe(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/brain/path?from=poker&to=ev&publishedOnly=true',
      expect.any(Object),
    );

    const miss = await fetchShortestPath('poker', 'unknown');
    expect(miss).toBeNull();

    expect(await fetchShortestPath('', 'ev')).toBeNull();
    expect(await fetchShortestPath('poker', '   ')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches AI provider configuration from /api/brain/ai-config', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          embeddingProvider: 'precomputed',
          threaderProvider: 'ollama',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const config = await fetchAiConfig();
    expect(config).toEqual({
      embeddingProvider: 'precomputed',
      threaderProvider: 'ollama',
    });
  });

  it('creates, updates, and deletes neurons cleanly (handling 204 No Content)', async () => {
    const createdNeuron = {
      ...TEST_NEURONS[0],
      id: 'bayesian',
      label: 'Bayes',
      title: 'Bayesian Updating',
      enrichmentStatus: 'PENDING' as const,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(createdNeuron), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...createdNeuron, published: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const created = await createNeuron({
      label: 'Bayes',
      title: 'Bayesian Updating',
      summary: 'Update beliefs proportionally to likelihood.',
      lobe: 'FRONTAL',
      tags: ['bayes'],
      sourceType: 'concept',
      sourceUrl: null,
      published: true,
    });
    expect(created.id).toBe('bayesian');
    expect(created.enrichmentStatus).toBe('PENDING');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/neurons',
      expect.objectContaining({ method: 'POST' }),
    );

    const updated = await updateNeuron('bayesian', { published: false });
    expect(updated.published).toBe(false);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/neurons/bayesian',
      expect.objectContaining({ method: 'PATCH' }),
    );

    await expect(deleteNeuron('bayesian')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/neurons/bayesian',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('creates and deletes manual synapses and surfaces 409 Conflict detail on duplicates', async () => {
    const newSynapse = {
      sourceId: 'poker',
      targetId: 'cricket',
      weight: 0.85,
      kind: 'Model',
      explanation: 'Both evaluate expected value across uncertain outcomes.',
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(newSynapse), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 409,
            error: 'Conflict',
            message: 'Synapse already exists between poker and cricket',
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const created = await createSynapse(newSynapse);
    expect(created).toEqual(newSynapse);

    await expect(createSynapse(newSynapse)).rejects.toMatchObject({
      name: 'BrainApiError',
      status: 409,
      detail: 'Synapse already exists between poker and cricket',
    } satisfies Partial<BrainApiError>);

    await expect(deleteSynapse('poker', 'cricket')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/synapses?sourceId=poker&targetId=cricket',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('calls Active Recall next, answer, stats, and prompt creation endpoints', async () => {
    const statsPayload = {
      totalPrompts: 4,
      masteredPrompts: 1,
      duePrompts: 3,
      averageMastery: 0.45,
      currentGlobalStreak: 2,
      totalAttempts: 5,
      totalCorrect: 4,
    };

    const nextPayload = {
      promptId: 'recall-1',
      prompt: 'Which systems neuron breaks vote-split symmetry with randomized timeouts?',
      hint: 'Check the Parietal lobe.',
      streak: 1,
      bestStreak: 2,
      attempts: 2,
      correctCount: 1,
      masteryScore: 0.5,
      lastReviewedAt: null,
      nextReviewAt: null,
      stats: statsPayload,
    };

    const answerPayload = {
      ...nextPayload,
      correct: true,
      guessedNeuronId: 'raft',
      expectedNeuronId: 'raft',
      feedback: 'Correct! Raft / Quorum Consensus fired right on cue.',
      streak: 2,
      bestStreak: 2,
      cascade: computeCascade(TEST_NEURONS[3], TEST_NEURONS, TEST_SYNAPSES),
    };

    const createdPrompt = {
      id: 'recall-new',
      prompt: 'Custom clue',
      answerNeuronId: 'poker',
      hint: 'Check Frontal lobe',
      streak: 0,
      bestStreak: 0,
      attempts: 0,
      correctCount: 0,
      masteryScore: 0,
      lastReviewedAt: null,
      nextReviewAt: null,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(nextPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(answerPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(statsPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(createdPrompt), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const next = await fetchNextRecallChallenge({
      publishedOnly: true,
      excludePromptId: 'recall-0',
    });
    expect(next?.promptId).toBe('recall-1');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/recall/next?publishedOnly=true&excludePromptId=recall-0',
      expect.objectContaining({ method: 'GET' }),
    );

    const emptyNext = await fetchNextRecallChallenge();
    expect(emptyNext).toBeNull();

    const answer = await submitRecallAnswer(
      { promptId: 'recall-1', neuronId: 'raft' },
      { publishedOnly: true },
    );
    expect(answer.correct).toBe(true);
    expect(answer.cascade?.origin.id).toBe('raft');
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/recall/answer?publishedOnly=true',
      expect.objectContaining({ method: 'POST' }),
    );

    const stats = await fetchRecallStats({ publishedOnly: false });
    expect(stats.currentGlobalStreak).toBe(2);

    const created = await createRecallPrompt({
      prompt: 'Custom clue',
      answerNeuronId: 'poker',
      hint: 'Check Frontal lobe',
    });
    expect(created.id).toBe('recall-new');
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      '/api/recall/prompts',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('wraps network failures and HTTP 5xx responses into BrainApiError', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Database unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await expect(fetchBrainSnapshot()).rejects.toMatchObject({
      name: 'BrainApiError',
      isNetworkError: true,
    } satisfies Partial<BrainApiError>);

    await expect(fetchBrainSnapshot()).rejects.toMatchObject({
      name: 'BrainApiError',
      status: 503,
      isNetworkError: false,
    } satisfies Partial<BrainApiError>);
  });

  it('calls batch and single-neuron enrichment endpoints', async () => {
    const singleResult = {
      neuron: { ...TEST_NEURONS[0], enrichmentStatus: 'READY' as const },
      embeddingUpdated: true,
      candidatesEvaluated: 5,
      createdSynapses: [TEST_SYNAPSES[0]],
    };
    const batchResult = {
      embeddingProvider: 'ollama',
      threaderProvider: 'ollama',
      totalPending: 1,
      enrichedCount: 1,
      failedCount: 0,
      synapsesCreated: 1,
      results: [singleResult],
      failures: [],
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(batchResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(singleResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const batch = await runBatchEnrichment({ limit: 5 });
    expect(batch.enrichedCount).toBe(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/enrichment/run?limit=5',
      expect.objectContaining({ method: 'POST' }),
    );

    const single = await enrichNeuron('poker');
    expect(single.neuron.id).toBe('poker');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/enrichment/poker',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('stores owner token in sessionStorage (with memory fallback), attaches Authorization Bearer header, and verifies tokens', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'UP',
            authEnabled: true,
            authenticated: false,
            publishedOnly: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authEnabled: true, authenticated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(TEST_SNAPSHOT), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const health = await fetchHealthStatus();
    expect(health).toEqual({
      status: 'UP',
      authEnabled: true,
      authenticated: false,
      publishedOnly: true,
    });

    // verifyOwnerToken sends candidate Bearer token without mutating sessionStorage prematurely
    const verified = await verifyOwnerToken('  owner-token-secret  ');
    expect(verified).toEqual({ authEnabled: true, authenticated: true });
    expect(getOwnerToken()).toBeNull();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/auth/verify',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer owner-token-secret',
        }),
      }),
    );

    setOwnerToken('  owner-token-secret  ');
    expect(window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY)).toBe(
      'owner-token-secret',
    );
    expect(getOwnerToken()).toBe('owner-token-secret');

    await fetchBrainSnapshot();
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/brain?publishedOnly=false',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer owner-token-secret',
        }),
      }),
    );

    clearOwnerToken();
    expect(getOwnerToken()).toBeNull();
    expect(window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY)).toBeNull();
  });
});
