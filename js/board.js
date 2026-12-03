'use strict';
// v1.8 新UI（2026-11-06）。描画とHuman（人間の操作）だけを差し替える。エンジン・AI・再現ログの形式は変えない
(function(){
const COLC={'陽':'c陽','陰':'c陰','閃':'c閃'};
function nvGval(p,who,right){return `<div class="nv-gval ${right?'right':''}"><span class="who">${who}のゲージ</span><div class="v"><span class="y" data-zone="yo" data-p="${p.idx}">陽 ${yo(p)}</span><span class="n" data-zone="in" data-p="${p.idx}">陰 ${inn(p)}</span></div></div>`;}
function nvInfo(p,opponent){
  const nums=`<div class="nums"><span>山札 <b>${p.deck.length}</b></span><span class="z" data-zone="discard" data-p="${p.idx}">捨札 <b>${p.discard.length}</b></span><span class="z" data-zone="damage" data-p="${p.idx}">ダメ <b>${window.FX?.character(p).damage??p.damage.length}</b></span></div>`;
  const nd=chainNeeds(p);let gr='';
  if(nd.length){const ban=chainBanned(p);gr=`<div class="gr ${ban?'ban':''}">${ban?'連撃不可 ':'使用条件：'}${nd.map(n=>{const ok=gaugeAll(p).some(x=>x.name===n);return `<span class="${ok?'lit':'off'}">${n}${ok?'✓':'✗'}</span>`;}).join(' ')}</div>`;}
  else gr='<div class="gr"><span class="off">緑なし</span></div>';
  return `<div class="nv-info ${opponent?'opp':'own'}">${opponent?gr+nums:nums+gr}</div>`;
}
function nvGauge(p,z){const arr=z==='yo'?p.gYo:p.gIn;
  return `<div class="nv-g ${z}" data-zone="${z}" data-p="${p.idx}"><div class="h">${z==='yo'?'陽':'陰'}</div><div class="col">${arr.slice(-7).map(c=>`<div data-gauge-uid="${c.uid}" class="stub ${COLC[c.color]||'cx'}">${c.name}</div>`).join('')}</div></div>`;}

// Presentation-only artwork mapping. Each character level has its own image slot.
// Lv1-Lv5 currently point to the same file; replace individual entries to add unique art later.
// Crop settings for battle portraits at Lv4–5: [scale, horizontal %, vertical %].
const UVS_ATTACK_ART_CROP=Object.freeze({
  '飛鳥':[1.19,47,22],
  '柳生':[1.21,49,22],
  '斑鳩':[1.23,48,30],
  '葛城':[1.14,49,25],
  '雲雀':[1.16,50,21]
});
function nvChar(p,flip,lit,picked){const ch=window.FX?.character(p).card??p.charDeck[0];const level=window.FX?.levelNotice(p);const sups=p.supports.map(s=>s.card.name).join('・');const artPath=UVS_CHAR_ART_PATH[p.charName]?.[ch.lv];
  const crop=ch.lv>=4&&UVS_ATTACK_ART_CROP[p.charName];
  const artClass=crop?'uvs-character-art attack-crop':'uvs-character-art';
  const artStyle=crop?` style="--art-scale:${crop[0]};--art-x:${crop[1]}%;--art-y:${crop[2]}%"`:'';
  const artHtml=artPath?`<img class="${artClass}"${artStyle} src="${artPath}" alt="" aria-hidden="true" onerror="this.remove()">`:'';
  return `<div class="nv-char ${flip?'flip':''} ${lit?'lit':''} ${picked?'picked':''}" ${lit?'data-charv="1"':`data-uid="${ch.uid}"`}>${artHtml}<div class="t"><b>${p.charName}</b><span>Lv${ch.lv}</span></div><div class="s">AT ${ch.at}・DF ${ch.df}</div><div class="x">${cardText(ch)||''}</div>${level?`<span class="nv-level-notice">Lv${level.from} → Lv${level.to}</span>`:''}${sups?`<div class="sup">使用中：${sups}</div>`:''}${lit&&G.prompt.spec.charLabel?`<div class="sup">タップ：${G.prompt.spec.charLabel}</div>`:''}</div>`;}
function nvStack(p,opponent){
  const bs=G.bs;
  const side=bs&&(bs.atk.p===p?bs.atk:bs.def);
  const label=side&&side.card?`${side===bs.atk?'攻撃':'防御'}${side.heavy.length?` · 重撃 ${side.heavy.length}枚`:''}`:'使用カード';
  let content='';
  if(side?.card){
    const cards=[side.card,...side.heavy];
    const boost=side===bs.atk?bs.boost?.atk:bs.boost?.def;
    const back=bs.stage==='def';
    content=`<div class="nv-stack" style="--steps:${cards.length-1||1}">${cards.map((c,i)=>`<div class="nv-stack-card${opponent?' opponent':''}" data-play-index="${i}" style="--index:${i};--depth:${cards.length-i}">${cardHTML(c,{small:true,back,boost:i===0?boost:null})}</div>`).join('')}</div>`;
  }else if(side&&bs.stage!=='def'){
    content='<span class="nv-played-wait">防御なし</span>';
  }
  const inspect=side?.card&&bs.stage!=='def'?' role="button" tabindex="0" aria-label="使用カードの詳細"':'';
  return `<div class="nv-played" data-play-seat="${p.idx}"${inspect}><span class="nv-played-label">${label}</span>${content}</div>`;
}
function nvTotals(me,op){
  const bs=G.bs;
  const attacker=bs?.atk.p.idx??G.cur;
  const value=(p,label)=>{
    const key=p.idx===attacker?'at':'df';
    const total=Number.isFinite(bs?.[key])?bs[key]:'—';
    return `<span class="combatant ${key==='at'?'atk':'def'}"><span class="seat">${label}</span>${key.toUpperCase()} <b data-battle-total="${key}">${total}</b></span>`;
  };
const result=window.FX?.resultNotice();
  const notice=result?`<span class="nv-outcome ${result.success?'hit':'guard'}">${result.success?'HIT DP'+result.dp:'GUARD'}</span>`:'';
  return `<div class="nv-totals">${value(op,'相手')}<span class="sep" aria-hidden="true">｜</span>${value(me,'自分')}${notice}</div>`;
}
function showBattleStack(seat){
  const bs=G.bs;
  if(!bs||bs.stage==='def')return;
  const attack=bs.atk.p.idx===seat;
  const side=attack?bs.atk:bs.def;
  if(!side.card)return;
  const details=[side.card,...side.heavy].map((card,i)=>`<section><small>${i?'重撃 '+i:'本体カード'}</small>${cardDetailHTML(card)}</section>`).join('');
  openOv(`<h2>${side.p.name}（${side.p.charName}）の${attack?'攻撃':'防御'}</h2><div class="stack-list">${details}</div>`);
  $('#overlay .ov').classList.add('nv-stack-detail');
}
function nvSide(p,opponent,lit=false){
  const gauges=`<div class="nv-gs ${opponent?'opp':''}">${nvGauge(p,'yo')}${nvGauge(p,'in')}</div>`;
  const char=nvChar(p,opponent,lit,!opponent&&pickKey()==='ch');
  return `<div class="nv-side ${opponent?'opp':'own'}${p.idx===G.cur?' is-active':''}" data-side-seat="${p.idx}">${opponent?char+nvStack(p,true)+gauges:gauges+nvStack(p,false)+char}</div>`;
}
function nvChoice(pr,me){ // 札を選ばない問い（ゲージの陽陰、結果の確認など）と、手札にない札を選ぶ問いは中央に出す
  if(!pr||pr.pi!==me.idx)return '';const sp=pr.spec;
  const outside=(sp.cards||[]).map(findCard).filter(c=>c&&!me.hand.includes(c));
  if(sp.cards&&!outside.length)return '';
  const cs=outside.length?`<div class="cards">${outside.map(c=>cardHTML(c,{sel:true,small:true})).join('')}</div>`:'';
  const bs=(sp.buttons||[]).map((b,i)=>`<button class="${b.primary||(!sp.cards&&i===0)?'primary':''}" data-bi="${i}">${b.label}</button>`).join('');
  return `<div class="nv-choice"><div class="q">${sp.title}</div>${cs}<div class="bs">${bs}</div></div>`;}
function nvHand(p,show){
  if(!show)return `<div class="nv-hand"><span class="small" style="margin:auto">相手の操作中</span></div>`;
  const pr=G.prompt;const mine=pr&&pr.pi===p.idx;const sel=mine&&pr.spec.cards?pr.spec.cards:null;
  // 使える札を右から並べる：選べない・使えない札を左、選べる札を右へ
  const h=p.hand.map((c,i)=>({c,i,r:sel?(sel.includes(c.uid)?2:(usableNow(p,c)?1:0)):(usableNow(p,c)?1:0)}));
  h.sort((a,b)=>a.r-b.r||(needMark(p,a.c)-needMark(p,b.c))||a.i-b.i);
  const pk=pickKey();const cards=h.map(({c})=>{const s=!!(sel&&sel.includes(c.uid));const html=cardHTML(c,{sel:s,dis:!!(sel&&!s),dimu:!usableNow(p,c),text:true,boost:handBoost(p,c),need:needMark(p,c)});return (pk==='c'+c.uid)?html.replace('class="card ','class="card picked '):html;}).join('');
  const pass=(mine&&pr.spec.cards)?(pr.spec.buttons||[]).map((b,i)=>`<div class="nv-pass ${b.primary?'primary':''} ${pickKey()==='b'+i?'picked':''}" data-bi="${i}" role="button">${b.label}</div>`).join(''):'';
  return `<div class="nv-hand" id="nvhand" data-seat="${p.idx}">${cards||'<span class="small" style="margin:auto 0">手札なし</span>'}${pass}</div>`;}
// 2026-11-06：誤操作対策。選べる札・「出さない」札・キャラ能力は、1回目のタップで持ち上げ、同じものをもう一度タップで決定

let cardPeek=null,cardPeekPrompt=null;
function closeCardPeek(){if(cardPeek)cardPeek.remove();cardPeek=null;cardPeekPrompt=null;}
async function pickGaugeCards(p,owner,cards,n,title,heading){
  const gauge=[...owner.gYo,...owner.gIn];
  if(!Number.isInteger(n)||n<1||new Set(cards.map(c=>c.uid)).size<n||cards.some(c=>!gauge.includes(c))){
    throw new Error(`忍ゲージ選択の候補が無効: T${G.turn} ${title} 必要=${n} 候補=${cards.map(c=>c.uid).join(',')}`);
  }
  closeCardPeek();
  closeOv();
  const {cards:chosen}=await uiPrompt(p.idx,{title,gaugePick:{owner,cards,n,heading}});
  return chosen;
}
const pickCardsDefault=Human.pickCards;
Human.pickCards=async function(p,cards,n,title,allowLess){
    if(/^秘伝「.+」のコスト：捨てる.+属性のカードを選択$/.test(title)){
      return pickGaugeCards(p,p,cards,n,title,'秘伝忍法・コスト選択');
    }
    if(title==='本能のままに：忍ゲージから捨て札にするカードを選択'){
      return pickGaugeCards(p,p,cards,n,title,'本能のままに・忍ゲージ破壊');
    }
    if(title==='本能のままに：研究斑鳩Lv3で捨てるゲージ'){
      return pickGaugeCards(p,p,cards,n,title,'斑鳩Lv3・忍ゲージ破壊');
    }
    if(title==='研究斑鳩Lv5：相手ゲージを破壊'){
      return pickGaugeCards(p,P[1-p.idx],cards,n,title,'斑鳩Lv5・忍ゲージ破壊');
    }
    return pickCardsDefault.call(this,p,cards,n,title,allowLess);
};
let gaugePickView=null;
function syncGaugePickView(prompt){
  if(gaugePickView?.prompt===prompt)return;
  if(gaugePickView){
    gaugePickView.dialog.close();
    gaugePickView.dialog.remove();
    gaugePickView=null;
  }
  if(!prompt?.spec.gaugePick)return;
  const {owner,cards,n,heading}=prompt.spec.gaugePick;
  const candidates=new Map(cards.map(card=>[card.uid,card]));
  const allCards=new Map([...owner.gYo,...owner.gIn].map(card=>[card.uid,card]));
  const selected=new Set();
  const dialog=document.createElement('dialog');
  dialog.className='hiden-cost';
  dialog.setAttribute('aria-labelledby','hiden-cost-title');
  const gauge=(label,group)=>`<h3>${label}</h3><div class="hiden-cost-grid">${group.map(card=>`
    <div class="hiden-cost-entry">
      <button type="button" class="hiden-cost-card" data-cost-uid="${card.uid}" aria-pressed="false"${candidates.has(card.uid)?'':' disabled'}>${cardHTML(card)}</button>
      <button type="button" class="hiden-cost-info" data-info-uid="${card.uid}" aria-label="${card.name}の詳細">ⓘ</button>
    </div>`).join('')||'<span>カードなし</span>'}</div>`;
  dialog.innerHTML=`<header>
    <h2 id="hiden-cost-title" tabindex="-1">${heading}</h2>
    <div>${prompt.spec.title}</div><div>選択者：${P[prompt.pi].name} ／ 対象：${owner.name}の忍ゲージ</div><div data-cost-count aria-live="polite"></div>
  </header>
  <div class="hiden-cost-scroll" data-cost-list>
    ${gauge('陽ゲージ',owner.gYo)}${gauge('陰ゲージ',owner.gIn)}
  </div>
  <div class="hiden-cost-scroll" data-cost-detail hidden></div>
  <footer>
    <button type="button" class="primary" data-cost-confirm disabled>選択確定</button>
    <button type="button" data-cost-back hidden>選択画面に戻る</button>
  </footer>`;
  const list=dialog.querySelector('[data-cost-list]');
  const detail=dialog.querySelector('[data-cost-detail]');
  const confirm=dialog.querySelector('[data-cost-confirm]');
  const back=dialog.querySelector('[data-cost-back]');
  let infoButton;
  function update(){
    dialog.querySelector('[data-cost-count]').textContent=`選択 ${selected.size} / 必要 ${n} 枚`;
    confirm.disabled=selected.size!==n;
    for(const button of dialog.querySelectorAll('[data-cost-uid]')){
      const uid=Number(button.dataset.costUid);
      const chosen=selected.has(uid);
      button.setAttribute('aria-pressed',String(chosen));
      button.disabled=!candidates.has(uid)||(!chosen&&selected.size===n);
    }
  }
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled||G.prompt!==prompt)return;
    if(button===back){
      detail.hidden=true;
      detail.innerHTML='';
      list.hidden=false;
      back.hidden=true;
      confirm.hidden=false;
      infoButton.focus();
      return;
    }
    if(!detail.hidden)return;
    if(button===confirm){
      if(selected.size!==n)return;
      const chosen=Array.from(selected,uid=>candidates.get(uid));
      if(chosen.some(card=>!card||(!owner.gYo.includes(card)&&!owner.gIn.includes(card)))){
        console.error('忍ゲージ選択が無効', {turn:G.turn,title:prompt.spec.title,selected:[...selected]});
        return;
      }
      resolvePrompt({cards:chosen});
      syncGaugePickView(null);
      return;
    }
    if(button.dataset.infoUid){
      const card=allCards.get(Number(button.dataset.infoUid));
      if(!card)return;
      infoButton=button;
      list.hidden=true;
      confirm.hidden=true;
      detail.innerHTML=cardDetailHTML(card);
      detail.hidden=false;
      back.hidden=false;
      back.focus();
      return;
    }
    const uid=Number(button.dataset.costUid);
    if(!candidates.has(uid))return;
    if(selected.has(uid))selected.delete(uid);
    else if(selected.size<n)selected.add(uid);
    update();
  });
  gaugePickView={prompt,dialog};
  document.body.appendChild(dialog);
  update();
  dialog.showModal();
  dialog.querySelector('#hiden-cost-title').focus();
}
function showCardPeek(c){
  if(!c)return;closeCardPeek();cardPeekPrompt=G.prompt;
  cardPeek=document.createElement('div');cardPeek.id='cardpeek';
  const canDecide=G.prompt?.spec.cards?.includes(c.uid)&&pickKey()==='c'+c.uid;
  const hint=canDecide?'もう一度タップで決定：「'+c.name+'」\n'+G.prompt.spec.title:'閲覧用のカード詳細です。';
  cardPeek.innerHTML='<section class="cardpeek-panel'+(detail47HasArt(c)?'':' compact47')+'" role="dialog" aria-label="カード詳細"><button id="cardpeek-close" aria-label="カード詳細を閉じる">×</button>'+enlargedCardHTML(c)+'<p class="cardpeek-hint"></p></section>';
  cardPeek.querySelector('.cardpeek-hint').textContent=hint+'\n×または外側をタップで閉じる';
  cardPeek.querySelector('#cardpeek-close').onclick=e=>{e.stopPropagation();closeCardPeek();};
  document.body.appendChild(cardPeek);
}
document.addEventListener('click',e=>{
  if(!cardPeek||cardPeek.querySelector('.cardpeek-panel').contains(e.target))return;
  const handCard=e.target.closest('#nvhand .card.sel[data-uid]');
  const confirmsPick=handCard&&pickKey()==='c'+handCard.dataset.uid;
  closeCardPeek();
  if(!confirmsPick){e.preventDefault();e.stopPropagation();}
},true);

