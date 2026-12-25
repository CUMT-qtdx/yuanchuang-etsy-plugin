// 使用合成图测试全部行列组合与像素守恒。传入两张本地截图路径时，另行检验截图中的真实贴纸区域。
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { detectGrid, detectStickerRows, evenCuts, gridCount, planTiles, shuffleSlotOrder, validGrid } from '../src/etsy/reorder/grid.ts'
import { coverPlan, contentPlan, CREATIVE_COVER_SHAPES, detectStack, pickCreativeShape } from '../src/etsy/reorder/layout.ts'
import { reorderOptions, reorderPrompt } from '../src/etsy/reorder/prompt.ts'
import { nearestRatio } from '../src/etsy/reorder/sheet.ts'

function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 0x100000000
  }
}
function sheet(rows, columns, seed, kind = 'white') {
  const random = rng(seed)
  const w = 64, h = 68, width = w * columns + 3, height = h * rows + 3
  const data = new Uint8ClampedArray(width * height * 4)
  const background = kind === 'dark' ? [37, 44, 49, 255] : kind === 'alpha' ? [0, 0, 0, 0] : [250, 250, 248, 255]
  for (let i = 0; i < data.length; i += 4) data.set(background, i)
  const boxes = []
  for (let i = 0; i < rows * columns; i++) {
    const cx = (i % columns + 0.5) * w + 1, cy = (Math.floor(i / columns) + 0.5) * h + 1
    const dx = Math.floor(16 + 12 * random()), dy = Math.floor(16 + 13 * random())
    const rgba = [Math.round(95 + random() * 95), Math.round(60 + random() * 80), 129, 255]
    boxes.push({ left: cx - dx, right: cx + dx, top: cy - dy, bottom: cy + dy })
    for (let x = cx - dx; x <= cx + dx; x++) for (let y = cy - dy; y <= cy + dy; y++) {
      if ((x - cx) ** 2 / dx ** 2 + (y - cy) ** 2 / dy ** 2 < 1 || (y - cy < dy && y - cy > dy - 7 && x % 3)) data.set(rgba, 4 * (y * width + x))
    }
  }
  return { width, height, data, boxes }
}

test('白底、透明、深色贴纸自动识别，分隔线均落在图案之间', () => {
  for (const kind of ['white', 'alpha', 'dark']) for (let rows = 2; rows <= 9; rows++) for (let columns = 2; columns <= 9; columns++) {
    const input = sheet(rows, columns, rows * 7 + columns * 3, kind)
    const grid = detectGrid(input)
    assert.equal(grid.x.length + 1, columns, kind + ' 列数 ' + rows + '×' + columns)
    assert.equal(grid.y.length + 1, rows, kind + ' 行数 ' + rows + '×' + columns)
    assert.equal(grid.confident, true)
    for (const box of input.boxes) {
      assert.ok(grid.x.every(x => x * input.width <= box.left || x * input.width >= box.right))
      assert.ok(grid.y.every(y => y * input.height <= box.top || y * input.height >= box.bottom))
    }
  }
})

test('两张以上可重排，禁止无效和重复分隔线', () => {
  assert.equal(validGrid({ x: [0.32, 0.81], y: [] }), true)
  assert.equal(validGrid({ x: [0.33, 0.33], y: [0.6] }), false)
  assert.equal(validGrid({ x: [0, 0.4], y: [] }), false)
  assert.equal(validGrid({ x: [0.2, 0.9], y: [Infinity] }), false)
  assert.throws(() => planTiles(8, 10, { x: [], y: [] }), /两个格子/)
  assert.throws(() => planTiles(8, 10, { x: [0.12, 0.14], y: [] }), /太密/)
})

test('不等分的四格也有多种结果，大小不一的单行每格都移动', () => {
  const random = rng(424242)
  const arrangements = new Set()
  for (let i = 0; i < 100; i++) {
    const tiles = planTiles(101, 99, { x: [0.5], y: [0.5] }, random)
    arrangements.add(tiles.map(t => [t.id, t.dx, t.dy].join('-')).sort().join('/'))
    assert.ok(tiles.every(t => t.sx !== t.dx || t.sy !== t.dy))
    for (const axis of ['x', 'y']) {
      const grid = { x: [], y: [], [axis]: [0.1, 0.3, 0.5, 0.6, 0.7] }
      const strip = planTiles(100, 100, grid, random)
      assert.ok(strip.every(t => t.sx !== t.dx || t.sy !== t.dy))
    }
  }
  assert.ok(arrangements.size >= 4)
})

test('AI 重排选择最接近原图的画幅，横竖图分别处理', () => {
  assert.equal(nearestRatio(400, 400), '1:1')
  assert.equal(nearestRatio(800, 997), '4:5')
  assert.equal(nearestRatio(996, 801), '5:4')
  assert.equal(nearestRatio(1800, 1010), '16:9')
  assert.equal(nearestRatio(1024, 1820), '9:16')
})

