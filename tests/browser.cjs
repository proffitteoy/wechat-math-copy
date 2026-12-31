// Run the actual desktop bundle in isolated Chromium with mock Obsidian and
// clipboard interfaces. No system clipboard, vault, network or WeChat session.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const puppeteer = require('puppeteer-core')
const root = path.resolve(__dirname, '..')
const manifest = require('../manifest.json')
const dist = path.join(root, 'dist', manifest.id)
const sample = file => fs.readFileSync(path.join(root, 'examples', file + '.md'), 'utf8')
const artifacts = process.env.MATH_TEST_OUTPUT
const executablePath = process.env.CHROME_PATH

function mockHost() {
  window.module = { exports: {} }
  window.received = []
  window.notifications = []
  window.route = 'electron'
  // A real ClipboardItem can be constructed in this file: origin. Its data
  // is handed to this in-memory test double, never to an OS service.
  Object.defineProperty(navigator, 'clipboard', { value: {
    async write([item]) {
      if (route === 'reject') throw new Error('Denied')
      received.push({
        html: await (await item.getType('text/html')).text(),
        text: await (await item.getType('text/plain')).text()
      })
    }
  } })
  const api = {
    MarkdownView: class {},
    Notice: class { constructor(message) { notifications.push(message) } },
    Plugin: class {
      app = { workspace: { getActiveViewOfType: () => ({ getViewData: () => window.markdown }) } }
      addCommand(command) { window.command = command }
      addRibbonIcon(id, title, callback) { window.ribbon = callback }
    },
    Modal: class {
      constructor() {
        this.modalEl = document.createElement('main')
        this.contentEl = document.createElement('div')
        this.modalEl.append(this.contentEl)
      }
      setTitle(text) { this.modalEl.dataset.title = text }
      open() {
        window.dialog = this
        document.body.append(this.modalEl)
        this.onOpen()
      }
      close() {
        this.onClose()
        this.modalEl.remove()
      }
    }
  }
  window.require = name => {
    if (name === 'obsidian') return api
    if (name === 'electron' && route === 'electron') return { clipboard: { write: item => received.push(item) } }
    throw new Error('Unavailable ' + name)
  }
  window.startPreview = (source, mode) => {
    window.dialog?.close()
    window.markdown = source
    window.command.callback()
    const selector = document.querySelector('select')
    if (mode !== 'png') {
      selector.value = mode
      selector.onchange()
    }
  }
  window.statusLine = () => document.querySelector('[role=status]').textContent
  window.sheet = () => Array.from(document.querySelectorAll('main div')).find(el => el.shadowRoot)
}

// Deliberate transformations, not a model of WeChat's undocumented filters.
// Signed distance between equation centre and the centre of its parent.
async function alignmentStudy() {
  const root = document.createElement('div')
  root.style.width = '320px'
  root.style.textAlign = 'left'
  document.body.append(root)
  root.innerHTML = received.at(-1).html
  const sample = root.querySelector('p[align="center"]')
  const result = {}
  const scenarios = ['original', 'noMargin', 'noParentStyle', 'noChildStyle', 'forceBlock', 'noAlign', 'noStyles', 'stripped']
  for (const variant of ['margin', 'css', 'align', 'combined']) {
    result[variant] = []
    for (const change of scenarios) {
      const p = sample.cloneNode(true)
      const child = p.firstElementChild
      root.append(p)
      if (child.localName === 'img') await child.decode()
      if (variant === 'margin' || variant === 'css') p.removeAttribute('align')
      if (variant === 'margin') {
        p.style.removeProperty('text-align')
        child.style.display = 'block'
      } else if (variant !== 'combined') child.style.margin = '0'
      if (change === 'noMargin') child.style.removeProperty('margin')
      if (['noParentStyle', 'noStyles', 'stripped'].includes(change)) p.removeAttribute('style')
      if (['noChildStyle', 'noStyles', 'stripped'].includes(change)) child.removeAttribute('style')
      if (change === 'forceBlock') child.style.display = 'block'
      if (['noAlign', 'stripped'].includes(change)) p.removeAttribute('align')
      const a = p.getBoundingClientRect()
      const b = child.getBoundingClientRect()
      result[variant].push(+(b.left + b.width / 2 - a.left - a.width / 2).toFixed(2))
      p.remove()
    }
  }
  root.remove()
  return result
}

