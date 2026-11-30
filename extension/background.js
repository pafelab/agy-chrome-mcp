/**
 * Antigravity Browser-Use Bridge — Background Service Worker (Manifest V3)
 *
 * Responsibilities:
 *  1. Persistent WebSocket client (ws://localhost:8765) with exponential backoff + jitter
 *     and MV3 alarm-based keepalive.
 *  2. Chrome DevTools Protocol (CDP) session lifecycle via chrome.debugger.
 *  3. JSON-RPC 2.0 / MCP-style command router for navigation, DOM snapshot,
 *     screenshots, human-like mouse/keyboard/scroll actions, and network inspection.
 *  4. 100-entry Ring Buffer capturing XHR & Fetch requests/responses via Network domain.
 *  5. Immediate Emergency Stop handling triggered by Content Script or Popup.
 */

const DEFAULT_WS_URL = 'ws://localhost:8765';
const NETWORK_BUFFER_CAPACITY = 100;
const CDP_PROTOCOL_VERSION = '1.3';
const KEEPALIVE_ALARM_NAME = 'antigravity-ws-keepalive';

const BACKOFF_CONFIG = {
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  factor: 2,
  jitterRatio: 0.2,
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  wsUrl: DEFAULT_WS_URL,
  ws: null,
  wsStatus: 'disconnected', // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
  reconnectAttempt: 0,
  reconnectTimer: null,
  heartbeatTimer: null,

  attachedTabId: null,
  attachedTabTitle: '',
  attachedTabUrl: '',

  isExecuting: false,
  abortController: null,
  currentActionLabel: 'Idle',

  // Ring buffer for XHR / Fetch traffic (max 100 entries)
  networkOrder: [], // array of requestId in insertion order
  networkMap: new Map(), // requestId -> NetworkEntry
};

// ---------------------------------------------------------------------------
// Helpers: Ring Buffer & Exponential Backoff
// ---------------------------------------------------------------------------

function computeBackoffDelay(attempt) {
  const exponential = Math.min(
    BACKOFF_CONFIG.maxDelayMs,
    BACKOFF_CONFIG.baseDelayMs * Math.pow(BACKOFF_CONFIG.factor, attempt)
  );
  const jitter = exponential * BACKOFF_CONFIG.jitterRatio * (Math.random() * 2 - 1);
  return Math.max(250, Math.round(exponential + jitter));
}

function upsertNetworkEntry(requestId, patch) {
  let entry = state.networkMap.get(requestId);
  if (!entry) {
    if (state.networkOrder.length >= NETWORK_BUFFER_CAPACITY) {
      const oldestId = state.networkOrder.shift();
      if (oldestId !== undefined) {
        state.networkMap.delete(oldestId);
      }
    }
    entry = {
      requestId,
      timestamp: Date.now(),
      url: '',
      method: 'GET',
      resourceType: 'Fetch',
      status: null,
      statusText: '',
      requestHeaders: {},
      requestPayload: null,
      responseHeaders: {},
      responseBody: null,
      base64Encoded: false,
      durationMs: null,
      failed: false,
      errorText: null,
      _startTime: performance.now(),
    };
    state.networkOrder.push(requestId);
    state.networkMap.set(requestId, entry);
  }
  Object.assign(entry, patch);
  broadcastStateToPopup();
  return entry;
}

function getNetworkLogs(filterUrl = '') {
  const normalizedFilter = typeof filterUrl === 'string' ? filterUrl.trim().toLowerCase() : '';
  const entries = [];
  for (let i = state.networkOrder.length - 1; i >= 0; i--) {
    const entry = state.networkMap.get(state.networkOrder[i]);
    if (!entry) continue;
    if (normalizedFilter && !entry.url.toLowerCase().includes(normalizedFilter)) {
      continue;
    }
    const { _startTime, ...serializable } = entry;
    entries.push(serializable);
  }
  return entries;
}

