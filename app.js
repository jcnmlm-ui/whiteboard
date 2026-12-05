(function(){
"use strict";
/* =====================================================================
   隨手板 — 白板式隨手記錄
   資料：items（便條 note / 群組 group）、rels（關聯）
   後端：Supabase（登入 + 即時同步）；未設定時為「試用模式」，存在本機瀏覽器
   ===================================================================== */
const $=s=>document.querySelector(s);
const CFG=window.SH_CONFIG||{};
const T={items:'sh_items',rels:'sh_relations',bucket:'sh-files'};
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const addDays=(d,n)=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+n);return x};
const WK='日一二三四五六';
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const uuid=()=>(crypto&&crypto.randomUUID)?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});
function h(t,a,...k){const e=document.createElement(t);for(const x in (a||{})){const v=a[x];
  if(x==='class')e.className=v;else if(x==='text')e.textContent=v;else if(x.slice(0,2)==='on')e.addEventListener(x.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(x,v)}
  k.flat().forEach(c=>{if(c!=null&&c!==false)e.append(c)});return e}
const A=(el,...k)=>{k.flat().forEach(c=>{if(c!=null&&c!==false)el.append(c)});return el};
const LS={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}},del(k){try{localStorage.removeItem(k)}catch(e){}}};

/* ---------- 日期解析與倒數 ---------- */
function parseQuick(src){
  let s=src, now=new Date(), base=new Date(now.getFullYear(),now.getMonth(),now.getDate()), date=null, m;
  if(m=s.match(/(\d{1,3})\s*(天|日|週|周)後/)){
    date=addDays(base,(+m[1])*(/[週周]/.test(m[2])?7:1)); s=s.replace(m[0],' ');
  }else if(m=s.match(/(下+)?(?:週|周|星期|禮拜)([一二三四五六日天])/)){
    const wd=m[2]==='天'?0:WK.indexOf(m[2]); const dow=base.getDay();
    if(m[1]){ const mon=addDays(base,-((dow+6)%7)); date=addDays(mon,7*m[1].length+(wd+6)%7); }
    else date=addDays(base,(wd-dow+7)%7);
    s=s.replace(m[0],' ');
  }else if(m=s.match(/大後天|後天|明天|今天/)){
    date=addDays(base,{'大後天':3,'後天':2,'明天':1,'今天':0}[m[0]]); s=s.replace(m[0],' ');
  }else if(m=s.match(/(?:(\d{4})[\/\-年])?(\d{1,2})[\/月](\d{1,2})日?/)){
    const mo=+m[2], da=+m[3];
    if(mo>=1&&mo<=12&&da>=1&&da<=31){
      let y=m[1]?+m[1]:base.getFullYear(); let d=new Date(y,mo-1,da);
      if(d.getMonth()===mo-1){ if(!m[1]&&d<base) d=new Date(y+1,mo-1,da); date=d; s=s.replace(m[0],' '); }
    }
  }
  let time='';
  const tm=s.match(/(上午|早上|中午|下午|晚上)?\s*(\d{1,2})(?::(\d{2})|點半|點(?:(\d{1,2})分?)?)/);
  if(tm && (date||tm[1]||tm[0].indexOf(':')>=0)){
    let hh=+tm[2], mm=tm[3]!=null?+tm[3]:(tm[0].indexOf('半')>=0?30:(tm[4]!=null?+tm[4]:0)); const pre=tm[1];
    if((pre==='下午'||pre==='晚上')&&hh<12)hh+=12;
    if(pre==='中午'&&hh<11)hh+=12;
    if((pre==='上午'||pre==='早上')&&hh===12)hh=0;
    if(hh<24&&mm<60){
      time=pad(hh)+':'+pad(mm); s=s.replace(tm[0],' ');
      if(!date){ date=base; if(new Date(base.getFullYear(),base.getMonth(),base.getDate(),hh,mm)<=now) date=addDays(base,1); }
    }
  }
  if(!date) return {text:src.trim(),due:''};
  let text=s.replace(/\s+/g,' ').replace(/^[\s,，:：、\-]+|[\s,，:：、\-]+$/g,'');
  if(!text) text=src.trim();
  return {text,due:ymd(date)+(time?'T'+time:'')};
}
function fmtDue(c){
  const p=c.due.split('T'); const dt=new Date(p[0]+'T00:00');
  let s=(dt.getMonth()+1)+'/'+dt.getDate()+'（'+WK[dt.getDay()]+'）'; if(p[1]) s+=' '+p[1];
  if(dt.getFullYear()!==new Date().getFullYear()) s=dt.getFullYear()+'/'+s;
  if(c.start&&c.start!==p[0]){ const sd=new Date(c.start+'T00:00'); s=(sd.getMonth()+1)+'/'+sd.getDate()+' → '+s } return s;
}
function spanTxt(m){return m<60?m+' 分鐘':m<1440?Math.floor(m/60)+' 小時':m<10080?Math.floor(m/1440)+' 天':(m%10080<1440?Math.floor(m/10080)+' 週':Math.floor(m/1440)+' 天')}
function cd(c){
  if(!c.due) return null;
  if(c.done) return {text:'已完成',state:'done',urgent:false};
  const now=new Date(), p=c.due.split('T'), dd=new Date(p[0]+'T00:00');
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const diff=Math.round((dd-today)/864e5);
  if(p[1]){
    const t=new Date(p[0]+'T'+p[1]), ms=t-now;
    if(ms<0) return {text:'已逾時 '+spanTxt(Math.round(-ms/60000)),state:'over',urgent:true};
    const m=Math.ceil(ms/60000);
    if(m<60) return {text:m+' 分鐘後',state:'soon',urgent:true};
    if(m<1440) return {text:Math.floor(m/60)+' 小時 '+(m%60)+' 分後',state:'soon',urgent:diff===0};
    if(diff===1) return {text:'明天',state:'soon',urgent:false};
    return {text:'還有 '+diff+' 天',state:'',urgent:false};
  }
  if(diff<0) return {text:diff===-1?'昨天到期':'逾期 '+(-diff)+' 天',state:'over',urgent:true};
  if(diff===0) return {text:'今天',state:'soon',urgent:true};
  if(diff===1) return {text:'明天',state:'soon',urgent:false};
  return {text:'還有 '+diff+' 天',state:'',urgent:false};
}
function remindAt(c){
  if(!c.due||c.done||c.remind==null||c.remind<0) return null;
  const p=c.due.split('T'); const base=new Date(p[0]+'T'+(p[1]||'09:00'));
  return new Date(base.getTime()-c.remind*60000);
}

/* ---------- 網址 ---------- */
const URL_RE=/https?:\/\/[^\s<>"'）)」]+/g;
function normUrl(s){
  s=(s||'').trim(); if(!s) return '';
  if(!/^[a-z][a-z0-9+.-]*:/i.test(s)) s='https://'+s;
  try{const u=new URL(s); if(u.protocol!=='http:'&&u.protocol!=='https:') return ''; if(!u.hostname.includes('.')&&u.hostname!=='localhost') return ''; return u.href}catch(e){return ''}
}
function domainOf(u){try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return u}}
/* ---------- 網址縮圖：YouTube 直接取封面；其他網站用 Microlink 取 og:image（可在選單關閉） ---------- */
function ytId(u){ try{ const x=new URL(u), h=x.hostname.replace(/^(www|m)\./,''); let id='';
  if(h==='youtu.be') id=x.pathname.slice(1).split('/')[0]; else if(h==='youtube.com'||h==='music.youtube.com'){ if(x.pathname==='/watch') id=x.searchParams.get('v')||''; else { const m=/^\/(shorts|embed|live)\/([^/?]+)/.exec(x.pathname); if(m) id=m[2] } }
  return /^[\w-]{11}$/.test(id)?id:'' }catch(e){ return '' } }
let linkPv=LS.get('sh.lp')!=='0';
const metaC=(()=>{ try{return JSON.parse(LS.get('sh.meta'))||{}}catch(e){return{}} })(), metaBusy=new Set();
function saveMeta(){ const k=Object.keys(metaC); if(k.length>300) k.slice(0,k.length-300).forEach(x=>delete metaC[x]); LS.set('sh.meta',JSON.stringify(metaC)) }
function linkMeta(u){
  const y=ytId(u); if(y) return {img:'https://i.ytimg.com/vi/'+y+'/hqdefault.jpg',title:'▶ YouTube 影片'};
  if(!linkPv||!/^https?:/i.test(u)) return null;
  const c=metaC[u]; if(c&&(c.img||Date.now()-c.t<864e5*3)) return c.img?c:null;
  if(!metaBusy.has(u)&&navigator.onLine!==false){ metaBusy.add(u);
    fetch('https://api.microlink.io/?url='+encodeURIComponent(u)).then(r=>r.json()).then(j=>{ const d=j&&j.data||{}; metaC[u]={img:(d.image&&d.image.url)||(d.logo&&d.logo.url)||'',title:d.title||'',t:Date.now()}; saveMeta() })
      .catch(()=>{ metaC[u]={img:'',title:'',t:Date.now()} }).finally(()=>{ metaBusy.delete(u); if(!dragging) renderAll() }) }
  return null;
}
function openUrl(u){ const n=normUrl(u); if(n) window.open(n,'_blank','noopener,noreferrer'); }

/* ---------- 狀態 ---------- */
const items=new Map(), rels=new Map();
let sel=new Set(), selRel=null, linkFrom=null, multiMode=false;
let tab='board', filter='all', edId=null, zTop=1, fresh=null;
let view={x:40,y:40,k:1};
const els=new Map();
/* ---------- 外觀：日夜主題、白板背景 ---------- */
let theme=LS.get('sh.theme')||'auto', boardBg=LS.get('sh.bg')||'dots';
const THEME_NAMES={auto:'跟隨系統',light:'日間',dark:'夜間'}, BG_NAMES={dots:'點點',grid:'方格',plain:'空白'};
function applyTheme(){
  const r=document.documentElement; if(theme==='auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme',theme);
  const dark=theme==='dark'||(theme==='auto'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);
  const m=document.querySelector('meta[name=theme-color]'); if(m) m.setAttribute('content',dark?'#252320':'#3d6b5e');
  const b=document.getElementById('themeBtn'); if(b){ b.textContent=theme==='auto'?'🌓':(theme==='dark'?'🌙':'☀️'); b.title='外觀：'+THEME_NAMES[theme]+'（點一下切換）'; b.setAttribute('aria-label','外觀：'+THEME_NAMES[theme]); }
}
document.getElementById('themeBtn').onclick=()=>cycleTheme();
function setTheme(t){ theme=t; LS.set('sh.theme',t); applyTheme() }
function cycleTheme(){ const o=['auto','light','dark']; setTheme(o[(o.indexOf(theme)+1)%3]); toast('外觀：'+THEME_NAMES[theme]) }
function applyBg(){ const b=document.getElementById('board'); if(b) b.setAttribute('data-bg',boardBg) }
function cycleBg(){ const o=['dots','grid','plain']; boardBg=o[(o.indexOf(boardBg)+1)%3]; LS.set('sh.bg',boardBg); applyBg(); toast('白板背景：'+BG_NAMES[boardBg]) }
const PAD=14, HEAD=36;
let B=null, uid=null, localMode=true;
let fontScale=Math.min(1.6,Math.max(.8,+(LS.get('sh.fs')||1)||1));
function applyFont(){ document.documentElement.style.setProperty('--fs',String(fontScale)) }
applyFont();
function setFont(v,quiet){ fontScale=Math.round(Math.min(1.6,Math.max(.8,v))*20)/20; LS.set('sh.fs',String(fontScale)); applyFont(); if(typeof renderAll==='function'&&items) renderAll(); if(!quiet) toast('字體大小：'+Math.round(fontScale*100)+'%') }

/* ---------- 資料 ↔ 資料庫列 ---------- */
function toRowI(it){
  return {id:it.id,kind:it.kind,text:it.text||'',x:it.x,y:it.y,w:it.w,h:it.kind==='note'?null:it.h,color:it.color||0,z:it.z||0,...(it.icon!==undefined?{icon:it.icon||null}:{}),...(it.start!==undefined?{start_date:it.start||null}:{}),...(it.files!==undefined?{files:(it.files&&it.files.length)?it.files:null}:{}),
    parent_id:it.parent||null,collapsed:!!it.collapsed,
    due:it.due?it.due.slice(0,10):null,due_time:(it.due&&it.due.length>10)?it.due.slice(11,16):null,
    remind_min:it.remind==null?0:it.remind,done:!!it.done,urls:it.urls||[],image_path:it.img||null,created_at:new Date(it.created||Date.now()).toISOString()};
}
function fromRowI(r){
  let due=''; if(r.due){due=String(r.due).slice(0,10); if(r.due_time) due+='T'+String(r.due_time).slice(0,5);}
  return {id:r.id,kind:(r.kind==='group'||r.kind==='draw'||r.kind==='sticker')?r.kind:'note',text:r.text||'',x:+r.x||0,y:+r.y||0,w:+r.w||200,h:r.h==null?null:+r.h,color:r.color||0,z:r.z||0,
    parent:r.parent_id||null,collapsed:!!r.collapsed,due,remind:r.remind_min==null?0:r.remind_min,done:!!r.done,
    urls:Array.isArray(r.urls)?r.urls:[],img:r.image_path||'',created:r.created_at?Date.parse(r.created_at):Date.now(),...(r.icon?{icon:r.icon}:{}),...(r.start_date?{start:String(r.start_date).slice(0,10)}:{}),...((Array.isArray(r.files)&&r.files.length)?{files:r.files}:{})};
}
const toRowR=r=>({id:r.id,a:r.a,b:r.b,label:r.label||'',directed:!!r.directed,created_at:new Date(r.created||Date.now()).toISOString()});
const fromRowR=r=>({id:r.id,a:r.a,b:r.b,label:r.label||'',directed:!!r.directed,created:r.created_at?Date.parse(r.created_at):Date.now()});

/* ---------- 版面輔助 ---------- */
const hOf=id=>{const it=items.get(id); if(it&&(it.kind==='draw'||it.kind==='sticker')) return it.h||it.w||10; const e=els.get(id);const v=e&&e.offsetHeight;return v||80};
function abs(n){ if(n.parent){const p=items.get(n.parent); if(p) return {x:p.x+n.x,y:p.y+n.y}} return {x:n.x,y:n.y} }
function rectOf(it){ if(it.kind==='draw'||it.kind==='sticker') return {x:it.x,y:it.y,w:it.w,h:it.h||it.w||10}; if(it.kind==='group') return {x:it.x,y:it.y,w:it.w,h:it.collapsed?40:it.h}; const a=abs(it); return {x:a.x,y:a.y,w:it.w,h:hOf(it.id)} }
function isHidden(it){ if(it.kind==='note'&&it.parent){const p=items.get(it.parent); return !!(p&&p.collapsed)} return false }
function visOf(it){ if(it.kind==='note'&&it.parent){const p=items.get(it.parent); if(p&&p.collapsed) return p} return it }
const kids=gid=>[...items.values()].filter(n=>n.parent===gid);
function titleOf(it){
  if(it.kind==='draw') return '筆跡';
  if(it.kind==='sticker') return '貼紙 '+(it.text||'');
  const t=(it.text||'').split('\n')[0].trim(); if(t) return t;
  if(it.urls&&it.urls[0]) return domainOf(it.urls[0]); if(it.files&&it.files[0]) return it.files[0].name; return it.img?'（圖片）':(it.kind==='group'?'（未命名群組）':'（空白）');
}

/* =====================================================================
   交易 tx：所有改動都走這裡 → 自動記錄復原、排入同步
   ===================================================================== */
let rec=null; const undoS=[], redoS=[];
function touch(kind,id){ if(!rec) return; const k=kind+':'+id; if(!rec.has(k)){const m=kind==='item'?items:rels; rec.set(k,{kind,id,before:clone(m.get(id)||null)})} }
function put(kind,obj){ touch(kind,obj.id); (kind==='item'?items:rels).set(obj.id,obj); }
function del(kind,id){ touch(kind,id); (kind==='item'?items:rels).delete(id); }
function upd(id,patch){ const o=items.get(id); if(!o) return; touch('item',id); Object.assign(o,patch); }
function tx(label,fn,opt){
  opt=opt||{}; rec=new Map(); let out;
  try{ out=fn(); } finally { var r=rec; rec=null; }
  const changes=[];
  r.forEach(c=>{ const m=c.kind==='item'?items:rels; const after=clone(m.get(c.id)||null);
    if(JSON.stringify(after)!==JSON.stringify(c.before)) changes.push({kind:c.kind,id:c.id,before:c.before,after}); });
  if(!changes.length) return out;
  changes.forEach(c=>enqueue(c.kind,c.id,c.after?'up':'del'));
  const last=undoS[undoS.length-1], now=Date.now();
  if(opt.key&&last&&last.key===opt.key&&now-last.t<4000){
    changes.forEach(c=>{const e=last.changes.find(x=>x.kind===c.kind&&x.id===c.id); if(e) e.after=c.after; else last.changes.push(c)}); last.t=now;
  }else{ undoS.push({label,key:opt.key||null,t:now,changes}); if(undoS.length>150) undoS.shift(); }
  redoS.length=0; renderAll(); return out;
}
function applyHist(h,dir){
  const list=dir==='undo'?[...h.changes].reverse():h.changes;
  list.forEach(c=>{ const m=c.kind==='item'?items:rels; const val=dir==='undo'?c.before:c.after;
    if(val) m.set(c.id,clone(val)); else m.delete(c.id); enqueue(c.kind,c.id,val?'up':'del'); });
  sel=new Set([...sel].filter(id=>items.has(id))); if(selRel&&!rels.has(selRel)) selRel=null; if(linkFrom&&!items.has(linkFrom)) setLinkFrom(null);
  renderAll();
}
function undo(){ const h=undoS.pop(); if(!h){toast('沒有可以復原的動作');return} redoS.push(h); applyHist(h,'undo'); toast('已復原：'+h.label,{action:'重做',fn:redo}); }
function redo(){ const h=redoS.pop(); if(!h){toast('沒有可以重做的動作');return} undoS.push(h); applyHist(h,'redo'); toast('已重做：'+h.label); }

/* =====================================================================
   同步佇列（先寫本機畫面，再背景送出；失敗自動重試）
   ===================================================================== */
const pend={item:new Map(),rel:new Map()}; let vctr=0, flushing=false, flushT=null, online=true, cacheT=null;
function enqueue(kind,id,op){ pend[kind].set(id,{op,v:++vctr}); cacheSoon(); if(B&&uid) flushSoon(350); }
function flushSoon(ms){ clearTimeout(flushT); flushT=setTimeout(flush,ms==null?350:ms); }
function pendCount(){return pend.item.size+pend.rel.size}
async function flush(){
  if(flushing||!B||!uid) return;
  if(!pendCount()){ setStatus(); return; }
  flushing=true; setStatus();
  const snap={item:new Map(pend.item),rel:new Map(pend.rel)};
  try{
    const upG=[],upN=[],upR=[],delR=[],delI=[];
    snap.item.forEach((p,id)=>{ if(p.op==='up'){const it=items.get(id); if(it)(it.kind==='group'?upG:upN).push(toRowI(it))} else delI.push(id) });
    snap.rel.forEach((p,id)=>{ if(p.op==='up'){const r=rels.get(id); if(r) upR.push(toRowR(r))} else delR.push(id) });
    if(upG.length) await B.upsert(T.items,upG);
    if(upN.length) await B.upsert(T.items,upN);
    if(upR.length) await B.upsert(T.rels,upR);
    if(delR.length) await B.remove(T.rels,delR);
    if(delI.length) await B.remove(T.items,delI);
    ['item','rel'].forEach(k=>snap[k].forEach((p,id)=>{const c=pend[k].get(id); if(c&&c.v===p.v) pend[k].delete(id)}));
    online=true; flushing=false; cacheSoon(); setStatus();
    if(pendCount()) flushSoon(300);
  }catch(e){
    console.warn('sync failed',e); online=false; flushing=false; setStatus(); flushSoon(8000);
    if(e&&(e.code==='23514'||e.code==='PGRST204'||e.code==='42703')) toast('資料庫還沒升級，部分功能無法同步：請在 Supabase 執行 supabase/upgrade_icons.sql、upgrade_files.sql 與 upgrade_gantt.sql',{ms:9000});
    else if(e&&(e.code==='42501'||e.status===403)) toast('沒有寫入權限：請確認登入的 Email 已加入白名單',{ms:6000});
  }
}
function setStatus(){
  const b=$('#sync'); b.classList.remove('bad'); let t='',full='';
  const n=pendCount();
  if(!B){t='載入中';full='載入中…'}
  else if(B.mode==='local'){t='試用模式';full='試用模式：資料只存在這個瀏覽器'}
  else if(!uid){t='未登入';full='未登入'}
  else if(!online){b.classList.add('bad');t='離線'+(n?'·'+n:'');full='離線'+(n?'，'+n+' 項待同步（恢復連線後自動送出）':'')}
  else{t=n?'同步中':'已同步';full=n?'同步中…（'+n+' 項）':'已同步到雲端'}
  b.textContent=t; b.title=full; b.setAttribute('aria-label','同步狀態：'+full);
}
$('#sync').onclick=()=>{ if(B&&uid){ if(pendCount()) flush(); else resync(true); toast('同步中…'); } };
function cacheSoon(){ clearTimeout(cacheT); cacheT=setTimeout(saveCache,500); }
function saveCache(){
  if(!B||B.mode==='local'||!uid) return;
  LS.set('sh.cache',JSON.stringify({uid,items:[...items.values()],rels:[...rels.values()],pend:{item:[...pend.item],rel:[...pend.rel]},view}));
}
function loadCache(u){
  try{ const c=JSON.parse(LS.get('sh.cache')||'null'); if(!c||c.uid!==u) return;
    c.items.forEach(i=>{items.set(i.id,i); if(i.z>zTop)zTop=i.z}); c.rels.forEach(r=>rels.set(r.id,r));
    (c.pend.item||[]).forEach(([id,p])=>pend.item.set(id,p)); (c.pend.rel||[]).forEach(([id,p])=>pend.rel.set(id,p));
    vctr=Math.max(vctr,...[...pend.item.values(),...pend.rel.values()].map(p=>p.v),0);
  }catch(e){}
}
function mergeRemote(d){
  const ri=new Set(), rr=new Set();
  d.items.forEach(r=>{ ri.add(r.id); if(!pend.item.has(r.id)){ const it=fromRowI(r); items.set(it.id,it); if(it.z>zTop)zTop=it.z } });
  d.rels.forEach(r=>{ rr.add(r.id); if(!pend.rel.has(r.id)) rels.set(r.id,fromRowR(r)) });
  [...items.keys()].forEach(id=>{ if(!ri.has(id)&&!pend.item.has(id)) items.delete(id) });
  [...rels.keys()].forEach(id=>{ if(!rr.has(id)&&!pend.rel.has(id)) rels.delete(id) });
  items.forEach(it=>{ if(it.parent&&!items.has(it.parent)) it.parent=null });
  [...rels.entries()].forEach(([id,r])=>{ if(!items.has(r.a)||!items.has(r.b)) rels.delete(id) });
  sel=new Set([...sel].filter(id=>items.has(id)));
}
let resyncAt=0;
async function resync(force){
  if(!B||!uid||B.mode==='local') return; if(!force&&Date.now()-resyncAt<30000) return; resyncAt=Date.now();
  try{ const d=await B.loadAll(); mergeRemote(d); online=true; setStatus(); if(!dragging) renderAll(); else needRender=true; }
  catch(e){ online=false; setStatus(); }
}
function onRemote(kind,type,row,old){
  const m=kind==='item'?items:rels; const id=(row&&row.id)||(old&&old.id); if(!id||pend[kind].has(id)) return;
  if(type==='DELETE'){ m.delete(id); if(kind==='item'){[...rels.entries()].forEach(([k,r])=>{if(r.a===id||r.b===id)rels.delete(k)})} }
  else if(row){ const v=kind==='item'?fromRowI(row):fromRowR(row); m.set(id,v); if(v.z>zTop) zTop=v.z; }
  if(dragging) needRender=true; else renderAll();
}

