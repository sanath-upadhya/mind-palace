import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BrainApiError,
  fetchAiConfig,
  fetchBrainSnapshot,
  fetchFireCascade,
} from '../brainApi';
import { computeCascade } from '../../lib/cascade';
import { TEST_NEURONS, TEST_SNAPSHOT, TEST_SYNAPSES } from '../../test/fixtures';

describe('brainApi client', () => {
  afterEach(() => {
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
});
