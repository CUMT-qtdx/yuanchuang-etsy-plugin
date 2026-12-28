// 验证工业级结果图下载器（流式保活、HTTP Range 断点续传、系统代理兜底）、诊断日志落盘与零费用「免费重下原图」闭环。
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  downloadResultImageBuffer, selectWindowsProxyServer, parseProxyUrl, clearRecoverableDownload,
  configureDiagnosticsPersistence, flushDiagnosticsPersistence, recordDiagnostic, listDiagnostics, clearDiagnostics,
  ImageGenError,
} from '../.etsy-test/host.js'
import { fixture, input, pixel } from './etsy-fixture.mjs'

const pngBytes = Buffer.from(pixel, 'base64')
// 构造一个 24KB 的有效 PNG 载荷（带自定义填充数据块），方便验证分块流式与断点续传。
const largePayload = Buffer.concat([pngBytes, Buffer.alloc(24 * 1024, 0x41)])

function listenServer(server) {
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` })
    })
  })
}

function closeServer(server) {
  return new Promise(resolve => server.close(() => resolve()))
}

test('流式活跃保活：持续慢速传输超过建连/空闲阈值仍一次成功，绝不中途误杀', async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(largePayload.length) })
    const chunkSize = Math.ceil(largePayload.length / 6)
    let offset = 0
    const timer = setInterval(() => {
      if (offset >= largePayload.length) {
        clearInterval(timer)
        res.end()
        return
      }
      res.write(largePayload.subarray(offset, offset + chunkSize))
      offset += chunkSize
    }, 80)
  })
  const { baseUrl } = await listenServer(server)
  t.after(() => closeServer(server))

  // 总传输约 480ms，远大于 connectTimeoutMs(250ms) 与 idleTimeoutMs(250ms)，但每块间隔 80ms < 250ms，应一次成功。
  const result = await downloadResultImageBuffer(`${baseUrl}/slow.png`, {
    apiUrl: 'https://api.other.example/v1',
    apiKey: 'sk-should-not-leak',
    connectTimeoutMs: 250,
    idleTimeoutMs: 250,
    maxAttemptMs: 5000,
    totalTimeoutMs: 5000,
    proxyOverride: null,
  })
  assert.equal(result.attempts, 1)
  assert.equal(result.usedProxy, false)
  assert.equal(Buffer.compare(result.buffer, largePayload), 0)
})

test('域名解析多 IP 轮换兼容 Node 20+ lookup({ all: true }) 签名，不抛 ERR_INVALID_IP_ADDRESS', async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(pngBytes.length) })
    res.end(pngBytes)
  })
  const { port } = await listenServer(server)
  t.after(() => closeServer(server))

  // 使用 localhost（非数字 IP）强制触发 resolveAddresses + 自定义 lookup 回调，防止 Node 20+ autoSelectFamily 报错
  const result = await downloadResultImageBuffer(`http://localhost:${port}/domain.png`, {
    apiUrl: 'https://creative.tokenfree.dev',
    apiKey: '',
    connectTimeoutMs: 2000,
    idleTimeoutMs: 2000,
    totalTimeoutMs: 5000,
    proxyOverride: null,
  })
  assert.equal(result.attempts, 1)
  assert.equal(Buffer.compare(result.buffer, pngBytes), 0)
})

test('HTTP Range 断点续传：首段下载半路断流后自动带 Range 续传并完整拼合', async t => {
  const seenRanges = []
  const seenAuth = []
  let hits = 0
  const splitAt = 10240
  const server = http.createServer((req, res) => {
    hits++
    seenRanges.push(req.headers.range ?? '')
    seenAuth.push(req.headers.authorization ?? '')
    if (hits === 1) {
      res.writeHead(200, {
        'content-type': 'image/png',
        'content-length': String(largePayload.length),
        'accept-ranges': 'bytes',
        etag: '"img-v1"',
      })
      res.write(largePayload.subarray(0, splitAt))
      setTimeout(() => { res.destroy() }, 30)
      return
    }
    const m = /^bytes=(\d+)-$/.exec(String(req.headers.range ?? ''))
    assert.ok(m, '第二次尝试应携带 Range 头')
    const start = Number(m[1])
    assert.equal(start, splitAt)
    const rest = largePayload.subarray(start)
    res.writeHead(206, {
      'content-type': 'image/png',
      'accept-ranges': 'bytes',
      'content-range': `bytes ${start}-${largePayload.length - 1}/${largePayload.length}`,
      'content-length': String(rest.length),
      etag: '"img-v1"',
    })
    res.end(rest)
  })
  const { baseUrl } = await listenServer(server)
  t.after(() => closeServer(server))

  const result = await downloadResultImageBuffer(`${baseUrl}/resume.png?signature=secret-sig&expires=999`, {
    apiUrl: baseUrl,
    apiKey: 'sk-never-send-to-presigned',
    connectTimeoutMs: 2000,
    idleTimeoutMs: 2000,
    totalTimeoutMs: 10000,
    proxyOverride: null,
  })
  assert.equal(hits, 2)
  assert.equal(result.resumed, true)
  assert.deepEqual(seenRanges, ['', `bytes=${splitAt}-`])
  assert.deepEqual(seenAuth, ['', ''], '带签名参数的下载链接绝不能附带 API Key')
  assert.equal(Buffer.compare(result.buffer, largePayload), 0)
})

