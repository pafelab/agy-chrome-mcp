import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMAND_SPECS, validateRpcPayload } from './rpcProtocol';

test('defines all 14 required Antigravity browser-use commands', () => {
  assert.equal(COMMAND_SPECS.length, 14);
  const methods = new Set(COMMAND_SPECS.map((c) => c.method));
  for (const required of [
    'navigate',
    'reload',
    'goBack',
    'getCurrentTabInfo',
    'getDOMSnapshot',
    'captureScreenshot',
    'click',
    'clickSelector',
    'type',
    'scroll',
    'hover',
    'getNetworkLogs',
    'getResponseBody',
    'clearNetworkLogs',
  ]) {
    assert.ok(methods.has(required as never), `Missing method ${required}`);
  }
});

test('validates well-formed JSON-RPC payloads and rejects missing required params', () => {
  const ok = validateRpcPayload({
    jsonrpc: '2.0',
    id: 7,
    method: 'type',
    params: { selector: '#email', text: 'ops@acorn.dev', delayMs: 35 },
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.request?.method, 'type');

  const badMethod = validateRpcPayload({ jsonrpc: '2.0', id: 8, method: 'deleteAllCookies', params: {} });
  assert.equal(badMethod.valid, false);
  assert.equal(badMethod.error?.code, -32601);

  const missingCoords = validateRpcPayload({ jsonrpc: '2.0', id: 9, method: 'click', params: { x: 100 } });
  assert.equal(missingCoords.valid, false);
  assert.equal(missingCoords.error?.code, -32602);
});