function clearNetworkLogs() {
  state.networkOrder = [];
  state.networkMap.clear();
  broadcastStateToPopup();
  return { cleared: true, count: 0 };
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted by Emergency Stop'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error('Aborted by Emergency Stop'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// ---------------------------------------------------------------------------
// Popup & Content Script Communication
// ---------------------------------------------------------------------------

function getPublicStatus() {
  return {
    wsUrl: state.wsUrl,
    wsStatus: state.wsStatus,
    reconnectAttempt: state.reconnectAttempt,
    attachedTabId: state.attachedTabId,
    attachedTabTitle: state.attachedTabTitle,
    attachedTabUrl: state.attachedTabUrl,
    isExecuting: state.isExecuting,
    currentActionLabel: state.currentActionLabel,
    networkCount: state.networkOrder.length,
    recentLogs: getNetworkLogs().slice(0, 25),
  };
}

function broadcastStateToPopup() {
  chrome.runtime.sendMessage({ type: 'ANTIGRAVITY_STATE_UPDATE', payload: getPublicStatus() }).catch(() => {
    // Popup is not open; safe to ignore.
  });
}

async function sendToContent(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Content script may not be injected yet (e.g., tab existed prior to extension load).
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

async function updateOverlayStatus(tabId, statusText, active = true) {
  state.currentActionLabel = statusText;
  broadcastStateToPopup();
  if (!tabId) return;
  try {
    await sendToContent(tabId, {
      type: 'OVERLAY_STATUS',
      payload: { active, label: statusText },
    });
  } catch {
    // Ignore restricted chrome:// pages where content scripts cannot run.
  }
}

// ---------------------------------------------------------------------------
// Chrome Debugger (CDP) Session & Network Interception
// ---------------------------------------------------------------------------

async function getTargetTabId() {
  if (state.attachedTabId !== null) {
    try {
      const tab = await chrome.tabs.get(state.attachedTabId);
      state.attachedTabTitle = tab.title || '';
      state.attachedTabUrl = tab.url || '';
      return state.attachedTabId;
    } catch {
      state.attachedTabId = null;
    }
  }
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab?.id) {
    throw new Error('No active browser tab available');
  }
  return activeTab.id;
}

async function attachDebugger(tabId) {
  const resolvedTabId = tabId ?? (await getTargetTabId());
  if (state.attachedTabId === resolvedTabId) {
    return { attached: true, tabId: resolvedTabId };
  }

  if (state.attachedTabId !== null && state.attachedTabId !== resolvedTabId) {
    await detachDebugger('Switching active tab');
  }

  const tab = await chrome.tabs.get(resolvedTabId);
  if (tab.url && (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://'))) {
    throw new Error(`Cannot attach debugger to restricted page: ${tab.url}`);
  }

  await chrome.debugger.attach({ tabId: resolvedTabId }, CDP_PROTOCOL_VERSION);
  state.attachedTabId = resolvedTabId;
  state.attachedTabTitle = tab.title || '';
  state.attachedTabUrl = tab.url || '';

  // Enable required CDP domains
  await sendCDP(resolvedTabId, 'Page.enable');
  await sendCDP(resolvedTabId, 'DOM.enable');
  await sendCDP(resolvedTabId, 'Network.enable', {
    maxResourceBufferSize: 10 * 1024 * 1024,
    maxTotalBufferSize: 50 * 1024 * 1024,
  });

  await updateOverlayStatus(resolvedTabId, 'Connected & Ready', true);
  broadcastStateToPopup();
  return { attached: true, tabId: resolvedTabId, url: tab.url, title: tab.title };
}

async function detachDebugger(reason = 'User detached') {
  const prevTabId = state.attachedTabId;
  if (state.abortController) {
    state.abortController.abort(new Error(reason));
    state.abortController = null;
  }
  state.isExecuting = false;
  state.attachedTabId = null;
  state.attachedTabTitle = '';
  state.attachedTabUrl = '';
  state.currentActionLabel = 'Detached';

  if (prevTabId !== null) {
    try {
      await sendToContent(prevTabId, { type: 'OVERLAY_HIDE' });
    } catch {
      // Tab may already be closed.
    }
    try {
      await chrome.debugger.detach({ tabId: prevTabId });
    } catch {
      // Debugger already detached.
    }
  }

  broadcastStateToPopup();
  sendWsNotification('agent.detached', { tabId: prevTabId, reason });
  return { detached: true, tabId: prevTabId, reason };
}

async function ensureAttached() {
  const tabId = await getTargetTabId();
  if (state.attachedTabId !== tabId) {
    await attachDebugger(tabId);
  }
  return state.attachedTabId;
}

function sendCDP(tabId, method, params = {}) {
  return chrome.debugger.sendCommand({ tabId }, method, params);
}

// Listen for CDP Network events (strictly XHR & Fetch)
chrome.debugger.onEvent.addListener(async (source, method, params) => {
  if (source.tabId !== state.attachedTabId) return;

  if (method === 'Network.requestWillBeSent') {
    const resourceType = params.type;
    if (resourceType !== 'XHR' && resourceType !== 'Fetch') {
      return; // Ignore images, fonts, stylesheets, scripts, documents, etc.
    }
    upsertNetworkEntry(params.requestId, {
      timestamp: Date.now(),
      url: params.request.url,
      method: params.request.method,
      resourceType,
      requestHeaders: params.request.headers || {},
      requestPayload: params.request.postData ?? null,
      _startTime: performance.now(),
    });
    return;
  }

  if (method === 'Network.responseReceived') {
    const entry = state.networkMap.get(params.requestId);
    if (!entry) return;
    upsertNetworkEntry(params.requestId, {
      status: params.response.status,
      statusText: params.response.statusText || '',
      responseHeaders: params.response.headers || {},
    });
    return;
  }

  if (method === 'Network.loadingFinished') {
    const entry = state.networkMap.get(params.requestId);
    if (!entry) return;
    const durationMs = Math.max(1, Math.round(performance.now() - entry._startTime));
    let responseBody = null;
    let base64Encoded = false;
    try {
      const bodyResult = await sendCDP(source.tabId, 'Network.getResponseBody', {
        requestId: params.requestId,
      });
      responseBody = bodyResult?.body ?? null;
      base64Encoded = Boolean(bodyResult?.base64Encoded);
    } catch {
      // Response body may be empty (e.g., 204 No Content) or evicted by Chromium.
    }
    upsertNetworkEntry(params.requestId, {
      durationMs,
      responseBody,
      base64Encoded,
    });
    return;
  }

  if (method === 'Network.loadingFailed') {
    const entry = state.networkMap.get(params.requestId);
    if (!entry) return;
    upsertNetworkEntry(params.requestId, {
      failed: true,
      errorText: params.errorText || 'Request failed',
      durationMs: Math.max(1, Math.round(performance.now() - entry._startTime)),
    });
  }
});

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId === state.attachedTabId) {
    state.attachedTabId = null;
    state.isExecuting = false;
    state.currentActionLabel = 'Detached';
    if (state.abortController) {
      state.abortController.abort(new Error(`Debugger detached: ${reason}`));
      state.abortController = null;
    }
    broadcastStateToPopup();
    sendWsNotification('agent.detached', { tabId: source.tabId, reason });
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tabId === state.attachedTabId) {
    if (changeInfo.title) state.attachedTabTitle = changeInfo.title;
    if (changeInfo.url) state.attachedTabUrl = changeInfo.url;
    if (changeInfo.status === 'complete') {
      updateOverlayStatus(tabId, state.currentActionLabel || 'Connected & Ready', true);
    }
    broadcastStateToPopup();
  }
});

