const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createCaptureStore,
  getMediaKind,
  redactHeaders
} = require('../src/main/capture-store');

test('detects media kind from URL extension and content type', () => {
  assert.equal(getMediaKind({ url: 'https://cdn.example.com/a/video.MP4?token=1' }), 'mp4');
  assert.equal(getMediaKind({ url: 'https://cdn.example.com/live/index.m3u8' }), 'm3u8');
  assert.equal(getMediaKind({ url: 'https://cdn.example.com/live/manifest.mpd' }), 'm3u8');
  assert.equal(getMediaKind({
    url: 'https://cdn.example.com/playback?id=1',
    responseHeaders: { 'content-type': ['application/vnd.apple.mpegurl'] }
  }), 'm3u8');
  assert.equal(getMediaKind({
    url: 'https://cdn.example.com/playback?id=2',
    resourceType: 'xhr',
    responseHeaders: { 'content-type': ['video/webm'] }
  }), 'mp4');
  assert.equal(getMediaKind({ url: 'https://cdn.example.com/image.jpg' }), null);
});

test('capture store deduplicates media requests and keeps safe metadata', () => {
  const store = createCaptureStore();
  const first = store.addRequest({
    url: 'https://cdn.example.com/path/movie.mp4?token=abc',
    method: 'GET',
    requestHeaders: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Cookie: 'session=secret',
      'User-Agent': 'UnitTest'
    }
  });
  const second = store.addRequest({
    url: 'https://cdn.example.com/path/movie.mp4?token=abc',
    method: 'GET',
    requestHeaders: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Cookie: 'session=secret',
      'User-Agent': 'UnitTest'
    }
  });

  assert.equal(first.id, second.id);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].kind, 'mp4');
  assert.equal(store.list()[0].safeHeaders.Cookie, '[redacted]');
});

test('response-detected media candidates inherit cached request headers', () => {
  const store = createCaptureStore();
  store.rememberRequestHeaders({
    url: 'https://cdn.example.com/api/playback?id=1',
    requestHeaders: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Cookie: 'session=secret',
      'User-Agent': 'UnitTest',
      Range: 'bytes=0-',
      Origin: 'https://www.xinpianchang.com',
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9'
    }
  });

  const candidate = store.addRequest({
    url: 'https://cdn.example.com/api/playback?id=1',
    method: 'GET',
    responseHeaders: {
      'content-type': ['video/mp4']
    }
  });

  assert.equal(candidate.kind, 'mp4');
  assert.equal(candidate.headers.Cookie, 'session=secret');
  assert.equal(candidate.headers.Range, 'bytes=0-');
  assert.equal(candidate.headers.Origin, 'https://www.xinpianchang.com');
  assert.equal(candidate.safeHeaders.Cookie, '[redacted]');
});

test('range-based octet-stream playback responses become media candidates', () => {
  const store = createCaptureStore();
  store.rememberRequestHeaders({
    url: 'https://cdn.example.com/playback?id=range',
    requestHeaders: {
      Referer: 'https://www.xinpianchang.com/a-test',
      Range: 'bytes=0-',
      'User-Agent': 'UnitTest'
    }
  });

  const candidate = store.addRequest({
    url: 'https://cdn.example.com/playback?id=range',
    method: 'GET',
    resourceType: 'xhr',
    responseHeaders: {
      'content-type': ['application/octet-stream'],
      'accept-ranges': ['bytes']
    }
  });

  assert.equal(candidate.kind, 'mp4');
  assert.equal(candidate.headers.Range, 'bytes=0-');
  assert.equal(candidate.headers.Referer, 'https://www.xinpianchang.com/a-test');
});

test('existing candidates merge newly discovered request headers', () => {
  const store = createCaptureStore();
  const first = store.addRequest({
    url: 'https://cdn.example.com/movie.mp4',
    method: 'GET',
    responseHeaders: {
      'content-type': ['video/mp4']
    }
  });
  const second = store.addRequest({
    url: 'https://cdn.example.com/movie.mp4',
    method: 'GET',
    requestHeaders: {
      Cookie: 'session=secret',
      Referer: 'https://www.xinpianchang.com/a-test'
    }
  });

  assert.equal(first.id, second.id);
  assert.equal(store.get(first.id).headers.Cookie, 'session=secret');
  assert.equal(store.get(first.id).headers.Referer, 'https://www.xinpianchang.com/a-test');
});

test('redacts sensitive headers without changing normal headers', () => {
  assert.deepEqual(redactHeaders({
    Cookie: 'session=secret',
    Authorization: 'Bearer secret',
    Referer: 'https://www.xinpianchang.com/a-test',
    'User-Agent': 'UnitTest'
  }), {
    Cookie: '[redacted]',
    Authorization: '[redacted]',
    Referer: 'https://www.xinpianchang.com/a-test',
    'User-Agent': 'UnitTest'
  });
});
