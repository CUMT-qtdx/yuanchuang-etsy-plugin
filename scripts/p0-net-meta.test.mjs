// P0 元数据合规（S1）、诊断脱敏（S2）、结果下载重定向安全（B13）与响应体读取超时（B14）回归测试。
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { cleanImageMetadata } from '../src/metadata/aimeta.ts'
import { cleanIptc, cleanXmp } from '../src/metadata/rights.ts'
import { cat, encoder, jpegSegment, view } from '../src/metadata/binary.ts'
import {
  clearDiagnostics,
  configureDiagnosticsPersistence,
  flushDiagnosticsPersistence,
  listDiagnostics,
  readResponseText,
  recordDiagnostic,
  redactDiagnosticText,
  sanitizeDiagnosticUrl,
} from '../src/diagnostics-store.ts'
import { generateImage } from '../src/engine.ts'
import {
  downloadResultImageBuffer,
  isPrivateOrLoopbackIp,
  ResultDownloadError,
} from '../src/result-download.ts'
import { source } from './metadata-fixtures.mjs'

const pngPixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZdQAAAAASUVORK5CYII=',
  'base64',
)

function listenOn(server, host = '127.0.0.1') {
  return new Promise(resolve => {
    server.listen(0, host, () => {
      const addr = server.address()
      resolve({ port: addr.port, baseUrl: `http://${host}:${addr.port}` })
    })
  })
}

function closeServer(server) {
  return new Promise(resolve => server.close(() => resolve()))
}

/* --------------------------------------------------------------------------
 * S1：元数据清理（Gemini AI 标识、XMP 命名空间/子树、JPEG EOI 尾随与 MPF 偏移）
 * -------------------------------------------------------------------------- */

test('S1：cleanXmp 剥离 photoshop:Credit/Source 与非白名单 xmlns 并递归过滤嵌套子树', () => {
  const xml = encoder.encode(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
    + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:c2pa="http://c2pa.org/" xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"'
    + ' photoshop:Credit="Made with Google AI" photoshop:Source="Google Imagen" c2pa:manifest="leak">'
    + '<dc:creator><rdf:Seq><rdf:li>Etsy Artisan</rdf:li><rdf:li>Made with Google AI</rdf:li></rdf:Seq></dc:creator>'
    + '<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">Copyright Etsy Artisan</rdf:li></rdf:Alt></dc:rights>'
    + '<c2pa:assertion><rdf:Description dc:rights="Hidden Inside C2PA"/></c2pa:assertion>'
    + '<iptcExt:CopyrightOwner><rdf:Seq><rdf:li><rdf:Description iptcExt:CopyrightOwner="Owner X" c2pa:bad="yes"/></rdf:li></rdf:Seq></iptcExt:CopyrightOwner>'
    + '</rdf:Description></rdf:RDF></x:xmpmeta>',
  )
  const out = cleanXmp(xml)
  assert.ok(out)
  const text = new TextDecoder().decode(out)
  assert.doesNotMatch(text, /Made with Google AI|Google Imagen|photoshop:Credit|photoshop:Source|xmlns:photoshop|xmlns:c2pa|Hidden Inside C2PA|c2pa:bad/i)
  assert.match(text, /Etsy Artisan/)
  assert.match(text, /Copyright Etsy Artisan/)
  assert.equal((text.match(/Owner X/g) ?? []).length, 1, '嵌套 rdf:Description 不得重复输出')
  assert.deepEqual(cleanXmp(out), out, '二次清理必须幂等')
})