// ---------------------------------------------------------------------------
// Browser-Use Action Implementations
// ---------------------------------------------------------------------------

async function dispatchMouseMove(tabId, x, y, label, signal) {
  await sendToContent(tabId, {
    type: 'CURSOR_MOVE',
    payload: { x, y, label },
  });
  await sendCDP(tabId, 'Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x,
    y,
    modifiers: 0,
  });
  await delay(360, signal); // Allow cubic-bezier cursor transition to settle
}

async function performClickAt(tabId, x, y, rect, label, signal) {
  await updateOverlayStatus(tabId, label || `Clicking (${Math.round(x)}, ${Math.round(y)})`, true);
  if (rect) {
    await sendToContent(tabId, { type: 'HIGHLIGHT_BOX', payload: { rect, label } });
  }
  await dispatchMouseMove(tabId, x, y, label, signal);

  await sendToContent(tabId, { type: 'CURSOR_RIPPLE', payload: { x, y } });
  await sendCDP(tabId, 'Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await delay(55, signal);
  await sendCDP(tabId, 'Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await delay(140, signal);
  await sendToContent(tabId, { type: 'CLEAR_HIGHLIGHT' });
}

async function executeAgentCommand(method, params = {}) {
  const signal = state.abortController?.signal;

  switch (method) {
    // --- Navigation ---
    case 'navigate': {
      const { url } = params;
      if (!url || typeof url !== 'string') throw new Error('navigate requires a string "url"');
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, `Navigating to ${url}`, true);
      await sendCDP(tabId, 'Page.navigate', { url });
      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve();
        }, 12000);
        function onUpdated(id, info) {
          if (id === tabId && info.status === 'complete') {
            clearTimeout(timeout);
            chrome.tabs.onUpdated.removeListener(onUpdated);
            resolve();
          }
        }
        chrome.tabs.onUpdated.addListener(onUpdated);
      });
      const tab = await chrome.tabs.get(tabId);
      state.attachedTabUrl = tab.url || url;
      state.attachedTabTitle = tab.title || '';
      await updateOverlayStatus(tabId, 'Ready', true);
      return { tabId, url: tab.url, title: tab.title };
    }

    case 'reload': {
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, 'Reloading page...', true);
      await sendCDP(tabId, 'Page.reload', { ignoreCache: Boolean(params.ignoreCache) });
      await delay(500, signal);
      return { reloaded: true, tabId };
    }

    case 'goBack': {
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, 'Navigating back...', true);
      const history = await sendCDP(tabId, 'Page.getNavigationHistory');
      if (history.currentIndex > 0) {
        const prevEntry = history.entries[history.currentIndex - 1];
        await sendCDP(tabId, 'Page.navigateToHistoryEntry', { entryId: prevEntry.id });
        return { navigatedBack: true, url: prevEntry.url };
      }
      return { navigatedBack: false, reason: 'Already at earliest history entry' };
    }

    case 'getCurrentTabInfo': {
      const tabId = await getTargetTabId();
      const tab = await chrome.tabs.get(tabId);
      return {
        tabId: tab.id,
        url: tab.url,
        title: tab.title,
        status: tab.status,
        attached: state.attachedTabId === tab.id,
        viewport: { width: tab.width, height: tab.height },
      };
    }

    // --- DOM & Inspection ---
    case 'getDOMSnapshot': {
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, 'Capturing DOM snapshot...', true);
      const snapshot = await sendToContent(tabId, { type: 'GET_DOM_SNAPSHOT' });
      await updateOverlayStatus(tabId, 'Ready', true);
      return snapshot;
    }

    case 'captureScreenshot': {
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, 'Capturing screenshot...', true);
      const format = params.format === 'jpeg' ? 'jpeg' : 'png';
      const result = await sendCDP(tabId, 'Page.captureScreenshot', {
        format,
        quality: format === 'jpeg' ? params.quality ?? 85 : undefined,
        fromSurface: true,
      });
      await updateOverlayStatus(tabId, 'Ready', true);
      return {
        format,
        dataUrl: `data:image/${format};base64,${result.data}`,
        byteLength: result.data.length,
      };
    }

    // --- Human-like Interaction ---
    case 'hover': {
      const { x, y } = params;
      if (typeof x !== 'number' || typeof y !== 'number') {
        throw new Error('hover requires numeric "x" and "y"');
      }
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, `Hovering (${Math.round(x)}, ${Math.round(y)})`, true);
      await dispatchMouseMove(tabId, x, y, 'Hovering', signal);
      return { hovered: true, x, y };
    }

    case 'click': {
      const { x, y } = params;
      if (typeof x !== 'number' || typeof y !== 'number') {
        throw new Error('click requires numeric "x" and "y"');
      }
      const tabId = await ensureAttached();
      await performClickAt(tabId, x, y, null, `Clicking (${Math.round(x)}, ${Math.round(y)})`, signal);
      await updateOverlayStatus(tabId, 'Ready', true);
      return { clicked: true, x, y };
    }

    case 'clickSelector': {
      const { selector } = params;
      if (!selector || typeof selector !== 'string') {
        throw new Error('clickSelector requires a CSS "selector"');
      }
      const tabId = await ensureAttached();
      const target = await sendToContent(tabId, {
        type: 'RESOLVE_SELECTOR',
        payload: { selector },
      });
      if (!target?.found) {
        throw new Error(`Element not found for selector: ${selector}`);
      }
      const label = target.label ? `Clicking ${target.label}...` : `Clicking ${selector}...`;
      await performClickAt(tabId, target.x, target.y, target.rect, label, signal);
      await updateOverlayStatus(tabId, 'Ready', true);
      return { clicked: true, selector, x: target.x, y: target.y, label: target.label };
    }

    case 'type': {
      const { selector, text, delayMs = 45, clearFirst = false } = params;
      if (!selector || typeof selector !== 'string') {
        throw new Error('type requires a CSS "selector"');
      }
      if (typeof text !== 'string') {
        throw new Error('type requires a string "text"');
      }
      const tabId = await ensureAttached();
      const target = await sendToContent(tabId, {
        type: 'RESOLVE_SELECTOR',
        payload: { selector },
      });
      if (!target?.found) {
        throw new Error(`Input element not found for selector: ${selector}`);
      }

      const label = `Typing into ${target.label || selector}...`;
      await performClickAt(tabId, target.x, target.y, target.rect, label, signal);
      await sendToContent(tabId, { type: 'HIGHLIGHT_BOX', payload: { rect: target.rect, label } });
      await updateOverlayStatus(tabId, label, true);

      if (clearFirst) {
        await sendToContent(tabId, { type: 'CLEAR_INPUT', payload: { selector } });
      }

      for (const char of text) {
        if (signal?.aborted) throw new Error('Aborted by Emergency Stop');
        await sendCDP(tabId, 'Input.dispatchKeyEvent', {
          type: 'keyDown',
          text: char,
          unmodifiedText: char,
          key: char,
        });
        await sendCDP(tabId, 'Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: char,
        });
        const jitteredDelay = Math.max(10, delayMs + Math.round((Math.random() - 0.5) * delayMs * 0.35));
        await delay(jitteredDelay, signal);
      }

      await sendToContent(tabId, { type: 'CLEAR_HIGHLIGHT' });
      await updateOverlayStatus(tabId, 'Ready', true);
      return { typed: true, selector, length: text.length };
    }

    case 'scroll': {
      const { deltaX = 0, deltaY = 300, x = 400, y = 400 } = params;
      const tabId = await ensureAttached();
      await updateOverlayStatus(tabId, `Scrolling (${deltaX}, ${deltaY})...`, true);
      await sendCDP(tabId, 'Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x,
        y,
        deltaX,
        deltaY,
      });
      await delay(200, signal);
      await updateOverlayStatus(tabId, 'Ready', true);
      return { scrolled: true, deltaX, deltaY };
    }

    // --- Network & API Inspector ---
    case 'getNetworkLogs': {
      const logs = getNetworkLogs(params.filterUrl || '');
      return {
        totalCaptured: state.networkOrder.length,
        matched: logs.length,
        logs,
      };
    }

    case 'getResponseBody': {
      const { requestId } = params;
      if (!requestId) throw new Error('getResponseBody requires "requestId"');
      const entry = state.networkMap.get(requestId);
      if (!entry) {
        throw new Error(`No network entry found for requestId: ${requestId}`);
      }
      if (entry.responseBody === null && state.attachedTabId !== null) {
        try {
          const fresh = await sendCDP(state.attachedTabId, 'Network.getResponseBody', { requestId });
          entry.responseBody = fresh?.body ?? null;
          entry.base64Encoded = Boolean(fresh?.base64Encoded);
        } catch {
          // Body unavailable.
        }
      }
      return {
        requestId,
        url: entry.url,
        status: entry.status,
        base64Encoded: entry.base64Encoded,
        body: entry.responseBody,
      };
    }

    case 'clearNetworkLogs': {
      return clearNetworkLogs();
    }

    default:
      throw new Error(`Unknown Antigravity method: ${method}`);
  }
}

