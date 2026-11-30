export type AntigravityMethod =
  | 'navigate'
  | 'reload'
  | 'goBack'
  | 'getCurrentTabInfo'
  | 'getDOMSnapshot'
  | 'captureScreenshot'
  | 'click'
  | 'clickSelector'
  | 'type'
  | 'scroll'
  | 'hover'
  | 'getNetworkLogs'
  | 'getResponseBody'
  | 'clearNetworkLogs';

export type CommandCategory = 'Navigation' | 'DOM & Inspection' | 'Interaction' | 'Network Inspector';

export interface CommandSpec {
  method: AntigravityMethod;
  category: CommandCategory;
  signature: string;
  description: string;
  sampleParams: Record<string, unknown>;
}

export const COMMAND_SPECS: CommandSpec[] = [
  {
    method: 'navigate',
    category: 'Navigation',
    signature: 'navigate(url)',
    description: 'Navigates the attached tab to a URL via Page.navigate and waits for load.',
    sampleParams: { url: 'https://console.acorncloud.dev/invoices' },
  },
  {
    method: 'reload',
    category: 'Navigation',
    signature: 'reload(ignoreCache?)',
    description: 'Reloads the active tab via CDP Page.reload.',
    sampleParams: { ignoreCache: false },
  },
  {
    method: 'goBack',
    category: 'Navigation',
    signature: 'goBack()',
    description: 'Steps backward in tab navigation history via Page.navigateToHistoryEntry.',
    sampleParams: {},
  },
  {
    method: 'getCurrentTabInfo',
    category: 'Navigation',
    signature: 'getCurrentTabInfo()',
    description: 'Returns active tab ID, title, URL, attachment state, and viewport dimensions.',
    sampleParams: {},
  },
  {
    method: 'getDOMSnapshot',
    category: 'DOM & Inspection',
    signature: 'getDOMSnapshot()',
    description: 'Extracts visible interactive elements with viewport rects, attributes, CSS selectors, and XPath.',
    sampleParams: {},
  },
  {
    method: 'captureScreenshot',
    category: 'DOM & Inspection',
    signature: 'captureScreenshot(format?)',
    description: 'Captures a base64 PNG/JPEG viewport image via CDP Page.captureScreenshot.',
    sampleParams: { format: 'png' },
  },
  {
    method: 'click',
    category: 'Interaction',
    signature: 'click(x, y)',
    description: 'Glides virtual cursor to (x, y), spawns click ripple, and dispatches CDP mouse events.',
    sampleParams: { x: 460, y: 210 },
  },
  {
    method: 'clickSelector',
    category: 'Interaction',
    signature: 'clickSelector(selector)',
    description: 'Resolves CSS selector, highlights element bounding box, moves cursor, and clicks center.',
    sampleParams: { selector: '#create-invoice-btn' },
  },
  {
    method: 'type',
    category: 'Interaction',
    signature: 'type(selector, text, delayMs?)',
    description: 'Focuses target input and dispatches human-paced keyDown/keyUp CDP events.',
    sampleParams: { selector: '#customer-email', text: 'billing@northstar.io', delayMs: 40 },
  },
  {
    method: 'scroll',
    category: 'Interaction',
    signature: 'scroll(deltaX, deltaY)',
    description: 'Dispatches a smooth mouseWheel scroll event at the viewport center.',
    sampleParams: { deltaX: 0, deltaY: 220 },
  },
  {
    method: 'hover',
    category: 'Interaction',
    signature: 'hover(x, y)',
    description: 'Smoothly transitions the virtual cursor to (x, y) and dispatches mouseMoved.',
    sampleParams: { x: 240, y: 155 },
  },
  {
    method: 'getNetworkLogs',
    category: 'Network Inspector',
    signature: 'getNetworkLogs(filterUrl?)',
    description: 'Queries the 100-entry XHR/Fetch ring buffer with optional URL substring filter.',
    sampleParams: { filterUrl: '/v2/' },
  },
  {
    method: 'getResponseBody',
    category: 'Network Inspector',
    signature: 'getResponseBody(requestId)',
    description: 'Returns the captured response body for a specific XHR/Fetch requestId.',
    sampleParams: { requestId: 'req-1001' },
  },
  {
    method: 'clearNetworkLogs',
    category: 'Network Inspector',
    signature: 'clearNetworkLogs()',
    description: 'Flushes all stored entries from the background network ring buffer.',
    sampleParams: {},
  },
];

export const VALID_METHODS = new Set<string>(COMMAND_SPECS.map((spec) => spec.method));

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: AntigravityMethod;
  params: Record<string, unknown>;
}

export interface ValidationResult {
  valid: boolean;
  request?: JsonRpcRequest;
  error?: { code: number; message: string };
}

export function validateRpcPayload(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: { code: -32600, message: 'Request must be a JSON object' } };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.jsonrpc !== '2.0') {
    return { valid: false, error: { code: -32600, message: 'Field "jsonrpc" must equal "2.0"' } };
  }
  if (typeof obj.method !== 'string' || !VALID_METHODS.has(obj.method)) {
    return { valid: false, error: { code: -32601, message: `Unknown method "${String(obj.method)}"` } };
  }
  const params =
    obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)
      ? (obj.params as Record<string, unknown>)
      : {};

  const method = obj.method as AntigravityMethod;

  // Per-method required parameter checks
  if (method === 'navigate' && (typeof params.url !== 'string' || !params.url.trim())) {
    return { valid: false, error: { code: -32602, message: 'navigate requires a non-empty string "url"' } };
  }
  if ((method === 'click' || method === 'hover') && (typeof params.x !== 'number' || typeof params.y !== 'number')) {
    return { valid: false, error: { code: -32602, message: `${method} requires numeric "x" and "y"` } };
  }
  if (method === 'clickSelector' && (typeof params.selector !== 'string' || !params.selector.trim())) {
    return { valid: false, error: { code: -32602, message: 'clickSelector requires a non-empty "selector"' } };
  }
  if (
    method === 'type' &&
    (typeof params.selector !== 'string' || !params.selector.trim() || typeof params.text !== 'string')
  ) {
    return { valid: false, error: { code: -32602, message: 'type requires string "selector" and "text"' } };
  }
  if (method === 'getResponseBody' && (typeof params.requestId !== 'string' || !params.requestId.trim())) {
    return { valid: false, error: { code: -32602, message: 'getResponseBody requires a non-empty "requestId"' } };
  }

  return {
    valid: true,
    request: {
      jsonrpc: '2.0',
      id: typeof obj.id === 'number' || typeof obj.id === 'string' ? obj.id : Date.now(),
      method,
      params,
    },
  };
}