test('无论是否等分，各源像素和目标像素各用一次，无缩放、无重复、无空洞', () => {
  for (const [width, height, grid] of [
    [400, 400, { x: evenCuts(5), y: evenCuts(5) }],
    [79, 56, { x: [0.2, 0.51, 0.69], y: [0.23, 0.6] }],
    [50, 97, { x: [], y: [0.12, 0.35, 0.8] }],
    [100, 53, { x: [0.38], y: [] }],
  ]) {
    const random = rng(width * height)
    for (let i = 0; i < 8; i++) {
      const tiles = planTiles(width, height, grid, random)
      const source = new Uint8Array(width * height), target = new Uint8Array(width * height)
      assert.equal(tiles.length, gridCount(grid))
      assert.equal(new Set(tiles.map(t => t.id)).size, tiles.length)
      for (const tile of tiles) {
        assert.ok(tile.dx !== tile.sx || tile.dy !== tile.sy)
        for (let dy = 0; dy < tile.height; dy++) for (let dx = 0; dx < tile.width; dx++) {
          source[(tile.sy + dy) * width + tile.sx + dx]++
          target[(tile.dy + dy) * width + tile.dx + dx]++
        }
      }
      assert.ok(source.every(v => v === 1)); assert.ok(target.every(v => v === 1))
    }
  }
})

test('整张照片、空白底不盲切，手动改行列时可退回等分', () => {
  const random = rng(2)
  const photo = { width: 501, height: 430, data: new Uint8ClampedArray(501 * 430 * 4) }
  for (let i = 0; i < photo.data.length; i += 4) photo.data.set([random() * 255, random() * 200, 70, 255], i)
  assert.equal(detectGrid(photo).confident, false)
  photo.data.fill(255)
  assert.equal(detectGrid(photo).confident, false)
  const manual = detectGrid(photo, { rows: 3, columns: 4 })
  assert.equal(gridCount(manual), 12)
  assert.equal(manual.confident, false)
})

test('AI 重排要求保留原画风与文字，默认自动清除1688促销角标，独立于材质工作流', () => {
  const prompt = reorderPrompt()
  assert.match(prompt, /STICKER FIDELITY/)
  assert.match(prompt, /超值特惠/)
  assert.doesNotMatch(prompt, /felt|needle|wool|毛毡|绣绷/i)
})

for (const [env, width, crop] of [['REORDER_MONKEY', 400, '400:400:118:305'], ['REORDER_TEXT', 157, '157:157:67:379']]) {
  if (process.env[env]) test('用户提供的本地合图能识别为五行五列 ' + env, () => {
    const frame = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', process.env[env], '-vf', 'crop=' + crop, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { windowsHide: true })
    assert.equal(frame.status, 0)
    const grid = detectGrid({ width, height: width, data: frame.stdout })
    assert.equal(grid.confident, true)
    assert.equal(grid.x.length, 4)
    assert.equal(grid.y.length, 4)
  })
}

