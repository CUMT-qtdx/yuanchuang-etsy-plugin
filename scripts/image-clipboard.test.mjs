import assert from 'node:assert/strict'
import test from 'node:test'
import { copyGeneratedImage, copyImageUrl } from '../src/client/image-clipboard.ts'
import { addMetadata, c2paPng, source } from './metadata-fixtures.mjs'
import { cleanImageMetadata } from '../src/metadata/aimeta.ts'
import { cat, encoder, jpegSegment } from '../src/metadata/binary.ts'

test('generated images are copied as PNG with original pixels and errors are reported', async () => {
  const previous = new Map(['navigator', 'ClipboardItem', 'Image', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  let items = []
  let rejectWrite = false
  let decoded = false
  let writeBeforeDecode = false
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage() {} }),
    toBlob: callback => callback(new Blob(['converted'], { type: 'image/png' })),
  }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { async write(next) {
    if (rejectWrite) throw new Error('permission denied')
    writeBeforeDecode = !decoded
    items = next
    await Promise.all(next.map(item => item.data['image/png']))
  } } } })
  globalThis.ClipboardItem = class { constructor(data) { this.data = data } }
  globalThis.document = { createElement: () => canvas }
  globalThis.Image = class {
    naturalWidth = 1920
    naturalHeight = 1080
    set src(_value) { queueMicrotask(() => { decoded = true; this.onload() }) }
  }
  try {
    const original = await source('base.png')
    await copyGeneratedImage({ mime: 'image/png', b64: original.toString('base64') })
    const png = await items[0].data['image/png']
    assert.equal(png.type, 'image/png')
    assert.deepEqual(Buffer.from(await png.arrayBuffer()), original, 'PNG data is not recompressed')

    decoded = false
    await copyGeneratedImage({ mime: 'image/jpeg', b64: (await source('base.jpg')).toString('base64') })
    assert.equal(writeBeforeDecode, true, 'clipboard write starts while the user gesture is active')
    assert.equal(canvas.width, 1920)
    assert.equal(canvas.height, 1080)
    assert.equal((await items[0].data['image/png']).type, 'image/png')

    const old = addMetadata(original, 'png')
    const url = URL.createObjectURL(new Blob([old], { type: 'image/png' }))
    try { await copyImageUrl(url) } finally { URL.revokeObjectURL(url) }
    const copied = Buffer.from(await (await items[0].data['image/png']).arrayBuffer())
    assert.deepEqual(copied, Buffer.from((await cleanImageMetadata(old)).data))
    assert.doesNotMatch(copied.toString('latin1'), /PRIVATE_CAMERA|PRIVATE_PROMPT|PRIVATE_GPS/)
    const c2pa = c2paPng(original, false)
    await copyGeneratedImage({ mime: 'image/png', b64: Buffer.from(c2pa).toString('base64') })
    const cleanedCopy = Buffer.from(await (await items[0].data['image/png']).arrayBuffer())
    assert.deepEqual(cleanedCopy, Buffer.from((await cleanImageMetadata(c2pa)).data))
    assert.doesNotMatch(cleanedCopy.toString('latin1'), /caBX|PRIVATE_SIGNED_PROMPT/)
    const baseJpg = await source('base.jpg')
    const mpf = cat(baseJpg.subarray(0, 2), jpegSegment(0xe2, cat(encoder.encode('MPF\0'), new Uint8Array(8))), baseJpg.subarray(2))
    await assert.rejects(copyGeneratedImage({ mime: 'image/jpeg', b64: Buffer.from(mpf).toString('base64') }), /多图或 HDR 信息.*下载原图/)

    rejectWrite = true
    await assert.rejects(copyGeneratedImage({ mime: 'image/png', b64: original.toString('base64') }), /permission denied/)
    delete globalThis.ClipboardItem
    await assert.rejects(copyGeneratedImage({ mime: 'image/png', b64: original.toString('base64') }), /无法写入图片剪贴板/)
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor === undefined) delete globalThis[key]
      else Object.defineProperty(globalThis, key, descriptor)
    }
  }
})
