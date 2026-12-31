import { reportClientError } from '../lib/errorReporting';
import type {
  AiConfig,
  BatchEnrichmentResult,
  BrainSnapshot,
  CreateNeuronPayload,
  CreateRecallPromptPayload,
  CreateSynapsePayload,
  FireCascade,
  HealthAuthStatus,
  Neuron,
  NeuronEnrichmentResult,
  NextRecallChallenge,
  RecallAnswerResult,
  RecallHeatmap,
  RecallPrompt,
  RecallStats,
  ShortestPath,
  SubmitRecallAnswerPayload,
  Synapse,
  UpdateNeuronPayload,
} from '../types/brain';

export const OWNER_TOKEN_STORAGE_KEY = 'mindpalace.ownerToken';
let memoryFallbackOwnerToken: string | null = null;

export function getOwnerToken(): string | null {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY);
      const clean = stored?.trim() ?? '';
      return clean || memoryFallbackOwnerToken;
    } catch {
      return memoryFallbackOwnerToken;
    }
  }
  return memoryFallbackOwnerToken;
}

export function setOwnerToken(token: string): void {
  const clean = token.trim();
  if (!clean) {
    clearOwnerToken();
    return;
  }
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(OWNER_TOKEN_STORAGE_KEY, clean);
      memoryFallbackOwnerToken = null;
      return;
    } catch {
      // Storage unavailable; keep token in tab memory only.
    }
  }
  memoryFallbackOwnerToken = clean;
}

export function clearOwnerToken(): void {
  memoryFallbackOwnerToken = null;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(OWNER_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors in restricted environments.
    }
  }
}

export class BrainApiError extends Error {
  public readonly status?: number;
  public readonly detail?: string;
  public readonly isNetworkError: boolean;

