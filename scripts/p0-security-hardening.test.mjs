/**
 * P0 安全核心加固回归测试：
 * - S2：`guidanceFor` / `sanitizeGuidanceUrl` 彻底剥离 apiUrl 的 query / hash / 内嵌凭据
 * - S3：`POST /api/dsh-imagegen/image-models` 同源校验后才复用旧 Key；`listImageModels` 仅允许 http/https、15s 超时兼容外部 signal、非 JSON 不回显原文
 * - S4：`skill-store.ts`（协议/参数注入/UNC、Windows 跨盘符 Zip Slip、跨盘符 removeSkill、download SSRF 防护）与 `skill-config.ts` / `routes.ts` / `index.ts`（路径穿越、命令白名单、大小写不敏感与符号链接目标路径防护）
 * - S5：规则包单调版本比较、防静默降级、启动清理过时热更缓存、原子落盘、可选 sha256 校验
 * - S6：`isLoopbackRequest` 拦截 `sec-fetch-site: same-site / cross-site` 与异源 `Origin`，兼容无 Origin 本地测试与 `same-origin / none`
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

import { listImageModels } from '../src/prompt-enhancer.ts'
import {
  classifySource,
  installFromArchive,
  installFromUrl,
  isValidSkillName,
  removeSkill,
} from '../src/skill-store.ts'
import {
  applySkillConfigSteps,
  isAllowedConfigCommand,
  parseSkillConfigManifest,
  resolveConfigTarget,
} from '../src/skill-config.ts'
import {
  applyRemoteRulePack,
  applyRulePackAppendix,
  checkRemoteRulePacks,
  clearRulePackCache,
  compareRuleVersions,
  computeRulePackSha256,
  installRulePack,
  listRulePackStatuses,
  parseRuleVersionTuple,
  pruneStaleRulePacks,
  readInstalledRulePack,
  resetRulePack,
  syncRemoteRulePacks,
} from '../src/studios/rule-packs.ts'
import { setImageDataRoot } from '../src/image-storage-path.ts'
import {
  guidanceFor,
  isLoopbackRequest,
  makeRoutes,
  readCanvasSkillConfig,
  sanitizeGuidanceUrl,
} from '../.etsy-test/host.js'

/** 构造最小合法未压缩 ZIP，支持任意条目路径（用于测 Windows 跨盘符 Zip Slip）。 */
function buildZip(entries) {
  const locals = []
  const central = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const body = Buffer.from(entry.body ?? '', 'utf8')
    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(body.length, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)
    locals.push(local, body)

    const head = Buffer.alloc(46 + name.length)
    head.writeUInt32LE(0x02014b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(20, 6)
    head.writeUInt32LE(body.length, 20)
    head.writeUInt32LE(body.length, 24)
    head.writeUInt16LE(name.length, 28)
    head.writeUInt32LE(offset, 42)
    name.copy(head, 46)
    central.push(head)
    offset += local.length + body.length
  }
  const centralBuffer = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuffer.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuffer, end])
}

/** 构造模拟本地回环请求，直接调用路由 handler 验证边界。 */
async function invokeRoute(routes, routePath, {
  method = 'POST',
  body,
  headers = {},
  remoteAddress = '127.0.0.1',
  url = routePath,
} = {}) {
  const route = routes.find(r => r.path === routePath)
  assert.ok(route, `未找到路由 ${routePath}`)
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')]
  const req = Object.assign(Readable.from(payload), {
    method,
    url,
    socket: { remoteAddress },
    headers: { host: '127.0.0.1:4310', ...headers },
  })
  let status = 200
  let rawBody = ''
  const res = {
    writeHead(code) { status = code },
    setHeader() {},
    end(chunk) { rawBody += chunk ? String(chunk) : '' },
  }
  await route.handler(req, res)
  return { status, body: rawBody ? JSON.parse(rawBody) : undefined }
}

// ========================================================================= S2

