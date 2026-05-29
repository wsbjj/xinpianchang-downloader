const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

function readProjectFile(filePath) {
  return fs.readFileSync(path.join(root, filePath), 'utf8');
}

test('renderer exposes a back button wired to browser history IPC', () => {
  const html = readProjectFile('src/renderer/index.html');
  const preload = readProjectFile('src/preload.js');
  const renderer = readProjectFile('src/renderer/renderer.js');
  const main = readProjectFile('src/main/main.js');

  assert.match(html, /id="clearBtn"[\s\S]*id="backBtn"/);
  assert.doesNotMatch(html, /<div class="row">\s*<button id="backBtn"/);
  assert.match(preload, /goBack:/);
  assert.match(preload, /getNavigationState:/);
  assert.match(preload, /onNavigationStateChanged:/);
  assert.match(renderer, /backBtn/);
  assert.match(main, /browser:back/);
  assert.match(main, /browser:navigation-state/);
});

test('renderer exposes app version in the left panel footer', () => {
  const html = readProjectFile('src/renderer/index.html');
  const preload = readProjectFile('src/preload.js');
  const renderer = readProjectFile('src/renderer/renderer.js');
  const main = readProjectFile('src/main/main.js');

  assert.match(html, /id="versionText"/);
  assert.match(preload, /getAppVersion:/);
  assert.match(renderer, /versionText/);
  assert.match(main, /app:version/);
});
