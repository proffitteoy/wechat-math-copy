const { fromMarkdown } = require('mdast-util-from-markdown')
const { frontmatter } = require('micromark-extension-frontmatter')
const { frontmatterFromMarkdown } = require('mdast-util-frontmatter')
const { gfm } = require('micromark-extension-gfm')
const { gfmFromMarkdown } = require('mdast-util-gfm')
const { asciiAlpha, asciiDigit, markdownLineEnding, markdownLineEndingOrSpace } = require('micromark-util-character')

// Only runs in micromark's text context. Backticks, escapes, fenced/indented
// code, link destinations and YAML are handled by the enclosing grammar.
function tokenizeDollars(effects, ok, nok) {
  const context = this
  let token, display, escaped = false
  return start
  function start(code) {
    token = effects.enter('formula')
    effects.enter('formulaSegment')
    effects.consume(code)
    return open
  }
  function open(code) {
    display = code === 36
    if (!display) {
      if (markdownLineEnding(code) || /[，。；：！？、]/.test(String.fromCharCode(code))) return nok(code)
      return body(code)
    }
    effects.consume(code)
    return body
  }
  function body(code) {
    // In Obsidian a display can start after prose and end before prose on the
    // next line. Stay inside the current paragraph, never cross a code span.
    if (code === null || (!display && markdownLineEnding(code))) return nok(code)
    if (markdownLineEnding(code)) {
      effects.exit('formulaSegment')
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      escaped = false
      return next => {
        if (next === null || markdownLineEnding(next)) return nok(next)
        effects.enter('formulaSegment')
        return body(next)
      }
    }
    if (!escaped && code === 96) return nok(code)
    if (!escaped && code === 36) {
      if (!display && markdownLineEndingOrSpace(context.previous)) return nok(code)
      effects.consume(code)
      return display ? second : end
    }
    escaped = !escaped && code === 92
    effects.consume(code)
    return body
  }
  function second(code) {
    if (code !== 36) return nok(code)
    effects.consume(code)
    return end
  }
  function end(code) {
    effects.exit('formulaSegment')
    effects.exit('formula')
    const n = display ? 2 : 1
    const value = context.sliceSerialize(token).slice(n, -n)
    if (!display) {
      // Require a tight closing delimiter. Tolerate leading space for an
      // identifier or algebra but leave "$ 5" and "$ 5 and $10" as prose.
      const math = /\\[a-zA-Z]|[=^_]/.test(value)
      if (/^\s/.test(value)) {
        if (asciiAlpha(code) || asciiDigit(code) || code === 92 || /\p{Script=Han}/u.test(value)) return nok(code)
        const identifier = /^\s*[a-zA-Z]+$/.test(value)
        const algebra = /^\s*[a-zA-Z0-9 ()\[\]{},:;'+*/<.>|-]+$/.test(value) &&
          /[+*/<>-]/.test(value) && /[a-zA-Z]/.test(value) &&
          !/^\s*\d[0-9.,]*\s+[a-zA-Z]{2,}|[a-zA-Z]{2,}\s+[a-zA-Z]{2,}/.test(value)
        if (!math && !identifier && !algebra) return nok(code)
      }
      if (asciiDigit(code) && (!math || /^\s*\d/.test(value))) return nok(code)
    }
    // Give an adjacent formula priority in "$5元，求$x$" and "$10$x$".
    if (!display && /^\d/.test(value)) {
      if (/^[\d,.]+$/.test(value) && (asciiAlpha(code) || code === 92)) return nok(code)
      if (/^[\d,.]+(?:\/?\p{Script=Han}|[，。；：、])/u.test(value)) return nok(code)
      if (/^[\d,.]+\s+[A-Za-z]{2,}/.test(value) && (!/\d$/.test(value) || asciiAlpha(code) || code === 92)) return nok(code)
    }
    token.tex = value
    token.display = display
    return ok(code)
  }
}

function literalDollar(effects, ok) {
  return code => {
    effects.enter('literalDollar')
    effects.consume(code)
    effects.exit('literalDollar')
    return ok
  }
}

// Peek past the newline without consuming it. Ask micromark's own fenced-code
// construct to validate the marker and info string, then leave the entire
// fence for the Markdown parser if the display has not ended yet.
const fenceAhead = {
  partial: true,
  tokenize(effects, ok, nok) {
    const flow = this.parser.constructs.flow
    let spaces = 0
    return code => {
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      return prefix
    }
    function prefix(code) {
      if (code === 32 && spaces++ < 3) {
        effects.enter('linePrefix')
        effects.consume(code)
        effects.exit('linePrefix')
        return prefix
      }
      if (code !== 96 && code !== 126) return nok(code)
      return effects.interrupt(flow, ok, nok)(code)
    }
  }
}

// A concrete flow keeps Markdown list markers, quotes and blank lines inside
// multiline TeX. Either fence may touch TeX. Same-line $$...$$ followed by
// prose falls back to the text construct so the paragraph can be split later.
function tokenizeBlock(effects, ok, nok) {
  const context = this
  let token, escaped = false, closed = false, inLine = false, depth = 0
  return code => {
    token = effects.enter('formula')
    token.display = true
    effects.enter('formulaLine')
    inLine = true
    effects.consume(code)
    return second
  }
  function second(code) {
    if (code !== 36) return nok(code)
    effects.consume(code)
    if (context.interrupt) {
      // A line starting with $$ may close an inline-started display. Ask
      // the text tokenizer so code, escaped dollars and adjacent inline
      // equations cannot masquerade as an unmatched opening delimiter.
      const start = context.events.findLast(([event, t]) => event === 'enter' && t.type === 'content')?.[1].start
      if (start && start.offset < token.start.offset) {
        const span = { start, end: context.now() }
        if (context.sliceSerialize(span).slice(0, -2).includes('$$')) {
          const stream = context.sliceStream(span)
          const last = context.parser.text().write([...stream, null]).at(-1)?.[1]
          if (last?.type === 'formula' && last.display) return nok
        }
      }
    }
    return body
  }
  function body(code) {
    if (code === null) return finish(code)
    if (markdownLineEnding(code)) {
      if (inLine) effects.exit('formulaLine')
      if (context.interrupt) return ok(code)
      inLine = escaped = false
      return effects.check(fenceAhead, beforeFence, newline)(code)
    }
    if (!inLine) {
      if (context.parser.lazy[context.now().line]) token.problem = '公式跨越了引用或列表边界。'
      effects.enter('formulaLine')
      inLine = true
    }
    if (!escaped && code === 36) {
      effects.consume(code)
      return close
    }
    if (!escaped && code === 123) depth++
    if (!escaped && code === 125) depth = Math.max(0, depth - 1)
    escaped = !escaped && code === 92
    effects.consume(code)
    return body
  }
  function newline(code) {
    effects.enter('lineEnding')
    effects.consume(code)
    effects.exit('lineEnding')
    return body
  }
  function beforeFence(code) {
    token.problem = '块公式在代码围栏前未闭合，请在围栏前补上 $$。'
    return finish(code)
  }
  function close(code) {
    if (code !== 36) {
      if (!depth) token.problem = '块公式分隔符不匹配，出现单个 $，请检查是否漏写 $$，或用 \\$ 表示字面量。'
      return body(code)
    }
    effects.consume(code)
    closed = true
    return tail
  }
  function tail(code) {
    if (code === null || markdownLineEnding(code)) return finish(code)
    if (!markdownLineEndingOrSpace(code)) return nok(code)
    effects.consume(code)
    return tail
  }
  function finish(code) {
    if (inLine) effects.exit('formulaLine')
    effects.exit('formula')
    const raw = context.sliceSerialize(token).trimEnd()
    token.tex = raw.slice(2, closed ? -2 : undefined).replace(/^\n|\n$/g, '')
    if (!closed && !token.problem) token.problem = '块公式分隔符不匹配，请检查结束标记 $$。'
    return ok(code)
  }
}

function parse(source, protectedLines) {
  source = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const issues = []
  const syntax = {
    flow: { 36: { tokenize: tokenizeBlock, concrete: true } },
    text: { 36: [{ tokenize: tokenizeDollars }, { tokenize: literalDollar }] }
  }
  const handlers = { enter: {}, exit: {} }
  handlers.enter.formula = function (token) {
    this.enter({ type: token.display ? 'math' : 'inlineMath', value: token.tex, problem: token.problem }, token)
  }
  handlers.exit.formula = function (token) { this.exit(token) }
  handlers.enter.literalDollar = function (token) {
    const { line, offset } = token.start
    const next = source[offset + 1] || ''
    if (next && !/[\d\s，。；：！？、,.!?;:)\]}]/u.test(next)) {
      issues.push({ line, offset, error: true, message: '疑似未闭合的公式，请检查 $ 或用 \\$ 表示字面量。' })
    } else if (/^(?:[ \t]+[^\s\d$]|\d[\d.,]*[ \t]*[+^_=*/-][ \t]*[a-zA-Z\d\\{])/.test(source.slice(offset + 1, offset + 64))) {
      issues.push({ line, error: false, message: '未配对的 $ 已保留为文字。若为公式，请检查分隔符和首尾空格。' })
    }
    this.config.enter.data.call(this, token)
  }
  handlers.exit.literalDollar = function (token) { this.config.exit.data.call(this, token) }
  const tree = fromMarkdown(protectedLines || source, {
    extensions: [frontmatter(), gfm(), syntax],
    mdastExtensions: [frontmatterFromMarkdown(), gfmFromMarkdown(), handlers]
  })
  // In a prose-attached display the document tokenizer runs before the
  // text tokenizer. A line starting with >x, "+ " or "=" can split the
  // paragraph into a quote, list or setext heading. Retry only when the
  // parser actually reported a literal opener, never in code or metadata.
  if (!protectedLines && issues.some(i => i.error) && !source.includes('\uE000')) {
    const candidates = new Map()
    for (const { offset, error } of issues) {
      if (!error || !source.startsWith('$$', offset) || source[offset - 1] === '$') continue
      const end = source.indexOf('$', offset + 2)
      if (end < 0 || !source.startsWith('$$', end) || end - offset > 16002) continue
      const body = source.slice(offset + 2, end)
      if (!/\\[A-Za-z]|[=^_]/.test(body) ||
          /[\x60~#\p{Script=Han}]|\n[ \t]*\n|\n[ \t]*>(?:[\s>]|$)/u.test(body)) continue
      const chars = []
      const masked = body.replace(/\n[ \t]*(?:>(?=\S)|[+-](?=[ \t])|=(?=[ \t]*\n))/g, s => {
        chars.push(s.at(-1))
        return s.slice(0, -1) + '\uE000'
      })
      if (chars.length) candidates.set(offset, { end, chars, masked })
    }
    if (candidates.size) {
      let text = '', start = 0
      for (const [offset, { masked, end }] of candidates) {
        text += source.slice(start, offset + 2) + masked
        start = end
      }
      const retry = parse(source, text + source.slice(start))
      // Accept only exact matches. No placeholder may survive into prose,
      // and diagnostics and source offsets must continue to refer to source.
      function restore(node) {
        const entry = candidates.get(node.position?.start.offset)
        if (entry && node.type === 'math' && !node.problem && node.position.end.offset === entry.end + 2 &&
            node.value.split('\uE000').length === entry.chars.length + 1) {
          let j = 0
          node.value = node.value.replace(/\uE000/g, () => entry.chars[j++])
          node.restoredOperators = true
          candidates.delete(node.position.start.offset)
        }
        node.children?.forEach(restore)
      }
      restore(retry.tree)
      if (!candidates.size && retry.issues.filter(i => i.error).length < issues.filter(i => i.error).length) return retry
    }
  }
  return { tree, issues, source }
}

// A display can split an emphasized phrase into two fragments. Do not lift
// it out of a link, heading or table cell, where that would change meaning.
function paragraphContent(children) {
  return children.flatMap(child => {
    if (!['strong', 'emphasis'].includes(child.type)) return child
    const items = paragraphContent(child.children)
    if (!items.some(item => item.type === 'math')) return child
    const parts = []
    let start = 0
    for (let i = 0; i < items.length; i++) {
      if (items[i].type !== 'math') continue
      if (i > start) parts.push({ ...child, children: items.slice(start, i) })
      parts.push(items[i])
      start = i + 1
    }
    if (start < items.length) parts.push({ ...child, children: items.slice(start) })
    return parts
  })
}

module.exports = { parse, paragraphContent }
