'use strict';
// 2026-12-14 ~ 2026-12-18 原始逐题明细随旧库文件丢失，保留截图可见的每日总量用于趋势图展示；逐题埋点不伪造。
const TREND_HISTORY_TOTALS={'2026-12-12':0,'2026-12-13':0,'2026-12-14':326,'2026-12-15':202,'2026-12-16':207,'2026-12-17':226,'2026-12-18':242};
let DB=null,QS=[],KB={},page=1,pageSize=10,queue=[],qi=0,roundId='',forceMode=false,results=[];
const AUTO_NEXT_DELAY_MS=700;
let trendMode='day';
let trendStart='',trendEnd='',useCustom=false;
let calStart='',calEnd='',calYear=0,calMonth=0;

function nowEast8Iso(){const d=new Date(Date.now()+8*3600*1000);return d.toISOString().replace('Z','+08:00')}

function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}

function today(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

async function init(){
  document.documentElement.dataset.theme=localStorage.getItem('eb_theme')||'dark';
  updateThemeBtn();
  const [dbR,q1,q2,kbR]=await Promise.all([fetch('/api/db'),fetch('/questions.json'),fetch('/ds-questions.json'),fetch('/knowledge.json')]);
  DB=await dbR.json();
  const a=await q1.json(),b=await q2.json();
  QS=[...(a.questions||[]),...(b.questions||[])];
  KB=await kbR.json();
  const t=today();
  document.getElementById('todayBadge').textContent='今天 '+t;
  renderStats();renderCurve();renderTrend();fillSubjectFilter();renderAll();renderDueBar();
  bindDrillClicks();
}

function updateThemeBtn(){
  const dark=document.documentElement.dataset.theme==='dark';
  document.getElementById('themeBtn').textContent=dark?'☀️ 浅色':'🌙 深色';
}
function toggleTheme(){
  document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
  localStorage.setItem('eb_theme',document.documentElement.dataset.theme);
  updateThemeBtn();renderCurve();renderTrend();
}

function fmtTs(v){
  if(!v)return '—';
  const d=new Date(v);
  if(isNaN(d))return String(v);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}

function dueItems(){const t=today();return DB.items.filter(i=>i.status==='learning'&&i.dueDate<=t)}
function renderStats(){
  const t=today();
  const due=DB.items.filter(i=>i.status==='learning'&&i.dueDate<=t).length;
  const learn=DB.items.filter(i=>i.status==='learning').length;
  const mast=DB.items.filter(i=>i.status==='mastered').length;
  const totalQ=QS.length;
  const rev=(DB.answers||[]).length;
  const s=document.getElementById('stats');
  s.innerHTML=
    '<div class="stat cyan"><div class="stat-top"><div class="stat-ico"><span>📚</span></div><div class="stat-label">总题数</div></div><div class="num link" onclick="drillQuestions()" title="按科目查看题数">'+totalQ+'<span class="unit">题</span></div><div class="stat-hint">'+DB.items.length+' 个知识点</div></div>'+
    '<div class="stat orange"><div class="stat-top"><div class="stat-ico"><span>⏰</span></div><div class="stat-label">今日到期</div></div><div class="num link" onclick="drillStatus(\'due\')" title="按科目查看知识点数">'+due+'<span class="unit">个</span></div><div class="stat-hint">'+(due?'需要立即复习':'暂无到期任务')+'</div></div>'+
    '<div class="stat blue"><div class="stat-top"><div class="stat-ico"><span>📖</span></div><div class="stat-label">学习中</div></div><div class="num link" onclick="drillStatus(\'learning\')" title="按科目查看知识点数">'+learn+'<span class="unit">个</span></div><div class="stat-hint">按遗忘曲线推进中</div></div>'+
    '<div class="stat green"><div class="stat-top"><div class="stat-ico"><span>✅</span></div><div class="stat-label">已掌握</div></div><div class="num link" onclick="drillStatus(\'mastered\')" title="按科目查看知识点数">'+mast+'<span class="unit">个</span></div><div class="stat-hint">完成全部 6 轮复习</div></div>'+
    '<div class="stat purple"><div class="stat-top"><div class="stat-ico"><span>✏️</span></div><div class="stat-label">累计作答</div></div><div class="num link" onclick="drillAnswersByDay()" title="按日期查看答题数">'+rev+'<span class="unit">次</span></div><div class="stat-hint">含即时练习与复习</div></div>';
}

// ---- 错题 Markdown 查看 ----
function mdInline(t){
  let x=esc(t);
  x=x.replace(/`([^`]+)`/g,'<code>$1</code>');
  x=x.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
  x=x.replace(/\[([^\]]+)\]\(([^)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  return x;
}
function mdToHtml(md){
  const lines=String(md).replace(/\r\n/g,'\n').split('\n');
  let out=[],i=0;
  const isTableSep=l=>/^\s*\|?[\s:-]+\|[\s:|-]*$/.test(l)&&l.includes('|')&&l.includes('-');
  const cells=l=>l.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim());
  let mermaidSeq=0;
  while(i<lines.length){
    const line=lines[i];
    if(/^\s*$/.test(line)){i++;continue}
    if(/^\s*```/.test(line)){
      const isMermaid=/^```mermaid/i.test(line.trim());
      const isSvg=/^```svg/i.test(line.trim());
      const buf=[];i++;
      while(i<lines.length&&!/^\s*```/.test(lines[i])){buf.push(lines[i]);i++}
      i++;
      if(isMermaid){
        const id='mermaid-'+(++mermaidSeq)+'-'+Math.random().toString(36).slice(2,8);
        out.push('<div class="mermaid" id="'+id+'">'+esc(buf.join('\n'))+'</div>');
        continue;
      }
      if(isSvg){
        out.push('<div class="svg-figure">'+buf.join('\n')+'</div>');
        continue;
      }
      out.push('<pre><code>'+esc(buf.join('\n'))+'</code></pre>');
      continue;
    }
    if(/^\s*\$\$\s*$/.test(line)){
      const buf=[];i++;
      while(i<lines.length&&!/^\s*\$\$\s*$/.test(lines[i])){buf.push(lines[i]);i++}
      if(i<lines.length)i++;
      out.push('<p class="math-block">$$'+buf.join('\n')+'$$</p>');
      continue;
    }
    const h=/^(#{1,6})\s+(.*)$/.exec(line);
    if(h){const n=Math.min(h[1].length,3);out.push('<h'+n+'>'+mdInline(h[2])+'</h'+n+'>');i++;continue}
    if(/^\s*>/.test(line)){
      const buf=[];
      while(i<lines.length&&/^\s*>/.test(lines[i])){buf.push(lines[i].replace(/^\s*>\s?/,''));i++}
      out.push('<blockquote>'+buf.map(mdInline).join('<br>')+'</blockquote>');
      continue;
    }
    if(line.includes('|')&&i+1<lines.length&&isTableSep(lines[i+1])){
      const head=cells(line);i+=2;
      const body=[];
      while(i<lines.length&&lines[i].includes('|')&&!/^\s*$/.test(lines[i])){body.push(cells(lines[i]));i++}
      out.push('<table><thead><tr>'+head.map(c=>'<th>'+mdInline(c)+'</th>').join('')+'</tr></thead><tbody>'+
        body.map(r=>'<tr>'+head.map((_,k)=>'<td>'+mdInline(r[k]||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>');
      continue;
    }
    if(/^\s*([-*+]|\d+\.)\s+/.test(line)){
      const ordered=/^\s*\d+\./.test(line);
      const items=[];
      while(i<lines.length&&/^\s*([-*+]|\d+\.)\s+/.test(lines[i])){
        let it=lines[i].replace(/^\s*([-*+]|\d+\.)\s+/,'');
        i++;
        while(i<lines.length&&lines[i]!==''&&!/^\s*([-*+]|\d+\.)\s+/.test(lines[i])&&!/^#{1,6}\s/.test(lines[i])&&!/^\s*```/.test(lines[i])){
          it+=' '+lines[i].trim();i++;
        }
        items.push(it);
      }
      out.push('<'+(ordered?'ol':'ul')+'>'+items.map(t=>'<li>'+mdInline(t)+'</li>').join('')+'</'+(ordered?'ol':'ul')+'>');
      continue;
    }
    const buf=[line];i++;
    while(i<lines.length&&!/^\s*$/.test(lines[i])&&!/^#{1,6}\s/.test(lines[i])&&!/^\s*([-*+]|\d+\.)\s+/.test(lines[i])&&!/^\s*```/.test(lines[i])&&!/^\s*>/.test(lines[i])&&!/^\s*\$\$\s*$/.test(lines[i])&&!(lines[i].includes('|')&&i+1<lines.length&&isTableSep(lines[i+1]))){
      buf.push(lines[i]);i++;
    }
    if(/^\s*\$\$\s*$/.test(line)){
      out.push('<p class="math-block">$$'+buf.slice(1).join('\n')+'$$</p>');
      continue;
    }
    out.push('<p>'+buf.map(mdInline).join('<br>')+'</p>');
  }
  return out.join('\n');
}
async function openNote(itemId){
  const item=DB.items.find(x=>x.id===itemId);
  if(!item){alert('未找到该知识点');return}
  document.getElementById('noteTitle').textContent='📄 '+item.id;
  const body=document.getElementById('noteBody');
  body.innerHTML='<div class="empty">加载中…</div>';
  document.getElementById('noteModal').classList.add('open');openNoteHook();
  try{
    const r=await fetch('/api/note/'+item.file.split('/').map(encodeURIComponent).join('/'));
    if(!r.ok)throw new Error('HTTP '+r.status);
    body.innerHTML=mdToHtml(await r.text());
    if(window.renderMathInElement){
      try{renderMathInElement(body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}]})}catch(e){}
    }
    // KaTeX auto-render 不处理跨行 $$...$$（如 cases 环境），改用显式 renderToString 兜底
    body.querySelectorAll('p.math-block, p').forEach(p=>{
      const t=p.textContent.trim();
      if(!/^\$\$[\s\S]+\$\$$/.test(t)||p.querySelector('.katex'))return;
      const tex=t.slice(2,-2).trim();
      try{
        const span=document.createElement('span');
        katex.render(tex,span,{displayMode:true,throwOnError:false});
        p.replaceWith(span);
      }catch(e){console.warn('katex block render failed',e)}
    });
    if(window.mermaid&&body.querySelector('.mermaid')){
      try{
        mermaid.initialize({startOnLoad:false,theme:document.documentElement.dataset.theme==='dark'?'dark':'neutral'});
        mermaid.run({nodes:body.querySelectorAll('.mermaid')});
      }catch(e){console.warn('mermaid render failed',e)}
    }
  }catch(e){
    body.innerHTML='<div class="empty">无法加载：'+esc(e.message)+'<br>'+esc(item.file)+'</div>';
  }
}
function closeNote(){
  document.getElementById('noteModal').classList.remove('open');
}


