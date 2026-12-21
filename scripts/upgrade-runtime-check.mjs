// 仅使用 upgrade-check 的隔离目录，以真实 DSH Web 宿主加载安装结果，读取服务端和前端版本。
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const [, , root, host] = process.argv
const data = path.join(root, '测试 数据')
const { version, actual } = JSON.parse(await fs.readFile(path.join(root, 'result.json'), 'utf8'))
assert.equal(version, actual)
assert.equal(await fs.readFile(path.join(data, 'dsh-imagegen/历史.txt'), 'utf8'), '隔离作品')
const app = spawn(path.join(host, 'DeepSeek Harness.exe'), [
  '--expose-internals', path.join(host, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'),
  '--profile', 'etsy-check', '--host', '127.0.0.1', '--port', '0', '--no-open',
], { cwd: root, windowsHide: true, env: { ...process.env, DSH_HOME: data, ELECTRON_RUN_AS_NODE: '1', APPDATA: path.join(root, 'appdata'), LOCALAPPDATA: path.join(root, 'localappdata') } })
let output = ''
for (const stream of [app.stdout, app.stderr]) stream.on('data', chunk => { output += chunk.toString() })
try {
  for (let i = 0; i < 200 && !output.match(/http:\/\/127\.0\.0\.1:\d+/) && app.exitCode === null; i++) await wait(100)
  const origin = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  if (!origin) throw new Error('隔离宿主没有监听本地端口 ' + (output.match(/(?:Error|Failed)[^\n]{0,160}/i)?.[0] ?? ''))
  const request = async (route, post = false) => {
    const response = await fetch(origin + route, { method: post ? 'POST' : 'GET', headers: { origin, referer: origin + '/', 'content-type': 'application/json' }, body: post ? '{"force":true}' : undefined, signal: AbortSignal.timeout(20000) })
    assert.equal(response.status, 200, route + ' HTTP ' + response.status)
    return post ? response.json() : response.text()
  }
  const status = await request('/api/dsh-imagegen/update/status', true)
  assert.equal(status.ok, true)
  assert.equal(status.progress.version, version)
  assert.equal(status.progress.phase, 'completed')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    const entry = output.match(/http:\/\/127\.0\.0\.1:\d+[^\s\x1b]*/)?.[0]
    assert.equal(new URL(entry).origin, origin)
    const client = page.waitForResponse(async response => response.url().startsWith(origin + '/plugins/')
      && response.headers()['content-type']?.startsWith('text/javascript') && (await response.text()).includes(version), { timeout: 15000 })
    await page.goto(entry)
    await client
    // 空白配置会显示首次登录提示，直接核对宿主预加载的工作台组件，不触及账户。
    await page.getByText('元创 Etsy Studio', { exact: true }).first().waitFor({ state: 'attached', timeout: 8000 })
    await page.getByText(version, { exact: true }).first().waitFor({ state: 'attached', timeout: 8000 })
  } finally { await browser.close() }
  const check = await request('/api/dsh-imagegen/update/check', true)
  assert.equal(check.ok, true, check.message)
  assert.equal(check.update.currentVersion, version)
  const evidence = { running: check.update.currentVersion, latest: check.update.latestVersion, clientVersion: version, state: status.progress.phase }
  console.log(JSON.stringify(evidence))
  await fs.writeFile(path.join(root, 'runtime.json'), JSON.stringify(evidence, null, 2))
} finally {
  if (app.exitCode === null) app.kill()
}
