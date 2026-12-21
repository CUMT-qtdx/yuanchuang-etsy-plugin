// 在独立目录运行旧版更新器和真实安装包。测试壳只记录重启，安装仍调用指定宿主自带的 CLI。
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const [base, host, seed, installer, mode = 'normal', oldCode] = process.argv.slice(2)
if (!base || !host || !seed || !installer) throw new Error('需要测试目录、DSH 目录、旧版离线包及新版安装器')
const root = await fs.mkdtemp(path.join(path.resolve(base), '隔离 升级-'))
console.log(root)
const data = path.join(root, '测试 数据'), profile = path.join(data, 'profiles/desktop')
const target = path.join(profile, 'node_modules/@dickpy/dsh-imagegen')
const app = path.join(root, 'DeepSeek Harness.exe'), bin = path.join(root, 'resources/runtime/cli/bin')
const cli = path.join(host, 'resources/runtime/cli/bin/dsh.cmd')
const version = path.basename(installer).match(/^Update-Yuanchuang-Etsy-(.+)\.exe$/)[1]
const env = { ...process.env, DSH_HOME: data, APPDATA: path.join(root, 'appdata'), LOCALAPPDATA: path.join(root, 'localappdata') }
delete env.ELECTRON_RUN_AS_NODE
const json = async file => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, env, windowsHide: true, timeout: 120000, encoding: 'utf8' })
  if (r.status !== 0) throw new Error([cmd, r.status, r.error, r.stdout, r.stderr].join(' '))
}
await fs.access(cli)
for (const dir of [bin, profile, env.APPDATA, env.LOCALAPPDATA, path.join(data, 'dsh-imagegen'), path.join(data, 'plugin-packages')]) await fs.mkdir(dir, { recursive: true })
// 环境变量由当前测试进程和交接进程分别传入，防止批处理文件按本地代码页误读中文路径。
process.env.ETSY_TEST_CLI = env.ETSY_TEST_CLI = cli
process.env.ETSY_TEST_HOME = env.ETSY_TEST_HOME = data
process.env.ETSY_TEST_EXE = env.ETSY_TEST_EXE = path.join(host, 'DeepSeek Harness.exe')
await fs.writeFile(path.join(bin, 'dsh.cmd'), '@echo off\r\nif /I not "%DSH_HOME%"=="%ETSY_TEST_HOME%" exit /b 31\r\n"%ETSY_TEST_CLI%" %*\r\n')
await fs.writeFile(path.join(root, 'Shell.cs'), String.raw`using System; using System.IO; using System.Diagnostics;
class Shell { static int Main(string[] a) {
  if(a.Length>0 && a[0]=="--hold") {System.Threading.Thread.Sleep(90000);return 0;}
  string data=Environment.GetEnvironmentVariable("DSH_HOME");
  if(data!=Environment.GetEnvironmentVariable("ETSY_TEST_HOME")) return 33;
  if(Environment.GetEnvironmentVariable("ELECTRON_RUN_AS_NODE")=="1"){
    string args="";
    foreach(var item in a) args+=" \""+item+"\"";
    var info=new ProcessStartInfo(Environment.GetEnvironmentVariable("ETSY_TEST_EXE"),args);
    info.UseShellExecute=false; info.CreateNoWindow=true;
    using(var p=Process.Start(info)){p.WaitForExit();return p.ExitCode;}
  }
  File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"restart.txt"),data);
  return 0;
} }`)
run(path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', '/target:winexe', '/out:' + app, path.join(root, 'Shell.cs')])
const oldPackage = path.join(data, 'plugin-packages', path.basename(seed))
await fs.copyFile(seed, oldPackage)
await fs.writeFile(path.join(profile, 'package.json'), JSON.stringify({ name: 'dsh-profile-desktop', private: true, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } }, dependencies: {} }, null, 2))
const ps = path.join(process.env.WINDIR, 'System32/WindowsPowerShell/v1.0/powershell.exe')
const seedScript = path.join(root, 'seed.ps1')
if (mode.includes('hoisted')) await fs.writeFile(path.join(profile, 'pnpm-workspace.yaml'), 'nodeLinker: hoisted\nautoInstallPeers: false\n')
await fs.writeFile(seedScript, '\uFEFFparam($Package,$Store)\r\n& $env:ETSY_TEST_CLI plugin --profile desktop add --offline --save-exact $Package --store-dir $Store --config.auto-install-peers=false\r\nexit $LASTEXITCODE')
run(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', seedScript, oldPackage, path.join(data, 'store')])
const previous = (await json(path.join(target, 'package.json'))).version
const config = path.join(profile, 'cordis.patch.yml'), project = path.join(data, 'dsh-imagegen/历史.txt')
await fs.writeFile(config, '[]\n')
await fs.writeFile(project, '隔离作品')
const peer = path.join(profile, 'node_modules/@another/plugin')
await fs.mkdir(peer, { recursive: true })
await fs.writeFile(path.join(peer, 'package.json'), '{"name":"@another/plugin","version":"1.0.0"}')
if (mode.includes('missing')) {
  const manifest = await json(path.join(profile, 'package.json'))
  manifest.dependencies['@another/plugin'] = 'file:../../missing-peer.tgz'
  await fs.writeFile(path.join(profile, 'package.json'), JSON.stringify(manifest, null, 2))
}
if (mode.includes('manual')) {
  // 在目录已切换、写回锁文件时制造占用，验证旧文件与旧清单能同时恢复。
  const lock = path.join(profile, 'pnpm-lock.yaml')
  const guarded = [path.join(profile, 'package.json'), lock, path.join(target, 'lib/index.js'), config, project, path.join(peer, 'package.json')]
  const hashes = () => Promise.all(guarded.map(async file => hash(await fs.readFile(file))))
  const before = await hashes()
  const failure = path.join(root, 'fail.json')
  const testLock = path.join(root, 'lock.ps1')
  await fs.writeFile(testLock, '\uFEFF' + String.raw`param($Lock,$Installer,$App,$Data,$Result)
$ErrorActionPreference='Stop'
$handle=[IO.File]::Open($Lock,'Open','Read','Read')
try{
  $params=@('--silent','--no-launch','--app',('"'+$App+'"'),'--data',('"'+$Data+'"'),'--result',('"'+$Result+'"'))
  $p=Start-Process -FilePath $Installer -ArgumentList $params -WindowStyle Hidden -PassThru -Wait
  if($p.ExitCode -eq 0){throw '占用锁文件时不应提交更新'}
}finally{$handle.Dispose()}`)
  run(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', testLock, lock, installer, app, data, failure])
  assert.equal((await json(failure)).success, false)
  assert.deepEqual(await hashes(), before)
  const receipt = path.join(root, 'manual.json')
  run(installer, ['--silent', '--no-launch', '--app', app, '--data', data, '--result', receipt])
  assert.equal((await json(receipt)).success, true)
  assert.equal((await json(path.join(target, 'package.json'))).version, version)
  assert.deepEqual((await hashes()).slice(3), before.slice(3))
  const result = { previous, version, manual: true, busyFileRollback: true, configAndDataUnchanged: true, peerPreserved: true }
  await fs.writeFile(path.join(root, 'manual-result.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
  process.exit(0)
}
const helper = path.join(root, 'old-helper.ps1')
await fs.copyFile(path.join(target, 'distribution/windows/Apply-Update.ps1'), helper)
const bytes = await fs.readFile(installer)
const { AppUpdateService } = await import(oldCode ? pathToFileURL(path.resolve(oldCode, 'src/in-app-update.ts')).href : '../src/in-app-update.ts')
const { releaseInfo, REPOSITORY } = await import(oldCode ? pathToFileURL(path.resolve(oldCode, 'src/release-discovery.ts')).href : '../src/release-discovery.ts')
const name = path.basename(installer)
const online = mode.includes('online')
const info = releaseInfo(online
  ? await (await fetch('https://api.github.com/repos/' + REPOSITORY + '/releases/latest', { headers: { 'user-agent': 'etsy-upgrade-test' } })).json()
  : { tag_name: 'v' + version, assets: [{ name, size: bytes.length, digest: 'sha256:' + hash(bytes), browser_download_url: 'https://github.com/' + REPOSITORY + '/releases/download/v' + version + '/' + name }] }, previous)
assert.equal(info.updateAvailable, true)
assert.equal(info.latestVersion, version)
assert.equal(info.installer.sha256, hash(bytes))
const hold = spawn(app, ['--hold'], { env, windowsHide: true, stdio: 'ignore' })
const service = new AppUpdateService({ dataDirectory: data, application: app, helperPath: helper, busy: async () => false, ...(online ? {} : { check: async () => info, fetchFn: async () => new Response(bytes) }) })
try {
  await service.download(version)
  for (let i = 0; i < (online ? 4500 : 300) && (await service.status()).phase === 'downloading'; i++) await wait(40)
  assert.equal((await service.status()).phase, 'ready')
  await service.restart(version)
  let final
  for (let i = 0; i < 300; i++) {
    final = await service.status()
    if (['failed', 'completed'].includes(final.phase)) break
    await wait(500)
  }
  for (let i = 0; i < 80; i++) {
    if (await fs.stat(path.join(root, 'restart.txt')).catch(() => false)) break
    await wait(100)
  }
  const actual = (await json(path.join(target, 'package.json'))).version
  const spec = (await json(path.join(profile, 'package.json'))).dependencies['@dickpy/dsh-imagegen']
  const result = { previous, version, actual, phase: final.phase, message: final.message, mode, spec, oldExited: hold.exitCode !== null, restarted: await fs.readFile(path.join(root, 'restart.txt'), 'utf8').catch(() => '') === data, peer: !!await fs.stat(path.join(peer, 'package.json')).catch(() => false) }
  console.log(JSON.stringify(result))
  await fs.writeFile(path.join(root, 'result.json'), JSON.stringify(result, null, 2))
  assert.equal(await fs.readFile(config, 'utf8'), '[]\n')
  assert.equal(await fs.readFile(project, 'utf8'), '隔离作品')
  assert.equal(actual, version)
  assert.equal(final.phase, 'completed')
  assert.ok(result.restarted && result.oldExited && result.peer)
  assert.ok(spec.includes(version))
  const source = path.resolve(profile, spec.slice(5))
  assert.ok((await fs.stat(source)).size > 0)
  const receipt = await json(path.join(data, 'plugin-install-receipts/yuanchuang-offline-latest.json'))
  assert.equal(receipt.version, version)
  assert.equal(receipt.success, true)
  assert.equal(receipt.method, 'targeted')
  // 用独立的 DSH 配置解析升级后的插件。desktop 是 Electron 保留名。
  const probe = path.join(data, 'profiles/etsy-check')
  await fs.mkdir(probe)
  for (const file of ['package.json', 'cordis.patch.yml']) await fs.copyFile(path.join(profile, file), path.join(probe, file))
  await fs.symlink(path.join(profile, 'node_modules'), path.join(probe, 'node_modules'), 'junction')
  const dump = spawnSync(env.ETSY_TEST_EXE, ['--expose-internals', path.join(host, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'), '--profile', 'etsy-check', '--dump-config'], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true, timeout: 30000 })
  assert.equal(dump.status, 0, dump.stderr)
  assert.ok(dump.stdout.includes('@dickpy/dsh-imagegen'))
  console.log('宿主配置解析通过，旧插件、离线安装源和重启回执均已核对')
} finally {
  if (hold.exitCode === null) hold.kill()
}