test('系统代理自动兜底：直连失败后自动切代理成功，同时正确解析 Windows ProxyServer 格式', async t => {
  assert.deepEqual(selectWindowsProxyServer('127.0.0.1:10808', 'https:'), { host: '127.0.0.1', port: 10808, source: 'windows-system' })
  assert.deepEqual(selectWindowsProxyServer('http=127.0.0.1:7890;https=127.0.0.1:7891', 'https:'), { host: '127.0.0.1', port: 7891, source: 'windows-system' })
  assert.equal(parseProxyUrl('socks=127.0.0.1:1080', 'windows-system'), undefined)

  let directAttempts = 0
  let proxyAttempts = 0
  // 目标服务端：直连请求返回 503，经代理转发（含自定义标头）返回完整图片
  const originServer = http.createServer((req, res) => {
    if (req.headers['x-via-mock-proxy'] === '1') {
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(pngBytes.length) })
      res.end(pngBytes)
      return
    }
    directAttempts++
    res.writeHead(503, { 'content-type': 'text/plain' })
    res.end('edge throttled')
  })
  const origin = await listenServer(originServer)
  t.after(() => closeServer(originServer))

  const proxyServer = http.createServer((req, res) => {
    proxyAttempts++
    const target = new URL(req.url)
    const fwd = http.request({
      host: target.hostname,
      port: Number(target.port || 80),
      path: `${target.pathname}${target.search}`,
      method: 'GET',
      headers: { ...req.headers, 'x-via-mock-proxy': '1' },
    }, up => {
      res.writeHead(up.statusCode ?? 502, up.headers)
      up.pipe(res)
    })
    fwd.on('error', () => { res.writeHead(502); res.end() })
    fwd.end()
  })
  const proxy = await listenServer(proxyServer)
  t.after(() => closeServer(proxyServer))

  const result = await downloadResultImageBuffer(`${origin.baseUrl}/img.png`, {
    apiUrl: 'https://api.tokenfree.dev/v1',
    apiKey: 'sk-test-secret',
    connectTimeoutMs: 2000,
    idleTimeoutMs: 2000,
    totalTimeoutMs: 10000,
    proxyOverride: proxy.baseUrl,
  })
  assert.equal(directAttempts, 1)
  assert.equal(proxyAttempts, 1)
  assert.equal(result.usedProxy, true)
  assert.equal(Buffer.compare(result.buffer, pngBytes), 0)
})

test('诊断日志脱敏落盘并在重启重新挂载后自动回读', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'etsy-diag-'))
  const filePath = path.join(dir, 'diagnostics.json')
  t.after(async () => {
    configureDiagnosticsPersistence(undefined)
    clearDiagnostics()
    await rm(dir, { recursive: true, force: true })
  })

  clearDiagnostics()
  configureDiagnosticsPersistence(filePath)
  recordDiagnostic({
    phase: 'fetch-result',
    channel: 'TokenFree 香蕉生图（原生）',
    model: '',
    mode: 'result',
    url: 'https://d.tokenfree.dev/downloads/mtask_1/f0000.jpg',
    method: 'GET',
    errorCode: 'ETIMEDOUT',
    message: 'Bearer sk-should-redact-123456789 failed',
    durationMs: 18000,
    hadAuth: false,
  })
  flushDiagnosticsPersistence()

  const raw = await readFile(filePath, 'utf8')
  assert.ok(raw.includes('d.tokenfree.dev'))
  assert.ok(!raw.includes('sk-should-redact-123456789'), '落盘日志绝不能包含明文密钥')

  // 模拟进程重启后清空内存再重新挂载持久化路径
  configureDiagnosticsPersistence(undefined)
  clearDiagnostics()
  assert.equal(listDiagnostics().length, 0)
  configureDiagnosticsPersistence(filePath)
  const reloaded = listDiagnostics()
  assert.equal(reloaded.length, 1)
  assert.equal(reloaded[0].url, 'https://d.tokenfree.dev/downloads/mtask_1/f0000.jpg')
})

