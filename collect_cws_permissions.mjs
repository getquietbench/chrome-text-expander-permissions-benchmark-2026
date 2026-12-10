#!/usr/bin/env node
/**
 * Reproducible Chrome Web Store Manifest V3 Permissions Benchmark Collector.
 *
 * Fetches public CRX packages from Chrome's public update endpoint and extracts
 * manifest.json directly from the archive (no browser scraping, no API keys, $0).
 * Reads Chrome Web Store listing HTML only for the public "Updated" date.
 *
 * Usage:
 *   node collect_cws_permissions.mjs
 *   node collect_cws_permissions.mjs --out benchmark-data.json
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROD_VERSION = process.env.CHROME_PROD_VERSION || '152.0.0.0';
const USER_AGENT = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${PROD_VERSION} Safari/537.36`;

const DEFAULT_OUT = path.join(__dirname, 'benchmark-data.json');
const LOCAL_KEYTUCK_ZIP = path.resolve(
  __dirname,
  '../../../ext-01-snippets/.output/keytuck-live-paid-store-ready/factorysnippets-0.1.0-chrome.zip'
);
const KEYTUCK_MANIFEST_SNAPSHOT = path.join(__dirname, 'keytuck-manifest-0.1.0.json');

const TARGET_EXTENSIONS = [
  { label: 'Magical', cws_id: 'iibninhmiggehlcdolcilmhacighjamp', source: 'cws' },
  { label: 'Text Blaze', cws_id: 'idgadaccgipmpannjkmfddolnnhmeklj', source: 'cws' },
  { label: 'TextExpander', cws_id: 'mmfhhfjhpadoefoaahomoakamjcfcoil', source: 'cws' },
  { label: 'Briskine', cws_id: 'lmcngpkjkplipamgflhioabnhnopeabf', source: 'cws' },
  { label: 'FlyMSG', cws_id: 'giidlnpcdhcldhfccdhkaicefhpokghc', source: 'cws' },
  { label: 'Typedesk', cws_id: 'haddgijkelkjimhdhgaopfcjhnoipimj', source: 'cws' },
  { label: 'Auto Text Expander (Text Shortcuts)', cws_id: 'eppglcmjflhhbkicnlhnnpkplniokckl', source: 'cws' },
  { label: 'Free Auto Text Expander', cws_id: 'dnppahfbgjfocdedfhmgclgpicenjolg', source: 'cws' },
  { label: 'Canned Replies', cws_id: 'ddoijapfgfbaaehaegnddlbnmcbngkpi', source: 'cws' },
  { label: 'Keytuck', cws_id: 'maphkimodglmfledinengelpkghggjah', source: 'local_keytuck' },
];

/**
 * Strip CRX2 or CRX3 header and return the embedded ZIP buffer.
 */
function crxToZipBuffer(crxBuffer) {
  if (crxBuffer.length < 16 || crxBuffer.subarray(0, 4).toString('ascii') !== 'Cr24') {
    throw new Error('Invalid CRX magic header');
  }
  const version = crxBuffer.readUInt32LE(4);
  if (version === 3) {
    const headerLen = crxBuffer.readUInt32LE(8);
    return crxBuffer.subarray(12 + headerLen);
  }
  if (version === 2) {
    const pubKeyLen = crxBuffer.readUInt32LE(8);
    const sigLen = crxBuffer.readUInt32LE(12);
    return crxBuffer.subarray(16 + pubKeyLen + sigLen);
  }
  throw new Error(`Unsupported CRX version: ${version}`);
}

/**
 * Pure-Node minimal ZIP reader for extracting a single entry by exact path.
 */
function readFileFromZip(zipBuf, targetName) {
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the tail.
  const minEocdOffset = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minEocdOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP End of Central Directory not found');
  }

  const cdEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  let ptr = cdOffset;

  for (let i = 0; i < cdEntries; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Invalid ZIP Central Directory header');
    }
    const compression = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const entryName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    if (entryName === targetName) {
      if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
        throw new Error('Invalid ZIP Local File Header');
      }
      const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compressed = zipBuf.subarray(dataStart, dataStart + compSize);
      if (compression === 0) {
        return compressed;
      }
      if (compression === 8) {
        return zlib.inflateRawSync(compressed);
      }
      throw new Error(`Unsupported ZIP compression method: ${compression}`);
    }

    ptr += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error(`Entry "${targetName}" not found in ZIP`);
}

function parseJsonWithBom(buf) {
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return JSON.parse(text);
}

function uniqueSorted(arr) {
  return [...new Set((arr || []).filter(Boolean))].sort();
}

