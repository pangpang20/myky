import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } else { console.log('PASS: ' + msg) } }

function pngWidthHeight(file) {
  const buf = readFileSync(file)
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  check(buf.subarray(0, 8).equals(sig), `${file} has a valid PNG signature`)
  if (buf.length < 24) return [0, 0]
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
}

for (const name of ['quiz', 'ebbinghaus']) {
  const html = readFileSync(join(root, name, 'index.html'), 'utf8')
  const svg = readFileSync(join(root, name, 'favicon.svg'), 'utf8')
  const png = join(root, name, 'favicon.png')
  check(html.includes('<link rel="icon" type="image/svg+xml" href="./favicon.svg">'), `${name} page links its SVG favicon`)
  check(svg.includes('<svg') && svg.includes('viewBox="0 0 64 64"'), `${name} SVG favicon has 64x64 viewBox`)
  check(svg.includes('gradient'), `${name} SVG favicon uses a gradient`)
  check(statSync(png).size > 1000, `${name} PNG fallback favicon is non-empty`)
  const [w, h] = pngWidthHeight(png)
  check(w === 64 && h === 64, `${name} PNG fallback favicon is 64x64 (got ${w}x${h})`)
}

const quiz = readFileSync(join(root, 'quiz', 'favicon.svg'), 'utf8')
const ebb = readFileSync(join(root, 'ebbinghaus', 'favicon.svg'), 'utf8')
check(quiz.includes('#2563eb') && quiz.includes('#16a34a'), 'quiz favicon uses blue/green learning theme')
check(ebb.includes('#22d3ee') && ebb.includes('#4ade80'), 'ebbinghaus favicon uses cyan/green memory theme')
check(quiz !== ebb, 'quiz and ebbinghaus favicons are distinct designs')

let serverQuiz = readFileSync(join(root, 'quiz', 'server.js'), 'utf8')
let serverEbb = readFileSync(join(root, 'ebbinghaus', 'server.js'), 'utf8')
check(/\.svg['"]\s*:\s*['"]image\/svg\+xml/.test(serverQuiz), 'quiz server serves SVG with correct MIME type')
check(/\.svg['"]\s*:\s*['"]image\/svg\+xml/.test(serverEbb), 'ebbinghaus server serves SVG with correct MIME type')
check(/\.png['"]\s*:\s*['"]image\/png/.test(serverQuiz), 'quiz server serves PNG with correct MIME type')
check(/\.png['"]\s*:\s*['"]image\/png/.test(serverEbb), 'ebbinghaus server serves PNG with correct MIME type')

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }
console.log('Favicon validation passed.')
