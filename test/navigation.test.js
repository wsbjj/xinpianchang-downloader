const assert = require('node:assert/strict');
const test = require('node:test');

const {
  HOME_URL,
  getPopupNavigationTarget,
  normalizeUrl
} = require('../src/main/navigation');

test('normalizes page addresses for the embedded browser', () => {
  assert.equal(normalizeUrl(''), HOME_URL);
  assert.equal(normalizeUrl('   '), HOME_URL);
  assert.equal(normalizeUrl('https://www.xinpianchang.com/u/test'), 'https://www.xinpianchang.com/u/test');
  assert.equal(normalizeUrl('www.xinpianchang.com/u/test'), 'https://www.xinpianchang.com/u/test');
});

test('accepts http and https popup targets for embedded navigation', () => {
  assert.equal(
    getPopupNavigationTarget('https://www.xinpianchang.com/a-test'),
    'https://www.xinpianchang.com/a-test'
  );
  assert.equal(
    getPopupNavigationTarget('http://www.xinpianchang.com/a-test'),
    'http://www.xinpianchang.com/a-test'
  );
  assert.equal(
    getPopupNavigationTarget('/a-test'),
    'https://www.xinpianchang.com/a-test'
  );
});

test('rejects non-page popup targets', () => {
  assert.equal(getPopupNavigationTarget(''), null);
  assert.equal(getPopupNavigationTarget('about:blank'), null);
  assert.equal(getPopupNavigationTarget('javascript:alert(1)'), null);
  assert.equal(getPopupNavigationTarget('mailto:test@example.com'), null);
  assert.equal(getPopupNavigationTarget('file:///C:/temp/video.html'), null);
});
