const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Transform, Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const HEADER_ALLOWLIST = new Set([
  'referer',
  'cookie',
  'user-agent',
  'origin',
  'accept',
  'accept-language',
  'range'
]);

const SESSION_FETCH_HEADER_ALLOWLIST = new Set([
  'accept',
  'accept-language',
  'range'
]);

function sanitizeFileName(name) {
  const sanitized = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return sanitized || 'video.mp4';
}

function normalizeHeaders(headers = {}, { includeRange = true, forceRangeFromStart = false } = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!value || !HEADER_ALLOWLIST.has(key.toLowerCase())) {
      continue;
    }
    if (key.toLowerCase() === 'range') {
      if (!includeRange) {
        continue;
      }
      normalized.Range = forceRangeFromStart ? 'bytes=0-' : String(value);
      continue;
    }
    normalized[key] = String(value);
  }
  return normalized;
}

function normalizeSessionFetchHeaders(headers = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers)) {
    const lowerKey = key.toLowerCase();
    if (!value || !SESSION_FETCH_HEADER_ALLOWLIST.has(lowerKey)) {
      continue;
    }
    if (lowerKey === 'range') {
      normalized.Range = 'bytes=0-';
      continue;
    }
    normalized[key] = String(value);
  }
  return normalized;
}

function getHeader(headers = {}, name) {
  const target = name.toLowerCase();
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === target);
  return found ? String(found[1]) : '';
}

function buildSessionFetchInit(headers = {}) {
  const init = {
    method: 'GET',
    redirect: 'follow',
    credentials: 'include',
    headers: normalizeSessionFetchHeaders(headers)
  };
  const referrer = getHeader(headers, 'Referer');
  if (referrer) {
    init.referrer = referrer;
  }
  return init;
}

function headersToFfmpegString(headers = {}) {
  return Object.entries(normalizeHeaders(headers, { includeRange: false }))
    .map(([key, value]) => `${key}: ${value}\r\n`)
    .join('');
}

function buildFfmpegArgs({ url, headers, outputPath }) {
  const args = ['-y'];
  const headerString = headersToFfmpegString(headers);
  if (headerString) {
    args.push('-headers', headerString);
  }
  args.push('-i', url, '-c', 'copy', outputPath);
  return args;
}

function getClient(url) {
  return url.startsWith('https:') ? https : http;
}

async function writeFetchResponse({ response, outputPath, onProgress }) {
  if (!response.ok) {
    throw new Error(`下载失败：HTTP ${response.status}`);
  }

  if (!response.body) {
    throw new Error('下载失败：响应内容为空');
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const total = Number(response.headers.get('content-length') || 0);
  let downloaded = 0;
  const progressStream = new Transform({
    transform(chunk, _encoding, callback) {
      downloaded += chunk.length;
      onProgress({
        downloaded,
        total,
        percent: total ? Math.round((downloaded / total) * 100) : null
      });
      callback(null, chunk);
    }
  });

  await pipeline(Readable.fromWeb(response.body), progressStream, fs.createWriteStream(outputPath));
  onProgress({ downloaded, total, percent: 100 });
  return outputPath;
}

async function downloadMp4WithSessionFetch({ url, headers = {}, outputPath, sessionFetch, onProgress = () => {} }) {
  const response = await sessionFetch(url, buildSessionFetchInit(headers));
  return writeFetchResponse({ response, outputPath, onProgress });
}

function isNetworkLayerFailure(error) {
  return /net::ERR_FAILED/i.test(error && error.message ? error.message : String(error));
}

function downloadMp4WithNode({ url, headers = {}, outputPath, onProgress = () => {} }) {
  return new Promise((resolve, reject) => {
    const request = getClient(url).get(url, {
      headers: normalizeHeaders(headers, {
        includeRange: true,
        forceRangeFromStart: Boolean(headers.Range || headers.range)
      })
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        const nextUrl = new URL(response.headers.location, url).toString();
        downloadMp4({ url: nextUrl, headers, outputPath, onProgress }).then(resolve, reject);
        return;
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        reject(new Error(`下载失败：HTTP ${response.statusCode}`));
        return;
      }

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      const file = fs.createWriteStream(outputPath);
      const total = Number(response.headers['content-length'] || 0);
      let downloaded = 0;

      response.on('data', (chunk) => {
        downloaded += chunk.length;
        onProgress({
          downloaded,
          total,
          percent: total ? Math.round((downloaded / total) * 100) : null
        });
      });

      response.pipe(file);
      file.on('finish', () => {
        file.close(() => {
          onProgress({ downloaded, total, percent: 100 });
          resolve(outputPath);
        });
      });
      file.on('error', reject);
    });

    request.on('error', reject);
  });
}

async function downloadMp4({ url, headers = {}, outputPath, onProgress = () => {}, sessionFetch = null }) {
  if (sessionFetch) {
    try {
      return await downloadMp4WithSessionFetch({ url, headers, outputPath, sessionFetch, onProgress });
    } catch (error) {
      if (!isNetworkLayerFailure(error)) {
        throw error;
      }
      onProgress({ message: '浏览器网络请求失败，正在尝试备用下载通道...' });
    }
  }

  return downloadMp4WithNode({ url, headers, outputPath, onProgress });
}

function downloadM3u8({ url, headers = {}, outputPath, ffmpegPath = 'ffmpeg', onProgress = () => {} }) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const child = spawn(ffmpegPath, buildFfmpegArgs({ url, headers, outputPath }), {
      windowsHide: true
    });

    child.stderr.on('data', (chunk) => {
      onProgress({ message: chunk.toString('utf8').trim() });
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        onProgress({ percent: 100 });
        resolve(outputPath);
        return;
      }
      reject(new Error(`ffmpeg 下载失败，退出码 ${code}`));
    });
  });
}

async function downloadCandidate({ candidate, outputDir, onProgress }) {
  const ext = candidate.kind === 'm3u8' ? '.mp4' : '.mp4';
  const baseName = sanitizeFileName(candidate.fileName || `video${ext}`).replace(/\.(m3u8|mp4)$/i, '');
  const outputPath = path.join(outputDir, `${baseName}${ext}`);

  if (candidate.kind === 'm3u8') {
    return downloadM3u8({
      url: candidate.url,
      headers: candidate.headers,
      outputPath,
      onProgress
    });
  }

  return downloadMp4({
    url: candidate.url,
    headers: candidate.headers,
    outputPath,
    onProgress,
    sessionFetch: candidate.sessionFetch
  });
}

module.exports = {
  buildFfmpegArgs,
  downloadCandidate,
  downloadM3u8,
  downloadMp4,
  sanitizeFileName
};
