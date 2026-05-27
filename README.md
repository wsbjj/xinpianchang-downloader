# 新片场下载工具

一个本地 Electron 桌面工具，用于下载你自己有权访问的新片场视频。工具通过内置浏览器复用登录会话，只捕获已经正常播放的视频请求。

> 使用前请确认你拥有对应视频的访问和下载权限。本工具不破解签名、不绕过付费或权限限制，也不处理 DRM 加密视频。

## 功能特性

- 内置浏览器登录新片场并打开视频页。
- 自动捕获 `.mp4`、`.m3u8` 等候选视频请求。
- 支持选择本地保存目录。
- `.mp4` 优先使用 Electron 登录会话下载，失败时自动尝试备用下载通道。
- `.m3u8` 使用本机 `ffmpeg` 合并为 `.mp4`。
- Cookie 仅用于本地请求，不在界面明文展示，也不写入项目文件。

## 使用边界

- 仅用于下载你自己账号有权限访问、能在工具内正常播放的视频。
- 不破解签名，不绕过付费、登录、会员、权限或地区限制。
- 不处理 DRM 加密视频。
- 视频链接可能有时效，下载失败时请刷新页面、重新播放并重新捕获候选。

## 环境要求

- Windows 10/11。
- 开发环境需要 Node.js 22+ 和 npm。
- 下载 `.m3u8` 需要系统可执行 `ffmpeg`。

检查 `ffmpeg` 是否可用：

```powershell
ffmpeg -version
```

## 本地开发

安装依赖：

```powershell
npm install
```

启动应用：

```powershell
npm start
```

打开后按以下流程使用：

1. 在右侧内置浏览器登录新片场。
2. 打开有权限访问的视频页面。
3. 播放视频，等待左侧候选列表出现。
4. 选择保存目录。
5. 点击候选项右侧的「下载」。

如果下载失败，先点击「清空候选」，刷新视频页，重新播放后再下载最新候选。

## 验证命令

```powershell
npm test
npm run smoke
npm audit --audit-level=high
```

## 打包

生成当前平台安装包或应用目录：

```powershell
npm run pack
npm run dist
```

在 Windows 上生成安装包：

```powershell
npm run dist:win
```

产物会输出到 `release/`，该目录不会提交到 Git。

macOS 包需要在 macOS 环境构建：

```bash
npm install
npm run dist:mac
```

当前配置为本地未签名构建，适合自用或内部分发。如果要公开分发，需要 Apple Developer ID 签名和 notarization。

生成 Linux 包：

```bash
npm run dist:linux
```

Linux 构建会生成 `.AppImage` 和 `.deb`。

## GitHub Release

仓库内置 GitHub Actions workflow，会在推送 `v*` tag 时自动构建三平台安装包并发布到 GitHub Releases：

- Windows：`.exe`
- macOS：`.dmg`、`.zip`
- Linux：`.AppImage`、`.deb`

发布新版本：

```powershell
git tag v0.1.0
git push origin v0.1.0
```

也可以在 GitHub 的 Actions 页面手动运行 `Build Release`，输入要发布的 tag。

## 项目脚本

| 命令 | 说明 |
| --- | --- |
| `npm start` | 启动开发版应用 |
| `npm test` | 运行单元测试 |
| `npm run smoke` | 运行 Electron 启动烟测 |
| `npm run pack` | 生成未打包应用目录 |
| `npm run dist` | 按当前平台打包 |
| `npm run dist:win` | 生成 Windows 安装包 |
| `npm run dist:mac` | 生成 macOS `dmg` / `zip`，需要在 macOS 上运行 |
| `npm run dist:linux` | 生成 Linux `AppImage` / `deb`，需要在 Linux 上运行 |

## 常见问题

### 候选列表没有出现

确认视频已经在右侧浏览器里开始播放。部分页面会延迟加载真实视频请求，可以拖动进度条或刷新后重试。

### 下载失败：HTTP 403

通常是链接过期或请求头失效。清空候选，刷新页面，重新播放视频并下载最新捕获的候选。

### 下载失败：net::ERR_FAILED

工具会自动尝试备用下载通道。如果仍失败，请清空候选后重新捕获；也可以确认系统网络、代理和登录状态是否正常。

### `.m3u8` 下载失败

确认 `ffmpeg` 已安装并在系统 PATH 中。终端运行 `ffmpeg -version` 应能正常输出版本。

### macOS 提示无法验证开发者

未签名包会触发 Gatekeeper。自用时可右键应用选择「打开」。公开分发请使用 Developer ID 签名和 notarization。

## 提交范围

仓库只提交源码、测试、配置和文档：

- `src/`
- `test/`
- `README.md`
- `package.json`
- `package-lock.json`
- `.gitignore`
- `.github/workflows/release.yml`

以下内容不会提交：

- `node_modules/`
- `release/`
- `视频保存/`
