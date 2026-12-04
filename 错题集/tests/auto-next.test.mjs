// 4318 艾宾浩斯复习页：答对自动跳下一题 / 答错停留的行为测试
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'ebbinghaus', 'app.js'), 'utf8')

let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } else { console.log('PASS: ' + msg) } }

// 从 app.js 中精确抽取 judgeAnswer 函数体（含花括号配平）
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

const judgeSrc = extractFunction('judgeAnswer')

// 构造沙箱：模拟 quiz 页面运行时
function makeSandbox({ queueLen = 3, answerRealKey = 'A' }) {
  const timers = []
  const nextCalls = []
  const posted = []
  const sandbox = {
    console,
    AUTO_NEXT_DELAY_MS: 700,
    nowEast8Iso: () => '2026-12-04T00:00:00+08:00',
    qi: 0,
    roundId: 'eb-test',
    queue: [
      { id: 'q1', itemId: 'i1', topic: 't', answer: answerRealKey, options: { A: 'a', B: 'b' } },
      { id: 'q2', itemId: 'i1', topic: 't', answer: 'B', options: { A: 'a', B: 'b' } },
      { id: 'q3', itemId: 'i1', topic: 't', answer: 'A', options: { A: 'a', B: 'b' } }
    ].slice(0, queueLen),
    results: [],
    // 显示键 A -> 真实键 A
    realKeyForDisplay: (q, displayKey) => displayKey,
    fetch: (url, opts) => { posted.push({ url, body: opts && opts.body }); return Promise.resolve({ json: () => Promise.resolve({}) }) },
    paintAnswer: () => {},
    renderSide: () => {},
    renderNavBar: () => {},
    scheduleProgressSave: () => {},
    nextQ: () => { nextCalls.push(sandbox.qi) },
    document: { getElementById: () => ({ innerHTML: '' }) },
    window: {
      setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length },
      renderMathInElement: null
    }
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(judgeSrc + '\nthis.judgeAnswer = judgeAnswer;', sandbox)
  return { sandbox, timers, nextCalls, posted }
}

// 场景 1：答对 -> 安排自动跳题定时器，延时为 700ms
{
  const { sandbox, timers, nextCalls } = makeSandbox({ queueLen: 3, answerRealKey: 'A' })
  sandbox.judgeAnswer('A', false)
  check(timers.length === 1, 'correct answer must schedule exactly one auto-next timer')
  check(timers[0].delay === 700, 'auto-next delay must be 700ms, got ' + (timers[0] && timers[0].delay))
  check(nextCalls.length === 0, 'auto-next must not fire before the timer runs')
  timers[0].fn()
  check(nextCalls.length === 1 && nextCalls[0] === 0, 'timer callback must advance to the next question')
}

// 场景 2：答错 -> 不安排自动跳题
{
  const { sandbox, timers, nextCalls } = makeSandbox({ queueLen: 3, answerRealKey: 'A' })
  sandbox.judgeAnswer('B', false)
  check(timers.length === 0, 'wrong answer must NOT schedule auto-next timer')
  check(nextCalls.length === 0, 'wrong answer must stay on the current question')
  check(sandbox.results[0] && sandbox.results[0].correct === false, 'wrong answer must be recorded as incorrect')
}

// 场景 3：最后一题答对 -> 不再跳题（交给完成本轮流程）
{
  const { sandbox, timers } = makeSandbox({ queueLen: 1, answerRealKey: 'A' })
  sandbox.judgeAnswer('A', false)
  check(timers.length === 0, 'last question must not schedule auto-next timer')
}

// 场景 4：定时器触发前用户已手动跳题 -> 不得覆盖用户操作
{
  const { sandbox, timers, nextCalls } = makeSandbox({ queueLen: 3, answerRealKey: 'A' })
  sandbox.judgeAnswer('A', false)
  sandbox.qi = 1 // 用户手动跳到下一题
  timers[0].fn()
  check(nextCalls.length === 0, 'stale timer must not advance after user navigated away')
}

// 场景 5：定时器触发时该题已被改判为错误 -> 不得跳题
{
  const { sandbox, timers, nextCalls } = makeSandbox({ queueLen: 3, answerRealKey: 'A' })
  sandbox.judgeAnswer('A', false)
  sandbox.results[0] = { selected: 'A', correct: false }
  timers[0].fn()
  check(nextCalls.length === 0, 'timer must re-check the answer result before advancing')
}

// 场景 6：作答结果仍上报服务端（自动跳题不影响埋点）
{
  const { sandbox, posted } = makeSandbox({ queueLen: 3, answerRealKey: 'A' })
  sandbox.judgeAnswer('A', true)
  check(posted.length === 1 && posted[0].url === '/api/answer', 'answer must still be reported to /api/answer')
  const body = JSON.parse(posted[0].body)
  check(body.correct === true && body.selected === 'A', 'reported answer payload must carry the verdict')
}

// 源码层面的守护：常量与注释必须存在，避免后续重构悄悄移除该行为
check(src.includes('const AUTO_NEXT_DELAY_MS=700;'), 'source must define AUTO_NEXT_DELAY_MS=700')
check(/if\(ok&&qi<queue\.length-1\)\{/.test(src), 'source must gate auto-next on a correct answer')

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }
console.log('Auto-next behavior validation passed.')
