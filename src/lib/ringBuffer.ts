export type NetworkResourceType =
  | 'XHR'
  | 'Fetch'
  | 'Document'
  | 'Stylesheet'
  | 'Image'
  | 'Font'
  | 'Script'
  | 'Media'
  | 'Other';

export interface NetworkLogEntry {
  requestId: string;
  timestamp: number;
  url: string;
  method: string;
  resourceType: 'XHR' | 'Fetch';
  status: number | null;
  statusText: string;
  requestHeaders: Record<string, string>;
  requestPayload: string | null;
  responseHeaders: Record<string, string>;
  responseBody: string | null;
  base64Encoded: boolean;
  durationMs: number | null;
  failed: boolean;
  errorText: string | null;
}

export const DEFAULT_RING_BUFFER_CAPACITY = 100;

export function isTrackedApiResourceType(
  resourceType: string
): resourceType is 'XHR' | 'Fetch' {
  return resourceType === 'XHR' || resourceType === 'Fetch';
}

export class NetworkRingBuffer {
  private readonly capacity: number;
  private order: string[] = [];
  private entries = new Map<string, NetworkLogEntry>();

  constructor(capacity = DEFAULT_RING_BUFFER_CAPACITY) {
    if (capacity < 1) {
      throw new Error('Ring buffer capacity must be at least 1');
    }
    this.capacity = capacity;
  }

  get size(): number {
    return this.order.length;
  }

  get maxCapacity(): number {
    return this.capacity;
  }

  /**
   * Records a request only if its resourceType is XHR or Fetch.
   * Returns null when static assets (Image, Font, Stylesheet, etc.) are ignored.
   */
  recordRequest(input: {
    requestId: string;
    url: string;
    method: string;
    resourceType: NetworkResourceType;
    timestamp?: number;
    requestHeaders?: Record<string, string>;
    requestPayload?: string | null;
  }): NetworkLogEntry | null {
    if (!isTrackedApiResourceType(input.resourceType)) {
      return null;
    }

    const existing = this.entries.get(input.requestId);
    if (existing) {
      Object.assign(existing, {
        url: input.url,
        method: input.method,
        resourceType: input.resourceType,
        requestHeaders: input.requestHeaders ?? existing.requestHeaders,
        requestPayload: input.requestPayload ?? existing.requestPayload,
      });
      return existing;
    }

    if (this.order.length >= this.capacity) {
      const oldestId = this.order.shift();
      if (oldestId !== undefined) {
        this.entries.delete(oldestId);
      }
    }

    const entry: NetworkLogEntry = {
      requestId: input.requestId,
      timestamp: input.timestamp ?? Date.now(),
      url: input.url,
      method: input.method.toUpperCase(),
      resourceType: input.resourceType,
      status: null,
      statusText: '',
      requestHeaders: input.requestHeaders ?? {},
      requestPayload: input.requestPayload ?? null,
      responseHeaders: {},
      responseBody: null,
      base64Encoded: false,
      durationMs: null,
      failed: false,
      errorText: null,
    };

    this.order.push(input.requestId);
    this.entries.set(input.requestId, entry);
    return entry;
  }

  recordResponse(
    requestId: string,
    patch: {
      status?: number | null;
      statusText?: string;
      responseHeaders?: Record<string, string>;
      responseBody?: string | null;
      base64Encoded?: boolean;
      durationMs?: number | null;
      failed?: boolean;
      errorText?: string | null;
    }
  ): NetworkLogEntry | null {
    const entry = this.entries.get(requestId);
    if (!entry) return null;
    Object.assign(entry, patch);
    return entry;
  }

  getLogs(filterUrl = ''): NetworkLogEntry[] {
    const query = filterUrl.trim().toLowerCase();
    const result: NetworkLogEntry[] = [];
    for (let i = this.order.length - 1; i >= 0; i--) {
      const entry = this.entries.get(this.order[i]);
      if (!entry) continue;
      if (query && !entry.url.toLowerCase().includes(query)) continue;
      result.push({ ...entry });
    }
    return result;
  }

  getResponseBody(requestId: string): {
    requestId: string;
    url: string;
    status: number | null;
    base64Encoded: boolean;
    body: string | null;
  } | null {
    const entry = this.entries.get(requestId);
    if (!entry) return null;
    return {
      requestId: entry.requestId,
      url: entry.url,
      status: entry.status,
      base64Encoded: entry.base64Encoded,
      body: entry.responseBody,
    };
  }

  clear(): { cleared: true; count: number } {
    this.order = [];
    this.entries.clear();
    return { cleared: true, count: 0 };
  }

  cloneLogs(): NetworkLogEntry[] {
    return this.getLogs('');
  }
}