test('工作流免费重下原图：不重复触发付费生图、不泄密落盘、补齐 finishedAt 并执行元数据清理', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'etsy-redownload-'))
  let redownloadCalls = 0
  const signedUrl = 'https://d.tokenfree.dev/downloads/mtask_abc/f0000.png?signature=top-secret-sig'
  const f = fixture(root, {
    generate: async () => {
      throw new ImageGenError(
        '模型已返回图片链接，但原链接下载失败（图床拉取超时 · d.tokenfree.dev）。任务可能已计费，未重新提交生图，可点「免费重下原图」重试下载。',
        'image-download-failed',
        { url: signedUrl, apiUrl: 'https://creative.tokenfree.dev/', apiKey: 'sk-secret-key', channelName: 'TokenFree' },
      )
    },
    redownload: async entry => {
      redownloadCalls++
      assert.equal(entry.url, signedUrl)
      return { b64: pixel, mime: 'image/png' }
    },
  })
  await f.workflow.ready
  t.after(async () => {
    await f.workflow.idle()
    f.workflow.dispose()
    await rm(root, { recursive: true, force: true })
  })

  const started = await f.workflow.start(input({ count: 1, autoCheck: false }))
  await f.workflow.idle()
  const failed = await f.workflow.get(started.id)
  const img = failed.images[0]
  assert.equal(img.generation.status, 'failed')
  assert.ok(typeof img.generation.finishedAt === 'number' && img.generation.finishedAt > 0, '失败分支必须记录 finishedAt')
  assert.equal(img.generation.redownloadAvailable, true, '内存快照应暴露可免费重下标示')
  assert.equal(f.counts.generation, 1)

  // 验证磁盘上的 product.json 绝不保存签名 URL、密钥或内部句柄
  const diskRaw = await readFile(path.join(root, started.id, 'product.json'), 'utf8')
  assert.ok(!diskRaw.includes('top-secret-sig'))
  assert.ok(!diskRaw.includes('sk-secret-key'))
  assert.ok(!diskRaw.includes('redownloadAvailable'))

  // 触发零费用「免费重下原图」
  const recovered = await f.workflow.redownloadImage(started.id, img.id)
  assert.equal(redownloadCalls, 1)
  assert.equal(f.counts.generation, 1, '免费重下绝不能再次调用付费生图')
  assert.equal(recovered.images[0].generation.status, 'completed')
  assert.equal(recovered.images[0].generation.redownloadAvailable, undefined)
  assert.equal(recovered.images[0].files.length, 1)
  assert.ok(recovered.images[0].metadata, '重下后的图片同样经过元数据清理管线')
  clearRecoverableDownload(`product:${started.id}:${img.id}`)
})

test('免费重下遇到 HTTP 404/410 过期链接时自动清理句柄，引导用户改走重新生成', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'etsy-redownload-404-'))
  const f = fixture(root, {
    generate: async () => {
      throw new ImageGenError(
        '模型已返回图片链接，但原链接下载失败（图床拉取超时 · d.tokenfree.dev）。任务可能已计费，未重新提交生图。',
        'image-download-failed',
        { url: 'https://d.tokenfree.dev/downloads/expired/f0000.jpg', apiUrl: 'https://creative.tokenfree.dev/', apiKey: 'sk-x' },
      )
    },
    redownload: async () => {
      throw new ImageGenError('模型已返回图片链接，但原链接下载失败（链接已失效或拒绝访问 HTTP 404 · d.tokenfree.dev）。任务可能已计费，未重新提交生图。', 'image-download-failed')
    },
  })
  await f.workflow.ready
  t.after(async () => {
    await f.workflow.idle()
    f.workflow.dispose()
    await rm(root, { recursive: true, force: true })
  })

  const started = await f.workflow.start(input({ count: 1, autoCheck: false }))
  await f.workflow.idle()
  const failed = await f.workflow.get(started.id)
  assert.equal(failed.images[0].generation.redownloadAvailable, true)

  const afterExpired = await f.workflow.redownloadImage(started.id, failed.images[0].id)
  assert.equal(afterExpired.images[0].generation.status, 'failed')
  assert.equal(afterExpired.images[0].generation.redownloadAvailable, undefined, '404 过期后不应继续显示免费重下按钮')
  assert.match(afterExpired.images[0].generation.error, /HTTP 404/)
})
