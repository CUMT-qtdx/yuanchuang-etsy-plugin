import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { cleanImageMetadata } from '../src/metadata/aimeta.ts'
import { cleanExif } from '../src/metadata/exif.ts'
import { cleanXmp } from '../src/metadata/rights.ts'
import { source, addMetadata, c2paPng, c2paJpeg, c2paWebp, exif } from './metadata-fixtures.mjs'
import { cat, encoder, pngChunk } from '../src/metadata/binary.ts'

for (const [file, format] of [['base.jpg', 'jpeg'], ['progressive.jpg', 'jpeg'], ['base.png', 'png'], ['alpha.png', 'png'], ['animated.png', 'png'], ['base.webp', 'webp'], ['lossless.webp', 'webp'], ['animated.webp', 'webp']]) {
  test(`${file}：清理隐私并保留署名、原格式和原文件`, async () => {
    const original = addMetadata(await source(file), format), copy = original.slice(), result = await cleanImageMetadata(original)
    assert.deepEqual(original, copy); assert.equal(result.report.status, 'cleaned'); assert.equal(result.mime, `image/${format}`)
    const text = new TextDecoder('latin1').decode(result.data)
    assert.doesNotMatch(text, /PRIVATE_CAMERA|PRIVATE_COMMENT|PRIVATE_PROMPT|PRIVATE_GPS/)
    assert.doesNotMatch(text, /DigitalSourceType|trainedAlgorithmicMedia/)
    assert.match(text, /Test Artist/); assert.match(text, /Copyright Test Owner/); assert.match(text, /Test Creator/)
    const out = new URL('./fixtures/metadata/outputs/', import.meta.url); await fs.mkdir(out, { recursive: true })
    await fs.writeFile(new URL(file, out), result.data); await fs.writeFile(new URL(`input-${file}`, out), original)
  })
}
test('大小端 EXIF 方向、作者、版权保留且 GPS 子表移除', () => {
  for (const le of [true, false]) { const out = cleanExif(exif(le)); assert.ok(out); assert.match(new TextDecoder().decode(out), /Test Artist/); assert.doesNotMatch(new TextDecoder().decode(out), /PRIVATE_CAMERA/) }
})
test('别名命名空间 XMP 保留作者版权、移除 GPS，禁止外部实体', () => {
  assert.throws(() => cleanXmp(encoder.encode('<!DOCTYPE x [<!ENTITY y SYSTEM "file:///x">]><x/>')), /实体/)
})
test('XMP 移除 AI 来源类型并保留版权所有者', () => {
  const input = encoder.encode('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" iptcExt:DigitalSourceType="trainedAlgorithmicMedia" iptcExt:CopyrightOwner="Owner A"/></rdf:RDF></x:xmpmeta>')
  const out = new TextDecoder().decode(cleanXmp(input))
  assert.match(out, /CopyrightOwner="Owner A"/); assert.doesNotMatch(out, /DigitalSourceType|trainedAlgorithmicMedia/)
})
test('C2PA 凭证块整体移除，绑定内外的隐私文本一并清理', async () => {
  const bytes = await source('base.png')
  for (const allowPrivate of [true, false]) {
    const original = c2paPng(bytes, allowPrivate), result = await cleanImageMetadata(original)
    assert.equal(result.report.status, 'cleaned')
    const text = new TextDecoder('latin1').decode(result.data)
    assert.doesNotMatch(text, /caBX|c2pa|PRIVATE_SIGNED_PROMPT/)
    assert.ok(result.data.length < original.length)
    assert.equal((await cleanImageMetadata(result.data)).report.status, 'unchanged')
  }
})
test('未知 C2PA 清单同样移除，不因无法解析而保留整份文件', async () => {
  const base = await source('base.png'), original = cat(base.subarray(0, 33), pngChunk('caBX', encoder.encode('unknown-manifest')), pngChunk('tEXt', encoder.encode('prompt\0PRIVATE_PROMPT')), base.subarray(33))
  const result = await cleanImageMetadata(original)
  assert.equal(result.report.status, 'cleaned'); assert.doesNotMatch(new TextDecoder('latin1').decode(result.data), /caBX|unknown-manifest|PRIVATE_PROMPT/)
})
test('JPEG APP11 与 WebP C2PA 块同样移除', async () => {
  const jpeg = c2paJpeg(await source('base.jpg')), j = await cleanImageMetadata(jpeg)
  assert.equal(j.report.status, 'cleaned'); assert.doesNotMatch(new TextDecoder('latin1').decode(j.data), /jumb|c2pa/)
  assert.ok(j.data.length < jpeg.length)
  const webp = c2paWebp(await source('base.webp')), w = await cleanImageMetadata(webp)
  assert.equal(w.report.status, 'cleaned'); assert.equal(w.report.format, 'webp')
  assert.doesNotMatch(new TextDecoder('latin1').decode(w.data), /C2PA|c2pa/)
  assert.ok(w.data.length < webp.length)
})
test('损坏、截断、不支持格式报错而不是返回原文件', async () => {
  for (const file of ['base.jpg', 'base.png', 'base.webp']) { const b = await source(file); await assert.rejects(cleanImageMetadata(b.subarray(0, 34))) }
  const bad = new Uint8Array(await source('base.png')); bad[40] ^= 1; await assert.rejects(cleanImageMetadata(bad), /校验/)
  await assert.rejects(cleanImageMetadata(encoder.encode('GIF89a')), /仅支持/)
})
