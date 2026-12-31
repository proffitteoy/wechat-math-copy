const { parse, paragraphContent } = require('./parse')
const { createTypesetter, renderFormula } = require('./math')

function element(tag, style, text) {
  const el = document.createElement(tag)
  if (style) el.style.cssText = style
  if (text != null) el.textContent = text
  return el
}

const codeStyle = 'font:14px/1.65 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;'
const paragraph = 'margin:0 0 16px;line-height:1.85;text-align:left;text-indent:0;'

const calloutLabels = new Map(Object.entries({
  note: '笔记', abstract: '摘要', summary: '摘要', info: '信息', tip: '提示', tips: '提示',
  important: '重要', success: '成功', check: '检查', question: '问题', problem: '问题',
  warning: '警告', failure: '失败', error: '错误', example: '示例', quote: '引文',
  definition: '定义', proposition: '命题'
}))

// Only consume literal markers in the first paragraph of a quote. Keep the
// inline nodes of the title, including math, and any soft-wrapped body.
function calloutParts(quote, source) {
  const [p, ...rest] = quote.children
  if (p?.type !== 'paragraph' || p.children[0]?.type !== 'text') return
  const first = p.children[0]
  if (!source.startsWith('[!', p.position.start.offset)) return
  const match = /^\[!([\w-]+)(?:\|[^\]\n]*)?\][+-]?[ \t]*/.exec(first.value)
  if (!match) return
  const title = [], body = []
  const line = p.position.start.line
  let inBody = false
  for (const child of p.children) {
    if (child.position && child.position.start.line !== line) inBody = true
    if (inBody) { body.push(child); continue }
    if (child.type === 'break') { inBody = true; continue }
    if (child.type !== 'text') { title.push(child); continue }
    const value = child === first ? child.value.slice(match[0].length) : child.value
    const split = value.indexOf('\n')
    const head = split < 0 ? value : value.slice(0, split)
    if (head) title.push({ ...child, value: head })
    if (split >= 0) {
      inBody = true
      if (value.length > split + 1) body.push({ ...child, value: value.slice(split + 1) })
    }
  }
  if (!title.length) title.push({ ...first, value: calloutLabels.get(match[1].toLowerCase()) || match[1] })
  if (body.length) rest.unshift({ ...p, children: body })
  return { title, body: rest }
}

