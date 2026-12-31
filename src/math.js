const { mathjax } = require('mathjax-full/js/mathjax.js')
const { TeX } = require('mathjax-full/js/input/tex.js')
const { SVG } = require('mathjax-full/js/output/svg.js')
const { SVGmtable } = require('mathjax-full/js/output/svg/Wrappers/mtable.js')
const { liteAdaptor } = require('mathjax-full/js/adaptors/liteAdaptor.js')
const { RegisterHTMLHandler } = require('mathjax-full/js/handlers/html.js')
require('mathjax-full/js/input/tex/ams/AmsConfiguration.js')
require('mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js')
require('mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js')
require('mathjax-full/js/input/tex/amscd/AmsCdConfiguration.js')
require('mathjax-full/js/input/tex/braket/BraketConfiguration.js')
require('mathjax-full/js/input/tex/extpfeil/ExtpfeilConfiguration.js')
require('mathjax-full/js/input/tex/upgreek/UpgreekConfiguration.js')
require('mathjax-full/js/input/tex/color/ColorConfiguration.js')
require('mathjax-full/js/input/tex/cancel/CancelConfiguration.js')

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const NS = 'http://www.w3.org/2000/svg'
const INK = '#202932'

// MathJax normally puts explicit equation numbers in a separate 100%-wide
// viewport that needs its stylesheet. Retain its row positions and tag glyphs,
// but place them at a fixed distance from the table, in the same coordinate space.
class ArticleTable extends SVGmtable {
  getPercentageWidth() {
    if (!this.hasLabels) super.getPercentageWidth()
  }
  topTable(svg, labels, side) {
    const gap = this.length2em(this.node.attributes.get('minlabelspacing'))
    const x = side === 'left' ? -this.getTableData().L - gap : this.getWidth() + gap
    this.adaptor.removeAttribute(labels, 'transform')
    this.place(x, 0, labels)
    this.adaptor.append(svg, labels)
  }
}

// One TeX state per article, in source order. No loader, \require, HTML,
// external fonts or global Obsidian MathJax configuration.
function createTypesetter() {
  const input = new TeX({
    packages: ['base', 'ams', 'newcommand', 'boldsymbol', 'amscd', 'braket', 'extpfeil', 'upgreek', 'color', 'cancel'],
    maxMacros: 1000,
    maxBuffer: 16 * 1024,
    formatError(_jax, error) {
      const problem = new Error(error.message)
      problem.texId = error.id
      throw problem
    }
  })
  const output = new SVG({ fontCache: 'none' })
  output.factory.setNodeClass('mtable', ArticleTable)
  const doc = mathjax.document('', { InputJax: input, OutputJax: output })
  return (tex, display, fontSize) => {
    if (!tex.trim()) throw new Error('公式为空。')
    if (tex.length > 16000) throw new Error('单条公式过长，请分段。')
    // MathJax SVG uses 1000 units per em. Match the x-height of surrounding
    // Latin text, not the full Chinese character box. Keep a TeX baseline at y=0.
    const ex = fontSize * 0.5
    const em = ex / output.font.params.x_height
    const container = doc.convert(tex, { display, em, ex, containerWidth: 320 })
    const raw = adaptor.firstChild(container)
    if (!raw || adaptor.kind(raw) !== 'svg' || !adaptor.getAttribute(raw, 'viewBox')) {
      throw new Error('公式无固定尺寸，无法安全导出。')
    }
    if (adaptor.tags(raw, 'g').some(g => adaptor.getAttribute(g, 'data-mml-node') === 'merror')) {
      throw new Error('MathJax 产生错误节点。')
    }
    const hasInk = ['path', 'rect', 'line', 'text'].some(tag => adaptor.tags(raw, tag).length)
    if (!hasInk) {
      if (/^\s*\\(?:newcommand|renewcommand|def|DeclareMathOperator)\b/.test(tex)) return null
      throw new Error('公式没有可见字形。')
    }
    return { raw, unit: em / 1000 }
  }
}

// Recreate only inert geometry. Never put untrusted HTML or arbitrary MathJax
// markup into the DOM. Unsupported glyphs must not disappear from the export.
const geometry = new Set(['g', 'path', 'rect', 'line', 'text', 'svg'])
const attrs = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height',
  'transform', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'font-size'])
