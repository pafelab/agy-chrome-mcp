import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBackoffDelay, DEFAULT_BACKOFF_OPTIONS } from './backoff';

test('doubles delay exponentially and respects maxDelayMs ceiling', () => {
  const noJitter = () => 0.5; // (0.5 * 2 - 1) === 0 jitter
  assert.equal(computeBackoffDelay(0, DEFAULT_BACKOFF_OPTIONS, noJitter), 1000);
  assert.equal(computeBackoffDelay(1, DEFAULT_BACKOFF_OPTIONS, noJitter), 2000);
  assert.equal(computeBackoffDelay(2, DEFAULT_BACKOFF_OPTIONS, noJitter), 4000);
  assert.equal(computeBackoffDelay(5, DEFAULT_BACKOFF_OPTIONS, noJitter), 30000);
  assert.equal(computeBackoffDelay(12, DEFAULT_BACKOFF_OPTIONS, noJitter), 30000);
});

test('applies bounded +/-20% jitter cleanly', () => {
  const minDelay = computeBackoffDelay(1, DEFAULT_BACKOFF_OPTIONS, () => 0);
  const maxDelay = computeBackoffDelay(1, DEFAULT_BACKOFF_OPTIONS, () => 1);
  assert.equal(minDelay, 1600);
  assert.equal(maxDelay, 2400);
});
