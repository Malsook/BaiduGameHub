# BaiduGameHub · H5 小游戏试玩展厅

用同一份 H5 参赛 ZIP 上架、试玩和检查屏幕适配。展厅在游戏包外提供多尺寸预览，不改写包内文件。支持手机划卡、电脑鼠标拖拽和键盘方向键。

## 本地启动

需要 Python 3.10+ 和 Node.js 18+，无需安装 npm 依赖。上架 ZIP 使用 PowerShell 7。

```powershell
git clone https://github.com/Malsook/BaiduGameHub.git
cd BaiduGameHub
python tools/init-hub.py
python tools/local-hub.py --open
```

首次初始化时按提示设置自己的访问密钥。打开 [本地展厅](http://127.0.0.1:18765/) 后输入该密钥。新展厅默认为空，按下文上架自己的游戏即可。再次初始化会保留已有的前端、密钥和游戏清单。

Windows 下后续可双击 `启动本地展厅.cmd`。停止服务请运行 `python tools/local-hub.py --stop`。

## 测试游戏画面

选择游戏开始试玩，在试玩台切换预检尺寸。每档都可以横竖屏切换，尺寸单位为 CSS 像素。

| 竖屏 | 横屏 |
| --- | --- |
| 320 × 568 | 568 × 320 |
| 360 × 780 | 780 × 360 |
| 375 × 812 | 812 × 375 |
| 414 × 896 | 896 × 414 |

另有常见手机和平板尺寸。调整浏览器窗口只会等比缩放预览，不会修改选定的游戏视口。游戏包包含受支持的自查报告与首屏图时，可以对照首屏。预览不代替官方自查和真机测试。

## 目录说明

- `site/`：直接部署到 Linux Nginx 根目录的纯静态站点（零后端、零数据库）
  - `site/index.html`、`app.css`、`app.js`：展厅页面、样式和生成的脚本
  - `site/games.json`：作品清单（由发布脚本自动维护）
  - `site/games/<game-id>/`：各游戏独立目录（由参赛 `.zip` 原样解压 + `cover.png` 宣传图）
- `tools/preparation/gallery.js` 和 `tools/preview/`：大厅源码及试玩台。修改后用 `node tools/preparation/install-host.cjs --build` 重建，**会覆盖** `site/app.js`，请先备份手动改动。
- `tools/publish-zip.ps1`：上架新游戏或更新已有游戏
- `tools/sync-hub.ps1`：全量/增量同步到 Linux 服务器
- `deploy/nginx-game-hub.example.conf`：本机配置模板

## 上架自己的游戏

准备根目录有 `index.html` 的可信离线 ZIP 和封面图。将示例文件名替换为实际路径，在仓库根目录运行：

```powershell
.\tools\publish-zip.ps1 `
  -Id "hex-pipe-puzzle" `
  -Name "六边形接水管" `
  -Zip ".\hex-pipe-puzzle-baidu.zip" `
  -Cover ".\cover.png" `
  -Desc "拖拽交换六边形管道，五章 40 关混色引流、锁钥机关与彩条滤水闸。" `
  -Tags "益智解谜,混色机关,5章40关"
```

默认只发布到本机。刷新展厅即可查看。使用相同的 `-Id` 更新会将旧版本备份到 `.local-history/`。

## 可选的 Linux 部署

复制 `deploy/hub.config.example.json` 为 `deploy/hub.config.json`，填写自己的 SSH 和站点配置。先在服务器配置 HTTPS 和访问控制，再运行 `.\tools\sync-hub.ps1` 全量同步。后续上架可加 `-Push` 增量推送。同步脚本只上传站点内容，不负责安装 Nginx 或配置访问控制。

**请勿提交** 本机生成的 `deploy/nginx-game-hub.conf`，其中的值可直接用于访问展厅。实际部署配置、游戏包、游戏清单和备份也不随仓库分发。