async function renderArticle(markdown, mode, signal, progress) {
  const { tree, source, issues } = parse(markdown)
  const definitions = new Map(tree.children.filter(n => n.type === 'definition').map(n => [n.identifier, n]))
  const article = element('section', 'font-family:Arial,"Microsoft YaHei",sans-serif;font-size:16px;' +
    'color:#202932;line-height:1.85;text-align:left;overflow-wrap:anywhere;word-break:normal;')
  const stats = { inline: 0, display: 0, macros: 0 }
  const typeset = createTypesetter()
  const host = element('div', 'position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;')
  const stage = host.attachShadow({ mode: 'closed' })
  document.body.append(host)
  let count = 0

  function report(node, message, error = false) {
    issues.push({ line: node.position?.start.line ?? '?', message, error })
  }
  function problem(node, parent, message) {
    report(node, message, true)
    parent.append(element('span', 'color:#a12622;background:#fff1ef;', '〔第 ' + node.position.start.line + ' 行有误〕'))
  }

  async function formula(node, parent, size, available) {
    const display = node.type === 'math'
    const tex = node.value
    if (++count % 12 === 0) {
      progress(count)
      await new Promise(resolve => setTimeout(resolve, 0))
      signal.throwIfAborted()
    }
    if (node.problem) return problem(node, parent, node.problem)
    if (!display && /^\s/.test(tex)) {
      report(node, '行内公式开头有空格，已按公式排版。请核对分隔符，字面美元符号可写为 \\$。')
    }
    if (display && !['SECTION', 'LI', 'BLOCKQUOTE', 'ASIDE'].includes(parent.tagName)) {
      return problem(node, parent, '请把块公式移到独立段落。')
    }
    try {
      const shape = typeset(tex, display, display ? 17 : size)
      if (!shape) {
        stats.macros++
        return
      }
      const { el, width, hasText, hasColor } = await renderFormula(shape, stage, mode, display, tex)
      if (hasText) report(node, '公式含使用本机字体栅格化的字符，请核对是否缺字或错位。')
      if (hasColor) report(node, '公式使用自定义颜色，请核对白底和深色模式下的对比度。')
      if (width > available) {
        const percent = Math.floor(100 * available / width)
        report(node, '公式宽 ' + width + ' px，窄屏可能缩至 ' + percent + '%。' +
          (display ? '建议用 aligned 手动分行。' : '建议改成独立的多行块公式。'))
      }
      if (display) {
        // Keep a real paragraph and an inline child. Margin also helps if
        // an editor forces the child to display:block but retains its CSS.
        const p = element('p', 'margin:18px 0;text-align:center;text-indent:0;line-height:1.5;')
        p.setAttribute('align', 'center')
        p.append(el)
        parent.append(p)
        stats.display++
      } else {
        parent.append(el)
        stats.inline++
      }
    } catch (error) {
      problem(node, parent, '公式渲染失败，' + (error.message || '未知错误'))
    }
  }

  async function render(node, parent, size, available) {
    signal.throwIfAborted()
    const children = node.children || []
    let el
    switch (node.type) {
      case 'definition':
      case 'yaml':
        return
      case 'text': {
        // GFM can synthesize text nodes without offsets around an autolink.
        const raw = node.position ? source.slice(node.position.start.offset, node.position.end.offset) : ''
        if (raw.includes('\\(') && raw.includes('\\)') || raw.includes('\\[') && raw.includes('\\]')) {
          report(node, '反斜杠括号按 Markdown 转义处理。若为公式，请使用 $ 或 $$。')
        }
        if (node.value.includes('[[') || node.value.includes('%%')) {
          report(node, '双链、嵌入或 Obsidian 注释以字面文本保留，请核对。')
        }
        const lines = node.value.split('\n')
        lines.forEach((text, i) => {
          if (i) parent.append(element('br'))
          if (text) parent.append(text)
        })
        return
      }
      case 'break':
        parent.append(element('br'))
        return
      case 'math':
      case 'inlineMath':
        return formula(node, parent, size, available)
      case 'paragraph': {
        // A same-line $$...$$ token is phrasing content in Markdown but a
        // standalone paragraph in our HTML. Never nest <p> inside <p>.
        let p = element('p', paragraph)
        function flush() {
          while (p.firstChild?.nodeName === 'BR') p.firstChild.remove()
          while (p.lastChild?.nodeName === 'BR') p.lastChild.remove()
          if (p.textContent.trim() || p.querySelector('img,svg')) parent.append(p)
          p = element('p', paragraph)
        }
        for (const child of paragraphContent(children)) {
          if (child.type === 'math') {
            flush()
            await render(child, parent, size, available)
          } else await render(child, p, size, available)
        }
        flush()
        return
      }
      case 'heading':
        size = [0, 24, 21, 18, 17, 16, 16][node.depth]
        el = element('h' + node.depth, 'font-size:' + size + 'px;font-weight:700;line-height:1.45;' +
          'margin:24px 0 14px;color:#174f50;')
        break
      case 'emphasis': el = element('em', 'font-style:italic;'); break
      case 'strong': el = element('strong', 'font-weight:700;color:#164e50;'); break
      case 'delete': el = element('del', 'text-decoration:line-through;'); break
      case 'thematicBreak':
        parent.append(element('hr', 'margin:24px 0;border:0;border-top:1px solid #cad6d6;'))
        return
      case 'blockquote': {
        el = element('blockquote', 'margin:16px 0;padding:8px 12px;border-left:3px solid #39827c;background:#f2f7f6;')
        available -= 27
        const callout = calloutParts(node, source)
        if (callout) {
          const title = element('p', 'margin:0 0 8px;font-weight:700;color:#145f5d;line-height:1.7;')
          el.append(title)
          parent.append(el)
          for (const item of callout.title) await render(item, title, size, available)
          for (const item of callout.body) await render(item, el, size, available)
          return
        }
        break
      }
      case 'list':
        el = element(node.ordered ? 'ol' : 'ul', 'padding-left:24px;margin:12px 0;')
        if (node.ordered) el.start = node.start
        available -= 24
        break
      case 'listItem':
        el = element('li', 'margin:5px 0;')
        break
      case 'inlineCode':
        parent.append(element('code', codeStyle + 'padding:2px 4px;color:#903e23;background:#f4f3f1;', node.value))
        return
      case 'code':
        el = element('pre', codeStyle + 'margin:16px 0;padding:12px;background:#f3f5f6;')
        el.append(element('code', codeStyle, node.value))
        break
      case 'link':
      case 'linkReference': {
        const target = node.type === 'link' ? node : definitions.get(node.identifier)
        let url
        try { url = new URL(target?.url) } catch { /* Keep the visible label. */ }
        if (url && ['https:', 'http:', 'mailto:'].includes(url.protocol) && !url.username && !url.password) {
          el = element('a', 'color:#176962;text-decoration:underline;')
          el.href = url.href
        } else {
          el = element('span')
          report(node, '本地或不安全的链接仅保留文字。')
        }
        break
      }
      case 'table':
        el = element('table', 'width:100%;table-layout:fixed;border-collapse:collapse;margin:16px 0;font-size:15px;')
        for (const [i, row] of children.entries()) {
          const tr = el.insertRow()
          for (const [j, cell] of row.children.entries()) {
            const td = element(i ? 'td' : 'th', 'border:1px solid #cfdcda;padding:6px;text-align:' +
              (node.align[j] || 'left') + ';' + (i ? '' : 'background:#eef6f4;'))
            for (const child of cell.children) await render(child, td, 15, Math.max(1, available / node.align.length - 14))
            tr.append(td)
          }
        }
        break
      case 'footnoteReference':
        parent.append(element('sup', 'color:#176962;', '[' + node.label + ']'))
        return
      case 'footnoteDefinition':
        el = element('aside', 'font-size:14px;color:#4a5b61;', '[' + node.label + '] ')
        size = 14
        break
      case 'html':
        parent.append(node.value)
        report(node, '原始 HTML 已转为可见文字。')
        return
      case 'image':
      case 'imageReference':
        parent.append('〔图片 ' + (node.alt || '未命名') + '〕')
        report(node, '未加载或上传外部图片，正文保留占位文字，请手动插图。')
        return
      default:
        parent.append(source.slice(node.position.start.offset, node.position.end.offset))
        report(node, '未识别的 Markdown 节点，保留原文。')
        return
    }
    parent.append(el)
    if (node.type !== 'table') {
      for (const child of children) await render(child, el, size, Math.max(1, available))
    }
    if (node.type === 'listItem' && node.checked != null) {
      const first = el.querySelector(':scope > p:first-child:not([align])') || el
      first.prepend(node.checked ? '☑ ' : '☐ ')
    }
  }

  try {
    for (const node of tree.children) await render(node, article, 16, 320)
    signal.throwIfAborted()
    if (!article.textContent.trim() && !article.querySelector('svg,img')) {
      issues.push({ line: 1, error: true, message: '没有可复制的正文。' })
    }
    return { article, stats, issues }
  } finally {
    host.remove()
  }
}

// Derive plain text from the same content, without front matter, hidden link
// targets or Markdown headings/fences. TeX remains readable in plain editors.
function plainText(node) {
  if (node.nodeType === 3) return node.data
  if (node.localName === 'img') return node.alt.slice(3)
  if (node.localName === 'svg') return node.getAttribute('aria-label').slice(3)
  const text = Array.from(node.childNodes, plainText).join('')
  if (['td', 'th'].includes(node.localName)) return text + '\t'
  return text + (/^(br|hr|p|pre|tr|h[1-6]|li|aside)$/.test(node.localName) ? '\n' : '')
}

module.exports = { renderArticle, plainText, element }
