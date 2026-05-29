const crypto = require('node:crypto');

const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'proxy-authorization',
  'x-csrf-token',
  'x-xsrf-token'
]);

const CAPTURED_HEADERS = [
  'Referer',
  'Cookie',
  'User-Agent',
  'Range',
  'Origin',
  'Accept',
  'Accept-Language'
];

function headerValueToString(value) {
  if (Array.isArray(value)) {
    return value.join('; ');
  }
  if (value == null) {
    return '';
  }
  return String(value);
}

function findHeader(headers = {}, name) {
  const target = name.toLowerCase();
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === target);
  return found ? headerValueToString(found[1]) : '';
}

function redactHeaders(headers = {}) {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => {
    if (SENSITIVE_HEADERS.has(key.toLowerCase())) {
      return [key, '[redacted]'];
    }
    return [key, value];
  }));
}

function pickDownloadHeaders(headers = {}) {
  return Object.fromEntries(CAPTURED_HEADERS.map((name) => [name, findHeader(headers, name)]));
}

function mergeHeaders(current = {}, incoming = {}) {
  const merged = { ...current };
  for (const [key, value] of Object.entries(incoming)) {
    if (value && !merged[key]) {
      merged[key] = value;
    }
  }
  return merged;
}

function getMediaKind(details = {}) {
  const rawUrl = String(details.url || '').toLowerCase();
  const contentType = findHeader(details.responseHeaders, 'content-type').toLowerCase();
  const contentRange = findHeader(details.responseHeaders, 'content-range');
  const range = findHeader(details.requestHeaders, 'range');
  const resourceType = String(details.resourceType || '').toLowerCase();
  const isRangePlayback = Boolean(range || contentRange);

  if (
    /\.(m3u8|mpd)(?:[?#]|$)/i.test(rawUrl) ||
    contentType.includes('mpegurl') ||
    contentType.includes('x-mpegurl') ||
    contentType.includes('dash+xml')
  ) {
    return 'm3u8';
  }
  if (/\.(mp4|m4v|mov|webm|flv|f4v)(?:[?#]|$)/i.test(rawUrl) || contentType.includes('video/')) {
    return 'mp4';
  }
  if (
    (contentType.includes('application/octet-stream') || contentType.includes('binary/octet-stream')) &&
    (resourceType === 'media' || isRangePlayback)
  ) {
    return 'mp4';
  }
  return null;
}

function getFileNameFromUrl(url, kind) {
  try {
    const parsed = new URL(url);
    const lastPart = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) || '');
    return lastPart || `video.${kind === 'm3u8' ? 'mp4' : kind || 'mp4'}`;
  } catch {
    return `video.${kind === 'm3u8' ? 'mp4' : kind || 'mp4'}`;
  }
}

function createId(url) {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
}

function createCaptureStore({ limit = 50 } = {}) {
  const items = new Map();
  const requestHeaderCache = new Map();

  function rememberRequestHeaders(details = {}) {
    if (!details.url) {
      return;
    }
    const headers = pickDownloadHeaders(details.requestHeaders || {});
    requestHeaderCache.set(details.url, headers);
  }

  function addRequest(details = {}) {
    if (!details.url) {
      return null;
    }

    const requestHeaders = mergeHeaders(
      requestHeaderCache.get(details.url) || {},
      pickDownloadHeaders(details.requestHeaders || {})
    );
    const kind = getMediaKind({
      ...details,
      requestHeaders
    });
    if (!kind) {
      return null;
    }

    const id = createId(details.url);
    if (items.has(id)) {
      const existing = items.get(id);
      existing.headers = mergeHeaders(existing.headers, requestHeaders);
      existing.safeHeaders = redactHeaders(existing.headers);
      return existing;
    }

    const candidate = {
      id,
      url: details.url,
      kind,
      method: details.method || 'GET',
      fileName: getFileNameFromUrl(details.url, kind),
      capturedAt: new Date().toISOString(),
      headers: requestHeaders
    };
    candidate.safeHeaders = redactHeaders(candidate.headers);

    items.set(id, candidate);
    while (items.size > limit) {
      items.delete(items.keys().next().value);
    }
    return candidate;
  }

  function list() {
    return Array.from(items.values()).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  function get(id) {
    return items.get(id) || null;
  }

  function clear() {
    items.clear();
  }

  return { addRequest, rememberRequestHeaders, list, get, clear };
}

module.exports = {
  createCaptureStore,
  getMediaKind,
  redactHeaders
};
