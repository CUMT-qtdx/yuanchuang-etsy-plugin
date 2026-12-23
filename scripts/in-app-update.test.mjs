// 全部使用隔离文件和模拟响应，不调用生图或真实安装进程。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { AppUpdateService, updateHome } from '../src/in-app-update.ts'
import { compareReleaseVersions, releaseInfo, REPOSITORY } from '../src/release-discovery.ts'
import { checkForUpdate, clearUpdateCache } from '../src/updater.ts'
import { PLUGIN_VERSION } from '../src/protocol.ts'
import { nextReleaseVersion } from './release-version.mjs'
const bytes=Buffer.from('MZ-isolated-installer-fixture'),sha=createHash('sha256').update(bytes).digest('hex')
function release(version='2.1.2'){
 const name=`Update-Yuanchuang-Etsy-${version}.exe`
 return {tag_name:'v'+version,body:'新版内容',draft:false,prerelease:false,assets:[{name,size:bytes.length,digest:'sha256:'+sha,browser_download_url:`https://github.com/${REPOSITORY}/releases/download/v${version}/${name}`}]}
}
async function setup(t,extra={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'update-service-test-'))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const app=path.join(root,'DSH','DeepSeek Harness.exe');await fs.mkdir(path.join(root,'DSH/resources/runtime/cli/bin'),{recursive:true});await fs.writeFile(app,'fixture');await fs.writeFile(path.join(root,'DSH/resources/runtime/cli/bin/dsh.cmd'),'fixture')
 await fs.mkdir(path.join(root,'profiles/desktop/node_modules/@dickpy/dsh-imagegen'),{recursive:true});await fs.writeFile(path.join(root,'profiles/desktop/node_modules/@dickpy/dsh-imagegen/package.json'),'{"version":"2.1.1"}')
 const service=new AppUpdateService({dataDirectory:root,application:app,busy:async()=>false,check:async()=>releaseInfo(release(),'2.1.1'),fetchFn:async()=>new Response(bytes),helperPath:new URL('../distribution/windows/Apply-Update.ps1',import.meta.url),...extra})
 return {root,service,app}
}
async function settled(service){for(let i=0;i<200;i++){const s=await service.status();if(s.phase!=='downloading')return s;await new Promise(r=>setTimeout(r,10))}throw Error('下载未结束')}
test('历史后缀与纯数字版本正确比较',()=>{
 for(const[a,b]of [['2.0.0-etsy.10','2.0.0-etsy.9'],['2.0.10-etsy','2.0.0-etsy.9'],['2.1.1','2.0.10-etsy'],['2.1.10','2.1.9'],['2.2.1','2.1.10'],['2.1.1-etsy','2.0.10-etsy'],['2.1.2-etsy','2.1.1-etsy'],['2.1.10-etsy','2.1.9-etsy'],['2.2.1-etsy','2.1.10-etsy']])assert(compareReleaseVersions(a,b)>0)
 assert.equal(compareReleaseVersions('v2.1.1','2.1.1'),0)
})
test('Release 标题加 Etsy 标识后，版本检测、附件地址与校验值保持一致',()=>{
 for(const [current,next] of [['2.0.10-etsy','2.1.1'],['2.1.1','2.1.2'],['2.1.9','2.1.10'],['2.1.10','2.2.1']]){
  const original=release(next),renamed={...original,name:`${next}-etsy`}
  const before=releaseInfo(original,current),after=releaseInfo(renamed,current)
  assert.deepEqual(after,before)
  assert.equal(after.updateAvailable,true)
  assert.equal(after.latestVersion,next)
  assert.equal(after.installer.name,`Update-Yuanchuang-Etsy-${next}.exe`)
  assert.equal(after.installer.sha256,sha)
  assert.equal(releaseInfo(renamed,next).updateAvailable,false)
 }
})
test('只接受该仓库唯一的带校验值EXE；拒绝其他主机和多附件',()=>{
 assert.equal(releaseInfo(release(),'2.1.1').installer.sha256,sha)
 const missing=release();delete missing.assets[0].digest;assert.throws(()=>releaseInfo(missing,'2.1.1'),/SHA-256/)
 const foreign=release();foreign.assets[0].browser_download_url='https://evil.example/file.exe';assert.throws(()=>releaseInfo(foreign,'2.1.1'),/不属于/)
 const extra=release();extra.assets.push({...extra.assets[0],name:'extra.zip'});assert.throws(()=>releaseInfo(extra,'2.1.1'),/单个 EXE/)
})
test('带 Etsy 后缀的正式版本与标题、标签、EXE 保持一致，旧编号仍可升级',()=>{
 const branded={...release('2.1.1-etsy'),name:'2.1.1-etsy'}
 for(const current of ['2.0.0-etsy.9','2.0.10-etsy']){
  const info=releaseInfo(branded,current)
  assert.equal(info.updateAvailable,true)
  assert.equal(info.latestVersion,branded.name)
  assert.equal(info.installer.name,'Update-Yuanchuang-Etsy-2.1.1-etsy.exe')
  assert.ok(info.releaseUrl.endsWith('/v2.1.1-etsy'))
 }
 assert.equal(releaseInfo(branded,'2.1.1-etsy').updateAvailable,false)
 assert.equal(releaseInfo(release('2.1.2-etsy'),'2.1.1-etsy').updateAvailable,true)
})
test('检测缓存支持手动刷新并正确识别新版',async()=>{
 clearUpdateCache();let calls=0;const fetchFn=async url=>{assert.equal(url,`https://api.github.com/repos/${REPOSITORY}/releases/latest`);calls++;return new Response(JSON.stringify(release(nextReleaseVersion(PLUGIN_VERSION))))}
 const first=await checkForUpdate(fetchFn,100);assert.equal(first.updateAvailable,true);await checkForUpdate(fetchFn,101);assert.equal(calls,1);await checkForUpdate(fetchFn,102,true);assert.equal(calls,2)
})
test('真实流读取、文件大小与哈希通过后才进入ready；重复点击不重复下载',async t=>{
 let fetchCount=0;const{service}=await setup(t,{fetchFn:async()=>{fetchCount++;return new Response(new ReadableStream({start(c){c.enqueue(bytes.subarray(0,8));setTimeout(()=>{c.enqueue(bytes.subarray(8));c.close()},40)}}))}})
 await service.download('2.1.2');await service.download('2.1.2');const result=await settled(service);assert.equal(result.phase,'ready');assert.equal(result.receivedBytes,bytes.length);assert.equal(fetchCount,1)
})
test('损坏的下载被拒绝，不启动安装进程',async t=>{
 let launched=0;const{service}=await setup(t,{fetchFn:async()=>new Response(Buffer.from('corrupted')),launch:async()=>{launched++}})
 await service.download('2.1.2');assert.equal((await settled(service)).phase,'failed');await assert.rejects(service.restart('2.1.2'),/请先下载/);assert.equal(launched,0)
})
test('进行中的任务阻止更新，完成后写入受控计划并交接一次',async t=>{
 let busy=true,launched=0,plan
 const{service}=await setup(t,{busy:async()=>busy,launch:async(_helper,file)=>{launched++;plan=JSON.parse(await fs.readFile(file,'utf8'))}})
 await service.download('2.1.2');await settled(service);await assert.rejects(service.restart('2.1.2'),/任务进行中/);assert.equal(launched,0)
 busy=false;assert.equal((await service.restart('2.1.2')).phase,'restarting');assert.equal(plan.version,'2.1.2');assert.equal(plan.sha256,sha);assert.equal(launched,1);await assert.rejects(service.restart('2.1.2'),/已经开始/)
})
test('下载后文件被改动，交接前再次校验并拒绝',async t=>{
 const{service,root}=await setup(t);await service.download('2.1.2');await settled(service)
 const dirs=await fs.readdir(path.join(root,'plugin-updates/yuanchuang/downloads'));await fs.appendFile(path.join(root,'plugin-updates/yuanchuang/downloads',dirs[0],'Update-Yuanchuang-Etsy-2.1.2.exe'),'tamper')
 await assert.rejects(service.restart('2.1.2'),/已变化/)
})
test('下载中断可重新尝试；重启后读到独立进程的结果',async t=>{
 let calls=0;const{service,root}=await setup(t,{fetchFn:async()=>{if(!calls++)throw Error('网络断开');return new Response(bytes)}})
 await service.download('2.1.2');assert.equal((await settled(service)).phase,'failed');await service.download('2.1.2');assert.equal((await settled(service)).phase,'ready')
 const file=path.join(root,'plugin-updates/yuanchuang/state.json');await fs.writeFile(file,'\ufeff'+JSON.stringify({phase:'failed',version:nextReleaseVersion(PLUGIN_VERSION),message:'已恢复旧版',rolledBack:true,receivedBytes:0,totalBytes:0,updatedAt:Date.now()}))
 const other=new AppUpdateService({dataDirectory:root,busy:async()=>false});assert.equal((await other.status()).rolledBack,true)
})
test('升级按实际插件路径定位，不受自定义图片目录或另一个宿主影响', () => {
  const home = path.join(os.tmpdir(), '工作 数据')
  assert.equal(updateHome(path.join(home, 'profiles/desktop/node_modules/@dickpy/dsh-imagegen/lib/index.js'), 'elsewhere'), home)
  assert.equal(updateHome(path.join(home, 'profiles/desktop/node_modules/.pnpm/store/node_modules/@dickpy/dsh-imagegen/lib/index.js')), home)
  assert.equal(updateHome('dev/index.js', home), home)
})
test('重启后按运行版本核实结果，过时的更新交接不会永久锁定按钮', async t => {
  const { root, service } = await setup(t)
  await fs.mkdir(service.root, { recursive: true })
  async function restart(phase, version, age) {
    await fs.writeFile(path.join(service.root, 'state.json'), JSON.stringify({ phase, version, updatedAt: Date.now() - age }))
    return new AppUpdateService({dataDirectory:root,busy:async()=>false}).status()
  }
  const next = nextReleaseVersion(PLUGIN_VERSION)
  assert.equal((await restart('completed', next, 0)).phase, 'failed')
  assert.equal((await restart('installing', next, 1000)).phase, 'installing')
  assert.equal((await restart('restarting', next, 100000)).phase, 'failed')
  assert.equal((await restart('failed', PLUGIN_VERSION, 100000)).phase, 'completed')
  // 当前版本已高于历史 completed 记录（如手动跑新版 EXE 安装）时，自动清掉旧版本“已更新到 2.1.8-etsy”提示。
  const stale = await restart('completed', '2.1.8-etsy', 1000)
  assert.equal(stale.phase, 'idle')
  assert.equal(stale.message, undefined)
  const persisted = JSON.parse(await fs.readFile(path.join(service.root, 'state.json'), 'utf8'))
  assert.equal(persisted.phase, 'idle')
})
test('更新交接脚本强杀残留进程时容忍已自行退出的子进程，不因竞态中断回滚',async()=>{
 const script=await fs.readFile(new URL('../distribution/windows/Apply-Update.ps1',import.meta.url),'utf8')
 assert.doesNotMatch(script,/Stop-Process[^\r\n]*-ErrorAction\s+Stop/i,'Stop-Process 不应使用 -ErrorAction Stop 导致已退出子进程抛致命错误')
 assert.match(script,/Stop-Process\s+-Id\s+\$p\.ProcessId\s+-Force\s+-ErrorAction\s+SilentlyContinue/)
 assert.match(script,/DSH 未能完全退出，安装未开始/)
})
