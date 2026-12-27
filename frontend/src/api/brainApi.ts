import type { AiConfig, BrainSnapshot, FireCascade } from '../types/brain';

export class BrainApiError extends Error {
  public readonly status?: number;
  public readonly isNetworkError: boolean;

  constructor(message: string, options?: { status?: number; isNetworkError?: boolean }) {
    super(message);
    this.name = 'BrainApiError';
    this.status = options?.status;
    this.isNetworkError = options?.isNetworkError ?? false;
  }
}

export interface ApiRequestOptions {
  baseUrl?: string;
  publishedOnly?: boolean;
  signal?: AbortSignal;
}

function resolveApiBaseUrl(override?: string): string {
  const raw = override ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

async function requestJson<T>(
  path: string,
  options?: { baseUrl?: string; signal?: AbortSignal; allow404?: boolean },
): Promise<T | null> {
  const url = `${resolveApiBaseUrl(options?.baseUrl)}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new BrainApiError(
      `Could not reach Mind Palace backend (${detail}). Ensure the Spring Boot server is running on port 8080.`,
      { isNetworkError: true },
    );
  }

  if (options?.allow404 && response.status === 404) {
    return null;
  }

  if (!response.ok) {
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
      { status: response.status, isNetworkError: false },
    );
  }

  return (await response.json()) as T;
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

export async function fetchAiConfig(
  options?: Omit<ApiRequestOptions, 'publishedOnly'>,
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