/* ---------- 本機試用模式的附件：存在瀏覽器 IndexedDB ---------- */
let _idb=null;
function idbOpen(){ return _idb||(_idb=new Promise((res,rej)=>{ const r=indexedDB.open('sh-files',1); r.onupgradeneeded=()=>r.result.createObjectStore('f'); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error) })) }
async function idbPut(k,v){ const d=await idbOpen(); return new Promise((res,rej)=>{ const t=d.transaction('f','readwrite'); t.objectStore('f').put(v,k); t.oncomplete=()=>res(); t.onerror=()=>rej(t.error) }) }
async function idbGet(k){ const d=await idbOpen(); return new Promise((res,rej)=>{ const q=d.transaction('f').objectStore('f').get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error) }) }
/* ---------- 後端：本機（試用）---------- */
function makeLocal(){
  const KEY='sh.local';
  const ld=()=>{try{return JSON.parse(LS.get(KEY))||{items:[],rels:[]}}catch(e){return{items:[],rels:[]}}};
  const sv=d=>{ if(!LS.set(KEY,JSON.stringify(d))) throw new Error('quota') };
  return {mode:'local',
    async getSession(){return {user:{id:'local',email:''}}},
    async loadAll(){const d=ld();return {items:d.items,rels:d.rels}},
    async upsert(t,rows){const d=ld(),k=t===T.items?'items':'rels'; rows.forEach(r=>{const i=d[k].findIndex(x=>x.id===r.id); if(i>=0)d[k][i]=r; else d[k].push(r)}); sv(d)},
    async remove(t,ids){const d=ld(); if(t===T.items){d.items=d.items.filter(x=>ids.indexOf(x.id)<0); d.items.forEach(x=>{if(ids.indexOf(x.parent_id)>=0)x.parent_id=null}); d.rels=d.rels.filter(r=>ids.indexOf(r.a)<0&&ids.indexOf(r.b)<0)} else d.rels=d.rels.filter(x=>ids.indexOf(x.id)<0); sv(d)},
    subscribe(){return ()=>{}},
    async putImage(blob){ return await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob)}) },
    async putFile(file){ const id=uuid(); await idbPut(id,file); return 'idb:'+id },
    async getBlob(p){ const b=await idbGet(String(p).replace(/^idb:/,'')); if(!b) throw new Error('找不到檔案'); return b },
    async signedUrl(p){return p}, async signOut(){}
  };
}
/* ---------- 後端：Supabase ---------- */
function makeSupabase(){
  const sb=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  let session=null, ch=null;
  const api={mode:'supabase', sb,
    async getSession(){const {data}=await sb.auth.getSession(); session=data.session; return session},
    uid(){return session&&session.user.id}, email(){return session&&session.user.email},
    async sendLink(email){ const {error}=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:location.origin+location.pathname}}); if(error) throw error },
    async signInPw(email,password){ const {data,error}=await sb.auth.signInWithPassword({email,password}); if(error) throw error; session=data.session; return session },
    async verify(email,token){ const {data,error}=await sb.auth.verifyOtp({email,token,type:'email'}); if(error) throw error; session=data.session; return session },
    async signOut(){ await sb.auth.signOut(); session=null },
    async loadAll(){
      const out={items:[],rels:[]};
      for(const [t,k] of [[T.items,'items'],[T.rels,'rels']]){
        for(let from=0;;from+=1000){
          const {data,error}=await sb.from(t).select('*').order('created_at').range(from,from+999); if(error) throw error;
          out[k].push(...data); if(data.length<1000) break;
        }
      }
      return out;
    },
    async upsert(t,rows){ const {error}=await sb.from(t).upsert(rows,{onConflict:'id'}); if(error) throw error },
    async remove(t,ids){ const {error}=await sb.from(t).delete().in('id',ids); if(error) throw error },
    subscribe(cb,onUp,onDown){
      if(ch) sb.removeChannel(ch);
      let was=false;
      ch=sb.channel('sh-'+Date.now())
        .on('postgres_changes',{event:'*',schema:'public',table:T.items},p=>cb('item',p.eventType,p.new,p.old))
        .on('postgres_changes',{event:'*',schema:'public',table:T.rels},p=>cb('rel',p.eventType,p.new,p.old))
        .subscribe(st=>{ if(st==='SUBSCRIBED'){ if(was) onUp(); was=true } else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT'||st==='CLOSED'){ onDown&&onDown() } });
      return ()=>{ if(ch) sb.removeChannel(ch); ch=null };
    },
    async putImage(blob){ const ext=blob.type==='image/png'?'png':blob.type==='image/webp'?'webp':'jpg'; const path=session.user.id+'/'+uuid()+'.'+ext;
      const {error}=await sb.storage.from(T.bucket).upload(path,blob,{contentType:blob.type,upsert:false}); if(error) throw error; return path },
    async putFile(file){ const m=/\.([A-Za-z0-9]{1,8})$/.exec(file.name||''); const path=session.user.id+'/'+uuid()+(m?'.'+m[1].toLowerCase():'');
      const {error}=await sb.storage.from(T.bucket).upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false}); if(error) throw error; return path },
    async getBlob(path){ const {data,error}=await sb.storage.from(T.bucket).download(path); if(error) throw error; return data },
    async signedUrl(path){ const {data,error}=await sb.storage.from(T.bucket).createSignedUrl(path,3600); if(error) throw error; return data.signedUrl }
  };
  return api;
}
const imgCache=new Map(), imgBusy=new Set();
function imgUrl(path){
  if(!path) return ''; if(path.indexOf('data:')===0) return path;
  const c=imgCache.get(path); if(c&&c.exp>Date.now()) return c.url;
  if(!imgBusy.has(path)&&B){ imgBusy.add(path); B.signedUrl(path).then(u=>{imgCache.set(path,{url:u,exp:Date.now()+50*60000});imgBusy.delete(path);if(!dragging)renderAll()}).catch(()=>{imgBusy.delete(path)}); }
  return c?c.url:'';
}

/* ---------- 提示 ---------- */
let toastT=null;
function toast(msg,o){
  o=o||{}; const t=$('#toast'); t.textContent=''; t.append(h('span',{text:msg}));
  if(o.action) t.append(h('button',{text:o.action,onclick:()=>{t.classList.remove('on');o.fn&&o.fn()}}));
  if(o.sticky) t.append(h('button',{text:'知道了',onclick:()=>t.classList.remove('on')}));
  t.classList.add('on'); clearTimeout(toastT); if(!o.sticky) toastT=setTimeout(()=>t.classList.remove('on'),o.ms||(o.action?5500:3200));
}
function dialog(o){
  const box=$('#dlgBox'), wrap=$('#dlg'); box.textContent='';
  const close=()=>{wrap.classList.remove('on')};
  const inp=o.input===false?null:h('input',{type:'text',value:o.value||'',placeholder:o.placeholder||'',maxlength:o.max||200,'aria-label':o.title});
  const ok=()=>{ close(); o.onOk&&o.onOk(inp?inp.value.trim():true) };
  A(box,h('h2',{text:o.title}), o.body||null, inp?h('div',{class:'fr'},inp):null,
    h('div',{class:'fr',style:'justify-content:flex-end'},h('button',{class:'btn',text:'取消',onclick:close}),h('button',{class:'btn pri',text:o.ok||'確定',onclick:ok})));
  if(inp) inp.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();ok()} if(e.key==='Escape'){e.stopPropagation();close()} });
  wrap.onpointerdown=e=>{ if(e.target===wrap) close() };
  wrap.classList.add('on'); if(inp) setTimeout(()=>{inp.focus();inp.select()},30);
}

/* =====================================================================
   項目操作
   ===================================================================== */
function centerWorld(){ const r=$('#board').getBoundingClientRect(); return {x:(r.width/2-view.x)/view.k,y:(r.height/2-view.y)/view.k}; }
function mkNote(o){
  const cn=centerWorld(), n=[...items.values()].filter(i=>i.kind==='note'&&!i.parent).length, w=(o&&o.w)||200;
  return Object.assign({id:uuid(),kind:'note',text:'',x:Math.round(cn.x-w/2+((n%6)-2.5)*26),y:Math.round(cn.y-50+((n%6)-2.5)*22),w,h:null,
    color:0,z:++zTop,parent:null,collapsed:false,due:'',remind:0,done:false,urls:[],img:'',created:Date.now()},o||{});
}
function addNote(o,label){ const it=mkNote(o); fresh=it.id; tx(label||'新增',()=>put('item',it)); return it.id; }
function newGroupName(){ return '群組 '+([...items.values()].filter(i=>i.kind==='group').length+1) }

function setParent(n,gid){ // 需在 tx 內呼叫
  touch('item',n.id); const a=abs(n);
  if(gid){ const g=items.get(gid); touch('item',gid); n.parent=gid; n.x=Math.max(8,Math.round(a.x-g.x)); n.y=Math.max(HEAD+6,Math.round(a.y-g.y));
    g.w=Math.max(g.w,n.x+n.w+PAD); g.h=Math.max(g.h,n.y+hOf(n.id)+PAD); }
  else { n.parent=null; n.x=Math.round(a.x); n.y=Math.round(a.y); }
}
function placeInGroup(n,gid){ // 從編輯視窗加入群組：放到群組內最下方的空位
  const g=items.get(gid); let y=HEAD+PAD; kids(gid).forEach(k=>{ if(k.id!==n.id) y=Math.max(y,k.y+hOf(k.id)+10) });
  touch('item',n.id); touch('item',gid); n.parent=gid; n.x=PAD; n.y=Math.round(y);
  g.w=Math.max(g.w,n.x+n.w+PAD); g.h=Math.max(g.h,n.y+hOf(n.id)+PAD);
}
function groupSelected(){
  const notes=[...sel].map(id=>items.get(id)).filter(i=>i&&i.kind==='note');
  if(notes.length<2){ toast('至少選兩張便條才能群組'); return }
  const rs=notes.map(n=>({n,a:abs(n),h:hOf(n.id)}));
  const minx=Math.min(...rs.map(r=>r.a.x)), miny=Math.min(...rs.map(r=>r.a.y)), maxx=Math.max(...rs.map(r=>r.a.x+r.n.w)), maxy=Math.max(...rs.map(r=>r.a.y+r.h));
  const g={id:uuid(),kind:'group',text:newGroupName(),x:Math.round(minx-PAD),y:Math.round(miny-PAD-HEAD),w:Math.round(maxx-minx+PAD*2),h:Math.round(maxy-miny+PAD*2+HEAD),
    color:5,z:++zTop,parent:null,collapsed:false,due:'',remind:0,done:false,urls:[],img:'',created:Date.now()};
  const had=new Set(); rs.forEach(r=>{ if(r.n.parent) had.add(r.n.parent) });
  tx('建立群組',()=>{ put('item',g); rs.forEach(r=>{ touch('item',r.n.id); r.n.parent=g.id; r.n.x=Math.round(r.a.x-g.x); r.n.y=Math.round(r.a.y-g.y); });
    had.forEach(pid=>{ if(items.has(pid)&&!kids(pid).length) del('item',pid) }); });
  sel=new Set([g.id]); fresh=g.id; renderAll();
  dialog({title:'為群組命名',value:g.text,placeholder:'例如：本週待辦',onOk:v=>{ if(v&&v!==g.text) tx('群組命名',()=>upd(g.id,{text:v})) }});
}
function ungroup(gid){
  const g=items.get(gid); if(!g||g.kind!=='group') return;
  const ch=kids(gid);
  tx('解散群組',()=>{ ch.forEach(n=>{ touch('item',n.id); n.parent=null; n.x=Math.round(g.x+n.x); n.y=Math.round(g.y+n.y); }); removeItemTx(gid); });
  sel=new Set(ch.map(n=>n.id)); renderAll();
  toast('已解散「'+titleOf(g)+'」，'+ch.length+' 張便條保留在原位',{action:'復原',fn:undo});
}
function removeItemTx(id){ rels.forEach((r,rid)=>{ if(r.a===id||r.b===id) del('rel',rid) }); del('item',id); }
function deleteItems(ids){
  const all=new Set(); ids.forEach(id=>{ const it=items.get(id); if(!it) return; all.add(id); if(it.kind==='group') kids(id).forEach(k=>all.add(k.id)) });
  if(!all.size) return; const nm=all.size===1?titleOf(items.get([...all][0])):null;
  tx('刪除',()=>{ all.forEach(id=>removeItemTx(id)) });
  sel=new Set(); selRel=null; if(edId&&!items.has(edId)) closeEditor(); renderAll();
  toast(all.size===1?'已刪除「'+nm+'」':'已刪除 '+all.size+' 項（含群組內容）',{action:'復原',fn:undo});
}
function leaveGroup(ids){
  const list=ids.map(id=>items.get(id)).filter(n=>n&&n.kind==='note'&&n.parent); if(!list.length) return;
  tx('移出群組',()=>{ list.forEach(n=>setParent(n,null)) }); toast('已移出群組',{action:'復原',fn:undo});
}
function toggleCollapse(gid){ const g=items.get(gid); if(!g) return; selRel=null; tx(g.collapsed?'展開群組':'收合群組',()=>upd(gid,{collapsed:!g.collapsed})); }
function fitGroup(gid){
  const g=items.get(gid), ch=kids(gid); if(!g||!ch.length){toast('群組裡還沒有便條');return}
  const rs=ch.map(n=>({n,h:hOf(n.id)}));
  const minx=Math.min(...rs.map(r=>r.n.x)), miny=Math.min(...rs.map(r=>r.n.y)), maxx=Math.max(...rs.map(r=>r.n.x+r.n.w)), maxy=Math.max(...rs.map(r=>r.n.y+r.h));
  const dx=minx-PAD, dy=miny-HEAD-PAD;
  tx('貼合群組',()=>{ touch('item',gid); g.x+=dx; g.y+=dy; g.w=Math.round(maxx-minx+PAD*2); g.h=Math.round(maxy-miny+PAD*2+HEAD);
    rs.forEach(r=>{ touch('item',r.n.id); r.n.x=Math.round(r.n.x-dx); r.n.y=Math.round(r.n.y-dy) }) });
}
function newEmptyGroup(){
  const cn=centerWorld(), g={id:uuid(),kind:'group',text:newGroupName(),x:Math.round(cn.x-170),y:Math.round(cn.y-110),w:340,h:240,color:5,z:++zTop,parent:null,collapsed:false,due:'',remind:0,done:false,urls:[],img:'',created:Date.now()};
  fresh=g.id; tx('新增群組',()=>put('item',g)); sel=new Set([g.id]); renderAll();
  toast('把便條拖進群組框就會加入；拖出去就會離開');
  dialog({title:'為群組命名',value:g.text,onOk:v=>{ if(v&&v!==g.text) tx('群組命名',()=>upd(g.id,{text:v})) }});
}
function relBetween(a,b){ let f=null; rels.forEach((r,id)=>{ if((r.a===a&&r.b===b)||(r.a===b&&r.b===a)) f=id }); return f }
function toggleRel(a,b){
  const ex=relBetween(a,b);
  if(ex){ tx('取消關聯',()=>del('rel',ex)); toast('已取消關聯',{action:'復原',fn:undo}); }
  else{ const r={id:uuid(),a,b,label:'',directed:false,created:Date.now()}; tx('建立關聯',()=>put('rel',r)); toast('已關聯。點一下連線可以加標籤、箭頭',{action:'復原',fn:undo}); }
}
function setLinkFrom(id){
  linkFrom=id; const hint=$('#hint');
  if(id){ $('#hintTx').textContent='點選要和「'+titleOf(items.get(id)).slice(0,12)+'」關聯的項目'; hint.style.display='flex'; } else hint.style.display='none';
}
$('#hintX').onclick=()=>{ setLinkFrom(null); renderAll() };

/* =====================================================================
   白板繪製
   ===================================================================== */
