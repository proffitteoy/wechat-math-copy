const fs = require('node:fs')
const path = require('node:path')
const { buildSync, version } = require('esbuild')
const { createHash } = require('node:crypto')
const manifest = require('./manifest.json')
const pkgInfo = require('./package.json')
const versions = require('./versions.json')
if (pkgInfo.name !== manifest.id || pkgInfo.version !== manifest.version ||
    versions[manifest.version] !== manifest.minAppVersion || pkgInfo.devDependencies.esbuild !== version) {
  throw new Error('Check manifest, package, versions.json and esbuild before building')
}

// NODE_PATH can point at already installed node_modules. Never install or fetch.
const out = path.join(__dirname, 'dist', manifest.id)
const bundle = buildSync({
  absWorkingDir: __dirname,
  entryPoints: ['src/main.js'],
  outfile: path.join(out, 'main.js'),
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'chrome110',
  external: ['obsidian', 'electron'],
  nodePaths: (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean),
  minify: true,
  legalComments: 'inline',
  metafile: true
})

// Preserve the actual bundled versions and licenses, including transitive code.
const notices = new Map()
const inputs = []
const packages = {}
for (const input of Object.keys(Object.values(bundle.metafile.outputs)[0].inputs)) {
  const parts = path.resolve(__dirname, input).split(path.sep)
  const idx = parts.lastIndexOf('node_modules')
  if (idx < 0) continue
  const dir = parts.slice(0, idx + (parts[idx + 1].startsWith('@') ? 3 : 2)).join(path.sep)
  const pkg = require(path.join(dir, 'package.json'))
  if (pkgInfo.dependencies[pkg.name] && pkgInfo.dependencies[pkg.name] !== pkg.version) {
    throw new Error('Unexpected version of ' + pkg.name + '@' + pkg.version)
  }
  const name = pkg.name + '@' + pkg.version
  const license = pkg.license || pkg.licenses?.[0]?.type
  if (!license) throw new Error('Missing license identifier for ' + name)
  packages[name] = license
  const relative = path.relative(dir, path.resolve(__dirname, input)).split(path.sep).join('/')
  const hash = createHash('sha256').update(fs.readFileSync(path.resolve(__dirname, input))).digest('hex')
  inputs.push(name + '/' + relative + ' ' + hash)
  if (notices.has(name)) continue
  const files = fs.readdirSync(dir).filter(f => /^(licen[sc]e|notice|copying)(\.|$)/i.test(f)).sort()
  const texts = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8'))
  if (!texts.length && license === 'MIT') {
    // Some packages ship the copyright line only in readme.md.
    const readme = fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(f => /^readme\.md$/i.test(f))), 'utf8')
    const copyright = readme.match(/^(?:Copyright .*|\[MIT\]\[license\] © .*)$/im)?.[0]
    if (copyright) {
      const mit = fs.readFileSync(path.join(path.dirname(require.resolve('micromark-extension-gfm')), 'license'), 'utf8')
      const start = mit.indexOf('Permission is hereby granted')
      if (start < 0) throw new Error('Missing MIT terms')
      texts.push(copyright.replace('[MIT][license] © [Titus Wormer][author]', 'MIT © Titus Wormer') + '\n\n' + mit.slice(start))
    }
  }
  if (!texts.length) throw new Error('Missing license for ' + name)
  notices.set(name, [name, license, ...texts].join('\n'))
}
// The community installer does not download separate notice files. Append the
// full text after minification, leaving the executable bytes unchanged.
const projectLicense = fs.readFileSync(path.join(__dirname, 'LICENSE'), 'utf8')
if (!projectLicense.trim() || projectLicense.includes('*/')) throw new Error('Cannot embed project license safely')
const noticeText = [...notices.values()].sort().join('\n\n')
if (!noticeText || noticeText.includes('*/')) throw new Error('Cannot embed third-party notices safely')
const main = Buffer.concat([bundle.outputFiles[0].contents,
  Buffer.from('\n/*! WeChat Math Copy\n' + projectLicense + '\n*/\n'),
  Buffer.from('\n/*! Third-party licenses and notices\n' + noticeText + '\n*/\n')])
const info = {
  version: manifest.version, node: process.versions.node, esbuild: version,
  bundledDependenciesSha256: createHash('sha256').update(inputs.sort().join('\n')).digest('hex'),
  packages: Object.fromEntries(Object.keys(packages).sort().map(name => [name, packages[name]]))
}
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(__dirname, 'dist', 'build-info.json'), JSON.stringify(info, null, 2) + '\n')
fs.writeFileSync(path.join(out, 'main.js'), main)
fs.copyFileSync(path.join(__dirname, 'manifest.json'), path.join(out, 'manifest.json'))
fs.writeFileSync(path.join(__dirname, 'dist', 'THIRD-PARTY-NOTICES.txt'), noticeText)
console.log(manifest.id, manifest.version, fs.statSync(path.join(out, 'main.js')).size, 'bytes,', notices.size, 'bundled packages')
