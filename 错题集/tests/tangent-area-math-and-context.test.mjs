import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const BS = String.fromCharCode(92);
const ITEM = '高等数学-切线与抛物线围成面积最小';
const notBS = '(?<!' + BS + BS + ')';
const files = ['ebbinghaus/questions.json', 'quiz/questions.json', 'ebbinghaus/knowledge.json', 'quiz/knowledge.json'];

let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + msg); if (!ok) failed++; };

// ---- 1. $...$ 数学段内 LaTeX 命令都必须带反斜杠 ----
for (const f of files) {
  const raw = readFileSync(join(root, f), 'utf8');
  const segRe = /\$[^$]*?\$/g;
  let m, broken = 0;
  while ((m = segRe.exec(raw))) {
    const seg = m[0];
    for (const cmd of [
      new RegExp(notBS + 'dfrac', 'g'),
      new RegExp(notBS + 'sqrt', 'g'),
      new RegExp(notBS + 'int_', 'g'),
      new RegExp(notBS + 'left' + BS + '\(', 'g'),
      new RegExp(notBS + 'right' + BS + '\)', 'g'),
    ]) {
      if (cmd.test(seg)) { broken++; cmd.lastIndex = 0; }
    }
  }
  check(broken === 0, f + ': $...$ 内无缺失反斜杠的 LaTeX 命令（实际残缺 ' + broken + ' 处）');
}

// ---- 2. 两端题目/知识卡均可被 JSON 解析且结构完整 ----
for (const f of ['ebbinghaus/questions.json', 'quiz/questions.json']) {
  const j = read(f);
  const arr = Array.isArray(j) ? j : j.questions;
  check(Array.isArray(arr) && arr.length > 0, f + ': 题库可解析且非空');
}

// ---- 3. 切线面积题的选项必须含合法 \dfrac / \sqrt 命令 ----
for (const f of ['ebbinghaus/questions.json', 'quiz/questions.json']) {
  const j = read(f);
  const arr = Array.isArray(j) ? j : j.questions;
  const g = arr.filter(q => q.itemId === ITEM);
  check(g.length === 8, f + ': 切线面积题为 8 题，实际 ' + g.length);
  let withMath = 0;
  for (const q of g) {
    if (JSON.stringify(q.options).includes(BS + BS + 'dfrac') || JSON.stringify(q.options).includes(BS + BS + 'sqrt')) withMath++;
  }
  check(withMath >= 7, f + ': 至少 7 题选项含 \dfrac/\sqrt 命令，实际 ' + withMath);
  for (const q of g) {
    check(Object.keys(q.options || {}).length === 4, f + ': ' + q.topic + ' 有 4 个选项');
    check((q.options || {})[q.answer] !== undefined, f + ': ' + q.topic + ' 答案字母有效');
  }
}

// ---- 4. 题干上下文自足：不依赖"该图形/上述切线/原题/该面积/该切线/该点"等代词 ----
const VAGUE = /该图形|上述切线|原题|该面积|该切线|该点|使该图形/;
for (const f of ['ebbinghaus/questions.json', 'quiz/questions.json']) {
  const j = read(f);
  const arr = Array.isArray(j) ? j : j.questions;
  const g = arr.filter(q => q.itemId === ITEM);
  let vague = 0, missingCurve = 0;
  for (const q of g) {
    if (VAGUE.test(q.question)) vague++;
    if (!q.question.includes('y=-x^2+1') && !q.question.includes('y=c-x^2')) missingCurve++;
  }
  check(vague === 0, f + ': 题干无依赖上下文的代词，实际 ' + vague + ' 处');
  check(missingCurve === 0, f + ': 题干均明确给出曲线方程，实际缺失 ' + missingCurve + ' 处');
}

// ---- 5. 知识卡数学段同样自足（切线面积知识点） ----
for (const f of ['ebbinghaus/knowledge.json', 'quiz/knowledge.json']) {
  const j = read(f);
  const e = j['高等数学-切线与抛物线围成面积最小'];
  check(!!e && typeof e.knowledge === 'string', f + ': 含切线面积知识点');
  if (e) {
    check(e.knowledge.includes(BS + 'int_0^1'), f + ': 知识点含 \int_0^1');
    check(e.knowledge.includes(BS + 'sqrt3') || e.knowledge.includes(BS + 'sqrt{3}'), f + ': 知识点含 \sqrt3');
  }
}



// ---- 6. KaTeX 真实渲染：每条 $...$ 公式必须能被 throwOnError 渲染 ----
// 静态字符串检查会漏掉 \f/\r/\t 吞字符后的换页/回车/制表符，必须以 KaTeX 为准。
{
  const katex = require(join(root, 'vendor/katex/katex.min.js'));
  let totalSegments = 0, renderFailed = 0;
  const extractMath = (s) => {
    const segs = [];
    let inMath = false, start = -1;
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== '$') continue;
      let bs = 0, j = i - 1;
      while (j >= 0 && s[j] === '\\') { bs++; j--; }
      if (bs % 2 === 1) continue;
      if (!inMath) { inMath = true; start = i + 1; }
      else { segs.push(s.slice(start, i)); inMath = false; start = -1; }
    }
    return segs;
  };
  for (const f of files) {
    const j = read(f);
    const walk = (o) => {
      if (typeof o === 'string') {
        for (const tex of extractMath(o)) {
          totalSegments++;
          try { katex.renderToString(tex, { throwOnError: true }); }
          catch { renderFailed++; }
        }
      } else if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object') Object.values(o).forEach(walk);
    };
    walk(j);
  }
  check(totalSegments > 100, `KaTeX 覆盖足够多公式段（${totalSegments}）`);
  check(renderFailed === 0, `全部公式可被 KaTeX 真实渲染（失败 ${renderFailed}）`);
}

process.exit(failed ? 1 : 0);
