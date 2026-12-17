#!/usr/bin/env node
/**
 * Reproducible Chrome Extension Manifest V3 CRX3 / ZIP Privacy Auditor.
 * Zero third-party dependencies (Node.js built-ins only).
 *
 * Usage:
 *   node audit-crx.mjs --manifest path/to/manifest.json
 *   node audit-crx.mjs --zip path/to/extension.zip
 *   node audit-crx.mjs --cws <chrome-web-store-id>
 *   node audit-crx.mjs --verify-benchmark
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BROAD_PATTERNS = new Set([
  '<all_urls>',
  '*://*/*',
  'http://*/*',
  'https://*/*',
]);

export function crxToZipBuffer(crxBuffer) {
  if (!Buffer.isBuffer(crxBuffer) || crxBuffer.length < 16 || crxBuffer.subarray(0, 4).toString('ascii') !== 'Cr24') {
    throw new Error('Invalid CRX magic header (expected Cr24)');
  }
  const version = crxBuffer.readUInt32LE(4);
  if (version === 3) {
    const headerLen = crxBuffer.readUInt32LE(8);
    if (12 + headerLen >= crxBuffer.length) throw new Error('Truncated CRX3 header');
    return crxBuffer.subarray(12 + headerLen);
  }
  if (version === 2) {
    const pubKeyLen = crxBuffer.readUInt32LE(8);
    const sigLen = crxBuffer.readUInt32LE(12);
    if (16 + pubKeyLen + sigLen >= crxBuffer.length) throw new Error('Truncated CRX2 header');
    return crxBuffer.subarray(16 + pubKeyLen + sigLen);
  }
  throw new Error(`Unsupported CRX version: ${version}`);
}

export function readFileFromZip(zipBuf, targetName) {
  const minEocdOffset = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minEocdOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP End of Central Directory not found');

  const cdEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  let ptr = cdOffset;

  for (let i = 0; i < cdEntries; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) throw new Error('Invalid ZIP Central Directory header');
    const compression = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const entryName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    if (entryName === targetName) {
      if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) throw new Error('Invalid ZIP Local File Header');
      const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compressed = zipBuf.subarray(dataStart, dataStart + compSize);
      if (compression === 0) return compressed;
      if (compression === 8) return zlib.inflateRawSync(compressed);
      throw new Error(`Unsupported ZIP compression method: ${compression}`);
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Entry "${targetName}" not found in ZIP`);
}

function uniqueSorted(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter((v) => typeof v === 'string' && v.trim()))].sort();
}

export function isBroadPattern(pattern) {
  if (typeof pattern !== 'string') return false;
  const p = pattern.trim();
  return BROAD_PATTERNS.has(p) || p.startsWith('http://*/*') || p.startsWith('https://*/*');
}

export function auditManifest(manifest) {
  const permissions = uniqueSorted(manifest.permissions);
  const hostPermissions = uniqueSorted(manifest.host_permissions);
  const optionalPermissions = uniqueSorted(manifest.optional_permissions);
  const optionalHostPermissions = uniqueSorted(manifest.optional_host_permissions);
  const contentScriptMatches = uniqueSorted(
    Array.isArray(manifest.content_scripts)
      ? manifest.content_scripts.flatMap((cs) => (Array.isArray(cs?.matches) ? cs.matches : []))
      : []
  );

  const broadViaHosts = hostPermissions.some(isBroadPattern) || permissions.some(isBroadPattern);
  const broadViaContentScripts = contentScriptMatches.some(isBroadPattern);
  const hasAllUrls = broadViaHosts || broadViaContentScripts;
  const hiddenContentScriptGap = !broadViaHosts && broadViaContentScripts;

  return {
    name: manifest.name || 'Unknown',
    version: manifest.version || '0.0.0',
    manifest_version: manifest.manifest_version || null,
    permissions_count: permissions.length,
    permissions,
    host_permissions: hostPermissions,
    content_script_matches: contentScriptMatches,
    optional_permissions: optionalPermissions,
    optional_host_permissions: optionalHostPermissions,
    has_all_urls: hasAllUrls,
    hidden_content_script_gap: hiddenContentScriptGap,
    risk_tier: hasAllUrls ? (hiddenContentScriptGap ? 'HIDDEN_GAP' : 'BROAD_SITE_ACCESS') : 'MINIMAL_LOCAL',
  };
}

export function parseManifestBuffer(buf) {
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

export async function fetchCwsManifest(extensionId, prodVersion = '152.0.0.0') {
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error(`Invalid Chrome Web Store ID: ${extensionId}`);
  const url = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${encodeURIComponent(prodVersion)}&acceptformat=crx2,crx3&x=id%3D${extensionId}%26uc`;
  const res = await fetch(url, {
    headers: { 'User-Agent': `Mozilla/5.0 Chrome/${prodVersion} Safari/537.36` },
  });
  if (!res.ok) throw new Error(`CRX fetch failed (${res.status}) for ${extensionId}`);
  const crxBuf = Buffer.from(await res.arrayBuffer());
  const zipBuf = crxToZipBuffer(crxBuf);
  return parseManifestBuffer(readFileFromZip(zipBuf, 'manifest.json'));
}