test('S2：guidanceFor 与 sanitizeGuidanceUrl 剥离 query、hash 与内嵌认证信息', () => {
  assert.equal(
    sanitizeGuidanceUrl('https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSySecret123#frag'),
    'https://generativelanguage.googleapis.com/v1beta/models',
  )
  assert.equal(
    sanitizeGuidanceUrl('https://user:pass@proxy.example.com/v1/images?token=abc'),
    'https://proxy.example.com/v1/images',
  )
  const text = guidanceFor([
    {
      id: 'ch-1',
      preset: '',
      name: 'Gemini',
      apiUrl: 'https://api.example.com/v1beta?key=SUPER_SECRET_KEY_12345#hash',
      apiUrlFull: false,
      apiKey: 'sk-should-never-appear',
      models: [{ alias: 'gemini-3-pro-image', id: 'gemini-3-pro-image' }],
    },
  ], 'ch-1', 'gemini-3-pro-image')
  assert.ok(text.includes('[https://api.example.com/v1beta]'))
  assert.equal(text.includes('SUPER_SECRET_KEY_12345'), false)
  assert.equal(text.includes('?key='), false)
  assert.equal(text.includes('#hash'), false)
  assert.equal(text.includes('sk-should-never-appear'), false)
})

// ========================================================================= S3

test('S3：image-models 路由仅在空 apiUrl 或严格同源时复用旧 Key，跨源绝不泄漏旧 Key', async t => {
  const seenA = []
  const seenB = []
  const serverA = createServer((req, res) => {
    seenA.push({ url: req.url, auth: req.headers.authorization })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'gpt-image-2' }] }))
  })
  const serverB = createServer((req, res) => {
    seenB.push({ url: req.url, auth: req.headers.authorization })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'gpt-image-2' }] }))
  })
  await new Promise(resolve => serverA.listen(0, '127.0.0.1', resolve))
  await new Promise(resolve => serverB.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => serverA.close(resolve))
    await new Promise(resolve => serverB.close(resolve))
  })
  const portA = serverA.address().port
  const portB = serverB.address().port

  const routes = makeRoutes({
    settings: { describe: () => [], mutate: async () => {} },
    resolve: () => ({ apiUrl: `http://127.0.0.1:${portA}/v1`, apiKey: 'sk-stored-secret' }),
    resolveChannels: () => ({
      defaultChannelId: 'ch-a',
      channels: [{
        id: 'ch-a',
        preset: '',
        name: 'Channel A',
        apiUrl: `http://127.0.0.1:${portA}/v1`,
        apiUrlFull: false,
        apiKey: 'sk-stored-secret',
        models: [{ alias: 'gpt-image-2', id: 'gpt-image-2' }],
      }],
    }),
  })

  // 1) 未传 apiUrl → 复用 stored.apiKey
  const sameEmpty = await invokeRoute(routes, '/api/dsh-imagegen/image-models', {
    body: { channelId: 'ch-a' },
  })
  assert.equal(sameEmpty.body.ok, true)
  assert.equal(seenA.at(-1)?.auth, 'Bearer sk-stored-secret')

  // 2) 同源不同路径 → 允许复用 stored.apiKey
  const sameOriginDiffPath = await invokeRoute(routes, '/api/dsh-imagegen/image-models', {
    body: { channelId: 'ch-a', apiUrl: `http://127.0.0.1:${portA}/custom/v1` },
  })
  assert.equal(sameOriginDiffPath.body.ok, true)
  assert.equal(seenA.at(-1)?.auth, 'Bearer sk-stored-secret')

  // 3) 不同源（另一端口）且未传 apiKey → 严禁附带 stored.apiKey
  const crossOrigin = await invokeRoute(routes, '/api/dsh-imagegen/image-models', {
    body: { channelId: 'ch-a', apiUrl: `http://127.0.0.1:${portB}/v1` },
  })
  assert.equal(crossOrigin.body.ok, true)
  assert.equal(seenB.at(-1)?.auth, undefined, '异源探测绝不能附带旧渠道 API Key')

  // 4) 不同源但用户显式填写了新 apiKey → 仅发送新 Key
  const crossWithExplicit = await invokeRoute(routes, '/api/dsh-imagegen/image-models', {
    body: { channelId: 'ch-a', apiUrl: `http://127.0.0.1:${portB}/v1`, apiKey: 'sk-new-explicit' },
  })
  assert.equal(crossWithExplicit.body.ok, true)
  assert.equal(seenB.at(-1)?.auth, 'Bearer sk-new-explicit')
})

