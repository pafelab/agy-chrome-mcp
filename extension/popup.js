/**
 * Antigravity Browser-Use Bridge — Popup Controller
 * Syncs WebSocket status, debugger attachment toggle, Emergency Stop,
 * and live mini-log of intercepted XHR/Fetch requests with background.js.
 */

const wsDot = document.getElementById('ws-dot');
const wsLabel = document.getElementById('ws-label');
const reconnectMeta = document.getElementById('reconnect-meta');
const wsUrlInput = document.getElementById('ws-url-input');
const reconnectBtn = document.getElementById('reconnect-btn');
const tabTitleEl = document.getElementById('tab-title');
const tabUrlEl = document.getElementById('tab-url');
const attachBtn = document.getElementById('attach-btn');
const stopBtn = document.getElementById('stop-btn');
const networkCountLabel = document.getElementById('network-count-label');
const clearLogsBtn = document.getElementById('clear-logs-btn');
const logListEl = document.getElementById('log-list');

function formatPath(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.pathname + parsed.search;
  } catch {
    return rawUrl || '/';
  }
}

function renderState(data) {
  if (!data) return;

  // WebSocket status
  wsDot.className = `dot ${data.wsStatus || 'disconnected'}`;
  const statusMap = {
    connected: 'Connected',
    connecting: 'Connecting...',
    reconnecting: 'Reconnecting...',
    disconnected: 'Disconnected',
  };
  wsLabel.textContent = statusMap[data.wsStatus] || 'Disconnected';
  reconnectMeta.textContent =
    data.wsStatus === 'reconnecting' && data.reconnectAttempt > 0
      ? `Attempt #${data.reconnectAttempt}`
      : '';

  if (document.activeElement !== wsUrlInput && data.wsUrl) {
    wsUrlInput.value = data.wsUrl;
  }

  // Attached tab controls
  const attached = data.attachedTabId !== null && data.attachedTabId !== undefined;
  if (attached) {
    tabTitleEl.textContent = data.attachedTabTitle || `Tab #${data.attachedTabId}`;
    tabUrlEl.textContent = data.attachedTabUrl || 'Debugger attached';
    attachBtn.textContent = 'Detach Debugger';
    attachBtn.classList.remove('primary');
  } else {
    tabTitleEl.textContent = 'No attached tab';
    tabUrlEl.textContent = 'Click Attach Active Tab to enable CDP & Network capture';
    attachBtn.textContent = 'Attach Active Tab';
    attachBtn.classList.add('primary');
  }

  // Network mini-log
  const logs = Array.isArray(data.recentLogs) ? data.recentLogs : [];
  networkCountLabel.textContent = `Intercepted XHR / Fetch (${data.networkCount || 0})`;

  if (logs.length === 0) {
    logListEl.innerHTML = '<div class="empty">No XHR/Fetch requests captured yet.</div>';
    return;
  }

  logListEl.innerHTML = '';
  for (const item of logs) {
    const row = document.createElement('div');
    row.className = 'log-item';
    row.title = item.url;

    const methodEl = document.createElement('span');
    methodEl.className = 'method';
    methodEl.textContent = item.method || 'GET';

    const statusEl = document.createElement('span');
    const code = item.status;
    statusEl.className = item.failed || (code && code >= 400)
      ? 'status-err'
      : code
        ? 'status-ok'
        : 'status-pending';
    statusEl.textContent = item.failed ? 'ERR' : code ? String(code) : '...';

    const pathEl = document.createElement('span');
    pathEl.className = 'path';
    pathEl.textContent = formatPath(item.url);

    const durEl = document.createElement('span');
    durEl.className = 'dur';
    durEl.textContent = item.durationMs != null ? `${item.durationMs}ms` : '--';

    row.append(methodEl, statusEl, pathEl, durEl);
    logListEl.appendChild(row);
  }
}

reconnectBtn.addEventListener('click', () => {
  const url = wsUrlInput.value.trim();
  chrome.runtime.sendMessage({ type: 'POPUP_SET_WS_URL', wsUrl: url }, renderState);
});

attachBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POPUP_TOGGLE_ATTACH' }, renderState);
});

stopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'EMERGENCY_STOP' }, () => {
    chrome.runtime.sendMessage({ type: 'POPUP_GET_STATE' }, renderState);
  });
});

clearLogsBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POPUP_CLEAR_LOGS' }, renderState);
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'ANTIGRAVITY_STATE_UPDATE') {
    renderState(message.payload);
  }
});

// Initial load
chrome.runtime.sendMessage({ type: 'POPUP_GET_STATE' }, renderState);
