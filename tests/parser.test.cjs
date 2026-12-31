const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, paragraphContent } = require('../src/parse')
const { createTypesetter, viewport } = require('../src/math')

function formulas(source) {
  const { tree, issues } = parse(source)
  assert.deepEqual(issues, [])
  function walk(node) {
    assert.equal(node.problem, undefined)
    if (['inlineMath', 'math'].includes(node.type)) return [node.value]
    return (node.children || []).flatMap(walk)
  }
  return walk(tree)
}

test('Chinese prose and adjacent math keep exact TeX and document order', () => {
  assert.deepEqual(formulas('前$x_i^2$$y$后，$a*b_c$，$$x=1$$。'), ['x_i^2', 'y', 'a*b_c', 'x=1'])
  assert.deepEqual(formulas('**$u$** 与 [式 $v$](https://example.org/$skip$)'), ['u', 'v'])
})
test('inline code spans and both fence styles stay opaque', () => {
  const input = ['`$i$` 和 ``a`$j$`` 后 $k$', '', '````tex', '$$a$$', '```', '$b$', '````',
    '', '~~~', '$c$', '~~~', '', '    $d$', '', '$z$'].join('\n')
  assert.deepEqual(formulas(input), ['k', 'z'])
})
test('escapes and escaped TeX dollars use backslash parity', () => {
  assert.deepEqual(formulas('\\$x\\$ 和 \\\\$y$ 以及 $a+\\$b$'), ['y', 'a+\\$b'])
  assert.deepEqual(formulas('\\$5 与 \\$6，$\\alpha$'), ['\\alpha'])
  assert.deepEqual(formulas('\\$x$，求$y$'), ['y'])
})
test('currency leaves the next opener available, numeric math still works', () => {
  for (const text of ['USD $5 and $10', '$5-$10', '$3.50到$4.00', '$5 和 $10，', '$5元，', '$5/件，求', '$5，', '$5.00 ']) {
    const source = text + '$x$ 和 $2x+1$ 及 $10$'
    assert.deepEqual(formulas(source), ['x', '2x+1', '10'], text)
  }
})
test('front matter is opaque and CRLF line numbers survive', () => {
  const input = '\uFEFF---\r\nx: $a$\r\n---\r\n$y$\r\n\r\n$x'
  const { tree, issues } = parse(input)
  assert.equal(tree.children[0].type, 'yaml')
  assert.equal(tree.children[1].children[0].value, 'y')
  assert.equal(issues[0].line, 6)
})
test('one-sided spacing and explicit operators do not take the next formula as a closer', () => {
  assert.deepEqual(formulas('前 $ x$和$ x=1$；$2 mod 3$，$\\alpha^2$3 次。'), [' x', ' x=1', '2 mod 3', '\\alpha^2'])
  assert.deepEqual(formulas('前 $ xy$和$ a + b$，$ x-y$后'), [' xy', ' a + b', ' x-y'])
  assert.deepEqual(formulas('测 $ ABCD$、$ (u - v)$、$ -t + 1$。'), [' ABCD', ' (u - v)', ' -t + 1'])
  assert.deepEqual(formulas('令 $ f: X -> Y$，则 $ (u + v, w)$和$ g\'(x) - a$。'),
    [' f: X -> Y', ' (u + v, w)', " g'(x) - a"])
  assert.equal(parse('合计 $ 25 USD - 5$').tree.children[0].children[0].value, '合计 $ 25 USD - 5$')
  assert.deepEqual(formulas('费用 $5 to 10$x$'), ['x'])
  assert.equal(parse('费用 $ 5 到 $ 8').tree.children[0].children[0].value, '费用 $ 5 到 $ 8')
  for (const price of ['$5 and $10', '$ 5 到 $ 10', '$12 per day ', '$5-$10，', '$ 5.00 或 $ 8.20，']) {
    assert.deepEqual(formulas(price + ' 后 $a$'), ['a'])
  }
})
test('multi-line TeX in a quote includes the first line and row breaks', () => {
  const input = '> $$\\begin{aligned}\r\n> a&=b\\\\\r\n> c&=d\r\n> \\end{aligned}\r\n> $$'
  assert.deepEqual(formulas(input), ['\\begin{aligned}\na&=b\\\\\nc&=d\n\\end{aligned}'])
})
test('a multi-line display interrupts a paragraph without swallowing the next one', () => {
  assert.deepEqual(formulas('前 $a$\n$$\n x^2\n$$\n后 $b$'), ['a', ' x^2', 'b'])
  assert.deepEqual(formulas('$$x\n+y$$\n后 $b$'), ['x\n+y', 'b'])
})
test('attached fences work in lists and with aligned row breaks', () => {
  const aligned = '\\begin{aligned}\na&=b\\\\\nc&=d\n\\end{aligned}'
  assert.deepEqual(formulas('$$' + aligned + '$$\n末尾 $z$'), [aligned, 'z'])
  assert.deepEqual(formulas('- $$\n  x+y\n  $$\n- $z$'), ['x+y', 'z'])
  assert.deepEqual(formulas('$$\nx\n\n- y\n+z\n$$'), ['x\n\n- y\n+z'])
  assert.deepEqual(formulas('$$a$$后文 $x$'), ['a', 'x'])
  assert.ok(parse('> $$\n未引用\n$$').tree.children[0].children[0].problem)
})
test('multiline displays may touch Chinese prose, inline math may not cross a line', () => {
  const tex = '\\begin{aligned}\nx&=1\\\\\ny&=2\n\\end{aligned}'
  assert.deepEqual(formulas('所以$$' + tex + '$$得到 $z$'), [tex, 'z'])
  assert.deepEqual(formulas('> 取$$a\\cdot b\n> +c$$整理'), ['a\\cdot b\n+c'])
  assert.ok(parse('前 $x\n后$').issues.some(i => i.error))
})
test('a closing fence on a new line does not start a second block or eat later prose', () => {
  for (const src of ['前$$\nx+y\n$$后', '前$$x+y\n$$\n后', '$$\nx+y\n$$后', '> 前$$\n> x+y\n> $$后']) {
    const input = src + '\n\n结尾 $z$\n\n$$w$$'
    assert.deepEqual(formulas(input).map(x => x.trim()), ['x+y', 'z', 'w'], src)
    assert.match(JSON.stringify(parse(input).tree), /后/)
  }
  assert.deepEqual(formulas('代码 `$$`、转义 \\$\\$ 和 $a$$b$\n$$\nx\n\n+y\n$$'), ['a', 'b', 'x\n\n+y'])
})
test('TeX bracket delimiters are not converted and dollar examples in links stay literal', () => {
  assert.deepEqual(formulas('\\(x\\) 与 \\[y\\] 和 [例](https://example.org/$skip$) $z$'), ['z'])
})
test('prose displays keep comparison, list-like and setext-like TeX lines intact', () => {
  for (const tex of ['x=3\n>2\n>1', 'a=b\n+ c\nd', 'x\n=\ny', '\\begin{aligned}\nx&=a\\\\\n+ b\\end{aligned}']) {
    const input = '前文$$' + tex + '$$得到 $z$。\n\n- 后续 $a$'
    assert.deepEqual(formulas(input), [tex, 'z', 'a'])
    const parsed = parse(input)
    assert.equal(parsed.source, input)
    assert.equal(parsed.tree.children[0].children[1].position.end.offset, input.indexOf('得到'))
    assert.equal(parsed.tree.children[1].type, 'list')
    assert.doesNotMatch(JSON.stringify(parsed.tree), /\uE000/)
  }
  assert.deepEqual(formulas('~~~tex\n前$$x=1\n>y$$\n~~~\n\n正文 $a$'), ['a'])
  for (const src of ['前$$x=1\n> 正文引用$$', '前$$x=1\n+ 正文$$', '前$$x=1\n\n+ y$$', '前$$x=1\n+ \x60code\x60$$']) {
    assert.ok(parse(src).issues.some(i => i.error))
  }
})
test('missing closing fences and ambiguous single delimiters stay visible errors', () => {
  for (const text of ['$$', '$$\nA+B', '$$x\ny$', '$$\nx\n$$\n\n$$\ny']) {
    assert.match(parse(text).tree.children.at(-1).problem, /分隔符/)
  }
  assert.equal(parse('缺 $x').issues[0].error, true)
  assert.equal(parse('$x$5').issues[0].error, true)
  assert.match(parse('$$x\n正文 $y$ 被卷入\n$$').tree.children[0].problem, /单个/)
  assert.deepEqual(formulas('$$x+\\$5+\\text{if $a$}$$'), ['x+\\$5+\\text{if $a$}'])
  for (const source of ['$ x $', '$2 + x']) {
    const result = parse(source)
    assert.equal(result.issues[0].error, false)
    assert.equal(result.tree.children[0].children[0].value, source)
  }
})
test('a code fence cannot silently close an unterminated display', () => {
  const example = require('node:fs').readFileSync(require('node:path').join(__dirname, '../examples/未闭合公式与围栏.md'), 'utf8')
  for (const fence of ['\x60\x60\x60', '\x60\x60\x60\x60', '~~~', '  ~~~~']) {
    const src = example.replaceAll('\x60\x60\x60', fence)
    const { tree } = parse(src)
    assert.deepEqual(tree.children.map(n => n.type), ['math', 'code', 'paragraph'])
    assert.equal(tree.children[0].position.start.line, 1)
    assert.match(tree.children[0].problem, /围栏/)
    assert.equal(tree.children[0].value.trim(), 'a + b')
    assert.equal(tree.children[1].value, '$$\n此行属于代码。')
    assert.match(tree.children[2].children[0].value, /围栏后的普通段落/)
  }
})
test('fence lookahead respects quotes, list indentation, legitimate TeX and the closing line', () => {
  for (const src of ['> $$\n> a+b\n> ~~~text\n> $$\n> ~~~\n> 后文',
    '- $$\n  a+b\n  ~~~text\n  $$\n  ~~~\n  后文']) {
    const { tree } = parse(src)
    const children = src.startsWith('>') ? tree.children[0].children : tree.children[0].children[0].children
    assert.deepEqual(children.map(n => n.type), ['math', 'code', 'paragraph'])
    assert.match(children[0].problem, /围栏/)
    assert.equal(children[1].value, '$$')
  }
  const tex = '\\begin{aligned}\na&=b\\\\\n&=c+\\text{~~~}\n\\end{aligned}'
  assert.deepEqual(formulas('$$\n' + tex + '\n$$\n~~~text\n$$\n~~~\n\n末 $x$'), [tex, 'x'])
  assert.deepEqual(formulas('$$\nx\n\n+ y\n$$\n\x60\x60\x60text\n$$\n\x60\x60\x60'), ['x\n\n+ y'])
})
test('mixed Markdown fragments always terminate and yield finite source positions', { timeout: 6000 }, () => {
  const pieces = ['a', '^', ' ', '\\$', '$$', '\n', '\n\n', '\n> ', '\n- ', '\n    ', '    ', '$', '_',
    'x', '**', '$$$', '\t', '\\', String.fromCharCode(96), '\n# ', '$1.50', '中', '\n$$\n', '$$\n', '\n$$', '\n~~~\n', '+']
  let seed = 2
  for (let i = 0; i < 1800; i++) {
    const text = Array.from({ length: 12 }, () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return pieces[seed % pieces.length]
    }).join('')
    const { tree } = parse(text)
    assert.equal(tree.position.end.offset, text.length)
    for (const child of tree.children) {
      assert.ok(child.position.start.offset <= child.position.end.offset && child.position.end.offset <= text.length)
    }
  }
})
test('GFM tables, lists, quoted text and links are parsed structurally', () => {
  assert.deepEqual(formulas('| A | B |\n|---|---|\n|$x$|`$c$`|\n\n- [x] $y$\n\n> [$z$](https://example.org/a)'), ['x', 'y', 'z'])
})
test('lift displays only through emphasis, preserving the surrounding text and inline styles', () => {
  const children = s => paragraphContent(parse(s).tree.children[0].children)
  const parts = children('**首 *甲 $$x$$ 乙* 末**')
  assert.deepEqual(parts.map(n => n.type), ['strong', 'math', 'strong'])
  assert.deepEqual(parts[0].children.map(n => n.type), ['text', 'emphasis'])
  assert.deepEqual(parts[2].children.map(n => n.type), ['emphasis', 'text'])
  assert.equal(parts[0].children[1].children[0].value.trim(), '甲')
  assert.equal(parts[2].children[0].children[0].value.trim(), '乙')
  assert.deepEqual(children('**$$x$$**').map(n => n.type), ['math'])
  assert.deepEqual(children('*甲 $$x$$ 乙 $$y$$ 丙*').map(n => n.type),
    ['emphasis', 'math', 'emphasis', 'math', 'emphasis'])
  assert.equal(children('[前 $$a$$ 后](https://example.org)')[0].type, 'link')
})
test('the original price and escape misparses can be reproduced with the library defaults', () => {
  const { fromMarkdown } = require('mdast-util-from-markdown')
  const { math } = require('micromark-extension-math')
  const { mathFromMarkdown } = require('mdast-util-math')
  const old = s => fromMarkdown(s, { extensions: [math()], mdastExtensions: [mathFromMarkdown()] })
  assert.equal(old('$5 和 $10').children[0].children[0].value, '5 和 ')
  assert.equal(old('$a+\\$b$').children[0].children[0].value, 'a+\\')
})
test('inline and display fractions have distinct layouts with an explicit depth', () => {
  const tex = createTypesetter()
  const small = tex('\\frac{1}{2}', false, 16)
  const large = tex('\\frac{1}{2}', true, 16)
  assert.ok(parseFloat(large.raw.attributes.height) > parseFloat(small.raw.attributes.height))
  for (const { raw, unit } of [large, small]) {
    const [, y, , h] = raw.attributes.viewBox.split(' ').map(Number)
    const depth = -parseFloat(raw.attributes.style.split(':')[1]) * 8
    assert.ok(Math.abs((y + h) * unit - depth) < 0.02)
  }
})
test('macros apply in article order and do not leak to other articles', () => {
  const a = createTypesetter()
  assert.equal(a('\\newcommand{\\pair}[1]{(#1,#1)}', true, 16), null)
  assert.ok(a('\\pair{t}', false, 16))
  assert.throws(() => createTypesetter()('\\pair{x}', false, 16), /Undefined/)
  assert.ok(a('\\pair{y}', false, 16))
})
test('extension macros and errors leave a fresh article independent', () => {
  const first = createTypesetter()
  assert.equal(first('\\DeclareMathOperator{\\localop}{loc}', true, 17), null)
  assert.ok(first('\\localop(a)', false, 16))
  assert.throws(() => first('\\frac{a}', true, 17))
  const next = createTypesetter()
  assert.throws(() => next('\\localop(a)', false, 16), /Undefined/)
  assert.ok(next('\\frac{a}{b}', false, 16))
  assert.ok(next('\\braket{a|b}+\\xlongequal{c}', false, 16))
})
test('undefined commands, remote packages, empty or unsupported output fail closed', () => {
  for (const t of ['\\missing', '\\require{html}', '\\href{https://example.org}{t}', '\\frac{1}', '\\phantom{a}', '', '\\tag{A}\\tag{B}x']) {
    assert.throws(() => createTypesetter()(t, true, 16), undefined, t)
  }
})
test('stretchy bars use bounded nested viewports with deliberate clipping', () => {
  const typeset = createTypesetter()
  function collect(node, kind) {
    return [...(node.kind === kind ? [node] : []), ...(node.children || []).flatMap(n => collect(n, kind))]
  }
  for (const tex of ['\\overline{AB}', '\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}', '\\underline{xy}']) {
    const { raw } = typeset(tex, true, 17)
    const nested = collect(raw, 'svg').slice(1)
    assert.ok(nested.length > 0, tex)
    for (const node of nested) {
      const box = viewport(node, true)
      assert.ok(box[2] > 0 && box[3] > 0)
      for (const change of [{ width: '100%' }, { height: '0' }, { viewBox: '0 0 1 0' },
        { viewBox: 'NaN 0 1 1' }, { x: '1e309' }, { y: '1000001' }, { preserveAspectRatio: 'xMidYMid slice' }]) {
        assert.throws(() => viewport({ ...node, attributes: { ...node.attributes, ...change } }, true), /视口/)
      }
      assert.throws(() => viewport({ ...node, children: [{ kind: 'image' }] }, true), /视口/)
    }
  }
})
test('explicit tags use fixed-width geometry, with more ink than an untagged equation', () => {
  const tex = createTypesetter()
  const bare = tex('x+y', true, 17).raw
  for (const t of ['x+y\\tag{1}', 'x+y\\tag*{A}', '\\begin{align}x&=1\\tag{A}\\\\y&=2\\tag{B}\\end{align}']) {
    const { raw } = tex(t, true, 17)
    const count = n => +(n.kind === 'path') + (n.children || []).reduce((a, x) => a + count(x), 0)
    assert.ok(viewport(raw, false)[2] > viewport(bare, false)[2])
    assert.ok(count(raw) > count(bare))
  }
})
test('the TeX expansion and input size limits stop runaway equations', () => {
  const typeset = createTypesetter()
  assert.throws(() => typeset('a'.repeat(16001), false, 16), /过长/)
  assert.throws(() => typeset('\\def\\loop{\\loop}\\loop', false, 16), /substitution|macro/i)
})
