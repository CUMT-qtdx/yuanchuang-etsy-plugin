import { gridCount, validGrid, type Grid } from './grid.ts'
import { coverPlan, contentPlan, isCover, type Density, type LocalCoverShape, type Placement, type StickerLayout } from './layout.ts'
import type { ReorderSheet, SortedSheet } from './sheet.ts'

type Cutout = { canvas: HTMLCanvasElement; index: number; width: number; height: number }
type Cache = { sheet: ReorderSheet; grid: string; items: Cutout[] }
export type Composition = SortedSheet & { order: number[]; hero?: number; layout: StickerLayout; count: number }

function canvas2d(width: number, height: number, frequent = false): CanvasRenderingContext2D {
  const element = document.createElement('canvas')
  element.width = width; element.height = height
  const ctx = element.getContext('2d', { willReadFrequently: frequent })
  if (!ctx) throw new Error('图片太大，当前设备无法创建画布。')
  return ctx
}

/** 只从四边向内去掉连通的底色，不会把贴纸内部的白衣、白字和眼睛挖穿。 */
function extract(source: ReorderSheet, index: number, x: number, y: number, width: number, height: number): Cutout | undefined {
  const scale = Math.min(1, 1600 / Math.max(width, height), 3800 / Math.max(source.width, source.height))
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
  const c = canvas2d(w, h, true)
  c.drawImage(source.image, x, y, width, height, 0, 0, w, h)
  const pixels = c.getImageData(0, 0, w, h)
  const a = pixels.data
  const edge: number[] = []
  for (let i = 0; i < w; i++) edge.push(i, (h-1)*w+i)
  for (let i = 1; i < h - 1; i++) edge.push(i*w, i*w+w-1)
  const sample = (k: number): number => {
    const values = edge.map(id => a[id * 4 + k]).sort((m,n) => m-n)
    return values[values.length >> 1]
  }
  const transparent = sample(3) < 80
  const rgb = [sample(0), sample(1), sample(2)]
  const threshold = Math.min(...rgb) > 235 ? 28 : 19
  const mark = new Uint8Array(w*h), queue = new Int32Array(w*h)
  let end = 0
  const add = (id: number): void => {
    if (mark[id]) return
    const i = id * 4
    if (a[i+3] < 22 || (!transparent && Math.max(Math.abs(a[i]-rgb[0]), Math.abs(a[i+1]-rgb[1]), Math.abs(a[i+2]-rgb[2])) < threshold)) {
      mark[id] = 1; queue[end++] = id
    } else mark[id] = 2
  }
  for (const id of edge) add(id)
  for (let j=0; j<end; j++) {
    const k=queue[j]
    if (k%w) add(k-1)
    if ((k+1)%w) add(k+1)
    if (k>=w) add(k-w)
    if (k<w*(h-1)) add(k+w)
  }
  // 原图里投影会在透明背景上留下孤立灰线。仅去掉中性浅灰、面积很小的孤立片段。
  if (!transparent) for (let i=0; i<w*h; i++) {
    if (mark[i] === 1 || mark[i] === 3) continue
    let length=1, grey=true
    queue[0]=i; mark[i]=3
    const visit = (k: number): void => {
      if(mark[k] === 1 || mark[k] === 3) return
      mark[k]=3;queue[length++]=k
    }
    for(let j=0;j<length;j++){
      const k=queue[j], off=k*4
      if(grey && (Math.min(a[off],a[off+1],a[off+2]) < 145 || Math.max(a[off],a[off+1],a[off+2])-Math.min(a[off],a[off+1],a[off+2])>12))grey=false
      if (k%w) visit(k-1)
      if ((k+1)%w) visit(k+1)
      if (k>=w) visit(k-w)
      if (k<w*(h-1)) visit(k+w)
    }
    if(grey && length < w*h*.02) for(let k=0;k<length;k++)mark[queue[k]]=1
  }
  let left=w, right=0, top=h, bottom=0, mass=0
  // 滤掉边界的零星压缩噪点，保留图案自带的点、字母和描边。
  for (let i=0; i<w*h; i++) {
    if (mark[i] === 1) { a[i*4+3]=0; continue }
    const px=i%w, py=Math.floor(i/w)
    if (a[i*4+3] < 30) continue
    left=Math.min(px,left); right=Math.max(px,right)
    top=Math.min(py,top); bottom=Math.max(py,bottom); mass++
  }
  if (mass < w*h*.005) { c.canvas.width=0; return }
  c.putImageData(pixels,0,0)
  const cw=right-left+1, ch=bottom-top+1
  const cut = canvas2d(cw,ch)
  cut.drawImage(c.canvas,left,top,cw,ch,0,0,cw,ch)
  c.canvas.width=0
  return { width:cw, height:ch, canvas:cut.canvas, index }
}

function cutSheet(source: ReorderSheet, grid: Grid): Cutout[] {
  if (!validGrid(grid) || gridCount(grid)<2) throw new Error('请先在内容图中确认分格，每格放一张贴纸。')
  const xs=[0,...grid.x.map(x=>Math.round(x*source.width)),source.width]
  const ys=[0,...grid.y.map(y=>Math.round(y*source.height)),source.height]
  const items: Cutout[]=[]
  for(let row=0;row<ys.length-1;row++) for(let col=0;col<xs.length-1;col++) {
    const w=xs[col+1]-xs[col], h=ys[row+1]-ys[row]
    if (w<3 || h<3) throw new Error('分格线太近，请先调整行列。')
    const item=extract(source,row*(xs.length-1)+col,xs[col],ys[row],w,h)
    if(item) items.push(item)
  }
  if(items.length < 2) throw new Error('没有找到足够的独立贴纸，请检查原图与分格线。')
  return items
}