function detectBroadAllUrls(manifest) {
  const hostPerms = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
  const perms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  const csMatches = Array.isArray(manifest.content_scripts)
    ? manifest.content_scripts.flatMap((cs) => (Array.isArray(cs.matches) ? cs.matches : []))
    : [];
  const allPatterns = [...hostPerms, ...perms, ...csMatches];

  const broadPatterns = new Set([
    '<all_urls>',
    '*://*/*',
    'http://*/*',
    'https://*/*',
    'http://*/*',
    'https://*/*',
  ]);
  return allPatterns.some((p) => {
    if (typeof p !== 'string') return false;
    const normalized = p.trim();
    return (
      broadPatterns.has(normalized) ||
      normalized === '*://*/*' ||
      normalized.startsWith('http://*/*') ||
      normalized.startsWith('https://*/*')
    );
  });
}

function resolveLocalizedName(zipBuf, manifest, fallbackLabel) {
  const rawName = manifest.name || fallbackLabel;
  const msgMatch = typeof rawName === 'string' && rawName.match(/^__MSG_(.+)__$/);
  if (!msgMatch) return rawName;

  const key = msgMatch[1];
  const locale = manifest.default_locale || 'en';
  const candidates = [
    `_locales/${locale}/messages.json`,
    '_locales/en/messages.json',
    '_locales/en_US/messages.json',
  ];
  for (const locPath of candidates) {
    try {
      const msgs = parseJsonWithBom(readFileFromZip(zipBuf, locPath));
      for (const [k, v] of Object.entries(msgs)) {
        if (k.toLowerCase() === key.toLowerCase() && v && typeof v.message === 'string') {
          return v.message;
        }
      }
    } catch {
      // Try next locale fallback.
    }
  }
  return fallbackLabel;
}

async function fetchWithRetry(url, options, attempts = 3) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, i * 800));
      }
    }
  }
  throw lastErr;
}

async function fetchStoreUpdatedDate(cwsId) {
  const storeUrl = `https://chromewebstore.google.com/detail/${cwsId}`;
  const res = await fetchWithRetry(storeUrl, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!res.ok) {
    return { store_url: storeUrl, updated_date: null, store_http_status: res.status };
  }
  const html = await res.text();
  // Look for "Updated" label followed closely by a Month Day, Year date string.
  const structuredMatch = html.match(/Updated[\s\S]{0,200}?([A-Z][a-z]+ \d{1,2}, 20\d\d)/);
  let isoDate = null;
  if (structuredMatch) {
    const parsed = Date.parse(`${structuredMatch[1]} UTC`);
    if (!Number.isNaN(parsed)) {
      isoDate = new Date(parsed).toISOString().slice(0, 10);
    }
  }
  return { store_url: storeUrl, updated_date: isoDate, store_http_status: res.status };
}

