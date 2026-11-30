import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipArchive, crc32 } from './zipBuilder';

test('computes standard IEEE CRC-32 checksum', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('builds a structurally valid PKZIP archive with local, central, and EOCD records', () => {
  const archive = buildZipArchive([
    { path: 'extension/manifest.json', content: '{"manifest_version":3}' },
    { path: 'relay-server/server.js', content: 'console.log("ok");' },
  ]);

  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  // Starts with Local File Header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // Ends with EOCD record (22 bytes) starting with PK\x05\x06
  const eocdOffset = archive.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  // Entry count === 2
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});
