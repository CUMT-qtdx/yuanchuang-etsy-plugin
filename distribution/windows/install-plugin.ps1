param([string]$AppPath,[string]$DataDirectory,[string]$ResultFile,[switch]$NoLaunch,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$OutputEncoding=[Console]::OutputEncoding
$receipt=$null
$installLock=$null
function Hash([string]$File) {
  $stream=[IO.File]::OpenRead($File);$algorithm=[Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
  finally {$algorithm.Dispose();$stream.Dispose()}
}
function Find-App {
  if($AppPath) {
    $candidate=$AppPath.Trim().Trim('"')
    if(Test-Path -LiteralPath $candidate -PathType Container){$candidate=Join-Path $candidate 'DeepSeek Harness.exe'}
    if(Test-Path -LiteralPath $candidate -PathType Leaf){return [IO.Path]::GetFullPath($candidate)}
    throw '指定的 DeepSeek Harness.exe 不存在。'
  }
  $candidates=@()
  foreach($process in @(Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)){
    try {if($process.Path){$candidates+=$process.Path}}catch{}
  }
  foreach($base in @($env:LOCALAPPDATA,$env:ProgramFiles,${env:ProgramFiles(x86)})){
    if($base){$candidates+=Join-Path $base 'DeepSeek Harness\DeepSeek Harness.exe';$candidates+=Join-Path $base 'Programs\DeepSeek Harness\DeepSeek Harness.exe'}
  }
  $shell=New-Object -ComObject WScript.Shell
  try {
    foreach($dir in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory'),[Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('CommonPrograms'))){
      if($dir -and (Test-Path -LiteralPath $dir)){
        foreach($link in @(Get-ChildItem -LiteralPath $dir -Filter '*Harness*.lnk' -Recurse -ErrorAction SilentlyContinue)){
          $candidates+=$shell.CreateShortcut($link.FullName).TargetPath
        }
      }
    }
  } finally {[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)}
  foreach($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')){
    foreach($entry in @(Get-ChildItem -LiteralPath $key -ErrorAction SilentlyContinue)){
      $item=Get-ItemProperty -LiteralPath $entry.PSPath -ErrorAction SilentlyContinue
      if($item.DisplayName -like '*DeepSeek Harness*' -and $item.InstallLocation){$candidates+=Join-Path $item.InstallLocation 'DeepSeek Harness.exe'}
    }
  }
  foreach($candidate in ($candidates|Select-Object -Unique)){
    if($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)){return [IO.Path]::GetFullPath($candidate)}
  }
  throw '未找到 DeepSeek Harness 主程序。请先安装随附的官方主程序，打开一次后再运行本安装器；已安装可点击「选择主程序」。'
}
try {
  $manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release.json') -Raw -Encoding UTF8|ConvertFrom-Json
  if($manifest.package -notmatch '^dickpy-dsh-imagegen-[A-Za-z0-9.-]+\.tgz$'){throw '安装清单无效。'}
  $package=Join-Path $PSScriptRoot $manifest.package
  if((Hash $package) -ne $manifest.sha256){throw '安装包校验失败，请重新获取完整安装包。'}
  $exe=Find-App
  if([IO.Path]::GetFileName($exe) -ne 'DeepSeek Harness.exe'){throw '请选择 DeepSeek Harness.exe。'}
  $appRoot=Split-Path -Parent $exe
  $cli=Join-Path $appRoot 'resources\runtime\cli\bin\dsh.cmd'
  if(-not(Test-Path -LiteralPath $cli -PathType Leaf)){throw '此主程序缺少官方插件安装工具，请更新 DeepSeek Harness。'}
  if(-not $DataDirectory){$DataDirectory=$env:DSH_HOME}
  if(-not $DataDirectory){$DataDirectory=[Environment]::GetEnvironmentVariable('DSH_HOME','User')}
  if(-not $DataDirectory){
    $defaultHome=Join-Path $env:USERPROFILE '.dsh'
    $siblingHome=Join-Path (Split-Path -Parent $appRoot) 'desktop-data'
    $candidates=@(@($defaultHome,$siblingHome) | Select-Object -Unique | Where-Object {Test-Path -LiteralPath (Join-Path $_ 'profiles\desktop\node_modules\@dickpy\dsh-imagegen\package.json')})
    if($candidates.Count -gt 1){throw '找到了多个元创插件，请选择平时使用的 DSH 数据目录。'}
    $DataDirectory=if($candidates.Count -eq 1){$candidates[0]}else{$defaultHome}
  }
  $DataDirectory=[IO.Path]::GetFullPath($DataDirectory)
  $profile=Join-Path $DataDirectory 'profiles\desktop'
  if($CheckOnly){
    $receipt=@{success=$true;version=$manifest.version;application=$exe;dataDirectory=$DataDirectory;checkOnly=$true}
  } else {
    # 旧版脚本可能在最后一个子进程释放文件前就启动了新版安装器。
    $deadline=[DateTime]::UtcNow.AddSeconds($(if($ResultFile -and $NoLaunch){20}else{2}))
    do {
      $active=@(Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue|Where-Object {try{$_.Path -eq $exe}catch{$false}})
      if($active.Count -eq 0){break}
      Start-Sleep -Milliseconds 400
    }while([DateTime]::UtcNow -lt $deadline)
    if($active.Count -gt 0){throw '请先保存任务，在 DeepSeek Harness 的「应用 → 退出」中完全退出，再点击安装。'}
    if(-not(Test-Path -LiteralPath (Join-Path $profile 'package.json'))){throw '请先打开 DeepSeek Harness 一次，再从「应用 → 退出」退出，然后重新安装。'}
    try{
      $installLock=[IO.File]::Open((Join-Path $DataDirectory 'yuanchuang-install.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    }catch{throw '有其他安装任务正在进行，或当前用户无法写入这个数据目录。'}
    Write-Output ('正在安装元创插件 '+$manifest.version)
    Write-Output ('主程序：'+$exe)
    Write-Output ('数据目录：'+$DataDirectory)
    Write-Output '正在离线安装，请保持窗口打开。'
    $stamp=[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
    $backup=Join-Path $DataDirectory ('plugin-backups\yuanchuang-offline-'+$stamp)
    New-Item -ItemType Directory -Path $backup -Force|Out-Null
    foreach($name in @('package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml')){
      $source=Join-Path $profile $name
      if(Test-Path -LiteralPath $source){Copy-Item -LiteralPath $source -Destination (Join-Path $backup $name)}
    }
    $packageDir=Join-Path $DataDirectory ('plugin-packages\yuanchuang\offline-'+$manifest.sha256.Substring(0,12))
    $logs=Join-Path $DataDirectory 'plugin-install-receipts'
    New-Item -ItemType Directory -Path $packageDir,$logs -Force|Out-Null
    $savedPackage=Join-Path $packageDir $manifest.package
    if(Test-Path -LiteralPath $savedPackage){if((Hash $savedPackage) -ne $manifest.sha256){throw '本机的安装源校验失败，请联系维护者。'}}
    else{Copy-Item -LiteralPath $package -Destination $savedPackage}
    $store=$null
    $modules=Join-Path $profile 'node_modules\.modules.yaml'
    if(Test-Path -LiteralPath $modules){
      $text=Get-Content -LiteralPath $modules -Raw -Encoding UTF8
      try{$store=($text|ConvertFrom-Json).storeDir}catch{if($text -match '(?m)^storeDir:\s*(.+?)\s*$'){$store=$Matches[1].Trim().Trim('"').Trim("'")}}
      if($store -and [IO.Path]::IsPathRooted($store) -and [IO.Path]::GetFileName($store.TrimEnd('\','/')) -match '^v[0-9]+$'){$store=Split-Path -Parent $store}
    }
    if(-not $store){$store=Join-Path $DataDirectory 'plugin-cache\pnpm'}
    $log=Join-Path $logs ('yuanchuang-offline-'+$stamp+'.log')
    $previousHome=$env:DSH_HOME;$previousElectron=$env:ELECTRON_RUN_AS_NODE
    try {
      $env:DSH_HOME=$DataDirectory;$env:ELECTRON_RUN_AS_NODE=$null
      $installed=Join-Path $profile 'node_modules\@dickpy\dsh-imagegen'
      $registered=(Get-Content -LiteralPath (Join-Path $profile 'package.json') -Raw -Encoding UTF8|ConvertFrom-Json).dependencies.'@dickpy/dsh-imagegen'
      if($registered -and (Test-Path -LiteralPath (Join-Path $installed 'package.json') -PathType Leaf)){
        $method='targeted'
        $update=Join-Path $PSScriptRoot 'update-existing.cjs'
        if((Hash $update) -ne $manifest.updateSha256){throw '升级程序校验失败，请重新下载安装器。'}
        $env:ELECTRON_RUN_AS_NODE='1'
        $arguments=@($update,$DataDirectory,$savedPackage,(Join-Path $PSScriptRoot 'release.json'),$backup)
        $quoted=@($arguments | ForEach-Object {'"'+$_+'"'})
        $process=Start-Process -FilePath $exe -ArgumentList $quoted -WorkingDirectory $PSScriptRoot -RedirectStandardOutput $log -RedirectStandardError ($log+'.err') -WindowStyle Hidden -PassThru -Wait
        if($process.ExitCode -ne 0){throw ('元创插件更新未完成，请查看日志：'+$log+'.err')}
      }else{
        # 首次安装仍由宿主登记插件。
        $method='cli'
        $arguments=@('plugin','--profile','desktop','add','--offline','--save-exact',$savedPackage,'--store-dir',$store,'--config.auto-install-peers=false')
        & $cli @arguments *> $log
        if($LASTEXITCODE -ne 0){throw ('官方安装工具执行失败，详细日志：'+$log)}
      }
    }finally{$env:DSH_HOME=$previousHome;$env:ELECTRON_RUN_AS_NODE=$previousElectron}
    $installed=Join-Path $profile 'node_modules\@dickpy\dsh-imagegen'
    $actual=Get-Content -LiteralPath (Join-Path $installed 'package.json') -Raw -Encoding UTF8|ConvertFrom-Json
    if($actual.version -ne $manifest.version){throw '安装后的插件版本不一致。'}
    foreach($file in $manifest.files.PSObject.Properties){
      if($file.Name -notmatch '^lib/[A-Za-z0-9_.-]+\.js$'){throw '安装清单包含无效文件路径。'}
      if((Hash (Join-Path $installed $file.Name)) -ne $file.Value){throw ('安装结果校验失败：'+$file.Name)}
    }
    foreach($dependency in $manifest.bundledDependencies.PSObject.Properties){
      $p=Join-Path $installed ('node_modules\'+$dependency.Name+'\package.json')
      if((Get-Content -LiteralPath $p -Raw -Encoding UTF8|ConvertFrom-Json).version -ne $dependency.Value){throw ('依赖版本校验失败：'+$dependency.Name)}
    }
    $receipt=@{success=$true;version=$actual.version;installerRevision='single-exe-2';method=$method;application=$exe;dataDirectory=$DataDirectory;backup=$backup;log=$log;offline=$true;modelCalls=0}
    $receipt|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $logs 'yuanchuang-offline-latest.json') -Encoding UTF8
    # 离线/静默安装完成后清理旧的在线更新残留状态，避免检查更新窗口继续显示旧版本号。
    $staleState=Join-Path $DataDirectory 'plugin-updates\yuanchuang\state.json'
    if(Test-Path -LiteralPath $staleState -PathType Leaf){
      try{
        $prev=Get-Content -LiteralPath $staleState -Raw -Encoding UTF8|ConvertFrom-Json
        if($prev.phase -ne 'installing'){Remove-Item -LiteralPath $staleState -Force -ErrorAction SilentlyContinue}
      }catch{Remove-Item -LiteralPath $staleState -Force -ErrorAction SilentlyContinue}
    }
    Write-Output ('安装成功：'+$actual.version)
    Write-Output '打开 DeepSeek Harness，点击「生图」即可使用。'
    if(-not $NoLaunch){
      $env:DSH_HOME=$DataDirectory
      $env:ELECTRON_RUN_AS_NODE=$null
      Start-Process -FilePath $exe -WorkingDirectory $appRoot -WindowStyle Normal
    }
  }
  if($ResultFile){$receipt|ConvertTo-Json|Set-Content -LiteralPath $ResultFile -Encoding UTF8}
  exit 0
}catch{
  $message=$_.Exception.Message
  Write-Output ('安装未完成：'+$message)
  if($ResultFile){@{success=$false;error=$message}|ConvertTo-Json|Set-Content -LiteralPath $ResultFile -Encoding UTF8}
  exit 1
}finally{
  if($installLock){$installLock.Dispose()}
}
