import test from 'node:test';
import assert from 'node:assert/strict';
import { NetworkRingBuffer } from './ringBuffer';

test('ignores static assets and captures only XHR and Fetch requests', () => {
  const buf = new NetworkRingBuffer(10);

  assert.equal(
    buf.recordRequest({
      requestId: 'img-1',
      url: 'https://cdn.example.com/logo.png',
      method: 'GET',
      resourceType: 'Image',
    }),
    null
  );
  assert.equal(
    buf.recordRequest({
      requestId: 'css-1',
      url: 'https://cdn.example.com/app.css',
      method: 'GET',
      resourceType: 'Stylesheet',
    }),
    null
  );
  assert.equal(
    buf.recordRequest({
      requestId: 'font-1',
      url: 'https://cdn.example.com/font.woff2',
      method: 'GET',
      resourceType: 'Font',
    }),
    null
  );

  const xhr = buf.recordRequest({
    requestId: 'xhr-1',
    url: 'https://api.example.com/v1/invoices',
    method: 'post',
    resourceType: 'XHR',
    requestPayload: '{"amount":4200}',
  });
  const fetchReq = buf.recordRequest({
    requestId: 'fetch-1',
    url: 'https://api.example.com/v1/profile',
    method: 'get',
    resourceType: 'Fetch',
  });

  assert.ok(xhr);
  assert.ok(fetchReq);
  assert.equal(buf.size, 2);
  assert.equal(xhr.method, 'POST');
});

test('enforces FIFO ring buffer capacity of 100 entries', () => {
  const buf = new NetworkRingBuffer(100);
  for (let i = 1; i <= 125; i++) {
    buf.recordRequest({
      requestId: `req-${i}`,
      url: `https://api.example.com/items/${i}`,
      method: 'GET',
      resourceType: 'Fetch',
    });
  }

  assert.equal(buf.size, 100);
  assert.equal(buf.getResponseBody('req-1'), null);
  assert.equal(buf.getResponseBody('req-25'), null);
  assert.ok(buf.getResponseBody('req-26'));
  assert.ok(buf.getResponseBody('req-125'));
  // Most recent first
  assert.equal(buf.getLogs()[0].requestId, 'req-125');
});

test('supports URL filtering, response body retrieval, and clearing', () => {
  const buf = new NetworkRingBuffer(50);
  buf.recordRequest({
    requestId: 'r1',
    url: 'https://api.acorn.dev/v2/invoices?status=open',
    method: 'GET',
    resourceType: 'Fetch',
  });
  buf.recordResponse('r1', {
    status: 200,
    statusText: 'OK',
    responseBody: '{"count":3}',
    durationMs: 48,
  });

  buf.recordRequest({
    requestId: 'r2',
    url: 'https://api.acorn.dev/v2/auth/session',
    method: 'POST',
    resourceType: 'XHR',
  });

  const filtered = buf.getLogs('invoices');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].requestId, 'r1');

  const body = buf.getResponseBody('r1');
  assert.equal(body?.body, '{"count":3}');
  assert.equal(body?.status, 200);

  const cleared = buf.clear();
  assert.equal(cleared.cleared, true);
  assert.equal(buf.size, 0);
});