const colors = new Set(['red', 'green', 'blue', 'black', 'purple', 'orange', 'teal', 'gray', 'brown', 'navy', 'yellow'])

function viewport(node, nested) {
  const box = (adaptor.getAttribute(node, 'viewBox') || '').trim().split(/\s+/)
  const valid = s => /^-?(?:\d+\.?\d*|\.\d+)$/.test(s) && Math.abs(Number(s)) <= 1000000
  if (box.length !== 4 || !box.every(valid) || !(box[2] > 0 && box[3] > 0)) {
    throw new Error('公式视口的范围无效。')
  }
  if (nested) {
    // MathJax 3.2.2 stretches the middle of a delimiter to 150% and intentionally
    // clips it in a 1:1 viewport. A percentage-sized table is not such a glyph.
    const dims = ['x', 'y', 'width', 'height'].map(k => adaptor.getAttribute(node, k))
    const aspect = adaptor.getAttribute(node, 'preserveAspectRatio')
    if (!dims.every(valid) || Number(dims[2]) !== Number(box[2]) || Number(dims[3]) !== Number(box[3]) ||
        (aspect != null && !['none', 'xMidYMid', 'xMidYMid meet'].includes(aspect)) ||
        !node.children.length || node.children.some(c => c.kind !== 'path')) {
      throw new Error('嵌套视口不是固定尺寸的伸缩字形。')
    }
  }
  return box.map(Number)
}

function buildShape(node, mode) {
  const kind = adaptor.kind(node)
  if (!geometry.has(kind)) throw new Error('不支持的公式图元 ' + kind)
  if (kind === 'svg') viewport(node, true)
  const el = document.createElementNS(NS, kind)
  for (const { name, value } of adaptor.allAttributes(node)) {
    if (name.startsWith('data-') || name === 'font-family' || name === 'id' || name === 'braketbar') continue
    if (kind === 'svg') {
      if (!['x', 'y', 'width', 'height', 'viewBox', 'preserveAspectRatio'].includes(name)) {
        throw new Error('不支持的视口属性 ' + name)
      }
      el.setAttribute(name, value)
      el.setAttribute('overflow', 'hidden')
      continue
    }
    if (kind === 'text' && ((name === 'font-style' && value === 'italic') ||
        (name === 'font-weight' && value === 'bold'))) {
      el.setAttribute(name, value)
      continue
    }
    if (name === 'class' && (kind === 'line' || kind === 'rect') && /^mjx-(solid|dashed|dotted)$/.test(value)) {
      el.setAttribute('fill', 'none')
      el.setAttribute('stroke-width', '70')
      if (value === 'mjx-dashed') el.setAttribute('stroke-dasharray', '140')
      if (value === 'mjx-dotted') {
        el.setAttribute('stroke-dasharray', '0 140')
        el.setAttribute('stroke-linecap', 'round')
      }
      continue
    }
    if (name === 'stroke' || name === 'fill') {
      if (value !== 'currentColor' && value !== 'none' && !colors.has(value) &&
          !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value)) throw new Error('不支持该公式自定义颜色。')
      el.setAttribute(name, value === 'currentColor' ? INK : value)
    } else if (attrs.has(name)) el.setAttribute(name, value)
    else throw new Error('不支持的公式属性 ' + name)
  }
  if (kind === 'text') {
    const text = adaptor.textContent(node)
    if (node.children.some(c => c.kind !== '#text')) throw new Error('公式文字中有非文字节点。')
    // MathJax can insert an empty text node beside the real paths of a tag.
    if (!text && adaptor.getAttribute(node, 'data-id-align')) return document.createDocumentFragment()
    if (!/^[\p{Script=Han}\p{Script=Greek}，。、“”‘’（）！？：；\u2010\u2080-\u2089\u{1d552}-\u{1d56b}]+$/u.test(text)) {
      throw new Error('缺少矢量字形「' + text.slice(0, 16) + '」，请检查字符或改用 TeX 命令。')
    }
    if (mode === 'svg') throw new Error('公式含依赖本机字体的字符，纯路径 SVG 无法保留，请切换 PNG。')
    el.setAttribute('font-family', 'sans-serif')
    el.textContent = text
  } else {
    for (const child of adaptor.childNodes(node)) el.append(buildShape(child, mode))
  }
  return el
}

