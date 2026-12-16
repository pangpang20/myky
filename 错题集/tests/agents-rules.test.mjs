import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const agents = readFileSync(join(root, '../AGENTS.md'), 'utf8')

let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } else { console.log('PASS: ' + msg) } }

check(agents.includes('考研速记规律规则'), 'AGENTS.md must require exam-speed patterns for all subjects')
check(agents.includes('## 考研速记规律（一看就会）'), 'AGENTS.md must pin the exact section title')
check(agents.includes('所有科目、所有知识点'), 'rule must cover all subjects and all knowledge points')
check(agents.includes('至少 3 条规律'), 'rule must set minimum pattern count')
check(agents.includes('英语类知识点'), 'rule must cover English reading-type patterns')

check(agents.includes('LaTeX 入库三类损坏自检'), 'AGENTS.md must pin LaTeX three damage categories')
check(agents.includes('码点 12（换页符）'), 'rule must call out form-feed damage')
check(agents.includes('码点 13'), 'rule must call out carriage-return damage')
check(agents.includes('公式修复只做一次、禁止多轮正则叠加'), 'rule must ban repeated regex patching')
check(agents.includes('KaTeX 真实渲染为准'), 'rule must require real KaTeX rendering validation')
check(agents.includes('题干上下文自足'), 'rule must require self-contained stems')

process.exit(failed ? 1 : 0)