function paintNote(el,id,c,focus){
  el.className='card c'+(c.color||0)+(c.done?' done':'')+(sel.has(id)?' sel':'')+(linkFrom===id?' lf':'')+(focus&&!focus.has(id)?' dim':'');
  const a=abs(c); el.style.width=c.w+'px'; el.style.transform='translate('+a.x+'px,'+a.y+'px)'; el.style.zIndex=c.z==null?1:c.z; el.style.display=isHidden(c)?'none':'';
  const ic=el.querySelector('.ico'); if(c.icon){ ic.style.display='flex'; ic.textContent=c.icon } else ic.style.display='none';
  const im=el.querySelector('.im'), src=imgUrl(c.img);
  if(c.img){ im.style.display='block'; if(src&&im.getAttribute('src')!==src) im.src=src; } else { im.removeAttribute('src'); im.style.display='none'; }
  const tx_=el.querySelector('.tx'); tx_.textContent=c.text; tx_.style.display=c.text?'block':'none';
  const lp=el.querySelector('.lp'); let lm=null, lu=''; if(!c.img) for(const u of (c.urls||[])){ const m=linkMeta(u); if(m&&m.img){ lm=m; lu=u; break } }
  if(lm){ if(lp.dataset.u!==lu+lm.img){ lp.dataset.u=lu+lm.img; lp.textContent=''; lp.setAttribute('data-url',lu); lp.append(h('img',{src:lm.img,alt:'',draggable:'false',referrerpolicy:'no-referrer',onerror:function(){this.parentNode.style.display='none'}}),lm.title?h('div',{class:'lt',text:lm.title}):null) } lp.style.display='block' } else { lp.style.display='none'; lp.dataset.u='' }
  const ub=el.querySelector('.urls'); const key=(c.urls||[]).join('|');
  if(ub.dataset.k!==key){ ub.dataset.k=key; ub.textContent=''; (c.urls||[]).forEach(u=>ub.append(h('span',{class:'u','data-url':u,title:u,text:'🔗 '+domainOf(u)}))); }
  ub.style.display=(c.urls&&c.urls.length)?'flex':'none';
  const fb=el.querySelector('.fl'), fk=(c.files||[]).map(f=>f.id+f.name).join('|');
  if(fb.dataset.k!==fk){ fb.dataset.k=fk; fb.textContent=''; (c.files||[]).slice(0,4).forEach(f=>fb.append(h('span',{class:'fc','data-file':id+'|'+f.id,title:f.name+'（'+fmtSize(f.size)+'）',text:fileIcon(f)+' '+f.name})));
    if((c.files||[]).length>4) fb.append(h('span',{class:'fc more',text:'＋'+((c.files||[]).length-4)})); }
  fb.style.display=(c.files&&c.files.length)?'flex':'none';
  const du=el.querySelector('.due'), k=cd(c);
  if(k){ du.style.display='inline-block'; du.textContent='📅 '+fmtDue(c)+' · '+k.text; du.dataset.s=k.state; } else du.style.display='none';
}
function paintGroup(el,id,g,focus){
  const n=kids(id).length;
  el.className='group c'+(g.color||0)+(g.collapsed?' col':'')+(sel.has(id)?' sel':'')+(linkFrom===id?' lf':'')+(focus&&isFiltering()&&!focus.has(id)?' dim':'');
  el.style.width=g.w+'px'; el.style.height=(g.collapsed?40:g.h)+'px'; el.style.transform='translate('+g.x+'px,'+g.y+'px)';
  el.querySelector('.gt').textContent=g.text||'（未命名群組）'; el.querySelector('.cnt').textContent=n+' 項';
  const tg=el.querySelector('.tg'); tg.textContent=g.collapsed?'▸':'▾'; tg.setAttribute('aria-label',g.collapsed?'展開群組':'收合群組');
  el.style.zIndex=g.z||0;
  const gi=el.querySelector('.gi'); if(g.icon){ gi.style.display='inline'; gi.textContent=g.icon } else gi.style.display='none';
}
function mkNoteEl(id){ return h('div',{class:'card','data-id':id},h('div',{class:'ico'}),h('img',{class:'im',alt:'',draggable:'false'}),h('div',{class:'lp'}),h('div',{class:'tx'}),h('div',{class:'urls'}),h('div',{class:'fl'}),h('div',{class:'due'}),h('div',{class:'rs'})) }
function mkGroupEl(id){ return h('div',{class:'group','data-id':id},h('div',{class:'ghead'},h('button',{class:'tg','data-act':'toggle'}),h('span',{class:'gi'}),h('span',{class:'gt'}),h('span',{class:'cnt'})),h('div',{class:'rs'})) }
/* ---------- 畫筆筆跡（kind='draw'；點的座標存在 text 的 JSON，相對於項目的 x,y） ---------- */
const INK=['var(--ink)','#d9482f','#e08a1e','#2f8f5b','#2f6fb5','#8a4fb8'];
const INK_NAMES=['墨色（隨日夜變色）','紅','橘','綠','藍','紫'];
function pathFromStroke(st){
  if(!st.length) return '';
  const d=['M',st[0][0].toFixed(1),st[0][1].toFixed(1),'Q'];
  for(let i=0;i<st.length;i++){ const a=st[i], b=st[(i+1)%st.length]; d.push(a[0].toFixed(1),a[1].toFixed(1),((a[0]+b[0])/2).toFixed(1),((a[1]+b[1])/2).toFixed(1)); }
  d.push('Z'); return d.join(' ');
}
function inkD(pts,size,sp,last){
  if(!window.PF) return '';
  return pathFromStroke(PF.getStroke(pts,{size,thinning:.55,smoothing:.55,streamline:.45,simulatePressure:sp,last:last!==false}));
}
function parseInk(it){ try{ const d=JSON.parse(it.text); if(d&&Array.isArray(d.p)) return d }catch(e){} return {p:[],s:4,sp:1} }
function mkDrawEl(id){ const sv=document.createElementNS(NS,'svg'); sv.dataset.id=id; sv.setAttribute('class','ink'); sv.appendChild(document.createElementNS(NS,'path')); return sv }
function paintDraw(el,id,it,focus){
  const pa=el.firstChild;
  if(el._k!==it.text){ el._k=it.text; const d=parseInk(it); pa.setAttribute('d',inkD(d.p.map(q=>[q[0],q[1],q[2]==null?.5:q[2]]),d.s||4,!!d.sp,true)); }
  pa.style.fill=INK[it.color||0]||INK[0];
  el.style.width=(it.w||1)+'px'; el.style.height=(it.h||1)+'px'; el.style.transform='translate('+it.x+'px,'+it.y+'px)'; el.style.zIndex=it.z==null?1:it.z;
  el.setAttribute('class','ink'+(sel.has(id)?' sel':'')+(focus&&isFiltering()&&!focus.has(id)?' dim':''));
}
function mkStickerEl(id){ return h('div',{class:'sticker','data-id':id},h('span',{class:'em'}),h('div',{class:'rs'})) }
function paintSticker(el,id,it,focus){
  const w=it.w||72; el.style.width=w+'px'; el.style.height=w+'px'; el.style.lineHeight=w+'px'; el.style.fontSize=Math.round(w*.78)+'px';
  el.style.transform='translate('+it.x+'px,'+it.y+'px)'; el.style.zIndex=it.z==null?1:it.z;
  const em=el.querySelector('.em'); if(em.textContent!==it.text) em.textContent=it.text||'⭐';
  el.className='sticker'+(sel.has(id)?' sel':'')+(focus&&isFiltering()&&!focus.has(id)?' dim':'');
}
function focusSet(){
  if(sel.size!==1||selRel) return null; const id=[...sel][0]; const s=new Set([id]); let any=false;
  rels.forEach(r=>{ if(r.a===id){s.add(r.b);any=true} else if(r.b===id){s.add(r.a);any=true} });
  return any?s:null;
}
function renderBoard(){
  const gl=$('#groups'), cl=$('#cards'), fs=brightSet(); const seen=new Set();
  items.forEach((it,id)=>{ seen.add(id); let el=els.get(id);
    if(!el){ el=it.kind==='group'?mkGroupEl(id):it.kind==='draw'?mkDrawEl(id):it.kind==='sticker'?mkStickerEl(id):mkNoteEl(id); els.set(id,el); (it.kind==='group'?gl:cl).append(el); if(fresh===id&&it.kind==='note') el.classList.add('pop'); }
    if(it.kind==='group') paintGroup(el,id,it,fs); else if(it.kind==='draw') paintDraw(el,id,it,fs); else if(it.kind==='sticker') paintSticker(el,id,it,fs); else paintNote(el,id,it,fs);
  });
  els.forEach((el,id)=>{ if(!seen.has(id)){el.remove();els.delete(id)} });
  fresh=null; $('#empty').style.display=items.size?'none':'flex'; drawLinks();
}
function edgePt(c,hw,hh,t){ const dx=t.x-c.x, dy=t.y-c.y; if(!dx&&!dy) return c; const s=Math.min(hw/(Math.abs(dx)||1e-9),hh/(Math.abs(dy)||1e-9)); return {x:c.x+dx*s,y:c.y+dy*s}; }
const NS='http://www.w3.org/2000/svg';
const svgEl=(n,a)=>{const e=document.createElementNS(NS,n); for(const k in a) e.setAttribute(k,a[k]); return e};
function drawLinks(){
  const svg=$('#links'); svg.textContent='';
  if(tab!=='board') return;
  const fs=focusSet(), fid=fs?[...sel][0]:null, bs=isFiltering()?brightSet():null;
  rels.forEach((r,id)=>{
    const A=items.get(r.a), Bb=items.get(r.b); if(!A||!Bb) return;
    const VA=visOf(A), VB=visOf(Bb); if(VA===VB) return;
    const ra=rectOf(VA), rb=rectOf(VB);
    const ca={x:ra.x+ra.w/2,y:ra.y+ra.h/2}, cb={x:rb.x+rb.w/2,y:rb.y+rb.h/2};
    const p1=edgePt(ca,ra.w/2,ra.h/2,cb), p2=edgePt(cb,rb.w/2,rb.h/2,ca);
    const on=selRel===id, dim=bs?!(bs.has(r.a)&&bs.has(r.b)):(!!fs&&!(r.a===fid||r.b===fid));
    const d='M'+p1.x+' '+p1.y+' L'+p2.x+' '+p2.y;
    svg.append(svgEl('path',{d,class:'lk'+(on?' on':'')+(dim?' dim':'')}));
    const startDot=svgEl('circle',{cx:p1.x,cy:p1.y,r:4}); svg.append(startDot);
    if(r.directed){
      const ang=Math.atan2(p2.y-p1.y,p2.x-p1.x), L=13, W=6.5, bx=p2.x-Math.cos(ang)*L, by=p2.y-Math.sin(ang)*L;
      const pts=p2.x+','+p2.y+' '+(bx+Math.cos(ang+Math.PI/2)*W)+','+(by+Math.sin(ang+Math.PI/2)*W)+' '+(bx+Math.cos(ang-Math.PI/2)*W)+','+(by+Math.sin(ang-Math.PI/2)*W);
      svg.append(svgEl('polygon',{points:pts,class:'ar'+(on?' on':'')+(dim?' dim':'')}));
    }else svg.append(svgEl('circle',{cx:p2.x,cy:p2.y,r:4}));
    if(r.label){ const t=svgEl('text',{x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2-6,class:'lbl'+(dim?' dim':'')}); t.textContent=r.label; svg.append(t); }
    svg.append(svgEl('path',{d,class:'hit','data-link':id}));
  });
}
let linkRaf=0; function drawLinksSoon(){ if(linkRaf) return; linkRaf=requestAnimationFrame(()=>{linkRaf=0;drawLinks()}) }

function applyView(){
  $('#world').style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.k+')';
  const b=$('#board'), s=24*view.k; b.style.backgroundSize=s+'px '+s+'px'; b.style.backgroundPosition=view.x+'px '+view.y+'px';
  const zp=$('#zPct'); if(zp) zp.textContent=Math.round(view.k*100)+'%';
}
let vsT=null; function saveView(){clearTimeout(vsT);vsT=setTimeout(()=>LS.set('sh.view',JSON.stringify(view)),300)}
const K_MIN=.1, K_MAX=4, clampK=k=>Math.max(K_MIN,Math.min(K_MAX,k));
function setK(nk,cx,cy){ const wx=(cx-view.x)/view.k, wy=(cy-view.y)/view.k; view.k=nk; view.x=cx-wx*nk; view.y=cy-wy*nk; applyView(); }
function zoomAt(f,cx,cy){ setK(clampK(view.k*f),cx,cy); saveView(); }
/* 平滑縮放：目標倍率累積，每個畫面逐步靠近，滾輪每一格只縮約 15%，連續滾動也不會跳段 */
let zT=null, zRaf=0;
const reduceMotion=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function zoomTo(k,cx,cy){
  k=clampK(k); if(reduceMotion()){ setK(k,cx,cy); saveView(); return }
  zT={k,cx,cy}; if(!zRaf) zRaf=requestAnimationFrame(zStep);
}
function zStep(){
  zRaf=0; if(!zT) return; const t=zT;
  let nk=view.k*Math.pow(t.k/view.k,.3);
  if(Math.abs(Math.log(t.k/nk))<.002){ nk=t.k; zT=null }
  setK(nk,t.cx,t.cy);
  if(zT) zRaf=requestAnimationFrame(zStep); else saveView();
}
function zoomBy(f,cx,cy){ zoomTo((zT?zT.k:view.k)*f,cx,cy) }
function zoomCenter(f){ const r=boardRect(); zoomBy(f,r.width/2,r.height/2) }
function fitAll(){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,n=0;
  items.forEach(it=>{ if(isHidden(it)) return; const r=rectOf(it); n++; x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.w);y1=Math.max(y1,r.y+r.h) });
  if(!n){view={x:40,y:40,k:1};applyView();return}
  const r=$('#board').getBoundingClientRect(), pw=60;
  const k=Math.max(K_MIN,Math.min(1.2,Math.min((r.width-pw*2)/(x1-x0||1),(r.height-pw*2)/(y1-y0||1))));
  view.k=k; view.x=(r.width-(x1-x0)*k)/2-x0*k; view.y=(r.height-(y1-y0)*k)/2-y0*k; applyView(); saveView();
}
let tvRaf=0;
function tweenView(t,ms){
  cancelAnimationFrame(tvRaf); zT=null;
  if(reduceMotion()){ view.x=t.x; view.y=t.y; view.k=t.k; applyView(); saveView(); return }
  const a={x:view.x,y:view.y,k:view.k}, t0=performance.now(); ms=ms||340;
  const step=now=>{ const u=Math.min(1,(now-t0)/ms), e=1-Math.pow(1-u,3);
    view.x=a.x+(t.x-a.x)*e; view.y=a.y+(t.y-a.y)*e; view.k=a.k+(t.k-a.k)*e; applyView();
    if(u<1) tvRaf=requestAnimationFrame(step); else saveView() };
  tvRaf=requestAnimationFrame(step);
}
function viewForRect(x0,y0,x1,y1,maxK,topPad){ // 讓矩形置中並放進畫面
  const r=boardRect(), pw=50, tp=topPad||0, aw=r.width-pw*2, ah=r.height-pw*2-tp;
  const k=Math.max(K_MIN,Math.min(maxK||1.2,Math.min(aw/((x1-x0)||1),ah/((y1-y0)||1))));
  return {k,x:r.width/2-((x0+x1)/2)*k,y:(r.height+tp)/2-((y0+y1)/2)*k};
}
function pulse(id){ const el=els.get(id); if(!el) return; el.classList.remove('pulse'); void el.getBoundingClientRect&&el.getBoundingClientRect(); el.classList.add('pulse'); setTimeout(()=>el&&el.classList.remove('pulse'),2600) }
function focusItem(id){
  let it=items.get(id); if(!it) return; it=visOf(it);
  setTab('board'); const r=rectOf(it);
  sel=new Set([it.id]); selRel=null; renderAll();
  const t=viewForRect(r.x,r.y,r.x+r.w,r.y+r.h,Math.max(.9,Math.min(1.2,view.k)),findOn?150:0);
  tweenView(t); pulse(it.id);
}
/* =====================================================================
   尋找與聚焦：東西很多時，用搜尋跳過去；或只留下選取項與它的關聯
   ===================================================================== */
let findOn=false, findQ='', findFilter='all', findAct=0, focusIds=null;
function findMatches(){ // 回傳符合的 id 集合（含其群組），沒有條件時回傳 null
  const q=findQ.trim().toLowerCase(); if(!q&&findFilter==='all') return null;
  const tk=q.split(/\s+/).filter(Boolean), out=new Set();
  items.forEach((it,id)=>{
    if(it.kind==='draw'||it.kind==='sticker') return;
    let ok=true;
    if(findFilter==='date') ok=it.kind==='note'&&!!it.due;
    else if(findFilter==='urgent'){ const k=it.kind==='note'&&it.due&&!it.done&&cd(it); ok=!!(k&&k.urgent) }
    else if(findFilter==='todo') ok=it.kind==='note'&&!it.done;
    if(!ok) return;
    if(tk.length){ const hay=((it.text||'')+' '+(it.urls||[]).join(' ')+' '+(it.due?fmtDue(it):'')).toLowerCase(); if(!tk.every(t=>hay.includes(t))) return }
    out.add(id); if(it.parent) out.add(it.parent);
  });
  return out;
}
function findList(){ const m=findMatches(); if(!m) return []; return [...m].map(id=>items.get(id)).filter(Boolean).sort((a,b)=>(a.kind===b.kind?0:a.kind==='group'?-1:1)||(a.created-b.created)) }
function brightSet(){
  if(findOn){ const m=findMatches(); if(m) return m }
  if(focusIds) return focusIds;
  return focusSet();
}
const isFiltering=()=>(findOn&&!!findMatches())||!!focusIds;
function paintFindList(){
  if(!findOn) return; const box=$('#findList'), list=findList();
  box.textContent=''; const m=findMatches();
  $('#findCnt').textContent=m?('符合 '+list.length+' 項'):'輸入關鍵字，或選下方條件';
  if(findAct>=list.length) findAct=Math.max(0,list.length-1);
  list.slice(0,40).forEach((it,i)=>{
    const par=it.parent&&items.get(it.parent);
    const row=h('button',{class:'fr_'+(i===findAct?' act':''),onclick:()=>{ findAct=i; focusItem(it.id); paintFindList() }},
      h('span',{class:'ic',text:it.kind==='group'?'▢':'📝'}),
      h('span',{class:'tt',text:titleOf(it).slice(0,40)}),
      h('span',{class:'mt',text:[par?'在「'+titleOf(par).slice(0,10)+'」':'',it.due?fmtDue(it):''].filter(Boolean).join('・')}));
    box.append(row);
  });
  if(list.length>40) box.append(h('div',{class:'more',text:'還有 '+(list.length-40)+' 項，請縮小條件'}));
  box._list=list;
}
function setFind(on){
  findOn=on!==undefined?on:!findOn; const pop=$('#findPop'); pop.style.display=findOn?'flex':'none'; $('#bFind').classList.toggle('on',findOn);
  if(findOn){ if(tab!=='board') setTab('board'); const inp=$('#findIn'); inp.value=findQ; paintFindList(); setTimeout(()=>inp.focus(),30) }
  else{ findQ=''; findFilter='all'; findAct=0; document.querySelectorAll('#findPop .chipb').forEach(x=>x.classList.toggle('on',x.dataset.ff==='all')) }
  renderAll();
}
function startFocus(){
  const ids=[...sel]; if(!ids.length){ toast('先選取要聚焦的項目'); return }
  const S=new Set();
  ids.forEach(id=>{ const it=items.get(id); if(!it) return; S.add(id);
    if(it.kind==='group') items.forEach(k=>{ if(k.parent===id) S.add(k.id) }); else if(it.parent) S.add(it.parent);
    rels.forEach(r=>{ if(r.a===id) S.add(r.b); else if(r.b===id) S.add(r.a) }); });
  [...S].forEach(id=>{ const it=items.get(id); if(it&&it.parent) S.add(it.parent) });
  focusIds=S; $('#focusBar').style.display='flex'; $('#focusTx').textContent='聚焦中：'+S.size+' 項（選取項與它的關聯）';
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; S.forEach(id=>{ const it=items.get(id); if(!it||isHidden(it)) return; const r=rectOf(visOf(it)); x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.w);y1=Math.max(y1,r.y+r.h) });
  if(x1>x0) tweenView(viewForRect(x0,y0,x1,y1,1.2,40)); renderAll();
}
function endFocus(){ if(!focusIds) return; focusIds=null; $('#focusBar').style.display='none'; renderAll() }
function fitSelection(){ const T=[...sel].map(id=>items.get(id)).filter(Boolean); if(!T.length) return; let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; T.forEach(it=>{ const r=rectOf(visOf(it)); x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.w);y1=Math.max(y1,r.y+r.h) }); tweenView(viewForRect(x0,y0,x1,y1,1.2,0)) }

/* =====================================================================
   指標操作：拖曳、框選、平移、縮放、調整大小
   ===================================================================== */
const board=$('#board'), ptrs=new Map();
let penMode=false, penTool='pen', penColor=+(LS.get('sh.penColor')||0)||0, penSize=+(LS.get('sh.penSize')||4)||4, spaceDown=false;
let mode='', D=null, pinch=null, downT=null, moved=false, downPt=null, downMods={}, dragging=false, needRender=false;

function findDropGroup(cx,cy,excl){
  let best=null,ba=1e18;
  items.forEach(g=>{ if(g.kind!=='group'||(excl&&excl.has(g.id))) return; const r=rectOf(g);
    if(cx>=r.x&&cx<=r.x+r.w&&cy>=r.y&&cy<=r.y+r.h){ const a=r.w*r.h; if(a<ba){ba=a;best=g} } });
  return best;
}
function placeEl(id){
  const it=items.get(id), el=els.get(id); if(!it||!el) return;
  const a=it.kind==='group'?{x:it.x,y:it.y}:abs(it); el.style.transform='translate('+a.x+'px,'+a.y+'px)';
}
function startMove(){
  const idset=new Set(sel), M=[], carry=[];
  idset.forEach(id=>{ const it=items.get(id); if(!it) return;
    if(it.kind==='note'&&it.parent&&idset.has(it.parent)) return;
    const a=it.kind==='group'?{x:it.x,y:it.y}:abs(it); M.push({id,ax:a.x,ay:a.y,ox:it.x,oy:it.y,kind:it.kind}); });
  const mg=new Set(M.filter(m=>m.kind==='group').map(m=>m.id));
  items.forEach((n,id)=>{ if(n.kind==='note'&&n.parent&&mg.has(n.parent)) carry.push(id) });
  D.M=M; D.carry=carry; D.mg=mg; D.dx=0; D.dy=0; dragging=true;
}
function applyDrag(dx,dy){
  D.M.forEach(m=>{ const it=items.get(m.id); if(!it) return;
    if(it.kind==='group'){ it.x=m.ax+dx; it.y=m.ay+dy; }
    else{ const p=it.parent&&items.get(it.parent); it.x=m.ax+dx-(p?p.x:0); it.y=m.ay+dy-(p?p.y:0); }
    placeEl(m.id); });
  D.carry.forEach(placeEl);
  const targets=new Set();
  D.M.forEach(m=>{ const it=items.get(m.id); if(it&&it.kind==='note'){ const a=abs(it), g=findDropGroup(a.x+it.w/2,a.y+hOf(it.id)/2,D.mg); if(g) targets.add(g.id) } });
  els.forEach((el,id)=>{ const it=items.get(id); if(it&&it.kind==='group') el.classList.toggle('drop',targets.has(id)) });
  drawLinksSoon();
}
function restoreDrag(){ D.M.forEach(m=>{ const it=items.get(m.id); if(it){it.x=m.ox;it.y=m.oy} }); }
function commitMove(dx,dy){
  restoreDrag(); const joined=[], left=[];
  tx('移動',()=>{
    D.M.forEach(m=>{ const it=items.get(m.id); if(!it) return; touch('item',m.id);
      if(it.kind==='group'||it.kind==='draw'||it.kind==='sticker'){ it.x=Math.round(m.ax+dx); it.y=Math.round(m.ay+dy); return }
      const nx=m.ax+dx, ny=m.ay+dy, p0=it.parent; it.parent=null; it.x=nx; it.y=ny;
      const g=findDropGroup(nx+it.w/2,ny+hOf(it.id)/2,D.mg);
      if(g) setParent(it,g.id); else { it.x=Math.round(nx); it.y=Math.round(ny); }
      const p1=g?g.id:null; if(p1!==p0){ if(p1) joined.push(g); else left.push(items.get(p0)) } });
  });
  if(joined.length) toast(joined.length===1?'已加入「'+titleOf(joined[0])+'」':'已加入群組',{action:'復原',fn:undo});
  else if(left.length) toast(left[0]?'已移出「'+titleOf(left[0])+'」':'已移出群組',{action:'復原',fn:undo});
  sel=new Set([...sel].filter(id=>{const i=items.get(id);return i&&!isHidden(i)})); renderAll();
}
function boardRect(){return board.getBoundingClientRect()}
function toWorld(cx,cy){const r=boardRect();return {x:(cx-r.left-view.x)/view.k,y:(cy-r.top-view.y)/view.k}}

