// 仅替换已登记的元创插件，不让其他插件的缓存或离线包参与升级。
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { load, dump, JSON_SCHEMA } from 'js-yaml'
import { x as unpack } from 'tar'

const name = '@dickpy/dsh-imagegen'
const [, , data, bundle, manifestPath, backup] = process.argv
const profile = path.join(data, 'profiles', 'desktop')
const modules = path.join(profile, 'node_modules')
const target = path.join(modules, name)
const read = async file => (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')
const json = async file => JSON.parse(await read(file))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const unix = file => file.replaceAll('\\', '/')
const optional = async file => fs.lstat(file).catch(error => { if (error.code !== 'ENOENT') throw error })
const parse = text => load(text, { schema: JSON_SCHEMA })
const inside = (base, file) => {
  const relative = path.relative(base, file)
  return !!relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)
}
async function rename(from, to) {
  // 杀毒扫描、索引服务短暂占用文件时只重试本次重命名。
  for (let i = 0; ; i++) {
    try { await fs.rename(from, to); return } catch (error) {
      if (i >= 12 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
      await wait(250)
    }
  }
}
async function replace(file, bytes) {
  const temp = file + '.' + randomUUID() + '.tmp'
  await fs.writeFile(temp, bytes, { flag: 'wx' })
  try { await rename(temp, file) } finally { await fs.unlink(temp).catch(() => {}) }
}
async function main() {
  const manifest = await json(manifestPath)
  if (path.basename(bundle) !== manifest.package || !inside(path.join(data, 'plugin-packages', 'yuanchuang'), bundle)
    || !inside(path.join(data, 'plugin-backups'), backup)) throw new Error('安装目录校验失败')
  const bytes = await fs.readFile(bundle)
  if (hash(bytes) !== manifest.sha256) throw new Error('本地离线包校验失败')
  const metadata = await json(path.join(profile, 'package.json'))
  const old = await json(path.join(target, 'package.json'))
  if (old.name !== name || !metadata.dependencies?.[name]) throw new Error('未找到已登记的元创插件')
  const oldEntry = await fs.lstat(target)
  const moduleRoot = await fs.realpath(modules)
  if (!inside(moduleRoot, await fs.realpath(path.dirname(target)))) throw new Error('插件上级目录超出桌面配置范围')
  if (!oldEntry.isSymbolicLink() && !oldEntry.isDirectory()) throw new Error('原插件目录异常')
  const specifier = 'file:' + unix(path.resolve(bundle))
  const version = 'file:' + unix(path.relative(profile, bundle))
  const newKey = name + '@' + version
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  const files = []
  const updateFile = async (rel, fn, isJson = false) => {
    const file = path.join(profile, rel)
    const stat = await optional(file)
    if (!stat && rel !== 'package.json') return
    if (!stat?.isFile() || !inside(await fs.realpath(profile), await fs.realpath(file))) throw new Error('配置文件路径异常 ' + rel)
    const before = await fs.readFile(file)
    const text = before.toString('utf8').replace(/^\uFEFF/, '')
    const asJson = isJson || text.trimStart().startsWith('{')
    const obj = asJson ? JSON.parse(text) : parse(text)
    if (!fn(obj)) return
    const after = asJson ? JSON.stringify(obj, null, 2) + '\n' : dump(obj, { schema: JSON_SCHEMA, lineWidth: -1, noRefs: true, noCompatMode: true })
    if (!isDeepStrictEqual(asJson ? JSON.parse(after) : parse(after), obj)) throw new Error('无法保留原有配置 ' + rel)
    const copy = path.join(backup, 'profile', rel)
    await fs.mkdir(path.dirname(copy), { recursive: true })
    await fs.writeFile(copy, before, { flag: 'wx' })
    files.push({ file, before, after })
  }
  await updateFile('package.json', obj => {
    obj.dependencies[name] = specifier
    const bundles = obj.dsh?.profile?.bundles
    if (Array.isArray(bundles) && !bundles.includes(name)) bundles.push(name)
    return true
  }, true)
  for (const rel of ['pnpm-lock.yaml', 'node_modules/.pnpm/lock.yaml']) {
    await updateFile(rel, lock => {
      const deps = lock.importers?.['.']?.dependencies
      if (!deps || !lock.packages || !lock.snapshots) throw new Error('请先更新 DeepSeek Harness，当前锁文件格式不兼容')
      const previousKey = name + '@' + deps[name]?.version
      if (previousKey.startsWith(name + '@file:')) {
        delete lock.packages[previousKey]
        delete lock.snapshots[previousKey]
      }
      deps[name] = { specifier, version }
      lock.packages[newKey] = { resolution: { integrity, tarball: version }, version: manifest.version, bundledDependencies: Object.keys(manifest.bundledDependencies) }
      lock.snapshots[newKey] = {}
      return true
    })
  }
  await updateFile('node_modules/.modules.yaml', obj => {
    const locations = obj.hoistedLocations
    if (!locations) return false
    const key = Object.keys(locations).find(k => k.startsWith(name + '@') && locations[k].some(x => unix(x) === 'node_modules/' + name))
    if (!key) return false
    const paths = locations[key]
    delete locations[key]
    locations[newKey] = paths
    return true
  })
  async function verify(dir) {
    const pkg = await json(path.join(dir, 'package.json'))
    if (pkg.name !== name || pkg.version !== manifest.version) throw new Error('插件版本未切换')
    for (const [file, digest] of Object.entries(manifest.files)) {
      if (!/^lib\/[\w.-]+\.js$/.test(file) || hash(await fs.readFile(path.join(dir, file))) !== digest) throw new Error('插件文件校验失败 ' + file)
    }
    for (const [dependency, expected] of Object.entries(manifest.bundledDependencies)) {
      if ((await json(path.join(dir, 'node_modules', dependency, 'package.json'))).version !== expected) throw new Error('离线依赖版本不匹配 ' + dependency)
    }
    await fs.access(path.join(dir, 'distribution/windows/Apply-Update.ps1'))
  }
  const stage = await fs.mkdtemp(path.join(path.dirname(target), '.yuanchuang-'))
  const saved = path.join(backup, 'previous-plugin')
  let moved = false, installed = false
  const written = []
  try {
    await unpack({ cwd: stage, file: bundle, strict: true, preservePaths: false, filter: (file, entry) => {
      if (!(file === 'package' || file.startsWith('package/')) || !['File', 'Directory'].includes(entry.type) || file.split('/').includes('..')) throw new Error('离线包包含异常文件')
      return true
    } })
    const next = path.join(stage, 'package')
    await verify(next)
    for (const file of files) if (!(await fs.readFile(file.file)).equals(file.before)) throw new Error('插件配置正在被修改，请退出后重试')
    // 只移动目录入口，不沿旧版 pnpm 链接改写共享文件。
    await rename(target, saved)
    moved = true
    await rename(next, target)
    installed = true
    for (const file of files) {
      await replace(file.file, file.after)
      written.push(file)
    }
    await verify(target)
    if ((await json(path.join(profile, 'package.json'))).dependencies[name] !== specifier) throw new Error('离线安装源没有切换')
    console.log(`元创插件 ${old.version} → ${manifest.version}，程序文件、安装源和依赖已核对`)
  } catch (error) {
    const failures = []
    for (const file of written.reverse()) await replace(file.file, file.before).catch(e => failures.push(e))
    if (installed) await rename(target, path.join(backup, 'failed-plugin')).catch(e => failures.push(e))
    if (moved) await rename(saved, target).catch(e => failures.push(e))
    if (failures.length) throw new Error('恢复旧版时文件被占用，备份位于 ' + backup)
    throw error
  } finally {
    if (path.dirname(stage) === path.dirname(target) && path.basename(stage).startsWith('.yuanchuang-')) await fs.rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}
main().catch(error => {
  console.error('元创插件更新未完成', error.code ?? '', error.message)
  process.exitCode = 1
})