function pickKey(){const pr=G.prompt;if(!pr||UI.pickFor!==pr)return null;return UI.pick||null;}
function setPick(k){UI.pickFor=G.prompt;UI.pick=k;render();}
function pickHint(k){const pr=G.prompt;if(!k||!pr)return '';
  if(k.startsWith('c')){const c=findCard(+k.slice(1));if(!c)return '';const prep=G.phase==='prep'&&pr.spec.charValue!==undefined;
    const act=prep?(c.type==='support'?'を使う':(c.color==='閃'?'をゲージに置く（陽・陰を選ぶ）':`を${c.color}ゲージに置く`)):'を選ぶ';
    return `もう一度タップで決定：「${c.name}」${act}`;}
  if(k.startsWith('b')){const b=pr.spec.buttons[+k.slice(1)];return b?`もう一度タップで決定：${b.label}`:'';}
  if(k==='ch')return `もう一度タップで決定：${pr.spec.charLabel||'キャラ能力'}`;return '';}
function nvRender(){
  syncGaugePickView(G.prompt);
  if(cardPeek&&(cardPeekPrompt!==G.prompt||G.over))closeCardPeek();
  if(!P.length)return;
  const app=$('#app');app.classList.add('nv');
  const v=bottomIdx();const me=P[v],op=P[1-v];const showMe=!me.ai||G.spectate;
  const mine=G.cur===v;const PH={draw:'ドロー',prep:'準備',battle:'バトル',end:'終了'};
  const who=G.mode==='cpu'?(mine?'あなたのターン':'相手のターン'):`${P[G.cur]?P[G.cur].name:''}のターン`;
  const pr=G.prompt;const lit=!!(pr&&pr.pi===me.idx&&pr.spec.charValue);
  const sources=window.FX?.battleSources(G.bs);
  const ph=pickHint(pickKey());const ptxt=pr&&pr.pi===me.idx?(ph?`<b class="pk">${ph}</b>`:`${pr.spec.title}`):(G.over?'ゲーム終了':G.bs?.stage==='result'?'':P[G.cur]?.ai?'CPU思考中…':G.log.at(-1)?.s||'');
  app.innerHTML=`
  <div class="nv-bar">${G.mode!=='watch'?`<button id="btnundo" ${canUndo()&&undoTarget('step')>=0?'':'disabled'}>1手戻す</button><button id="btnturn" ${canUndo()&&undoTarget('turn')>=0?'':'disabled'}>ターン最初へ</button>`:''}<button id="btnlog">ログ</button><button id="btnrule">ルール</button>${G.over?'<button id="btnresult">リザルト</button>':'<button id="btnreset">最初から</button>'}<span class="sp"></span><span id="autostat">${autoStat}</span><span>${Replay.LOG_VERSION}</span></div>
  <div class="nv-opbar"><span><span class="nv-turn ${mine?'mine':'theirs'}">T${G.turn} ${who}・${PH[G.phase]||''}</span>　${op.name}${op.ai?'（CPU）':''}</span><small class="small" data-ui-version style="white-space:nowrap">${UI_VER}</small><span class="nv-backs">手札 ${op.hand.slice(0,8).map(()=>'<i></i>').join('')}<b>${op.hand.length}</b></span></div>
  <div class="nv-row">${nvInfo(op,true)}${nvGval(op,'相手',true)}</div>
  <div class="nv-mid"><div class="nv-center">${nvSide(op,true)}${nvTotals(me,op)}${nvSide(me,false,lit)}${nvChoice(pr,me)}</div></div>
  <div class="nv-row">${nvGval(me,'自分',false)}${nvInfo(me,false)}</div>
  <div class="nv-status"><div class="nv-prompt ${pr&&pr.pi===me.idx?'':'idle'}" id="nvprompt">${ptxt}</div></div>
  <button type="button" id="nvrecent" class="nv-recent" aria-label="直近のログ。タップで詳細を表示"></button>
  ${nvHand(me,showMe)}`;
  refreshRecentLog();
  $('#nvrecent').onclick=showLog;
  app.querySelectorAll('.nv-played[role="button"]').forEach(stack=>{
    const open=()=>showBattleStack(Number(stack.dataset.playSeat));
    stack.onclick=open;
    stack.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
  });
  window.FX?.battleFrame(G.bs,sources);
  app.querySelectorAll('[data-bi]').forEach(b=>b.onclick=e=>{e.stopPropagation();const p2=G.prompt;if(!p2)return;const k='b'+b.dataset.bi;if(b.classList.contains('nv-pass')&&pickKey()!==k){setPick(k);return;}const sp=p2.spec.buttons[+b.dataset.bi];UI.pick=null;resolvePrompt({value:sp.value});});
  app.querySelectorAll('[data-uid]:not(.nv-stack [data-uid])').forEach(el=>el.onclick=e=>{e.stopPropagation();const uid=+el.dataset.uid;const p2=G.prompt;if(p2&&p2.spec.cards&&p2.spec.cards.includes(uid)&&el.classList.contains('sel')){const k='c'+uid;if(pickKey()!==k){setPick(k);showCardPeek(findCard(uid));return;}closeCardPeek();UI.pick=null;resolvePrompt({card:findCard(uid)});return;}showCardPeek(findCard(uid));});
  app.querySelectorAll('[data-charv]').forEach(el=>el.onclick=()=>{const p2=G.prompt;if(!(p2&&p2.spec.charValue))return;if(pickKey()!=='ch'){setPick('ch');return;}UI.pick=null;resolvePrompt({value:p2.spec.charValue});});
  app.querySelectorAll('[data-zone]').forEach(el=>el.onclick=e=>{e.stopPropagation();showZone(P[+el.dataset.p],el.dataset.zone);});
  const hd=$('#nvhand');if(hd)hd.scrollLeft=hd.scrollWidth;
  const bu=$('#btnundo');if(bu)bu.onclick=()=>doUndo('step');const bt=$('#btnturn');if(bt)bt.onclick=()=>doUndo('turn');
  $('#btnlog').onclick=showLog;$('#btnrule').onclick=showRules;const result=$('#btnresult');if(result)result.onclick=()=>openResult();else $('#btnreset').onclick=()=>{if(G.prompt)resolvePrompt({value:'__abort'});location.reload();};
}
render=nvRender;
window.UVS_TUTORIAL_UI={closeCardPeek,showCardPeek,get peek(){return cardPeek},get pick(){return pickKey()}};
const _start=startScreen;startScreen=function(){$('#app').classList.remove('nv');return _start.apply(this,arguments);};
// ---- 人間の操作：すべて手札から ----
Human.prepAction=async function(p,opts,ctx){
  const has=v=>opts.find(o=>o.value===v);const go=has('go');const lv=has('lv5');
  const cards=[...(has('gauge')?ctx.gaugeable:[]),...(has('support')?ctx.sups:[])];
  const what=[has('gauge')?'ゲージに置く札':'',has('support')?'使うサポート':''].filter(Boolean).join('／');
  const r=await uiPrompt(p.idx,{title:`準備：${what?what+'をタップ':'置ける札・使える札なし'}${lv?'（キャラ能力も使えます）':''}`,cards:cards.map(c=>c.uid),buttons:[{value:'go',label:go?go.label:'次へ',primary:true}],charValue:lv?'lv5':null,charLabel:lv?lv.label:null});
  if(r.card){if(r.card.type==='support')return{type:'support',card:r.card};const g=r.card.color==='閃'?await this.chooseGauge(p,r.card):(r.card.color==='陽'?'yo':'in');return{type:'gauge',card:r.card,gauge:g};}
  if(r.value==='lv5')return{type:'lv5'};
  return{type:r.value==='__abort'?'__abort':'go'};
};
Human.chain=async function(p,avail){
  const greens=p.hand.filter(c=>c.color==='飛'&&canAttack(p,c,'R'));
  const r=await uiPrompt(p.idx,{title:'連撃：追加攻撃に使う緑をタップ（宣言するとこの攻撃札は捨て札）',cards:greens.map(c=>c.uid),buttons:[{value:null,label:'連撃しない'}]});
  if(r.card){UI.preGreen=r.card.uid;return 'R';}UI.preGreen=null;return null;
};
const _attack=Human.attack;
Human.attack=async function(p,usable,mode){
  if(mode&&UI.preGreen!=null){const c=usable.find(x=>x.uid===UI.preGreen);UI.preGreen=null;if(c)return c;}
  return _attack.call(this,p,usable,mode);
};
})();