test('S1：cleanIptc 剥离 2:110 Credit / 2:115 Source，JPEG 剥离 EOI 后尾随字节并兼容多字节 0xFF MPF', async () => {
  const rec = (r, t, s) => {
    const b = encoder.encode(s)
    const out = new Uint8Array(5 + b.length)
    out[0] = 0x1c; out[1] = r; out[2] = t; view(out).setUint16(3, b.length); out.set(b, 5)
    return out
  }
  const cleanedIptc = cleanIptc(cat(rec(2, 80, 'Author OK'), rec(2, 110, 'Made with Google AI'), rec(2, 115, 'Google AI'), rec(2, 116, 'Copyright OK')))
  assert.ok(cleanedIptc)
  const decoded = new TextDecoder('latin1').decode(cleanedIptc)
  assert.doesNotMatch(decoded, /Made with Google AI|Google AI/)
  assert.match(decoded, /Author OK/)
  assert.match(decoded, /Copyright OK/)

  const baseJpg = await source('base.jpg')
  const withTrailing = cat(baseJpg, encoder.encode('TRAILING_AFTER_FF_D9'))
  const stripped = await cleanImageMetadata(withTrailing)
  assert.equal(stripped.report.status, 'cleaned')
  assert.equal(stripped.data.length, baseJpg.length)
  assert.doesNotMatch(new TextDecoder('latin1').decode(stripped.data), /TRAILING_AFTER_FF_D9/)

  const paddedMpf = cat(
    baseJpg.subarray(0, 2),
    jpegSegment(0xfe, encoder.encode('KEEP_FOR_MPF_OFFSET')),
    new Uint8Array([0xff, 0xff, 0xff]),
    jpegSegment(0xe2, cat(encoder.encode('MPF\0'), new Uint8Array([0x4d, 0x4d, 0x00, 0x2a]))),
    baseJpg.subarray(2),
  )
  const mpfRes = await cleanImageMetadata(paddedMpf)
  assert.equal(mpfRes.report.status, 'uncleaned')
  assert.equal(mpfRes.report.protectedBlocks, 1)
  assert.deepEqual(mpfRes.data, paddedMpf)
})

/* --------------------------------------------------------------------------
 * S2：诊断日志脱敏防签名链接与密钥落盘
 * -------------------------------------------------------------------------- */

test('S2：redactDiagnosticText 覆盖云存储签名参数与 Google/GitHub 密钥，record 强制剥离 URL query/hash', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'p0-diag-'))
  const filePath = path.join(dir, 'diagnostics.json')
  t.after(async () => {
    configureDiagnosticsPersistence(undefined)
    clearDiagnostics()
    await rm(dir, { recursive: true, force: true })
  })

  assert.equal(
    sanitizeDiagnosticUrl('https://cdn.example.com/a/b.png?X-Amz-Signature=secret&foo=bar#hash'),
    'https://cdn.example.com/a/b.png',
  )

  const sample = [
    'https://bucket.s3.amazonaws.com/img.png?X-Amz-Signature=amzsig123&X-Amz-Credential=AKIAEXAMPLE%2F2026&X-Amz-Security-Token=amztok456',
    'https://storage.googleapis.com/b/img.png?X-Goog-Signature=googsig789&X-Goog-Credential=gcred000&GoogleAccessId=svc@proj.iam.gserviceaccount.com',
    'https://oss.example.com/img.png?OSSAccessKeyId=LTAISECRET123&Signature=osssig999',
    'https://cos.example.com/img.png?q-signature=cossig888&sig=azuresig777',
    'x-goog-api-key: AIzaSyA1234567890abcdefghijklmno',
    '{"x-goog-api-key":"my-google-key","authorization":"Basic secret"}',
    'token=ghp_1234567890abcdefghijklmnop',
  ].join('\n')
  const redacted = redactDiagnosticText(sample)
  for (const leaked of [
    'amzsig123', 'AKIAEXAMPLE', 'amztok456', 'googsig789', 'gcred000',
    'svc@proj.iam.gserviceaccount.com', 'LTAISECRET123', 'osssig999',
    'cossig888', 'azuresig777', 'AIzaSyA1234567890abcdefghijklmno',
    'my-google-key', 'ghp_1234567890abcdefghijklmnop',
  ]) {
    assert.ok(!redacted.includes(leaked), `脱敏结果不应包含 ${leaked}`)
  }

  // 写入一条带历史脏 URL 的磁盘文件，重启挂载回读也必须剥离 query/hash
  await writeFile(filePath, JSON.stringify([{
    id: 'legacy-1',
    at: Date.now(),
    phase: 'fetch-result',
    channel: 'Legacy',
    model: '',
    mode: 'result',
    url: 'https://d.tokenfree.dev/old.png?Signature=legacy-secret#frag',
    method: 'GET',
    message: 'x-goog-api-key=AIzaSyLegacy9876543210abcdefghijklm',
    durationMs: 10,
    hadAuth: false,
  }]), 'utf8')

  clearDiagnostics()
  configureDiagnosticsPersistence(filePath)
  const loaded = listDiagnostics()
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].url, 'https://d.tokenfree.dev/old.png')
  assert.ok(!loaded[0].message.includes('AIzaSyLegacy9876543210abcdefghijklm'))

  // engine.ts Gemini 原生与 Chat Completions 错误分支不能把完整签名下载 URL 落盘到诊断日志
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  clearDiagnostics()
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { message: 'failed for https://d.tokenfree.dev/f.png?X-Amz-Signature=leak-amz-sig&custom_sig=leak-custom' },
    candidates: [{ content: { parts: [{ fileData: { fileUri: 'https://d.tokenfree.dev/f.png?secret_param=must-not-persist' } }] } }],
  }), { status: 500, headers: { 'content-type': 'application/json' } })

  await assert.rejects(
    generateImage(
      { apiUrl: 'https://creative.example', apiKey: 'AIzaSyFakeKey1234567890abcdefghijk', protocol: 'gemini-native', channelName: 'GeminiTest' },
      { model: 'gemini-3.1-flash-image', prompt: 'test', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    ),
    err => err.code === 'upstream-rejected' && !err.message.includes('leak-amz-sig'),
  )
  flushDiagnosticsPersistence()
  const persisted = await readFile(filePath, 'utf8')
  assert.ok(!persisted.includes('leak-amz-sig'))
  assert.ok(!persisted.includes('must-not-persist'))
  assert.ok(!persisted.includes('AIzaSyFakeKey1234567890abcdefghijk'))
})