async function inspectCopy(scale) {
  const html = received.at(-1).html
  const root = document.createElement('div')
  document.body.append(root)
  // Verify the HTML after parsing from a string, outside the preview shadow.
  root.innerHTML = html
  await Promise.all([...root.querySelectorAll('img')].map(img => img.decode()))
  const figures = [...root.querySelectorAll('img,svg[role="img"]')]
  for (const el of figures) {
    if (el.localName === 'img') {
      if (!el.src.startsWith('data:image/png;base64,') || el.naturalWidth !== scale * parseFloat(el.style.width)) throw new Error('Bad PNG resolution')
    } else {
      if (!el.querySelector('path') || el.querySelector('text, use, image, defs, script, a')) throw new Error('Not standalone geometry')
    }
  }
  const widths = []
  for (const px of [320, 375, 600]) {
    root.style.width = px + 'px'
    let centre = 0, distortion = 0
    for (const el of figures) {
      const b = el.getBoundingClientRect()
      const a = el.parentElement.getBoundingClientRect()
      if (el.parentElement.getAttribute('align') === 'center') {
        centre = Math.max(centre, Math.abs(b.left + b.width / 2 - a.left - a.width / 2))
      }
      const ratio = el.localName === 'img' ? el.naturalHeight / el.naturalWidth :
        el.viewBox.baseVal.height / el.viewBox.baseVal.width
      distortion = Math.max(distortion, Math.abs(b.height - b.width * ratio))
      if (!(b.height > 0 && b.width > 0)) throw new Error('Invisible math')
    }
    widths.push({ px, centre, overflow: root.scrollWidth - px, distortion })
  }
  // Independent baseline marker in a line of Chinese text. The SVG y=0
  // position is obtained from its scaled viewBox, not its alignment style.
  const baselines = []
  let raised = 0
  for (const el of figures.filter(t => t.parentElement.getAttribute('align') !== 'center')) {
    const p = document.createElement('p')
    p.style.cssText = 'font:16px/1.85 Arial,sans-serif'
    const marker = document.createElement('span')
    marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
    p.append('中文', el, marker, '中文')
    root.append(p)
    const b = el.getBoundingClientRect()
    const baseline = marker.getBoundingClientRect().top
    const v = el.viewBox?.baseVal
    const actual = v ? b.top - v.y * b.height / v.height : b.bottom + parseFloat(el.style.verticalAlign)
    baselines.push({ error: Math.abs(baseline - actual), offset: b.bottom - baseline, width: b.width, height: b.height })
    el.style.removeProperty('vertical-align')
    const after = el.getBoundingClientRect().bottom - marker.getBoundingClientRect().top
    raised = Math.max(raised, b.bottom - baseline - after)
    p.remove()
  }
  root.replaceChildren()
  root.contentEditable = 'true'
  root.focus()
  // This exercises the local editing engine only, without touching a clipboard.
  const ok = document.execCommand('insertHTML', false, html)
  const inserted = root.querySelectorAll('img,svg[role="img"]').length
  const aligned = root.querySelectorAll('p[align="center"]').length
  await Promise.all([...root.querySelectorAll('img')].map(img => img.decode()))
  const shifted = [...root.querySelectorAll('p[align="center"]')].some(p => {
    const box = p.getBoundingClientRect()
    const eq = p.querySelector('img,svg').getBoundingClientRect()
    return Math.abs((eq.left + eq.right - box.left - box.right) / 2) > 1
  })
  root.remove()
  return { widths, baselines, ok, inserted, aligned, shifted, raised }
}

async function captureComparison(page, clips) {
  const gallery = await page.evaluateHandle(async data => {
    const wrap = document.createElement('div')
    wrap.style.cssText = 'display:flex;width:max-content;background:#e4ebeb;gap:1px;padding:1px;'
    for (const [label, html] of Object.entries(data)) {
      const col = document.createElement('div')
      col.style.cssText = 'width:320px;padding:18px 22px;background:white;'
      const title = document.createElement('div')
      title.textContent = label.toUpperCase() + '   /   320 px'
      title.style.cssText = 'font:600 13px Arial;color:#44716e;white-space:pre;letter-spacing:1px;'
      col.append(title)
      col.insertAdjacentHTML('beforeend', html)
      wrap.append(col)
    }
    document.body.append(wrap)
    await Promise.all([...wrap.querySelectorAll('img')].map(img => img.decode()))
    return wrap
  }, clips)
  await gallery.screenshot({ path: path.join(artifacts, 'comparison.png') })
  await gallery.evaluate(el => el.remove())
}