board.addEventListener('dragstart',e=>e.preventDefault());
board.addEventListener('pointerdown',e=>{
  if(penMode||e.button===1){ try{ const sl=getSelection(); if(sl&&sl.rangeCount) sl.removeAllRanges() }catch(_){} }
  if(e.target.closest('.ui,#hint')) return; if(e.button>1) return;
  if(e.button===1) e.preventDefault();
  try{board.setPointerCapture(e.pointerId)}catch(_){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===1){
    downT=e.target; moved=false; downPt={x:e.clientX,y:e.clientY}; downMods={multi:e.shiftKey||e.ctrlKey||e.metaKey||multiMode,shift:e.shiftKey};
    const itEl=e.target.closest('[data-id]'), rsEl=e.target.closest('.rs');
    if(penMode&&e.button===0&&!spaceDown){
      moved=true; const w=toWorld(e.clientX,e.clientY);
      if(penTool==='eraser'){ mode='erase'; D={del:new Set(),last:w}; eraseAt(w); }
      else{ mode='pen'; D={pts:[[w.x,w.y,e.pointerType==='pen'?(e.pressure||.5):.5]],sp:e.pointerType!=='pen'}; liveDraw(); }
    }
    else if(e.button===1||spaceDown){ mode='pan'; moved=true; D={vx:view.x,vy:view.y}; zT=null; }
    else if(itEl&&rsEl){ const id=itEl.dataset.id,it=items.get(id); mode='resize'; D={id,w0:it.w,h0:it.h};
      if(it.kind==='group') D.kids=kids(id).map(n=>({id:n.id,x0:n.x,y0:n.y,w:n.w,h:hOf(n.id)})); }
    else if(itEl){ mode='drag'; D={id:itEl.dataset.id}; }
    else if(e.shiftKey||multiMode){ mode='marq'; D={base:new Set(downMods.multi&&(e.shiftKey||multiMode)?sel:[])}; }
    else{ mode='pan'; D={vx:view.x,vy:view.y}; }
  }else if(ptrs.size===2){
    if(mode==='drag'&&D&&D.M){ restoreDrag(); dragging=false; renderBoard(); }
    if(mode==='pen'||mode==='erase') cancelInk();
    if(mode==='marq') $('#marq').style.display='none';
    const a=[...ptrs.values()], r=boardRect();
    mode='pinch'; moved=true; D=null;
    pinch={d:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)||1,k:view.k,vx:view.x,vy:view.y,cx:(a[0].x+a[1].x)/2-r.left,cy:(a[0].y+a[1].y)/2-r.top};
  }
});
board.addEventListener('pointermove',e=>{
  const p=ptrs.get(e.pointerId); if(!p) return; p.x=e.clientX; p.y=e.clientY;
  if(mode==='pinch'&&ptrs.size>=2){
    const a=[...ptrs.values()], r=boardRect(), d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)||1;
    const nk=clampK(pinch.k*d/pinch.d), wx=(pinch.cx-pinch.vx)/pinch.k, wy=(pinch.cy-pinch.vy)/pinch.k;
    const cx=(a[0].x+a[1].x)/2-r.left, cy=(a[0].y+a[1].y)/2-r.top;
    view.k=nk; view.x=cx-wx*nk; view.y=cy-wy*nk; applyView(); return;
  }
  if(ptrs.size===1&&mode==='pen'){
    const evs=(e.getCoalescedEvents&&e.getCoalescedEvents())||[e]; let add=false;
    evs.forEach(ev=>{ const w=toWorld(ev.clientX,ev.clientY), L=D.pts[D.pts.length-1];
      if(Math.hypot(w.x-L[0],w.y-L[1])*view.k>=1.2){ D.pts.push([w.x,w.y,e.pointerType==='pen'?(ev.pressure||.5):.5]); add=true } });
    if(add) liveDraw(); return;
  }
  if(ptrs.size===1&&mode==='erase'){
    const w=toWorld(e.clientX,e.clientY), L=D.last||w, n=Math.max(1,Math.ceil(Math.hypot(w.x-L.x,w.y-L.y)*view.k/6));
    for(let i=1;i<=n;i++) eraseAt({x:L.x+(w.x-L.x)*i/n,y:L.y+(w.y-L.y)*i/n}); D.last=w; return }
  if(ptrs.size!==1||!downPt||!mode) return;
  const dxs=e.clientX-downPt.x, dys=e.clientY-downPt.y;
  if(!moved&&Math.hypot(dxs,dys)>5){
    moved=true;
    if(mode==='drag'){
      if(!sel.has(D.id)){ if(downMods.multi) sel.add(D.id); else sel=new Set([D.id]); selRel=null; renderBoard(); updateSel(); }
      startMove();
    }else if(mode==='resize'){ dragging=true; }
  }
  if(!moved) return;
  if(mode==='drag'){ D.dx=dxs/view.k; D.dy=dys/view.k; applyDrag(D.dx,D.dy); }
  else if(mode==='resize'){
    const it=items.get(D.id);
    if(it.kind==='group'){
      // 縮小時框線會把裡面的便條往內推（最小不會小於最大那張便條）；放大時便條維持原位
      const mw=Math.max(110,...D.kids.map(c=>c.w+2*PAD)), mh=Math.max(90,...D.kids.map(c=>c.h+HEAD+2*PAD));
      it.w=Math.max(mw,Math.min(2400,Math.round(D.w0+dxs/view.k))); it.h=Math.max(mh,Math.min(2400,Math.round(D.h0+dys/view.k)));
      D.kids.forEach(c=>{ const n=items.get(c.id); if(!n) return; n.x=Math.max(PAD,Math.min(c.x0,it.w-PAD-c.w)); n.y=Math.max(HEAD+PAD,Math.min(c.y0,it.h-PAD-c.h)); placeEl(c.id) });
    }else if(it.kind==='sticker'){ it.w=Math.max(24,Math.min(600,Math.round(D.w0+dxs/view.k))); it.h=it.w; }
    else it.w=Math.max(110,Math.min(900,Math.round(D.w0+dxs/view.k)));
    paintDirty(D.id); drawLinksSoon();
  }
  else if(mode==='marq'){
    const r=boardRect(), x0=Math.min(downPt.x,e.clientX)-r.left, y0=Math.min(downPt.y,e.clientY)-r.top, x1=Math.max(downPt.x,e.clientX)-r.left, y1=Math.max(downPt.y,e.clientY)-r.top;
    const m=$('#marq'); m.style.display='block'; m.style.left=x0+'px'; m.style.top=y0+'px'; m.style.width=(x1-x0)+'px'; m.style.height=(y1-y0)+'px';
    const a=toWorld(downPt.x,downPt.y), b=toWorld(e.clientX,e.clientY);
    const wx0=Math.min(a.x,b.x), wy0=Math.min(a.y,b.y), wx1=Math.max(a.x,b.x), wy1=Math.max(a.y,b.y);
    const ns=new Set(D.base);
    items.forEach((it,id)=>{ if(isHidden(it)) return; const rc=rectOf(it);
      const hit=it.kind==='group'?(rc.x>=wx0&&rc.y>=wy0&&rc.x+rc.w<=wx1&&rc.y+rc.h<=wy1):!(rc.x>wx1||rc.x+rc.w<wx0||rc.y>wy1||rc.y+rc.h<wy0);
      if(hit) ns.add(id) });
    sel=ns; selRel=null; els.forEach((el,id)=>el.classList.toggle('sel',sel.has(id)));
  }
  else if(mode==='pan'){ view.x=D.vx+dxs; view.y=D.vy+dys; applyView(); }
});
function paintDirty(id){ const it=items.get(id), el=els.get(id); if(!it||!el) return; if(it.kind==='sticker'){ paintSticker(el,id,it); return } if(it.kind==='group') paintGroup(el,id,it); else el.style.width=it.w+'px'; }
function endPtr(e,cancel){
  if(!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if(ptrs.size>0) return;
  const m=mode; mode='';
  if(m==='drag'){
    if(moved){ if(cancel){restoreDrag();renderBoard()} else commitMove(D.dx,D.dy); }
    else if(!cancel) tapItem(D.id,downT);
  }else if(m==='resize'){
    const it=items.get(D.id);
    if(moved&&it){
      let w=it.w,hh=it.h; const fin=(D.kids||[]).map(c=>{const n=items.get(c.id);return n?[c.id,n.x,n.y]:null}).filter(Boolean);
      it.w=D.w0; it.h=D.h0; (D.kids||[]).forEach(c=>{ const n=items.get(c.id); if(n){n.x=c.x0;n.y=c.y0} });
      if(cancel) renderBoard();
      else{
        let reflowed=false;
        if(it.kind==='group'&&D.kids&&D.kids.length>1){
          const before=D.kids.map(c=>({id:c.id,x:c.x0,y:c.y0,w:c.w,h:c.h})), after=D.kids.map(c=>{ const f=fin.find(q=>q[0]===c.id); return {id:c.id,x:f?f[1]:c.x0,y:f?f[2]:c.y0,w:c.w,h:c.h} });
          if(anyOverlap(after)&&!anyOverlap(before)){ const L=flowLayout(before,w); fin.length=0; L.pos.forEach(q=>fin.push(q)); hh=Math.max(hh,L.H); w=Math.max(w,L.W); reflowed=true }
        }
        tx('調整大小',()=>{ touch('item',D.id); it.w=w; if(it.kind==='group'||it.kind==='sticker') it.h=hh;
          fin.forEach(([id,x,y])=>{ const n=items.get(id); if(n&&(n.x!==x||n.y!==y)){ touch('item',id); n.x=x; n.y=y } }); });
        if(reflowed) toast('空間不夠，已自動整齊排列',{action:'復原',fn:undo});
      }
    }
  }else if(m==='marq'){
    $('#marq').style.display='none'; if(!moved&&!cancel) tapBg(downT); else { renderBoard(); updateSel(); }
  }else if(m==='pan'){ if(!moved&&!cancel) tapBg(downT); saveView(); }
  else if(m==='pen'){ finishStroke(cancel) }
  else if(m==='erase'){ finishErase(cancel) }
  else if(m==='pinch') saveView();
  dragging=false; D=null; if(needRender){needRender=false;renderAll()}
}
board.addEventListener('pointerup',e=>endPtr(e,false));
board.addEventListener('pointercancel',e=>endPtr(e,true));
let wheelMode=LS.get('sh.wheel')||'zoom';   // zoom：滾輪縮放（Shift+滾輪橫移）；pan：滾輪平移（Ctrl+滾輪縮放）
board.addEventListener('wheel',e=>{
  e.preventDefault(); const r=boardRect();
  let dy=e.deltaY, dx=e.deltaX; if(e.deltaMode===1){dy*=33;dx*=33} else if(e.deltaMode===2){dy*=300;dx*=300}
  const pinchLike=e.ctrlKey||e.metaKey;
  const wantZoom=pinchLike?true:(wheelMode==='zoom'&&!e.shiftKey&&!dx);
  if(wantZoom){
    const a=Math.abs(dy); if(!a) return;
    const f=a>=40?Math.exp(-Math.sign(dy)*Math.min(a,120)*.0016):Math.exp(-dy*(pinchLike?.012:.004));
    zoomBy(f,e.clientX-r.left,e.clientY-r.top);
  }else{ zT=null; view.x-=e.shiftKey&&!dx?dy:dx; view.y-=e.shiftKey&&!dx?0:dy; applyView(); saveView(); }
},{passive:false});
$('#zIn').onclick=()=>zoomCenter(1.2);
$('#zOut').onclick=()=>zoomCenter(1/1.2);
$('#zPct').onclick=()=>{ const r=boardRect(); zoomTo(1,r.width/2,r.height/2) };
$('#zPct').title='回到 100%（0）';
$('#zFit').onclick=fitAll;
$('#bUndo').onclick=undo; $('#bRedo').onclick=redo; $('#bGroup').onclick=newEmptyGroup;
$('#bMulti').onclick=()=>{ multiMode=!multiMode; $('#bMulti').classList.toggle('on',multiMode); toast(multiMode?'多選模式：點卡片加入／取消，拖曳空白處框選；兩指可平移縮放':'已關閉多選模式'); };

/* =====================================================================
   畫筆（perfect-freehand，MIT）
   ===================================================================== */
function liveEl(){ let sv=$('#inkLive'); if(!sv){ sv=document.createElementNS(NS,'svg'); sv.id='inkLive'; sv.setAttribute('class','ink'); sv.style.zIndex=2147483000; sv.style.width='1px'; sv.style.height='1px'; sv.appendChild(document.createElementNS(NS,'path')); $('#cards').append(sv) } return sv.firstChild }
function liveDraw(){ const e=liveEl(); e.style.fill=INK[penColor]||INK[0]; e.setAttribute('d',inkD(D.pts,penSize,D.sp,false)); }
function cancelInk(){ const e=$('#inkLive'); if(e) e.remove(); if(D&&D.del) D.del.forEach(id=>{const el=els.get(id); if(el) el.classList.remove('erasing')}); D=null; mode=''; }
function finishStroke(cancel){
  const e=$('#inkLive'); if(e) e.remove();
  const pts=D&&D.pts; if(cancel||!pts||!pts.length) return;
  const pad=Math.ceil(penSize)+2; let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  pts.forEach(p=>{ x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]) });
  const ox=Math.round(x0-pad), oy=Math.round(y0-pad);
  const data={p:pts.map(p=>D.sp?[+(p[0]-ox).toFixed(1),+(p[1]-oy).toFixed(1)]:[+(p[0]-ox).toFixed(1),+(p[1]-oy).toFixed(1),+(+p[2]).toFixed(2)]),s:penSize,sp:D.sp?1:0};
  const it={id:uuid(),kind:'draw',text:JSON.stringify(data),x:ox,y:oy,w:Math.ceil(x1-x0+pad*2),h:Math.ceil(y1-y0+pad*2),color:penColor,z:++zTop,
    parent:null,collapsed:false,due:'',remind:0,done:false,urls:[],img:'',created:Date.now()};
  tx('畫筆',()=>put('item',it)); renderAll();
}
function segDist(px,py,ax,ay,bx,by){ const dx=bx-ax, dy=by-ay, l=dx*dx+dy*dy; let t=l?((px-ax)*dx+(py-ay)*dy)/l:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(px-(ax+t*dx),py-(ay+t*dy)) }
function eraseAt(w){
  const r=9/view.k;
  items.forEach((it,id)=>{ if(it.kind!=='draw'||D.del.has(id)) return;
    if(w.x<it.x-r||w.x>it.x+it.w+r||w.y<it.y-r||w.y>it.y+it.h+r) return;
    const d=parseInk(it), P=d.p, rr=r+(d.s||4)/2; let hit=false;
    for(let i=0;i<P.length&&!hit;i++){ const a=P[i], b=P[i+1]||a; if(segDist(w.x-it.x,w.y-it.y,a[0],a[1],b[0],b[1])<=rr) hit=true }
    if(hit){ D.del.add(id); const el=els.get(id); if(el) el.classList.add('erasing') } });
}
function finishErase(cancel){
  const ids=D&&D.del?[...D.del]:[]; ids.forEach(id=>{const el=els.get(id); if(el) el.classList.remove('erasing')});
  if(cancel||!ids.length) return;
  tx('擦除筆跡',()=>ids.forEach(id=>removeItemTx(id)));
  sel=new Set([...sel].filter(i=>items.has(i))); renderAll();
}
function togglePen(on){
  penMode=on==null?!penMode:!!on; if(penMode){ sel=new Set(); selRel=null; setLinkFrom(null); multiMode=false; $('#bMulti').classList.remove('on'); renderAll() }
  $('#bPen').classList.toggle('on',penMode); $('#board').classList.toggle('pen',penMode); $('#board').classList.toggle('erasing',penMode&&penTool==='eraser'); paintPenBar();
  if(penMode) toast('畫筆：直接在白板上畫。移動畫面：按住空白鍵拖曳、滑鼠中鍵、或雙指',{ms:4500});
}
function setPenTool(t){ penTool=t; $('#board').classList.toggle('erasing',penMode&&t==='eraser'); paintPenBar() }
function paintPenBar(){
  const bar=$('#penBar'); bar.textContent=''; bar.style.display=penMode?'flex':'none'; if(!penMode) return;
  const tb=(txt,on,fn,title)=>h('button',{class:'pb'+(on?' on':''),text:txt,title:title||'',onclick:fn});
  bar.append(tb('✏ 筆',penTool==='pen',()=>setPenTool('pen'),'畫筆（P）'),tb('⌫ 橡皮擦',penTool==='eraser',()=>setPenTool('eraser'),'橡皮擦：滑過筆跡就擦掉（E）'));
  if(penTool==='pen'){
    const cs=h('span',{class:'cols'}); INK.forEach((c,i)=>cs.append(h('button',{class:'dot'+(penColor===i?' on':''),style:'background:'+c,title:INK_NAMES[i],'aria-label':INK_NAMES[i],onclick:()=>{penColor=i;LS.set('sh.penColor',i);paintPenBar()}}))); bar.append(cs);
    const ss=h('span',{class:'sizes'}); [[2.5,'細'],[4,'中'],[8,'粗']].forEach(([v,t])=>ss.append(h('button',{class:'pb'+(penSize===v?' on':''),text:t,onclick:()=>{penSize=v;LS.set('sh.penSize',v);paintPenBar()}}))); bar.append(ss);
  }
  bar.append(tb('完成',false,()=>togglePen(false),'結束畫筆（Esc）'));
}
$('#bPen').onclick=()=>togglePen();

/* =====================================================================
   對齊、平均分佈、整齊排列
   ===================================================================== */