function layout({ raw, unit }, stage, mode) {
  const [x, y, w, h] = viewport(raw, false)
  const svg = document.createElementNS(NS, 'svg')
  for (const child of adaptor.childNodes(raw)) svg.append(buildShape(child, mode))
  // getBBox can include the invisible, intentionally clipped ends of a stretched
  // glyph. Measure the viewport rectangle, then restore the original path.
  const clips = [...svg.querySelectorAll('svg')].map(inner => {
    const rect = document.createElementNS(NS, 'rect')
    for (const key of ['x', 'y', 'width', 'height']) rect.setAttribute(key, inner.getAttribute(key))
    inner.replaceWith(rect)
    return { rect, inner }
  })
  stage.append(svg)
  let ink
  try { ink = svg.getBBox() } finally { svg.remove() }
  for (const { rect, inner } of clips) rect.replaceWith(inner)
  if (!(ink.width > 0 && ink.height > 0)) throw new Error('无法测量公式字形。')
  const left = Math.floor(Math.min(x, ink.x) * unit) - 1
  const top = Math.floor(Math.min(y, ink.y) * unit) - 1
  const right = Math.ceil(Math.max(x + w, ink.x + ink.width) * unit) + 1
  const bottom = Math.ceil(Math.max(y + h, ink.y + ink.height) * unit) + 1
  const width = right - left
  const height = bottom - top
  if (!(width > 0 && height > 0 && width * height <= 3000000 && Math.max(width, height) <= 4096)) {
    throw new Error('尺寸异常或过大，请拆成多行或多个公式。')
  }
  svg.setAttribute('viewBox', [left, top, width, height].map(v => v / unit).join(' '))
  svg.setAttribute('width', width)
  svg.setAttribute('height', height)
  return { svg, width, height, bottom }
}

async function rasterize(svg, width, height, scale) {
  const w = width * scale
  const h = height * scale
  if (Math.max(w, h) > 8192 || w * h > 12000000) {
    throw new Error('超过高清画布安全范围，请改为 2 倍 PNG 或手动分行。')
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  svg.setAttribute('width', w)
  svg.setAttribute('height', h)
  const image = new Image()
  const xml = new XMLSerializer().serializeToString(svg)
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
  await image.decode()
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('无法创建公式画布。')
  ctx.drawImage(image, 0, 0)
  const rgba = ctx.getImageData(0, 0, w, h).data
  let visible = false
  for (let i = 3; i < rgba.length; i += 4) {
    if (!rgba[i]) continue
    visible = true
    const p = (i - 3) / 4
    if (p < w || p >= w * (h - 1) || p % w === 0 || p % w === w - 1) {
      throw new Error('字形接触画布边界，可能裁切，请检查公式。')
    }
  }
  if (!visible) throw new Error('PNG 栅格化后为空。')
  const png = document.createElement('img')
  png.src = canvas.toDataURL('image/png')
  canvas.width = canvas.height = 0
  if (!png.src.startsWith('data:image/png;base64,')) throw new Error('PNG 编码失败。')
  await png.decode()
  png.width = width
  return png
}

async function renderFormula(formula, stage, mode, display, tex) {
  const { svg, width, height, bottom } = layout(formula, stage, mode)
  const hasText = !!svg.querySelector('text')
  const hasColor = [...svg.querySelectorAll('[fill],[stroke]')].some(node =>
    ['fill', 'stroke'].some(key => ![null, 'none', INK].includes(node.getAttribute(key))))
  const el = mode === 'svg' ? svg : await rasterize(svg, width, height, mode === 'png2' ? 2 : 4)
  const label = '公式 ' + tex
  if (mode !== 'svg') el.alt = label
  else {
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', label)
  }
  // Width attribute survives some CSS-only filters. Auto height preserves the
  // aspect ratio when a narrow viewport shrinks a display equation.
  el.style.cssText = 'display:inline-block;max-width:100%;height:auto;width:' + width +
    'px;margin:' + (display ? '0 auto' : '0 1px') +
    ';vertical-align:' + (display ? 'middle' : -bottom + 'px') + ';'
  return { el, width, hasText, hasColor }
}

module.exports = { createTypesetter, renderFormula, viewport }
