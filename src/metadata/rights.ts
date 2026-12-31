// 按命名空间白名单清理 XMP 与 Photoshop/IPTC；解析失败、结构异常、含 DOCTYPE 或未知格式时直接返回 undefined 整段丢弃，不阻断导出也不原样残留。
import { ascii, cat, encoder, latin, utf8, view } from './binary.ts'
const namespaces = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', dc: 'http://purl.org/dc/elements/1.1/',
  rights: 'http://ns.adobe.com/xap/1.0/rights/', tiff: 'http://ns.adobe.com/tiff/1.0/',
  exif: 'http://ns.adobe.com/exif/1.0/', photoshop: 'http://ns.adobe.com/photoshop/1.0/',
  iptc: 'http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/', iptcExt: 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/',
  plus: 'http://ns.useplus.org/ldf/xmp/1.0/',
}
const allowedNamespaceUris = new Set(Object.values(namespaces))
const rdfStructuralElements = new Set(['Seq', 'Bag', 'Alt', 'li', 'Description', 'value'])
const decodeXmlEntities = (s: string): string => s
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
    const code = Number.parseInt(hex, 16)
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
  .replace(/&#(\d+);/g, (_, dec: string) => {
    const code = Number.parseInt(dec, 10)
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
// 兜底识别写入归属字段的显式 AI 生成声明（如 Gemini/Imagen 写入的 "Made with Google AI"）
const AI_ATTRIBUTION_RE = /\b(?:made\s+(?:with|by)\s+(?:google\s+)?ai|generated\s+(?:with|by)\s+(?:google\s+)?ai|created\s+(?:with|by)\s+(?:google\s+)?ai|ai[- ]generated|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|c2pa)\b/i
const hasAiAttribution = (raw: string): boolean => AI_ATTRIBUTION_RE.test(decodeXmlEntities(raw))
const unquote = (v: string): string => v.length >= 2 ? v.slice(1, -1) : v
const preserved = (uri: string, name: string): boolean => {
  if (uri === namespaces.dc) return ['creator', 'rights'].includes(name)
  if (uri === namespaces.rights || uri === namespaces.plus) return true
  if (uri === namespaces.tiff) return ['Orientation', 'XResolution', 'YResolution', 'ResolutionUnit', 'Artist', 'Copyright'].includes(name)
  if (uri === namespaces.exif) return ['ColorSpace', 'PixelXDimension', 'PixelYDimension', 'Gamma'].includes(name)
  // 移除 photoshop:Credit 与 photoshop:Source，防止 Google Gemini/Imagen 的 "Made with Google AI" 逃逸
  if (uri === namespaces.photoshop) return ['AuthorsPosition', 'Copyright'].includes(name)
  if (uri === namespaces.iptc) return ['CreatorContactInfo'].includes(name)
  if (uri === namespaces.iptcExt) return ['CopyrightOwner', 'ImageCreator', 'Licensor'].includes(name)
  return false
}
type Node = { name: string; attrs: Array<[string, string]>; children: Array<Node | string>; ns: Record<string, string> }
type CleanAttr = { name: string; value: string; prefix: string; uri: string; structural: boolean }
type CleanNode = { name: string; prefix: string; uri: string; attrs: CleanAttr[]; children: Array<CleanNode | string> }

export function cleanXmp(input: Uint8Array): Uint8Array | undefined {
  let text: string
  try { text = utf8.decode(input).replace(/\0+$/g, '') } catch { return }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return
  const holder: Node = { name: '', attrs: [], children: [], ns: {} }, stack = [holder]
  const tokens = text.match(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>|[^<]+/g) ?? []
  if (tokens.join('') !== text) return
  for (const token of tokens) {
    const parent = stack.at(-1)!
    if (token.startsWith('<!--') || token.startsWith('<?')) continue
    if (!token.startsWith('<') || token.startsWith('<![CDATA[')) { parent.children.push(token); continue }
    if (token.startsWith('</')) {
      if (stack.length <= 1 || token.slice(2, -1).trim() !== parent.name) return
      stack.pop(); continue
    }
    const match = /^<([\w:.-]+)([\s\S]*?)(\/?)>$/.exec(token)
    if (!match) return
    const attrs: Array<[string, string]> = [], ns = { ...parent.ns }
    let tail = match[2]
    while (tail.trim()) {
      const attr = /^\s+([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/.exec(tail)
      if (!attr || attrs.some(([key]) => key === attr[1])) return
      attrs.push([attr[1], attr[2]])
      if (attr[1] === 'xmlns') ns[''] = attr[2].slice(1, -1)
      if (attr[1].startsWith('xmlns:')) ns[attr[1].slice(6)] = attr[2].slice(1, -1)
      tail = tail.slice(attr[0].length)
    }
    const node: Node = { name: match[1], attrs, children: [], ns }
    parent.children.push(node); if (!match[3]) stack.push(node)
    if (stack.length >= 64) return
  }
  if (stack.length !== 1) return
  const splitName = (name: string, ns: Record<string, string>): [string, string, string] => {
    const p = name.indexOf(':')
    const prefix = p < 0 ? '' : name.slice(0, p)
    const local = p < 0 ? name : name.slice(p + 1)
    return [prefix, ns[prefix] ?? '', local]
  }
  const filterAttrs = (node: Node, allowStructural: boolean): CleanAttr[] => {
    const kept: CleanAttr[] = []
    for (const [attrName, attrVal] of node.attrs) {
      if (attrName === 'xmlns' || attrName.startsWith('xmlns:')) continue
      if (allowStructural && attrName === 'xml:lang') {
        kept.push({ name: attrName, value: attrVal, prefix: 'xml', uri: '', structural: true })
        continue
      }
      if (!attrName.includes(':')) continue
      const [prefix, uri, local] = splitName(attrName, node.ns)
      if (!allowedNamespaceUris.has(uri)) continue
      if (allowStructural && uri === namespaces.rdf && local === 'parseType' && unquote(attrVal) === 'Resource') {
        kept.push({ name: attrName, value: attrVal, prefix, uri, structural: true })
        continue
      }
      if (preserved(uri, local) && !hasAiAttribution(unquote(attrVal))) {
        kept.push({ name: attrName, value: attrVal, prefix, uri, structural: false })
      }
    }
    return kept
  }
  // 递归过滤保留节点子树：剥离所有非白名单属性、非白名单子元素、非白名单 xmlns 及含 AI 归属文本的叶子
  const filterSubtree = (node: Node): CleanNode | undefined => {
    const [prefix, uri, local] = splitName(node.name, node.ns)
    const isStructural = uri === namespaces.rdf && rdfStructuralElements.has(local)
    if (!allowedNamespaceUris.has(uri) || (!isStructural && !preserved(uri, local))) return undefined
    const attrs = filterAttrs(node, true)
    const children: Array<CleanNode | string> = []
    let hasElementChild = false
    let directText = ''
    for (const child of node.children) {
      if (typeof child === 'string') {
        if (child.trim() !== '') {
          directText += child
          children.push(child)
        }
      } else {
        const cleaned = filterSubtree(child)
        if (cleaned) {
          hasElementChild = true
          children.push(cleaned)
        }
      }
    }
    const hasDataAttr = attrs.some(a => !a.structural)
    if (!hasElementChild && directText !== '' && hasAiAttribution(directText)) return undefined
    if (!hasDataAttr && !hasElementChild && directText === '') return undefined
    return { name: node.name, prefix, uri, attrs, children }
  }
  const collectUsedPrefixes = (node: CleanNode, hoisted: Map<string, string>, inherited: ReadonlyMap<string, string>): void => {
    const recordBinding = (prefix: string, uri: string): void => {
      if (!uri || !allowedNamespaceUris.has(uri) || prefix === 'xml' || prefix === '') return
      if (inherited.get(prefix) === uri || hoisted.get(prefix) === uri) return
      if (!inherited.has(prefix) && !hoisted.has(prefix)) hoisted.set(prefix, uri)
    }
    recordBinding(node.prefix, node.uri)
    for (const attr of node.attrs) recordBinding(attr.prefix, attr.uri)
    for (const child of node.children) if (typeof child !== 'string') collectUsedPrefixes(child, hoisted, inherited)
  }
  const serializeClean = (node: CleanNode, scope: ReadonlyMap<string, string>, extraDecls = ''): string => {
    const nextScope = new Map(scope)
    let localDecls = extraDecls
    const ensureBinding = (prefix: string, uri: string): void => {
      if (!uri || !allowedNamespaceUris.has(uri) || prefix === 'xml') return
      if (nextScope.get(prefix) === uri) return
      nextScope.set(prefix, uri)
      localDecls += ` xmlns${prefix ? ':' + prefix : ''}="${uri.replaceAll('"', '&quot;')}"`
    }
    ensureBinding(node.prefix, node.uri)
    for (const attr of node.attrs) ensureBinding(attr.prefix, attr.uri)
    const attrsText = node.attrs.map(a => ` ${a.name}=${a.value}`).join('')
    const body = node.children.map(c => typeof c === 'string' ? c : serializeClean(c, nextScope)).join('')
    return `<${node.name}${localDecls}${attrsText}>${body}</${node.name}>`
  }

  const descriptions: string[] = []
  const outerScope = new Map<string, string>([['rdf', namespaces.rdf]])
  const visit = (node: Node): void => {
    const [prefix, uri, local] = splitName(node.name, node.ns)
    if (uri === namespaces.rdf && local === 'Description') {
      const attrs = filterAttrs(node, false)
      const children: CleanNode[] = []
      for (const child of node.children) {
        if (typeof child === 'string') continue
        const [, cUri, cLocal] = splitName(child.name, child.ns)
        if (!preserved(cUri, cLocal)) continue
        const cleaned = filterSubtree(child)
        if (cleaned) children.push(cleaned)
      }
      if (attrs.length || children.length) {
        const cleanDesc: CleanNode = { name: node.name, prefix, uri, attrs, children }
        const hoisted = new Map<string, string>()
        collectUsedPrefixes(cleanDesc, hoisted, outerScope)
        const descScope = new Map<string, string>([...outerScope, ...hoisted])
        const declarations = [...hoisted.entries()]
          .map(([p, value]) => ` xmlns:${p}="${value.replaceAll('"', '&quot;')}"`)
          .join('')
        descriptions.push(serializeClean(cleanDesc, descScope, declarations))
      }
      // 不再对已处理的 rdf:Description 内部重复向下遍历，避免嵌套 rdf:Description 重复输出或从非白名单子树逃逸
      return
    }
    for (const child of node.children) if (typeof child !== 'string') visit(child)
  }
  for (const node of holder.children) if (typeof node !== 'string') visit(node)
  if (!descriptions.length) return
  return encoder.encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${namespaces.rdf}">${descriptions.join('')}</rdf:RDF></x:xmpmeta>`)
}

// Photoshop APP13 中只改写 IPTC 隐私字段，结构异常或扩展长度直接整段丢弃 IPTC。
export function cleanIptc(input: Uint8Array): Uint8Array | undefined {
  const parts: Uint8Array[] = []
  let hasDataTag = false
  for (let p = 0; p < input.length;) {
    if (p + 5 > input.length || input[p] !== 0x1c) return
    const record = input[p + 1], tag = input[p + 2], length = view(input).getUint16(p + 3)
    if ((length & 0x8000) || p + 5 + length > input.length) return
    const payload = input.subarray(p + 5, p + 5 + length)
    // 移除 IPTC 2:110 (Credit) 与 2:115 (Source)，防止 Gemini/Imagen 等 AI 归属字段残留
    if (record === 1 && [0, 90].includes(tag)) {
      parts.push(input.subarray(p, p + 5 + length))
    } else if (record === 2 && tag === 0) {
      parts.push(input.subarray(p, p + 5 + length))
    } else if (record === 2 && [80, 85, 116].includes(tag)) {
      if (!hasAiAttribution(latin.decode(payload))) {
        hasDataTag = true
        parts.push(input.subarray(p, p + 5 + length))
      }
    }
    p += 5 + length
  }
  return hasDataTag ? cat(...parts) : undefined
}
export function cleanPhotoshop(b: Uint8Array): Uint8Array | undefined {
  if (b.length < 14 || ascii(b.subarray(0, 14)) !== 'Photoshop 3.0\0') return
  const parts: Uint8Array[] = [b.subarray(0, 14)]
  for (let p = 14; p < b.length;) {
    if (p + 12 > b.length || !['8BIM', '8B64'].includes(ascii(b.subarray(p, p + 4)))) return
    const id = view(b).getUint16(p + 4), nameSize = b[p + 6] + 1, sizeAt = p + 6 + nameSize + (nameSize & 1)
    if (sizeAt + 4 > b.length) return
    const length = view(b).getUint32(sizeAt), start = sizeAt + 4, end = start + length + (length & 1)
    if (end > b.length) return
    if (id === 0x0404) {
      const data = cleanIptc(b.subarray(start, start + length))
      if (data) {
        const resource = new Uint8Array(start - p + data.length + (data.length & 1))
        resource.set(b.subarray(p, start)); view(resource).setUint32(sizeAt - p, data.length); resource.set(data, start - p); parts.push(resource)
      }
    } else if ([0x03ed, 0x040f, 0x0410, 0x040a, 0x040b].includes(id)) parts.push(b.subarray(p, end))
    p = end
  }
  return parts.length > 1 ? cat(...parts) : undefined
}
