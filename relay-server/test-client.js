/**
 * Antigravity End-to-End Test Client
 * Connects to the local WebSocket Relay Server and exercises Navigation,
 * DOM Snapshot extraction, human-like typing/clicking, and Network log queries.
 */

import WebSocket from 'ws';

const RELAY_URL = process.env.ANTIGRAVITY_WS_URL || 'ws://127.0.0.1:8765?role=agent';

function createRpcClient(url) {
  let seq = 1;
  const inflight = new Map();
  const ws = new WebSocket(url);

  const ready = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && inflight.has(msg.id)) {
      const { resolve, reject } = inflight.get(msg.id);
      inflight.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      console.log('[event]', msg.method, msg.params);
    }
  });

  return {
    ready,
    call(method, params = {}) {
      const id = seq++;
      return new Promise((resolve, reject) => {
        inflight.set(id, { resolve, reject });
        ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      });
    },
    close() {
      ws.close();
    },
  };
}

async function main() {
  const client = createRpcClient(RELAY_URL);
  await client.ready;
  console.log('Connected to Antigravity Relay Server');

  const tabInfo = await client.call('getCurrentTabInfo');
  console.log('Current Tab:', tabInfo);

  const snapshot = await client.call('getDOMSnapshot');
  console.log(`DOM Snapshot captured: ${snapshot.interactiveCount} interactive elements`);
  console.log('Sample elements:', snapshot.elements.slice(0, 3));

  const logs = await client.call('getNetworkLogs', { filterUrl: '' });
  console.log(`Captured XHR/Fetch requests: ${logs.matched} / ${logs.totalCaptured}`);

  if (logs.logs.length > 0) {
    const first = logs.logs[0];
    const body = await client.call('getResponseBody', { requestId: first.requestId });
    console.log(`Response preview for ${first.method} ${first.url}:`, String(body.body || '').slice(0, 200));
  }

  client.close();
}

main().catch((err) => {
  console.error('Test client failed:', err.message);
  process.exit(1);
});
