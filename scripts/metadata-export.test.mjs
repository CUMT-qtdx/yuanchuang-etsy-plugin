import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { cleanImageMetadata } from '../src/metadata/aimeta.ts'
import { cleanExif } from '../src/metadata/exif.ts'
import { cleanIptc, cleanPhotoshop, cleanXmp } from '../src/metadata/rights.ts'
import { source, addMetadata, c2paPng, c2paJpeg, c2paWebp, exif } from './metadata-fixtures.mjs'
import { cat, encoder, jpegSegment, pngChunk, view } from '../src/metadata/binary.ts'

for (const [file, format] of [['base.jpg', 'jpeg'], ['progressive.jpg', 'jpeg'], ['base.png', 'png'], ['alpha.png', 'png'], ['animated.png', 'png'], ['base.webp', 'webp'], ['lossless.webp', 'webp'], ['animated.webp', 'webp']]) {
  test(`${file}：清理隐私/AI 标识与 PNG 文本块，保留原格式、方向与白名单结构`, async () => {
    const original = addMetadata(await source(file), format), copy = original.slice(), result = await cleanImageMetadata(original)
    assert.deepEqual(original, copy); assert.equal(result.report.status, 'cleaned'); assert.equal(result.mime, `image/${format}`)
    const text = new TextDecoder('latin1').decode(result.data)
    assert.doesNotMatch(text, /PRIVATE_CAMERA|PRIVATE_COMMENT|PRIVATE_PROMPT|PRIVATE_GPS/)
    assert.doesNotMatch(text, /DigitalSourceType|trainedAlgorithmicMedia/)
    if (format === 'png') {
      // #16：PNG Author/Copyright 文本块全部剥离，不再按键名放行
      assert.doesNotMatch(text, /Test PNG Author|Copyright PNG Owner/)
    }
    assert.match(text, /Test Artist/); assert.match(text, /Copyright Test Owner/); assert.match(text, /Test Creator/)
    const out = new URL('./fixtures/metadata/outputs/', import.meta.url); await fs.mkdir(out, { recursive: true })
    await fs.writeFile(new URL(file, out), result.data); await fs.writeFile(new URL(`input-${file}`, out), original)
  })
}

test('大小端 EXIF 方向、作者、版权保留且 GPS 子表移除；含重复 tag、未知类型或坏字段时跳过异常仍保住 Orientation', () => {
  for (const le of [true, false]) {
    const out = cleanExif(exif(le))
    assert.ok(out)
    assert.match(new TextDecoder().decode(out), /Test Artist/)
    assert.doesNotMatch(new TextDecoder().decode(out), /PRIVATE_CAMERA/)
  }
  // 构造含重复 0x112、未知 type=99 与合法 Orientation=6 的畸形 EXIF
  const b = new Uint8Array(8 + 2 + 3 * 12 + 4), v = view(b)
  b.set([73, 73, 42, 0]); v.setUint32(4, 8, true); v.setUint16(8, 3, true)
  // entry 0: 合法 Orientation = 6
  v.setUint16(10, 0x112, true); v.setUint16(12, 3, true); v.setUint32(14, 1, true); v.setUint16(18, 6, true)
  // entry 1: 重复 Orientation = 3（应跳过）
  v.setUint16(22, 0x112, true); v.setUint16(24, 3, true); v.setUint32(26, 1, true); v.setUint16(30, 3, true)
  // entry 2: 未知 type = 99（应跳过）
  v.setUint16(34, 0x10f, true); v.setUint16(36, 99, true); v.setUint32(38, 1, true); v.setUint16(42, 1, true)
  const cleaned = cleanExif(b)
  assert.ok(cleaned)
  const cv = view(cleaned)
  assert.equal(cv.getUint16(8, true), 1)
  assert.equal(cv.getUint16(10, true), 0x112)
  assert.equal(cv.getUint16(18, true), 6)
  // 头部完全损坏的 EXIF 返回 undefined 整段丢弃，不抛错
  assert.equal(cleanExif(encoder.encode('Exif\0\0BROKEN_HEADER')), undefined)
})