// Compare downsampling by the actual compositor. Each row contains the same
// six figures on white, including thin bars, scripts and scalable delimiters.
async function scaleStudy(page, html) {
  const gallery = await page.evaluateHandle(async text => {
    const group = document.createElement('div')
    group.style.cssText = 'width:540px;background:white;position:absolute;left:0;top:0;z-index:99;'
    const source = document.createElement('div')
    source.innerHTML = text
    const totals = []
    for (const scale of [0, 2, 3, 4]) {
      const row = document.createElement('div')
      row.style.cssText = 'display:flex;align-items:center;gap:4px;width:540px;height:130px'
      let bytes = 0
      for (const original of source.querySelectorAll('svg[role=img]')) {
        const svg = original.cloneNode(true)
        const w = +svg.getAttribute('width'), h = +svg.getAttribute('height')
        svg.removeAttribute('style')
        if (scale === 0) { row.append(svg); continue }
        const c = document.createElement('canvas')
        c.width = w * scale
        c.height = h * scale
        svg.setAttribute('width', c.width)
        svg.setAttribute('height', c.height)
        const img = new Image()
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
        await img.decode()
        c.getContext('2d').drawImage(img, 0, 0)
        img.src = c.toDataURL()
        await img.decode()
        img.width = w
        bytes += img.src.length
        row.append(img)
      }
      totals.push(bytes)
      group.append(row)
    }
    group.dataset.bytes = totals.join(',')
    document.body.append(group)
    return group
  }, html)
  console.log('PNG 2/3/4x data URL bytes', await gallery.evaluate(el => el.dataset.bytes))
  for (const dpr of [1, 2, 3]) {
    await page.setViewport({ width: 900, height: 750, deviceScaleFactor: dpr })
    const image = await gallery.screenshot({ encoding: 'base64' })
    const diff = await page.evaluate(async data => {
      const im = new Image()
      im.src = 'data:image/png;base64,' + data
      await im.decode()
      const c = document.createElement('canvas')
      c.width = im.width
      c.height = im.height
      const ctx = c.getContext('2d')
      ctx.drawImage(im, 0, 0)
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data
      const stride = pixels.length / 4
      const losses = [0, 0, 0]
      let ink = 0
      for (let j = 0; j < stride; j += 4) {
        ink += 255 - pixels[j]
        for (let i = 0; i < 3; i++) losses[i] += Math.abs(pixels[j] - pixels[j + stride * (i + 1)])
      }
      return losses.map(d => +(d / ink).toFixed(3))
    }, image)
    console.log('DPR', dpr, 'relative red-channel differences from SVG, 2/3/4x', diff)
    if (artifacts && dpr === 1) fs.writeFileSync(path.join(artifacts, 'scales.png'), Buffer.from(image, 'base64'))
  }
  await page.setViewport({ width: 900, height: 750, deviceScaleFactor: 1 })
  await gallery.evaluate(el => el.remove())
}

// Scan the pixels, not just the presence of the outer image. A missing
// nested SVG can leave a perfectly nonempty matrix without either bar.
async function glyphChecks() {
  const temp = document.createElement('div')
  temp.innerHTML = received.at(-1).html
  const all = [...temp.querySelectorAll('img,svg[role=img]')]
  const results = []
  for (const el of all) {
    const label = el.alt || el.getAttribute('aria-label')
    if (!/\\(overline|underline|begin\{vmatrix|tag)/.test(label)) continue
    const img = new Image()
    if (el.localName === 'svg') {
      for (const inner of el.querySelectorAll('svg')) {
        if (inner.getAttribute('overflow') !== 'hidden' || inner.querySelector(':not(path)')) throw new Error('Unsafe nested viewport')
      }
      el.removeAttribute('style')
      for (const k of ['width', 'height']) el.setAttribute(k, Number(el.getAttribute(k)) * 4)
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el))
    } else img.src = el.src
    await img.decode()
    const c = document.createElement('canvas')
    const w = c.width = img.naturalWidth
    const h = c.height = img.naturalHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const alpha = ctx.getImageData(0, 0, w, h).data
    const cols = new Array(w).fill(0), rows = new Array(h).fill(0)
    let x0 = w, y0 = h, x1 = 0, y1 = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (alpha[4 * (y * w + x) + 3] < 32) continue
      cols[x]++; rows[y]++
      x0 = Math.min(x0, x); x1 = Math.max(x1, x)
      y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    }
    if (!(x0 > 0 && x1 < w - 1 && y0 > 0 && y1 < h - 1 && x0 < x1)) throw new Error('Empty or clipped glyph')
    if (label.includes('vmatrix')) {
      const left = Math.max(...cols.slice(0, Math.ceil(w / 4)))
      const right = Math.max(...cols.slice(Math.floor(w * 3 / 4)))
      results.push(['det', Math.min(left, right) / (y1 - y0 + 1)])
    } else if (label.includes('\\tag')) {
      const gap = cols.slice(x0, x1 + 1).map(n => n ? '#' : ' ').join('').match(/ +/g) || []
      results.push(['tag', Math.max(...gap.map(s => s.length)) / w])
    } else {
      const lines = label.includes('underline') ? rows.slice(Math.floor(h / 2)) : rows.slice(0, Math.ceil(h / 2))
      results.push(['bar', Math.max(...lines) / (x1 - x0 + 1)])
    }
  }
  return results
}

