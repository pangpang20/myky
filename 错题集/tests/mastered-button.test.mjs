// 4318 操作列新增“已掌握”按钮：源码守护 + 服务端 API 行为测试
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'

const root = fileURLToPath(new URL('..', import.meta.url))
const appSrc = readFileSync(join(root, 'ebbinghaus', 'app.js'), 'utf8')
const indexSrc = readFileSync(join(root, 'ebbinghaus', 'index.html'), 'utf8')
const serverSrc = readFileSync(join(root, 'ebbinghaus', 'server.js'), 'utf8')

let failed = 0
const check = (ok, msg) => { if (!ok) { console.error('FAIL: ' + msg); failed++ } else { console.log('PASS: ' + msg) } }

check(appSrc.includes('<button class="btn master" onclick="markMastered('), 'renderAll must render 已掌握 button for non-mastered rows')
check(appSrc.includes('>已掌握</button>'), 'row action must display 已掌握')
check(appSrc.includes('async function markMastered(id){'), 'app.js must define markMastered')
check(appSrc.includes("fetch('/api/master/'+encodeURIComponent(id)"), 'markMastered must call /api/master/:id')
check(appSrc.includes('renderStats();renderCurve();renderTrend();renderAll();renderDueBar();'), 'item change refresh must update stats, curve, trend and table')
check(indexSrc.includes('.btn.master{background:var(--green)'), 'index.html must style the master button')
check(appSrc.includes('const TREND_HISTORY_TOTALS='), 'app.js must keep known historical trend totals')
check(/'2026-12-14':326/.test(appSrc), 'historical total for 2026-12-14 must be preserved')
check(appSrc.includes('perDay[d]=Math.max(perDay[d]||0,TREND_HISTORY_TOTALS[d])'), 'historical totals must not overwrite newer detailed answers')
check(serverSrc.includes('/api/master/'), 'server.js must expose /api/master/:id')
check(serverSrc.includes("it.status = 'mastered';"), 'master API must set status to mastered')
check(serverSrc.includes('it.dueDate = null;'), 'master API must clear due date')
check(serverSrc.includes('[master] id='), 'master API must log the operation')

async function post(url) {
  const r = await fetch(url, { method: 'POST' })
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url)
  return r.json()
}
async function getJson(url) {
  const r = await fetch(url, { cache: 'no-store' })
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url)
  return r.json()
}
async function waitForServer(url, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try { const r = await fetch(url); if (r.ok) return } catch (e) {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('server did not start: ' + url)
}

const tempRoot = join(root, '.tmp')
mkdirSync(tempRoot, { recursive: true })
const temp = mkdtempSync(join(tempRoot, 'mastered-button-'))
const rootCopy = join(temp, 'root')
mkdirSync(join(rootCopy, 'ebbinghaus'), { recursive: true })
mkdirSync(join(rootCopy, 'data'), { recursive: true })
mkdirSync(join(rootCopy, 'scripts', 'node_modules'), { recursive: true })
copyFileSync(join(root, 'ebbinghaus', 'server.js'), join(rootCopy, 'ebbinghaus', 'server.js'))
symlinkSync(join(root, 'scripts', 'node_modules', 'better-sqlite3'), join(rootCopy, 'scripts', 'node_modules', 'better-sqlite3'), 'junction')

const dbFile = join(rootCopy, 'data', 'ky.db')
const require = createRequire(import.meta.url)
const Database = require(join(root, 'scripts', 'node_modules', 'better-sqlite3'))
const seed = new Database(dbFile)
const seedSql = [
  "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);",
  "CREATE TABLE items (id TEXT PRIMARY KEY, subject TEXT NOT NULL, file TEXT NOT NULL, firstLearned TEXT, status TEXT NOT NULL DEFAULT 'learning', round INTEGER NOT NULL DEFAULT 1, dueDate TEXT, createdAt TEXT);",
  "CREATE TABLE reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, itemId TEXT NOT NULL, date TEXT NOT NULL, correct INTEGER NOT NULL);",
  "CREATE TABLE answers (id INTEGER PRIMARY KEY AUTOINCREMENT, roundId TEXT, itemId TEXT NOT NULL, questionId TEXT, topic TEXT, selected TEXT, answer TEXT, correct INTEGER NOT NULL, at TEXT NOT NULL);",
  "CREATE TABLE finished_rounds (roundId TEXT PRIMARY KEY, at TEXT NOT NULL, wrongCount INTEGER NOT NULL);",
  "CREATE TABLE progress (id INTEGER PRIMARY KEY, roundId TEXT, forceMode INTEGER NOT NULL DEFAULT 0, qi INTEGER NOT NULL DEFAULT 0, results TEXT, ids TEXT, at TEXT);",
  "INSERT INTO meta (key,value) VALUES ('version','2'),('schedule','[1,2,4,7,15,30]');",
  "INSERT INTO items (id,subject,file,firstLearned,status,round,dueDate,createdAt) VALUES ('test-item','高等数学','高等数学/test.md','2026-12-01','learning',1,'2026-12-01','2026-12-01T00:00:00');"
].join(String.fromCharCode(10))
seed.exec(seedSql)
seed.close()

const port = 4400 + Math.floor(Math.random() * 90)
const base = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, [join(rootCopy, 'ebbinghaus', 'server.js')], {
  env: { ...process.env, KY_ROOT: rootCopy, KY_DB_FILE: dbFile, KY_PORT: String(port) },
  stdio: 'ignore'
})

try {
  await waitForServer(base + '/api/db')
  const db0 = await getJson(base + '/api/db')
  const target = db0.items.find(x => x.id === 'test-item')
  check(!!target, 'temporary DB must contain the seeded item')
  if (target) {
    await post(base + '/api/master/' + encodeURIComponent(target.id))
    const db1 = await getJson(base + '/api/db')
    const updated = db1.items.find(x => x.id === target.id)
    check(updated && updated.status === 'mastered', 'master API must persist mastered status')
    check(updated && updated.round === db1.schedule.length + 1, 'master API must round past the final schedule')
    check(updated && (updated.dueDate === null || updated.dueDate === undefined || updated.dueDate === ''), 'master API must clear due date')
    const dueItems = db1.items.filter(x => x.status === 'learning' && x.dueDate <= new Date().toISOString().slice(0, 10))
    check(!dueItems.some(x => x.id === target.id), 'mastered item must leave the due queue')
  }
} catch (e) {
  console.error('FAIL: integration check threw: ' + e.message)
  failed++
} finally {
  if (!child.killed) child.kill()
  if (child.exitCode === null) await once(child, 'exit')
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1) }
console.log('Mastered button validation passed.')
