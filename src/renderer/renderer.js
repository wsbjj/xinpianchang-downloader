const state = {
  candidates: [],
  selectedId: null,
  outputDir: '',
  canGoBack: false
};

const statusFormat = window.xpcStatusFormat || {
  formatDownloadMessage: (message) => String(message || '').trim()
};

const els = {
  backBtn: document.querySelector('#backBtn'),
  urlInput: document.querySelector('#urlInput'),
  goBtn: document.querySelector('#goBtn'),
  clearBtn: document.querySelector('#clearBtn'),
  outputDir: document.querySelector('#outputDir'),
  chooseDirBtn: document.querySelector('#chooseDirBtn'),
  candidateList: document.querySelector('#candidateList'),
  countBadge: document.querySelector('#countBadge'),
  statusBadge: document.querySelector('#statusBadge'),
  statusText: document.querySelector('#statusText'),
  progressBar: document.querySelector('#progressBar'),
  versionText: document.querySelector('#versionText')
};

function setStatus(text, badge = '空闲', percent = null) {
  els.statusText.textContent = text;
  els.statusBadge.textContent = badge;
  if (percent == null) {
    els.progressBar.removeAttribute('value');
  } else {
    els.progressBar.value = Math.max(0, Math.min(100, percent));
  }
}

function formatTime(value) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(value));
  } catch {
    return '';
  }
}

function shortenUrl(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function applyNavigationState(navigationState = {}) {
  if (typeof navigationState.url === 'string' && navigationState.url) {
    els.urlInput.value = navigationState.url;
  }
  state.canGoBack = Boolean(navigationState.canGoBack);
  els.backBtn.disabled = !state.canGoBack;
}

async function refreshNavigationState() {
  try {
    applyNavigationState(await window.xpc.getNavigationState());
  } catch {
    applyNavigationState({ canGoBack: false });
  }
}

async function refreshAppVersion() {
  try {
    const version = await window.xpc.getAppVersion();
    els.versionText.textContent = version ? `版本 v${version}` : '版本 --';
  } catch {
    els.versionText.textContent = '版本 --';
  }
}

function renderCandidates() {
  els.countBadge.textContent = String(state.candidates.length);
  els.candidateList.replaceChildren();

  if (!state.candidates.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = '播放视频后会出现在这里';
    els.candidateList.append(empty);
    return;
  }

  for (const candidate of state.candidates) {
    const item = document.createElement('article');
    item.className = `candidate${candidate.id === state.selectedId ? ' selected' : ''}`;
    item.tabIndex = 0;

    const title = document.createElement('div');
    title.className = 'candidate-title';
    title.textContent = candidate.fileName || `video.${candidate.kind}`;

    const meta = document.createElement('div');
    meta.className = 'candidate-meta';
    meta.textContent = `${candidate.kind.toUpperCase()} · ${formatTime(candidate.capturedAt)}`;

    const url = document.createElement('div');
    url.className = 'candidate-url';
    url.textContent = shortenUrl(candidate.url);

    const button = document.createElement('button');
    button.className = 'download-button';
    button.textContent = '下载';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      startDownload(candidate.id);
    });

    item.append(title, meta, url, button);
    item.addEventListener('click', () => {
      state.selectedId = candidate.id;
      renderCandidates();
    });
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        state.selectedId = candidate.id;
        startDownload(candidate.id);
      }
    });
    els.candidateList.append(item);
  }
}

async function refreshCandidates(candidates) {
  state.candidates = candidates || await window.xpc.listCandidates();
  if (state.selectedId && !state.candidates.some((candidate) => candidate.id === state.selectedId)) {
    state.selectedId = null;
  }
  renderCandidates();
}

async function startDownload(candidateId) {
  if (!state.outputDir) {
    setStatus('请选择保存目录', '需要目录', 0);
    return;
  }
  state.selectedId = candidateId;
  renderCandidates();
  setStatus('正在下载', '下载中', null);

  try {
    const result = await window.xpc.startDownload(candidateId, state.outputDir);
    if (result && result.ok === false) {
      setStatus(result.message || '下载失败', '失败', 0);
    }
  } catch (error) {
    setStatus(error.message || '下载失败', '失败', 0);
  }
}

els.goBtn.addEventListener('click', async () => {
  try {
    const url = await window.xpc.navigate(els.urlInput.value);
    els.urlInput.value = url;
    setStatus('页面已打开', '空闲', 0);
  } catch (error) {
    setStatus(error.message || '页面打开失败', '失败', 0);
  }
});

els.backBtn.addEventListener('click', async () => {
  if (!state.canGoBack) {
    return;
  }
  try {
    applyNavigationState(await window.xpc.goBack());
  } catch (error) {
    setStatus(error.message || '返回失败', '失败', 0);
  }
});

els.urlInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    els.goBtn.click();
  }
});

els.chooseDirBtn.addEventListener('click', async () => {
  const dir = await window.xpc.chooseOutputDir();
  if (dir) {
    state.outputDir = dir;
    els.outputDir.value = dir;
  }
});

els.clearBtn.addEventListener('click', async () => {
  state.selectedId = null;
  await window.xpc.clearCandidates();
  await refreshCandidates([]);
  setStatus('候选已清空', '空闲', 0);
});

window.xpc.onCandidatesUpdated(refreshCandidates);
window.xpc.onBrowserNavigated((url) => {
  els.urlInput.value = url;
  refreshNavigationState();
});
window.xpc.onNavigationStateChanged(applyNavigationState);
window.xpc.onDownloadProgress((event) => {
  if (typeof event.percent === 'number') {
    setStatus('正在下载', '下载中', event.percent);
    return;
  }
  if (event.message) {
    setStatus(statusFormat.formatDownloadMessage(event.message).slice(-180), '下载中', null);
  }
});
window.xpc.onDownloadDone((event) => {
  setStatus(event.outputPath, '完成', 100);
});
window.xpc.onDownloadError((event) => {
  setStatus(event.message || '下载失败', '失败', 0);
});

refreshCandidates();
refreshNavigationState();
refreshAppVersion();