async function inspectCwsExtension(target) {
  const checkedAt = new Date().toISOString();
  const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${encodeURIComponent(PROD_VERSION)}&acceptformat=crx2,crx3&x=id%3D${target.cws_id}%26uc`;

  const [crxRes, storeMeta] = await Promise.all([
    fetchWithRetry(crxUrl, { redirect: 'follow', headers: { 'User-Agent': USER_AGENT } }),
    fetchStoreUpdatedDate(target.cws_id),
  ]);

  if (!crxRes.ok || crxRes.status === 204) {
    throw new Error(`CRX fetch failed for ${target.label} (${target.cws_id}): HTTP ${crxRes.status}`);
  }

  const crxBuf = Buffer.from(await crxRes.arrayBuffer());
  const zipBuf = crxToZipBuffer(crxBuf);
  const manifest = parseJsonWithBom(readFileFromZip(zipBuf, 'manifest.json'));
  const resolvedName = resolveLocalizedName(zipBuf, manifest, target.label);

  const permissions = uniqueSorted(manifest.permissions);
  const hostPermissions = uniqueSorted(manifest.host_permissions);
  const contentScriptMatches = uniqueSorted(
    Array.isArray(manifest.content_scripts)
      ? manifest.content_scripts.flatMap((cs) => (Array.isArray(cs.matches) ? cs.matches : []))
      : []
  );

  return {
    name: target.label,
    manifest_name: resolvedName,
    cws_id: target.cws_id,
    store_url: storeMeta.store_url,
    version: String(manifest.version || ''),
    updated_date: storeMeta.updated_date,
    manifest_version: manifest.manifest_version ?? null,
    permissions,
    host_permissions: hostPermissions,
    content_script_matches: contentScriptMatches,
    optional_permissions: uniqueSorted(manifest.optional_permissions),
    optional_host_permissions: uniqueSorted(manifest.optional_host_permissions),
    has_all_urls: detectBroadAllUrls(manifest),
    verification_method: 'cws_crx3_manifest_extract',
    checked_at_utc: checkedAt,
  };
}

function inspectLocalKeytuck(target) {
  const checkedAt = new Date().toISOString();
  let manifest;
  let method;
  let updatedDate;

  if (fs.existsSync(LOCAL_KEYTUCK_ZIP)) {
    const zipBuf = fs.readFileSync(LOCAL_KEYTUCK_ZIP);
    manifest = parseJsonWithBom(readFileFromZip(zipBuf, 'manifest.json'));
    method = 'local_release_zip_manifest';
    updatedDate = fs.statSync(LOCAL_KEYTUCK_ZIP).mtime.toISOString().slice(0, 10);
    // Keep a clean snapshot copy alongside the script so standalone repo runs can reproduce.
    fs.writeFileSync(KEYTUCK_MANIFEST_SNAPSHOT, `${JSON.stringify(manifest, null, 2)}\n`);
  } else if (fs.existsSync(KEYTUCK_MANIFEST_SNAPSHOT)) {
    manifest = parseJsonWithBom(fs.readFileSync(KEYTUCK_MANIFEST_SNAPSHOT));
    method = 'checked_in_manifest_snapshot';
    updatedDate = '2026-12-09';
  } else {
    throw new Error('Neither local Keytuck release ZIP nor manifest snapshot was found');
  }

  const permissions = uniqueSorted(manifest.permissions);
  const hostPermissions = uniqueSorted(manifest.host_permissions);
  const contentScriptMatches = uniqueSorted(
    Array.isArray(manifest.content_scripts)
      ? manifest.content_scripts.flatMap((cs) => (Array.isArray(cs.matches) ? cs.matches : []))
      : []
  );

  return {
    name: target.label,
    manifest_name: manifest.name || target.label,
    cws_id: target.cws_id,
    store_url: `https://chromewebstore.google.com/detail/${target.cws_id}`,
    store_listing_status: 'submitted_pending_review',
    version: String(manifest.version || ''),
    updated_date: updatedDate,
    manifest_version: manifest.manifest_version ?? null,
    permissions,
    host_permissions: hostPermissions,
    content_script_matches: contentScriptMatches,
    optional_permissions: uniqueSorted(manifest.optional_permissions),
    optional_host_permissions: uniqueSorted(manifest.optional_host_permissions),
    has_all_urls: detectBroadAllUrls(manifest),
    verification_method: method,
    checked_at_utc: checkedAt,
  };
}

function summarize(extensions) {
  const total = extensions.length;
  const mv3Count = extensions.filter((e) => e.manifest_version === 3).length;
  const broadSiteAccessCount = extensions.filter((e) => e.has_all_urls).length;
  const permissionCounts = extensions.map((e) => e.permissions.length).sort((a, b) => a - b);
  const medianPermissions =
    total % 2 === 1
      ? permissionCounts[(total - 1) / 2]
      : (permissionCounts[total / 2 - 1] + permissionCounts[total / 2]) / 2;

  return {
    total_extensions: total,
    cws_crx_verified_count: extensions.filter((e) => e.verification_method === 'cws_crx3_manifest_extract').length,
    mv3_count: mv3Count,
    has_all_urls_count: broadSiteAccessCount,
    without_all_urls_count: total - broadSiteAccessCount,
    min_permissions_count: permissionCounts[0] ?? 0,
    median_permissions_count: medianPermissions,
    max_permissions_count: permissionCounts[permissionCounts.length - 1] ?? 0,
  };
}

async function main() {
  const outIdx = process.argv.indexOf('--out');
  const outPath = outIdx >= 0 && process.argv[outIdx + 1] ? path.resolve(process.argv[outIdx + 1]) : DEFAULT_OUT;

  const extensions = [];
  for (const target of TARGET_EXTENSIONS) {
    if (target.source === 'local_keytuck') {
      extensions.push(inspectLocalKeytuck(target));
    } else {
      extensions.push(await inspectCwsExtension(target));
    }
  }

  const output = {
    schema_version: '1.0',
    generated_at_utc: new Date().toISOString(),
    chrome_prod_version: PROD_VERSION,
    all_urls_definition:
      'true when permissions, host_permissions, or content_scripts[].matches includes <all_urls>, *://*/*, http://*/*, or https://*/*',
    summary: summarize(extensions),
    extensions,
  };

  fs.writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify({ out: outPath, summary: output.summary }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