function alignTargets(){
  const idset=new Set(sel);
  return [...sel].map(id=>items.get(id)).filter(it=>it&&!isHidden(it)&&!(it.kind==='note'&&it.parent&&idset.has(it.parent)));
}
function settleNote(n,excl){ // 對齊後：重新判斷便條屬於哪個群組；留在原群組時讓框線跟著長大
  const a=abs(n), g=findDropGroup(a.x+n.w/2,a.y+hOf(n.id)/2,excl), p0=n.parent;
  if((g?g.id:null)!==p0){ setParent(n,g?g.id:null); return }
  if(p0){ const P=items.get(p0); touch('item',p0); n.x=Math.max(PAD,n.x); n.y=Math.max(HEAD+PAD,n.y);
    P.w=Math.max(P.w,n.x+n.w+PAD); P.h=Math.max(P.h,n.y+hOf(n.id)+PAD); }
}
function alignSel(op){
  const T=alignTargets(), dist=op==='dh'||op==='dv';
  if(T.length<2){ toast('至少選兩個項目才能對齊'); return }
  if(dist&&T.length<3){ toast('平均分佈至少要選三個項目'); return }
  const R=T.map(it=>({it,r:rectOf(it)})), P=new Map(R.map(o=>[o.it.id,{x:o.r.x,y:o.r.y}]));
  const minx=Math.min(...R.map(o=>o.r.x)), maxx=Math.max(...R.map(o=>o.r.x+o.r.w)), miny=Math.min(...R.map(o=>o.r.y)), maxy=Math.max(...R.map(o=>o.r.y+o.r.h));
  R.forEach(o=>{ const p=P.get(o.it.id), r=o.r;
    if(op==='l') p.x=minx; else if(op==='r') p.x=maxx-r.w; else if(op==='hc') p.x=(minx+maxx)/2-r.w/2;
    else if(op==='t') p.y=miny; else if(op==='b') p.y=maxy-r.h; else if(op==='vc') p.y=(miny+maxy)/2-r.h/2; });
  if(op==='dh'){ const a=[...R].sort((p,q)=>p.r.x-q.r.x), gap=(maxx-minx-a.reduce((t,o)=>t+o.r.w,0))/(a.length-1); let cur=minx; a.forEach(o=>{ P.get(o.it.id).x=cur; cur+=o.r.w+gap }) }
  if(op==='dv'){ const a=[...R].sort((p,q)=>p.r.y-q.r.y), gap=(maxy-miny-a.reduce((t,o)=>t+o.r.h,0))/(a.length-1); let cur=miny; a.forEach(o=>{ P.get(o.it.id).y=cur; cur+=o.r.h+gap }) }
  const mg=new Set(T.filter(i=>i.kind==='group').map(i=>i.id)), names={l:'靠左對齊',hc:'水平置中',r:'靠右對齊',t:'頂端對齊',vc:'垂直置中',b:'底端對齊',dh:'水平平均分佈',dv:'垂直平均分佈'};
  let changed=0;
  tx(names[op],()=>{
    R.forEach(o=>{ const it=o.it, p=P.get(it.id); touch('item',it.id); const par=it.kind==='note'&&it.parent&&items.get(it.parent), nx=Math.round(p.x-(par?par.x:0)), ny=Math.round(p.y-(par?par.y:0));
      if(nx!==it.x||ny!==it.y) changed++; it.x=nx; it.y=ny; });
    R.forEach(o=>{ if(o.it.kind==='note') settleNote(o.it,mg) });
  });
  renderAll(); if(!changed) toast('已經是對齊的狀態');
}
function flowLayout(rs,gw){ // rs:[{id,x,y,w,h}] → 依群組寬度由左到右、換行排列
  const a=[...rs].sort((p,q)=>(Math.round(p.y/70)-Math.round(q.y/70))||(p.x-q.x));
  const W=Math.max(gw,Math.max(...a.map(r=>r.w))+2*PAD), GAP=10; let x=PAD,y=HEAD+PAD,rowH=0; const pos=[];
  a.forEach(r=>{ if(x>PAD&&x+r.w+PAD>W){ x=PAD; y+=rowH+GAP; rowH=0 } pos.push([r.id,x,y]); x+=r.w+GAP; rowH=Math.max(rowH,r.h) });
  return {pos,W,H:y+rowH+PAD};
}
const rectsHit=(a,b)=>!(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
function anyOverlap(L){ for(let i=0;i<L.length;i++) for(let j=i+1;j<L.length;j++) if(rectsHit(L[i],L[j])) return true; return false }
function arrangeGroup(gid){
  const g=items.get(gid), ch=kids(gid); if(!g||!ch.length){ toast('群組裡還沒有便條'); return }
  const L=flowLayout(ch.map(n=>({id:n.id,x:n.x,y:n.y,w:n.w,h:hOf(n.id)})),g.w);
  tx('整齊排列',()=>{ touch('item',gid); g.w=L.W; g.h=L.H; L.pos.forEach(([id,px,py])=>{ touch('item',id); const n=items.get(id); n.x=px; n.y=py }) });
  renderAll(); toast('已依群組寬度整齊排列，框線貼合內容',{action:'復原',fn:undo});
}
const ALIGN_ICONS={
  l:'<line x1="2.5" y1="2" x2="2.5" y2="18"/><rect x="5" y="4.5" width="12" height="4" rx="1"/><rect x="5" y="11.5" width="7" height="4" rx="1"/>',
  hc:'<line x1="10" y1="2" x2="10" y2="18"/><rect x="3" y="4.5" width="14" height="4" rx="1"/><rect x="5.5" y="11.5" width="9" height="4" rx="1"/>',
  r:'<line x1="17.5" y1="2" x2="17.5" y2="18"/><rect x="3" y="4.5" width="12" height="4" rx="1"/><rect x="8" y="11.5" width="7" height="4" rx="1"/>',
  t:'<line x1="2" y1="2.5" x2="18" y2="2.5"/><rect x="4.5" y="5" width="4" height="12" rx="1"/><rect x="11.5" y="5" width="4" height="7" rx="1"/>',
  vc:'<line x1="2" y1="10" x2="18" y2="10"/><rect x="4.5" y="3" width="4" height="14" rx="1"/><rect x="11.5" y="5.5" width="4" height="9" rx="1"/>',
  b:'<line x1="2" y1="17.5" x2="18" y2="17.5"/><rect x="4.5" y="3" width="4" height="12" rx="1"/><rect x="11.5" y="8" width="4" height="7" rx="1"/>',
  dh:'<line x1="2.5" y1="2" x2="2.5" y2="18"/><line x1="17.5" y1="2" x2="17.5" y2="18"/><rect x="6" y="5" width="3" height="10" rx="1"/><rect x="11" y="5" width="3" height="10" rx="1"/>',
  dv:'<line x1="2" y1="2.5" x2="18" y2="2.5"/><line x1="2" y1="17.5" x2="18" y2="17.5"/><rect x="5" y="6" width="10" height="3" rx="1"/><rect x="5" y="11" width="10" height="3" rx="1"/>'
};
const ALIGN_OPS=[['l','靠左'],['hc','水平置中'],['r','靠右'],['t','靠上'],['vc','垂直置中'],['b','靠下'],['dh','水平平均'],['dv','垂直平均']];
function toggleAlignPop(force){
  const pop=$('#alignPop'); if(force===false||(force==null&&pop.classList.contains('on'))){ pop.classList.remove('on'); return }
  pop.textContent='';
  const n=alignTargets().length;
  pop.append(h('div',{class:'ttl',text:'對齊與分佈（選取 '+n+' 項）'}));
  const grid=h('div',{class:'agrid'});
  ALIGN_OPS.forEach(([op,label])=>{
    const dis=(op==='dh'||op==='dv')&&n<3;
    const bt=h('button',{class:'ab',title:dis?'平均分佈至少要選三個項目':label,disabled:dis,onclick:()=>alignSel(op)});
    bt.innerHTML='<svg viewBox="0 0 20 20" width="22" height="22" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">'+ALIGN_ICONS[op]+'</svg>';
    bt.append(h('span',{text:label})); grid.append(bt);
  });
  pop.append(grid);
  pop.classList.add('on');
  const sb=$('#sel').getBoundingClientRect(); pop.style.bottom=(innerHeight-sb.top+8)+'px';
}

/* =====================================================================
   圖層順序、圖示、貼紙
   群組在最底層（群組之間可調順序）；便條、筆跡、貼紙共用上層，按順序前後疊放。
   ===================================================================== */
const bandOf=it=>it.kind==='group'?'g':'t';
const LAYER_NAMES={front:'移到最上層',up:'上移一層',down:'下移一層',back:'移到最下層'};
function reorder(op){
  const S=[...sel].map(id=>items.get(id)).filter(Boolean); if(!S.length) return;
  let changed=0;
  tx(LAYER_NAMES[op],()=>{
    ['g','t'].forEach(band=>{
      const mine=S.filter(i=>bandOf(i)===band); if(!mine.length) return;
      const all=[...items.values()].filter(i=>bandOf(i)===band).sort((a,b)=>((a.z||0)-(b.z||0))||((a.created||0)-(b.created||0)));
      if(all.some((it,i)=>i&&(all[i-1].z||0)===(it.z||0))) all.forEach((it,i)=>{ if(it.z!==i+1){ touch('item',it.id); it.z=i+1; changed++ } }); // 先把重複的順序號整理乾淨
      const ids=new Set(mine.map(i=>i.id)), minS=mine.sort((a,b)=>a.z-b.z);
      if(op==='front'||op==='back'){
        const top=Math.max(...all.map(i=>i.z||0)), bot=Math.min(...all.map(i=>i.z||0));
        if(op==='front'){ const lastIsMine=all.slice(-mine.length).every(i=>ids.has(i.id)); if(lastIsMine) return; minS.forEach(it=>{ touch('item',it.id); it.z=++zTop; changed++ }) }
        else{ const firstIsMine=all.slice(0,mine.length).every(i=>ids.has(i.id)); if(firstIsMine) return; minS.forEach((it,i)=>{ touch('item',it.id); it.z=bot-mine.length+i; changed++ }) }
        if(top>zTop) zTop=top; return;
      }
      const zs=all.map(i=>i.z), order=all.map(i=>i.id);
      if(op==='up'){ for(let i=order.length-2;i>=0;i--) if(ids.has(order[i])&&!ids.has(order[i+1])){ const t=order[i]; order[i]=order[i+1]; order[i+1]=t } }
      else{ for(let i=1;i<order.length;i++) if(ids.has(order[i])&&!ids.has(order[i-1])){ const t=order[i]; order[i]=order[i-1]; order[i-1]=t } }
      order.forEach((id,i)=>{ const it=items.get(id); if(it.z!==zs[i]){ touch('item',id); it.z=zs[i]; changed++ } });
    });
  });
  renderAll(); if(!changed) toast(op==='front'||op==='up'?'已經在最上面了':'已經在最下面了');
}
function popAnchor(pop){ const a=$('#sel').style.display!=='none'?$('#sel'):$('#cap'); const r=a.getBoundingClientRect(); pop.style.bottom=(innerHeight-r.top+8)+'px' }
function toggleLayerPop(force){
  const pop=$('#layerPop'); if(force===false||(force==null&&pop.classList.contains('on'))){ pop.classList.remove('on'); return }
  $('#alignPop').classList.remove('on'); pop.textContent='';
  pop.append(h('div',{class:'ttl',text:'圖層順序'}));
  const grid=h('div',{class:'agrid lgrid'});
  [['front','⤒','最上層'],['up','↑','上移一層'],['down','↓','下移一層'],['back','⤓','最下層']].forEach(([op,ic,t])=>
    grid.append(h('button',{class:'ab',onclick:()=>reorder(op)},h('b',{text:ic}),h('span',{text:t}))));
  pop.append(grid,h('div',{class:'hint2',text:'便條、筆跡、貼紙共用上層順序；群組永遠在它們下面（群組之間也能調順序）。快捷鍵：] 上移、[ 下移、Shift+] 最上、Shift+[ 最下。'}));
  pop.classList.add('on'); popAnchor(pop);
}
const EMOJI={
  '常用':'✅ ⭐ ❤️ 🔥 💡 📌 ⚠️ ❓ ❗ 🎯 🚩 👍 👀 🎉 💬 🔔 ⏰ 📅 📎 📝'.split(' '),
  '工作':'📞 💰 🧾 🛒 🚚 📦 📮 ✉️ 💻 📱 🖨️ 📊 📈 📉 🗂️ 🔒 🔑 🔧 🛠️ 📣'.split(' '),
  '表情':'😀 😂 🥰 😎 🤔 😅 😭 😡 🥳 😴 🙏 💪 👏 🙌 🤝 ✌️ 👌 🤞 🫡 🤯'.split(' '),
  '符號':'➡️ ⬅️ ⬆️ ⬇️ ↩️ 🔄 ➕ ➖ ✔️ ❌ ⭕ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ 💯 🆕'.split(' '),
  '生活':'☕ 🍱 🍜 🍰 🍎 🏠 🚗 ✈️ 🚆 🏥 🏦 🏪 🎓 📚 🎵 🎬 ⚽ 🌞 🌧️ 🌸'.split(' ')
};
let emojiCtx=null, emojiCat='常用';
function addSticker(em){
  const cn=centerWorld(), n=[...items.values()].filter(i=>i.kind==='sticker').length;
  const it={id:uuid(),kind:'sticker',text:em,x:Math.round(cn.x-36+((n%6)-2.5)*22),y:Math.round(cn.y-36+((n%6)-2.5)*18),w:72,h:72,color:0,z:++zTop,parent:null,collapsed:false,due:'',remind:0,done:false,urls:[],img:'',created:Date.now()};
  tx('貼上貼紙',()=>put('item',it)); sel=new Set([it.id]); selRel=null; renderAll();
}
function setIcon(ids,em){
  const list=ids.map(id=>items.get(id)).filter(i=>i&&(i.kind==='note'||i.kind==='group')); if(!list.length) return;
  tx(em?'設定圖示':'移除圖示',()=>list.forEach(i=>upd(i.id,{icon:em||''}))); if(edId) openEditor(edId);
}
function openEmoji(ctx){
  emojiCtx=ctx; const pop=$('#emojiPop'); pop.textContent=''; $('#alignPop').classList.remove('on'); $('#layerPop').classList.remove('on');
  const title=ctx.mode==='sticker'?'貼紙（點一下貼到畫面中央，可連續加入）':ctx.mode==='replace'?'換成別的貼紙':'選擇圖示（會顯示在便條／群組上）';
  pop.append(h('div',{class:'ttl'},h('span',{text:title}),h('button',{class:'lnk',text:'✕ 關閉',onclick:()=>closeEmoji()})));
  const tabs=h('div',{class:'etabs'}); Object.keys(EMOJI).forEach(k=>tabs.append(h('button',{class:'chipb'+(k===emojiCat?' on':''),text:k,onclick:()=>{ emojiCat=k; openEmoji(ctx) }})));
  const grid=h('div',{class:'egrid'}); EMOJI[emojiCat].forEach(em=>grid.append(h('button',{text:em,'aria-label':em,onclick:()=>pick(em)})));
  const cu=h('input',{type:'text',placeholder:'也可以貼上任何表情或文字',maxlength:8,'aria-label':'自訂表情'});
  const add=()=>{ const v=cu.value.trim(); if(v){ pick(Array.from(v).slice(0,4).join('')); cu.value='' } };
  cu.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){ e.preventDefault(); add() } });
  pop.append(tabs,grid,h('div',{class:'frow'},cu,h('button',{class:'btn',text:'加入',onclick:add})));
  if(ctx.mode==='icon') pop.append(h('div',{class:'frow'},h('button',{class:'btn',text:'移除圖示',onclick:()=>{ setIcon(ctx.ids,''); closeEmoji() }})));
  pop.classList.add('on'); popAnchor(pop);
}
function pick(em){
  const c=emojiCtx; if(!c) return;
  if(c.mode==='sticker') addSticker(em);
  else if(c.mode==='replace'){ tx('換貼紙',()=>c.ids.forEach(id=>{ const i=items.get(id); if(i&&i.kind==='sticker') upd(id,{text:em}) })); closeEmoji() }
  else{ setIcon(c.ids,em); closeEmoji() }
}
function closeEmoji(){ $('#emojiPop').classList.remove('on'); emojiCtx=null; $('#bSticker').classList.remove('on') }
$('#bSticker').onclick=()=>{ if($('#emojiPop').classList.contains('on')&&emojiCtx&&emojiCtx.mode==='sticker'){ closeEmoji(); return } $('#bSticker').classList.add('on'); openEmoji({mode:'sticker'}) };
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#emojiPop,#bSticker,#sel,#modal')&&$('#emojiPop').classList.contains('on')) closeEmoji();
  if(!e.target.closest('#alignPop,#layerPop,#sel')){ $('#alignPop').classList.remove('on'); $('#layerPop').classList.remove('on') }
});

/* ---------- 點擊 ---------- */
function tapItem(id,target){
  const it=items.get(id); if(!it) return;
  const u=target&&target.closest&&target.closest('[data-url]'); if(u){ openUrl(u.dataset.url); return }
  const fc=target&&target.closest&&target.closest('[data-file]'); if(fc){ const [nid,fid]=fc.dataset.file.split('|'); previewFile(nid,fid); return }
  if(target&&target.closest&&target.closest('[data-act=toggle]')){ toggleCollapse(id); return }
  if(linkFrom){ const from=linkFrom; setLinkFrom(null); if(from!==id) toggleRel(from,id); sel=new Set([id]); selRel=null; renderAll(); return }
  if(downMods.multi){ if(sel.has(id)) sel.delete(id); else sel.add(id); selRel=null; }
  else if(it.kind==='draw'||it.kind==='sticker'){ sel=new Set([id]); selRel=null; }
  else if(sel.size===1&&sel.has(id)){
    if(target&&target.classList&&target.classList.contains('im')&&imgUrl(it.img)){ openLightbox(it.img); return }
    openEditor(id); return;
  }else{ sel=new Set([id]); selRel=null; }
  renderAll();
}
function tapBg(t){
  const lk=t&&t.closest&&t.closest('[data-link]');
  if(lk){ const rid=lk.getAttribute('data-link'); if(selRel===rid&&!downMods.multi){ editRelLabel(rid); return } selRel=rid; sel=new Set(); }
  else{ if(!downMods.multi||(!multiMode&&!downMods.shift)){ sel=new Set(); selRel=null; } if(linkFrom) setLinkFrom(null); }
  renderAll();
}
function editRelLabel(rid){
  const r=rels.get(rid); if(!r) return;
  dialog({title:'關聯標籤',value:r.label,placeholder:'例如：依賴、參考、同一件事',max:30,onOk:v=>tx('關聯標籤',()=>{ touch('rel',rid); r.label=v; })});
}

/* =====================================================================
   選取工具列（依選取內容變化）
   ===================================================================== */
function updateSel(){
  const bar=$('#sel'); bar.textContent=''; document.body.classList.remove('hasSel');
  $('#bUndo').disabled=!undoS.length; $('#bRedo').disabled=!redoS.length;
  if(tab!=='board'){ bar.style.display='none'; $('#alignPop').classList.remove('on'); return }
  const b=(t,fn,cls,title)=>bar.append(h('button',{class:cls||'',text:t,title:title||'',onclick:fn}));
  if(selRel){
    const r=rels.get(selRel); if(!r){ bar.style.display='none'; return }
    bar.style.display='flex'; document.body.classList.add('hasSel');
    bar.append(h('span',{class:'cntl',text:'關聯'}));
    b('✎ 標籤',()=>editRelLabel(selRel));
    b(r.directed?'↔ 取消箭頭':'→ 加箭頭',()=>tx('關聯箭頭',()=>{touch('rel',selRel);r.directed=!r.directed}));
    if(r.directed) b('⇄ 反向',()=>tx('關聯反向',()=>{touch('rel',selRel);const t=r.a;r.a=r.b;r.b=t}));
    b('🗑 刪除關聯',()=>{ const id=selRel; tx('刪除關聯',()=>del('rel',id)); selRel=null; renderAll(); toast('已刪除關聯',{action:'復原',fn:undo}); },'danger');
    return;
  }
  const arr=[...sel].map(id=>items.get(id)).filter(Boolean);
  if(!arr.length){ bar.style.display='none'; $('#alignPop').classList.remove('on'); $('#layerPop').classList.remove('on'); return }
  bar.style.display='flex'; document.body.classList.add('hasSel');
  const ids=arr.map(i=>i.id), notes=arr.filter(i=>i.kind==='note'), groups=arr.filter(i=>i.kind==='group');
  if(alignTargets().length<2) $('#alignPop').classList.remove('on');
  const layerBtn=()=>b('🗂 圖層',()=>toggleLayerPop(),'','調整前後順序');
  const iconBtn=()=>{ const t=arr.filter(i=>i.kind==='note'||i.kind==='group'); if(t.length) b('😀 圖示',()=>openEmoji({mode:'icon',ids:t.map(i=>i.id)}),'','在便條／群組上加一個小圖示') };
  if(arr.length===1){
    const it=arr[0];
    if(it.kind==='sticker'){
      b('🎯 定位',()=>fitSelection(),'','把畫面移到這裡'); b('😀 換貼紙',()=>openEmoji({mode:'replace',ids}),'','換成別的貼紙；拖右下角圓點可放大縮小'); layerBtn(); b('🗑 刪除貼紙',()=>deleteItems(ids),'danger');
    }else if(it.kind==='draw'){
      b('🎯 定位',()=>fitSelection(),'','把畫面移到這裡'); layerBtn(); b('🎨 換色',()=>cycleColor(ids)); b('🗑 刪除筆跡',()=>deleteItems(ids),'danger');
    }else if(it.kind==='group'){
      b('✎ 命名',()=>openEditor(it.id));
      b('🎯 聚焦',startFocus,'','只留下這個群組，其他變暗並移到這裡（Shift+F）');
      b('🔗 關聯',()=>startLink(it.id));
      b(it.collapsed?'▸ 展開':'▾ 收合',()=>toggleCollapse(it.id));
      if(!it.collapsed){ b('⤢ 貼合內容',()=>fitGroup(it.id),'','框線縮到剛好包住內容'); b('▦ 整齊排列',()=>arrangeGroup(it.id),'','依群組寬度把便條排整齊，框線貼合內容'); }
      iconBtn(); layerBtn();
      b('🎨 換色',()=>cycleColor(ids));
      b('⊟ 解散群組',()=>ungroup(it.id),'','解散群組：便條保留，只移除外框');
      b('🗑 刪除（含內容）',()=>deleteItems(ids),'danger');
    }else{
      b('✎ 編輯',()=>openEditor(it.id));
      b('🎯 聚焦',startFocus,'','只留下這張和它的關聯，其他變暗並移到這裡（Shift+F）');
      b('🔗 關聯',()=>startLink(it.id));
      b('🌐 網址',()=>openEditor(it.id,'url'));
      iconBtn(); layerBtn();
      b('🎨 換色',()=>cycleColor(ids));
      b(it.done?'↩ 未完成':'✓ 完成',()=>tx('完成',()=>upd(it.id,{done:!it.done})));
      if(it.parent) b('⤴ 移出群組',()=>leaveGroup(ids));
      b('🗑 刪除',()=>deleteItems(ids),'danger');
    }
  }else{
    bar.append(h('span',{class:'cntl',text:'已選 '+arr.length+' 項'}));
    b('🎯 聚焦',startFocus,'','只留下選取的項目與它們的關聯，其他變暗（Shift+F）');
    if(notes.length>=2) b('▢ 群組',groupSelected,'','把選取的便條放進同一個群組（G）');
    if(alignTargets().length>=2) b('⫶ 對齊',()=>toggleAlignPop(),'','對齊與平均分佈');
    if(arr.length===2&&!arr.some(i=>i.kind==='draw')) b('🔗 關聯這兩項',()=>{ toggleRel(arr[0].id,arr[1].id); renderAll() });
    if(notes.some(n=>n.parent)) b('⤴ 移出群組',()=>leaveGroup(ids));
    if(notes.length) b('✓ 完成',()=>{ const all=notes.every(n=>n.done); tx('完成',()=>notes.forEach(n=>upd(n.id,{done:!all}))) });
    iconBtn(); layerBtn();
    b('🎨 換色',()=>cycleColor(ids));
    b('🗑 刪除',()=>deleteItems(ids),'danger');
    b('✕ 取消選取',()=>{sel=new Set();renderAll()});
  }
}
function cycleColor(ids){ const f=items.get(ids[0]); const nc=((f.color||0)+1)%6; tx('換色',()=>ids.forEach(id=>upd(id,{color:nc}))); }
function startLink(id){ setLinkFrom(id); renderAll(); }

/* =====================================================================
   編輯視窗
   ===================================================================== */