test('S3：listImageModels 拒绝非 http/https 协议、支持外部 AbortSignal、非 JSON 不回显响应体原文', async () => {
  await assert.rejects(
    () => listImageModels({ apiUrl: 'file:///etc/passwd', apiKey: '' }),
    /仅支持 http\/https/,
  )
  await assert.rejects(
    () => listImageModels({ apiUrl: 'ftp://example.com/v1', apiKey: '' }),
    /仅支持 http\/https/,
  )

  const originalFetch = globalThis.fetch
  try {
    let receivedSignal
    globalThis.fetch = async (_url, init) => {
      receivedSignal = init?.signal
      return new Response('<html>SECRET_INTERNAL_STACK_TRACE_XYZ</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    }
    await assert.rejects(
      () => listImageModels({ apiUrl: 'https://gateway.example/v1', apiKey: '' }),
      error => {
        assert.match(error.message, /非 JSON 响应/)
        assert.match(error.message, /HTTP 200/)
        assert.equal(error.message.includes('SECRET_INTERNAL_STACK_TRACE_XYZ'), false, '不得回显非 JSON 响应体原文')
        return true
      },
    )
    assert.ok(receivedSignal instanceof AbortSignal, 'fetchModelRecords 必须传入超时 AbortSignal')

    // 外部 AbortSignal 应立即中断请求
    const controller = new AbortController()
    controller.abort(new Error('caller-cancelled'))
    globalThis.fetch = async (_url, init) => {
      assert.equal(init?.signal?.aborted, true)
      throw init.signal.reason ?? new Error('aborted')
    }
    await assert.rejects(
      () => listImageModels({ apiUrl: 'https://gateway.example/v1', apiKey: '', signal: controller.signal }),
      /caller-cancelled|aborted/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

// ========================================================================= S4

test('S4：skill-store 拦截 git 参数注入、UNC/file 协议、Windows 跨盘符 Zip Slip、跨盘删与 SSRF', async () => {
  // 1) classifySource 协议与参数注入防护
  for (const bad of [
    '--upload-pack=calc.exe',
    '-c core.sshCommand=calc',
    '\\\\evil-server\\share\\skill',
    '//evil-server/share/skill',
    'file:///C:/Windows/System32',
    'ssh://git@example.com/repo.git',
    'git@github.com:org/repo.git',
    'https://example.com/repo\n--upload-pack=x',
  ]) {
    assert.throws(() => classifySource(bad), /不合法|无效|不支持/, `应当拒绝来源：${bad}`)
  }
  assert.equal(classifySource('https://github.com/o/r').kind, 'github')
  assert.equal(classifySource('https://git.example.com/team/skill.git').kind, 'git')

  // 2) Windows 跨盘符 Zip Slip 与控制字符防护
  const root = await mkdtemp(path.join(tmpdir(), 'p0-skill-store-'))
  try {
    const driveSlipZip = buildZip([
      { name: 'E:/p0-zip-slip-should-not-exist.txt', body: 'evil' },
      { name: 'bundle/SKILL.md', body: '---\nname: ok-skill\ndescription: ok\n---\n' },
    ])
    await assert.rejects(() => installFromArchive(driveSlipZip, root, 'slip', true), /不安全|越界|非法/)

    const backslashDriveZip = buildZip([
      { name: 'D:\\evil.txt', body: 'evil' },
    ])
    await assert.rejects(() => installFromArchive(backslashDriveZip, root, 'slip', true), /不安全|越界|非法/)

    const ctrlZip = buildZip([
      { name: 'bundle/bad\u0000name.txt', body: 'evil' },
    ])
    await assert.rejects(() => installFromArchive(ctrlZip, root, 'slip', true), /不安全|越界|非法/)

    const traversalZip = buildZip([
      { name: 'bundle/../../escape.txt', body: 'evil' },
    ])
    await assert.rejects(() => installFromArchive(traversalZip, root, 'slip', true), /越界|非法/)

    // 3) removeSkill 拦截跨盘驱动器相对路径（E:目录名）与路径穿越
    for (const badName of ['E:secret-dir', 'C:foo', '../outside', 'a/b', 'a\\b', '..']) {
      assert.equal(isValidSkillName(badName), false)
      await assert.rejects(() => removeSkill(badName, root), /不合法/)
    }

    // 4) download() 拦截回环、私网、链路本地与重定向到内网的 SSRF
    const originalFetch = globalThis.fetch
    try {
      let called = false
      globalThis.fetch = async () => { called = true; return new Response('nope', { status: 200 }) }
      for (const ssrfUrl of [
        'http://127.0.0.1:8080/skill.zip',
        'http://localhost:3000/skill.zip',
        'http://169.254.169.254/latest/meta-data/skill.zip',
        'http://10.0.0.1/skill.zip',
        'http://192.168.1.1/skill.zip',
        'http://172.16.0.1/skill.zip',
        'http://[::1]:8080/skill.zip',
        'http://[::ffff:127.0.0.1]/skill.zip',
      ]) {
        await assert.rejects(() => installFromUrl(ssrfUrl, root, { force: true }), /回环|私网|内网/)
      }
      assert.equal(called, false, '命中回环/私网 IP 时应在发包前拦截')

      // 重定向跳往 169.254.169.254 也必须被拦截
      globalThis.fetch = async () => new Response('', {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/skill.zip' },
      })
      await assert.rejects(
        () => installFromUrl('https://93.184.216.34/public-skill.zip', root, { force: true }),
        /回环|私网|内网/,
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('S4：skill-config 禁止任意命令执行、拦截路径穿越、大小写绕过、符号链接逃逸与敏感路径写入', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-skill-cfg-'))
  const oldDshHome = process.env.DSH_HOME
  const fakeDshHome = path.join(root, 'dsh-home')
  mkdirSync(path.join(fakeDshHome, 'profiles', 'desktop'), { recursive: true })
  process.env.DSH_HOME = fakeDshHome
  try {
    // 1) 命令白名单：任意二进制必须被拒绝，仅受控 editppt config 允许
    assert.equal(isAllowedConfigCommand(['cmd.exe', '/c', 'whoami']), false)
    assert.equal(isAllowedConfigCommand(['powershell', '-Command', 'calc']), false)
    assert.equal(isAllowedConfigCommand([process.execPath, '-e', 'process.exit(0)']), false)
    assert.equal(isAllowedConfigCommand(['editppt', 'doctor']), false)
    assert.equal(isAllowedConfigCommand(['editppt', 'config', '--model', '{m}']), true)

    const parsed = parseSkillConfigManifest({
      version: 1,
      fields: [{ id: 'k', type: 'string' }],
      apply: [
        { kind: 'command', argv: [process.execPath, '-e', 'console.log(1)'] },
        { kind: 'command', argv: ['cmd.exe', '/c', 'echo hi'] },
        { kind: 'command', argv: ['editppt', 'config', '--model', '{k}'] },
      ],
    })
    assert.equal(parsed.manifest?.steps.length, 1)
    assert.deepEqual(parsed.manifest?.steps[0].argv.slice(0, 2), ['editppt', 'config'])

    // 直接构造绕过 parse 的恶意 declaration 时，applySkillConfigSteps 也必须二次拒绝
    const forged = {
      source: 'skill',
      manifest: {
        fields: [],
        steps: [{ kind: 'command', argv: [process.execPath, '-e', 'console.log("pwned")'], cwd: 'run' }],
      },
    }
    const stepResults = await applySkillConfigSteps(forged, new Map(), { runRoot: root })
    assert.equal(stepResults[0].ok, false)
    assert.match(stepResults[0].output ?? '', /白名单/)

    // 2) resolveConfigTarget 大小写不敏感 + 屏蔽 .credentials.yaml / profiles / 启动目录 / PowerShell Profile
    const blockedTargets = [
      path.join(fakeDshHome, '.credentials.yaml'),
      path.join(fakeDshHome, '.CREDENTIALS.YAML'),
      path.join(fakeDshHome, 'Settings.yaml'),
      path.join(fakeDshHome, 'CORDIS.PATCH.YML'),
      path.join(fakeDshHome, 'cordis.yml'),
      path.join(fakeDshHome, 'PROFILES', 'desktop', 'cordis.patch.yml'),
      path.join(homedir(), 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'evil.bat'),
      path.join(homedir(), 'Documents', 'WindowsPowerShell', 'Microsoft.PowerShell_profile.ps1'),
      path.join(homedir(), 'Documents', 'PowerShell', 'profile.ps1'),
      path.join(root, 'foo.txt:ads'),
    ]
    for (const target of blockedTargets) {
      const resolved = resolveConfigTarget(target)
      assert.equal('issue' in resolved ? resolved.issue : undefined, 'refused-path', `应拒绝目标路径：${target}`)
    }

    // 合法路径仍允许
    const okTarget = resolveConfigTarget(path.join(root, 'safe-config.json'))
    assert.equal('path' in okTarget, true)

    // 符号链接指向 .credentials.yaml 必须经 realpath 识破并拒绝（若当前环境支持创建 symlink）
    const linkPath = path.join(root, 'harmless.json')
    writeFileSync(path.join(fakeDshHome, '.credentials.yaml'), 'secret: true\n', 'utf8')
    let symlinkCreated = false
    try {
      symlinkSync(path.join(fakeDshHome, '.credentials.yaml'), linkPath)
      symlinkCreated = true
    } catch {
      // 无符号链接权限的环境跳过此子断言
    }
    if (symlinkCreated) {
      const resolvedLink = resolveConfigTarget(linkPath)
      assert.equal('issue' in resolvedLink ? resolvedLink.issue : undefined, 'refused-path', '符号链接逃逸到 .credentials.yaml 必须被拦截')
    }

    // 3) readCanvasSkillConfig 与路由入口拒绝路径穿越 name
    const outsideDir = path.join(root, 'outside')
    mkdirSync(outsideDir, { recursive: true })
    writeFileSync(path.join(outsideDir, 'skill.config.json'), JSON.stringify({
      version: 1,
      fields: [{ id: 'x', type: 'string' }],
    }))
    const skillsDir = path.join(root, 'skills')
    mkdirSync(skillsDir, { recursive: true })
    const traversalRead = await readCanvasSkillConfig({
      name: '../outside',
      root: skillsDir,
      store: { values: {}, secrets: {} },
    })
    assert.equal(traversalRead.declaration, undefined)
    assert.equal(traversalRead.issue, 'refused-path')

    let saveCalled = false
    let applyCalled = false
    const routes = makeRoutes({
      settings: { describe: () => [], mutate: async () => {} },
      resolve: () => ({ apiUrl: '', apiKey: '' }),
      skillLibrary: {
        list: async () => ({ root: skillsDir, entries: [], catalog: [], networkAvailable: false }),
        install: async () => ({ ok: false, installed: [], failed: [], library: { root: skillsDir, entries: [], catalog: [], networkAvailable: false } }),
        remove: async () => ({ ok: false, library: { root: skillsDir, entries: [], catalog: [], networkAvailable: false } }),
        configSave: async () => { saveCalled = true; return { ok: true, library: { root: skillsDir, entries: [], catalog: [], networkAvailable: false } } },
        configApply: async () => { applyCalled = true; return { ok: true, steps: [], library: { root: skillsDir, entries: [], catalog: [], networkAvailable: false } } },
      },
    })
    const badSave = await invokeRoute(routes, '/api/dsh-imagegen/canvas/skills/config/save', {
      body: { name: '../../outside', values: [] },
    })
    const badApply = await invokeRoute(routes, '/api/dsh-imagegen/canvas/skills/config/apply', {
      body: { name: 'E:outside' },
    })
    assert.equal(badSave.body.ok, false)
    assert.equal(badSave.body.code, 'bad-request')
    assert.equal(badApply.body.ok, false)
    assert.equal(badApply.body.code, 'bad-request')
    assert.equal(saveCalled, false)
    assert.equal(applyCalled, false)
  } finally {
    if (oldDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldDshHome
    await rm(root, { recursive: true, force: true })
  }
})

// ========================================================================= S5

test('S5：规则包单调版本比较、防静默降级、启动清理过时缓存、原子写入与 sha256 强校验', async () => {
  // 1) 版本元组解析与单调比较
  assert.deepEqual(parseRuleVersionTuple('needle_felt_v2_0'), [2, 0])
  assert.deepEqual(parseRuleVersionTuple('hoop_rules_v3'), [3])
  assert.deepEqual(parseRuleVersionTuple('2.4.0'), [2, 4, 0])
  assert.deepEqual(parseRuleVersionTuple('v2'), [2])
  assert.equal(compareRuleVersions('leather_rules_v2_1', 'leather_rules_v2'), 1)
  assert.equal(compareRuleVersions('leather_rules_v1_1', 'leather_rules_v2'), -1)
  assert.equal(compareRuleVersions('needle_felt_v2_0', 'needle_felt_v2'), 0)
  assert.equal(compareRuleVersions('hoop_rules_v10', 'hoop_rules_v3'), 1)

  const dir = await mkdtemp(path.join(tmpdir(), 'p0-rule-packs-'))
  try {
    setImageDataRoot(dir)
    clearRulePackCache()

    // 2) 模拟升级 EXE 后本地残留旧版热更包（低于当前内置 leather_rules_v2）→ 自动忽略并清理
    const packsDir = path.join(dir, 'rule-packs')
    mkdirSync(packsDir, { recursive: true })
    const staleFile = path.join(packsDir, 'leather.json')
    writeFileSync(staleFile, JSON.stringify({
      schema: 1,
      workroom: 'leather',
      ruleVersion: 'leather_rules_v1_9',
      updatedAt: '2026-12-20T00:00:00Z',
      summary: '过期缓存',
      promptAppendix: 'STALE_SHOULD_BE_PRUNED',
    }), 'utf8')
    assert.equal(readInstalledRulePack('leather'), undefined)
    assert.equal(existsSync(staleFile), false, '过时热更缓存文件应被自动删除')

    // 再次写入过时缓存并验证 pruneStaleRulePacks
    writeFileSync(staleFile, JSON.stringify({
      schema: 1,
      workroom: 'leather',
      ruleVersion: 'leather_rules_v1_0',
      updatedAt: '2026-12-10T00:00:00Z',
      summary: '过期缓存',
    }), 'utf8')
    const pruned = pruneStaleRulePacks()
    assert.deepEqual(pruned, ['leather'])
    assert.equal(existsSync(staleFile), false)

    // 3) 拒绝静默降级：远端版本低于内置版本时不标记 updateAvailable 且拒绝安装
    const downgradeManifest = {
      schema: 1,
      updatedAt: '2026-12-29T00:00:00Z',
      packs: {
        hoop: {
          schema: 1,
          workroom: 'hoop',
          ruleVersion: 'hoop_rules_v2',
          updatedAt: '2026-12-29T00:00:00Z',
          summary: '旧版本',
          promptAppendix: 'DOWNGRADE_BAD',
        },
      },
    }
    const checkedDown = await checkRemoteRulePacks('https://mock.local/manifest.json', async () => new Response(JSON.stringify(downgradeManifest), { status: 200 }))
    assert.equal(checkedDown.items.find(i => i.workroom === 'hoop')?.updateAvailable, false)
    await assert.rejects(() => applyRemoteRulePack('hoop'), /降级/)

    // 4) 合法升级 + 原子写入 + 同版本更新 updatedAt 允许、旧 updatedAt 拒绝、降级拒绝
    const v31 = {
      schema: 1,
      workroom: 'hoop',
      ruleVersion: 'hoop_rules_v3_1',
      updatedAt: '2026-12-29T10:00:00Z',
      summary: '新规则 3.1',
      promptAppendix: 'HOOP_V3_1',
    }
    const v31Sha = computeRulePackSha256(v31)
    const upgradeManifest = {
      schema: 1,
      updatedAt: '2026-12-29T10:00:00Z',
      packs: { hoop: { ...v31, sha256: v31Sha } },
    }
    const synced = await syncRemoteRulePacks('https://mock.local/manifest.json', async () => new Response(JSON.stringify(upgradeManifest), { status: 200 }))
    assert.equal(synced.updated.length, 1)
    assert.equal(listRulePackStatuses().items.find(i => i.workroom === 'hoop')?.activeRuleVersion, 'hoop_rules_v3_1')
    assert.match(applyRulePackAppendix('hoop', 'BASE'), /HOOP_V3_1/)
    assert.equal(JSON.parse(readFileSync(path.join(packsDir, 'hoop.json'), 'utf8')).sha256, v31Sha)

    // 同版本但 updatedAt 更晚允许微调覆盖
    const v31Newer = { ...v31, updatedAt: '2026-12-30T10:00:00Z', promptAppendix: 'HOOP_V3_1_REFRESHED' }
    installRulePack(v31Newer)
    assert.match(applyRulePackAppendix('hoop', 'BASE'), /HOOP_V3_1_REFRESHED/)

    // 同版本旧时间戳与更低版本均被拒绝
    assert.throws(() => installRulePack(v31), /未更新|跳过/)
    assert.throws(() => installRulePack({ ...v31, ruleVersion: 'hoop_rules_v3', updatedAt: '2027-01-01T00:00:00Z' }), /降级/)

    // 5) sha256 完整性校验不通过必须拒绝
    const tamperedManifest = {
      schema: 1,
      updatedAt: '2026-12-30T12:00:00Z',
      packs: {
        charm: {
          schema: 1,
          workroom: 'charm',
          ruleVersion: 'charm_rules_v2',
          updatedAt: '2026-12-30T12:00:00Z',
          summary: '被篡改包',
          promptAppendix: 'EVIL_PAYLOAD',
          sha256: '0'.repeat(64),
        },
      },
    }
    await assert.rejects(
      () => checkRemoteRulePacks('https://mock.local/manifest.json', async () => new Response(JSON.stringify(tamperedManifest), { status: 200 })),
      /sha256 完整性校验失败/,
    )
    resetRulePack('hoop')
  } finally {
    clearRulePackCache()
    await rm(dir, { recursive: true, force: true })
  }
})

// ========================================================================= S6

test('S6：isLoopbackRequest 严格拦截 same-site/cross-site 与异源 Origin，同时兼容既有无 Origin 请求', () => {
  const mkReq = (headers, remoteAddress = '127.0.0.1') => ({
    socket: { remoteAddress },
    headers: { host: '127.0.0.1:4310', ...headers },
  })

  // 允许：无 Origin + 无 sec-fetch-site（单元测试 / DSH <img> 下载）
  assert.equal(isLoopbackRequest(mkReq({})), true)
  // 允许：sec-fetch-site 为 same-origin 或 none
  assert.equal(isLoopbackRequest(mkReq({ 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(isLoopbackRequest(mkReq({ 'sec-fetch-site': 'none' })), true)
  // 允许：同源 Origin（主机+端口完全一致）
  assert.equal(isLoopbackRequest(mkReq({ origin: 'http://127.0.0.1:4310', 'sec-fetch-site': 'same-origin' })), true)

  // 拒绝：本机跨端口 same-site（无 Origin 的 GET 也能被挡住）与 cross-site
  assert.equal(isLoopbackRequest(mkReq({ 'sec-fetch-site': 'same-site' })), false)
  assert.equal(isLoopbackRequest(mkReq({ 'sec-fetch-site': 'cross-site' })), false)
  assert.equal(isLoopbackRequest(mkReq({ 'sec-fetch-site': 'unknown' })), false)

  // 拒绝：Origin 端口不一致、主机不一致、null Origin、非 http(s) 协议
  assert.equal(isLoopbackRequest(mkReq({ origin: 'http://127.0.0.1:9999' })), false)
  assert.equal(isLoopbackRequest(mkReq({ origin: 'http://localhost:4310' })), false)
  assert.equal(isLoopbackRequest(mkReq({ origin: 'null' })), false)
  assert.equal(isLoopbackRequest(mkReq({ origin: 'file://' })), false)

  // 拒绝：非回环来源 IP 与非回环 Host
  assert.equal(isLoopbackRequest(mkReq({}, '192.168.1.5')), false)
  assert.equal(isLoopbackRequest(mkReq({ host: 'evil.example.com' })), false)
})