  constructor(
    message: string,
    options?: { status?: number; detail?: string; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = 'BrainApiError';
    this.status = options?.status;
    this.detail = options?.detail;
    this.isNetworkError = options?.isNetworkError ?? false;
  }
}

export interface ApiRequestOptions {
  baseUrl?: string;
  publishedOnly?: boolean;
  signal?: AbortSignal;
}

export type MutationRequestOptions = Omit<ApiRequestOptions, 'publishedOnly'>;

function resolveApiBaseUrl(override?: string): string {
  const raw = override ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

/**
 * Logs a failed call to the console. The query string is dropped because it can hold a typed topic.
 * These are not reported to the backend: it already logged the ones it answered, and it cannot
 * receive a report about being unreachable.
 */
function logApiFailure(
  method: string,
  path: string,
  outcome: string,
  requestId?: string | null,
): void {
  console.warn(
    `[mind-palace] ${method} ${path.split('?')[0]} failed: ${outcome}` +
      (requestId ? ` (requestId ${requestId})` : ''),
  );
}

async function requestJson<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    baseUrl?: string;
    signal?: AbortSignal;
    allow404?: boolean;
    ownerToken?: string | null;
  },
): Promise<T | null> {
  const url = `${resolveApiBaseUrl(options?.baseUrl)}${path}`;
  const method = options?.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token =
    options?.ownerToken !== undefined
      ? (options.ownerToken?.trim() ?? '')
      : (getOwnerToken() ?? '');
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const detail = err instanceof Error ? err.message : 'Network error';
    logApiFailure(method, path, `network error: ${detail}`);
    throw new BrainApiError(
      `Could not reach Mind Palace backend (${detail}). Ensure the Spring Boot server is running on port 8080.`,
      { detail, isNetworkError: true },
    );
  }

  if (options?.allow404 && response.status === 404) {
    return null;
  }

  // Optional chaining: test doubles omit headers.
  const requestId = response.headers?.get('X-Request-Id');

  if (!response.ok) {
    logApiFailure(method, path, `HTTP ${response.status}`, requestId);
    let errorDetail = `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { message?: string; error?: string };
      if (payload.message) {
        errorDetail = payload.message;
      } else if (payload.error) {
        errorDetail = payload.error;
      }
    } catch {
      // Non-JSON error body; retain HTTP status code.
    }
    throw new BrainApiError(
      `Backend request to ${path} failed (${errorDetail}).`,
      {
        status: response.status,
        detail: errorDetail,
        isNetworkError: false,
      },
    );
  }

  if (response.status === 204) {
    return null;
  }

  try {
    return (await response.json()) as T;
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) {
      reportClientError('INVALID_API_RESPONSE', err, requestId);
    }
    throw err;
  }
}

export async function fetchHealthStatus(
  options?: MutationRequestOptions,
): Promise<HealthAuthStatus> {
  const data = await requestJson<Partial<HealthAuthStatus>>('/api/health', {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  const authEnabled = Boolean(data?.authEnabled);
  const authenticated =
    typeof data?.authenticated === 'boolean' ? data.authenticated : !authEnabled;
  const publishedOnly =
    typeof data?.publishedOnly === 'boolean'
      ? data.publishedOnly
      : authEnabled && !authenticated;
  return {
    status: data?.status ?? 'UP',
    authEnabled,
    authenticated,
    publishedOnly,
  };
}

export async function verifyOwnerToken(
  token: string,
  options?: MutationRequestOptions,
): Promise<{ authEnabled: boolean; authenticated: boolean }> {
  const clean = token.trim();
  if (!clean) {
    throw new BrainApiError('Enter a valid owner token.', {
      status: 401,
      detail: 'Enter a valid owner token.',
    });
  }
  const data = await requestJson<{ authEnabled?: boolean; authenticated?: boolean }>(
    '/api/auth/verify',
    {
      baseUrl: options?.baseUrl,
      signal: options?.signal,
      ownerToken: clean,
    },
  );
  return {
    authEnabled: Boolean(data?.authEnabled),
    authenticated: Boolean(data?.authenticated ?? true),
  };
}

export async function fetchBrainSnapshot(
  options?: ApiRequestOptions,
): Promise<BrainSnapshot> {
  const publishedOnly = options?.publishedOnly ?? false;
  const query = `?publishedOnly=${encodeURIComponent(String(publishedOnly))}`;
  const data = await requestJson<BrainSnapshot>(`/api/brain${query}`, {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  return {
    neurons: Array.isArray(data?.neurons) ? data.neurons : [],
    synapses: Array.isArray(data?.synapses) ? data.synapses : [],
  };
}

export async function fetchFireCascade(
  topic: string,
  options?: ApiRequestOptions,
): Promise<FireCascade | null> {
  const trimmed = topic.trim();
  if (!trimmed) {
    return null;
  }
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    topic: trimmed,
    publishedOnly: String(publishedOnly),
  });
  return requestJson<FireCascade>(`/api/brain/fire?${params.toString()}`, {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
    allow404: true,
  });
}

export async function fetchShortestPath(
  from: string,
  to: string,
  options?: ApiRequestOptions,
): Promise<ShortestPath | null> {
  const cleanFrom = from.trim();
  const cleanTo = to.trim();
  if (!cleanFrom || !cleanTo) {
    return null;
  }
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    from: cleanFrom,
    to: cleanTo,
    publishedOnly: String(publishedOnly),
  });
  return requestJson<ShortestPath>(`/api/brain/path?${params.toString()}`, {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
    allow404: true,
  });
}

export async function fetchAiConfig(
  options?: MutationRequestOptions,
): Promise<AiConfig> {
  const data = await requestJson<AiConfig>('/api/brain/ai-config', {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  return {
    embeddingProvider: data?.embeddingProvider ?? 'unknown',
    threaderProvider: data?.threaderProvider ?? 'unknown',
  };
}

export async function createNeuron(
  payload: CreateNeuronPayload,
  options?: MutationRequestOptions,
): Promise<Neuron> {
  const data = await requestJson<Neuron>('/api/neurons', {
    method: 'POST',
    body: payload,
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  if (!data) {
    throw new BrainApiError('Backend returned an empty response when creating neuron.');
  }
  return data;
}

export async function updateNeuron(
  id: string,
  payload: UpdateNeuronPayload,
  options?: MutationRequestOptions,
): Promise<Neuron> {
  const data = await requestJson<Neuron>(`/api/neurons/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  if (!data) {
    throw new BrainApiError('Backend returned an empty response when updating neuron.');
  }
  return data;
}