const SW_COL=['#e8c94a','#e89a84','#82b878','#7aa6d0','#a98ac9','#d9d4c6'];
let edPending=null, edT=null;
function flushEd(){ clearTimeout(edT); const id=edId; if(edPending!=null&&id&&items.has(id)){ const v=edPending; edPending=null; if(items.get(id).text!==v) tx('編輯文字',()=>upd(id,{text:v}),{key:'ed:'+id}); } edPending=null; }
function openEditor(id,focus){
  const it=items.get(id); if(!it) return; flushEd(); edId=id;
  const isG=it.kind==='group', sh=$('#sheet'), sc=sh.scrollTop; sh.textContent='';
  const ta=h('textarea',{id:'edText','aria-label':isG?'群組名稱':'內容',placeholder:isG?'群組名稱':'內容（Ctrl+Enter 完成）',maxlength:isG?60:4000}); ta.value=it.text||'';
  ta.addEventListener('input',()=>{ edPending=ta.value; clearTimeout(edT); edT=setTimeout(flushEd,450); });
  ta.addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();closeEditor()} });
  if(isG) ta.style.minHeight='56px';
  A(sh,ta);
  const rebuild=()=>openEditor(id);
  const keyed=(label,fn)=>tx(label,fn,{key:'ed:'+id});
  if(!isG){
    // 網址
    const ul=h('div',{class:'ulist'});
    (it.urls||[]).forEach((u,i)=>ul.append(h('div',{class:'it'},h('a',{href:u,target:'_blank',rel:'noopener noreferrer',title:u,text:'🔗 '+domainOf(u)+'  '+u.replace(/^https?:\/\/(www\.)?[^/]+/,'').slice(0,40)}),
      h('button',{'aria-label':'移除網址',text:'✕',onclick:()=>{ tx('移除網址',()=>upd(id,{urls:it.urls.filter((_,j)=>j!==i)})); rebuild(); }}))));
    const ui=h('input',{type:'url',id:'edUrl',placeholder:'貼上網址，Enter 加入',inputmode:'url','aria-label':'新增網址'});
    const addU=()=>{ const n=normUrl(ui.value); if(!ui.value.trim()) return; if(!n){ toast('這不是有效的網址'); return } if((it.urls||[]).indexOf(n)>=0){ toast('這個網址已經加過了'); return }
      flushEd(); tx('加入網址',()=>upd(id,{urls:[...(it.urls||[]),n]})); rebuild(); setTimeout(()=>{const e=$('#edUrl'); if(e) e.focus()},30); };
    ui.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();addU()} });
    A(sh,h('div',{class:'fr'},h('label',{text:'網址'}),ui,h('button',{class:'btn',text:'加入',onclick:addU})),(it.urls&&it.urls.length)?h('div',{class:'fr'},ul):null);
    // 日期
    const p=(it.due||'').split('T');
    const dI=h('input',{type:'date',id:'edDate','aria-label':'日期',value:p[0]||''}), tI=h('input',{type:'time',id:'edTime','aria-label':'時間',value:p[1]||''});
    const setDue=()=>{ const d=dI.value,t=tI.value; if(!d) tI.value=''; keyed('設定日期',()=>upd(id,{due:d?(t?d+'T'+t:d):''})); };
    dI.onchange=setDue; tI.onchange=setDue;
    A(sh,h('div',{class:'fr'},h('label',{text:'日期'}),dI,tI,h('button',{class:'btn',text:'清除',onclick:()=>{dI.value='';tI.value='';setDue()}})));
    const sI=h('input',{type:'date',id:'edStart','aria-label':'開始日',value:it.start||''});
    sI.onchange=()=>{ const v=sI.value, d=(it.due||'').slice(0,10); if(v&&d&&v>d){ toast('開始日晚於結束日，已調整為同一天'); sI.value=d } keyed('設定開始日',()=>upd(id,{start:sI.value||''})) };
    A(sh,h('div',{class:'fr'},h('label',{text:'開始日'}),sI,h('button',{class:'btn',text:'清除',onclick:()=>{sI.value='';sI.onchange()}}),h('span',{class:'hint2',style:'padding:0',text:'設了會出現在「時程」'})));
    const rs=h('select',{id:'edRemind','aria-label':'提醒'});
    [['-1','不提醒'],['0','準時（只有日期＝當天 9:00）'],['10','10 分鐘前'],['60','1 小時前'],['1440','1 天前'],['4320','3 天前'],['10080','1 週前']].forEach(([v,t])=>rs.append(h('option',{value:v,text:t})));
    rs.value=String(it.remind==null?0:it.remind); rs.onchange=()=>keyed('設定提醒',()=>upd(id,{remind:+rs.value}));
    A(sh,h('div',{class:'fr'},h('label',{text:'提醒'}),rs));
    // 群組
    const groups=[...items.values()].filter(g=>g.kind==='group');
    if(groups.length){
      const gs=h('select',{id:'edGroup','aria-label':'所在群組'},h('option',{value:'',text:'（不在任何群組）'}));
      groups.forEach(g=>gs.append(h('option',{value:g.id,text:titleOf(g)})));
      gs.value=it.parent||''; gs.onchange=()=>{ flushEd(); const n=items.get(id); tx(gs.value?'加入群組':'移出群組',()=>{ if(gs.value) placeInGroup(n,gs.value); else setParent(n,null) }); rebuild(); };
      A(sh,h('div',{class:'fr'},h('label',{text:'群組'}),gs));
    }
  }else{
    const col=h('input',{type:'checkbox',id:'edCol'}); col.checked=!!it.collapsed; col.onchange=()=>keyed('收合群組',()=>upd(id,{collapsed:col.checked}));
    A(sh,h('div',{class:'fr'},h('label',{text:'收合'}),h('label',{style:'display:flex;gap:6px;align-items:center;color:var(--ink)'},col,'收合成一條，隱藏裡面的便條')),
      h('div',{class:'fr'},h('label',{text:'內容'}),h('span',{text:kids(id).length+' 張便條'}),h('button',{class:'btn',text:'貼合內容',onclick:()=>{flushEd();fitGroup(id)}})));
  }
  // 圖示
  A(sh,h('div',{class:'fr'},h('label',{text:'圖示'}),h('button',{class:'btn',text:it.icon?(it.icon+'　更換'):'＋ 加小圖示',onclick:()=>{ flushEd(); openEmoji({mode:'icon',ids:[id]}) }}),it.icon?h('button',{class:'btn',text:'移除',onclick:()=>{ flushEd(); setIcon([id],'') }}):null));
  // 顏色
  const swb=h('span',{style:'display:flex;gap:8px;flex-wrap:wrap'});
  SW_COL.forEach((c,i)=>swb.append(h('button',{class:'sw'+((it.color||0)===i?' on':''),style:'background:'+c,'aria-label':'顏色 '+(i+1),onclick:()=>{ tx('換色',()=>upd(id,{color:i})); swb.querySelectorAll('.sw').forEach((s,j)=>s.classList.toggle('on',j===i)); }})));
  A(sh,h('div',{class:'fr'},h('label',{text:'顏色'}),swb));
  // 關聯
  const rl=h('div',{class:'rlist'}); let rc=0;
  rels.forEach((r,rid)=>{ if(r.a!==id&&r.b!==id) return; rc++; const oid=r.a===id?r.b:r.a, o=items.get(oid); if(!o) return;
    const arrow=r.directed?(r.a===id?'→ ':'← '):'↔ ';
    rl.append(h('div',{class:'it'},h('span',{text:arrow+titleOf(o).slice(0,28)+(r.label?'（'+r.label+'）':'')}),
      h('button',{'aria-label':'跳到這個項目',title:'跳到',text:'↗',onclick:()=>{closeEditor();focusItem(oid)}}),
      h('button',{'aria-label':'移除關聯',title:'移除關聯',text:'✕',onclick:()=>{ tx('取消關聯',()=>del('rel',rid)); rebuild(); }}))); });
  A(sh,h('div',{class:'fr'},h('label',{text:'關聯'}),h('button',{class:'btn',text:'＋ 新增關聯',onclick:()=>{ closeEditor(); sel=new Set([id]); startLink(id); }})), rc?h('div',{class:'fr'},rl):null);
  // 附件
  if(!isG){
    const fl=h('div',{class:'flist'});
    (it.files||[]).forEach(f=>fl.append(h('div',{class:'it'},h('span',{class:'fn',text:fileIcon(f)+' '+f.name,title:f.name}),h('span',{class:'fs',text:fmtSize(f.size)}),
      h('button',{title:'預覽','aria-label':'預覽',text:'👁',onclick:()=>previewFile(id,f.id)}),
      h('button',{title:'下載','aria-label':'下載',text:'⬇',onclick:()=>downloadFile(f)}),
      h('button',{title:'移除','aria-label':'移除附件',text:'✕',onclick:()=>{ tx('移除附件',()=>upd(id,{files:(it.files||[]).filter(x=>x.id!==f.id)})); rebuild(); }}))));
    A(sh,h('div',{class:'fr'},h('label',{text:'附件'}),h('button',{class:'btn',text:'＋ 附加檔案',onclick:()=>{ flushEd(); attachTo=id; $('#fileAny').click() }}),h('span',{class:'hint2',style:'padding:0',text:'Excel／Word／PPT／PDF／圖片…'})),(it.files&&it.files.length)?h('div',{class:'fr'},fl):null);
  }
  // 圖片
  if(!isG&&it.img){
    const im=h('img',{id:'edImg',alt:''}); const u=imgUrl(it.img); if(u) im.src=u; im.style.display='block';
    A(sh,im,h('div',{class:'fr'},h('button',{class:'btn',text:'移除圖片',onclick:()=>{ tx('移除圖片',()=>upd(id,{img:''})); rebuild(); }})));
  }
  // 底部
  const act=h('div',{class:'fr',style:'justify-content:space-between;margin-top:16px'});
  const left=h('span',{style:'display:flex;gap:8px;flex-wrap:wrap'});
  if(isG){ left.append(h('button',{class:'btn',text:'解散群組',onclick:()=>{closeEditor();ungroup(id)}}),h('button',{class:'btn danger',text:'刪除（含內容）',onclick:()=>{closeEditor();deleteItems([id])}})); }
  else left.append(h('button',{class:'btn danger',text:'刪除',onclick:()=>{closeEditor();deleteItems([id])}}));
  act.append(left,h('button',{class:'btn pri',text:'完成',onclick:closeEditor})); A(sh,act);
  $('#modal').classList.add('on'); sh.scrollTop=sc;
  if(focus==='url'){ setTimeout(()=>{const e=$('#edUrl'); if(e) e.focus()},40); }
  else if(!('ontouchstart' in window)&&!sc) setTimeout(()=>{ta.focus(); if(isG) ta.select()},40);
}
function closeEditor(){ flushEd(); $('#modal').classList.remove('on'); edId=null; renderAll(); }
$('#modal').addEventListener('pointerdown',e=>{ if(e.target.id==='modal') closeEditor() });
function openLightbox(path){ const u=imgUrl(path); if(!u) return; $('#lbImg').src=u; $('#lb').classList.add('on') }
$('#lb').onclick=()=>$('#lb').classList.remove('on');

/* =====================================================================
   清單與提醒
   ===================================================================== */
function urlChips(c){ return (c.urls&&c.urls.length)?h('div',{class:'urls'},c.urls.map(u=>h('span',{class:'u',title:u,text:'🔗 '+domainOf(u),onclick:ev=>{ev.stopPropagation();openUrl(u)}}))):null }
function rowEl(id,c,inGroup){
  const k=cd(c), src=imgUrl(c.img), colors=SW_COL;
  const body=h('div',{class:'body',onclick:()=>openEditor(id)},h('div',{class:'t',text:titleOf(c)===(c.text||'').split('\n')[0].trim()||!c.text?(c.text||titleOf(c)):c.text}),urlChips(c),
    (c.files&&c.files.length)?h('div',{class:'urls'},h('span',{class:'u',text:'📎 '+c.files.length+' 個附件'})):null,
    k?h('div',{class:'due','data-s':k.state,text:'📅 '+fmtDue(c)+' · '+k.text}):null);
  const acts=h('div',{class:'acts'},
    h('button',{title:c.done?'取消完成':'完成','aria-label':c.done?'取消完成':'完成',text:c.done?'↩':'✓',onclick:()=>tx('完成',()=>upd(id,{done:!c.done}))}),
    h('button',{title:'在白板上顯示','aria-label':'在白板上顯示',text:'📍',onclick:()=>focusItem(id)}));
  return h('div',{class:'row'+(c.done?' done':'')+(inGroup?' in':''),'data-id':id},h('div',{class:'bar',style:'background:'+colors[c.color||0]}),
    (c.img&&src)?h('img',{class:'thumb',src,alt:''}):null,body,acts);
}
function renderList(){
  const box=$('#listBox'); box.textContent='';
  const q=$('#q').value.trim().toLowerCase();
  const test=c=>{ if(filter==='todo'&&!(c.due&&!c.done)) return false; if(filter==='done'&&!c.done) return false;
    if(q&&((c.text||'')+' '+(c.urls||[]).join(' ')).toLowerCase().indexOf(q)<0) return false; return true };
  const notes=[...items.values()].filter(i=>i.kind==='note'), groups=[...items.values()].filter(i=>i.kind==='group').sort((a,b)=>a.created-b.created);
  const searching=!!q||filter!=='all', sortFn=(a,b)=>((a.done?1:0)-(b.done?1:0))||((b.created||0)-(a.created||0)); let shown=0;
  groups.forEach(g=>{ const ms=notes.filter(n=>n.parent===g.id&&test(n)).sort(sortFn); if(searching&&!ms.length) return; shown++;
    box.append(h('div',{class:'gh'},h('span',{text:'▢ '+titleOf(g)}),h('small',{text:ms.length+' 項'}),h('button',{class:'chipb',text:'📍 在白板',onclick:()=>focusItem(g.id)})));
    ms.forEach(n=>box.append(rowEl(n.id,n,true))); });
  const rest=notes.filter(n=>!n.parent&&test(n)).sort(sortFn);
  if(rest.length){ if(groups.length&&shown) box.append(h('div',{class:'gh'},h('span',{text:'未分組'}))); rest.forEach(n=>box.append(rowEl(n.id,n,false))); shown+=rest.length; }
  if(!shown) box.append(h('div',{class:'none',text:searching?'找不到符合的內容':'還沒有內容\n在下方輸入就能開始'}));
}
function urgentList(){ const out=[]; items.forEach((c,id)=>{ if(c.kind==='note'&&c.due&&!c.done){const k=cd(c); if(k&&k.urgent) out.push([id,c])} }); return out; }
function dueMs(c){const p=c.due.split('T');return new Date(p[0]+'T'+(p[1]||'23:59')).getTime()}
function renderRem(){
  const box=$('#remBox'); box.textContent='';
  const dated=[...items.entries()].filter(([id,c])=>c.kind==='note'&&c.due&&!c.done).sort((a,b)=>dueMs(a[1])-dueMs(b[1]));
  const over=[],today=[],next=[];
  dated.forEach(e=>{const k=cd(e[1]); if(k.state==='over')over.push(e); else if(k.urgent)today.push(e); else next.push(e)});
  const sect=(t,a)=>{ if(!a.length)return; box.append(h('div',{class:'sect',text:t+'（'+a.length+'）'})); a.forEach(([id,c])=>box.append(rowEl(id,c,false))) };
  sect('已逾期',over); sect('今天／即將到',today); sect('接下來',next);
  if(!dated.length) box.append(h('div',{class:'none',text:'還沒有設定日期的項目。\n輸入「明天 下午3點 交報告」或按 📅 就會出現在這裡。'}));
  const done=[...items.entries()].filter(([id,c])=>c.kind==='note'&&c.due&&c.done);
  if(done.length){ box.append(h('div',{class:'sect',text:'已完成的日期項目（'+done.length+'）'})); done.slice(0,10).forEach(([id,c])=>box.append(rowEl(id,c,false))) }
  const nh=$('#notiHint'); nh.textContent='';
  nh.append(h('div',{text:'提醒會在「這個頁面開著」時跳出（含分頁標題閃動）。頁面關閉後不會主動通知。'}));
  if('Notification' in window&&Notification.permission==='default') nh.append(h('button',{class:'btn',text:'允許系統通知',onclick:async()=>{try{await Notification.requestPermission()}catch(e){} renderRem()}}));
  else if('Notification' in window&&Notification.permission==='granted') nh.append(h('div',{text:'系統通知：已允許'}));
}
function renderBanner(){
  const u=urgentList(), b=$('#banner'), bd=$('#badge');
  if(u.length){ const o=u.filter(([id,c])=>cd(c).state==='over').length;
    b.style.display='block'; b.textContent='⏰ '+(o?o+' 項已逾期':'')+(o&&u.length-o?'，':'')+(u.length-o?(u.length-o)+' 項今天要處理':'')+'　點此查看';
    bd.style.display='block'; bd.textContent=u.length; document.title='('+u.length+') 隨手板';
  }else{ b.style.display='none'; bd.style.display='none'; document.title='隨手板'; }
}
$('#banner').onclick=()=>setTab('rem');
function renderAll(){
  renderBoard(); if(tab==='list')renderList(); if(tab==='rem')renderRem(); if(tab==='gantt'&&!gDrag)renderGantt(); renderBanner(); updateSel(); setStatus(); if(findOn) paintFindList();
  if(edId&&!items.has(edId)){ $('#modal').classList.remove('on'); edId=null; }
}
applyTheme(); applyBg(); paintPenBar();
if(window.matchMedia&&matchMedia('(pointer:coarse)').matches) $('#capIn').placeholder='隨手記…';
$('#bFind').onclick=()=>setFind();
$('#findX').onclick=()=>setFind(false);
$('#findIn').addEventListener('input',e=>{ findQ=e.target.value; findAct=0; paintFindList(); renderBoard() });
$('#findIn').addEventListener('keydown',e=>{
  const L=$('#findList')._list||[];
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); if(L.length){ findAct=(findAct+(e.key==='ArrowDown'?1:L.length-1))%L.length; paintFindList(); const a=document.querySelector('#findList .act'); if(a) a.scrollIntoView({block:'nearest'}) } }
  else if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){ e.preventDefault(); if(L[findAct]){ focusItem(L[findAct].id); if(matchMedia('(pointer:coarse)').matches) $('#findIn').blur() } }
  else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); setFind(false) }
});
document.querySelectorAll('#findPop .chipb').forEach(b=>b.onclick=()=>{ findFilter=b.dataset.ff; document.querySelectorAll('#findPop .chipb').forEach(x=>x.classList.toggle('on',x===b)); findAct=0; paintFindList(); renderBoard() });
$('#findAll').onclick=()=>{ const L=$('#findList')._list||[]; if(!L.length){ fitAll(); return } let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; L.forEach(it=>{ const r=rectOf(visOf(it)); x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.w);y1=Math.max(y1,r.y+r.h) }); tweenView(viewForRect(x0,y0,x1,y1,1.2,150)) };
$('#focusEnd').onclick=endFocus;
/* =====================================================================
   時程（甘特圖）：用便條的「開始日」＋「日期」畫出來，群組＝泳道
   ===================================================================== */
const GZ={week:{w:34,name:'週'},month:{w:14,name:'月'},quarter:{w:5,name:'季'}};
let gZoom=GZ[LS.get('sh.gz')]?LS.get('sh.gz'):'week', gDrag=null, gLo=0, gShowDone=LS.get('sh.gd')!=='0', gCasc=LS.get('sh.gc')==='1', gTrayOpen=LS.get('sh.gt')!=='0';
const dnOf=s=>{ const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(s||''); return m?Math.round(Date.UTC(+m[1],+m[2]-1,+m[3])/864e5):null };
const fromDn=n=>{ const d=new Date(n*864e5); return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate()) };
const mdOf=n=>{ const d=new Date(n*864e5); return (d.getUTCMonth()+1)+'/'+d.getUTCDate() };
const todayDn=()=>dnOf(ymd(new Date()));
const gLab=()=>window.innerWidth<560?112:176;
function gSpan(c){ // → {s,e,ms}（ms＝只有單一日期的里程碑）
  const s=dnOf(c.start), e=dnOf(c.due); if(s==null&&e==null) return null;
  if(s!=null&&e!=null) return {s:Math.min(s,e),e:Math.max(s,e),ms:false};
  if(e!=null) return {s:e,e:e,ms:true};
  return {s:s,e:s,ms:false,open:true};
}
/* 相依：有箭頭的關聯 A→B ＝ A 做完 B 才能開始 */
function depList(){ const out=[]; rels.forEach(r=>{ if(!r.directed) return; const A=items.get(r.a), B=items.get(r.b); if(!A||!B||A.kind!=='note'||B.kind!=='note') return; const ga=gSpan(A), gb=gSpan(B); if(!ga||!gb) return;
  out.push({a:r.a,b:r.b,ga,gb,bad:ga.ms?gb.s<ga.e:gb.s<=ga.e}) }); return out }
