import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'))
const quiz = read('../quiz/questions.json')
const eb = ['../ebbinghaus/questions.json', '../ebbinghaus/ds-questions.json'].flatMap((f) => read(f).questions)
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const key = (q) => q.itemId + '||' + norm(q.question)
const opts = (q) => Object.keys(q.options || {}).sort().map((k) => k + ':' + norm(q.options[k])).join('|')
const fence = String.fromCharCode(96).repeat(3)
let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } }
const ebByKey = new Map()
for (const q of eb) { const k = key(q); if (!ebByKey.has(k)) ebByKey.set(k, []); ebByKey.get(k).push(q) }
for (const q of quiz) { const c = ebByKey.get(key(q)) || []; check(c.length > 0, '4317 question missing in 4318: ' + q.id); check(c.some((x) => x.answer === q.answer && opts(x) === opts(q)), '4317/4318 answer or options mismatch: ' + q.id) }
const ids = ['ds-maj-code1', 'ds-maj-code2', 'ds-maj-code3', 'ds-maj-code4']
for (const id of ids) { const q = quiz.find((x) => x.id === id); check(q && typeof q.itemId === 'string' && q.itemId.length > 0, id + ' must exist in 4317'); check(q && q.question.includes(fence + 'c'), id + ' must include a C code fragment'); check(q && q.answer === 'A', id + ' answer must be A'); check((ebByKey.get(key(q || {})) || []).length > 0, id + ' must exist in 4318') }
if (failed) { console.error(failed + ' check(s) failed'); process.exit(1) }
console.log('Quiz/4318 parity passed: ' + quiz.length + ' quiz question(s), ' + eb.length + ' 4318 question(s).')
