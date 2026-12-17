import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  auditManifest,
  crxToZipBuffer,
  readFileFromZip,
  summarizeDataset,
} from '../audit-crx.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function buildMinimalZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data, deflate = false } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const payload = deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = deflate ? 8 : 0;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    localParts.push(local, payload);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length + payload.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test('crxToZipBuffer strips CRX3 headers and readFileFromZip extracts deflated manifest.json', () => {
  const manifest = { name: 'Minimal Local', version: '1.0.0', manifest_version: 3, permissions: ['activeTab', 'storage', 'scripting'] };
  const zip = buildMinimalZip([{ name: 'manifest.json', data: JSON.stringify(manifest), deflate: true }]);
  const crxHeader = Buffer.alloc(12 + 8);
  crxHeader.write('Cr24', 0, 'ascii');
  crxHeader.writeUInt32LE(3, 4);
  crxHeader.writeUInt32LE(8, 8);
  const crx = Buffer.concat([crxHeader, zip]);

  const extractedZip = crxToZipBuffer(crx);
  const rawManifest = readFileFromZip(extractedZip, 'manifest.json');
  const parsed = JSON.parse(rawManifest.toString('utf8'));
  assert.equal(parsed.name, 'Minimal Local');
  const report = auditManifest(parsed);
  assert.equal(report.has_all_urls, false);
  assert.equal(report.hidden_content_script_gap, false);
  assert.equal(report.risk_tier, 'MINIMAL_LOCAL');
});

test('auditManifest flags Hidden Content-Script Gap when host_permissions is empty/narrow but content_scripts matches all sites', () => {
  const report = auditManifest({
    name: 'Sneaky Expander',
    version: '4.2',
    manifest_version: 3,
    permissions: ['storage', 'clipboardRead'],
    host_permissions: [],
    content_scripts: [{ matches: ['<all_urls>'], js: ['inject.js'] }],
  });
  assert.equal(report.has_all_urls, true);
  assert.equal(report.hidden_content_script_gap, true);
  assert.equal(report.risk_tier, 'HIDDEN_GAP');
});

test('benchmark-2026-12.json matches verified summary stats (9/10 broad, 2 hidden gap, median 7.5, range 2-13)', () => {
  const dataPath = path.join(__dirname, '../data/benchmark-2026-12.json');
  const benchmark = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const summary = summarizeDataset(benchmark.extensions);
  assert.equal(summary.total_extensions, 10);
  assert.equal(summary.has_all_urls_count, 9);
  assert.equal(summary.without_all_urls_count, 1);
  assert.equal(summary.hidden_content_script_gap_count, 2);
  assert.equal(summary.min_permissions_count, 2);
  assert.equal(summary.median_permissions_count, 7.5);
  assert.equal(summary.max_permissions_count, 13);
});

test('reviews-summary-377.json totals and cluster counts stay internally consistent', () => {
  const revPath = path.join(__dirname, '../data/reviews-summary-377.json');
  const reviews = JSON.parse(fs.readFileSync(revPath, 'utf8'));
  assert.equal(reviews.total_reviews, 377);
  assert.equal(reviews.star_breakdown.one_star + reviews.star_breakdown.two_star, 377);
  const extSum = reviews.by_extension.reduce((acc, row) => acc + row.total, 0);
  assert.equal(extSum, 377);
});
