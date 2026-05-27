const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { mkdtemp, readFile, rm } = require('node:fs/promises');

const {
  buildFfmpegArgs,
  downloadMp4,
  sanitizeFileName
} = require('../src/main/downloader');

test('builds ffmpeg args with request headers for m3u8 downloads', () => {
  const args = buildFfmpegArgs({
    url: 'https://cdn.example.com/index.m3u8',
    headers: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Cookie: 'session=secret',
      'User-Agent': 'UnitTest'
    },
    outputPath: 'C:\\Videos\\clip.mp4'
  });

  assert.deepEqual(args.slice(0, 2), ['-y', '-headers']);
  assert.match(args[2], /Referer: https:\/\/www\.xinpianchang\.com\/a-test\r\n/);
  assert.match(args[2], /Cookie: session=secret\r\n/);
  assert.deepEqual(args.slice(-5), ['-i', 'https://cdn.example.com/index.m3u8', '-c', 'copy', 'C:\\Videos\\clip.mp4']);
  assert.equal(args.at(-1), 'C:\\Videos\\clip.mp4');
});

test('does not pass range headers to m3u8 ffmpeg downloads', () => {
  const args = buildFfmpegArgs({
    url: 'https://cdn.example.com/index.m3u8',
    headers: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Range: 'bytes=0-'
    },
    outputPath: 'C:\\Videos\\clip.mp4'
  });

  assert.doesNotMatch(args[2], /Range:/);
});

test('sanitizes filenames for Windows paths', () => {
  assert.equal(sanitizeFileName('a:b*更好?.mp4'), 'a_b_更好_.mp4');
  assert.equal(sanitizeFileName('   '), 'video.mp4');
});

test('downloads mp4 with headers and reports progress', async () => {
  const seenHeaders = {};
  const body = Buffer.from('video-bytes');
  const server = http.createServer((req, res) => {
    seenHeaders.referer = req.headers.referer;
    seenHeaders.cookie = req.headers.cookie;
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': body.length
    });
    res.end(body);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xpc-download-test-'));
  const outputPath = path.join(tempDir, 'out.mp4');
  const progress = [];

  try {
    await downloadMp4({
      url: `http://127.0.0.1:${address.port}/video.mp4`,
      headers: {
        Referer: 'https://www.xinpianchang.com/a-test',
        Cookie: 'session=secret'
      },
      outputPath,
      onProgress: (event) => progress.push(event)
    });

    assert.equal(await readFile(outputPath, 'utf8'), 'video-bytes');
    assert.equal(seenHeaders.referer, 'https://www.xinpianchang.com/a-test');
    assert.equal(seenHeaders.cookie, 'session=secret');
    assert.equal(progress.at(-1).percent, 100);
  } finally {
    server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('downloads mp4 through injected session fetch when available', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xpc-session-fetch-test-'));
  const outputPath = path.join(tempDir, 'out.mp4');
  const seen = {};

  try {
    await downloadMp4({
      url: 'https://cdn.example.com/video.mp4',
      headers: {
        Referer: 'https://www.xinpianchang.com/a-test',
        Cookie: 'session=secret',
        Range: 'bytes=100-',
        Accept: '*/*'
      },
      outputPath,
      sessionFetch: async (url, init) => {
        seen.url = url;
        seen.credentials = init.credentials;
        seen.referrer = init.referrer;
        seen.headers = init.headers;
        return new Response('session-video', {
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': '13'
          }
        });
      }
    });

    assert.equal(seen.url, 'https://cdn.example.com/video.mp4');
    assert.equal(seen.credentials, 'include');
    assert.equal(seen.referrer, 'https://www.xinpianchang.com/a-test');
    assert.equal(seen.headers.Cookie, undefined);
    assert.equal(seen.headers.Origin, undefined);
    assert.equal(seen.headers['User-Agent'], undefined);
    assert.equal(seen.headers.Range, 'bytes=0-');
    assert.equal(seen.headers.Accept, '*/*');
    assert.equal(await readFile(outputPath, 'utf8'), 'session-video');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('session fetch does not receive protected browser-managed headers', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xpc-session-protected-test-'));
  const outputPath = path.join(tempDir, 'out.mp4');

  try {
    await downloadMp4({
      url: 'https://cdn.example.com/video.mp4',
      headers: {
        Referer: 'https://www.xinpianchang.com/a-test',
        Cookie: 'session=secret',
        Origin: 'https://www.xinpianchang.com',
        'User-Agent': 'UnitTest',
        Accept: '*/*'
      },
      outputPath,
      sessionFetch: async (_url, init) => {
        for (const name of ['Cookie', 'Origin', 'User-Agent']) {
          if (Object.hasOwn(init.headers, name)) {
            throw new Error(`net::ERR_FAILED: protected header ${name}`);
          }
        }
        return new Response('session-video', {
          status: 200,
          headers: { 'Content-Length': '13' }
        });
      }
    });

    assert.equal(await readFile(outputPath, 'utf8'), 'session-video');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('falls back to node download when session fetch fails at network layer', async () => {
  const seenHeaders = {};
  const body = Buffer.from('fallback-video');
  const server = http.createServer((req, res) => {
    seenHeaders.cookie = req.headers.cookie;
    seenHeaders.referer = req.headers.referer;
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': body.length
    });
    res.end(body);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xpc-session-fallback-test-'));
  const outputPath = path.join(tempDir, 'out.mp4');
  let sessionFetchCalled = false;

  try {
    await downloadMp4({
      url: `http://127.0.0.1:${address.port}/video.mp4`,
      headers: {
        Cookie: 'session=secret',
        Referer: 'https://www.xinpianchang.com/a-test'
      },
      outputPath,
      sessionFetch: async () => {
        sessionFetchCalled = true;
        throw new Error('net::ERR_FAILED');
      }
    });

    assert.equal(sessionFetchCalled, true);
    assert.equal(seenHeaders.cookie, 'session=secret');
    assert.equal(seenHeaders.referer, 'https://www.xinpianchang.com/a-test');
    assert.equal(await readFile(outputPath, 'utf8'), 'fallback-video');
  } finally {
    server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});
