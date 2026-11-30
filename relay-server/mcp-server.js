/**
 * Antigravity Browser-Use Bridge — All-in-One MCP Stdio + Embedded WebSocket Server
 *
 * Spawned automatically by Antigravity via mcp_config.json.
 * Opens the local WebSocket server (ws://127.0.0.1:8765) inside the same process so
 * the Chrome Extension connects directly — no separate terminal or RPC server needed.
 *
 * IMPORTANT: MCP stdio uses stdout strictly for JSON-RPC frames. All diagnostics go to stderr.
 */

import readline from 'node:readline';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.ANTIGRAVITY_PORT || 8765);
const HOST = process.env.ANTIGRAVITY_HOST || '127.0.0.1';
const RPC_TIMEOUT_MS = Number(process.env.ANTIGRAVITY_RPC_TIMEOUT_MS || 30000);
const SERVER_INFO = { name: 'antigravity-browser-bridge', version: '1.1.0' };

const TOOLS = [
  {
    name: 'navigate',
    description: 'Navigate the attached Chrome tab to a URL and wait for page load.',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'Destination URL (https://...)' } },
      required: ['url'],
    },
  },
  {
    name: 'reload',
    description: 'Reload the active Chrome tab.',
    inputSchema: {
      type: 'object',
      properties: { ignoreCache: { type: 'boolean', description: 'Bypass browser cache' } },
    },
  },
  {
    name: 'goBack',
    description: 'Navigate backward in the active tab history.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'getCurrentTabInfo',
    description: 'Get the active tab ID, URL, title, attachment status, and viewport dimensions.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'getDOMSnapshot',
    description: 'Extract visible interactive elements (buttons, inputs, links, selects) with bounding boxes, attributes, CSS selectors, and XPath.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'captureScreenshot',
    description: 'Capture a base64 PNG/JPEG screenshot of the active tab viewport.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['png', 'jpeg'] },
        quality: { type: 'number', description: 'JPEG quality (0-100)' },
      },
    },
  },
  {
    name: 'click',
    description: 'Move the virtual cursor smoothly to (x, y), show click ripple, and click.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'clickSelector',
    description: 'Resolve a CSS selector, highlight its bounding box, glide the virtual cursor to it, and click.',
    inputSchema: {
      type: 'object',
      properties: { selector: { type: 'string', description: 'Unique CSS selector' } },
      required: ['selector'],
    },
  },
  {
    name: 'type',
    description: 'Focus an input via CSS selector and type text with human-like keystroke delays.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string' },
        text: { type: 'string' },
        delayMs: { type: 'number', description: 'Average ms delay per keystroke (default 45)' },
        clearFirst: { type: 'boolean', description: 'Clear existing value before typing' },
      },
      required: ['selector', 'text'],
    },
  },
  {
    name: 'scroll',
    description: 'Scroll the active viewport by (deltaX, deltaY) pixels.',
    inputSchema: {
      type: 'object',
      properties: {
        deltaX: { type: 'number' },
        deltaY: { type: 'number' },
      },
    },
  },
  {
    name: 'hover',
    description: 'Move the virtual cursor smoothly to (x, y) and dispatch a mouseMoved hover event.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'getNetworkLogs',
    description: 'Query the last 100 intercepted XHR/Fetch API calls, optionally filtered by URL substring.',
    inputSchema: {
      type: 'object',
      properties: {
        filterUrl: { type: 'string', description: 'Optional URL substring filter' },
      },
    },
  },
  {
    name: 'getResponseBody',
    description: 'Fetch the captured response body for a specific XHR/Fetch requestId.',
    inputSchema: {
      type: 'object',
      properties: { requestId: { type: 'string' } },
      required: ['requestId'],
    },
  },
  {
    name: 'clearNetworkLogs',
    description: 'Clear all stored XHR/Fetch entries from the network ring buffer.',
    inputSchema: { type: 'object', properties: {} },
  },
];

// ---------------------------------------------------------------------------
// Embedded WebSocket Server (Chrome Extension connects directly here)
// ---------------------------------------------------------------------------

let extensionSocket = null;
let fallbackToHttpRelay = false;
let nextRpcId = 1;
const pendingRequests = new Map();