export async function deleteNeuron(
  id: string,
  options?: MutationRequestOptions,
): Promise<void> {
  await requestJson<null>(`/api/neurons/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
}

export async function createSynapse(
  payload: CreateSynapsePayload,
  options?: MutationRequestOptions,
): Promise<Synapse> {
  const data = await requestJson<Synapse>('/api/synapses', {
    method: 'POST',
    body: payload,
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  if (!data) {
    throw new BrainApiError('Backend returned an empty response when creating synapse.');
  }
  return data;
}

export async function deleteSynapse(
  sourceId: string,
  targetId: string,
  options?: MutationRequestOptions,
): Promise<void> {
  const params = new URLSearchParams({
    sourceId: sourceId.trim(),
    targetId: targetId.trim(),
  });
  await requestJson<null>(`/api/synapses?${params.toString()}`, {
    method: 'DELETE',
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
}

export async function fetchNextRecallChallenge(
  options?: ApiRequestOptions & { excludePromptId?: string | null },
): Promise<NextRecallChallenge | null> {
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    publishedOnly: String(publishedOnly),
  });
  if (options?.excludePromptId && options.excludePromptId.trim()) {
    params.set('excludePromptId', options.excludePromptId.trim());
  }
  return requestJson<NextRecallChallenge>(`/api/recall/next?${params.toString()}`, {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
    allow404: true,
  });
}

export async function submitRecallAnswer(
  payload: SubmitRecallAnswerPayload,
  options?: ApiRequestOptions,
): Promise<RecallAnswerResult> {
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    publishedOnly: String(publishedOnly),
  });
  const data = await requestJson<RecallAnswerResult>(
    `/api/recall/answer?${params.toString()}`,
    {
      method: 'POST',
      body: payload,
      baseUrl: options?.baseUrl,
      signal: options?.signal,
    },
  );
  if (!data) {
    throw new BrainApiError(
      'Backend returned an empty response when submitting recall answer.',
    );
  }
  return data;
}

export async function fetchRecallStats(
  options?: ApiRequestOptions,
): Promise<RecallStats> {
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    publishedOnly: String(publishedOnly),
  });
  const data = await requestJson<RecallStats>(`/api/recall/stats?${params.toString()}`, {
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  return (
    data ?? {
      totalPrompts: 0,
      masteredPrompts: 0,
      duePrompts: 0,
      averageMastery: 0,
      currentGlobalStreak: 0,
      totalAttempts: 0,
      totalCorrect: 0,
    }
  );
}

export async function fetchRecallHeatmap(
  options?: ApiRequestOptions,
): Promise<RecallHeatmap> {
  const publishedOnly = options?.publishedOnly ?? false;
  const params = new URLSearchParams({
    publishedOnly: String(publishedOnly),
  });
  const data = await requestJson<RecallHeatmap>(
    `/api/recall/heatmap?${params.toString()}`,
    {
      baseUrl: options?.baseUrl,
      signal: options?.signal,
    },
  );
  return {
    generatedAt: data?.generatedAt ?? new Date().toISOString(),
    neurons: Array.isArray(data?.neurons) ? data.neurons : [],
    lobes: Array.isArray(data?.lobes) ? data.lobes : [],
  };
}

export async function createRecallPrompt(
  payload: CreateRecallPromptPayload,
  options?: MutationRequestOptions,
): Promise<RecallPrompt> {
  const data = await requestJson<RecallPrompt>('/api/recall/prompts', {
    method: 'POST',
    body: payload,
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  if (!data) {
    throw new BrainApiError(
      'Backend returned an empty response when creating recall prompt.',
    );
  }
  return data;
}

export async function runBatchEnrichment(
  options?: MutationRequestOptions & { limit?: number },
): Promise<BatchEnrichmentResult> {
  const hasLimit = typeof options?.limit === 'number' && options.limit > 0;
  const query = hasLimit ? `?limit=${encodeURIComponent(String(options.limit))}` : '';
  const data = await requestJson<BatchEnrichmentResult>(`/api/enrichment/run${query}`, {
    method: 'POST',
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });
  if (!data) {
    throw new BrainApiError(
      'Backend returned an empty response when running batch enrichment.',
    );
  }
  return data;
}

export async function enrichNeuron(
  neuronId: string,
  options?: MutationRequestOptions,
): Promise<NeuronEnrichmentResult> {
  const data = await requestJson<NeuronEnrichmentResult>(
    `/api/enrichment/${encodeURIComponent(neuronId)}`,
    {
      method: 'POST',
      baseUrl: options?.baseUrl,
      signal: options?.signal,
    },
  );
  if (!data) {
    throw new BrainApiError(
      'Backend returned an empty response when enriching neuron.',
    );
  }
  return data;
}