/* --------------------------------------------------------------------------
 * B13：跨域名 301/302 重定向、非法 Location、HTTPS 代理释放与 SSRF 防护
 * -------------------------------------------------------------------------- */

test('B13：isPrivateOrLoopbackIp 准确识别 IPv4/IPv6/映射地址/链路本地与公网地址', () => {
  for (const ip of [
    '127.0.0.1', '127.255.0.1', '10.0.0.1', '172.16.0.1', '172.31.255.254',
    '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1',
    '::ffff:169.254.169.254', '::ffff:10.0.0.5', '64:ff9b::10.0.0.1',
  ]) {
    assert.equal(isPrivateOrLoopbackIp(ip), true, `${ip} 应判定为私网/回环`)
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
    assert.equal(isPrivateOrLoopbackIp(ip), false, `${ip} 应判定为公网`)
  }
})

test('B13：跨域名 301/302 重定向与外层重试均使用新目标 IP，且非法 Location 不崩进程', async t => {
  let targetHits = 0
  const targetServer = http.createServer((req, res) => {
    targetHits++
    if (targetHits === 1) {
      res.writeHead(502, { 'content-type': 'text/plain' })
      res.end('retry me')
      return
    }
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(pngPixel.length) })
    res.end(pngPixel)
  })
  const target = await listenOn(targetServer, '127.0.0.2')
  t.after(() => closeServer(targetServer))

  const sourceServer = http.createServer((req, res) => {
    if (req.url === '/bad') {
      res.writeHead(302, { location: 'http://[::1' })
      res.end()
      return
    }
    res.writeHead(301, { location: `${target.baseUrl}/final.png` })
    res.end()
  })
  const src = await listenOn(sourceServer, '127.0.0.1')
  t.after(() => closeServer(sourceServer))

  const ok = await downloadResultImageBuffer(`${src.baseUrl}/go`, {
    apiUrl: 'https://api.example/v1',
    apiKey: '',
    connectTimeoutMs: 2000,
    idleTimeoutMs: 2000,
    totalTimeoutMs: 10000,
    proxyOverride: null,
  })
  assert.equal(targetHits, 2)
  assert.equal(ok.finalUrl, `${target.baseUrl}/final.png`)
  assert.equal(Buffer.compare(ok.buffer, pngPixel), 0)

  await assert.rejects(
    downloadResultImageBuffer(`${src.baseUrl}/bad`, {
      apiUrl: 'https://api.example/v1',
      apiKey: '',
      connectTimeoutMs: 2000,
      idleTimeoutMs: 2000,
      totalTimeoutMs: 5000,
      proxyOverride: null,
    }),
    err => err instanceof ResultDownloadError && err.stage === 'invalid' && err.recoverable === false,
  )
})