async function main() {
  if (artifacts) fs.mkdirSync(artifacts, { recursive: true })
  // Compare the installed script against both license files before loading it.
  assert.deepEqual(require(path.join(dist, 'manifest.json')), manifest)
  const projectLicense = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')
  const notices = fs.readFileSync(path.join(root, 'dist', 'THIRD-PARTY-NOTICES.txt'), 'utf8')
  const code = fs.readFileSync(path.join(dist, 'main.js'), 'utf8')
  assert.ok(projectLicense.includes('MIT License') && projectLicense.includes(manifest.author))
  assert.ok(code.includes('\n/*! WeChat Math Copy\n' + projectLicense + '\n*/\n'),
    'The installed main.js must carry the project license')
  assert.ok(notices.includes('Permission is hereby granted') && notices.includes('END OF TERMS AND CONDITIONS'))
  assert.ok(code.endsWith('\n/*! Third-party licenses and notices\n' + notices + '\n*/\n'),
    'The installed main.js must carry the complete third-party notices')
  const browser = await puppeteer.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    headless: true, pipe: true,
    args: ['--disable-background-networking', '--disable-sync', '--no-first-run']
  })
  try {
    console.log(await browser.version())
    const page = await browser.newPage()
    const faults = []
    page.on('pageerror', err => faults.push(err.message))
    page.on('request', req => { if (/^https?:/.test(req.url())) faults.push('Network request') })
    await page.setOfflineMode(true)
    await page.goto(pathToFileURL(path.join(dist, 'manifest.json')).href)
    await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body></body></html>')
    await page.evaluate(mockHost)
    await page.addScriptTag({ path: path.join(dist, 'main.js') })
    assert.deepEqual(faults, [])
    await page.evaluate(() => new window.module.exports().onload())

    async function preview(source, mode = 'png') {
      await page.evaluate((src, format) => startPreview(src, format), source, mode)
      await page.waitForFunction(() => !statusLine().startsWith('正在'), { timeout: 45000 })
      const state = await page.evaluate(() => ({
        status: statusLine(), disabled: document.querySelector('button').disabled,
        issues: document.querySelector('[role=status]').nextElementSibling.innerText
      }))
      console.log(mode, state.status, state.issues)
      return state
    }

    async function copy(routeName = 'electron') {
      return page.evaluate(async name => {
        window.route = name
        const before = received.length
        await document.querySelector('button').onclick()
        if (received.length === before) return null
        const item = received.at(-1)
        if (item.html !== sheet().shadowRoot.firstElementChild.outerHTML) throw new Error('Mismatch between preview and copy')
        return item
      }, routeName)
    }

    const clips = {}
    const offsets = {}
    for (const mode of ['png', 'svg']) {
      const state = await preview(sample('对齐与混排'), mode)
      assert.match(state.status, /行内 4.*块公式 2/)
      assert.equal(state.issues, '')
      assert.equal(state.disabled, false)
      const clip = await copy()
      clips[mode] = clip.html
      const study = await page.evaluate(alignmentStudy)
      console.log('centre deltas', study)
      assert.ok(study.combined.slice(0, -1).every(n => Math.abs(n) < 1))
      assert.ok(study.combined.at(-1) < -20 && study.margin[1] < -20 && study.css[2] < -20)
      assert.ok(clip.text.includes('x[i] ** 2') && clip.text.includes('\\det A=10'))
      assert.equal((await copy('web')).html, clip.html)
      assert.equal(await copy('reject'), null)
      assert.match(await page.evaluate(() => notifications.at(-1)), /失败/)
      assert.deepEqual(faults, [])
    }
    await scaleStudy(page, clips.svg)
    if (artifacts) await captureComparison(page, clips)
    for (const mode of ['png', 'png2', 'svg']) {
      const state = await preview(sample('公式回归'), mode)
      assert.equal(state.disabled, false)
      assert.match(state.status, /行内 15.*块公式 4.*宏定义块 1/)
      assert.match(state.issues, /第 58 行.*aligned/)
      const clip = await copy()
      const measured = await page.evaluate(inspectCopy, mode === 'png2' ? 2 : 4)
      console.log('layout', measured.widths, 'baseline max', Math.max(...measured.baselines.map(b => b.error)),
        'raised after stripping vertical-align', measured.raised, 'local insertHTML', measured.inserted, 'align', measured.aligned)
      for (const row of measured.widths) {
        assert.ok(row.centre < 1 && row.overflow === 0 && row.distortion < 1)
      }
      assert.equal(measured.baselines.length, 15)
      assert.ok(measured.baselines.every(b => b.error < 1))
      assert.ok(measured.raised > 1)
      offsets[mode] = measured.baselines.map(b => [b.offset, b.width, b.height])
      assert.ok(measured.ok && measured.inserted === 19 && measured.aligned === 4 && !measured.shifted)
      assert.doesNotMatch(clip.html + clip.text, /YAML-do-not-copy/)
      assert.ok(clip.text.indexOf('矩阵之前') < clip.text.indexOf('pmatrix') && clip.text.indexOf('pmatrix') < clip.text.indexOf('矩阵之后'))
      assert.ok(clip.html.includes('<table') && clip.html.includes('<ol') && clip.html.includes('<blockquote'))
      assert.doesNotMatch(clip.html, /<use\b|<defs\b|<script\b|<style\b|<mjx-|<foreignObject\b|class=|onerror=|javascript:/i)
      assert.equal((clip.html.match(mode === 'svg' ? /<svg /g : /<img /g) || []).length, 19)
      if (artifacts) {
        fs.writeFileSync(path.join(artifacts, mode + '.html'), '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>公式回归 · ' + mode.toUpperCase() + '</title><body style="max-width:375px;margin:24px auto;padding:0 16px">' + clip.html)
      }
    }
    assert.deepEqual(offsets.png, offsets.svg)
    assert.deepEqual(offsets.png2, offsets.svg)
    for (const mode of ['png', 'svg']) {
      const state = await preview(sample('错误与字体'), mode)
      assert.equal(state.disabled, true)
      for (const n of [3, 5, 7, 9, 13]) assert.ok(state.issues.includes('第 ' + n + ' 行'))
      assert.match(state.issues, mode === 'png' ? /本机字体/ : /纯路径 SVG/)
      assert.equal(await copy(), null)
    }
    for (const mode of ['png', 'png2', 'svg']) {
      const callouts = await preview(sample('视口与提示块'), mode)
      assert.equal(callouts.disabled, false)
      assert.match(callouts.status, /行内 8.*块公式 4.*宏定义块 0/)
      const item = await copy()
      assert.equal(item.text.split('[!note]').length - 1, 1) // literal example inside code
      assert.doesNotMatch(item.text, /\[!(?:tip|question|definition)\]/)
      assert.ok(item.text.includes('提示\n折叠内容') && item.text.includes('问题\n能否'))
      assert.ok(item.text.indexOf('收敛') < item.text.indexOf('若 ') && item.text.includes('结尾标记'))
      assert.ok(item.html.includes('<strong') && item.html.includes('<code'))
      assert.equal((item.html.match(/align="center"/g) || []).length, 4)
      const pixels = await page.evaluate(glyphChecks)
      console.log('pixel checks', mode, pixels)
      assert.equal(pixels.filter(p => p[0] === 'det').length, 2)
      assert.equal(pixels.filter(p => p[0] === 'bar').length, 4)
      assert.equal(pixels.filter(p => p[0] === 'tag').length, 1)
      for (const [type, value] of pixels) assert.ok(value > (type === 'tag' ? 0.08 : 0.80), type + ' ' + value)
      const layout = await page.evaluate(inspectCopy, mode === 'png2' ? 2 : 4)
      assert.ok(!layout.shifted && layout.widths.every(row => row.centre < 1 && !row.overflow))
      if (artifacts) {
        await page.evaluate(html => {
          const view = document.createElement('div')
          view.id = 'proof'
          view.style.cssText = 'width:375px;padding:16px;background:white;'
          view.innerHTML = html
          document.body.append(view)
        }, item.html)
        const proof = await page.$('#proof')
        await proof.screenshot({ path: path.join(artifacts, 'proof-' + mode + '.png') })
        await proof.evaluate(el => el.remove())
      }
      const symbols = await preview(sample('常用数学符号'), mode)
      assert.equal(symbols.disabled, false)
      assert.match(symbols.status, /行内 48.*块公式 12.*宏定义块 1/)
      assert.match(symbols.issues, /自定义颜色/)
      const batch = await copy()
      if (mode === 'svg') assert.match(batch.html, /fill="blue"/)
      assert.ok(batch.text.includes('not_a_formula') && batch.text.includes('同一篇的宏'))
      assert.doesNotMatch(batch.html, /<use\b|<defs\b|<script\b|<style\b|<mjx-|<foreignObject\b|class=|onerror=|javascript:/i)
    }
    for (const src of ['危险 $\\color{url(https://example.org/f)}x$', '不支持 $\\href{https://example.org}{x}$']) {
      assert.equal((await preview(src, 'svg')).disabled, true)
      assert.equal(await copy(), null)
    }
    await preview('> \\[!note] 保留\n\n> [!custom]-\n> 测试正文\n\n~~~md\n> [!tip]\n~~~')
    const literal = (await copy()).text
    assert.match(literal, /\[!note\] 保留/)
    assert.match(literal, /custom\n测试正文/)
    assert.match(literal, /> \[!tip\]/)
    const autoLink = await preview('> [!note] 资料 https://example.org\n> 正文 $x$\n\n见 www.example.org 笔记。')
    assert.equal(autoLink.disabled, false)
    assert.match((await copy()).text, /资料 https:\/\/example\.org\n正文 x/)
    for (const mode of ['png', 'png2', 'svg']) {
      const broken = await preview(sample('未闭合公式与围栏'), mode)
      assert.ok(broken.disabled && /第 1 行.*围栏前未闭合/.test(broken.issues))
      assert.match(broken.status, /行内 0.*块公式 0.*1 处错误/)
      assert.equal(await copy(), null)
      const recovered = await page.evaluate(() => {
        const root = sheet().shadowRoot
        return [root.querySelector('pre code')?.textContent, root.querySelector('section > p:last-child')?.textContent]
      })
      assert.equal(recovered[0], '$$\n此行属于代码。')
      assert.match(recovered[1], /^围栏后的普通段落/)
      const boundary = await preview(sample('分隔符与强调'), mode)
      assert.match(boundary.status, /行内 5.*块公式 6.*可复制/)
      assert.match(boundary.issues, /行内公式开头有空格/)
      const exported = await copy()
      assert.equal((exported.html.match(/align="center"/g) || []).length, 6)
      assert.equal((exported.html.match(/<blockquote /g) || []).length, 1)
      assert.equal((exported.html.match(/<ul /g) || []).length, 1)
      assert.doesNotMatch(exported.html, /\uE000|<h2/)
      assert.match(exported.text, /x\^2\+1\s*>0/)
      assert.match(exported.text, /S=1\s*\+ 2\s*\+ 3/)
      assert.match(exported.text, /p\+q\s*=\s*r/)
      assert.match(exported.text, /金额 \$5 和 \$10.*\$x\$.*\$z\$/)
      assert.ok(exported.text.endsWith('结尾标记。'))
      const marked = await preview('**前 $$x$$ 后**\n\n*甲 $$y$$ 乙*\n\n> **$$z$$**', mode)
      assert.match(marked.status, /块公式 3.*可复制/)
      const markedClip = await copy()
      assert.match(markedClip.text, /前\s*x\s*后\s*甲\s*y\s*乙\s*z/)
      assert.equal((markedClip.html.match(/<strong /g) || []).length, 2)
      assert.equal((markedClip.html.match(/<em /g) || []).length, 2)
      assert.equal((markedClip.html.match(/align="center"/g) || []).length, 3)
      const layout = await page.evaluate(inspectCopy, mode === 'png2' ? 2 : 4)
      assert.ok(!layout.shifted && layout.widths.every(row => row.centre < 1 && !row.overflow))
    }
    for (const sample of ['# 标题 $$x$$', '[链接 $$x$$](https://example.org)', '|列|\n|---|\n|$$x$$|']) {
      const restricted = await preview(sample)
      assert.ok(restricted.disabled && restricted.issues.includes('独立段落'))
      assert.equal(await copy(), null)
    }
    const fontSource = sample('本机字形与转义')
    for (const mode of ['png', 'png2', 'svg']) {
      const fonts = await preview(fontSource, mode)
      assert.equal(fonts.disabled, mode === 'svg')
      assert.equal((fonts.issues.match(mode === 'svg' ? /纯路径 SVG/g : /本机字体/g) || []).length, 4)
      if (mode === 'svg') assert.equal(await copy(), null)
      else assert.equal(((await copy()).html.match(/<img /g) || []).length, 11)
    }
    const multi = await preview('开头$$\nx+y\n$$尾部 $z$\n\n金额 $5 和 $10。\\(t\\) 是转义。')
    assert.equal(multi.disabled, false)
    assert.match(multi.issues, /反斜杠括号/)
    assert.match((await copy()).text, /开头\s*x\+y\s*尾部 z\s*金额 \$5 和 \$10/)
    for (const mode of ['png', 'png2', 'svg']) {
      const invalid = await preview('误写 $\\alphaz$，对照 $\\alpha z$。\n\n$$\n\n$$', mode)
      assert.ok(invalid.disabled && /Undefined control sequence/.test(invalid.issues) && /公式为空/.test(invalid.issues))
      assert.match(invalid.status, /行内 1.*2 处错误/)
      assert.equal(await copy(), null)
    }
    const heavy = '宽度保护 $\\hspace{125em}x$'
    assert.match((await preview(heavy)).issues, /画布安全/)
    assert.equal(await copy(), null)
    assert.equal((await preview(heavy, 'png2')).disabled, false)
    assert.match((await preview('异常 $' + 'x'.repeat(16001) + '$')).issues, /过长/)
    assert.equal(await copy(), null)
    const risky = await preview('[坏链接](javascript:alert) <img src=x onerror=alert()> 及 ![图](https://example.org/foo.png) $x$')
    assert.match(risky.issues, /链接/)
    const safe = await copy()
    assert.doesNotMatch(safe.html, /<a |<img src=x|https:\/\/example.org\/foo/)
    assert.match(safe.html, /&lt;img/)
    assert.equal((await preview('宏隔离 $\\R$')).disabled, true)
    assert.equal((await preview('无字形 $\\phantom{x}$ 和未知字符 $🧪$')).disabled, true)
    assert.equal((await preview('---\nprivate: true\n---\n')).disabled, true)
    assert.equal((await preview('过宽 $\\hspace{300em}x$')).disabled, true)
    assert.equal((await preview('检验 $\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx$ 与 $\\boxed{x}$。')).disabled, false)
    const savedEncoder = await page.evaluateHandle(() => HTMLCanvasElement.prototype.toDataURL)
    await page.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = () => 'data:,' })
    const failed = await preview('栅格化异常 $x$')
    assert.ok(failed.disabled && failed.issues.includes('PNG 编码失败'))
    assert.equal(await copy(), null)
    await page.evaluate(fn => { HTMLCanvasElement.prototype.toDataURL = fn }, savedEncoder)
    const dense = Array.from({ length: 120 }, (_, i) => '第 ' + i + ' 项 $x_{' + i + '}^2+\\frac{1}{2}$。').join('\n\n')
    const start = Date.now()
    const stress = await preview(dense)
    assert.equal(stress.disabled, false)
    assert.match(stress.status, /行内 120/)
    assert.equal(((await copy()).html.match(/<img /g) || []).length, 120)
    console.log('120 PNG render and mock copy, ms', Date.now() - start)
    await page.evaluate(src => { startPreview(src, 'png'); dialog.close() }, dense)
    await page.waitForFunction(() => !document.querySelector('main,div[style*="visibility: hidden"]'))
    assert.deepEqual(faults, [])
    console.log('Browser checks passed')
  } finally {
    await browser.close()
  }
}

main().catch(error => {
  console.error(error.message.slice(0, 1200), error.stack.split('\n').filter(s => s.trim().startsWith('at ')).slice(0, 3))
  process.exitCode = 1
})
