// 4318 艾宾浩斯复习页：左右两栏独立滚动 + 当前题号自动定位到右侧面板顶部
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = fileURLToPath(new URL('..', import.meta.url))
const html = readFileSync(join(root, 'ebbinghaus', 'index.html'), 'utf8')
const src = readFileSync(join(root, 'ebbinghaus', 'app.js'), 'utf8')

let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } else { console.log('PASS: ' + msg) } }

// ---- 结构层：两栏各自成为独立滚动容器 ----
check(/#quizView\{display:flex;align-items:stretch;height:calc\(100vh - 57px\);overflow:hidden\}/.test(html),
  'quizView must be a fixed-height flex container that does not scroll as a whole')
check(/#quizView \.wrap\{[^}]*height:100%;[^}]*overflow-y:auto/.test(html),
  'left question column must scroll on its own')
check(/\.side-panel\{[^}]*display:flex;flex-direction:column;overflow:hidden/.test(html),
  'side panel must be a flex column with hidden overflow')
check(/\.side-scroll\{[^}]*flex:1 1 auto;[^}]*min-height:0;[^}]*overflow-y:auto/.test(html),
  'side-scroll must be the independently scrollable region of the panel')
check(html.includes('id="sideScroll"') && html.includes('id="sidePanel"'),
  'panel and its scroll region must have stable ids')

// ---- 行为层：当前题号定位到面板顶部 ----
check(src.includes('function scrollSideToCurrent('), 'app must define scrollSideToCurrent')
check(/function renderSide\(\)\{[\s\S]*?scrollSideToCurrent\(\);[\s\S]*?\n\}/.test(src),
  'renderSide must trigger the current-question positioning')
check(src.includes('function scrollQuestionToTop('), 'app must define scrollQuestionToTop')
check(/function renderQ\(\)\{[\s\S]*?scrollQuestionToTop\(\);/.test(src),
  'renderQ must reset the left column scroll to the top on question switch')
check(src.includes("document.getElementById('sideScroll')"), 'positioning must target the side scroll container')

// ---- 逻辑单测：抽取 scrollSideToCurrent 在沙箱中验证目标位置计算 ----
function extractFunction(name) {
  const start = src.indexOf('function ' + name + '(')
  if (start < 0) throw new Error('function not found: ' + name)
  let i = src.indexOf('{', start)
  let depth = 0
  for (let j = i; j < src.length; j++) {
    const ch = src[j]
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, j + 1) }
  }
  throw new Error('unbalanced braces for ' + name)
}

const fnSrc = extractFunction('scrollSideToCurrent')

// cellOffset: 当前题在滚动内容中的绝对偏移；cellHeight: 题号单元格高度
function makeSandbox({ scrollTop = 0, scrollHeight = 2000, clientHeight = 400, cellOffset = 120, cellHeight = 40 }) {
  const calls = []
  const box = {
    scrollTop,
    scrollHeight,
    clientHeight,
    getBoundingClientRect: () => ({ top: 0, bottom: clientHeight, height: clientHeight }),
    scrollTo: (o) => { calls.push(o); box.scrollTop = o.top }
  }
  const cell = {
    // 真实几何：单元格在视口中的位置 = 内容偏移 - 已滚动距离
    getBoundingClientRect: () => {
      const top = cellOffset - box.scrollTop
      return { top, bottom: top + cellHeight, height: cellHeight }
    }
  }
  const el = { querySelector: () => cell }
  const sandbox = {
    console,
    document: {
      getElementById: (id) => (id === 'sideScroll' ? box : id === 'sideList' ? el : null)
    }
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fnSrc + '\nthis.scrollSideToCurrent = scrollSideToCurrent;', sandbox)
  return { sandbox, box, calls }
}

// 场景 1：当前题在下方 -> 面板滚动到该题位于顶部
{
  const { sandbox, box } = makeSandbox({ scrollTop: 0, cellOffset: 120 })
  sandbox.scrollSideToCurrent()
  check(box.scrollTop === 120, 'current question must be scrolled to the top of the panel, got ' + box.scrollTop)
}

// 场景 2：当前题在可视区内但不在顶部 -> 依然对齐到顶部
{
  const { sandbox, box } = makeSandbox({ scrollTop: 60, cellOffset: 120 })
  sandbox.scrollSideToCurrent()
  check(box.scrollTop === 120, 'current question must be aligned to panel top, got ' + box.scrollTop)
}

// 场景 3：已经在顶部 -> 不产生多余滚动
{
  const { sandbox, box, calls } = makeSandbox({ scrollTop: 120, cellOffset: 120 })
  sandbox.scrollSideToCurrent()
  check(calls.length === 0, 'no scroll must be issued when already aligned')
}

// 场景 4：目标超出可滚动范围 -> 被夹紧到最大值，不会滚过头
{
  const { sandbox, box } = makeSandbox({ scrollTop: 0, scrollHeight: 500, clientHeight: 400, cellOffset: 300 })
  sandbox.scrollSideToCurrent()
  check(box.scrollTop === 100, 'scroll target must be clamped to max scrollTop, got ' + box.scrollTop)
}

// 场景 5：缺少容器时不报错
{
  const sandbox = {
    console,
    document: { getElementById: () => null }
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fnSrc + '\nthis.scrollSideToCurrent = scrollSideToCurrent;', sandbox)
  let threw = false
  try { sandbox.scrollSideToCurrent() } catch (e) { threw = true }
  check(!threw, 'positioning must no-op safely when the panel is absent')
}

// 场景 6：左侧题目区滚回顶部
{
  const fn2 = extractFunction('scrollQuestionToTop')
  const wrap = { scrollTop: 300 }
  const sandbox = {
    console,
    document: { querySelector: () => wrap }
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(fn2 + '\nthis.scrollQuestionToTop = scrollQuestionToTop;', sandbox)
  sandbox.scrollQuestionToTop()
  check(wrap.scrollTop === 0, 'left question column must be reset to the top on question switch, got ' + wrap.scrollTop)
}

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }
console.log('Side panel scroll behaviour validation passed.')