// ---------------------------------------------------------------------------
// WebSocket Bridge Client with Exponential Backoff
// ---------------------------------------------------------------------------

function sendWsPayload(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(obj));
  }
}

function sendWsNotification(method, params) {
  sendWsPayload({ jsonrpc: '2.0', method, params });
}

function scheduleReconnect() {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
  }
  const waitMs = computeBackoffDelay(state.reconnectAttempt);
  state.reconnectAttempt += 1;
  state.wsStatus = 'reconnecting';
  broadcastStateToPopup();

  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    connectWebSocket();
  }, waitMs);
}

function connectWebSocket(customUrl) {
  if (customUrl) {
    state.wsUrl = customUrl;
    chrome.storage.local.set({ wsUrl: customUrl });
  }

  if (state.ws) {
    try {
      state.ws.onclose = null;
      state.ws.onerror = null;
      state.ws.close();
    } catch {
      // Ignore close error.
    }
    state.ws = null;
  }

  if (state.heartbeatTimer) {
    clearInterval(state.heartbeatTimer);
    state.heartbeatTimer = null;
  }

  state.wsStatus = 'connecting';
  broadcastStateToPopup();

  let socket;
  try {
    socket = new WebSocket(`${state.wsUrl}${state.wsUrl.includes('?') ? '&' : '?'}role=extension`);
  } catch {
    scheduleReconnect();
    return;
  }

  state.ws = socket;

  socket.onopen = () => {
    state.wsStatus = 'connected';
    state.reconnectAttempt = 0;
    broadcastStateToPopup();

    // Register extension bridge identity with the relay server
    sendWsPayload({
      type: 'register',
      role: 'extension',
      agent: 'Antigravity',
      capabilities: [
        'navigate', 'reload', 'goBack', 'getCurrentTabInfo',
        'getDOMSnapshot', 'captureScreenshot',
        'click', 'clickSelector', 'type', 'scroll', 'hover',
        'getNetworkLogs', 'getResponseBody', 'clearNetworkLogs',
      ],
    });

    // Heartbeat keeps socket & MV3 service worker responsive
    state.heartbeatTimer = setInterval(() => {
      if (state.ws?.readyState === WebSocket.OPEN) {
        sendWsPayload({ type: 'ping', ts: Date.now() });
      }
    }, 20000);
  };

  socket.onmessage = async (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'pong') return;

    // Handle JSON-RPC 2.0 request from Antigravity via Relay Server
    if (msg.jsonrpc === '2.0' && msg.method) {
      const { id, method, params } = msg;
      state.isExecuting = true;
      state.abortController = new AbortController();
      broadcastStateToPopup();

      try {
        const result = await executeAgentCommand(method, params || {});
        if (id !== undefined) {
          sendWsPayload({ jsonrpc: '2.0', id, result });
        }
      } catch (err) {
        if (id !== undefined) {
          sendWsPayload({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32000,
              message: err instanceof Error ? err.message : String(err),
            },
          });
        }
      } finally {
        state.isExecuting = false;
        state.abortController = null;
        broadcastStateToPopup();
      }
    }
  };

  socket.onerror = () => {
    // onclose will handle backoff scheduling.
  };

  socket.onclose = () => {
    if (state.heartbeatTimer) {
      clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
    state.ws = null;
    scheduleReconnect();
  };
}