function logErr(message) {
  process.stderr.write(`[antigravity-mcp] ${message}\n`);
}

function sendWs(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

let wss = null;
try {
  wss = new WebSocketServer({ host: HOST, port: PORT });

  wss.on('listening', () => {
    logErr(`Embedded WebSocket server listening on ws://${HOST}:${PORT}`);
  });

  wss.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      fallbackToHttpRelay = true;
      logErr(`Port ${PORT} already in use; falling back to http://${HOST}:${PORT}/rpc`);
    } else {
      logErr(`WebSocket server error: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  wss.on('connection', (ws) => {
    if (extensionSocket && extensionSocket !== ws) {
      extensionSocket.close(1000, 'Replaced by newer extension connection');
    }
    extensionSocket = ws;
    logErr('Chrome Extension connected directly to MCP bridge');

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendWs(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'register') {
        logErr(`Extension registered (${Array.isArray(msg.capabilities) ? msg.capabilities.length : 0} capabilities)`);
        return;
      }

      if (msg.jsonrpc === '2.0' && msg.id && pendingRequests.has(msg.id)) {
        const pending = pendingRequests.get(msg.id);
        pendingRequests.delete(msg.id);
        clearTimeout(pending.timer);
        if (msg.error) {
          pending.reject(new Error(msg.error.message || 'Chrome Extension RPC error'));
        } else {
          pending.resolve(msg.result);
        }
      }
    });

    ws.on('close', () => {
      if (extensionSocket === ws) {
        extensionSocket = null;
        logErr('Chrome Extension disconnected');
        for (const [id, pending] of pendingRequests.entries()) {
          clearTimeout(pending.timer);
          pending.reject(new Error('Chrome Extension disconnected before completing request'));
          pendingRequests.delete(id);
        }
      }
    });
  });
} catch (err) {
  fallbackToHttpRelay = true;
  logErr(`Could not bind embedded WebSocket server: ${err instanceof Error ? err.message : String(err)}`);
}

async function dispatchToChrome(method, params) {
  if (fallbackToHttpRelay) {
    const res = await fetch(`http://${HOST}:${PORT}/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextRpcId++, method, params: params || {} }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error.message || 'Relay RPC error');
    return data.result;
  }

  return new Promise((resolve, reject) => {
    if (!extensionSocket || extensionSocket.readyState !== WebSocket.OPEN) {
      reject(
        new Error(
          `Chrome Extension is not connected to ws://${HOST}:${PORT}. Open Chrome, ensure Antigravity Bridge is enabled, and open a webpage.`
        )
      );
      return;
    }

    const id = `mcp-${nextRpcId++}`;
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error(`Timed out after ${RPC_TIMEOUT_MS}ms waiting for Chrome Extension on "${method}"`));
    }, RPC_TIMEOUT_MS);

    pendingRequests.set(id, { resolve, reject, timer });
    sendWs(extensionSocket, {
      jsonrpc: '2.0',
      id,
      method,
      params: params || {},
    });
  });
}

// ---------------------------------------------------------------------------
// MCP Stdio JSON-RPC 2.0 Transport
// ---------------------------------------------------------------------------

function writeMcpMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleMcpRequest(msg) {
  const { id, method, params } = msg;

  // Notifications have no id and expect no reply
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      writeMcpMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === 'ping') {
      writeMcpMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      writeMcpMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments || {};
      if (!TOOLS.some((t) => t.name === toolName)) {
        writeMcpMessage({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown tool: ${toolName}` },
        });
        return;
      }

      const result = await dispatchToChrome(toolName, args);

      if (toolName === 'captureScreenshot' && typeof result?.dataUrl === 'string') {
        const base64 = result.dataUrl.split(',')[1] || '';
        writeMcpMessage({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'image', data: base64, mimeType: `image/${result.format || 'png'}` }],
          },
        });
        return;
      }

      writeMcpMessage({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        },
      });
      return;
    }

    writeMcpMessage({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    writeMcpMessage({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
      },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleMcpRequest(JSON.parse(trimmed));
  } catch (err) {
    logErr(`Failed to parse MCP stdin line: ${err instanceof Error ? err.message : String(err)}`);
  }
});

rl.on('close', () => {
  if (wss) {
    wss.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
});
