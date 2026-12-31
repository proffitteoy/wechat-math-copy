const { Plugin, Modal, MarkdownView, Notice } = require('obsidian')
const { renderArticle, plainText, element } = require('./article')

// Prefer the desktop clipboard to avoid an extra browser HTML rewrite.
// A successful write is not evidence that a receiving editor kept the math.
async function copyRich(html, text) {
  let clipboard
  try { clipboard = require('electron').clipboard } catch { /* Browser-only host. */ }
  if (clipboard?.write) {
    clipboard.write({ text, html })
    return 'Electron'
  }
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' })
    })])
    return '浏览器'
  }
  throw new Error('Rich clipboard unavailable')
}

class Preview extends Modal {
  constructor(app, source) {
    super(app)
    this.source = source
  }

  onOpen() {
    this.setTitle('公众号公式排版')
    this.modalEl.style.width = 'min(820px, 94vw)'
    const tools = element('div', 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:4px 0 12px;')
    const mode = element('select')
    mode.setAttribute('aria-label', '公式格式')
    mode.add(new Option('高清 PNG · 4 倍', 'png'))
    mode.add(new Option('精简 PNG · 2 倍', 'png2'))
    mode.add(new Option('路径 SVG · 实验', 'svg'))
    const width = element('select')
    width.setAttribute('aria-label', '预览正文宽度')
    for (const px of [375, 320, 600]) width.add(new Option('正文 ' + px + ' px', px))
    const copy = element('button', 'margin-left:auto;', '复制富文本')
    copy.className = 'mod-cta'
    tools.append(mode, width, copy)
    const note = element('div', 'font-size:13px;color:var(--text-muted);margin-bottom:10px;')
    const status = element('div', 'font-size:13px;margin:8px 0;font-variant-numeric:tabular-nums;')
    status.setAttribute('role', 'status')
    const issues = element('div', 'max-height:14vh;overflow:auto;font-size:13px;')
    const panel = element('div', 'background:var(--background-secondary);overflow:auto;height:51vh;padding:14px 0;margin-top:10px;')
    const sheet = element('div', 'box-sizing:content-box;max-width:calc(100% - 36px);padding:1px 16px 18px;background:white;margin:0 auto;')
    const shadow = sheet.attachShadow({ mode: 'open' })
    // Preview links are inert. Only the article itself goes to the clipboard.
    shadow.addEventListener('click', event => event.preventDefault())
    panel.append(sheet)
    this.contentEl.append(tools, note, status, issues, panel)
    width.onchange = () => { sheet.style.width = width.value + 'px' }
    width.onchange()

    let output
    const refresh = async () => {
      this.job?.abort()
      const job = this.job = new AbortController()
      output = null
      copy.disabled = true
      issues.replaceChildren()
      shadow.replaceChildren()
      status.textContent = '正在排版…'
      note.textContent = '仅本地预览。' + (mode.value !== 'svg'
        ? '粘贴后请检查图片、基线和块公式居中。长文可选 2 倍以减小体积。'
        : '编辑器可能删除 SVG 或其内部路径，请先试贴。') + ' 如出现 Markdown 转换提示，请先保持原样。'
      try {
        const result = await renderArticle(this.source, mode.value, job.signal, n => {
          status.textContent = '正在排版第 ' + n + ' 个公式…'
        })
        if (job.signal.aborted) return
        const { article, stats } = result
        shadow.replaceChildren(article)
        panel.scrollTop = 0
        const html = article.outerHTML
        const bytes = new TextEncoder().encode(html).length
        const errors = result.issues.filter(issue => issue.error).length
        status.textContent = '行内 ' + stats.inline + '　块公式 ' + stats.display + '　宏定义块 ' + stats.macros +
          '　HTML ' + (bytes / 1024).toFixed(1) + ' KiB　' + (errors ? errors + ' 处错误，已暂停复制' : '可复制')
        for (const issue of result.issues.sort((a, b) => a.line - b.line)) {
          issues.append(element('div', 'color:var(--text-' + (issue.error ? 'error' : 'warning') + ');',
            (issue.error ? '错误' : '提示') + ' · 第 ' + issue.line + ' 行　' + issue.message))
        }
        if (!errors) {
          output = { html, text: plainText(article).trim() }
          copy.disabled = false
        }
      } catch (error) {
        if (!job.signal.aborted) status.textContent = '排版失败，未复制。' + error.message
      }
    }
    mode.onchange = refresh
    copy.onclick = async () => {
      if (!output || copy.disabled) return
      const snapshot = output
      copy.disabled = true
      try {
        const via = await copyRich(snapshot.html, snapshot.text)
        new Notice('富文本已写入剪贴板（' + via + '）。请手动粘贴并核对公式。')
      } catch {
        new Notice('富文本写入失败。请检查剪贴板权限，未尝试纯文本降级。')
      } finally {
        if (snapshot === output) copy.disabled = false
      }
    }
    void refresh()
  }

  onClose() {
    this.job?.abort()
    this.contentEl.replaceChildren()
  }
}

module.exports = class WechatMathCopy extends Plugin {
  onload() {
    const preview = () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView)
      if (!view) return new Notice('请先打开一篇 Markdown 笔记。')
      new Preview(this.app, view.getViewData()).open()
    }
    this.addCommand({ id: 'preview', name: '预览并复制当前笔记', callback: preview })
    this.addRibbonIcon('sigma', '公众号公式排版', preview)
  }
}
