'use strict';
// v1.8 新UI 第2段階（2026-11-06）：札の使用・移動とキャラ能力の演出。ゲームの進行（エンジン・乱数・再現ログ）は変えない
// 仕組み：G.log に積まれる行から演出を作って順に再生する。次の判断（人間・CPUとも）の前に、演出が終わるのを待つ
(function(){
const FX={};window.FX=FX;
const base=()=>{if(!G||G.replaying||SETTINGS.anim==='off'||uvsReducedMotion())return 0;return SETTINGS.anim==='short'?150:300;}; // 1演出0.3秒（短め設定は半分）
let layer=null;function L(){if(!layer){layer=document.createElement('div');layer.id='fx';document.body.appendChild(layer);}return layer;}
const pOf=s=>P.find(p=>s.startsWith(p.name+'：'));
const rectOf=sel=>{const e=document.querySelector(sel);return e?e.getBoundingClientRect():null;};
const centerRect=()=>rectOf('#app .nv-center')||{left:innerWidth/2-60,top:innerHeight/2-80,width:120,height:160};
function zoneRect(p,z){if(!p)return null;
  if(z==='yo'||z==='in')return rectOf(`#app .nv-g.${z}[data-p="${p.idx}"] .col`);
  if(z==='hand')return p.idx===bottomIdx()?rectOf('#nvhand'):rectOf('#app .nv-backs');
  return rectOf(`#app .nv-info [data-zone="${z}"][data-p="${p.idx}"]`);}
function cardEl(name,big){const t=CARDS[name];const d=document.createElement('div');d.className='fx-card';
  d.innerHTML=t?cardHTML(t,{text:big}):`<div class="card"><div class="nm">${name}</div></div>`;return d;}
function place(el,cx,cy){el.style.left=cx+'px';el.style.top=cy+'px';}
const anim=(el,frames,ms,signal)=>new Promise(resolve=>{
  if(!ms||signal?.aborted||typeof el.animate!=='function'){resolve();return;}
  const animation=el.animate(frames,{duration:ms,easing:'cubic-bezier(.2,.8,.2,1)',fill:signal?'none':'forwards'});
  const done=()=>{signal?.removeEventListener('abort',cancel);resolve();};
  const cancel=()=>{animation.cancel();done();};
  animation.onfinish=done;
  animation.oncancel=done;
  signal?.addEventListener('abort',cancel,{once:true});
});
// 演出の種類
async function showCenter(names,label,ms,signal){ // 中央に札を出す（使用・公開・重撃）
  const c=centerRect();const box=document.createElement('div');box.className='fx-center';place(box,c.left+c.width/2,c.top+c.height/2);
  box.innerHTML=(label?`<div class="fx-label">${label}</div>`:'')+'<div class="fx-row"></div>';const row=box.querySelector('.fx-row');
  for(const n of names){if(n)row.appendChild(cardEl(n,true));else{const w=document.createElement('div');w.className='fx-none';w.textContent='ディフェンスなし';row.appendChild(w);}}
  L().appendChild(box);await anim(box,[{opacity:0,transform:'translate(-50%,-50%) scale(.6)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],ms*0.4,signal);
  await resultWait(ms*0.6,signal);await anim(box,[{opacity:1},{opacity:0}],ms*0.3,signal);box.remove();}
async function fly(name,from,to,ms,signal){ // 札が置き場へ動く
  if(!to)return;const f=from||centerRect();const el=cardEl(name,false);el.classList.add('fx-fly');L().appendChild(el);
  const fx=f.left+f.width/2,fy=f.top+f.height/2,tx=to.left+to.width/2,ty=to.top+to.height/2;place(el,fx,fy);
  await anim(el,[{transform:'translate(-50%,-50%) scale(1)',opacity:1},{transform:`translate(calc(-50% + ${tx-fx}px),calc(-50% + ${ty-fy}px)) scale(.35)`,opacity:.3}],ms,signal);el.remove();}
async function ability(p,text,ms,signal){ // キャラ能力：キャラを中央に出し、効果を添える
  const c=centerRect();const ch=p.charDeck[0];const box=document.createElement('div');box.className='fx-center fx-ability';place(box,c.left+c.width/2,c.top+c.height/2);
  box.innerHTML=`<div class="fx-label">${p.charName}${ch?' Lv'+ch.lv:''}</div><div class="fx-abtext">${text}</div>`;L().appendChild(box);
  await anim(box,[{opacity:0,transform:'translate(-50%,-50%) scale(.7)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],ms*0.3,signal);
  await resultWait(ms*0.7,signal);await anim(box,[{opacity:1},{opacity:0}],ms*0.3,signal);box.remove();}
async function pop(target,text,cls,ms,signal){ // 数字の横に小さく出す（常在効果・ダメージ）
  if(!target)return;const el=document.createElement('div');el.className='fx-pop '+(cls||'');el.textContent=text;place(el,target.left+target.width/2,target.top);L().appendChild(el);
  await anim(el,[{opacity:0,transform:'translate(-50%,0)'},{opacity:1,transform:'translate(-50%,-18px)'},{opacity:0,transform:'translate(-50%,-30px)'}],ms,signal);el.remove();}
let fxSession=null;
const reducedMotion=()=>uvsReducedMotion();
const characterSnapshot=p=>({card:p.charDeck[0],damage:p.damage.length});
function resetCharacters(keepNotices=false){
  const state=P.map(characterSnapshot);
  fxSession.observed=state.slice();
  fxSession.displayed=state;
  if(!keepNotices)fxSession.levels=[];
}
function observeCharacters(){
  const session=fxSession;
  if(G.replaying)return;
  for(const p of P){
    const next=characterSnapshot(p),previous=session.observed[p.idx];
    if(previous.card===next.card&&previous.damage===next.damage)continue;
    session.observed[p.idx]=next;
    const step={seat:p.idx,previous,next,turn:G.turn};
    const view=battleView;
    if(base()&&view?.bs===G.bs&&G.bs?.stage==='result'&&!view.finished){
      view.characters.push(step);
    }else if(base()&&!reducedMotion()&&previous.card.lv!==next.card.lv){
      push(signal=>presentCharacter(step,base()/300,signal,session));
    }else{
      showCharacter(step,session);
    }
  }
}
function showCharacter(step,session){
  const {seat,previous,next,turn}=step;
  session.displayed[seat]=next;
  if(previous.card.lv!==next.card.lv)session.levels[seat]={from:previous.card.lv,to:next.card.lv,turn};
}
async function presentCharacter(step,ratio,signal,session){if(signal.aborted)return;const changed=step.previous.card.lv!==step.next.card.lv;let node=document.querySelector('.nv-side[data-side-seat="'+step.seat+'"] .nv-char');if(changed&&node)await anim(node,[{filter:'brightness(1)'},{filter:'brightness(2.3)',opacity:.65}],100*ratio,signal);if(signal.aborted)return;showCharacter(step,session);render();node=document.querySelector('.nv-side[data-side-seat="'+step.seat+'"] .nv-char');if(changed&&node)await anim(node,[{filter:'brightness(2)',opacity:.7},{filter:'brightness(1)',opacity:1}],120*ratio,signal);if(signal.aborted)return;session.levels[step.seat]=null;render();}
FX.character=p=>G.replaying?characterSnapshot(p):fxSession?.displayed[p.idx]??characterSnapshot(p);
FX.levelNotice=p=>{
  const notice=fxSession?.levels[p.idx];
  return !G.replaying&&notice?.turn===G.turn?notice:null;
};
FX.resultNotice=()=>{
  if(!G.replaying&&SETTINGS.anim==='off'&&G.bs?.stage==='result')return G.bs;
  const result=fxSession?.result;
  return !G.replaying&&result?.turn===G.turn&&(!G.bs||G.bs===result.bs)?result.bs:null;
};
let battleView=null;
function createBattleView(bs){
  return {bs,elements:new Set(),flights:new Set(),counts:[0,0],totals:[],resolved:false,finished:false,characters:[],controller:new AbortController()};
}
function finishBattleView(view,repaint=true){
  if(view.finished)return;
  view.finished=true;
  view.controller.abort();
  for(const el of view.elements)el.remove();
  view.elements.clear();
  if(battleView!==view)return;
  view.impact=false;
  view.logCursor=null;
  const reduced=reducedMotion();
  resetCharacters(reduced);
  if(!reduced){
    fxSession.result=null;
    document.querySelector('.nv-outcome')?.remove();
    document.querySelectorAll('.nv-level-notice').forEach(el=>el.remove());
  }
  document.querySelector('#app .nv-center')?.removeAttribute('data-impact');
  if(!G.replaying){refreshRecentLog(true);if(repaint&&G.bs===view.bs&&view.characters.length)render();}
}
function clearBattleView(){
  if(!battleView)return;
  finishBattleView(battleView,false);
  battleView=null;
}
function stageResultLog(entries,first){
  const view=battleView;
  if(!base()||!view||view.bs!==G.bs||G.bs.stage!=='result'||view.finished)return false;
  view.logCursor??=first;
  const prefix=view.bs.def.p.name+'：「'+view.bs.atk.card.name+'」DP';
  if(entries.some(entry=>entry.s?.startsWith(prefix)))view.damaged=true;
  return true;
}
function usedCards(side){return side.card?[side.card,...side.heavy]:[];}
function battleSources(bs){
  if(!bs)return [];
  const hand=document.querySelector('#nvhand');
  const viewer=hand?.dataset.seat;
  return [bs.atk,bs.def].map(side=>{
    const own=viewer===String(side.p.idx);
    const fallback=own?hand?.getBoundingClientRect():rectOf('#app .nv-backs');
    return usedCards(side).map(c=>own?(hand.querySelector(`[data-uid="${c.uid}"]`)?.getBoundingClientRect()||fallback):fallback);
  });
}
function battleClone(view,node,cls,rect=node.getBoundingClientRect()){
  const el=node.cloneNode(true);
  el.classList.add(cls);el.setAttribute('aria-hidden','true');
  el.removeAttribute('data-play-index');
  el.style.cssText+=`;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  L().appendChild(el);view.elements.add(el);
  return {el,rect};
}
function finishBattleClone(view,el){el.remove();view.elements.delete(el);}
function battleFlight(view,node,source,ms){
  const {el,rect}=battleClone(view,node,'fx-battle-card');
  const dx=source.left+(source.width-rect.width)/2-rect.left;
  const dy=source.top+(source.height-rect.height)/2-rect.top;
  void anim(node,[{opacity:0},{opacity:0,offset:.85},{opacity:1}],ms,view.controller.signal);
  const task=anim(el,[{transform:`translate(${dx}px,${dy}px) scale(.85)`,opacity:.65},{transform:'translate(0,0)',opacity:1}],ms,view.controller.signal);
  view.flights.add(task);
  task.then(()=>{finishBattleClone(view,el);view.flights.delete(task);});
}
function resultWait(ms,signal){
  return new Promise(resolve=>{
    if(signal.aborted){resolve();return;}
    const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
    const timer=setTimeout(done,ms);
    signal.addEventListener('abort',done,{once:true});
  });
}
function revealResultLog(view){
  if(view.logCursor==null||view.logCursor>=G.log.length)return;
  view.logCursor++;
  refreshRecentLog(true);
}
function glowResult(view,ratio){
  const winner=view.bs.success?'at':'df';
  const color=winner==='at'?'#ff9d76':'#8bbaff';
  const signal=view.controller.signal;
  return Promise.all(['at','df'].map(key=>{
    const el=document.querySelector(`[data-battle-total="${key}"]`);
    if(!el)return;
    const frames=key===winner
      ?[{transform:'scale(1)'},{transform:'scale(1.16)',textShadow:`0 0 14px ${color}`,offset:.28},{transform:'scale(1)',textShadow:'none'}]
      :[{opacity:1},{opacity:.48,offset:.28},{opacity:1}];
    return anim(el,frames,320*ratio,signal);
  }));
}
function shakeDamage(view,ratio){
  if(!view.bs.success||!view.damaged)return;
  const seat=view.bs.def.p.idx;
  const card=document.querySelector(`.nv-side[data-side-seat="${seat}"] .nv-char`);
  if(!card)return;
  return anim(card,[{translate:'0px'},{translate:'-5px',boxShadow:'0 0 14px #ff8888aa'},{translate:'5px'},{translate:'-3px'},{translate:'0px'}],220*ratio,view.controller.signal);
}
async function battleImpact(view,stacks,center,ratio){const signal=view.controller.signal;try{await Promise.all([...view.flights,window.UVS_FX45?.motionDone()]);if(signal.aborted)return;fxSession.result={bs:view.bs,turn:G.turn};revealResultLog(view);render();const amount=view.characters.filter(s=>s.seat===view.bs.def.p.idx).reduce((n,s)=>n+Math.max(0,s.next.damage-s.previous.damage),0)||(view.damaged?view.bs.dp:0);await Promise.all([window.UVS_FX45?.impact(view.bs,amount,signal),...[...new Set(view.characters.map(s=>s.seat))].map(seat=>{const changes=view.characters.filter(s=>s.seat===seat);return presentCharacter({...changes.at(-1),previous:changes[0].previous},ratio,signal,fxSession);})]);}finally{finishBattleView(view);}}
function pulseTotals(keys=['at','df']){
  for(const key of keys){
    const el=document.querySelector(`[data-battle-total="${key}"]`);
    if(el)void anim(el,[{transform:'scale(1)'},{transform:'scale(1.12)'},{transform:'scale(1)'}],160*(base()/300));
  }
}
function battleFrame(bs,sources){
  const ms=base();
  if(!ms||!bs){
    clearBattleView();
    if(!G.replaying&&bs?.stage==='result')fxSession.result={bs,turn:G.turn};
    return;
  }
  if(battleView?.bs!==bs){
    clearBattleView();
    battleView=createBattleView(bs);
  }
  const view=battleView;
  if(view.impact)document.querySelector('#app .nv-center')?.setAttribute('data-impact','');
  const stacks=[bs.atk,bs.def].map((side,index)=>{
    const stack=document.querySelector(`[data-play-seat="${side.p.idx}"] .nv-stack`);
    const cards=usedCards(side);
    for(let i=view.counts[index];i<cards.length;i++){
      const node=stack?.querySelector(`[data-play-index="${i}"]`);
      if(node&&sources[index]?.[i]&&!window.UVS_FX45?.handlesMotion)battleFlight(view,node,sources[index][i],(i?195:245)*ms/300);
    }
    view.counts[index]=cards.length;
    return stack;
  });
  const totals=[bs.at,bs.df],changed=['at','df'].filter((_,i)=>Number.isFinite(view.totals[i])&&view.totals[i]!==totals[i]);
  if(changed.length)pulseTotals(changed);
  view.totals=totals;
  if(bs.stage==='result'&&!view.resolved){
    view.resolved=true;
    const center=rectOf('#app .nv-totals');
    if(center)view.completion=battleImpact(view,stacks,center,ms/300);
    else finishBattleView(view);
  }
}
FX.finishBattle=()=>battleView?.completion;
FX.recentLogEnd=()=>battleView?.logCursor;
document.querySelector('#app').addEventListener('click',event=>{
  if(!battleView?.completion||battleView.finished||G.prompt||document.querySelector('#overlay.on,dialog[open]'))return;
  if(event.target.closest('button,[data-zone],.nv-played[role="button"]'))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  finishBattleView(battleView);
},true);
FX.battleFrame=battleFrame;
FX.battleSources=battleSources;
FX.resumeBattle=bs=>{
  clearBattleView();
  resetCharacters();
  if(!bs)return;
  battleView=createBattleView(bs);
  battleView.counts=[usedCards(bs.atk).length,usedCards(bs.def).length];
  battleView.totals=[bs.at,bs.df];
  battleView.resolved=bs.stage==='result';
  battleView.finished=battleView.resolved;
};
// G.log の行 → 演出
function fromLog(s){if(!G.replaying&&G.bs&&(s.startsWith('公開：')||/^P\d+：重撃「/.test(s)))render();}
function push(effect){
  const session=fxSession;
  if(!session||session.controller.signal.aborted)return;
  session.queue.push(effect);
  if(session.task)return;
  session.task=Promise.resolve().then(async()=>{
    const signal=session.controller.signal;
    try{
      while(!signal.aborted&&session.queue.length){
        const next=session.queue.shift();
        try{await next(signal);}catch(error){if(!signal.aborted)console.error('UVS FX',error);}
      }
    }finally{
      session.task=null;
    }
  });
}
FX.skip=()=>{if(!fxSession)return;const previous=fxSession;previous.controller.abort();previous.queue.length=0;fxSession={...previous,controller:new AbortController(),queue:[],task:null};if(battleView)finishBattleView(battleView);resetCharacters();if(layer)layer.replaceChildren();};
FX.drain=()=>fxSession?.task;
// G.log に積むたびに演出を作る（エンジンの log と、カード定義側の log の両方がここを通る）
const _setup=setupGame;setupGame=function(){fxSession?.controller.abort();clearBattleView();const r=_setup.apply(this,arguments);
  const game=G;
  fxSession={controller:new AbortController(),queue:[],task:null,result:null};
  resetCharacters();
  if(layer)layer.replaceChildren();
  const arr=G.log;arr.push=function(...xs){const first=this.length;const n=Array.prototype.push.apply(this,xs);
    if(G!==game)return n;
    observeCharacters();
    if(stageResultLog(xs,first))return n;
    if(!G.replaying)refreshRecentLog(true);
    for(const x of xs)try{fromLog(String(x&&x.s!=null?x.s:x));}catch(e){}
    return n;};return r;};
// 次の判断の前に演出を待つ（人間・CPUとも）
const _mr=Replay.makeRecorder;Replay.makeRecorder=function(){const w=_mr.apply(this,arguments);
  return new Proxy(w,{get(t,k){const v=t[k];if(typeof v==='function'&&['prepAction','chooseGauge','attack','defend','heavy','chain','pickCards'].includes(k))return async function(...a){await Promise.all([FX.drain(),FX.finishBattle()]);return v.apply(t,a);};return v;}});};
})();
