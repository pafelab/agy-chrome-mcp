/**
 * Antigravity Browser-Use Bridge — Local WebSocket & HTTP JSON-RPC Relay Server
 *
 * Bridges commands from the local AI Agent ("Antigravity") to the Chrome Extension
 * over WebSockets on ws://localhost:8765 (default).
 *
 * Supported Agent Interfaces:
 *  1. WebSocket JSON-RPC 2.0 / MCP channel: ws://localhost:8765?role=agent
 *  2. HTTP JSON-RPC 2.0 endpoint:           POST http://localhost:8765/rpc
 *  3. Status / Health probe:                GET  http://localhost:8765/health
 */

import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.ANTIGRAVITY_PORT || 8765);
const HOST = process.env.ANTIGRAVITY_HOST || '127.0.0.1';
const RPC_TIMEOUT_MS = Number(process.env.ANTIGRAVITY_RPC_TIMEOUT_MS || 30000);

let extensionSocket = null;
let extensionCapabilities = [];
let extensionConnectedAt = null;
let nextInternalId = 1;

const agentSockets = new Set();
// Maps internal forwarded rpcId -> { resolve, reject, timer, originalId, agentSocket }
const pendingRequests = new Map();

function log(scope, message, extra = '') {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [${scope}] ${message}${extra ? ` ${extra}` : ''}`);
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function forwardToExtension(method, params = {}, context = {}) {
  return new Promise((resolve, reject) => {
    if (!extensionSocket || extensionSocket.readyState !== WebSocket.OPEN) {
      reject(new Error('Chrome Extension is not connected to the relay server'));
      return;
    }

    const internalId = `ag-${nextInternalId++}`;
    const timer = setTimeout(() => {
      pendingRequests.delete(internalId);
      reject(new Error(`RPC timeout (${RPC_TIMEOUT_MS}ms) waiting for extension response to "${method}"`));
    }, RPC_TIMEOUT_MS);

    pendingRequests.set(internalId, {
      resolve,
      reject,
      timer,
      originalId: context.originalId,
      agentSocket: context.agentSocket || null,
    });

    sendJson(extensionSocket, {
      jsonrpc: '2.0',
      id: internalId,
      method,
      params,
    });
  });
}

// ---------------------------------------------------------------------------
// HTTP Server (Health check + POST /rpc for curl/script agents)
// ---------------------------------------------------------------------------

const httpServer = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        ok: true,
        extensionConnected: Boolean(extensionSocket && extensionSocket.readyState === WebSocket.OPEN),
        extensionConnectedAt,
        capabilities: extensionCapabilities,
        connectedAgents: agentSockets.size,
        pendingRequests: pendingRequests.size,
      })
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/rpc') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        req.destroy();
      }
    });

    req.on('end', async () => {
      let rpc;
      try {
        rpc = JSON.parse(body || '{}');
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
        return;
      }

      if (!rpc.method || typeof rpc.method !== 'string') {
        res.writeHead(400);
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id ?? null,
            error: { code: -32600, message: 'Invalid JSON-RPC request: missing "method"' },
          })
        );
        return;
      }

      try {
        const result = await forwardToExtension(rpc.method, rpc.params || {}, { originalId: rpc.id });
        res.writeHead(200);
        res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? null, result }));
      } catch (err) {
        res.writeHead(502);
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id ?? null,
            error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
          })
        );
      }
    });
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found. Use GET /health, POST /rpc, or WebSocket ws://localhost:8765' }));
});

// ---------------------------------------------------------------------------
// WebSocket Server (Extension <-> Relay <-> Antigravity Agent)
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const initialRole = url.searchParams.get('role');

  if (initialRole === 'extension') {
    registerExtensionSocket(ws);
  } else {
    registerAgentSocket(ws);
  }
});

function registerExtensionSocket(ws) {
  if (extensionSocket && extensionSocket !== ws) {
    log('extension', 'Replacing previous extension WebSocket connection');
    extensionSocket.close(1000, 'Replaced by newer extension instance');
  }

  extensionSocket = ws;
  extensionConnectedAt = new Date().toISOString();
  log('extension', 'Chrome Extension connected');

  // Notify connected agents that browser bridge is ready
  for (const agent of agentSockets) {
    sendJson(agent, { jsonrpc: '2.0', method: 'bridge.extensionConnected', params: { ts: extensionConnectedAt } });
  }

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      sendJson(ws, { type: 'pong', ts: Date.now() });
      return;
    }

    if (msg.type === 'register' && msg.role === 'extension') {
      extensionCapabilities = Array.isArray(msg.capabilities) ? msg.capabilities : [];
      log('extension', `Registered ${extensionCapabilities.length} browser-use capabilities`);
      return;
    }

    // Correlate JSON-RPC response back to caller
    if (msg.jsonrpc === '2.0' && msg.id && pendingRequests.has(msg.id)) {
      const pending = pendingRequests.get(msg.id);
      pendingRequests.delete(msg.id);
      clearTimeout(pending.timer);

      if (msg.error) {
        pending.reject(new Error(msg.error.message || 'Extension RPC error'));
      } else {
        pending.resolve(msg.result);
      }
      return;
    }

    // Forward unsolicited notifications (e.g. agent.detached) to all connected agents
    if (msg.jsonrpc === '2.0' && msg.method && msg.id === undefined) {
      log('extension', `Notification: ${msg.method}`);
      for (const agent of agentSockets) {
        sendJson(agent, msg);
      }
    }
  });

  ws.on('close', () => {
    if (extensionSocket === ws) {
      extensionSocket = null;
      extensionConnectedAt = null;
      log('extension', 'Chrome Extension disconnected');

      for (const [id, pending] of pendingRequests.entries()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Chrome Extension disconnected before completing request'));
        pendingRequests.delete(id);
      }

      for (const agent of agentSockets) {
        sendJson(agent, { jsonrpc: '2.0', method: 'bridge.extensionDisconnected', params: {} });
      }
    }
  });
}

function registerAgentSocket(ws) {
  agentSockets.add(ws);
  log('agent', `Antigravity agent connected (active agents: ${agentSockets.size})`);

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      sendJson(ws, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }

    // Support dynamic role registration if query param wasn't supplied
    if (msg.type === 'register' && msg.role === 'extension') {
      agentSockets.delete(ws);
      registerExtensionSocket(ws);
      extensionCapabilities = Array.isArray(msg.capabilities) ? msg.capabilities : [];
      return;
    }

    if (msg.jsonrpc !== '2.0' || !msg.method) {
      sendJson(ws, {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      });
      return;
    }

    // MCP-style tools/list discovery handled directly by relay
    if (msg.method === 'tools/list') {
      sendJson(ws, {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: {
          extensionConnected: Boolean(extensionSocket && extensionSocket.readyState === WebSocket.OPEN),
          tools: extensionCapabilities,
        },
      });
      return;
    }

    try {
      const result = await forwardToExtension(msg.method, msg.params || {}, {
        originalId: msg.id,
        agentSocket: ws,
      });
      if (msg.id !== undefined) {
        sendJson(ws, { jsonrpc: '2.0', id: msg.id, result });
      }
    } catch (err) {
      if (msg.id !== undefined) {
        sendJson(ws, {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
        });
      }
    }
  });

  ws.on('close', () => {
    agentSockets.delete(ws);
    log('agent', `Antigravity agent disconnected (active agents: ${agentSockets.size})`);
  });
}

httpServer.listen(PORT, HOST, () => {
  log('relay', `Antigravity Relay Server listening on ws://${HOST}:${PORT}`);
  log('relay', `HTTP JSON-RPC endpoint ready at http://${HOST}:${PORT}/rpc`);
});
