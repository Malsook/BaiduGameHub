<#
.SYNOPSIS
  将 H5 游戏 ZIP 发布到本机 Switch 展厅。默认只更新本机，保留上一版。

.EXAMPLE
  .\tools\publish-zip.ps1 `
    -Id "hex-pipe-puzzle" `
    -Name "六边形接水管" `
    -Zip ".\hex-pipe-puzzle-baidu.zip" `
    -Desc "拖拽交换六边形管道，五章 40 关混色引流、锁钥机关与彩条滤水闸。" `
    -Tags "益智解谜,混色机关,5章40关"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Id,

  [Parameter(Mandatory = $true)]
  [string]$Name,

  [Parameter(Mandatory = $true)]
  [string]$Zip,

  [string]$Cover = "",
  [string]$Poster = "",
  [string]$Icon = "",
  [string]$Desc = "离线 H5 游戏",
  [string]$Tags = "参赛 H5,休闲益智",
  [string]$Badge = "参赛 H5",
  [string]$Version = "v1.0",
  [string]$Accent = "#0078C8",
  [string]$AccentDark = "#005F9E",
  [switch]$Push
)

$ErrorActionPreference = "Stop"

if ($Id -cnotmatch '^[a-z0-9][a-z0-9_-]*$') {
  throw "游戏 Id 必须为全小写 ASCII（字母/数字/连字符/下划线），当前为: $Id"
}

$zipPath = (Resolve-Path $Zip).Path
if (-not (Test-Path $zipPath -PathType Leaf)) {
  throw "找不到 zip 文件: $Zip"
}

$hubRoot = Split-Path -Parent $PSScriptRoot
$siteDir = Join-Path $hubRoot "site"
$gamesDir = Join-Path $siteDir "games"
$targetDir = Join-Path $gamesDir $Id
$manifestPath = Join-Path $siteDir "games.json"
$history = Join-Path $hubRoot ".local-history"
$historyGame = Join-Path $history $Id
foreach ($path in @($siteDir, $gamesDir, $targetDir, $history, $historyGame, $manifestPath)) {
  if ((Test-Path -LiteralPath $path) -and
      ((Get-Item -LiteralPath $path -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
    throw "上架目录、清单和备份不允许使用符号链接或目录联接"
  }
}
$hadManifest = Test-Path -LiteralPath $manifestPath -PathType Leaf
if ($hadManifest) {
  $manifestHash = (Get-FileHash -LiteralPath $manifestPath).Hash
  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($null -eq $manifest.games) { throw "展厅清单缺少 games" }
} else {
  $manifest = [PSCustomObject]@{ hubTitle = "H5 小游戏试玩展厅"; games = @() }
}
$matching = @($manifest.games | Where-Object { $_.id -eq $Id })
if ($matching.Count -gt 1) { throw "清单中有重复的游戏 ID" }
if ($matching.Count -eq 1) {
  $old = $matching[0]
  if (!$PSBoundParameters.ContainsKey('Desc')) { $Desc = $old.description }
  if (!$PSBoundParameters.ContainsKey('Tags')) { $Tags = $old.tags -join ',' }
  if (!$PSBoundParameters.ContainsKey('Badge')) { $Badge = $old.badge }
  if (!$PSBoundParameters.ContainsKey('Version')) { $Version = $old.version }
  if (!$PSBoundParameters.ContainsKey('Accent')) { $Accent = $old.accent }
  if (!$PSBoundParameters.ContainsKey('AccentDark')) { $AccentDark = $old.accentDark }
} elseif (Test-Path -LiteralPath $targetDir) {
  throw "游戏目录存在但未列入清单，请先核对 ID 和目录归属"
}

# 1. 校验 zip 根目录必须包含 index.html
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $hasRootIndex = $false
  foreach ($entry in $archive.Entries) {
    if ($entry.FullName -ceq "index.html") {
      $hasRootIndex = $true
      break
    }
  }
  if (-not $hasRootIndex) {
    throw "该压缩包根目录缺少 index.html，请确认是否为合规的参赛 H5 包: $zipPath"
  }
} finally {
  $archive.Dispose()
}

# 2. 每个包独立使用一套相对地址。展厅和旧书签始终可以访问同一个 index.html。
# 仅改变入口查询参数不会改变 app.js、CSS、纹理或动态加载文件的缓存键。
$releaseHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$release = "release-" + $releaseHash.Substring(0, 16)
$priorReleases = @()
if (Test-Path -LiteralPath $targetDir) {
  $priorReleases = @(Get-ChildItem -LiteralPath $targetDir -Directory | Where-Object {
    $_.Name -cmatch '^release-[0-9a-f]{16}$' -and $_.Name -cne $release
  } | Select-Object -ExpandProperty Name)
}

function Write-GameLauncher([string]$Directory, [string]$RelativeEntry) {
  # 只写固定路径与十六进制摘要，不把用户提供的标题等文本嵌入脚本。
  $page = @"
<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>进入游戏</title>
<script>location.replace('$RelativeEntry' + location.search + location.hash);</script>
</head><body><noscript><a href="$RelativeEntry">进入游戏</a></noscript></body></html>
"@
  [System.IO.File]::WriteAllText((Join-Path $Directory 'index.html'), $page, (New-Object System.Text.UTF8Encoding($false)))
}

# 在站点以外构建新版本。旧版本在检查成功前保持可用。
$liveDir = $targetDir
$snapshot = Join-Path $historyGame ((Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N'))
$backupDir = Join-Path $snapshot 'previous'
$targetDir = Join-Path $snapshot "incoming\$Id"
New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
New-Item -ItemType Directory -Path $gamesDir -Force | Out-Null

# 保留上架图片。它们与游戏包分开存放。
if (-not $Cover -and (Test-Path -LiteralPath $liveDir)) {
  $Cover = Get-ChildItem -LiteralPath $liveDir -File -Filter "cover.*" | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Poster -and (Test-Path -LiteralPath $liveDir)) {
  $Poster = Get-ChildItem -LiteralPath $liveDir -File -Filter "poster.*" | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Icon -and (Test-Path -LiteralPath $liveDir)) {
  $Icon = Get-ChildItem -LiteralPath $liveDir -File -Filter "icon.*" | Select-Object -First 1 -ExpandProperty FullName
}

$releaseDir = Join-Path $targetDir $release
[System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $releaseDir)
Write-GameLauncher $targetDir "./$release/index.html"

if ($Id -ceq 'windbell-riders') {
  # Build an exhibition shell outside the unchanged contest release.
  $preparedEntry = & node (Join-Path $PSScriptRoot 'preparation\build.cjs') $targetDir $release
  if ($LASTEXITCODE -ne 0 -or $preparedEntry -cnotmatch '^[0-9a-f]{16}$') {
    throw 'Windbell gallery preparation failed. Check the release before upload.'
  }
}
# 保留已分享的历史版本地址，每个目录仅留一个直达最新版的入口，不串联跳转。
foreach ($old in $priorReleases) {
  $shortcut = Join-Path $targetDir $old
  New-Item -ItemType Directory -Path $shortcut -Force | Out-Null
  Write-GameLauncher $shortcut "../$release/index.html"
}

# 3. 写入宣传封面图、竖版大海报与 Switch 方形图标
$coverRel = "./games/$Id/cover.png"
if ($Cover) {
  $coverSrc = (Resolve-Path $Cover).Path
  $ext = [System.IO.Path]::GetExtension($coverSrc).ToLowerInvariant()
  if (-not $ext) { $ext = ".png" }
  $coverDest = Join-Path $targetDir ("cover" + $ext)
  Copy-Item -Path $coverSrc -Destination $coverDest -Force
  $coverRel = "./games/$Id/cover$ext"
}

$posterRel = $coverRel
if ($Poster) {
  $posterSrc = (Resolve-Path $Poster).Path
  $ext = [System.IO.Path]::GetExtension($posterSrc).ToLowerInvariant()
  if (-not $ext) { $ext = ".png" }
  $posterDest = Join-Path $targetDir ("poster" + $ext)
  Copy-Item -Path $posterSrc -Destination $posterDest -Force
  $posterRel = "./games/$Id/poster$ext"
}

$iconRel = $coverRel
if ($Icon) {
  $iconSrc = (Resolve-Path $Icon).Path
  $ext = [System.IO.Path]::GetExtension($iconSrc).ToLowerInvariant()
  if (-not $ext) { $ext = ".png" }
  $iconDest = Join-Path $targetDir ("icon" + $ext)
  Copy-Item -Path $iconSrc -Destination $iconDest -Force
  $iconRel = "./games/$Id/icon$ext"
}

# 同一张图继续命中浏览器缓存，换图后才更改清单中的资源地址。
function Get-GameArtworkUrl([string]$RelativePath) {
  $file = Join-Path $targetDir (Split-Path -Leaf $RelativePath)
  if (!(Test-Path -LiteralPath $file -PathType Leaf)) { return $RelativePath }
  $fingerprint = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.Substring(0, 16).ToLowerInvariant()
  return "$($RelativePath)?v=$fingerprint"
}
$coverRel = Get-GameArtworkUrl $coverRel
$posterRel = Get-GameArtworkUrl $posterRel
$iconRel = Get-GameArtworkUrl $iconRel

# 4. 计算压缩包体积与更新日期
$zipBytes = (Get-Item $zipPath).Length
if ($zipBytes -ge 1048576) {
  $sizeLabel = ("{0:N2} MB" -f ($zipBytes / 1048576.0))
} else {
  $sizeLabel = ("{0:N0} KB" -f [Math]::Ceiling($zipBytes / 1024.0))
}

$today = (Get-Date).ToString("yyyy-MM-dd")
$tagArray = @($Tags -split '[,，]' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })

# 5. 更新 site/games.json（置顶最新上架/更新的作品）

$newItem = [PSCustomObject]@{
  id          = $Id
  name        = $Name
  description = $Desc
  poster      = $posterRel
  icon        = $iconRel
  cover       = $coverRel
  entry       = "./games/$Id/index.html"
  tags        = $tagArray
  badge       = $Badge
  version     = $Version
  zipSize     = $sizeLabel
  accent      = $Accent
  accentDark  = $AccentDark
  updatedAt   = $today
}

$others = @($manifest.games | Where-Object { $_.id -ne $Id })
$manifest.games = @($newItem) + $others

$jsonOut = $manifest | ConvertTo-Json -Depth 32
$next = Join-Path $snapshot 'next.json'
[System.IO.File]::WriteAllText($next, $jsonOut + "`n", (New-Object System.Text.UTF8Encoding($false)))
$previousManifest = Join-Path $snapshot 'games.json'
$lockPath = Join-Path $history 'publish.lock'
$lock = [System.IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
try {
  if ($hadManifest -ne (Test-Path -LiteralPath $manifestPath -PathType Leaf) -or
      ($hadManifest -and (Get-FileHash -LiteralPath $manifestPath).Hash -cne $manifestHash)) {
    throw '清单已变化，请重新核对后再发布'
  }
  if ((Get-FileHash -LiteralPath $zipPath).Hash.ToLowerInvariant() -cne $releaseHash) { throw '上架过程中 ZIP 发生了变化' }
  if ([IO.Path]::GetFullPath($liveDir) -cne [IO.Path]::GetFullPath((Join-Path $hubRoot "site\games\$Id")) -or
      [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($targetDir)) -cne (Join-Path $snapshot 'incoming')) { throw '目标路径不符合预期' }
  $installed = $false
  try {
    if (Test-Path -LiteralPath $liveDir) { [IO.Directory]::Move($liveDir, $backupDir) }
    [IO.Directory]::Move($targetDir, $liveDir)
    $installed = $true
    if ($hadManifest) { [IO.File]::Replace($next, $manifestPath, $previousManifest) }
    else { [IO.File]::Move($next, $manifestPath) }
  } catch {
    if ($installed) { [IO.Directory]::Move($liveDir, $targetDir) }
    if (Test-Path -LiteralPath $backupDir) { [IO.Directory]::Move($backupDir, $liveDir) }
    throw
  }
} finally {
  $lock.Dispose()
}
Write-Host "[OK] 已本地上架: $Name ($Id) -> $liveDir\$release (包大小 $sizeLabel)" -ForegroundColor Green
if ($hadManifest) { Write-Host "更新前备份: $snapshot" }

# 6. 可选增量推送到 Linux 服务器
if ($Push) {
  $syncScript = Join-Path $PSScriptRoot "sync-hub.ps1"
  & $syncScript -GameId $Id
}
