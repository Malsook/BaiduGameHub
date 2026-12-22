<#
.SYNOPSIS
  通过原生 OpenSSH + tar 将整个展厅（或单个更新的游戏）快速同步到 Linux 服务器。
  配置读取自 deploy/hub.config.json。

.EXAMPLE
  # 全量部署展厅到 Linux
  .\tools\sync-hub.ps1

  # 仅增量同步某一款游戏 + games.json
  .\tools\sync-hub.ps1 -GameId "hex-pipe-puzzle"
#>
param(
  [string]$ConfigPath = "",
  [string]$GameId = ""
)

$ErrorActionPreference = "Stop"

$hubRoot = Split-Path -Parent $PSScriptRoot
$siteDir = Join-Path $hubRoot "site"
if (-not $ConfigPath) {
  $ConfigPath = Join-Path $hubRoot "deploy\hub.config.json"
}

if (-not (Test-Path $ConfigPath)) {
  throw "未找到服务器配置文件: $ConfigPath 。请先复制 deploy\hub.config.example.json 为 deploy\hub.config.json 并填入服务器信息。"
}

$cfg = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
$targetHost = if ($cfg.user) { "$($cfg.user)@$($cfg.host)" } else { "$($cfg.host)" }
$port = if ($cfg.port) { [int]$cfg.port } else { 22 }
$remoteDir = "$($cfg.remoteDir)".TrimEnd("/")

$sshArgs = @("-p", "$port", "-o", "StrictHostKeyChecking=accept-new")
$scpArgs = @("-P", "$port", "-o", "StrictHostKeyChecking=accept-new")
if ($cfg.sshKey) {
  $sshArgs += @("-i", "$($cfg.sshKey)")
  $scpArgs += @("-i", "$($cfg.sshKey)")
}

$tarCmd = Get-Command tar -ErrorAction SilentlyContinue
if (-not $tarCmd) {
  throw "系统未找到 tar 命令，无法打包流式上传。"
}

if ($GameId) {
  $gameLocal = Join-Path $siteDir ("games\" + $GameId)
  if (-not (Test-Path $gameLocal)) {
    throw "本地不存在游戏目录: $gameLocal"
  }
  Write-Host "[Sync] 正在增量推送游戏 '$GameId' 与 games.json 到 ${targetHost}:${remoteDir} ..." -ForegroundColor Cyan

  # 清空远端旧版本游戏目录并解压新目录
  $remotePrep = "mkdir -p '$remoteDir/games/$GameId' && rm -rf '$remoteDir/games/$GameId'/*"
  & ssh @sshArgs $targetHost $remotePrep
  if ($LASTEXITCODE -ne 0) { throw "SSH 创建远端目录失败" }

  # 使用临时 tar 包传输（Windows PowerShell 5.1 管道避免二进制编码损坏）
  $tmpTar = Join-Path $env:TEMP ("hub_game_" + $GameId + ".tar.gz")
  if (Test-Path $tmpTar) { Remove-Item $tmpTar -Force }
  & tar -czf $tmpTar -C $gameLocal .
  if ($LASTEXITCODE -ne 0) { throw "本地 tar 打包失败" }

  $remoteTmp = "/tmp/hub_game_$GameId.tar.gz"
  & scp @scpArgs $tmpTar "${targetHost}:${remoteTmp}"
  if ($LASTEXITCODE -ne 0) { throw "SCP 上传游戏包失败" }

  & scp @scpArgs (Join-Path $siteDir "games.json") "${targetHost}:${remoteDir}/games.json"
  if ($LASTEXITCODE -ne 0) { throw "SCP 上传 games.json 失败" }

  & ssh @sshArgs $targetHost "tar -xzf '$remoteTmp' -C '$remoteDir/games/$GameId' && rm -f '$remoteTmp'"
  if ($LASTEXITCODE -ne 0) { throw "远端解压失败" }

  Remove-Item $tmpTar -Force -ErrorAction SilentlyContinue
  Write-Host "[OK] 增量部署完成！" -ForegroundColor Green
} else {
  Write-Host "[Sync] 正在全量部署展厅 site/ 到 ${targetHost}:${remoteDir} ..." -ForegroundColor Cyan
  $tmpTar = Join-Path $env:TEMP "hub_full_site.tar.gz"
  if (Test-Path $tmpTar) { Remove-Item $tmpTar -Force }
  & tar -czf $tmpTar -C $siteDir .
  if ($LASTEXITCODE -ne 0) { throw "本地 tar 打包失败" }

  $remoteTmp = "/tmp/hub_full_site.tar.gz"
  & scp @scpArgs $tmpTar "${targetHost}:${remoteTmp}"
  if ($LASTEXITCODE -ne 0) { throw "SCP 上传展厅包失败" }

  $remoteCmd = "mkdir -p '$remoteDir' && tar -xzf '$remoteTmp' -C '$remoteDir' && rm -f '$remoteTmp'"
  & ssh @sshArgs $targetHost $remoteCmd
  if ($LASTEXITCODE -ne 0) { throw "远端部署失败" }

  Remove-Item $tmpTar -Force -ErrorAction SilentlyContinue
  Write-Host "[OK] 展厅全量部署完成！" -ForegroundColor Green
}

if ($cfg.publicUrl) {
  Write-Host "访问展厅: $($cfg.publicUrl)" -ForegroundColor Yellow
}