let noteLayout=null;
function clampNotePos(x,y,w,h){
  x=Math.max(-w+80,Math.min(x,window.innerWidth-80));
  y=Math.max(0,Math.min(y,window.innerHeight-40));
  return [x,y];
}
function applyNoteLayout(){
  const box=document.getElementById('noteBox');
  if(!box)return;
  const scale=noteLayout?noteLayout.scale:1;
  const w=Math.round((noteLayout?noteLayout.w:760)*scale);
  const h=Math.round((noteLayout?noteLayout.h:Math.min(window.innerHeight*.78,720))*scale);
  let x=noteLayout?noteLayout.x:(window.innerWidth-w)/2;
  let y=noteLayout?noteLayout.y:48;
  [x,y]=clampNotePos(x,y,w,h);
  box.style.left=x+'px';box.style.top=y+'px';box.style.width=w+'px';box.style.height=h+'px';
}
function zoomNote(delta){
  if(!noteLayout)captureNoteLayout();
  noteLayout.scale=Math.min(2,Math.max(.5,noteLayout.scale+delta));
  applyNoteLayout();
}
function resetNoteBox(){
  noteLayout={x:null,y:null,w:760,h:Math.min(window.innerHeight*.78,720),scale:1};
  applyNoteLayout();
  noteLayout.x=(window.innerWidth-760)/2;noteLayout.y=48;
  applyNoteLayout();
}
function maximizeNote(){
  const box=document.getElementById('noteBox');
  if(!noteLayout)captureNoteLayout();
  noteLayout.__prev={x:noteLayout.x,y:noteLayout.y,w:noteLayout.w,h:noteLayout.h,scale:1};
  noteLayout.x=0;noteLayout.y=0;
  noteLayout.w=window.innerWidth;noteLayout.h=window.innerHeight;
  noteLayout.scale=1;
  applyNoteLayout();
  box.classList.add('note-maximized');
}
function restoreNote(){
  const box=document.getElementById('noteBox');
  if(noteLayout&&noteLayout.__prev){
    const p=noteLayout.__prev;
    noteLayout.x=p.x;noteLayout.y=p.y;noteLayout.w=p.w;noteLayout.h=p.h;noteLayout.scale=1;
    noteLayout.__prev=null;
    applyNoteLayout();
  }
  box.classList.remove('note-maximized');
}
function captureNoteLayout(){
  const box=document.getElementById('noteBox');
  noteLayout={x:parseFloat(box.style.left)||((window.innerWidth-box.offsetWidth)/2),y:parseFloat(box.style.top)||48,w:760,h:Math.min(window.innerHeight*.78,720),scale:1};
}
function initNoteDragResize(){
  const modal=document.getElementById('noteModal');
  const box=document.getElementById('noteBox');
  const bar=document.getElementById('noteDragBar');
  const rz=document.getElementById('noteResize');
  if(!modal||!box||!bar||bar.dataset.bound)return;
  bar.dataset.bound='1';rz.dataset.bound='1';
  let drag=null;
  bar.addEventListener('pointerdown',e=>{
    if(e.target.tagName==='BUTTON')return;
    if(box.classList.contains('note-maximized'))box.classList.remove('note-maximized');
    const r=box.getBoundingClientRect();
    drag={type:'move',offX:e.clientX-r.left,offY:e.clientY-r.top,w:r.width,h:r.height};
    captureNoteLayout();
    bar.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  bar.addEventListener('pointermove',e=>{
    if(!drag)return;
    noteLayout.x=e.clientX-drag.offX;noteLayout.y=e.clientY-drag.offY;
    applyNoteLayout();
  });
  const endDrag=e=>{if(drag){drag=null;try{bar.releasePointerCapture(e.pointerId)}catch(err){}}};
  bar.addEventListener('pointerup',endDrag);
  bar.addEventListener('pointercancel',endDrag);
  let rs=null;
  rz.addEventListener('pointerdown',e=>{
    const r=box.getBoundingClientRect();
    rs={x:e.clientX,y:e.clientY,w:r.width,h:r.height};
    captureNoteLayout();
    rz.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  rz.addEventListener('pointermove',e=>{
    if(!rs)return;
    noteLayout.w=Math.max(320,Math.min(rs.w+(e.clientX-rs.x),Math.round(window.innerWidth*.95)));
    noteLayout.h=Math.max(180,Math.min(rs.h+(e.clientY-rs.y),Math.round(window.innerHeight*.95)));
    applyNoteLayout();
  });
  const endRs=e=>{if(rs){rs=null;try{rz.releasePointerCapture(e.pointerId)}catch(err){}}};
  rz.addEventListener('pointerup',endRs);
  rz.addEventListener('pointercancel',endRs);
  modal.addEventListener('wheel',e=>{
    if(!(e.ctrlKey||e.metaKey))return;
    e.preventDefault();
    zoomNote(e.deltaY<0?.08:-.08);
  },{passive:false});
}
function openNoteHook(){
  if(!noteLayout)resetNoteBox();
  initNoteDragResize();
  applyNoteLayout();
}


function bindDrillClicks(){
  const body=document.getElementById('drillBody');
  if(!body||body.dataset.bound)return;
  body.dataset.bound='1';
  body.addEventListener('click',e=>{
    const td=e.target.closest('td[data-filter]');
    if(!td)return;
    try{filterTable(JSON.parse(td.dataset.filter))}catch(err){console.error(err)}
  });
}
function openDrill(title,rowsHtml){
  document.getElementById('drillTitle').textContent=title;
  document.getElementById('drillBody').innerHTML=rowsHtml;
  document.getElementById('drillModal').classList.add('open');
}
function closeDrill(){
  document.getElementById('drillModal').classList.remove('open');
}
function drillRows(rows){
  if(!rows.length)return '<div class="empty">暂无数据</div>';
  return '<table><tbody>'+rows.map(r=>'<tr><td class="'+(r.filter?'clickable':'')+'"'+(r.filter?' data-filter="'+esc(JSON.stringify(r.filter))+ '"':'')+'><div class="row-main">'+esc(r.main)+'</div>'+(r.sub?'<div class="row-sub">'+esc(r.sub)+'</div>':'')+'</td><td style="text-align:right;white-space:nowrap;color:var(--muted)">'+esc(r.count)+'</td></tr>').join('')+'</tbody></table>';
}
function drillQuestions(){
  const map={};
  QS.forEach(q=>{map[q.subject]=(map[q.subject]||0)+1});
  const rows=Object.keys(map).sort((a,b)=>map[b]-map[a]).map(sub=>({
    main:sub||'未分类',
    sub:'点击筛选下方知识点表',
    count:map[sub]+' 题',
    filter:{subject:sub}
  }));
  openDrill('📚 总题数 · 按科目',drillRows(rows));
}
function drillStatus(status){
  const t=today();
  const items=DB.items.filter(i=>{
    if(status==='learning')return i.status==='learning';
    if(status==='mastered')return i.status==='mastered';
    if(status==='due')return i.status==='learning'&&i.dueDate<=t;
    return true;
  });
  const map={};
  items.forEach(i=>{map[i.subject]=(map[i.subject]||0)+1});
  const label={due:'今日到期',learning:'学习中',mastered:'已掌握'}[status]||'知识点';
  const rows=Object.keys(map).sort((a,b)=>map[b]-map[a]).map(sub=>({
    main:sub||'未分类',
    sub:'点击筛选下方知识点表',
    count:map[sub]+' 个',
    filter:{subject:sub,status:status}
  }));
  openDrill('📊 '+label+' · 按科目知识点数',drillRows(rows));
}
function drillAnswersByDay(){
  const map={};
  (DB.answers||[]).forEach(a=>{const d=String(a.at||'').slice(0,10)||'日期未知';map[d]=(map[d]||0)+1});
  const keys=Object.keys(map).sort((a,b)=>a==='日期未知'?1:b==='日期未知'?-1:b.localeCompare(a));
  const rows=keys.map(d=>({main:d,count:map[d]+' 次'}));
  openDrill('✏️ 累计作答 · 按日期（共 '+((DB.answers||[]).length)+' 次）',drillRows(rows));
}
function filterTable(opt){
  if(opt.subject!==undefined)document.getElementById('fSubject').value=opt.subject;
  document.getElementById('fStatus').value=opt.status||'';
  document.getElementById('fKeyword').value='';
  document.getElementById('fReviews').value='0';
  page=1;closeDrill();renderAll();
  document.getElementById('mainView').scrollIntoView({behavior:'smooth'});
}
function renderDueBar(){
  const due=dueItems();const d=document.getElementById('quizDesc');
  const btn=document.getElementById('startBtn');
  const pct=document.getElementById('duePct');
  if(due.length){
    d.textContent='今天有 '+due.length+' 个知识点到期，答错将重置记忆周期。建议先完成到期复习，再做全部练习巩固。';
    pct.textContent='到期率 '+Math.round(due.length/Math.max(1,DB.items.filter(i=>i.status!=='mastered').length)*100)+'%';
    btn.disabled=false;
  }else{
    d.textContent='今天没有到期复习，可以用「全部练习」巩固全部知识点，巩固轮次不计入记忆周期。';
    pct.textContent='进度良好';
    btn.disabled=true;
  }
}

const SCHEDULE=[1,2,4,7,15,30];
function renderCurve(){
  const svg=document.getElementById('curveSvg');
  const W=1280,H=336,PL=34,PR=16,PT=30,PB=54;
  const iw=W-PL-PR,ih=H-PT-PB;
  const dark=document.documentElement.dataset.theme==='dark';
  const grid=dark?'rgba(148,163,184,.14)':'rgba(71,85,105,.14)';
  const axis=dark?'#475569':'#cbd5e1';
  const labelC=dark?'#94a3b8':'#475569';
  const counts=SCHEDULE.map((d,i)=>DB.items.filter(it=>it.status!=='mastered'&&(it.round||1)===i+1).length);
  const masteredCount=DB.items.filter(i=>i.status==='mastered').length;
  const allPts=counts.concat([masteredCount]);
  const maxCount=Math.max(1,...allPts);
  const g=c=>c/maxCount*ih;
  const step=iw/(SCHEDULE.length);
  const pts=SCHEDULE.map((d,i)=>({x:PL+i*step,y:PT+ih-g(counts[i]),d:d,n:counts[i]}));
  const masteredPt={x:PL+SCHEDULE.length*step,y:PT+ih-g(masteredCount),n:masteredCount};
  const allX=pts.concat([masteredPt]);
  // Catmull-Rom → cubic Bézier 平滑，控制点垂直方向夹在相邻点之间，避免 0 值附近下坠过冲
  const tension=0.28;
  const clampY=(v,lo,hi)=>Math.min(Math.max(v,lo),hi);
  let line='M '+allX[0].x+' '+allX[0].y;
  for(let i=0;i<allX.length-1;i++){
    const p0=allX[Math.max(0,i-1)],p1=allX[i],p2=allX[i+1],p3=allX[Math.min(allX.length-1,i+2)];
    const c1x=p1.x+(p2.x-p0.x)*tension;
    const c2x=p2.x-(p3.x-p1.x)*tension;
    const c1y=clampY(p1.y+(p2.y-p0.y)*tension,Math.min(p1.y,p2.y),Math.max(p1.y,p2.y));
    const c2y=clampY(p2.y-(p3.y-p1.y)*tension,Math.min(p1.y,p2.y),Math.max(p1.y,p2.y));
    line+=' C '+c1x+' '+c1y+' '+c2x+' '+c2y+' '+p2.x+' '+p2.y;
  }
  let area=line+' L '+allX[allX.length-1].x+' '+(PT+ih)+' L '+allX[0].x+' '+(PT+ih)+' Z';
  let out='<defs>'
    +'<linearGradient id="curveGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(99,102,241,.34)"/><stop offset=".55" stop-color="rgba(59,130,246,.16)"/><stop offset="1" stop-color="rgba(34,211,238,0)"/></linearGradient>'
    +'<linearGradient id="curveLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8b5cf6"/><stop offset=".45" stop-color="#3b82f6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>'
    +'</defs>';
  for(let v=0;v<=4;v++){const c=Math.round(maxCount*v/4);const y=PT+ih-g(c);out+='<line x1="'+PL+'" y1="'+y+'" x2="'+(W-PR)+'" y2="'+y+'" stroke="'+grid+'" stroke-width="1"/><text x="'+(PL-10)+'" y="'+(y+4)+'" fill="'+labelC+'" font-size="11" text-anchor="end">'+c+'</text>'}
  out+='<text x="'+(PL-10)+'" y="'+(PT-10)+'" fill="'+labelC+'" font-size="11" text-anchor="end">个</text>';
  out+='<path d="'+area+'" fill="url(#curveGrad)"/>';
  out+='<path d="'+line+'" fill="none" stroke="url(#curveLine)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
  pts.forEach((p,i)=>{
    out+='<line x1="'+p.x+'" y1="'+p.y+'" x2="'+p.x+'" y2="'+(PT+ih)+'" stroke="'+grid+'" stroke-width="1" stroke-dasharray="3 3"/>';
    out+='<circle cx="'+p.x+'" cy="'+p.y+'" r="5" fill="var(--bg2)" stroke="var(--blue)" stroke-width="2.5"/>';
    out+='<text x="'+p.x+'" y="'+(p.y-14)+'" fill="var(--blue)" font-size="13" font-weight="700" text-anchor="middle">'+p.n+'个</text>';
    out+='<text x="'+p.x+'" y="'+(PT+ih+24)+'" fill="'+labelC+'" font-size="12" text-anchor="middle">第'+(i+1)+'轮</text>';
    out+='<text x="'+p.x+'" y="'+(PT+ih+42)+'" fill="'+labelC+'" font-size="10" text-anchor="middle">'+p.d+'天</text>';
  });
  out+='<line x1="'+masteredPt.x+'" y1="'+masteredPt.y+'" x2="'+masteredPt.x+'" y2="'+(PT+ih)+'" stroke="'+grid+'" stroke-width="1" stroke-dasharray="3 3"/>';
  out+='<circle cx="'+masteredPt.x+'" cy="'+masteredPt.y+'" r="6" fill="var(--bg2)" stroke="var(--green)" stroke-width="2.5"/>';
  out+='<text x="'+masteredPt.x+'" y="'+(masteredPt.y-16)+'" fill="var(--green)" font-size="13" font-weight="700" text-anchor="middle">'+masteredCount+'个 已掌握</text>';
  out+='<text x="'+masteredPt.x+'" y="'+(PT+ih+24)+'" fill="var(--green)" font-size="12" font-weight="700" text-anchor="middle">已掌握</text>';
  out+='<text x="'+masteredPt.x+'" y="'+(PT+ih+42)+'" fill="'+labelC+'" font-size="10" text-anchor="middle">&gt;6轮</text>';
  out+='<text x="'+(PL+iw/2)+'" y="'+(H-2)+'" fill="'+labelC+'" font-size="12" text-anchor="middle">复习轮次（间隔天数）</text>';
  svg.innerHTML=out;
}


function filteredItems(){
  const kw=document.getElementById('fKeyword').value.trim().toLowerCase();
  const sub=document.getElementById('fSubject').value;
  const st=document.getElementById('fStatus').value;
  const rev=parseInt(document.getElementById('fReviews').value)||0;
  const t=today();
  const list=DB.items.filter(i=>{
    if(kw&&!i.id.toLowerCase().includes(kw))return false;
    if(sub&&i.subject!==sub)return false;
    if(st==='learning'&&i.status!=='learning')return false;
    if(st==='mastered'&&i.status!=='mastered')return false;
    if(st==='due'&&!(i.status==='learning'&&i.dueDate<=t))return false;
    if(rev&&(i.reviews||[]).length<rev)return false;
    return true;
  });
  return list.slice().sort((a,b)=>(b.createdAt||b.firstLearned||'').localeCompare(a.createdAt||a.firstLearned||'')||(b.id||'').localeCompare(a.id||''));
}
function clearFilters(){
  document.getElementById('fKeyword').value='';
  document.getElementById('fSubject').value='';
  document.getElementById('fStatus').value='';
  document.getElementById('fReviews').value='0';
  page=1;renderAll();
}
function fillSubjectFilter(){
  const subs=[...new Set(DB.items.map(i=>i.subject))];
  const sel=document.getElementById('fSubject');
  sel.innerHTML='<option value="">全部科目</option>'+subs.map(s=>'<option value="'+esc(s)+'">'+esc(s)+'</option>').join('');
}
function renderAll(){
  const items=filteredItems();
  const total=items.length;
  const tp=Math.max(1,Math.ceil(total/pageSize));
  if(page>tp)page=tp;
  const slice=items.slice((page-1)*pageSize,page*pageSize);
  const t=today();
  const body=document.getElementById('allBody');
  body.innerHTML=slice.length?slice.map(i=>{
    const qCount=QS.filter(q=>q.itemId===i.id).length;
    const addedAt=fmtTs(i.createdAt||i.firstLearned);
    const due=i.status==='learning'&&i.dueDate<=t;
    const tag=i.status==='mastered'?'<span class="tag mastered">已掌握</span>':due?'<span class="tag due">今日到期</span>':'<span class="tag learning">学习中</span>';
    const action=i.status==='mastered'
      ? '<button class="btn ghost" onclick="resetItem(\''+i.id+'\')">重置</button>'
      : '<button class="btn master" onclick="markMastered(\''+i.id+'\')">已掌握</button><button class="btn ghost" onclick="resetItem(\''+i.id+'\')">重置</button>';
    return '<tr><td style="color:var(--muted2);font-size:12px;white-space:nowrap">'+esc(addedAt)+'</td><td style="text-align:left;font-weight:600"><a href="javascript:void(0)" onclick="openNote(\''+i.id+'\')" title="查看错题 Markdown" style="color:inherit;text-decoration:none;border-bottom:1px dashed var(--muted2)">'+esc(i.id)+'</a></td><td>'+esc(i.subject)+'</td><td>'+tag+'</td><td>'+qCount+' 题</td><td>第 '+i.round+' 轮</td><td>'+(i.status==='mastered'?'—':i.dueDate)+'</td><td>'+(i.reviews||[]).length+' 次</td><td>'+action+'</td></tr>';
  }).join(''):'<tr><td colspan="9" class="empty">没有符合条件的数据</td></tr>';
  renderPager(total,tp);
}
function renderPager(total,tp){
  const pg=document.getElementById('pager');
  let btns='';
  const first=Math.max(1,Math.min(page-3,tp-6));
  for(let n=first;n<=Math.min(tp,first+6);n++){
    btns+='<button class="'+(n===page?'active':'')+'" onclick="gotoPage('+n+')">'+n+'</button>';
  }
  pg.innerHTML='<span class="info">共 '+total+' 条 · 每页 '+pageSize+' 条</span>'+
    '<button '+(page<=1?'disabled':'')+' onclick="gotoPage('+(page-1)+')">← 上一页</button>'+btns+
    '<button '+(page>=tp?'disabled':'')+' onclick="gotoPage('+(page+1)+')">下一页 →</button>'+
    '<select onchange="pageSize=parseInt(this.value);page=1;renderAll()">'+
    [10,20,30,50,100].map(v=>'<option value="'+v+'"'+(v===pageSize?' selected':'')+'>'+v+' 条/页</option>').join('')+'</select>'+
    '<span>跳转</span><input type="number" min="1" max="'+tp+'" value="'+page+'" onchange="gotoPage(parseInt(this.value))"><span class="info">/ '+tp+' 页</span>';
}
function gotoPage(n){
  const tp=Math.max(1,Math.ceil(filteredItems().length/pageSize));
  page=Math.min(Math.max(1,n),tp);renderAll();
}

async function markMastered(id){
  const r=await fetch('/api/master/'+encodeURIComponent(id),{method:'POST'});
  if(!r.ok){alert('标记已掌握失败：HTTP '+r.status);return}
  await refreshAfterItemChange();
}
async function resetItem(id){
  const r=await fetch('/api/reset/'+encodeURIComponent(id),{method:'POST'});
  if(!r.ok){alert('重置失败：HTTP '+r.status);return}
  await refreshAfterItemChange();
}
async function refreshAfterItemChange(){
  const r=await fetch('/api/db',{cache:'no-store'});DB=await r.json();
  renderStats();renderCurve();renderTrend();renderAll();renderDueBar();
}


let progressDirty=false;
function saveProgress(){
  try{
    if(!queue.length)return;
    const payload={roundId,forceMode,qi,results,ids:queue.map(q=>q.id),day:today()};
    fetch('/api/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}).catch(e=>console.warn('save progress failed',e));
  }catch(e){console.warn('save progress failed',e)}
}
let progressTimer=null;
function scheduleProgressSave(){
  clearTimeout(progressTimer);
  progressTimer=setTimeout(saveProgress,300);
}
function clearProgress(){
  fetch('/api/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({forceMode})}).catch(e=>console.warn('clear progress failed',e));
}
async function loadProgress(){
  try{
    const r=await fetch('/api/progress?force='+(forceMode?1:0),{cache:'no-store'});
    if(!r.ok)return null;
    const p=await r.json();
    if(!p||!Array.isArray(p.ids)||!p.ids.length)return null;
    return p;
  }catch(e){return null}
}
async function resumeQuiz(){
  const p=await loadProgress();
  if(!p)return false;
  forceMode=!!forceMode;
  const roundStartMs=Number(String(p.roundId||'').replace('eb-',''));
  const roundStartLocal=Number.isFinite(roundStartMs)&&roundStartMs>0
    ? new Date(roundStartMs+8*3600*1000).toISOString().replace('Z','+08:00').slice(0,19)
    : null;
  // 按当前模式重建队列：复习=今日到期知识点的全部题目；巩固=全部非掌握知识点的全部题目
  const roundDate=today();
  const eligible=forceMode
    ? DB.items.filter(i=>i.status!=='mastered')
    : DB.items.filter(i=>{
        if(i.status==='mastered')return false;
        if(i.dueDate&&i.dueDate<=roundDate)return true;
        return roundStartLocal&&(i.createdAt||'')>=roundStartLocal;
      });
  const prevOrder=p.ids.slice();
  const prevSet=new Set(p.ids);
  const byId=new Map(QS.map(q=>[q.id,q]));
  // 队列严格按 eligible 知识点重建：复习=今日到期知识点的全部题；巩固=全部非掌握知识点的全部题
  const eligibleIds=new Set(eligible.map(i=>i.id));
  const inRound=prevOrder.map(id=>byId.get(id)).filter(q=>q&&eligibleIds.has(q.itemId));
  const fresh=[];
  eligible.forEach(it=>{
    if(!prevOrder.some(id=>{const q=byId.get(id);return q&&q.itemId===it.id})){
      QS.filter(q=>q.itemId===it.id).forEach(q=>fresh.push(q));
    }
  });
  fresh.sort(()=>Math.random()-.5);
  const q2=[...inRound,...fresh];
  if(!q2.length){clearProgress();return false}
  queue=q2;
  const savedIds=new Set(p.ids);
  qi=0;
  const answered=p.answerResults||[];
  results=new Array(queue.length);
  answered.forEach(a=>{
    const idx=queue.findIndex(q=>q.id===a.id);
    if(idx>=0&&a.realSelected)results[idx]={selected:displayKeyForReal(queue[idx],a.realSelected)||a.selected,correct:!!a.correct,realSelected:a.realSelected};
    else if(idx>=0&&!a.realSelected){const q=queue[idx];const dk=displayKeyForReal(q,a.selected);if(dk)results[idx]={selected:dk,correct:!!a.correct,realSelected:a.selected}}
  });
  // 跳到第一个未作答的题
  while(qi<queue.length&&results[qi])qi++;
  roundId=p.roundId||('eb-'+Date.now());
  document.getElementById('mainView').style.display='none';
  document.getElementById('quizView').style.display='';
  document.getElementById('quizView').classList.add('main-with-side');
  fitQuizView();
  renderQ();renderSide();
  return true;
}
async function startQuiz(force){
  forceMode=!!force;
  const restored=await resumeQuiz();
  if(restored)return;
  const items=forceMode
    ? DB.items.filter(i=>i.status!=='mastered')
    : dueItems();
  if(!items.length){renderDueBar();return;}
  roundId='eb-'+Date.now();
  queue=[];qi=0;results=[];
  results=new Array();
  items.forEach(it=>{
    const pool=QS.filter(q=>q.itemId===it.id);
    if(!pool.length)return;
    const shuffled=pool.slice().sort(()=>Math.random()-.5);
    shuffled.forEach(q=>queue.push(q));
  });
  if(!queue.length){document.getElementById('quizDesc').textContent='题库为空，暂无可用练习。';return;}
  document.getElementById('mainView').style.display='none';
  document.getElementById('quizView').style.display='';
  document.getElementById('quizView').classList.add('main-with-side');
  fitQuizView();
  renderQ();
  renderSide();
  saveProgress();
}
function exitQuiz(){
  if(document.getElementById('quizView').style.display!=='none')saveProgress();
  document.getElementById('quizView').style.display='none';
  document.getElementById('mainView').style.display='';
  const log=document.getElementById('quizLog');if(log)log.textContent='';
}
function renderQ(){
  if(qi>=queue.length){finishRound();return;}
  const q=queue[qi];
  const card=document.getElementById('quizCard');
  const order=optionDisplay(q);
  card.innerHTML='<div class="meta">第 '+(qi+1)+' / '+queue.length+' 题 · '+esc(q.subject)+' · '+esc(q.topic)+' · 单选</div>'+
    '<div class="q">'+renderQuestion(q.question)+'</div>'+
    '<div id="opts">'+order.map((real,i)=>{const dk=String.fromCharCode(65+i);return '<div class="opt" data-k="'+dk+'" onclick="choose(\''+dk+'\')"><span class="badge">'+dk+'</span>'+renderQuestion(q.options[real])+'</div>'}).join('')+'</div>'+
    '<div class="nav-bar" id="navWrap"></div>'+
    '<div class="analysis" id="ana"></div>';
  renderNavBar();
  renderSide();
  scrollQuestionToTop();
  if(window.renderMathInElement)renderMathInElement(card,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false});
  const r0=results[qi];
  if(r0)paintAnswer(q,r0.realSelected?displayKeyForReal(q,r0.realSelected):r0.selected,r0.correct);
}
function shuffleKeys(q){
  const keys=Object.keys(q.options||{});
  for(let i=keys.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[keys[i],keys[j]]=[keys[j],keys[i]]}
  return keys;
}
function optionDisplay(q){
  if(!q.__optionOrder)q.__optionOrder=shuffleKeys(q);
  return q.__optionOrder;
}
function realKeyForDisplay(q,displayKey){
  const index=String(displayKey||'').toUpperCase().charCodeAt(0)-65;
  return index>=0&&index<optionDisplay(q).length?optionDisplay(q)[index]:null;
}
function displayKeyForReal(q,realKey){
  const index=optionDisplay(q).indexOf(realKey);
  return index>=0?String.fromCharCode(65+index):null;
}
const FENCE='```';
function toMath(tex){
  return tex
    .replace(/log_\{?2\}?/g,'\\log_{2}')
    .replace(/log_\{?(\d+)\}?/g,'\\log_{$1}')
    .replace(/sqrt/g,'\\sqrt')
    .replace(/\^\{?\(1\/2\)\}?/g,'^{1/2}')
    .replace(/\^\{?\(1\/3\)\}?/g,'^{1/3}')
    .replace(/\^\{?\(2\/3\)\}?/g,'^{2/3}')
    .replace(/\^\{?\(3\/2\)\}?/g,'^{3/2}')
    .replace(/n\/2/g,'\\\\frac{n}{2}')
    .replace(/²/g,'^2').replace(/³/g,'^3').replace(/⁴/g,'^4');
}
function katexO(inner){
  try{
    return katex.renderToString('O(' + toMath(inner) + ')',{throwOnError:false,output:'html'});
  }catch(e){
    return 'O(' + inner + ')';
  }
}
function renderQuestion(text){
  const parts=String(text).split(FENCE);
  let out='';
  parts.forEach((part,i)=>{
    // 只在代码块内把字面量 \n 转成换行；正文保留 LaTeX 的 \n（如 \neq、\ln）不被破坏
    const seg0=i%2===1?part.replace(/\\n/g,'\n'):part;
    if(i%2===0){
      let seg=esc(seg0).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
      seg=seg.replace(/O\(([^)<]+)\)/g,function(m,inner){return katexO(inner);});
      out+=seg;
    }
    else{
      const code=seg0.replace(/^\n/,'').replace(/\n$/,'').replace(/^\s*c\n/,'');
      out+='<pre><code>'+esc(code)+'</code></pre>';
    }
  });
  return out;
}
function analysisHtml(q){
  const kb=KB[q.itemId]||{};
  const rootCause=(kb.rootCauses||{})[q.topic]||'暂无针对此题的根因分析。';
  let html='<div class="analysis-block"><h4>🔍 解析</h4><p>'+renderQuestion(q.analysis)+'</p></div>';
  html+='<div class="analysis-block"><h4>⚠️ 根因分析</h4><p>'+renderQuestion(rootCause)+'</p></div>';
  if(kb.knowledge)html+='<div class="analysis-block"><h4>📚 完整知识点梳理</h4><p>'+renderQuestion(kb.knowledge)+'</p></div>';
  if(kb.mnemonic)html+='<div class="analysis-mnemonic">🧠 记忆口诀：'+renderQuestion(kb.mnemonic)+'</div>';
  if(kb.keyPoints&&kb.keyPoints.length)html+='<div class="analysis-block analysis-kp"><h4>🔑 关键点</h4><ul>'+kb.keyPoints.map(p=>'<li>'+renderQuestion(p)+'</li>').join('')+'</ul></div>';
  return html;
}
function paintAnswer(q,selected,correct){
  const opts=document.querySelectorAll('#opts .opt');
  opts.forEach(o=>{o.classList.add("disabled");o.onclick=null});
  const picked=document.querySelector('#opts .opt[data-k="'+selected+'"]');
  const ansDk=displayKeyForReal(q,q.answer);
  const ansEl=ansDk?document.querySelector('#opts .opt[data-k="'+ansDk+'"]'):null;
  if(ansEl)ansEl.classList.add('correct');
  if(!correct&&picked)picked.classList.add('wrong');
  const ana=document.getElementById('ana');
  ana.innerHTML=analysisHtml(q);
  ana.style.display='block';
  if(window.renderMathInElement){renderMathInElement(ana,{delimiters:[{left:'$',right:'$',display:false}],throwOnError:false});}
}
function judgeAnswer(k,post){
  const q=queue[qi];
  const realSelected=realKeyForDisplay(q,k);
  const ok=realSelected===q.answer;
  if(post)fetch('/api/answer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({roundId:roundId,itemId:q.itemId,id:q.id,topic:q.topic,selected:k,answer:q.answer,selectedText:realSelected?q.options[realSelected]:null,answerText:q.options[q.answer]||null,correct:ok,at:nowEast8Iso()})});
  results[qi]={selected:k,correct:ok,realSelected:realSelected};
  paintAnswer(q,k,ok);
  renderSide();renderNavBar();
  scheduleProgressSave();
  if(window.renderMathInElement)renderMathInElement(document.getElementById('quizCard'),{delimiters:[{left:'$',right:'$',display:false}],throwOnError:false});
  // 答对：短暂停留展示反馈后自动进入下一题；答错：停留在当前题供复盘
  if(ok&&qi<queue.length-1){
    const answeredQi=qi;
    window.setTimeout(function(){
      if(qi===answeredQi&&results[answeredQi]&&results[answeredQi].correct)nextQ();
    },AUTO_NEXT_DELAY_MS);
  }
}
function choose(k){judgeAnswer(k,true)}

function renderNavBar(){
  const nw=document.getElementById('navWrap');
  if(!nw)return;
  nw.innerHTML=
    '<button class="btn btn-prev" onclick="prevQ()"'+(qi===0?' disabled':'')+'>← 上一题</button>'+
    '<button class="btn btn-next2" onclick="nextQ()"'+(qi===queue.length-1?' disabled':'')+'>'+(qi===queue.length-1?'完成本轮':'下一题 →')+'</button>';
}
function nextQ(){if(qi<queue.length-1){qi++;renderQ();scheduleProgressSave()}else{finishRound()}}
function prevQ(){if(qi>0){qi--;renderQ();scheduleProgressSave()}}
function renderSide(){
  const el=document.getElementById('sideList');
  el.innerHTML=queue.map((q,i)=>{
    const r=results[i];
    const cls=r?(r.correct?'correct':'wrong'):'';
    return '<div class="side-cell'+(i===qi?' active':'')+' '+cls+'" onclick="jumpTo('+i+')">'+(i+1)+'</div>';
  }).join('');
  scrollSideToCurrent();
}
// 把当前题号单元格滚动到右侧面板顶部（只滚动面板自身的滚动区，不影响左侧题目）
function scrollSideToCurrent(){
  const box=document.getElementById('sideScroll');
  const el=document.getElementById('sideList');
  if(!box||!el)return;
  const cell=el.querySelector('.side-cell.active');
  if(!cell)return;
  const boxRect=box.getBoundingClientRect();
  const cellRect=cell.getBoundingClientRect();
  // 用可视矩形差值计算目标位置，避免依赖 offsetParent
  let target=box.scrollTop+(cellRect.top-boxRect.top);
  const maxTop=Math.max(0,box.scrollHeight-box.clientHeight);
  target=Math.max(0,Math.min(target,maxTop));
  if(Math.abs(box.scrollTop-target)>1){
    if(typeof box.scrollTo==='function')box.scrollTo({top:target,behavior:'auto'});
    else box.scrollTop=target;
  }
}
// 切换题目时左侧题目区滚回顶部，保证新题从最上方开始显示
function scrollQuestionToTop(){
  const wrap=document.querySelector('#quizView .wrap');
  if(wrap&&wrap.scrollTop>0)wrap.scrollTop=0;
}
// 按顶栏实际高度自适应复习视图高度（顶栏高度会随内容换行变化）
function fitQuizView(){
  const qv=document.getElementById('quizView');
  const top=document.querySelector('.topbar');
  if(!qv||!top)return;
  const h=Math.max(240,window.innerHeight-top.getBoundingClientRect().height);
  qv.style.height=h+'px';
  // 题号网格底部补足一个可视高度，保证任意题号（含最后一题）都能滚动到面板顶部
  const box=document.getElementById('sideScroll');
  if(box)box.style.paddingBottom=box.clientHeight+'px';
}
window.addEventListener('resize',fitQuizView);
function jumpTo(i){qi=i;renderQ();scheduleProgressSave()}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){const n=document.getElementById('noteModal');if(n&&n.classList.contains('open')){closeNote();return}const m=document.getElementById('drillModal');if(m&&m.classList.contains('open')){closeDrill();return}}
  if(document.getElementById('quizView').style.display==='none')return;
  if(e.key==='ArrowRight'&&qi<queue.length-1){e.preventDefault();nextQ()}
  if(e.key==='ArrowLeft'&&qi>0){e.preventDefault();prevQ()}
  const q=queue[qi];
  if(q&&!results[qi]&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    const k=String(e.key).trim().toUpperCase();
    if(k.length===1&&realKeyForDisplay(q,k)){e.preventDefault();judgeAnswer(k,true);return}
  }
  if(e.key===' '){const ana=document.getElementById('ana');if(ana&&ana.style.display==='block'){e.preventDefault();nextQ()}}
});
async function finishRound(){
  const r=await fetch('/api/finish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({roundId:roundId,date:today()})});
  const res=await r.json();
  clearProgress();
  const dbR=await fetch('/api/db',{cache:'no-store'});DB=await dbR.json();
  renderStats();renderAll();renderDueBar();
  document.getElementById('quizCard').innerHTML='<div style="text-align:center;padding:36px 0">'+
    '<div style="font-size:44px">'+(res.wrongCount?'💪':'🎉')+'</div>'+
    '<h2 style="margin:12px 0">本轮完成</h2>'+
    '<p style="color:var(--muted);font-size:14px">'+(res.wrongCount?res.wrongCount+' 个知识点答错，已重置到第 1 轮（明天到期）':'全部正确！记忆周期已推进到下一轮')+'</p></div>';
  const log=document.getElementById('quizLog');if(log)log.textContent='';
}

function toggleCurve(){
  const sec=document.getElementById('curveSection');
  sec.classList.toggle('collapsed');
  if(!sec.classList.contains('collapsed'))renderCurve();
}
function setTrendMode(mode){
  trendMode=mode;
  useCustom=false;
  document.getElementById('trendDayBtn').classList.toggle('active',mode==='day');
  document.getElementById('trendWeekBtn').classList.toggle('active',mode==='week');
  document.getElementById('trendMonthBtn').classList.toggle('active',mode==='month');
  renderTrend();
}
function weekStart(dateStr){
  const d=new Date(dateStr+"T00:00:00Z");
  const day=d.getUTCDay();
  const diff=(day===0?6:day-1);
  d.setUTCDate(d.getUTCDate()-diff);
  return d.toISOString().slice(0,10);
}
function todayStr(){return today()}
function clampTrendEnd(v){return v&&v>todayStr()?todayStr():v}
function toggleTrendRangePanel(){
  const panel=document.getElementById('trendRangePanel');
  const willOpen=!panel.classList.contains('open');
  panel.classList.toggle('open',willOpen);
  if(willOpen){
    calStart=trendStart||'';calEnd=trendEnd||'';
    const d=new Date((trendEnd||todayStr())+"T00:00:00Z");
    calYear=d.getUTCFullYear();calMonth=d.getUTCMonth();
    renderTrendCalendar();
  }
}
function shiftTrendMonth(delta){
  const cur=new Date(Date.UTC(calYear,calMonth,1));
  cur.setUTCMonth(cur.getUTCMonth()+delta);
  calYear=cur.getUTCFullYear();calMonth=cur.getUTCMonth();
  renderTrendCalendar();
}
function renderTrendCalendar(){
  const grid=document.getElementById('trendCalendar');
  const title=document.getElementById('trendCalMonth');
  const sel=document.getElementById('trendCalSel');
  const max=todayStr();
  title.textContent=calYear+"年"+(calMonth+1)+"月";
  sel.textContent=calStart?(calStart+(calEnd?" ~ "+calEnd:" ~ 请选择结束")):"请选择起始日期";
  const first=new Date(Date.UTC(calYear,calMonth,1));
  const lead=(first.getUTCDay()===0?6:first.getUTCDay()-1);
  const days=new Date(Date.UTC(calYear,calMonth+1,0)).getUTCDate();
  let html="";
  for(let i=0;i<lead;i++)html+='<div class="cal-day empty"></div>';
  for(let d=1;d<=days;d++){
    const ds=calYear+"-"+pad2(calMonth+1)+"-"+pad2(d);
    const disabled=ds>max;
    const cls=["cal-day"];
    if(disabled)cls.push("disabled");
    if(ds===calStart)cls.push("start");
    if(ds===calEnd)cls.push("end");
    if(calStart&&calEnd&&ds>calStart&&ds<calEnd)cls.push("in-range");
    html+='<div class="'+cls.join(" ")+'" data-date="'+ds+'">'+d+'</div>';
  }
  grid.innerHTML=html;
  grid.onclick=function(ev){
    const cell=ev.target.closest('.cal-day[data-date]');
    if(!cell||cell.classList.contains("disabled")||cell.classList.contains("empty"))return;
    pickTrendDate(cell.getAttribute("data-date"));
  };
}
function pickTrendDate(ds){
  if(ds>todayStr())return;
  if(!calStart||calEnd){calStart=ds;calEnd=''}
  else if(ds<calStart){calEnd=calStart;calStart=ds}
  else{calEnd=ds}
  renderTrendCalendar();
}
function applyTrendRange(){
  const max=todayStr();
  if(!calStart||!calEnd){alert('请在日历中依次点选起始和结束日期');return}
  let a=calStart,b=calEnd;
  if(a>b){const t=a;a=b;b=t}
  if(b>max)b=max;
  trendStart=a;trendEnd=b;useCustom=true;
  document.getElementById('trendRangeText').textContent=a+' ~ '+b;
  document.getElementById('trendRangePanel').classList.remove('open');
  renderTrend();
}
function onTrendRangeChange(){}
function clearTrendRange(){
  trendStart='';trendEnd='';useCustom=false;calStart='';calEnd='';
  document.getElementById('trendRangeText').textContent='';
  document.getElementById('trendRangePanel').classList.remove('open');
  renderTrend();
}
function pad2(n){return String(n).padStart(2,"0")}
function east8TodayStr(){const d=new Date(Date.now()+8*3600*1000);return d.toISOString().slice(0,10)}
function trendBuckets(){
  const perDay={};
  (DB.answers||[]).forEach(a=>{const d=String(a.at||'').slice(0,10);if(!d)return;perDay[d]=(perDay[d]||0)+1});
  // 历史日汇总只补缺失日期；若已有逐题明细则不覆盖，避免重复计数。
  Object.keys(TREND_HISTORY_TOTALS).forEach(d=>{perDay[d]=Math.max(perDay[d]||0,TREND_HISTORY_TOTALS[d])});
  const addDay={};
  const qAddDay={};
  DB.items.forEach(i=>{
    const d=String(i.createdAt||i.firstLearned||'').slice(0,10);
    if(!d)return;
    addDay[d]=(addDay[d]||0)+1;
    qAddDay[d]=(qAddDay[d]||0)+QS.filter(q=>q.itemId===i.id).length;
  });
  const keys=[];
  if(useCustom&&trendStart&&trendEnd){
    const cur=new Date(trendStart+"T00:00:00Z"),last=new Date(trendEnd+"T00:00:00Z");
    const seen=new Set();
    while(cur<=last){
      const ds=cur.toISOString().slice(0,10);
      const k=ds;
      if(!seen.has(k)){seen.add(k);keys.push(k)}
      cur.setUTCDate(cur.getUTCDate()+1);
    }
  } else if(trendMode==='month'){
    const todayStr=east8TodayStr();
    let [y,m]=todayStr.slice(0,7).split("-").map(Number);
    for(let i=5;i>=0;i--){let mm=m-i,yy=y;while(mm<=0){mm+=12;yy--}keys.push(yy+"-"+pad2(mm))}
  } else if(trendMode==='week'){
    const ws=weekStart(east8TodayStr());
    const end=new Date(ws+"T00:00:00Z");
    for(let i=2;i>=0;i--){const d=new Date(end);d.setUTCDate(d.getUTCDate()-i*7);keys.push(d.toISOString().slice(0,10))}
  } else {
    const end=new Date(east8TodayStr()+"T00:00:00Z");
    for(let i=6;i>=0;i--){const d=new Date(end);d.setUTCDate(d.getUTCDate()-i);keys.push(d.toISOString().slice(0,10))}
  }
  const keyOf=d=>useCustom?d:(trendMode==='month'?d.slice(0,7):(trendMode==='week'?weekStart(d):d));
  const sums={};
  const bump=(d,f)=>{const k=keyOf(d);const b=sums[k]||(sums[k]={ans:0,kp:0,q:0});b[f]+=1};
  Object.keys(perDay).forEach(d=>{for(let i=0;i<perDay[d];i++)bump(d,"ans")});
  Object.keys(addDay).forEach(d=>{for(let i=0;i<addDay[d];i++)bump(d,"kp")});
  Object.keys(qAddDay).forEach(d=>{for(let i=0;i<qAddDay[d];i++)bump(d,"q")});
  return keys.map(k=>({key:k,ans:sums[k]?sums[k].ans:0,kp:sums[k]?sums[k].kp:0,q:sums[k]?sums[k].q:0}));
}
function clampY(y,pt,pb){return Math.max(pt,Math.min(pb,y))}
function smoothPath(pts){
  if(!pts||pts.length<2)return "";
  let d="M "+pts[0].x+" "+pts[0].y;
  for(let i=0;i<pts.length-1;i++){
    const p0=pts[i>0?i-1:i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;
    const c1x=p1.x+(p2.x-p0.x)/6,c1y=p1.y+(p2.y-p0.y)/6;
    const c2x=p2.x-(p3.x-p1.x)/6,c2y=p2.y-(p3.y-p1.y)/6;
    d+=" C "+c1x+" "+c1y+", "+c2x+" "+c2y+", "+p2.x+" "+p2.y;
  }
  return d;
}
function renderTrend(){
  const svg=document.getElementById("trendSvg");
  if(!svg)return;
  const data=trendBuckets();
  const W=960,H=330,PL=58,PR=40,PT=36,PB=56;
  const iw=W-PL-PR,ih=H-PT-PB;
  const dark=document.documentElement.dataset.theme==="dark";
  const grid=dark?"rgba(148,163,184,.15)":"rgba(71,85,105,.14)";
  const labelC=dark?"#94a3b8":"#64748b";
  const axisC=dark?"#475569":"#cbd5e1";
  if(!data.length){svg.innerHTML='<text x="'+(W/2)+'" y="'+(H/2)+'" fill="'+labelC+'" font-size="14" text-anchor="middle">暂无数据</text>';return}
  const COLORS={ans:"#2563eb",kp:"#16a34a",q:"#f59e0b"};
  const maxV=Math.max(4,...data.map(d=>Math.max(d.ans,d.kp,d.q)));
  const step=Math.pow(10,Math.floor(Math.log10(maxV)));
  const niceMax=Math.max(step,Math.ceil(maxV/step)*step);
  const xOf=i=>PL+(data.length===1?iw/2:i*(iw/(data.length-1)));
  const yOf=v=>PT+ih-(v/niceMax)*ih;
  let out='<defs>';
  out+='<linearGradient id="ansGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(37,99,235,.26)"/><stop offset="1" stop-color="rgba(37,99,235,0)"/></linearGradient>';
  out+='<filter id="trendShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="'+(dark?"#0b1220":"#334155")+'" flood-opacity="'+(dark?0.35:0.2)+'"/></filter>';
  out+='</defs>';
  for(let g=0;g<=4;g++){
    const v=niceMax*g/4,y=yOf(v);
    out+='<line x1="'+PL+'" y1="'+y+'" x2="'+(PL+iw)+'" y2="'+y+'" stroke="'+grid+'" stroke-width="1"/>';
    out+='<text x="'+(PL-12)+'" y="'+(y+4)+'" fill="'+labelC+'" font-size="11" text-anchor="end">'+(Math.round(v*10)/10)+'</text>';
  }
  const pts={ans:[],kp:[],q:[]};
  ["ans","kp","q"].forEach(s=>{pts[s]=data.map((d,i)=>({x:xOf(i),y:clampY(yOf(d[s]),PT,PT+ih),v:d[s]}))});
  const areaOf=p=>smoothPath(p)+' L '+p[p.length-1].x+' '+(PT+ih)+' L '+p[0].x+' '+(PT+ih)+' Z';
  out+='<path d="'+areaOf(pts.ans)+'" fill="url(#ansGrad)" stroke="none"/>';
  ["kp","q","ans"].forEach(s=>{out+='<path d="'+smoothPath(pts[s])+'" fill="none" stroke="'+COLORS[s]+'" stroke-width="2.4" stroke-linecap="round" filter="url(#trendShadow)"/>'});
  const n=data.length;
  const labelEvery=n<=12?1:(n<=24?2:(n<=40?3:Math.ceil(n/14)));
  const crowded=n>12;
  const fontSize=crowded?9:11.5;
  const labelAngle=crowded?-35:0;
  const labelY=PT+ih+(crowded?30:24);
  const labelAnchor=crowded?"end":"middle";
  data.forEach((d,i)=>{
    const x=xOf(i);
    const lab=useCustom?d.key.slice(5).replace("-","/"):(trendMode==="month"?(d.key.slice(0,4)+"年"+Number(d.key.slice(5))+"月"):(trendMode==="week"?(Number(d.key.slice(5,7))+"/"+Number(d.key.slice(8,10))+"周"):d.key.slice(5).replace("-","/")));
    if(i%labelEvery===0||i===n-1){
      const tf=labelAngle?' transform="rotate('+labelAngle+','+x+','+labelY+')"':'';
      out+='<text x="'+x+'" y="'+labelY+'" fill="'+labelC+'" font-size="'+fontSize+'" text-anchor="'+labelAnchor+'"'+tf+'>'+lab+'</text>';
    }
    const entries=[{s:"ans",y:pts.ans[i].y,v:d.ans},{s:"kp",y:pts.kp[i].y,v:d.kp},{s:"q",y:pts.q[i].y,v:d.q}];
    entries.forEach(e=>{out+='<circle cx="'+x+'" cy="'+e.y+'" r="4" fill="var(--bg2)" stroke="'+COLORS[e.s]+'" stroke-width="2.2"/>'});
    const order=[0,1,2].map(i=>({i,y:entries[i].y})).sort((a,b)=>b.y-a.y);
    const placed=[];
    order.forEach(o=>{const e=entries[o.i];let ly=e.y-12;while(placed.some(p=>Math.abs(p-ly)<13))ly-=14;placed.push(ly);out+='<text x="'+x+'" y="'+ly+'" fill="'+COLORS[e.s]+'" font-size="11" font-weight="700" text-anchor="middle">'+e.v+'</text>'});
  });
  out+='<line x1="'+PL+'" y1="'+(PT+ih)+'" x2="'+(PL+iw)+'" y2="'+(PT+ih)+'" stroke="'+axisC+'" stroke-width="1"/>';
  const rangeLabel=useCustom&&trendStart&&trendEnd?(trendStart+" ~ "+trendEnd):(trendMode==="month"?"近 6 个月":(trendMode==="week"?"近 3 周":"近 7 天"));
  out+='<text x="'+(PL+iw)+'" y="'+(PT+ih+46)+'" fill="'+labelC+'" font-size="11" text-anchor="end">'+rangeLabel+" · "+(useCustom?"按日汇总":(trendMode==="month"?"按月汇总":(trendMode==="week"?"按周汇总":"按日汇总")))+'</text>';
  ["ans","kp","q"].forEach((s,si)=>{
    const d=smoothPath(pts[s]);
    for(let k=0;k<7;k++){
      out+='<circle class="trend-runner" r="2.6" fill="'+COLORS[s]+'" opacity="0.8"><animateMotion dur="3.6s" begin="'+(si*0.3+k*(3.6/7).toFixed(3))+'s" repeatCount="indefinite" path="'+d+'"/></circle>';
    }
  });
  svg.innerHTML=out;
}
init();document.getElementById('startBtn').onclick=()=>startQuiz(false);document.getElementById('forceBtn').onclick=()=>startQuiz(true);
