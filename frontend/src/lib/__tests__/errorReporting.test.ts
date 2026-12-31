import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchRecallStats } from '../../api/brainApi';
import { reportClientError, resetErrorReportingForTests } from '../errorReporting';

describe('errorReporting', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetErrorReportingForTests();
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function sentBody(call = 0) {
    return JSON.parse(fetchMock.mock.calls[call][1].body as string);
  }

  it('posts a trimmed report without credentials', () => {
    reportClientError('RENDER_CRASH', new Error('x'.repeat(500)), 'req-12345');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/client-errors');
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(sentBody()).toMatchObject({ kind: 'RENDER_CRASH', requestId: 'req-12345' });
    expect(sentBody().message).toHaveLength(300);
    expect(sentBody().stack.length).toBeLessThanOrEqual(2000);
  });

  it('sends each distinct error once and stops after ten', () => {
    reportClientError('UNCAUGHT_ERROR', new Error('same'));
    reportClientError('UNCAUGHT_ERROR', new Error('same'));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 20; i += 1) {
      reportClientError('UNCAUGHT_ERROR', new Error(`error ${i}`));
    }
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it('reports an unparseable API response with its request id', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html>', { status: 200, headers: { 'X-Request-Id': 'abc-12345' } }),
    );

    await expect(fetchRecallStats()).rejects.toThrow();

    expect(sentBody(1)).toMatchObject({
      kind: 'INVALID_API_RESPONSE',
      requestId: 'abc-12345',
    });
  });

  it('logs API failures to the console only, without the query string', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));

    await expect(fetchRecallStats()).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledWith(
      '[mind-palace] GET /api/recall/stats failed: HTTP 500',
    );
  });
});