/** 在透明轮廓外加一圈白边，随后将整张贴纸作为一个图层摆放。 */
function stamp(ctx: CanvasRenderingContext2D, item: Cutout, p: Placement, cover: boolean): void {
  const W=ctx.canvas.width,H=ctx.canvas.height
  const targetW = W*p.span, targetH = (p.height ?? p.span)*H
  const angle=p.angle, cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle))
  const zoom = Math.min(targetW / item.width, targetH / item.height)
  const w=Math.max(1,Math.round(item.width*zoom)),h=Math.max(1,Math.round(item.height*zoom))
  const stroke=cover?Math.max(1,Math.round(Math.min(w,h)*.021)):0
  const margin=stroke+2
  const stamp=canvas2d(w+2*margin,h+2*margin)
  stamp.imageSmoothingQuality='high'
  if (stroke) {
    for(let k=0;k<16;k++) {
      const a=k*Math.PI/8
      stamp.drawImage(item.canvas,margin+Math.cos(a)*stroke,margin+Math.sin(a)*stroke,w,h)
    }
    stamp.globalCompositeOperation='source-in';stamp.fillStyle='#fff';stamp.fillRect(0,0,stamp.canvas.width,stamp.canvas.height)
    stamp.globalCompositeOperation='source-over'
  }
  stamp.drawImage(item.canvas,margin,margin,w,h)
  const halfX=(cos*stamp.canvas.width+sin*stamp.canvas.height)/2, halfY=(cos*stamp.canvas.height+sin*stamp.canvas.width)/2
  const pad=cover ? W*.018 : 0
  const cx=Math.max(pad+halfX,Math.min(W-pad-halfX,W*p.x)),cy=Math.max(pad+halfY,Math.min(H-pad-halfY,H*p.y))
  ctx.save();ctx.translate(cx,cy);ctx.rotate(angle)
  if (cover) {
    ctx.shadowColor=p.hero?'rgba(31,35,43,.45)':'rgba(28,33,39,.32)'
    ctx.shadowBlur=Math.max(1,W*(p.hero?.009:.004))
    ctx.shadowOffsetY=Math.max(1,W*(p.hero?.006:.002))
  }
  ctx.drawImage(stamp.canvas,-stamp.canvas.width/2,-stamp.canvas.height/2)
  ctx.restore();stamp.canvas.width=0
}

/** 一个工作台只保留当前底图的一份素材，换图、改分格或卸载后可释放。 */
export class StickerComposer {
  private cache?: Cache
  clear(): void {
    for(const item of this.cache?.items ?? []) item.canvas.width=0
    this.cache=undefined
  }
  async make(source: ReorderSheet, grid: Grid, layout: Exclude<StickerLayout, 'grid' | 'follow'>, density: Density,
    columns: number, heroIndex?: number, previousHero?: number): Promise<Composition> {
    const key=JSON.stringify([grid.x,grid.y])
    if(this.cache?.sheet!==source || this.cache.grid!==key) {
      this.clear()
      this.cache={sheet:source,grid:key,items:cutSheet(source,grid)}
    }
    const {items}=this.cache
    const cover=isCover(layout)
    const size=Math.min(4096,Math.max(1000,source.width,source.height))
    const selected = heroIndex === undefined ? -1 : items.findIndex(item=>item.index===heroIndex)
    if (cover && heroIndex !== undefined && selected < 0) throw new Error('选中的格子是空白，请换一张主角贴纸。')
    let main = selected >= 0 ? selected : Math.floor(Math.random()*items.length)
    if (selected < 0 && items[main].index === previousHero) main=(main+1)%items.length
    const plan = cover ? coverPlan(items.length,layout as LocalCoverShape,density,main) : contentPlan(items.length,Math.min(items.length,columns))
    // 将更饱满的贴纸分给心形两翼和底尖，减少窄长字标在轮廓上造成的缺口。
    if (layout==='heart' && plan.length >= 9) {
      const ratio = (p: Placement): number => items[p.index].height / items[p.index].width
      const tips = plan.filter(p=>!p.hero && (p.y < .2 || p.y > .77 || p.x < .12 || p.x > .88))
      for (const p of tips) {
        if (ratio(p) >= .78) continue
        const other=plan.find(q=>!q.hero && !tips.includes(q) && ratio(q) > .84)
        if (other) [p.index,other.index]=[other.index,p.index]
      }
    }
    const ctx=canvas2d(cover?size:source.width,cover?size:source.height)
    try {
      ctx.fillStyle='#fff';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height)
      for (const placement of plan) stamp(ctx,items[placement.index],placement,cover)
      const file=await new Promise<Blob>((resolve,reject)=>ctx.canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('图片保存失败，请缩小素材尺寸。')),'image/png'))
      return { url:URL.createObjectURL(file),tiles:[],order:plan.map(p=>items[p.index].index),
        hero:cover?items[main].index:undefined,layout,count:items.length }
    } finally {ctx.canvas.width=0}
  }
}