// ---------------------------------------------------------------------------
// Extension Message Listeners (Popup & Content Script)
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'POPUP_GET_STATE':
        sendResponse(getPublicStatus());
        break;

      case 'POPUP_SET_WS_URL':
        state.reconnectAttempt = 0;
        connectWebSocket(message.wsUrl || DEFAULT_WS_URL);
        sendResponse(getPublicStatus());
        break;

      case 'POPUP_RECONNECT':
        state.reconnectAttempt = 0;
        connectWebSocket(state.wsUrl);
        sendResponse(getPublicStatus());
        break;

      case 'POPUP_TOGGLE_ATTACH':
        if (state.attachedTabId !== null) {
          await detachDebugger('Detached from popup');
        } else {
          await attachDebugger();
        }
        sendResponse(getPublicStatus());
        break;

      case 'POPUP_CLEAR_LOGS':
        clearNetworkLogs();
        sendResponse(getPublicStatus());
        break;

      case 'EMERGENCY_STOP':
        await detachDebugger('Emergency Stop triggered by user');
        sendResponse({ stopped: true });
        break;

      default:
        sendResponse({ error: 'Unknown internal message type' });
    }
  })().catch((err) => {
    sendResponse({ error: err instanceof Error ? err.message : String(err) });
  });
  return true; // Keep message channel open for async response
});

// Keepalive alarm ensures MV3 service worker wakes up to maintain WS connection
chrome.alarms.create(KEEPALIVE_ALARM_NAME, { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM_NAME) {
    if (!state.ws || state.ws.readyState === WebSocket.CLOSED) {
      connectWebSocket();
    }
  }
});

// Boot service worker
chrome.storage.local.get(['wsUrl'], (stored) => {
  if (stored?.wsUrl) {
    state.wsUrl = stored.wsUrl;
  }
  connectWebSocket();
});
