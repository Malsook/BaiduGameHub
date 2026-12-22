# 在临时展厅发布同版本号的三个离线包。整个测试不连接远端。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$sandbox = Join-Path ([System.IO.Path]::GetTempPath()) ('hub-cache-test-' + [guid]::NewGuid().ToString('N'))
$tools = Join-Path $sandbox 'tools'
$source = Join-Path $sandbox 'source'
$publish = Join-Path $tools 'publish-zip.ps1'
$game = Join-Path $sandbox 'site\games\demo'
$encoding = New-Object System.Text.UTF8Encoding($false)
function Assert-CacheTest([bool]$Ok, [string]$Message) {
  if (!$Ok) { throw $Message }
}
function New-TestRelease([string]$Marker) {
  [System.IO.File]::WriteAllText((Join-Path $source 'assets\app.js'), ("document.title='" + $Marker + "';"), $encoding)
  $zip = Join-Path $sandbox ($Marker + '.zip')
  [System.IO.Compression.ZipFile]::CreateFromDirectory($source,$zip)
  return $zip
}
function Install-TestRelease([string]$Package, [string]$Marker) {
  $key = 'release-' + (Get-FileHash -LiteralPath $Package).Hash.Substring(0,16).ToLowerInvariant()
  & $publish -Id 'demo' -Name '缓存测试' -Zip $Package -Version 'v1.0' -Cover $art
  $target = Join-Path $game $key
  $launcher = [System.IO.File]::ReadAllText((Join-Path $game 'index.html'))
  Assert-CacheTest ($launcher.Contains("location.replace('./$key/index.html' + location.search + location.hash)")) '入口错误'
  Assert-CacheTest ([System.IO.File]::ReadAllText((Join-Path $target 'assets\app.js')).Contains($Marker)) '代码未更新'
  Assert-CacheTest ((Get-FileHash -LiteralPath (Join-Path $target 'index.html')).Hash -eq (Get-FileHash -LiteralPath (Join-Path $source 'index.html')).Hash) '改写了包内 HTML'
  $games = (Get-Content -LiteralPath (Join-Path $sandbox 'site\games.json') -Encoding UTF8 -Raw | ConvertFrom-Json).games
  Assert-CacheTest ($games.Count -eq 1 -and $games[0].entry -ceq './games/demo/index.html') '入口不稳定或清单重复'
  $hash = (Get-FileHash -LiteralPath $art).Hash.Substring(0,16).ToLowerInvariant()
  Assert-CacheTest ($games[0].cover -ceq "./games/demo/cover.png?v=$hash") '图片摘要有误'
  return $key
}
try {
  New-Item -Path $tools,(Join-Path $source 'assets') -ItemType Directory -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'publish-zip.ps1') -Destination $publish
  [System.IO.File]::WriteAllText((Join-Path $source 'index.html'), '<script src="./assets/app.js"></script>', $encoding)
  $art = Join-Path $sandbox 'art.png'
  [System.IO.File]::WriteAllBytes($art, [byte[]](1,2,3))
  $a = New-TestRelease 'first'
  $b = New-TestRelease 'second'
  $c = New-TestRelease 'third'
  $first = Install-TestRelease $a 'first'
  $second = Install-TestRelease $b 'second'
  Assert-CacheTest ($first -cne $second) '同名更新仍然使用旧目录'
  [System.IO.File]::WriteAllBytes($art, [byte[]](3,2,1))
  $current = Install-TestRelease $c 'third'
  $again = Install-TestRelease $c 'third'
  Assert-CacheTest ($again -ceq $current) '同一包不应产生额外版本'
  foreach ($id in @($first,$second)) {
    $old = Join-Path $game $id
    $link = [System.IO.File]::ReadAllText((Join-Path $old 'index.html'))
    Assert-CacheTest ($link.Contains("../$current/index.html") -and @(Get-ChildItem -LiteralPath $old -Recurse -File).Count -eq 1) '旧书签未直达最新版本或留有旧资源'
  }
  $rollback = Install-TestRelease $a 'first'
  Assert-CacheTest ($rollback -ceq $first) '无法回退'
  $manifestPath = Join-Path $sandbox 'site\games.json'
  & $publish -Id demo -Name '缓存测试' -Zip $b -Desc '保留说明' -Tags '测试,本机' -Version 'v2.3' -Badge '试玩 H5' -Accent '#aa9911'
  & $publish -Id demo -Name '缓存测试' -Zip $c
  $row = (Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json).games[0]
  Assert-CacheTest ($row.description -eq '保留说明' -and $row.tags.Count -eq 2 -and $row.version -eq 'v2.3' -and $row.accent -eq '#aa9911' -and $row.badge -eq '试玩 H5') '更新时元数据丢失'
  Assert-CacheTest (Test-Path -LiteralPath (Join-Path $game 'cover.png')) '上架图丢失'
  $before = (Get-FileHash -LiteralPath $manifestPath).Hash
  $failed = $false
  try { & $publish -Id demo -Name '缓存测试' -Zip $b -Poster (Join-Path $sandbox 'missing.png') } catch { $failed = $true }
  Assert-CacheTest ($failed -and (Get-FileHash -LiteralPath $manifestPath).Hash -ceq $before) '错误的上架图损坏了清单'
  Assert-CacheTest (Test-Path -LiteralPath (Join-Path $game "$current\assets\app.js")) '失败后未保留运行版本'
  $snapshots = @(Get-ChildItem -LiteralPath (Join-Path $sandbox '.local-history\demo') -Directory | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_.FullName 'games.json')) -and (Test-Path -LiteralPath (Join-Path $_.FullName "previous\$second\assets\app.js"))
  })
  Assert-CacheTest ($snapshots.Count -gt 0) '没有找到可恢复的上一版和清单'
  Write-Host 'PASS: release isolation, repeat publish, artwork, old links, rollback, metadata, backup and failure recovery.'
} finally {
  $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\')
  if ((Test-Path -LiteralPath $sandbox) -and
      ((Split-Path -Parent (Resolve-Path -LiteralPath $sandbox).Path) -eq $tempRoot) -and
      ((Split-Path -Leaf $sandbox) -cmatch '^hub-cache-test-[a-f0-9]{32}$')) {
    Remove-Item -LiteralPath $sandbox -Recurse -Force
  }
}