function shiftDate(str,n){ if(!str) return str; const tm=str.length>10?str.slice(10):''; return fromDn(dnOf(str)+n)+tm }
function cascade(rootId){ // 需在 tx 內呼叫：把會撞到的後續項目往後推（只往後，不往前拉）
  const q=[rootId], seen=new Map(); let n=0;
  while(q.length&&n++<300){ const a=q.shift(), A=items.get(a), ga=A&&gSpan(A); if(!ga) continue;
    rels.forEach(r=>{ if(!r.directed||r.a!==a) return; const B=items.get(r.b); if(!B||B.kind!=='note'||B.done) return; const gb=gSpan(B); if(!gb) return;
      const need=ga.ms?ga.e:ga.e+1, d=need-gb.s; if(d<=0) return; if((seen.get(B.id)||0)>5) return; seen.set(B.id,(seen.get(B.id)||0)+1);
      touch('item',B.id); if(B.start) B.start=shiftDate(B.start,d); if(B.due) B.due=shiftDate(B.due,d); q.push(B.id) }) }
}
function fixAllDeps(){
  const ids=[...new Set(depList().filter(d=>d.bad).map(d=>d.a))].sort((x,y)=>gSpan(items.get(x)).e-gSpan(items.get(y)).e);
  if(!ids.length) return; tx('相依順延',()=>ids.forEach(cascade)); renderAll(); toast('已把衝突的項目往後順延',{action:'復原',fn:undo});
}
function renderGantt(){
  const root=$('#gBox'), sc=$('#gScroll'), keepL=sc.scrollLeft, keepT=sc.scrollTop; root.textContent='';
  const notes=[...items.values()].filter(c=>c.kind==='note');
  const allS=notes.filter(c=>gSpan(c)), sched=allS.filter(c=>gShowDone||!c.done), uns=notes.filter(c=>!gSpan(c)&&!c.done);
  paintSum(notes);
  $('#gEmpty').style.display=(allS.length||uns.length)?'none':'block'; root.style.display=(allS.length||uns.length)?'block':'none';
  if(!allS.length&&!uns.length) return;
  const dw=GZ[gZoom].w, T=todayDn(); let lo=T-7, hi=T+28;
  allS.forEach(c=>{ const g=gSpan(c); lo=Math.min(lo,g.s-7); hi=Math.max(hi,g.e+21) });
  const minSpan=gZoom==='quarter'?150:gZoom==='month'?70:28; if(hi-lo<minSpan) hi=lo+minSpan;
  const dow=n=>(new Date(n*864e5).getUTCDay()+6)%7; lo-=dow(lo); gLo=lo;
  const days=hi-lo+1, TW=days*dw, LAB=gLab(), RH=32, HH=48;
  const lanes=[], byG=new Map();
  [...items.values()].filter(g=>g.kind==='group').sort((a,b)=>(a.y-b.y)||(a.x-b.x)).forEach(g=>{ const L={g,rows:[],all:[]}; byG.set(g.id,L); lanes.push(L) });
  const free={g:null,rows:[],all:[]}; lanes.push(free);
  allS.forEach(c=>{ const L=(c.parent&&byG.get(c.parent))||free; L.all.push(c); if(gShowDone||!c.done) L.rows.push(c) });
  lanes.forEach(L=>L.rows.sort((a,b)=>gSpan(a).s-gSpan(b).s||(a.created-b.created)));
  const deps=depList(), badB=new Set(deps.filter(d=>d.bad).map(d=>d.b));
  const inner=h('div',{id:'gInner',style:'width:'+(LAB+TW)+'px'}); root.append(inner);
  const head=h('div',{class:'ghd',style:'height:'+HH+'px'});
  const corner=h('div',{class:'gcorner',style:'width:'+LAB+'px;height:'+HH+'px',text:'項目'}), tl=h('div',{class:'gtlh',style:'width:'+TW+'px;height:'+HH+'px'});
  for(let n=lo;n<=hi;){ const d=new Date(n*864e5), y=d.getUTCFullYear(), m=d.getUTCMonth(), next=Math.round(Date.UTC(y,m+1,1)/864e5), e=Math.min(hi+1,next);
    tl.append(h('div',{class:'gm',style:'left:'+(n-lo)*dw+'px;width:'+(e-n)*dw+'px',text:(e-n)*dw>50?(y+'年'+(m+1)+'月'):''})); n=e; }
  for(let n=lo;n<=hi;n++){
    const d=new Date(n*864e5), wd=d.getUTCDay(), dd=d.getUTCDate();
    if(gZoom==='week') tl.append(h('div',{class:'gt'+((wd===0||wd===6)?' we':'')+(n===T?' td':''),style:'left:'+(n-lo)*dw+'px;width:'+dw+'px',text:String(dd)}));
    else if(gZoom==='month'){ if(wd===1) tl.append(h('div',{class:'gt',style:'left:'+(n-lo)*dw+'px;width:'+dw*7+'px',text:mdOf(n)})) }
    else if(dd===1) tl.append(h('div',{class:'gt',style:'left:'+(n-lo)*dw+'px;width:'+dw*28+'px',text:(d.getUTCMonth()+1)+'月'}));
  }
  head.append(corner,tl); inner.append(head);
  let rowN=0; const pos=new Map();
  const mkRow=cls=>h('div',{class:'grow '+cls,style:'height:'+RH+'px'});
  const noteLabel=(c,extra)=>h('div',{class:'glab it'+(c.done?' done':''),style:'width:'+LAB+'px',title:titleOf(c)},h('span',{class:'gn',text:titleOf(c),onclick:()=>openEditor(c.id)}),extra||null,
    h('button',{class:'gp',title:'在白板上顯示','aria-label':'在白板上顯示',text:'📍',onclick:()=>{ setTab('board'); focusItem(c.id) }}));
  lanes.forEach(L=>{ if(!L.rows.length) return;
    // 進度：群組內所有便條（含還沒排程的）
    const kidsAll=L.g?notes.filter(n=>n.parent===L.g.id):L.all, dn_=kidsAll.filter(n=>n.done).length, tot=kidsAll.length, pct=tot?Math.round(dn_*100/tot):0;
    const gr=mkRow('lane'), gl=h('div',{class:'glab',style:'width:'+LAB+'px',title:(L.g?titleOf(L.g):'（未分組）')+'：'+dn_+'/'+tot+' 完成'},
      h('b',{text:(L.g?((L.g.icon?L.g.icon+' ':'')+titleOf(L.g)):'（未分組）')}),h('span',{class:'gc',text:dn_+'/'+tot}),h('i',{class:'gpb'},h('u',{style:'width:'+pct+'%'})));
    const gt=h('div',{class:'gtl',style:'width:'+TW+'px'});
    if(L.all.length){ let s0=1e9,e0=-1e9; L.all.forEach(c=>{ const g=gSpan(c); s0=Math.min(s0,g.s); e0=Math.max(e0,g.e) });
      gt.append(h('div',{class:'gsum',title:(L.g?titleOf(L.g):'（未分組）')+'　'+mdOf(s0)+' ～ '+mdOf(e0)+'　'+pct+'% 完成',style:'left:'+(s0-lo)*dw+'px;width:'+Math.max(6,(e0-s0+1)*dw)+'px'},h('u',{style:'width:'+pct+'%'}))) }
    gr.append(gl,gt); inner.append(gr); rowN++;
    L.rows.forEach(c=>{ const g=gSpan(c), r=mkRow(''), bg=SW_COL[c.color||0]; pos.set(c.id,rowN);
      const tlc=h('div',{class:'gtl',style:'width:'+TW+'px'});
      const bar=h('div',{class:'gbar'+(g.ms?' ms':'')+(g.open?' open':'')+(c.done?' done':'')+((!c.done&&g.e<T)?' over':'')+(badB.has(c.id)?' conflict':''),'data-id':c.id,
        title:titleOf(c)+'\n'+(g.ms?mdOf(g.s):mdOf(g.s)+' ～ '+mdOf(g.e)+(g.open?'（還沒設結束日）':''))+(badB.has(c.id)?'\n⚠ 比前置項目還早開始':''),style:'background:'+bg});
      paintBar(bar,c,g,dw,lo);
      bar.addEventListener('pointerdown',e=>gBarDown(e,c.id,bar,g));
      tlc.append(bar); r.append(noteLabel(c),tlc); inner.append(r); rowN++; });
  });
  // 未排程
  if(uns.length){
    const tr=mkRow('lane tray'); tr.append(h('div',{class:'glab',style:'width:'+LAB+'px',onclick:()=>{ gTrayOpen=!gTrayOpen; LS.set('sh.gt',gTrayOpen?'1':'0'); renderGantt() }},
      h('b',{text:(gTrayOpen?'▾ ':'▸ ')+'未排程'}),h('span',{class:'gc',text:uns.length+''})),h('div',{class:'gtl',style:'width:'+TW+'px'},h('span',{class:'gtip',style:'left:'+Math.max(6,(T-lo)*dw)+'px',text:gTrayOpen?'在下面每一列的時間軸上拖曳（或點一下），就會排進去':'點左邊展開'})));
    inner.append(tr); rowN++;
    if(gTrayOpen) uns.slice(0,60).forEach(c=>{ const r=mkRow('unr'), g=c.parent&&byG.get(c.parent), tlc=h('div',{class:'gtl paint',style:'width:'+TW+'px'});
      tlc.addEventListener('pointerdown',e=>gPaintDown(e,c.id,tlc,dw));
      r.append(noteLabel(c,g?h('span',{class:'gg',text:(g.g.icon||'▫')}):null),tlc); inner.append(r); rowN++; });
    if(gTrayOpen&&uns.length>60) inner.append(h('div',{class:'hint2',style:'padding:6px 12px',text:'…還有 '+(uns.length-60)+' 個未排程，先處理前面的'}));
  }
  const over=h('div',{id:'gOver',style:'left:'+LAB+'px;top:'+HH+'px;width:'+TW+'px;height:'+rowN*RH+'px'});
  over.append(h('div',{class:'gtoday',style:'left:'+((T-lo)*dw+dw/2)+'px'}));
  // 相依線
  if(deps.length){
    const svg=svgEl('svg',{width:TW,height:rowN*RH,class:'gdeps'}), defs=svgEl('defs',{});
    [['gArr','var(--mute)'],['gArrR','var(--danger)']].forEach(([id,col])=>{ const m=svgEl('marker',{id,viewBox:'0 0 8 8',refX:'7',refY:'4',markerWidth:'7',markerHeight:'7',orient:'auto'}); m.append(svgEl('path',{d:'M0 0L8 4L0 8z',style:'fill:'+col})); defs.append(m) });
    svg.append(defs);
    deps.forEach(d=>{ const ra=pos.get(d.a), rb=pos.get(d.b); if(ra==null||rb==null) return;
      const x1=d.ga.ms?(d.ga.s-lo)*dw+dw/2+9:(d.ga.e-lo+1)*dw, x2=d.gb.ms?(d.gb.s-lo)*dw+dw/2-9:(d.gb.s-lo)*dw, y1=ra*RH+RH/2, y2=rb*RH+RH/2;
      let pd; if(x2>=x1+14) pd='M'+x1+' '+y1+'H'+(x1+7)+'V'+y2+'H'+(x2-1); else { const ym=y2>y1?y1+RH/2:y1-RH/2; pd='M'+x1+' '+y1+'H'+(x1+7)+'V'+ym+'H'+(x2-8)+'V'+y2+'H'+(x2-1) }
      svg.append(svgEl('path',{d:pd,class:'gdep'+(d.bad?' bad':''),'marker-end':'url(#'+(d.bad?'gArrR':'gArr')+')'})) });
    over.append(svg);
  }
  inner.append(over);
  inner.style.setProperty('--gday',(gZoom==='week'?dw:dw*7)+'px'); inner.dataset.z=gZoom;
  sc.scrollLeft=keepL; sc.scrollTop=keepT;
}
function paintSum(notes){
  const box=$('#gSum'); box.textContent=''; if(!notes.length){ box.style.display='none'; return } box.style.display='flex';
  const done=notes.filter(n=>n.done).length, T=todayDn(), act=notes.filter(n=>!n.done);
  const over=act.filter(n=>{ const g=gSpan(n); return g&&g.e<T }).length, soon=act.filter(n=>{ const g=gSpan(n); return g&&g.e>=T&&g.e<=T+7 }).length, bad=depList().filter(d=>d.bad).length, pct=Math.round(done*100/notes.length);
  A(box,h('span',{class:'gsm'},h('b',{text:'整體 '+done+'/'+notes.length+'（'+pct+'%）'}),h('i',{class:'gpb wide'},h('u',{style:'width:'+pct+'%'}))),
    over?h('span',{class:'gtag bad',text:'逾期 '+over}):null, soon?h('span',{class:'gtag warn',text:'7 天內到期 '+soon}):null,
    bad?h('span',{class:'gtag bad',text:'⚠ 相依衝突 '+bad}):null, bad?h('button',{class:'chipb',text:'一鍵順延',onclick:fixAllDeps}):null);
}
function paintBar(bar,c,g,dw,lo){
  const left=(g.s-lo)*dw, w=Math.max(g.ms?16:dw, (g.e-g.s+1)*dw);
  bar.style.left=(g.ms?left+dw/2-8:left)+'px'; bar.style.width=w+'px';
  bar.textContent=''; if(g.ms){ bar.append(h('span',{class:'gml',text:titleOf(c)+' · '+mdOf(g.s)})) } else bar.append(h('span',{class:'gbt',text:titleOf(c)}),h('i',{class:'hl'}),h('i',{class:'hr'}));
}
function gBarDown(e,id,bar,g){
  if(e.button||gDrag) return; const c=items.get(id); if(!c) return;
  const r=bar.getBoundingClientRect(), x=e.clientX-r.left; const dw=GZ[gZoom].w;
  const mode=g.ms?'m':(x<9?'l':(r.width-x<9?'r':'m'));
  gDrag={id,bar,mode,x0:e.clientX,dd:0,moved:false,g,dw}; try{ bar.setPointerCapture(e.pointerId) }catch(_){}
  e.preventDefault(); e.stopPropagation();
  const mv=ev=>{ if(!gDrag) return; const dx=ev.clientX-gDrag.x0; if(Math.abs(dx)>4) gDrag.moved=true; if(!gDrag.moved) return;
    const dd=Math.round(dx/dw); gDrag.dd=dd; let s=g.s,e2=g.e;
    if(mode==='m'){ s+=dd; e2+=dd } else if(mode==='l'){ s=Math.min(g.s+dd,g.e) } else { e2=Math.max(g.e+dd,g.s) }
    bar.classList.add('drag'); paintBar(bar,c,{s,e:e2,ms:g.ms,open:g.open&&mode!=='r'},dw,gLo);
    bar.title=mdOf(s)+(g.ms?'':' ～ '+mdOf(e2)); };
  const up=ev=>{ bar.removeEventListener('pointermove',mv); bar.removeEventListener('pointerup',up); bar.removeEventListener('pointercancel',up);
    const d=gDrag; gDrag=null; bar.classList.remove('drag'); if(!d) return;
    if(!d.moved){ openEditor(id); return }
    if(!d.dd){ renderGantt(); return }
    const cur=items.get(id); if(!cur) return; const tm=(cur.due&&cur.due.length>10)?cur.due.slice(10):'';
    let patch={}; const hasS=dnOf(cur.start)!=null, hasD=dnOf(cur.due)!=null;
    if(d.mode==='m'){ if(hasS) patch.start=fromDn(dnOf(cur.start)+d.dd); if(hasD) patch.due=fromDn(dnOf(cur.due)+d.dd)+tm; }
    else if(d.mode==='l'){ const ns=Math.min(g.s+d.dd,g.e); patch.start=fromDn(ns) }
    else { const ne=Math.max(g.e+d.dd,g.s); patch.due=fromDn(ne)+tm }
    tx('調整時程',()=>{ upd(id,patch); if(gCasc) cascade(id) },{key:'gantt:'+id}); renderAll(); };
  bar.addEventListener('pointermove',mv); bar.addEventListener('pointerup',up); bar.addEventListener('pointercancel',up);
}
/* 在「未排程」那列的時間軸上拖曳＝排程；點一下＝排成當天 */
function gPaintDown(e,id,tlc,dw){
  if(e.button||gDrag) return; const lx=tlc.getBoundingClientRect().left, dayAt=cx=>gLo+Math.floor((cx-lx)/dw), d0=dayAt(e.clientX);
  const ghost=h('div',{class:'gbar ghost'}); tlc.append(ghost); let moved=false, cur=d0; gDrag={paint:true};
  try{ tlc.setPointerCapture(e.pointerId) }catch(_){}
  const draw=()=>{ const s=Math.min(d0,cur), e2=Math.max(d0,cur); ghost.style.left=(s-gLo)*dw+'px'; ghost.style.width=(e2-s+1)*dw+'px'; ghost.textContent=mdOf(s)+(e2>s?' ～ '+mdOf(e2):'') }; draw();
  const mv=ev=>{ if(Math.abs(ev.clientX-e.clientX)>4) moved=true; cur=dayAt(ev.clientX); draw() };
  const up=()=>{ tlc.removeEventListener('pointermove',mv); tlc.removeEventListener('pointerup',up); tlc.removeEventListener('pointercancel',up); gDrag=null; ghost.remove();
    const s=Math.min(d0,cur), e2=Math.max(d0,cur); tx('排程',()=>upd(id,{start:fromDn(s),due:fromDn(e2)})); renderAll(); toast('已排程：'+mdOf(s)+(e2>s?' ～ '+mdOf(e2):''),{action:'復原',fn:undo}) };
  tlc.addEventListener('pointermove',mv); tlc.addEventListener('pointerup',up); tlc.addEventListener('pointercancel',()=>{ tlc.removeEventListener('pointermove',mv); gDrag=null; ghost.remove() });
  e.preventDefault();
}
function ganttToToday(){ const sc=$('#gScroll'); sc.scrollLeft=Math.max(0,(todayDn()-gLo)*GZ[gZoom].w-sc.clientWidth*.3); }
function paintGBar(){
  document.querySelectorAll('#gTools [data-gz]').forEach(b=>b.classList.toggle('on',b.dataset.gz===gZoom));
  $('#gDone').classList.toggle('on',gShowDone); $('#gCasc').classList.toggle('on',gCasc);
}
document.querySelectorAll('#gTools [data-gz]').forEach(b=>b.onclick=()=>{ gZoom=b.dataset.gz; LS.set('sh.gz',gZoom); paintGBar(); renderGantt(); ganttToToday() });
$('#gToday').onclick=ganttToToday;
$('#gDone').onclick=()=>{ gShowDone=!gShowDone; LS.set('sh.gd',gShowDone?'1':'0'); paintGBar(); renderGantt() };
$('#gCasc').onclick=()=>{ gCasc=!gCasc; LS.set('sh.gc',gCasc?'1':'0'); paintGBar(); toast(gCasc?'相依自動順延：開（拖動前置項目時，後面的會一起往後推）':'相依自動順延：關（只標示衝突）') };
paintGBar();

function setTab(t){
  if(t!=='board'&&penMode) togglePen(false);
  tab=t; document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
  $('#vBoard').classList.toggle('on',t==='board'); $('#vList').classList.toggle('on',t==='list'); $('#vRem').classList.toggle('on',t==='rem'); $('#vGantt').classList.toggle('on',t==='gantt'); renderAll(); if(t==='gantt') ganttToToday();
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
document.querySelectorAll('.chipb[data-f]').forEach(b=>b.onclick=()=>{filter=b.dataset.f;document.querySelectorAll('.chipb[data-f]').forEach(x=>x.classList.toggle('on',x===b));renderList()});
$('#q').oninput=renderList;

/* =====================================================================
   快速輸入
   ===================================================================== */
let capManual='', capNoParse=false;
const capIn=$('#capIn');
function capState(){
  const raw=capIn.value; const urls=[]; let t=raw.replace(URL_RE,m=>{ const n=normUrl(m.replace(/[.,;，。；]+$/,'')); if(n&&urls.indexOf(n)<0) urls.push(n); return ' ' });
  t=t.replace(/\s+/g,' ').trim();
  if(capManual) return {text:t,due:capManual,urls};
  if(capNoParse||!t) return {text:t,due:'',urls};
  const p=parseQuick(t); return {text:p.text,due:p.due,urls};
}
function paintChip(){
  const st=capState(), chip=$('#chip'); chip.textContent='';
  if(st.due||st.urls.length){
    chip.style.display='flex';
    if(st.due) chip.append(h('span',{text:'📅 '+fmtDue({due:st.due})},h('b',{text:'✕',title:'不要設日期',onclick:()=>{ if(capManual)capManual=''; else capNoParse=true; paintChip() }})));
    st.urls.forEach(u=>chip.append(h('span',{class:'url',text:'🔗 '+domainOf(u)})));
  }else chip.style.display='none';
}
capIn.addEventListener('input',()=>{capIn.style.height='auto';capIn.style.height=Math.min(capIn.scrollHeight,120)+'px';paintChip()});
capIn.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();submitCap()} });
$('#capAdd').onclick=submitCap;
function submitCap(){
  const st=capState(); if(!st.text&&!st.urls.length){ capIn.focus(); return }
  addNote({text:st.text,due:st.due,urls:st.urls,remind:0},'新增');
  capIn.value='';capIn.style.height='auto';capManual='';capNoParse=false;paintChip();
  if(tab!=='board') toast('已記下'+(st.due?'（'+fmtDue({due:st.due})+'）':'')); capIn.focus();
}
$('#btnDate').onclick=()=>{ const pop=$('#datePop'); const on=pop.classList.toggle('on'); if(on){const p=(capState().due||'').split('T'); $('#dpDate').value=p[0]||ymd(new Date()); $('#dpTime').value=p[1]||''} };
$('#dpOk').onclick=()=>{const d=$('#dpDate').value,t=$('#dpTime').value; capManual=d?(t?d+'T'+t:d):''; $('#datePop').classList.remove('on'); paintChip()};
$('#dpClear').onclick=()=>{capManual='';capNoParse=true;$('#datePop').classList.remove('on');paintChip()};

