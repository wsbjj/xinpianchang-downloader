const path = require('node:path');
const { app, BrowserView, BrowserWindow, dialog, ipcMain, session } = require('electron');

const { createCaptureStore } = require('./capture-store');
const { downloadCandidate, sanitizeFileName } = require('./downloader');

const CONTROL_WIDTH = 420;
const HOME_URL = 'https://www.xinpianchang.com/';
const captureStore = createCaptureStore();
const isSmokeTest = process.argv.includes('--smoke-test');

let mainWindow;
let browserView;
let browserSession;

function normalizeUrl(input) {
  const value = String(input || '').trim();
  if (!value) {
    return HOME_URL;
  }
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return `https://${value}`;
}

function toRendererCandidate(candidate) {
  return {
    id: candidate.id,
    url: candidate.url,
    kind: candidate.kind,
    fileName: sanitizeFileName(candidate.fileName),
    capturedAt: candidate.capturedAt,
    safeHeaders: candidate.safeHeaders
  };
}

function sendCandidates() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send('capture:updated', captureStore.list().map(toRendererCandidate));
}

function layoutBrowserView() {
  if (!mainWindow || !browserView) {
    return;
  }
  const [width, height] = mainWindow.getContentSize();
  browserView.setBounds({
    x: CONTROL_WIDTH,
    y: 0,
    width: Math.max(0, width - CONTROL_WIDTH),
    height
  });
}

function attachCaptureListeners() {
  const filter = { urls: ['<all_urls>'] };

  browserSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    if (details.method === 'GET') {
      captureStore.rememberRequestHeaders({
        url: details.url,
        requestHeaders: details.requestHeaders
      });
      const candidate = captureStore.addRequest({
        url: details.url,
        method: details.method,
        resourceType: details.resourceType,
        requestHeaders: details.requestHeaders
      });
      if (candidate) {
        sendCandidates();
      }
    }
    callback({ requestHeaders: details.requestHeaders });
  });

  browserSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    if (details.method === 'GET') {
      const candidate = captureStore.addRequest({
        url: details.url,
        method: details.method,
        resourceType: details.resourceType,
        responseHeaders: details.responseHeaders
      });
      if (candidate) {
        sendCandidates();
      }
    }
    callback({ responseHeaders: details.responseHeaders });
  });
}

function getUserFacingDownloadError(error) {
  const message = error && error.message ? error.message : String(error);
  if (/net::ERR_FAILED/i.test(message)) {
    return '下载失败：浏览器网络请求被拒绝。请刷新页面并重新播放后再下载；如果仍失败，请清空候选后重新捕获。';
  }
  if (/HTTP\s*403/i.test(message)) {
    return '下载失败：HTTP 403。请求可能已过期或请求头不足，请刷新页面并重新播放后再下载。';
  }
  return message;
}

async function enrichCandidateHeaders(candidate) {
  const enriched = {
    ...candidate,
    headers: {
      ...candidate.headers
    }
  };

  if (!enriched.headers['User-Agent'] && browserView && !browserView.webContents.isDestroyed()) {
    enriched.headers['User-Agent'] = browserView.webContents.getUserAgent();
  }

  if (!enriched.headers.Referer && browserView && !browserView.webContents.isDestroyed()) {
    enriched.headers.Referer = browserView.webContents.getURL();
  }

  if (!enriched.headers.Cookie && browserSession) {
    const cookies = await browserSession.cookies.get({ url: candidate.url }).catch(() => []);
    if (cookies.length) {
      enriched.headers.Cookie = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
    }
  }

  return enriched;
}

function registerIpcHandlers() {
  ipcMain.handle('browser:navigate', async (_event, url) => {
    const target = normalizeUrl(url);
    await browserView.webContents.loadURL(target);
    return target;
  });

  ipcMain.handle('browser:current-url', () => {
    if (!browserView || browserView.webContents.isDestroyed()) {
      return '';
    }
    return browserView.webContents.getURL();
  });

  ipcMain.handle('capture:list', () => captureStore.list().map(toRendererCandidate));

  ipcMain.handle('capture:clear', () => {
    captureStore.clear();
    sendCandidates();
    return [];
  });

  ipcMain.handle('dialog:chooseOutputDir', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle('download:start', async (_event, { candidateId, outputDir }) => {
    const candidate = captureStore.get(candidateId);
    if (!candidate) {
      return { ok: false, message: '没有找到这个候选视频，请重新播放后再试。' };
    }
    if (!outputDir) {
      return { ok: false, message: '请选择保存目录。' };
    }

    const downloadId = `${candidate.id}-${Date.now()}`;
    const hydratedCandidate = await enrichCandidateHeaders(candidate);
    hydratedCandidate.sessionFetch = (url, init) => browserSession.fetch(url, init);

    try {
      const outputPath = await downloadCandidate({
        candidate: hydratedCandidate,
        outputDir,
        onProgress: (progress) => {
          mainWindow.webContents.send('download:progress', {
            downloadId,
            candidateId,
            ...progress
          });
        }
      });
      mainWindow.webContents.send('download:done', {
        downloadId,
        candidateId,
        outputPath
      });
      return { ok: true, downloadId, outputPath };
    } catch (error) {
      const message = getUserFacingDownloadError(error);
      mainWindow.webContents.send('download:error', {
        downloadId,
        candidateId,
        message
      });
      return { ok: false, downloadId, candidateId, message };
    }
  });
}

function createWindow() {
  browserSession = session.fromPartition(isSmokeTest ? `xinpianchang-smoke-${Date.now()}` : 'persist:xinpianchang-login');
  attachCaptureListeners();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    title: '新片场下载工具',
    backgroundColor: '#f5f2ea',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  browserView = new BrowserView({
    webPreferences: {
      session: browserSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setBrowserView(browserView);
  layoutBrowserView();
  mainWindow.on('resize', layoutBrowserView);
  mainWindow.on('maximize', layoutBrowserView);
  mainWindow.on('unmaximize', layoutBrowserView);

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  browserView.webContents.loadURL(isSmokeTest ? 'about:blank' : HOME_URL);
  browserView.webContents.on('did-navigate', (_event, url) => {
    mainWindow.webContents.send('browser:navigated', url);
  });
  browserView.webContents.on('did-navigate-in-page', (_event, url) => {
    mainWindow.webContents.send('browser:navigated', url);
  });

  if (isSmokeTest) {
    const timer = setTimeout(() => app.exit(2), 8000);
    mainWindow.webContents.once('did-finish-load', () => {
      clearTimeout(timer);
      setTimeout(() => app.exit(0), 150);
    });
  }
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