export function summarizeDataset(extensions) {
  const counts = extensions.map((e) => e.permissions.length).sort((a, b) => a - b);
  const mid = Math.floor(counts.length / 2);
  const median = counts.length % 2 === 0 ? (counts[mid - 1] + counts[mid]) / 2 : counts[mid];
  let broadCount = 0;
  let gapCount = 0;
  for (const e of extensions) {
    const r = auditManifest({
      name: e.manifest_name || e.name,
      version: e.version,
      manifest_version: e.manifest_version,
      permissions: e.permissions,
      host_permissions: e.host_permissions,
      content_scripts: e.content_script_matches?.length ? [{ matches: e.content_script_matches }] : [],
    });
    if (r.has_all_urls) broadCount++;
    if (r.hidden_content_script_gap) gapCount++;
  }
  return {
    total_extensions: extensions.length,
    has_all_urls_count: broadCount,
    without_all_urls_count: extensions.length - broadCount,
    hidden_content_script_gap_count: gapCount,
    min_permissions_count: counts[0] ?? 0,
    median_permissions_count: median,
    max_permissions_count: counts[counts.length - 1] ?? 0,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--verify-benchmark')) {
    const dataPath = path.join(__dirname, 'data/benchmark-2026-12.json');
    const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    const computed = summarizeDataset(data.extensions);
    console.log(JSON.stringify({ dataset_checked: dataPath, computed }, null, 2));
    return;
  }
  const mIdx = args.indexOf('--manifest');
  if (mIdx >= 0 && args[mIdx + 1]) {
    const manifest = parseManifestBuffer(fs.readFileSync(args[mIdx + 1]));
    console.log(JSON.stringify(auditManifest(manifest), null, 2));
    return;
  }
  const zIdx = args.indexOf('--zip');
  if (zIdx >= 0 && args[zIdx + 1]) {
    const raw = fs.readFileSync(args[zIdx + 1]);
    const zipBuf = raw.subarray(0, 4).toString('ascii') === 'Cr24' ? crxToZipBuffer(raw) : raw;
    const manifest = parseManifestBuffer(readFileFromZip(zipBuf, 'manifest.json'));
    console.log(JSON.stringify(auditManifest(manifest), null, 2));
    return;
  }
  const cIdx = args.indexOf('--cws');
  if (cIdx >= 0 && args[cIdx + 1]) {
    const manifest = await fetchCwsManifest(args[cIdx + 1]);
    console.log(JSON.stringify(auditManifest(manifest), null, 2));
    return;
  }
  console.log('Usage: node audit-crx.mjs [--manifest file | --zip file.zip/.crx | --cws <32-char-id> | --verify-benchmark]');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