/* ---------- 附件 ---------- */
const MAXF=50*1024*1024, MAXF_LOCAL=8*1024*1024;
let attachTo=null;
const extOf=n=>{const m=/\.([A-Za-z0-9]+)$/.exec(n||''); return m?m[1].toLowerCase():''};
function fmtSize(n){ n=+n||0; return n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB' }
function fileKind(f){
  const e=extOf(f.name), t=f.type||'';
  if(e==='psd') return 'psd'; if(e==='ai') return 'ai';
  if((t.indexOf('image/')===0&&!/photoshop|illustrator/.test(t))||/^(png|jpe?g|gif|webp|bmp|svg)$/.test(e)) return 'img';
  if(e==='pdf'||t==='application/pdf') return 'pdf';
  if(e==='docx') return 'docx'; if(e==='xlsx'||e==='xlsm') return 'xlsx'; if(e==='pptx') return 'pptx';
  if(e==='psd') return 'psd'; if(e==='ai') return 'ai';
  if(/^(txt|md|csv|tsv|json|log|xml|html?|css|js|ts|py|sql|yml|yaml)$/.test(e)||t.indexOf('text/')===0) return 'text';
  if(/^(docx?|dotx?)$/.test(e)) return 'word'; if(/^(xls|xlt)$/.test(e)) return 'excel'; if(/^(ppt|pps|pot)x?$/.test(e)) return 'ppt';
  return 'other';
}
const KIND_ICON={img:'🖼',pdf:'📕',docx:'📘',word:'📘',xlsx:'📗',excel:'📗',pptx:'📙',ppt:'📙',psd:'🎨',ai:'🎨',text:'📄',other:'📎'};
function fileIcon(f){ return KIND_ICON[fileKind(f)]||'📎' }
async function attachFiles(files,targetId){
  files=[...files]; if(!files.length) return;
  const lim=(B&&B.mode==='local')?MAXF_LOCAL:MAXF, ok=[], big=[];
  files.forEach(f=>(f.size>lim?big:ok).push(f));
  if(big.length) toast('「'+big[0].name+'」太大（上限 '+fmtSize(lim)+'）'+(big.length>1?'，另有 '+(big.length-1)+' 個也超過':''),{ms:5000});
  if(!ok.length) return;
  toast('上傳 '+ok.length+' 個檔案中…',{ms:2500});
  const done=[];
  for(const f of ok){
    try{ const path=await B.putFile(f); done.push({id:uuid(),path,name:f.name||('檔案.'+extOf(f.name)),size:f.size,type:f.type||''}) }
    catch(e){ console.warn(e); toast('「'+f.name+'」上傳失敗：'+((e&&e.message)||'請稍後再試')+((e&&/mime|type/i.test(e.message||''))?'（請先執行 supabase/upgrade_files.sql）':''),{ms:7000}) }
  }
  if(!done.length) return;
  const t=targetId&&items.get(targetId);
  if(t&&t.kind==='note'){ tx('附加檔案',()=>upd(t.id,{files:[...(t.files||[]),...done]})); toast('已附加 '+done.length+' 個檔案'); if(edId===t.id) openEditor(t.id) }
  else{ tx('加入檔案',()=>done.forEach(d=>{ const it=mkNote({files:[d],w:220,text:''}); fresh=it.id; put('item',it) })); toast('已加入 '+done.length+' 個檔案') }
}
const blobCache=new Map();
async function fileBlob(f){
  if(blobCache.has(f.path)) return blobCache.get(f.path);
  const b0=await B.getBlob(f.path), b=(b0&&b0.type)?b0:new Blob([b0],{type:f.type||'application/octet-stream'});
  blobCache.set(f.path,b); if(blobCache.size>8) blobCache.delete(blobCache.keys().next().value); return b;
}
async function downloadFile(f){
  try{ const b=await fileBlob(f), a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=f.name||'file'; document.body.append(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500) }
  catch(e){ toast('下載失敗：'+((e&&e.message)||'請稍後再試')) }
}
const _libs={};
function loadLib(src){ return _libs[src]||(_libs[src]=new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=()=>{delete _libs[src];rej(new Error('預覽元件載入失敗（離線？）'))}; document.head.append(s) })) }
let pvUrl=null, pvToken=0;
function pvClose(){ $('#pv').classList.remove('on'); $('#pvBody').textContent=''; if(pvUrl){URL.revokeObjectURL(pvUrl);pvUrl=null} pvToken++ }
function previewFile(nid,fid){
  const n=items.get(nid), f=n&&(n.files||[]).find(x=>x.id===fid); if(!f) return;
  const body=$('#pvBody'), tok=++pvToken; body.textContent=''; if(pvUrl){URL.revokeObjectURL(pvUrl);pvUrl=null}
  $('#pvName').textContent=f.name; $('#pvMeta').textContent=fmtSize(f.size); $('#pvDl').onclick=()=>downloadFile(f);
  $('#pv').classList.add('on');
  const say=(t,extra)=>{ body.textContent=''; body.append(h('div',{class:'pvmsg'},h('div',{class:'big',text:fileIcon(f)}),h('div',{text:t}),extra||null,h('button',{class:'btn pri',text:'⬇ 下載檔案',onclick:()=>downloadFile(f)}))) };
  const live=()=>tok===pvToken;
  say('讀取中…'); body.querySelector('.btn').style.display='none';
  (async()=>{
    const kind=fileKind(f); let blob;
    try{ blob=await fileBlob(f) }catch(e){ if(live()) say('讀取失敗：'+((e&&e.message)||'')); return }
    if(!live()) return; body.textContent='';
    try{
      if(kind==='img'){ pvUrl=URL.createObjectURL(blob); body.append(h('img',{class:'pvimg',src:pvUrl,alt:f.name})); return }
      if(kind==='pdf'||(kind==='ai'&&new TextDecoder().decode(await blob.slice(0,5).arrayBuffer()).indexOf('%PDF')===0)){
        pvUrl=URL.createObjectURL(new Blob([blob],{type:'application/pdf'}));
        body.append(h('iframe',{class:'pvframe',src:pvUrl,title:f.name}),h('div',{class:'pvnote',text:'若這裡是空白（部分手機瀏覽器不支援內嵌 PDF），請按右上「下載」開啟。'+(kind==='ai'?'　.ai 檔只有「儲存時含 PDF 相容」才看得到。':'')})); return }
      if(kind==='text'){ const t=await blob.text(); body.append(h('pre',{class:'pvtext',text:t.length>300000?t.slice(0,300000)+'\n…（只顯示前 300,000 字）':t})); return }
      if(kind==='docx'){ await loadLib('whiteboard/pv-docx.js'); if(!live()) return; const box=h('div',{class:'pvdoc'}); body.append(box);
        await window.PVdocx.renderAsync(blob,box,null,{inWrapper:true,ignoreWidth:false,breakPages:true}); return }
      if(kind==='xlsx'){ await loadLib('whiteboard/pv-xlsx.js'); if(!live()) return; const sheets=await window.PVxlsx.readXlsx(blob); if(!live()) return; pvSheets(body,sheets); return }
      if(kind==='pptx'){ await pvPptx(body,blob,live,f); return }
      if(kind==='psd'){ await loadLib('whiteboard/pv-psd.js'); if(!live()) return; const psd=window.PVpsd.readPsd(await blob.arrayBuffer(),{skipLayerImageData:true,skipThumbnail:true});
        if(!psd.canvas) throw new Error('這個 PSD 沒有合成預覽圖'); const bl=await canvasBlob(psd.canvas,'image/png'); if(!live()) return; pvUrl=URL.createObjectURL(bl);
        body.append(h('img',{class:'pvimg',src:pvUrl,alt:f.name}),h('div',{class:'pvnote',text:'PSD 合成預覽（圖層不可編輯；特效或特殊混合模式可能和 Photoshop 略有差異）。'})); return }
    }catch(e){ console.warn(e); if(live()) say('這個檔案無法預覽（'+((e&&e.message)||'格式不支援')+'）。'); return }
    const why={word:'舊版 .doc 格式',excel:'舊版 .xls 格式',ppt:'舊版 .ppt 格式',ai:'這個 .ai 沒有內含 PDF，'}[kind];
    say((why?why+'無法在網頁內預覽。':'這種檔案無法在網頁內預覽。')+'（小技巧：另存成 .docx／.xlsx／.pptx／PDF 就能預覽）');
  })();
}
function pvSheets(body,sheets){
  const bar=h('div',{class:'pvtabs'}), view=h('div',{class:'pvgrid'}); body.append(bar,view);
  const show=i=>{ [...bar.children].forEach((b,j)=>b.classList.toggle('on',i===j)); const rows=sheets[i].data||[]; view.textContent='';
    const cut=rows.length>500, tb=h('table'); rows.slice(0,500).forEach(r=>{ const tr=h('tr'); r.slice(0,40).forEach(c=>tr.append(h('td',{text:c==null?'':(c instanceof Date?ymd(c):String(c))}))); tb.append(tr) });
    view.append(tb); if(cut||rows.some(r=>r.length>40)) view.append(h('div',{class:'pvnote',text:'只顯示前 500 列、40 欄；完整內容請下載。'})); if(!rows.length) view.append(h('div',{class:'pvnote',text:'（這個工作表是空的）'})) };
  sheets.forEach((s,i)=>bar.append(h('button',{text:s.sheet,onclick:()=>show(i)}))); show(0);
}
async function pvPptx(body,blob,live,f){
  await loadLib('whiteboard/pv-docx.js'); if(!live()) return;
  const zip=await window.JSZip.loadAsync(blob), names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>+a.match(/\d+/)[0]-+b.match(/\d+/)[0]);
  const wrap=h('div',{class:'pvslides'}); const th=zip.file('docProps/thumbnail.jpeg');
  if(th){ const tb=await th.async('blob'); pvUrl=URL.createObjectURL(tb); wrap.append(h('img',{class:'pvimg',src:pvUrl,alt:'第 1 張縮圖'})) }
  wrap.append(h('div',{class:'pvnote',text:'PPT 無法在網頁內完整呈現版面，以下是每張投影片的文字大綱；要看完整效果請下載。'}));
  for(let i=0;i<names.length;i++){ const xml=await zip.file(names[i]).async('string'); const paras=[...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map(m=>[...m[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(x=>x[1]).join('')).filter(Boolean);
    const dec=t=>t.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
    wrap.append(h('div',{class:'pvslide'},h('b',{text:'投影片 '+(i+1)}),h('div',{text:paras.map(dec).join('\n')||'（沒有文字）'}))) }
  if(!live()) return; body.append(wrap);
}
$('#pvClose').onclick=pvClose;
$('#pv').addEventListener('pointerdown',e=>{ if(e.target.id==='pv') pvClose() });
$('#fileAny').onchange=e=>{ const t=attachTo; attachTo=null; attachFiles(e.target.files,t); e.target.value='' };

/* ---------- 圖片 ---------- */
function loadBitmap(file){ return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>res({img:im,url:u});im.onerror=()=>{URL.revokeObjectURL(u);rej()};im.src=u}) }
const canvasBlob=(cv,type,q)=>new Promise(r=>cv.toBlob(r,type,q));
async function addImageFile(file){
  try{
    const {img,url}=await loadBitmap(file);
    const draw=max=>{const s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const cv=document.createElement('canvas');
      cv.width=Math.max(1,Math.round(img.naturalWidth*s));cv.height=Math.max(1,Math.round(img.naturalHeight*s));cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);return cv};
    let blob;
    if(B&&B.mode!=='local'){ blob=(file.size<900000&&/png|jpeg|webp/.test(file.type)&&Math.max(img.naturalWidth,img.naturalHeight)<=2000)?file:await canvasBlob(draw(1800),'image/jpeg',.88); }
    else{ let max=1000,q=.72,b=null; for(let i=0;i<6;i++){ b=await canvasBlob(draw(max),'image/jpeg',q); if(b.size<170000)break; max=Math.round(max*.8);q=Math.max(.4,q-.06) } blob=b; }
    URL.revokeObjectURL(url);
    toast('上傳圖片中…',{ms:2000});
    const path=await B.putImage(blob);
    addNote({img:path,w:240,text:''},'加入圖片'); toast('已加入圖片');
  }catch(e){ console.warn(e); toast('圖片加入失敗：'+((e&&e.message)||'檔案無法讀取')) }
}
$('#btnImg').onclick=()=>$('#file').click();
$('#file').onchange=e=>{ routeFiles([...e.target.files],null); e.target.value='' };
function routeFiles(fs,targetId){ const im=fs.filter(f=>f.type.indexOf('image/')===0&&/^image\/(png|jpeg|webp|gif)$/.test(f.type)&&!targetId), rest=fs.filter(f=>im.indexOf(f)<0); im.forEach(addImageFile); if(rest.length) attachFiles(rest,targetId) }
document.addEventListener('paste',e=>{
  const files=[...(e.clipboardData?e.clipboardData.files:[])];
  if(files.length){e.preventDefault();routeFiles(files,null)}
});
['dragenter','dragover'].forEach(n=>document.addEventListener(n,e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].indexOf('Files')>=0){e.preventDefault();$('#drop').classList.add('on')} }));
['dragleave','drop'].forEach(n=>document.addEventListener(n,e=>{ if(n==='drop'||e.relatedTarget===null)$('#drop').classList.remove('on') }));
document.addEventListener('drop',e=>{ const fs=[...(e.dataTransfer?e.dataTransfer.files:[])]; if(!fs.length) return; e.preventDefault();
  const cardEl=e.target.closest&&e.target.closest('.card[data-id]'), t=cardEl&&items.get(cardEl.dataset.id); routeFiles(fs,t&&t.kind==='note'?t.id:null) });

/* =====================================================================
   鍵盤
   ===================================================================== */
function anyModal(){ return $('#modal').classList.contains('on')||$('#dlg').classList.contains('on')||$('#auth').classList.contains('on')||$('#lb').classList.contains('on')||$('#pv').classList.contains('on') }
document.addEventListener('keyup',e=>{ if(e.code==='Space'&&spaceDown){ spaceDown=false; $('#board').classList.remove('space') } });
window.addEventListener('blur',()=>{ spaceDown=false; $('#board').classList.remove('space') });
document.addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase(), typing=tag==='input'||tag==='textarea'||tag==='select', mod=e.ctrlKey||e.metaKey, k=(e.key||'').toLowerCase();
  if(e.key==='Escape'){
    if($('#pv').classList.contains('on')){pvClose();return}
    if($('#lb').classList.contains('on')){$('#lb').classList.remove('on');return}
    if($('#dlg').classList.contains('on')){$('#dlg').classList.remove('on');return}
    if(edId){closeEditor();return}
    if(penMode){ togglePen(false); return }
    if($('#emojiPop').classList.contains('on')){ closeEmoji(); return }
    if($('#layerPop').classList.contains('on')){ toggleLayerPop(false); return }
    if(findOn){ setFind(false); return }
    if(focusIds){ endFocus(); return }
    $('#menu').classList.remove('on'); $('#datePop').classList.remove('on'); toggleAlignPop(false);
    if(linkFrom) setLinkFrom(null); if(multiMode){multiMode=false;$('#bMulti').classList.remove('on')}
    sel=new Set(); selRel=null; renderAll(); return;
  }
  if(typing||anyModal()) return;
  if(e.code==='Space'&&tab==='board'){ e.preventDefault(); if(!spaceDown){ spaceDown=true; $('#board').classList.add('space') } return }
  if(mod&&k==='f'&&tab==='board'){ e.preventDefault(); setFind(true); return }
  if(mod&&k==='z'){ e.preventDefault(); e.shiftKey?redo():undo(); return }
  if(mod&&k==='y'){ e.preventDefault(); redo(); return }
  if(tab!=='board') { if(e.key==='/'){e.preventDefault();capIn.focus()} return }
  if(mod&&k==='a'){ e.preventDefault(); sel=new Set([...items.values()].filter(i=>!isHidden(i)).map(i=>i.id)); selRel=null; renderAll(); return }
  if(e.key==='Delete'||e.key==='Backspace'){
    if(sel.size){ e.preventDefault(); deleteItems([...sel]) }
    else if(selRel){ e.preventDefault(); const id=selRel; tx('刪除關聯',()=>del('rel',id)); selRel=null; renderAll(); toast('已刪除關聯',{action:'復原',fn:undo}) }
    return;
  }
  if(!e.altKey&&(k==='='||k==='+'||k==='-'||k==='_'||k==='0')){ e.preventDefault(); if(k==='0'){ const r=boardRect(); zoomTo(1,r.width/2,r.height/2) } else zoomCenter((k==='-'||k==='_')?1/1.2:1.2); return }
  if(mod) return;
  if(sel.size&&(k===']'||k==='}'||k==='['||k==='{')){ e.preventDefault(); reorder(k===']'?'up':k==='}'?'front':k==='['?'down':'back'); return }
  if(k==='f'&&e.shiftKey){ e.preventDefault(); startFocus(); return }
  if(k==='f'){ e.preventDefault(); setFind(true); return }
  if(k==='p'){ e.preventDefault(); togglePen(); return }
  if(penMode&&k==='e'){ e.preventDefault(); setPenTool(penTool==='eraser'?'pen':'eraser'); return }
  if(k==='g'){ e.preventDefault(); if(e.shiftKey){ const g=[...sel].map(i=>items.get(i)).find(i=>i&&i.kind==='group'); if(g) ungroup(g.id) } else groupSelected(); return }
  if(k==='l'&&sel.size===1&&(items.get([...sel][0])||{}).kind!=='draw'){ e.preventDefault(); startLink([...sel][0]); return }
  if(e.key==='/'||k==='n'){ e.preventDefault(); capIn.focus(); return }
  if(e.key==='?'){ showHelp(); return }
});

/* =====================================================================
   提醒（頁面開著時）
   ===================================================================== */
function firedMap(){try{return JSON.parse(LS.get('sh.fired')||'{}')}catch(e){return {}}}
function tick(){
  const now=new Date(), fm=firedMap(); let changed=false;
  items.forEach((c,id)=>{ if(c.kind!=='note') return; const at=remindAt(c); if(!at||at>now) return;
    const key=id+'|'+c.due+'|'+c.remind; if(fm[key]) return; fm[key]=Date.now(); changed=true; if(now-at<6*3600e3) fireReminder(c); });
  if(changed){ const keep={}; Object.keys(fm).forEach(k=>{ if(Date.now()-fm[k]<60*864e5)keep[k]=fm[k] }); LS.set('sh.fired',JSON.stringify(keep)); }
  if(!dragging&&!edId&&!$('#dlg').classList.contains('on')) renderAll(); else renderBanner();
}
function fireReminder(c){
  const label=titleOf(c).slice(0,40);
  toast('⏰ '+label+'　'+fmtDue(c),{sticky:true});
  try{ if('Notification' in window&&Notification.permission==='granted') new Notification('隨手板提醒',{body:label+'　'+fmtDue(c)}) }catch(e){}
  try{ if(navigator.vibrate) navigator.vibrate([200,100,200]) }catch(e){}
  let n=0; const base='隨手板'; const iv=setInterval(()=>{document.title=(n++%2?base:'⏰ 提醒！'); if(n>20||(!document.hidden&&n>4)){clearInterval(iv);renderBanner()}},800);
}
setInterval(tick,20000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ tick(); resync(false); flushSoon(100) } });
window.addEventListener('online',()=>{ flushSoon(100); resync(true) });
window.addEventListener('resize',()=>drawLinks());
window.addEventListener('beforeunload',()=>{ flushEd(); saveCache() });

/* =====================================================================
   選單、說明、登入
   ===================================================================== */
function showHelp(){
  const rows=[['Enter','記下一則（輸入框）'],['Shift+點選','多選；Shift+拖曳空白處＝框選'],['G','把選取的便條群組'],['Shift+G','解散選取的群組'],['L','為選取的項目建立關聯'],
    ['Delete','刪除選取（可復原）'],['Ctrl+Z / Ctrl+Shift+Z','復原／重做'],['Ctrl+A','全選'],['/ 或 N','跳到輸入框'],['Esc','取消選取、關閉視窗'],['滾輪','縮放白板（選單可改成平移；Ctrl＋滾輪永遠是縮放）'],['+ / − / 0','放大／縮小／回到 100%'],['空白鍵＋拖曳、滑鼠中鍵','移動畫面（畫筆模式也能用）'],['F / Ctrl+F','尋找：搜尋後點結果會跳過去，其餘變暗'],['Shift+F','聚焦選取項（其餘變暗、畫面移過去）'],['[ ]　Shift+[ ]','圖層：下移／上移　最下／最上'],['P','開關畫筆'],['E','畫筆模式中切換橡皮擦'],['對齊','選兩個以上項目 → 工具列「對齊」'],['雙指','縮放與移動（手機）']];
  const g=h('div',{class:'keys'}); rows.forEach(([k,d])=>{ g.append(h('span',{},h('kbd',{text:k})),h('span',{text:d})) });
  dialog({title:'快捷鍵與手勢',input:false,ok:'知道了',body:g,onOk:()=>{}});
}
$('#menuBtn').onclick=e=>{
  e.stopPropagation(); const m=$('#menu'); if(m.classList.contains('on')){m.classList.remove('on');return}
  m.textContent=''; const email=B&&B.email?B.email():'';
  m.append(h('div',{class:'who',text:B&&B.mode==='local'?'試用模式（資料只存在這個瀏覽器）':(email?'登入帳號：'+email:'未登入')}));
  const mb=(t,fn)=>m.append(h('button',{text:t,onclick:()=>{m.classList.remove('on');fn()}}));
  mb('🌓 外觀：'+THEME_NAMES[theme]+'（切換）',()=>cycleTheme());
  mb('🧱 白板背景：'+BG_NAMES[boardBg]+'（切換）',()=>cycleBg());
  mb('🖱 滑鼠滾輪：'+(wheelMode==='zoom'?'縮放':'平移')+'（切換）',()=>{ wheelMode=wheelMode==='zoom'?'pan':'zoom'; LS.set('sh.wheel',wheelMode); toast(wheelMode==='zoom'?'滾輪＝縮放；Shift＋滾輪＝左右移動':'滾輪＝上下移動；Ctrl＋滾輪＝縮放') });
  m.append(h('div',{class:'fsrow'},h('span',{text:'🔤 字體大小'}),h('button',{text:'A−','aria-label':'縮小字體',onclick:()=>{setFont(fontScale-.1);fsv.textContent=Math.round(fontScale*100)+'%'}}),
    (window.fsv=h('b',{text:Math.round(fontScale*100)+'%',style:'min-width:44px;text-align:center'})),h('button',{text:'A＋','aria-label':'放大字體',onclick:()=>{setFont(fontScale+.1);fsv.textContent=Math.round(fontScale*100)+'%'}}),
    h('button',{text:'還原',onclick:()=>{setFont(1);fsv.textContent='100%'}})));
  mb('🖼 網址縮圖：'+(linkPv?'開（網站用 Microlink 取圖）':'只顯示 YouTube')+'（切換）',()=>{ linkPv=!linkPv; LS.set('sh.lp',linkPv?'1':'0'); renderAll(); toast(linkPv?'網址縮圖：開':'網址縮圖：只顯示 YouTube') });
  mb('⌨ 快捷鍵與手勢',showHelp);
  if(B&&B.mode!=='local') mb('🔄 立即同步',()=>{ resync(true); flush(); toast('同步中…') });
  mb('💾 匯出備份（JSON）',exportJson);
  if(B&&B.mode!=='local') mb('🚪 登出',async()=>{ await B.signOut(); });
  m.classList.add('on');
};
document.addEventListener('pointerdown',e=>{ if(!e.target.closest('#menu,#menuBtn')) $('#menu').classList.remove('on'); if(!e.target.closest('#datePop,#btnDate')) $('#datePop').classList.remove('on'); });
function exportJson(){
  const data={exported:new Date().toISOString(),items:[...items.values()].map(toRowI),relations:[...rels.values()].map(toRowR)};
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='whiteboard-backup-'+ymd(new Date())+'.json'; document.body.append(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
function showAuth(note){
  const box=$('#authBox'); box.textContent=''; $('#auth').classList.add('on');
  const em=h('input',{type:'email',id:'auEmail',placeholder:'Email',autocomplete:'username',inputmode:'email','aria-label':'Email'}); em.value=LS.get('sh.email')||'';
  const pw=h('input',{type:'password',id:'auPw',placeholder:'密碼',autocomplete:'current-password','aria-label':'密碼'});
  const msg=h('div',{class:'hint2',text:note||'輸入 Email 與密碼登入。'});
  const ok=()=>{ const v=em.value.trim(); if(!/^\S+@\S+\.\S+$/.test(v)){ msg.textContent='請輸入有效的 Email'; return null } return v };
  const login=h('button',{class:'btn pri',text:'登入',onclick:async()=>{
    const v=ok(); if(!v) return; if(!pw.value){ msg.textContent='請輸入密碼'; pw.focus(); return }
    login.disabled=true; msg.textContent='登入中…';
    try{ await B.signInPw(v,pw.value); LS.set('sh.email',v); await startSync(); }
    catch(e){ msg.textContent='登入失敗：'+(/Invalid login/i.test(e.message||'')?'Email 或密碼不正確':(e.message||'請稍後再試')); }
    login.disabled=false; }});
  const link=h('button',{class:'btn',text:'改用 Email 登入連結',onclick:async()=>{
    const v=ok(); if(!v) return; link.disabled=true; msg.textContent='寄送中…';
    try{ await B.sendLink(v); LS.set('sh.email',v); msg.textContent='已寄出，請點信中的連結登入。'; }
    catch(e){ msg.textContent='寄送失敗：'+(e.message||'請稍後再試'); }
    link.disabled=false; }});
  [em,pw].forEach(x=>x.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.isComposing){e.preventDefault();login.click()} }));
  box.append(h('h2',{text:'登入隨手板'}),msg,h('div',{class:'fr'},em),h('div',{class:'fr'},pw),
    h('div',{class:'fr',style:'justify-content:flex-end'},login),
    h('div',{class:'fr',style:'justify-content:center;margin-top:12px'},link),
    h('div',{class:'fr',style:'justify-content:center;margin-top:8px'},h('button',{class:'btn',text:'先試用（資料只存在這個瀏覽器）',onclick:()=>{ $('#auth').classList.remove('on'); started=false; B=makeLocal(); startSync(); }})));
}

/* =====================================================================
   啟動
   ===================================================================== */
let started=false, unsub=null;
async function startSync(){
  const s=await B.getSession().catch(()=>null); if(!s) return;
  const id=s.user.id; if(started&&uid===id) return;
  started=true; uid=id; localMode=B.mode==='local'; $('#auth').classList.remove('on');
  if(unsub){unsub();unsub=null}
  items.clear(); rels.clear(); pend.item.clear(); pend.rel.clear(); sel=new Set(); selRel=null; undoS.length=0; redoS.length=0;
  if(!localMode) loadCache(uid);
  B.email=B.email||(()=>s.user.email||''); renderAll();
  try{ const d=await B.loadAll(); mergeRemote(d); online=true; }catch(e){ console.warn(e); online=false; }
  setStatus(); renderAll();
  if(!localMode) unsub=B.subscribe(onRemote,()=>{ online=true; resync(true) },()=>{ online=false; setStatus() });
  flushSoon(100); if(!localMode) offerImportLocal(); tick();
}
function offerImportLocal(){
  let d=null; try{ d=JSON.parse(LS.get('sh.local')||'null') }catch(e){}
  if(!d||!d.items||!d.items.length) return;
  toast('偵測到「試用模式」的 '+d.items.length+' 則內容，要匯入雲端嗎？',{action:'匯入',ms:12000,fn:()=>{
    tx('匯入試用資料',()=>{ d.items.forEach(r=>{ const it=fromRowI(r); if(it.img&&it.img.indexOf('data:')===0) it.img=''; put('item',it) }); (d.rels||[]).forEach(r=>put('rel',fromRowR(r))) });
    LS.del('sh.local'); toast('已匯入'); }});
}
async function boot(){
  const vs=LS.get('sh.view'); if(vs){ try{ const v=JSON.parse(vs); if(v&&v.k) view=v }catch(e){} }
  applyView(); renderAll();
  if('serviceWorker' in navigator&&location.protocol.indexOf('http')===0) navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(CFG.url&&CFG.key&&window.supabase){
    B=makeSupabase(); setStatus();
    B.sb.auth.onAuthStateChange((ev,s2)=>{
      if(ev==='SIGNED_OUT'){ started=false; uid=null; if(unsub){unsub();unsub=null} items.clear(); rels.clear(); pend.item.clear(); pend.rel.clear(); LS.del('sh.cache'); renderAll(); setStatus(); showAuth('已登出。'); }
      else if(s2&&s2.user&&(ev==='SIGNED_IN'||ev==='INITIAL_SESSION')&&(!started||uid!==s2.user.id)) setTimeout(startSync,0);
    });
    const s=await B.getSession().catch(()=>null);
    if(s) await startSync(); else showAuth();
  }else{ B=makeLocal(); await startSync(); }
}
boot();
window.__sh={items,rels,get sel(){return sel},undo,redo,groupSelected,ungroup,toggleRel,tx,renderAll};  // 除錯用
})();