test('主图分层排版兼顾每张贴纸和指定主角，4种版式在 2 至 256 张均无重复、无遗漏', () => {
  const random = rng(82)
  for (const shape of ['heart','square','circle','scatter']) for (let n=2;n<=256;n++) {
    const plan = coverPlan(n,shape,'normal',n-1,random)
    assert.deepEqual(plan.map(p=>p.index).sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i))
    assert.equal(plan.at(-1).index,n-1)
    assert.equal(plan.filter(p=>p.hero).length,1)
    assert.ok(plan.every(p=>p.x>0&&p.x<1&&p.y>0&&p.y<1&&p.span>0&&Number.isFinite(p.angle)))
  }
})
test('错落平铺逐张换位、保留间隔、末行居中，画面边界内完整放置', () => {
  for (const n of [2,5,9,12,19,25,50,100]) for(let cols=1;cols<=Math.min(16,n);cols++){
    const cells=contentPlan(n,cols,rng(n))
    assert.equal(new Set(cells.map(p=>p.index)).size,n)
    assert.ok(cells.every((p,i)=>p.index!==i&&p.x>=p.span/2&&p.y>=p.height/2&&1-p.x>=p.span/2&&1-p.y>=p.height/2))
    for(let i=1;i<cells.length;i++)for(let j=0;j<i;j++){
      assert.ok(Math.abs(cells[i].x-cells[j].x)>=cells[i].span || Math.abs(cells[i].y-cells[j].y)>=cells[i].height)
    }
  }
})
test('主图与内容图采用各自的约束，错误分格或编造的版式拒绝提交', () => {
  const main = {source:'stack',layout:'heart',hero:'change',density:'dense',notes:'把月亮放中间'}
  assert.match(reorderPrompt(main),/HEART SILHOUETTE/)
  assert.match(reorderPrompt(main),/DIFFERENT, fully intact/)
  assert.match(reorderPrompt(main),/把月亮放中间/)
  assert.match(reorderPrompt({...main,hero:'keep'}),/Keep the source image/)
  assert.match(reorderPrompt({...main,hero:'none'}),/NO OVERSIZED HERO/)
  assert.match(reorderPrompt({...main,layout:'scatter'}),/SCATTER FLAT-LAY/)
  assert.doesNotMatch(reorderPrompt(main),/non-overlapping, upright/)
  assert.match(reorderPrompt({source:'sheet',layout:'stagger'}),/offset rows/)
  assert.match(reorderPrompt({source:'stack',layout:'follow'}),/FOLLOW SOURCE COMPOSITION FORMAT/)
  assert.match(reorderPrompt({source:'stack'}),/STANDARD FULL-BLEED SQUARE HERO COLLAGE/)
  assert.match(reorderPrompt({source:'stack',notes:'随便设计'}),/USER CUSTOM LAYOUT OVERRIDE/)
  assert.match(reorderPrompt({source:'stack',layout:'fan'}),/GINKGO-LEAF/)
  assert.match(reorderPrompt({source:'stack',layout:'wreath'}),/WREATH RING/)
  assert.match(reorderPrompt({source:'stack',layout:'auto',notes:'排成银杏叶扇形并换手轻捏'}),/USER CUSTOM LAYOUT OVERRIDE/)
  assert.match(reorderPrompt({source:'stack',layout:'auto',notes:'排成银杏叶扇形并换手轻捏'}),/排成银杏叶扇形并换手轻捏/)
  // 创意随机版式避开原图同轮廓与批内重复
  for (let i = 0; i < 30; i++) {
    assert.notEqual(pickCreativeShape({ sourceShape: 'circle' }), 'circle')
    assert.notEqual(pickCreativeShape({ sourceShape: 'heart' }), 'heart')
  }
  const picked = []
  for (let i = 0; i < 5; i++) picked.push(pickCreativeShape({ exclude: picked }))
  assert.equal(new Set(picked).size, 5)
  assert.ok(CREATIVE_COVER_SHAPES.length >= 10)
  for(const item of [{layout:'bad'}, {source:'stack',layout:'grid'}, {layout:'circle',density:'???'},{source:'sheet',heroIndex:35,count:25}]){
    assert.throws(()=>reorderOptions(item))
  }
  assert.equal(detectStack({width:10,height:10,data:new Uint8ClampedArray(400).fill(255)}),undefined)
})

test('每行张数不等的整齐 50 贴平铺图（7-7-7-8-7-7-7）可精准识别并全员换位，重叠大堆不误切', () => {
  const rowCounts = [7, 7, 7, 8, 7, 7, 7]
  const width = 700, height = 700
  const data = new Uint8ClampedArray(width * height * 4)
  data.fill(255)
  const rowH = Math.floor(height / rowCounts.length)
  for (let r = 0; r < rowCounts.length; r++) {
    const cols = rowCounts[r]
    const colW = Math.floor(width / cols)
    const cy = Math.floor((r + 0.5) * rowH)
    for (let c = 0; c < cols; c++) {
      const cx = Math.floor((c + 0.5) * colW)
      const rx = Math.floor(colW * 0.34), ry = Math.floor(rowH * 0.34)
      for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) {
        if ((x - cx) ** 2 / (rx * rx) + (y - cy) ** 2 / (ry * ry) <= 1) {
          const i = (y * width + x) * 4
          data[i] = 190; data[i + 1] = 110; data[i + 2] = 90; data[i + 3] = 255
        }
      }
    }
  }
  const detected = detectStickerRows({ width, height, data })
  assert.equal(detected.confident, true)
  assert.deepEqual(detected.rowCounts, rowCounts)
  assert.equal(detected.slots.length, 50)
  const order = shuffleSlotOrder(detected.slots.length, undefined, rng(123))
  assert.equal(order.length, 50)
  assert.equal(new Set(order).size, 50)
  assert.ok(order.every((id, i) => id !== i))

  // 中央一整块圆堆绝不应被误识别为平铺行
  const pile = new Uint8ClampedArray(400 * 400 * 4).fill(255)
  for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
    if ((x - 200) ** 2 + (y - 200) ** 2 < 170 ** 2) {
      const i = (y * 400 + x) * 4
      pile[i] = 120; pile[i + 1] = 140; pile[i + 2] = 170; pile[i + 3] = 255
    }
  }
  assert.equal(detectStickerRows({ width: 400, height: 400, data: pile }).confident, false)
})