test('异常 XMP（DOCTYPE/非 UTF-8/属性重复/标签不匹配）与异常 APP13/IPTC 一律返回 undefined 整段丢弃，不阻断导出', async () => {
  assert.equal(cleanXmp(encoder.encode('<!DOCTYPE x [<!ENTITY y SYSTEM "file:///x">]><x/>')), undefined)
  assert.equal(cleanXmp(new Uint8Array([0xff, 0xfe, 0xfd])), undefined)
  assert.equal(cleanXmp(encoder.encode('<x a="1" a="2"/>')), undefined)
  assert.equal(cleanXmp(encoder.encode('<x><y></x>')), undefined)
  assert.equal(cleanPhotoshop(encoder.encode('UnknownAPP13\0\0payload')), undefined)
  assert.equal(cleanIptc(new Uint8Array([0x00, 0x02, 0x50, 0x00, 0x01, 0x41])), undefined)

  const baseJpg = await source('base.jpg')
  const dirtyJpg = cat(
    baseJpg.subarray(0, 2),
    jpegSegment(0xe1, cat(encoder.encode('Exif\0\0'), encoder.encode('GARBAGE_EXIF'))),
    jpegSegment(0xe1, cat(encoder.encode('http://ns.adobe.com/xap/1.0/\0'), encoder.encode('<!DOCTYPE x><bad>'))),
    jpegSegment(0xed, encoder.encode('UnknownAPP13\0SECRET_AI_APP13')),
    baseJpg.subarray(2),
  )
  const cleaned = await cleanImageMetadata(dirtyJpg)
  assert.equal(cleaned.report.status, 'cleaned')
  assert.doesNotMatch(new TextDecoder('latin1').decode(cleaned.data), /GARBAGE_EXIF|DOCTYPE|SECRET_AI_APP13/)
  assert.equal((await cleanImageMetadata(cleaned.data)).report.status, 'unchanged')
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

test('#1/#8/#9/#15/#16 PNG 旧式 raw profile、损坏 zTXt、Source/Author AI 文本与 IEND 尾随字节均直接剥离并保留 ICC', async () => {
  const base = await source('base.png')
  const icc = pngChunk('iCCP', cat(encoder.encode('sRGB\0'), new Uint8Array([0]), deflateSync(encoder.encode('ICC_DATA'))))
  const rawExif = pngChunk('tEXt', encoder.encode('Raw profile type exif\0\nexif\n      12\n457869660000\n'))
  const rawIptc = pngChunk('tEXt', encoder.encode('Raw profile type iptc\0\niptc\n      12\n3842494d0404\n'))
  const rawXmp = pngChunk('tEXt', encoder.encode('Raw profile type xmp\0\nxmp\n      12\n3c783a786d70\n'))
  const aiSource = pngChunk('tEXt', encoder.encode('Source\0Made with Gemini AI'))
  const aiAuthor = pngChunk('tEXt', encoder.encode('Author\0AI Generator Bot'))
  // 故意构造损坏的 deflate zTXt（XML:com.adobe.xmp），确保 DecompressionStream 报错不会空消息放行也不阻断导出
  const brokenZtxt = pngChunk('zTXt', cat(encoder.encode('XML:com.adobe.xmp\0'), new Uint8Array([0, 0xde, 0xad, 0xbe, 0xef])))
  const longKey = pngChunk('tEXt', encoder.encode('K'.repeat(90) + '\0BAD_KEY_DATA'))
  const trailing = encoder.encode('PNG_TRAILING_GARBAGE_AFTER_IEND')
  const original = cat(base.subarray(0, 33), icc, rawExif, rawIptc, rawXmp, aiSource, aiAuthor, brokenZtxt, longKey, base.subarray(33), trailing)

  const result = await cleanImageMetadata(original)
  assert.equal(result.report.status, 'cleaned')
  const text = new TextDecoder('latin1').decode(result.data)
  assert.doesNotMatch(text, /Raw profile type|Made with Gemini AI|AI Generator Bot|BAD_KEY_DATA|PNG_TRAILING_GARBAGE|XML:com\.adobe\.xmp/i)
  assert.match(text, /iCCP/)
  assert.equal((await cleanImageMetadata(result.data)).report.status, 'unchanged')
})

test('#2/#17 JPEG 扩展 XMP 与含 copyright/AI 字样的 COM 注释全部剥离，同时保留 APP2 ICC', async () => {
  const base = await source('base.jpg')
  const icc = jpegSegment(0xe2, encoder.encode('ICC_PROFILE\0\x01\x01FAKE_ICC_BYTES'))
  const extXmp = jpegSegment(0xe1, encoder.encode('http://ns.adobe.com/xmp/extension/\0' + '0'.repeat(32) + '00000000' + '00000000' + '<x:xmpmeta>EXTENDED_AI_DATA</x:xmpmeta>'))
  const comWithCopyright = jpegSegment(0xfe, encoder.encode('Copyright AI Studio - Generated by Google'))
  const original = cat(base.subarray(0, 2), icc, extXmp, comWithCopyright, base.subarray(2))

  const result = await cleanImageMetadata(original)
  assert.equal(result.report.status, 'cleaned')
  assert.equal(result.report.removedBlocks, 2)
  const text = new TextDecoder('latin1').decode(result.data)
  assert.doesNotMatch(text, /xmp\/extension|EXTENDED_AI_DATA|Generated by Google|Copyright AI Studio/)
  assert.match(text, /ICC_PROFILE/)
  assert.equal((await cleanImageMetadata(result.data)).report.status, 'unchanged')
})

test('#12 WebP 尾部多余字节按 RIFF 声明长度截断清理，真正截短的 WebP 仍拦截', async () => {
  const base = await source('base.webp')
  const padded = cat(base, encoder.encode('WEBP_EXTRA_TRAILING_BYTES'))
  const result = await cleanImageMetadata(padded)
  assert.equal(result.report.status, 'cleaned')
  assert.equal(result.data.length, base.length)
  assert.doesNotMatch(new TextDecoder('latin1').decode(result.data), /WEBP_EXTRA_TRAILING_BYTES/)
  assert.equal((await cleanImageMetadata(result.data)).report.status, 'unchanged')
  // 文件短于 RIFF 头声明长度仍是损坏坏图，必须拒绝
  const truncated = base.subarray(0, base.length - 4)
  await assert.rejects(cleanImageMetadata(truncated), /不一致/)
})

test('损坏、截断、不支持格式报错而不是返回原文件', async () => {
  for (const file of ['base.jpg', 'base.png', 'base.webp']) { const b = await source(file); await assert.rejects(cleanImageMetadata(b.subarray(0, 34))) }
  const bad = new Uint8Array(await source('base.png')); bad[40] ^= 1; await assert.rejects(cleanImageMetadata(bad), /校验/)
  await assert.rejects(cleanImageMetadata(encoder.encode('GIF89a')), /仅支持/)
})

function iptcRecord(record, tag, text) {
  const payload = encoder.encode(text)
  const out = new Uint8Array(5 + payload.length)
  out[0] = 0x1c; out[1] = record; out[2] = tag
  view(out).setUint16(3, payload.length)
  out.set(payload, 5)
  return out
}

function photoshopApp13(iptcBytes) {
  const pad = iptcBytes.length & 1
  const block = new Uint8Array(12 + iptcBytes.length + pad)
  block.set(encoder.encode('8BIM'), 0)
  view(block).setUint16(4, 0x0404)
  block[6] = 0; block[7] = 0
  view(block).setUint32(8, iptcBytes.length)
  block.set(iptcBytes, 12)
  return cat(encoder.encode('Photoshop 3.0\0'), block)
}

test('S1：剥离 Gemini/Imagen 的 photoshop:Credit/Source 与 IPTC 2:110/2:115 AI 标识，同时保留正当版权作者', async () => {
  const geminiXmp = encoder.encode(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
    + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:c2pa="http://c2pa.org/" xmlns:ai="https://example.com/ai/"'
    + ' photoshop:Credit="Made with Google AI" photoshop:Source="Google AI" c2pa:claim="secret-claim">'
    + '<photoshop:Credit>Made with Google AI</photoshop:Credit>'
    + '<photoshop:Source>Gemini Imagen</photoshop:Source>'
    + '<dc:creator><rdf:Seq><rdf:li>Handcrafted Studio</rdf:li><rdf:li>Made with Google AI</rdf:li></rdf:Seq></dc:creator>'
    + '<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">Copyright 2026 Handcrafted Studio</rdf:li></rdf:Alt></dc:rights>'
    + '<ai:prompt><rdf:Description dc:rights="Should Not Leak"/></ai:prompt>'
    + '</rdf:Description></rdf:RDF></x:xmpmeta>',
  )
  const cleanedXmpBytes = cleanXmp(geminiXmp)
  assert.ok(cleanedXmpBytes)
  const cleanedXmpText = new TextDecoder().decode(cleanedXmpBytes)
  assert.doesNotMatch(cleanedXmpText, /Made with Google AI|Google AI|Gemini Imagen|photoshop:Credit|photoshop:Source|xmlns:photoshop|xmlns:c2pa|xmlns:ai|secret-claim|Should Not Leak/i)
  assert.match(cleanedXmpText, /Handcrafted Studio/)
  assert.match(cleanedXmpText, /Copyright 2026 Handcrafted Studio/)
  // 二次清理必须保持幂等
  assert.deepEqual(cleanXmp(cleanedXmpBytes), cleanedXmpBytes)

  // 嵌套 rdf:Description 不应重复输出，且内部非白名单属性被递归过滤
  const nestedXmp = encoder.encode(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:c2pa="http://c2pa.org/">'
    + '<iptcExt:CopyrightOwner><rdf:Seq><rdf:li><rdf:Description iptcExt:CopyrightOwner="Nested Studio" c2pa:tag="drop-me"/></rdf:li></rdf:Seq></iptcExt:CopyrightOwner>'
    + '</rdf:Description></rdf:RDF></x:xmpmeta>',
  )
  const cleanedNested = new TextDecoder().decode(cleanXmp(nestedXmp))
  assert.equal((cleanedNested.match(/Nested Studio/g) ?? []).length, 1)
  assert.doesNotMatch(cleanedNested, /xmlns:c2pa|c2pa:tag|drop-me/)

  // 仅含 AI 归属字段的 XMP 应整段丢弃返回 undefined
  const onlyAiXmp = encoder.encode(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" photoshop:Credit="Made with Google AI"/>'
    + '</rdf:RDF></x:xmpmeta>',
  )
  assert.equal(cleanXmp(onlyAiXmp), undefined)

  // IPTC 2:110 (Credit) / 2:115 (Source) 必须剥离，2:80 (By-line) / 2:116 (Copyright) 保留
  const iptcMixed = cat(
    iptcRecord(1, 90, '\x1b%G'),
    iptcRecord(2, 80, 'Real Maker'),
    iptcRecord(2, 110, 'Made with Google AI'),
    iptcRecord(2, 115, 'Google AI'),
    iptcRecord(2, 116, 'Copyright Real Maker'),
  )
  const cleanedIptc = cleanIptc(iptcMixed)
  assert.ok(cleanedIptc)
  const iptcText = new TextDecoder('latin1').decode(cleanedIptc)
  assert.doesNotMatch(iptcText, /Made with Google AI|Google AI/)
  assert.match(iptcText, /Real Maker/)
  assert.match(iptcText, /Copyright Real Maker/)

  // 仅含 IPTC 2:110/2:115 与信封头时整段丢弃
  const iptcOnlyAi = cat(iptcRecord(1, 90, '\x1b%G'), iptcRecord(2, 110, 'Made with Google AI'))
  assert.equal(cleanIptc(iptcOnlyAi), undefined)

  // 完整 JPEG 端到端校验：同时含 XMP Credit + APP13 IPTC Credit + EOI 尾随字节
  const baseJpg = await source('base.jpg')
  const trailing = encoder.encode('JPEG_TRAILING_SECRET_AFTER_EOI')
  const dirtyJpg = cat(
    baseJpg.subarray(0, 2),
    jpegSegment(0xe1, cat(encoder.encode('http://ns.adobe.com/xap/1.0/\0'), geminiXmp)),
    jpegSegment(0xed, photoshopApp13(iptcMixed)),
    baseJpg.subarray(2),
    trailing,
  )
  const res = await cleanImageMetadata(dirtyJpg)
  assert.equal(res.report.status, 'cleaned')
  const outText = new TextDecoder('latin1').decode(res.data)
  assert.doesNotMatch(outText, /Made with Google AI|Google AI|xmlns:c2pa|JPEG_TRAILING_SECRET_AFTER_EOI/)
  assert.match(outText, /Handcrafted Studio/)
  assert.match(outText, /Copyright Real Maker/)
  assert.equal(res.data[res.data.length - 2], 0xff)
  assert.equal(res.data[res.data.length - 1], 0xd9)
  assert.equal((await cleanImageMetadata(res.data)).report.status, 'unchanged')
})

test('S1：JPEG APP2 MPF 段带合法多字节 0xFF 填充前缀时仍能识别并保护整图完整性', async () => {
  const baseJpg = await source('base.jpg')
  const mpfPayload = cat(encoder.encode('MPF\0'), new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]))
  // 合法多字节 0xFF 填充前缀：FF FF FF E2 + length + MPF\0...
  const paddedMpfSeg = cat(new Uint8Array([0xff, 0xff]), jpegSegment(0xe2, mpfPayload))
  const mpfJpg = cat(
    baseJpg.subarray(0, 2),
    jpegSegment(0xfe, encoder.encode('COMMENT_SHOULD_STAY_WITH_MPF')),
    paddedMpfSeg,
    baseJpg.subarray(2),
  )
  const res = await cleanImageMetadata(mpfJpg)
  assert.equal(res.report.status, 'uncleaned')
  assert.equal(res.report.protectedBlocks, 1)
  assert.deepEqual(res.data, mpfJpg)
})