test('B13：防重定向 SSRF 拦截跳往 127.0.0.1 / 169.254.169.254 / [::1] 且不触达私网服务', async t => {
  let touched = 0
  const secretServer = http.createServer((req, res) => {
    touched++
    res.writeHead(200)
    res.end('secret')
  })
  const secret = await listenOn(secretServer, '127.0.0.1')
  t.after(() => closeServer(secretServer))

  for (const targetLoc of [
    `${secret.baseUrl}/internal`,
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:8080/admin',
    'http://10.0.0.1/private.png',
  ]) {
    const proxyServer = http.createServer((req, res) => {
      res.writeHead(302, { location: targetLoc })
      res.end()
    })
    const proxy = await listenOn(proxyServer, '127.0.0.1')
    try {
      await assert.rejects(
        downloadResultImageBuffer('http://cdn.invalid/pic.png', {
          apiUrl: 'https://api.example/v1',
          apiKey: '',
          connectTimeoutMs: 800,
          idleTimeoutMs: 800,
          totalTimeoutMs: 6000,
          proxyOverride: proxy.baseUrl,
        }),
        err => err instanceof ResultDownloadError && err.stage === 'invalid' && err.errorCode === 'REDIRECT_BLOCKED_PRIVATE',
      )
    } finally {
      await closeServer(proxyServer)
    }
  }
  assert.equal(touched, 0)
})

/* --------------------------------------------------------------------------
 * B14：readResponseText 不再 clone 翻倍内存，也不吞掉 TimeoutError/AbortError
 * -------------------------------------------------------------------------- */

test('B14：readResponseText 直接读取 response.text() 不调用 clone()，且原样抛出 TimeoutError/AbortError', async () => {
  let cloneCalled = 0
  const fakeOk = {
    clone() { cloneCalled++; throw new Error('不应调用 response.clone()') },
    text: async () => '{"ok":true}',
  }
  assert.equal(await readResponseText(fakeOk), '{"ok":true}')
  assert.equal(cloneCalled, 0)

  const fakeTimeout = {
    clone() { cloneCalled++; return this },
    text: async () => { throw new DOMException('The operation timed out.', 'TimeoutError') },
  }
  await assert.rejects(readResponseText(fakeTimeout), err => err.name === 'TimeoutError')
  assert.equal(cloneCalled, 0)

  const fakeAbort = {
    clone() { cloneCalled++; return this },
    text: async () => { throw new DOMException('The operation was aborted.', 'AbortError') },
  }
  await assert.rejects(readResponseText(fakeAbort), err => err.name === 'AbortError')
  assert.equal(cloneCalled, 0)
})

test('B14：engine.ts 在 Images / Chat / Qwen / MiniMax 响应体读取超时时准确命中 upstream-timeout 避免误报非 JSON', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch; clearDiagnostics() })
  clearDiagnostics()

  const makeTimeoutResponse = () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    clone() { throw new Error('不应调用 response.clone()') },
    text: async () => { throw new DOMException('The operation timed out.', 'TimeoutError') },
  })

  const cases = [
    {
      name: 'OpenAI Images',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test', protocol: 'images' },
      request: { model: 'gpt-image-2', prompt: 'cat', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    },
    {
      name: 'Chat Completions',
      upstream: { apiUrl: 'https://chat.example/v1', apiKey: 'sk-test', protocol: 'chat-completions' },
      request: { model: 'gemini-3.1-flash-image', prompt: 'cat', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    },
    {
      name: 'Qwen DashScope',
      upstream: { apiUrl: 'https://dashscope.aliyuncs.com/api/v1', apiKey: 'sk-test', protocol: 'images' },
      request: { model: 'qwen-image-plus', prompt: 'cat', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    },
    {
      name: 'MiniMax Native',
      upstream: { apiUrl: 'https://api.minimax.chat/v1', apiKey: 'sk-test', protocol: 'images' },
      request: { model: 'image-01', prompt: 'cat', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    },
  ]

  for (const item of cases) {
    globalThis.fetch = async () => makeTimeoutResponse()
    await assert.rejects(
      generateImage(item.upstream, item.request),
      err => err.code === 'upstream-timeout' && /超时/.test(err.message) && /避免重复扣费/.test(err.message),
      `${item.name} 响应体超时必须报 upstream-timeout 而不是 upstream-invalid`,
    )
  }

  // 异步轮询（ModelScope task）读取响应体超时也应准确命中 upstream-timeout
  let pollStep = 0
  globalThis.fetch = async () => {
    pollStep++
    if (pollStep === 1) {
      return new Response(JSON.stringify({ task_id: 'task-123' }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return makeTimeoutResponse()
  }
  await assert.rejects(
    generateImage(
      { apiUrl: 'https://api-inference.modelscope.cn', apiKey: 'sk-test', protocol: 'images' },
      { model: 'gpt-image-2', prompt: 'cat', mode: 'generate', size: '1:1', quality: '1k', detail: 'auto', n: 1 },
    ),
    err => err.code === 'upstream-timeout' && /轮询超时/.test(err.message) && /避免重复扣费/.test(err.message),
  )
})
