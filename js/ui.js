function displayCardIcons(c){
  const icons=[...(c.icons||[])];
  if(c.heavySelf&&typeof G!=='undefined'&&G&&G.bs){
    for(const side of [G.bs.atk,G.bs.def])if(side&&side.card&&side.card.name===c.name&&side.p&&side.p.hand.includes(c)&&!icons.includes('U'))icons.push('U');
  }
  return icons;
}
/* ---------- コントローラ：人間 ---------- */
const Human={
  async prepAction(p,opts,ctx){
    const r=await uiPrompt(p.idx,{title:'準備フェイズ（スタンバイ／サポート）',buttons:opts});
    if(r.value==='gauge'){const c=await pickCard(p,ctx.gaugeable,'ゲージに置くカードを選択',true,'やめる');if(!c)return{type:'none'};const g=c.color==='閃'?await this.chooseGauge(p,c):(c.color==='陽'?'yo':'in');return{type:'gauge',card:c,gauge:g};}
    if(r.value==='support'){const c=await pickCard(p,ctx.sups,'使うサポートカードを選択',true,'やめる');if(!c)return{type:'none'};return{type:'support',card:c};}
    return{type:r.value};
  },
  async chooseGauge(p,card){const r=await uiPrompt(p.idx,{title:`「${card.name}」をどちらのゲージに置きますか`,buttons:[{value:'yo',label:`陽ゲージ（${yo(p)}）`},{value:'in',label:`陰ゲージ（${inn(p)}）`}]});return r.value;},
  async attack(p,usable,mode){
    if(mode)return await pickCard(p,usable,'【連撃】追加攻撃に使う緑カードを選択',false);
    return await pickCard(p,usable,'アタックカードを選択（裏向きで提出）',true,'バトルせずにターン終了');
  },
  async defend(p,usable,info){const note=info.mode==='R'?`【連撃】緑カード（+700、こちらの重撃・テキスト不可）が来ます。必要DF${charAT(info.attacker)+700}。緑で受ければ無条件で防御成功。`:'';return await pickCard(p,usable,`${info.attacker.name}のアタック：${note}ディフェンスカードを選択（裏向き）`,true,'ディフェンスしない（確定ヒット）');},
  async heavy(p,elig,ctx){const need=ctx.isAtk?ctx.df-ctx.at:ctx.at-ctx.df+100;const st=need<=0?'現在このまま勝ち':`あと+${need}で${ctx.isAtk?'成功':'防げる'}（同値は攻撃側の勝ち）`;const dp=ctx.dp===0?'このアタックはDP0（通ってもダメージなし）':`このアタックのDPは${ctx.dp}`;return await pickCard(p,elig,`重撃（${ctx.isAtk?'アタック側':'ディフェンス側'}）：AT${ctx.at} vs DF${ctx.df}。${st}。${dp}`,true,'パス');},
  async chain(p,avail){const b=[{value:'R',label:'【連撃】緑カードで追加バトル'},{value:null,label:'宣言しない（カードはゲージへ）'}];const r=await uiPrompt(p.idx,{title:'連撃を宣言しますか？（宣言するとこのカードは捨て札）',buttons:b});return r.value;},
  async pickCards(p,cards,n,title,allowLess){
    const sel=[];
    while(sel.length<n){
      const rest=cards.filter(c=>!sel.includes(c));if(!rest.length)break;
      const c=await pickCard(p,rest,`${title}（${sel.length}/${n}）`,allowLess||sel.length>0,sel.length?'決定':'0枚で決定');
      if(!c)break;sel.push(c);
    }
    return sel;
  },
};
/* ---------- UI ---------- */
const $=s=>document.querySelector(s);
function uiPrompt(pi,spec,needPass=true){
  return new Promise(res=>{
    const start=()=>{G.viewer=pi;G.prompt={pi,spec,res};render();};
    if(G.mode==='hotseat'&&needPass&&G.viewer!==pi){passScreen(pi,start);}else start();
  });
}
function pickCard(p,cards,title,allowNone,noneLabel){
  return uiPrompt(p.idx,{title,cards:cards.map(c=>c.uid),buttons:allowNone?[{value:null,label:noneLabel||'なし'}]:[]}).then(r=>r.card||null);
}
function resolvePrompt(v){const pr=G.prompt;if(!pr)return;G.prompt=null;pr.res(v);}
function passScreen(pi,cb){
  const ov=$('#overlay');ov.className='on';
  ov.innerHTML=`<div class="ov" style="text-align:center"><h2>${P[pi].name}（${P[pi].charName}）の操作です</h2><p class="small">端末を${P[pi].name}に渡してから押してください。相手の手札は見ないようにしましょう。</p><div class="btns" style="justify-content:center"><button class="primary" id="passok">手札を表示する</button></div></div>`;
  $('#passok').onclick=()=>{ov.className='';ov.innerHTML='';cb();};
}
// 手札に出すテキスト（「テキストなし」は空欄にする）
function cardText(c){const t=(c&&c.text)||'';return /^[（(]?テキストなし[）)]?$/.test(t.trim())?'':t;}
// 手札の札が、今の状態でテキストにより強化される分（アタックに出したときのAT／ディフェンスに出したときのDF）。
// 相手の札や重撃しだいの強化は、バトルで公開されるまで分からないので含めない
// 準備フェイズ（ゲージ置きの判断）で、緑の前提のうちまだゲージにない札に印をつける
function needMark(p,c){
  if(!c||c.type!=='battle'||G.cur!==p.idx||G.phase!=='prep')return false;
  const pr=G.prompt;if(!pr||pr.pi!==p.idx)return false;
  return chainNeeds(p).includes(c.name)&&!gaugeAll(p).some(x=>x.name===c.name);
}
function handBoost(p,c){
  if(!c||c.type!=='battle')return null;
  // 重撃として選ぶ場面では、重撃の札は素の値だけが足されるので強化表示を出さない（表示と計算を一致させる）
  if(G.prompt&&G.prompt.pi===p.idx&&/^重撃/.test(G.prompt.spec.title))return null;
  return cardBoost(p,c);
}
const CARD_NAME_BREAKS = {
  'リミットブレイク': ['リミット', 'ブレイク'],
  'くぐつダミー': ['くぐつ', 'ダミー'],
  'はじめのチョップ': ['はじめの', 'チョップ'],
  'ドラゴンダンス': ['ドラゴン', 'ダンス'],
  '本能のままに': ['本能の', 'ままに'],
  'サマーソルト': ['サマー', 'ソルト'],
  '鉄壁のガード': ['鉄壁の', 'ガード'],
  'ドラゴンバイト': ['ドラゴン', 'バイト'],
  'お尻からドーン': ['お尻から', 'ドーン'],
  'ドラゴンベアード': ['ドラゴン', 'ベアード'],
  'ハーフムーン': ['ハーフ', 'ムーン'],
  'もっかいウサギ蹴り': ['もっかい', 'ウサギ蹴り'],
  'サマーソルトリバース': ['サマーソルト', 'リバース'],
  'ふっとびさまーそると': ['ふっとび', 'さまーそると'],
  'スカイハイクロウ': ['スカイハイ', 'クロウ'],
  'ミドルキック': ['ミドル', 'キック'],
  '忍兎でブーン': ['忍兎で', 'ブーン'],
  'じっちゃんの太巻き': ['じっちゃんの', '太巻き'],
  '病院の待合室にて': ['病院の', '待合室にて'],
  '雲雀つっこみ': ['雲雀', 'つっこみ'],
  'アックスシュート': ['アックス', 'シュート'],
  'スカイハイラッシュ': ['スカイハイ', 'ラッシュ'],
  'ぐるぐるスピーン': ['ぐるぐる', 'スピーン'],
  '飛燕鳳閃・壱式': ['飛燕鳳閃・', '壱式'],
  'トルネードシュピンデル': ['トルネード', 'シュピンデル'],
  'インテリメガネ': ['インテリ', 'メガネ'],
  '海に行こう!': ['海に', '行こう!'],
};
function cardNameHTML(name){
  if(!Object.hasOwn(CARD_NAME_BREAKS,name))return name;
  const lines=CARD_NAME_BREAKS[name];
  const longest=Math.max(...lines.map(line=>line.length));
  return `<span class="card-name-lines" style="--name-length:${longest}">${lines.map(line=>`<span>${line}</span>`).join('')}</span>`;
}
function cardHTML(c,opts={}){
  if(opts.back)return `<div class="card back ${opts.small?'small':''}"></div>`;
  const sel=opts.sel?'sel':'';const dis=opts.dis?'dis':(opts.dimu&&!opts.sel?'dimu':'');
  if(c.type==='support')return `<div class="card card-frame support-card c${c.color} ${sel} ${dis} ${opts.small?'small':''} ${opts.text?'big':''}" data-uid="${c.uid}"><div class="tech-face"><div class="tech-head"><div class="nm">${cardNameHTML(c.name)}</div><div class="ic">SUP</div></div>
    <div class="tech-values"><div class="gp">${c.color} <span class="tech-gp">陽${c.gp.yo}/陰${c.gp.in}</span></div></div></div>${opts.text?`<div class="tx">${cardText(c)}</div>`:''}</div>`;
  if(c.type==='char')return `<div class="card ${sel} ${opts.small?'small':''}" data-uid="${c.uid}"><span class="ty">CHR</span><div class="nm">${c.name} Lv${c.lv}</div><div class="st">${c.at}/${c.df}</div></div>`;
  const ic=displayCardIcons(c).map(i=>i==='R'?'連':i==='U'?'重':i).join(' ');
  const tx=opts.text?`<div class="tx">${cardText(c)}</div>`:'';
  const eb=opts.boost||{};const nb=opts.need?'<span class="needb">連撃条件</span>':'';const num=(v,b)=>b?`<b class="up">+${v+b}</b>`:`+${v}`;
  return `<div class="card card-frame tech-card c${c.color} ${sel} ${dis} ${opts.small?'small':''} ${opts.text?'big':''}" data-uid="${c.uid}">
    <div class="tech-face"><div class="tech-head"><div class="nm">${cardNameHTML(c.name)}</div></div>${nb}
      <div class="tech-values">${ic?`<div class="ic">${ic}</div>`:''}<div class="st"><span class="tech-stats">${num(c.at,eb.at)}/${num(c.df,eb.df)}</span>${c.dp!==1?` <span class="tech-dp">DP${c.dp}</span>`:''}</div>
      <div class="gp"><span class="tech-gp">陽${c.gp.yo}/陰${c.gp.in}</span> ${c.tech}</div></div>
    </div>${tx}</div>`;
}
function usableNow(p,c){
  if(c.type==='support')return gpOK(p,c)&&(!c.canUse||c.canUse(p));
  if(c.type==='battle'){if(c.color==='飛')return (baseUsable(p,c)&&G.bs&&G.bs.mode==='R'&&G.bs.atk.p===p)||(G.bs&&G.bs.stage==='def'&&G.bs.def.p===p);return baseUsable(p,c);}
  return true;
}
function sortedHand(p){const pr=G.prompt;const selIds=(pr&&pr.pi===p.idx&&pr.spec.cards)?pr.spec.cards:null;const h=p.hand.map((c,i)=>({c,i,u:selIds?(selIds.includes(c.uid)?0:(usableNow(p,c)?1:2)):(usableNow(p,c)?0:1)}));h.sort((a,b)=>a.u-b.u||(needMark(p,b.c)-needMark(p,a.c))||a.i-b.i);return h.map(x=>x.c);}
function copyText(t,btn,cb){const done=ok=>{if(btn){btn.textContent=ok?'コピーしました':'コピー失敗（長押しで選択してください）';setTimeout(()=>btn.textContent='ログをコピー',2000);}if(cb)cb(ok);};
  try{navigator.clipboard.writeText(t).then(()=>done(true),()=>fallback());}catch(e){fallback();}
  function fallback(){try{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');document.body.removeChild(ta);done(ok);}catch(e){done(false);}}}
/* ---------- 再現ログ ---------- */
const SETTINGS={autoCopy:true,anim:'normal',respectMotion:false};
function uvsReducedMotion(){return SETTINGS.respectMotion===true&&!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;}
function uvsSyncMotion(settings=SETTINGS){document.body.dataset.motionMode=settings.anim==='off'?'off':settings.respectMotion===true&&!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'reduce':'on';}
let REC={ops:[]};
function replayText(){return Replay.build(G.meta,P,CONFIG,REC.ops);}
function fullLogText(){return G.log.map(l=>l.s).join('\n')+'\n\n'+replayText();}
let autoStat='';
function autoCopy(why){if(!SETTINGS.autoCopy||G.replaying)return;copyText(fullLogText(),null,ok=>{autoStat=`自動コピー${ok?'成功':'失敗'}（${why}）`;const el=$('#autostat');if(el)el.textContent=autoStat;});}
function findCard(uid){for(const p of P){for(const arr of [p.hand,p.deck,p.discard,p.damage,p.gYo,p.gIn,p.charDeck])for(const c of arr)if(c.uid==uid)return c;for(const s of p.supports)if(s.card.uid==uid)return s.card;}if(G.bs){for(const s of [G.bs.atk,G.bs.def]){if(s.card&&s.card.uid==uid)return s.card;for(const h of s.heavy)if(h.uid==uid)return h;}}return null;}
const UI={chainOpen:true}; // 連撃条件は最初から開いておく（ボタンで閉じられる）
const POWER_LAST=new Map();
function powerBox(p,kind,value){
 const key=p.idx+':'+kind;const prev=POWER_LAST.get(key);
 POWER_LAST.set(key,value);
 const changed=prev!==undefined&&prev!==value;
 const delta=changed?value-prev:0;
 return `<div class="power ${kind.toLowerCase()} ${changed?'changed':''}"><span class="power-label">${kind}</span><span class="power-num" data-power="${key}" data-from="${changed?prev:value}" data-to="${value}">${value}</span><span class="power-delta">${delta>0?'+'+delta:delta<0?String(delta):'&nbsp;'}</span></div>`;
}
function animatePowers(){
 const reduced=SETTINGS.anim==='off'||uvsReducedMotion();
 document.querySelectorAll('[data-power]').forEach(el=>{
   const from=Number(el.dataset.from),to=Number(el.dataset.to);
   if(from===to||reduced)return;
   // 右端の一の位から順番に桁を回す。各桁は必ず最終的な数字で止まる。
   const direction=to>from?1:-1;
   const a=String(Math.abs(Math.trunc(from))),b=String(Math.abs(Math.trunc(to)));
   const digits=Math.max(a.length,b.length);
   const before=a.padStart(digits,'0'),after=b.padStart(digits,'0');
   el.textContent='';el.setAttribute('aria-label',String(to));
   for(let i=0;i<digits;i++){
     const fromDigit=Number(before[i]),toDigit=Number(after[i]);
     const place=digits-1-i;
     const windowEl=document.createElement('span');windowEl.className='od-digit';windowEl.setAttribute('aria-hidden','true');
     const strip=document.createElement('span');strip.className='od-strip';
     // 0～9を複数周並べて、繰り上がり・繰り下がりを自然に見せる。
     for(let n=0;n<40;n++){const cell=document.createElement('span');cell.className='od-cell';cell.textContent=String(n%10);strip.appendChild(cell);}
     windowEl.appendChild(strip);el.appendChild(windowEl);
     const startIndex=20+fromDigit;
     let steps=direction>0?(toDigit-fromDigit+10)%10:(fromDigit-toDigit+10)%10;
     // 上位の桁も変化したときは下位の桁を一周させる。
     if(steps===0&&place===0)steps=10;
     const endIndex=startIndex+direction*steps;
     const height=1.18;
     strip.style.transform=`translateY(${-startIndex*height}em)`;
     const delay=place*105; // 一の位を先に、十・百・千の位へ
     const duration=480+Math.min(steps,10)*32;
     if(typeof strip.animate==='function'){
       const anim=strip.animate([
         {transform:`translateY(${-startIndex*height}em)`},
         {transform:`translateY(${-endIndex*height}em)`}
       ],{duration,delay,easing:'cubic-bezier(.19,.75,.2,1)',fill:'forwards'});
       anim.onfinish=()=>{strip.style.transform=`translateY(${-endIndex*height}em)`;anim.cancel();};
     }else{
       strip.style.transition=`transform ${duration}ms ease ${delay}ms`;
       requestAnimationFrame(()=>{strip.style.transform=`translateY(${-endIndex*height}em)`;});
     }
   }
 });
}
function shownPower(p,kind){
 const bs=G.bs;
 if(bs&&bs.stage!=='def'){
   if(kind==='ATK'&&bs.atk.p===p&&Number.isFinite(bs.at))return bs.at;
   if(kind==='DEF'&&bs.def.p===p&&Number.isFinite(bs.df))return bs.df;
 }
 // Selecting an attack before the battle is resolved uses the base stat; no speculative calculation.
 return kind==='ATK'?charAT(p):charDF(p);
}
// 連撃（緑）の条件札: そのデッキに入っている緑の needs を集める（表示専用）
function chainNeeds(p){const d=DECKS[p.deckKey];const out=[];for(const [n] of (d.list30||d.list)){const t=CARDS[n];if(t&&t.color==='飛'&&t.needs)for(const x of t.needs)if(!out.includes(x))out.push(x);}return out;}
function chainBanned(p){return !!(G.noChainTurn&&G.cur===p.idx);}
// 視点: 下（自分側）の席。CPU戦は人間、2人交代は操作中の人、観戦はP1
function bottomIdx(){return G.viewer!=null?G.viewer:0;}
// このバトルで p が出している札（ATK/DEFの横に置く）
function bslotHTML(p){
  const bs=G.bs;if(!bs)return '';
  const side=bs.atk.p===p?bs.atk:bs.def.p===p?bs.def:null;if(!side)return '';
  const isAtk=side===bs.atk;let main='';
  const bb=(bs.stage!=='def'&&bs.boost)?(isAtk?{at:bs.boost.atk.at}:{df:bs.boost.def.df}):null;
  if(isAtk)main=cardHTML(side.card,{small:true,back:bs.stage==='def',boost:bb});
  else main=bs.stage==='def'?'<div class="wait">ディフェンス<br>選択中…</div>':(side.card?cardHTML(side.card,{small:true,boost:bb}):'<div class="wait">ディフェンス<br>なし</div>');
  return `<div class="bslot">${main}${side.heavy.map(h=>`<div class="hv">${cardHTML(h,{small:true})}</div>`).join('')}</div>`;
}
function boardHTML(p,isMe,showHand){
  const ch=p.charDeck[0];
  const sups=p.supports.map(s=>`<span class="sup" data-uid="${s.card.uid}">${s.card.name}</span>`).join('');
  const turn=p.idx===G.cur?`turn ${p.idx===bottomIdx()?'mine':'theirs'}`:'';
  const power=p.idx===G.cur?powerBox(p,'ATK',shownPower(p,'ATK')):powerBox(p,'DEF',shownPower(p,'DEF'));
  const handInfo=showHand?`<span class="stat">手札 <b>${p.hand.length}</b></span>`:`<span class="stat">手札</span><span class="minihand">${p.hand.slice(0,10).map(()=>'<i></i>').join('')}<b>${p.hand.length}</b></span>`;
  const stats=`<span class="chip yo" data-zone="yo" data-p="${p.idx}">陽 ${yo(p)}</span>
    <span class="chip in" data-zone="in" data-p="${p.idx}">陰 ${inn(p)}</span>
    ${(isMe&&showHand&&chainNeeds(p).length)?`<span class="chip chain ${UI.chainOpen?'on':''} ${chainBanned(p)?'ban':''}" id="chainbtn">${chainBanned(p)?'連撃不可':'連撃'}</span>`:''}
    ${handInfo}<span class="stat">山札 <b>${p.deck.length}</b></span>
    <span class="chip" data-zone="discard" data-p="${p.idx}">捨て札 ${p.discard.length}</span>
    <span class="stat">キャラ残 <b>${p.charDeck.length}</b></span>${sups}`;
  const charPanel=`<div class="char-panel"><div class="char-identity" style="flex-direction:column;align-items:flex-start;gap:4px">
      <div class="row"><span class="name">${p.name}${p.ai?'（CPU）':''}</span><span class="chip dmg" data-zone="damage" data-p="${p.idx}">ダメージ ${p.damage.length}/${CONFIG.winDamage}</span></div>
      <span class="chip" data-uid="${ch.uid}">${p.charName} Lv${ch.lv}　<small>詳細</small></span>
      ${(isMe&&showHand&&UI.chainOpen&&chainNeeds(p).length)?`<div class="needs">${chainNeeds(p).map(n=>`<span class="${gaugeAll(p).some(x=>x.name===n)?'lit':'off'}">${n}</span>`).join('')}</div>`:''}</div>
    ${bslotHTML(p)}<div class="char-numbers" data-pw="${p.idx}">${power}</div></div>`;
  if(!isMe&&!showHand){ // 相手（手札は枚数だけ小さく）
    return `<div class="board op ${turn}">${charPanel}<div class="row" style="margin-top:4px">${stats}</div></div>`;
  }
  return `<div class="board ${isMe?'me':'op'} ${turn}">
   ${isMe?'':charPanel}
   ${isMe?charPanel:''}
   <div class="row" style="margin-top:4px">${stats}</div>
   ${(isMe&&showHand&&chainBanned(p))?`<div class="banmsg">このターンは連撃できません（${G.noChainBy||'相手の効果'}）</div>`:''}
   ${showHand?`<div class="hand">${sortedHand(p).map(c=>{const pr=G.prompt;const selectable=pr&&pr.pi===p.idx&&pr.spec.cards&&pr.spec.cards.includes(c.uid);const dim=pr&&pr.pi===p.idx&&pr.spec.cards&&!selectable;return cardHTML(c,{sel:selectable,dis:dim,dimu:!usableNow(p,c),text:true,boost:handBoost(p,c),need:needMark(p,c)});}).join('')||'<span class="small">手札なし</span>'}</div>`:''}
  </div>`;
}
const PHASES=[['draw','ドロー'],['prep','準備'],['battle','バトル'],['end','終了']];
function arenaHTML(){
  const bs=G.bs;const cp=P[G.cur];const mine=G.cur===bottomIdx();
  const who=cp?(G.mode==='cpu'?(mine?'あなたのターン':'相手のターン'):`${cp.name}のターン`):'';
  const bar=`<div class="phasebar ${mine?'mine':'theirs'}"><span class="who">T${G.turn} ${who}</span>${PHASES.map(([k,l])=>`<span class="${G.phase===k?'on':''}">${l}</span>`).join('')}</div>`;
  let res='';
  if(bs&&bs.stage==='result')res=`<div class="result" style="color:${bs.success?'#ff8a80':'#80d8ff'}">${bs.success?`アタック成功！ DP${bs.dp}`:'アタック失敗'}${bs.chainFrom||bs.mode==='R'?'（連撃）':''}</div>`;
  else if(G.noBattle&&!bs)res=`<div class="small" style="text-align:center">バトル禁止中（病院の待合室にて）</div>`;
  const lg=G.log.slice(-2).map(l=>`<div class="${l.hl?'hl':''}">${l.s}</div>`).join('');
  return `<div class="mid">${bar}${res}<div class="log" id="logtail" title="タップで全ログ">${lg}</div></div>`;
}
// ATK/DEFの内訳（表示と計算を一致させる）
function showPowerDetail(p){
  const bs=G.bs;let h=`<h2>${p.name}（${p.charName} Lv${p.charDeck[0].lv}）</h2><div class="detail">`;
  if(bs&&bs.stage!=='def'&&(bs.atk.p===p||bs.def.p===p)&&bs.at!=null){
    const isA=bs.atk.p===p;h+=`<p><b>${isA?'AT':'DF'} ${isA?bs.at:bs.df}</b> ＝ ${(isA?bs.atDetail:bs.dfDetail).join('＋')}</p><p class="small">相手：${isA?'DF '+bs.df+' ＝ '+bs.dfDetail.join('＋'):'AT '+bs.at+' ＝ '+bs.atDetail.join('＋')}</p><p class="small">同値はアタック側の勝ち。</p>`;
  }else h+=`<p>キャラの値：AT ${charAT(p)}／DF ${charDF(p)}</p><p class="small">${p.idx===G.cur?'このターンはアタック側なのでATKを表示しています。':'このターンはディフェンス側なのでDEFを表示しています。'}バトル中は札・重撃・効果を足した値になります。</p>`;
  openOv(h+'</div>');
}
// ターン開始・フェイズの帯（演出のみ。ゲームの進行は表示が終わるまで待つ）
function bannerMs(kind){if(G.replaying||SETTINGS.anim==='off'||uvsReducedMotion())return 0;const ms=kind==='turn'?850:450;return SETTINGS.anim==='short'?Math.round(ms/2):ms;}
async function showBanner(kind,text,sub){const ms=bannerMs(kind);if(!ms)return;window.UVS_BANNER_FINISH?.();const el=$('#banner');el.className='on '+(G.cur===bottomIdx()?'mine':'theirs')+(kind==='phase'?' phase':'');el.innerHTML='<div class="band" style="--bd:'+ms+'ms"></div>';const band=el.firstElementChild;band.textContent=text;if(sub){const small=document.createElement('small');small.textContent=sub;band.append(small);}await new Promise(resolve=>{let timer;const finish=()=>{clearTimeout(timer);if(window.UVS_BANNER_FINISH===finish)window.UVS_BANNER_FINISH=null;if(el.firstElementChild===band){el.className='';el.replaceChildren();}resolve();};window.UVS_BANNER_FINISH=finish;timer=setTimeout(finish,ms);});}
function actionsHTML(){
  const pr=G.prompt;
  if(!pr){return `<div id="actions"><div class="small">${G.over?'ゲーム終了':(P[G.cur]&&P[G.cur].ai?'CPU思考中…':'…')}</div></div>`;}
  const btns=pr.spec.buttons.map((b,i)=>`<button class="${b.primary?'primary':''}" data-bi="${i}">${b.label}</button>`).join('');
  let hint='',extra='';
  if(pr.spec.cards){
    // 選べるカードを操作バー内に並べる（手札が画面外に隠れても選べるように）
    const cs=pr.spec.cards.map(findCard).filter(Boolean).sort((a,b)=>needMark(P[pr.pi],b)-needMark(P[pr.pi],a));
    const outside=cs.filter(c=>!P[pr.pi].hand.includes(c)); // 手札にない札（ゲージの札など）を選ぶ時は常に並べる
    if(outside.length)extra=`<div class="small">選べるカード（${cs.length}枚）</div><div class="hand">${cs.map(c=>cardHTML(c,{sel:true,boost:handBoost(P[pr.pi],c),need:needMark(P[pr.pi],c)})).join('')}</div>`;
    else if(cs.length)extra=`<div class="dup" style="display:none"><div class="small">手札が隠れているので、選べるカード（${cs.length}枚）をここにも出しています</div><div class="hand">${cs.map(c=>cardHTML(c,{sel:true,boost:handBoost(P[pr.pi],c),need:needMark(P[pr.pi],c)})).join('')}</div></div>`;
  }
  return `<div id="actions"><div class="title">${P[pr.pi].name}：${pr.spec.title}</div>${hint}${extra}<div class="btns">${btns}</div></div>`;
}
// 手札が操作バーの下に隠れているときだけ、操作バーに選べる札を出す（狭い画面・バトル中に陣地が伸びた時）
function fitDup(){const d=document.querySelector('#actions .dup');if(!d)return;const h=document.querySelector('.board.me .hand');const a=$('#actions');
  const hidden=!h||h.getBoundingClientRect().bottom>a.getBoundingClientRect().top+4||h.getBoundingClientRect().top>window.innerHeight;d.style.display=hidden?'':'none';}
window.addEventListener('resize',()=>fitDup());window.addEventListener('scroll',()=>fitDup(),{passive:true});
// ---- 戻る（テストプレイ用）：記録した操作を途中で切って、同じ種から再生し直す ----
function humanSeats(){return (G.meta&&G.meta.ctl||[]).map((c,i)=>c==='H'?i:-1).filter(i=>i>=0);}
function canUndo(){const pr=G.prompt;return !!(pr&&P[pr.pi]&&!P[pr.pi].ai&&!G.over&&G.mode!=='watch'&&!G.replaying);}
function undoTarget(kind){
  const hs=humanSeats();const ops=REC.ops;
  if(kind==='step'){for(let j=ops.length-1;j>=0;j--)if(hs.includes(+ops[j][0]))return j;return -1;}
  const ms=REC.marks.filter(m=>hs.includes(m.p)&&m.i<ops.length);return ms.length?ms[ms.length-1].i:(ops.length?0:-1);
}
function doUndo(kind){
  if(!canUndo())return;const k=undoTarget(kind);if(k<0)return;
  const m=G.meta;const mode=G.mode;closeOv();
  G.prompt=null; // 待っていた入力は破棄（古い進行はそのまま止まる）
  newGame(mode,m.decks[0],m.decks[1],m.first,UI.delay,'solver',{seed:m.seed,decks:m.decks,first:m.first,ctl:m.ctl,ops:REC.ops.slice(0,k)},(m.undo||0)+1);
}
function render(){
  if(!P.length)return;
  const v=G.viewer;const me=P[v],op=P[1-v];
  const showMe=!me.ai||G.spectate;const showOp=G.spectate;
  $('#app').innerHTML=`<header><h1>UVS ${Replay.LOG_VERSION}</h1>${G.mode!=='watch'?`<button id="btnundo" ${canUndo()&&undoTarget('step')>=0?'':'disabled'}>1手戻す</button><button id="btnturn" ${canUndo()&&undoTarget('turn')>=0?'':'disabled'}>ターン最初へ</button>`:''}<button id="btnlog">ログ</button><button id="btnrule">ルール</button><button id="btnreset">最初から</button><span id="autostat" class="small">${autoStat}</span></header>
   ${boardHTML(op,false,showOp)}${arenaHTML()}${boardHTML(me,true,showMe)}${actionsHTML()}`;
  const lt=$('#logtail');if(lt)lt.scrollTop=lt.scrollHeight;
  animatePowers();
  document.querySelectorAll('#actions button').forEach(b=>b.onclick=()=>{const pr=G.prompt;const sp=pr.spec.buttons[+b.dataset.bi];resolvePrompt({value:sp.value});});
  document.querySelectorAll('[data-uid]').forEach(el=>el.onclick=()=>{const uid=+el.dataset.uid;const pr=G.prompt;if(pr&&pr.spec.cards&&pr.spec.cards.includes(uid)&&el.classList.contains('sel')){resolvePrompt({card:findCard(uid)});return;}showDetail(findCard(uid));});
  document.querySelectorAll('[data-zone]').forEach(el=>el.onclick=()=>showZone(P[+el.dataset.p],el.dataset.zone));
  const cb=$('#chainbtn');if(cb)cb.onclick=()=>{UI.chainOpen=!UI.chainOpen;render();};
  fitDup();
  document.querySelectorAll('[data-pw]').forEach(el=>el.onclick=()=>showPowerDetail(P[+el.dataset.pw]));
  if(lt)lt.onclick=showLog;
  const bu=$('#btnundo');if(bu)bu.onclick=()=>doUndo('step');const bt=$('#btnturn');if(bt)bt.onclick=()=>doUndo('turn');
  $('#btnlog').onclick=showLog;$('#btnrule').onclick=showRules;$('#btnreset').onclick=()=>{if(G.prompt)resolvePrompt({value:'__abort'});location.reload();};
}
function openOv(html){const ov=$('#overlay');ov.className='on';ov.innerHTML=`<div class="ov">${html}<div class="btns"><button class="primary" id="ovclose">閉じる</button></div></div>`;$('#ovclose').onclick=closeOv;ov.onclick=e=>{if(e.target===ov)closeOv();};}
function closeOv(){const ov=$('#overlay');ov.className='';ov.innerHTML='';}
function cardDetailHTML(c){let h=`<h2>${c.name}</h2><dl class="detail">`;
  if(c.type==='char')h+=`<dt>種類</dt><dd>キャラクター Lv${c.lv}（${c.id}）</dd><dt>AT/DF</dt><dd>${c.at}/${c.df}</dd>`;
  else if(c.type==='support')h+=`<dt>種類</dt><dd>サポート（${c.id}） 属性:${c.color}</dd><dt>使用条件</dt><dd>陽${c.gp.yo}/陰${c.gp.in}</dd>`;
  else h+=`<dt>種類</dt><dd>バトル（${c.id}） 属性:${c.color} 技属性:${c.tech}</dd><dt>AT/DF/DP</dt><dd>+${c.at}/+${c.df}/DP${c.dp}</dd><dt>使用条件</dt><dd>陽${c.gp.yo}/陰${c.gp.in}${c.needs?`、忍ゲージに${c.needs.join('・')}`:''}</dd><dt>アイコン</dt><dd>${c.icons.map(i=>i==='R'?'連撃':i==='U'?'重撃':i).join('・')||'なし'}</dd>`;
  return h+`<dt>テキスト</dt><dd>${c.text||'（なし）'}</dd></dl>`;}
function detail47HasArt(c){return c.type==='char'&&!!UVS_CHAR_ART_PATH[c.name]?.[c.lv];}
function enlargedCardHTML(c){
 const character=c.type==='char',support=c.type==='support',art=detail47HasArt(c)?UVS_CHAR_ART_PATH[c.name][c.lv]:null;
 const frame=character?'':support?' support-card':' tech-card c'+c.color;
 const icons=c.icons?.map(i=>i==='R'?'連撃':i==='U'?'重撃':i).join('・');
 const meta=character?'キャラクター':(support?'サポート・'+c.color:c.color+'・'+c.tech+'・DP'+c.dp)+' ／ 陽'+c.gp.yo+'・陰'+c.gp.in+(c.needs?.length?' ／ 忍ゲージ：'+c.needs.join('・'):'')+(icons?' ／ '+icons:'');
 return '<article class="detail47-card'+frame+'"><div class="detail47-title">'+(!art?'<span class="detail47-icon" aria-hidden="true"></span>':'')+'<h2>'+c.name+(character?'<span class="uvs-detail-level">Lv'+c.lv+'</span>':'')+'</h2></div>'+(art?'<div class="detail47-art"><img src="'+art+'" alt="" onerror="this.parentElement.remove()"></div>':'')+'<div class="uvs-detail-meta">'+meta+'</div>'+(support?'':'<div class="uvs-detail-stats"><span class="at">AT '+(character?'':'+')+c.at+'</span><span class="df">DF '+(character?'':'+')+c.df+'</span></div>')+'<div class="uvs-detail-text" role="region" aria-label="能力テキスト" tabindex="0">'+(cardText(c)||(character?'能力なし。':'テキストなし。'))+'</div></article>';
}
function showDetail(c){if(!c)return;openOv('<button id="detail47-close" aria-label="カード詳細を閉じる" style="float:right;min-width:36px">×</button>'+enlargedCardHTML(c));document.querySelector('#overlay .ov').classList.add('uvs-card-detail-dialog');if(!detail47HasArt(c))document.querySelector('#overlay .ov').classList.add('compact47');document.getElementById('detail47-close').onclick=closeOv;}
function showZone(p,z){const arr=z==='yo'?p.gYo:z==='in'?p.gIn:z==='damage'?p.damage:p.discard;const t=z==='yo'?'陽ゲージ':z==='in'?'陰ゲージ':z==='damage'?'ダメージエリア':'捨て札';openOv(`<h2>${p.name}の${t}（${arr.length}）</h2><div class="hand" style="flex-wrap:wrap">${arr.map(c=>cardHTML(c,{small:true})).join('')||'<span class="small">なし</span>'}</div>`);document.querySelectorAll('#overlay [data-uid]').forEach(el=>el.onclick=e=>{e.stopPropagation();showDetail(findCard(+el.dataset.uid));});}
function showLog(){openOv(`<h2>ログ</h2><div class="btns" style="margin:0 0 8px"><button id="copylog" class="primary">ログをコピー</button></div><div class="log" style="max-height:60vh;user-select:text;-webkit-user-select:text">${G.log.map(l=>`<div class="${l.hl?'hl':''}">${l.s}</div>`).join('')}</div>`);const d=$('#overlay .log');d.scrollTop=d.scrollHeight;$('#copylog').onclick=e=>{e.stopPropagation();copyText(fullLogText(),e.target);};}
function showRules(){openOv(`<h2>採用ルール v2（閃乱カグラ版＋リメイク決定事項）</h2><div class="detail"><p><b>${Replay.LOG_VERSION}</b>：緑の巻物は案1、固定デッキ・AIはv1.14（2026-11-24夜間調整の最終状態）の設定。葛城Lv3は登場時、お互い1枚引きます（自分→相手、山札0枚の人は引かない）。登場時・勝利時・スタンバイ能力の詳細はキャラカードを確認してください。牛乳による再登場でも登場時能力が発動します。</p>
<p><b>勝利</b>：5ダメージを受けたプレイヤーは即敗北。自分のドローフェイズ開始時に山札0枚ならLO判定決着。ダメージエリアの枚数が少ない側の勝ち、同数ならLOした側の負け。LO判定は病院解除などの開始時効果より先。ドローフェイズ以外の山札0枚ではLOしません。</p>
<p><b>準備</b>：キャラデッキLv1〜5（5枚）＋固定山札30枚。初期手札4枚、マリガンなし。先攻1ターン目は1ドローで、バトルも行えます。以後毎ターン2ドロー。</p>
<p><b>ダメージ</b>：Lv1〜4の被弾では先頭のキャラカードがダメージエリアへ移り、次のレベルが登場。最後のキャラで被弾した場合は5ダメージで即敗北。ダメージ処理で山札は消費せず、山札不足による第三の敗北条件はありません。</p>
<p><b>準備フェイズ</b>：バトルカード1枚をゲージへ（1回）、サポート1枚（1回）、Lv5の合図など。</p>
<p><b>バトル</b>：攻守が裏向きで同時に出して公開。AT≧DFで攻撃成功（同値は攻撃側）。ディフェンスを出さなければ確定ヒット。</p>
<p><b>重撃</b>：1枚目は何でもよく、2枚目以降は重撃アイコン必須。重撃札にも陽・陰のGP条件が必要、枚数無制限。攻撃側から交互に追加し、両者が続けてパスで終了。2枚目以降は＋AT/＋DFのみ有効、バトル後は捨て札。</p>
<p><b>v1.14のカード変更</b>：ハーフムーンは500/500、本体が同名のときだけ手札の同名札に重撃を付与。同名AT強化は削除、陰5枚以上DF+300は維持。怨砂は400/400。病院の待合室にて・海に行こう!は禁止（カードデータは保持）。飛鳥Lv4/5は捨て札の斬撃1枚につきAT+200（最大+1000）、連撃付与を維持し緑回収なし。雲雀Lv3/4/5は本体提出直後の手札3枚以下でAT+200/400/600を固定（DF増加なし）。葛城Lv3は登場時お互い1枚引く（自分→相手、山札0枚なら引かない）。</p>
<p><b>連撃（v2）</b>：連撃アイコンを持つ技で攻撃成功後、手札の緑カードで追加攻撃できる（元のカードは捨て札）。追加攻撃に使えるのは緑のみ。緑にも連撃があれば続けられる。緑の攻撃時使用条件は「忍ゲージに指定カード」。</p>
<p><b>緑による防御（v2）</b>：緑は条件なしでディフェンスに出せる。相手の攻撃札が緑なら無条件で防御成功（連撃はそこで終了）。吹飛の無効化は緑には効かない。通常の攻撃に対して緑を出してもDF+0。</p>
<p><b>秘伝忍法（紫）</b>：陽4/陰4に加え、忍ゲージから閃・陽・陰を1枚ずつ捨てる。DP2。勝利時のハンデスは1枚（v2）。</p>
<p><b>山札</b>：標準30枚（v2）。40枚（原作）も選択可。</p>
<p><b>カードの移動</b>：陽→陽ゲージ、陰→陰ゲージ、閃→どちらか選択、緑・紫→捨て札。GPは消費されない閾値。</p>
<p class="small">※テキストに「推定」とあるカードは、原文を判読できず数値や条件を補っています。カードをタップすると詳細を確認できます。</p>
</div>`);}
let recentEntry=null,recentEntryTime=0;
function recentEvent(message){
  if(message.startsWith('★'))return 'result';
  if(/防御成功|→ アタック失敗/.test(message))return 'defense';
  if(/現在Lv\d+|Lv\d+が戻った/.test(message))return 'level';
  if(/で\d+ダメージ|ダメージを与えた/.test(message))return 'damage';
  if(/：重撃「|【連撃】/.test(message))return 'combo';
  return '';
}
function refreshRecentLog(onAppend=false){
  const end=window.FX?.recentLogEnd()??G.log.length;
  const latest=G.log[end-1];
  if(onAppend&&latest!==recentEntry){
    recentEntry=latest;
    recentEntryTime=performance.now();
  }
  const recent=$('#nvrecent');
  if(!recent)return;
  const fadeElapsed=performance.now()-recentEntryTime;
  const lines=G.log.slice(Math.max(0,end-4),end).map(entry=>{
    const line=document.createElement('span');
    line.textContent=entry.s;
    if(entry.hl)line.className='hl';
    const event=recentEvent(entry.s);
    if(event)line.dataset.event=event;
    if(entry===recentEntry&&fadeElapsed<180&&!G.replaying&&SETTINGS.anim!=='off'){
      line.classList.add('recent-new');
      line.style.animationDelay='-'+fadeElapsed+'ms';
    }
    return line;
  });
  recent.replaceChildren(...lines);
}

const UVS_RESULT_ART=Object.freeze({
  asuka:    {path:'./assets/characters/asuka-lv4.webp',scale:1,    x:50,y:50,width:540,height:720},
  yagyu:    {path:'./assets/characters/yagyu-lv4.webp',scale:.98,  x:50,y:50,width:540,height:720},
  ikaruga:  {path:'./assets/characters/ikaruga-lv4.webp',scale:1,  x:50,y:50,width:540,height:720},
  katsuragi:{path:'./assets/characters/katsuragi-lv4.webp',scale:1,x:50,y:50,width:580,height:720},
  hibari:   {path:'./assets/characters/hibari-defeat-v40.webp',scale:1,  x:50,y:50,width:540,height:720}
});
let presentedResult=null;
let resultDialog=null;
let matchStartSettings=null;

function closeResult(){
  if(!resultDialog)return;
  resultDialog.close();
  resultDialog.remove();
  resultDialog=null;
}

async function showGameOver(){
  const game=G;
  if(!game.over||presentedResult===game)return;
  presentedResult=game;
  await Promise.all([window.FX?.finishBattle(),window.FX?.drain()]);
  if(G===game)openResult(true);
}

function openResult(intro=false){
  const game=G;
  if(!game.over||resultDialog)return;
  const loser=P[game.over.loser];
  const winner=loser&&P[1-loser.idx];
  const id=START_ROSTER.find(entry=>entry.name===loser?.charName)?.id;
  const art=UVS_RESULT_ART[id];
  const dialog=document.createElement('dialog');
  dialog.className='uvs-result';
  dialog.setAttribute('aria-labelledby','uvs-result-title');
  dialog.innerHTML=`<div class="uvs-result-layout">
    <div class="uvs-result-heading"><h2 id="uvs-result-title">${winner?'勝負あり':'引き分け'}</h2>
      ${winner?`<span>WINNER · ${winner.name}</span>`:''}</div>
    <div class="uvs-result-art"></div>
    <div class="uvs-result-summary">
      ${winner?`<div><small>WINNER</small><strong>${winner.name} ${winner.charName}</strong></div>
      <div><small>LOSER</small><strong>${loser.name} ${loser.charName}</strong></div>
      <p>最終ダメージ：${loser.damage.length} / ${CONFIG.winDamage}</p>`:''}
      <p>${game.over.why||''}</p>
    </div>
    <div class="uvs-result-actions">
      <button type="button" data-result="board">盤面を見る</button>
      <button type="button" data-result="rematch">再戦</button>
      <button type="button" data-result="select">キャラ選択へ戻る</button>
    </div>
  </div>`;
  if(art){
    const img=new Image();
    img.alt=loser.charName+'のダメージイラスト';
    img.style.cssText=`--art-scale:${art.scale};--art-x:${art.x}%;--art-y:${art.y}%;--art-width:${art.width}px;--art-height:${art.height}px`;
    img.onerror=()=>{console.warn('リザルト画像を読み込めません',id,art.path);img.remove();};
    img.src=art.path;
    dialog.querySelector('.uvs-result-art').append(img);
  }else if(loser){console.warn('リザルト画像が未登録です',loser.charName);}
  let acted=false;
  dialog.querySelectorAll('[data-result]').forEach(button=>button.onclick=()=>{
    if(acted||G!==game)return;
    acted=true;
    const action=button.dataset.result;
    closeResult();
    if(action==='rematch'){
      const {first,cpu,codes}=matchStartSettings;
      const [d1,d2]=game.meta.decks;
      newGame(game.mode,d1,d2,first,UI.delay,cpu,null,0,codes);
    }else if(action==='select'){startScreen();}
  });

  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const animate=intro&&SETTINGS.anim!=='off'&&!uvsReducedMotion();
  const actions=dialog.querySelector('.uvs-result-actions');
  let timer;
  const reveal=()=>{
    clearTimeout(timer);
    if(resultDialog!==dialog||!dialog.classList.contains('intro'))return;
    dialog.classList.remove('intro','short');
    actions.inert=false;
    actions.firstElementChild.focus({preventScroll:true});
  };
  if(animate){
    dialog.classList.add('intro');
    if(SETTINGS.anim==='short')dialog.classList.add('short');
    actions.inert=true;
    dialog.addEventListener('click',event=>{
      if(!dialog.classList.contains('intro'))return;
      event.preventDefault();
      event.stopImmediatePropagation();
      reveal();
    },true);
    dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
    timer=setTimeout(reveal,SETTINGS.anim==='short'?730:1460);
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();reveal();});

  resultDialog=dialog;
  document.body.append(dialog);
  closeOv();
  dialog.showModal();
}

const UVS_CHAR_ART_PATH=Object.freeze({
  '飛鳥':Object.freeze([null,'./assets/characters/asuka.webp','./assets/characters/asuka.webp','./assets/characters/asuka.webp','./assets/characters/asuka_attack.webp','./assets/characters/asuka_attack.webp']),
  '斑鳩':Object.freeze([null,'./assets/characters/ikaruga.webp','./assets/characters/ikaruga.webp','./assets/characters/ikaruga.webp','./assets/characters/ikaruga_attack.webp','./assets/characters/ikaruga_attack.webp']),
  '葛城':Object.freeze([null,'./assets/characters/katsuragi.webp','./assets/characters/katsuragi.webp','./assets/characters/katsuragi.webp','./assets/characters/katsuragi_attack.webp','./assets/characters/katsuragi_attack.webp']),
  '柳生':Object.freeze([null,'./assets/characters/yagyu-lv1.webp','./assets/characters/yagyu-lv1.webp','./assets/characters/yagyu-lv1.webp','./assets/characters/yagyu_attack.webp','./assets/characters/yagyu_attack.webp']),
  '雲雀':Object.freeze([null,'./assets/characters/hibari.webp','./assets/characters/hibari.webp','./assets/characters/hibari.webp','./assets/characters/hibari-attack-v42.webp','./assets/characters/hibari-attack-v42.webp'])
});
function showStartDecks(keys){let h='<h2>固定デッキ内容（各30枚＋キャラ5枚）</h2>';for(const k of keys){const d=DECKS[k];h+=`<h3>${k}</h3><p class="small">固定30枚はv1.14（2026-11-24夜間調整の最終状態）の構成。キャラ能力は現行版。</p><table><tr><th>Lv</th><th>AT/DF</th><th>効果</th></tr>`;for(const c of CHARS[k])h+=`<tr><td>${c.lv}</td><td>${c.at}/${c.df}</td><td class="small">${c.text||'—'}</td></tr>`;h+='</table><table><tr><th>枚</th><th>カード</th><th>色GP</th><th>AT/DF</th><th>ｱｲｺﾝ</th><th>効果</th></tr>';for(const [n,c] of d.list30){const t=CARDS[n];h+=`<tr><td>${c}</td><td>${n}</td><td>${t.color}${t.gp.yo}/${t.gp.in}</td><td>${t.type==='battle'?`+${t.at}/+${t.df}${t.dp!==1?' DP'+t.dp:''}`:'SUP'}</td><td>${t.type==='battle'?t.icons.join(''):'—'}</td><td class="small">${(t.text||'').replace(/【使用条件】.*?。/,'')}</td></tr>`;}h+='</table>';}openOv(h);}

/* ---------- 開始画面 ---------- */
const START_ROSTER=[
  ['asuka','飛鳥','Lv4・Lv5では捨て札の斬撃をATに変え、連撃で攻めます（最大AT+1000）。'],
  ['yagyu','柳生','手札交換で攻防を整え、Lv5では射撃・防御の技を強化します。'],
  ['ikaruga','斑鳩','攻撃勝利から忍ゲージを削り、相手の技の使用条件を崩します。'],
  ['katsuragi','葛城','サマーソルトなどの技とLv4・Lv5の能力で相手の山札を削ります。'],
  ['hibari','雲雀','本体提出直後の手札3枚以下で、Lv3〜5のATを強化します。DFは増えません。']
].map(([id,name,description])=>{
  const key=DECK_KEYS.find(k=>DECKS[k].char===name);
  return {id,name,key,art:UVS_CHAR_ART_PATH[name]?.[1],selectArt:({"asuka":"./assets/characters/asuka_select.webp","yagyu":"./assets/characters/yagyu_select.webp","ikaruga":"./assets/characters/ikaruga_select.webp","katsuragi":"./assets/characters/katsuragi_select.webp","hibari":"./assets/characters/hibari_select.webp"})[id],deck:key,description};
});
const START_MODES={cpu:'CPU対戦',hotseat:'2人対戦',watch:'CPU同士を観戦'};
const START_FIRST={random:'ランダム',0:'プレイヤー1',1:'プレイヤー2'};

function startPortrait(entry,art=entry.selectArt){
  return art?`<img src="${art}" alt="" draggable="false" onerror="this.remove()">`:'';
}

function startScreen(){
  const random=()=>Math.floor(Math.random()*START_ROSTER.length);
  const cursor=[random(),null];
  const settings={mode:'cpu',first:'random',cpu:'solver',delay:900,anim:SETTINGS.anim,autoCopy:SETTINGS.autoCopy,respectMotion:SETTINGS.respectMotion};
  let seat=0,starting=false;
  const app=$('#app');
  app.innerHTML=`<main class="uvs-select">
    <header><h1>UVS engine<small data-ui-version>${Replay.LOG_VERSION} · ${UI_VER}</small></h1>
      <button id="uvs-start-load">ロード</button><button id="uvs-start-settings">設定</button><button id="rulesbtn">ルール</button>
    </header>
    <div class="uvs-select-stage" aria-live="polite"></div>
    <section class="uvs-select-hero" aria-label="選択中のデッキ"></section>
    <section aria-label="キャラクター一覧">
      <div class="uvs-roster-title"><span>キャラクター選択</span><button id="uvs-random">ランダム</button></div>
      <div class="uvs-roster">${START_ROSTER.map((entry,i)=>`<button type="button" data-roster="${i}" aria-pressed="false">
        <span class="uvs-roster-art">${startPortrait(entry)}</span><span class="uvs-roster-name">${entry.name}</span>
      </button>`).join('')}</div>
    </section>
    <div class="uvs-select-controls">
      <button id="uvs-prev" aria-label="前のキャラクター">←</button><button class="uvs-select-confirm" id="uvs-choose">決定</button><button id="uvs-next" aria-label="次のキャラクター">→</button>
    </div>
  </main>`;
  const screen=app.firstElementChild;
  const hero=screen.querySelector('.uvs-select-hero');
  const stage=screen.querySelector('.uvs-select-stage');
  const roster=[...screen.querySelectorAll('[data-roster]')];
  const animate=()=>settings.anim!=='off'&&!(settings.respectMotion&&matchMedia('(prefers-reduced-motion: reduce)').matches);

  function paint(){
    uvsSyncMotion(settings);
    const entry=START_ROSTER[cursor[seat]];
    screen.dataset.motion=settings.anim;
    stage.innerHTML=`<b>PLAYER ${seat+1} / ${seat===0?'自キャラを選択':'相手キャラを選択'}</b>
      <span>${seat===1?'P1：'+START_ROSTER[cursor[0]].name:START_MODES[settings.mode]}</span>`;
    roster.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===cursor[seat])));
    hero.classList.toggle('fade',animate());
    hero.innerHTML=`${startPortrait(entry,entry.art)}<div class="uvs-select-copy">
      <h2>${entry.name}</h2><strong>${entry.deck}</strong><p>${entry.description}</p>
      <p>キャラ${CHARS[entry.key].length}枚 ＋ 山札${DECKS[entry.key].list30.reduce((sum,[,count])=>sum+count,0)}枚</p>
      <button data-deck-detail>デッキ詳細</button>
    </div>`;
    hero.querySelector('[data-deck-detail]').onclick=()=>showStartDecks([entry.key]);
  }
  const select=index=>{cursor[seat]=(index+roster.length)%roster.length;paint();};
  roster.forEach((button,i)=>button.onclick=()=>select(i));
  $('#uvs-prev').onclick=()=>select(cursor[seat]-1);
  $('#uvs-next').onclick=()=>select(cursor[seat]+1);
  $('#uvs-random').onclick=()=>select(random());

  function openStartPanel(html,kind,{actions=false,scroll=false}={}){
    const previous=document.activeElement;
    openOv(html);
    const overlay=$('#overlay'), panel=overlay.firstElementChild;
    panel.classList.add('uvs-start-modal',kind);
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-labelledby','uvs-panel-title');
    if(actions)panel.dataset.actions='';
    const lifecycle=new AbortController();
    screen.inert=true;
    function dismiss(restore=true){
      lifecycle.abort();
      overlay.style.removeProperty('--uvs-visible-height');
      overlay.style.removeProperty('--uvs-visible-top');
      closeOv();
      screen.inert=false;
      if(restore&&previous?.isConnected)previous.focus();
    }
    function close(){
      if(panel.classList.contains('closing'))return;
      if(scroll&&animate()){
        panel.classList.remove('animated','short');panel.classList.add('closing');panel.inert=true;
        setTimeout(()=>{if(panel.isConnected)dismiss();},130);
      }else dismiss();
    }
    overlay.onclick=e=>{if(e.target===overlay)close();};
    panel.querySelector('#ovclose').onclick=close;
    if(actions)panel.querySelector('[data-start-cancel]').onclick=close;
    panel.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key!=='Tab')return;
      const items=[...panel.querySelectorAll('button,textarea,select,input')].filter(el=>!el.disabled&&el.getClientRects().length);
      const first=items[0],last=items.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    });
    if(kind==='uvs-start-load'&&window.visualViewport){
      const viewport=window.visualViewport;
      const fit=()=>{
        overlay.style.setProperty('--uvs-visible-height',viewport.height+'px');
        overlay.style.setProperty('--uvs-visible-top',viewport.offsetTop+'px');
      };
      for(const type of ['resize','scroll'])viewport.addEventListener(type,fit,{signal:lifecycle.signal});
      fit();
    }
    const title=panel.querySelector('h2');title.tabIndex=-1;title.focus();
    return {panel,dismiss};
  }

  function launch({mode=settings.mode,decks,first=settings.first,cpu=settings.cpu,replay=null},dismiss){
    if(starting)return;
    starting=true;
    dismiss(false);
    SETTINGS.anim=settings.anim;
    SETTINGS.respectMotion=settings.respectMotion;
    SETTINGS.autoCopy=settings.autoCopy;
    newGame(mode,decks[0],decks[1],first,settings.delay,cpu,replay);
  }

  function confirmMatch(){
    const entries=cursor.map(i=>START_ROSTER[i]);
    const {panel,dismiss}=openStartPanel(`<h2 id="uvs-panel-title">対戦確認</h2>
      <div class="uvs-scroll-lineup">
        ${entries.map((entry,i)=>`${i?'<strong class="uvs-scroll-vs">VS</strong>':''}<figure>
          ${startPortrait(entry)}<figcaption>PLAYER ${i+1}<b>${entry.name}</b>${entry.deck}</figcaption>
        </figure>`).join('')}
      </div>
      <p>${START_MODES[settings.mode]} ／ 先攻：${START_FIRST[settings.first]}</p>
      <div class="btns"><button data-start-cancel>戻る</button><button id="uvs-match-start">対戦開始</button></div>`,
      'uvs-scroll',{actions:true,scroll:true});
    if(animate()){panel.classList.add('animated');if(settings.anim==='short')panel.classList.add('short');}
    panel.querySelector('#uvs-match-start').onclick=e=>{
      if(panel.classList.contains('closing'))return;
      e.currentTarget.disabled=true;
      launch({decks:entries.map(entry=>entry.key)},dismiss);
    };
  }
  $('#uvs-choose').onclick=()=>{
    if(seat===0){seat=1;cursor[1]??=random();paint();}
    else confirmMatch();
  };

  $('#uvs-start-settings').onclick=()=>{
    const options=(items,current)=>items.map(([value,label])=>`<option value="${value}" ${value===String(current)?'selected':''}>${label}</option>`).join('');
    const {panel}=openStartPanel(`<h2 id="uvs-panel-title">対戦設定</h2>
      <form>
        <label>対戦モード：<select name="mode">${options(Object.entries(START_MODES),settings.mode)}</select></label>
        <label>先攻：<select name="first">${options(['random','0','1'].map(value=>[value,START_FIRST[value]]),settings.first)}</select></label>
        <label>CPUの思考：<select name="cpu">${options([['solver','ソルバー（計測と同じ）'],['ai','経験則AI（旧）']],settings.cpu)}</select></label>
        <label>CPUの待ち時間：<select name="delay">${options([['400','短い'],['900','普通'],['1600','長い']],settings.delay)}</select></label>
        <label>演出（ターン・フェイズ／カード）：<select name="anim">${options([['normal','普通'],['short','短い'],['off','なし']],settings.anim)}</select></label>
        <label><input type="checkbox" name="respectMotion" ${settings.respectMotion?'checked':''}> 端末の「動きを減らす」に従う（初期値OFF）</label>
        <p class="small">初期値は端末設定に関係なく演出ありです。演出「なし」は常に停止します。</p>
        <label><input type="checkbox" name="autoCopy" ${settings.autoCopy?'checked':''}> ターン終了時にログを自動コピー</label>
      </form>`,'uvs-start-settings');
    panel.querySelector('form').onchange=e=>{
      const field=e.target;
      settings[field.name]=field.type==='checkbox'?field.checked:field.name==='delay'?Number(field.value):field.value;
      paint();
    };
  };

  let loadDraft='';
  $('#uvs-start-load').onclick=()=>{
    const {panel,dismiss}=openStartPanel(`<h2 id="uvs-panel-title">対戦ログから再開</h2>
      <label for="resume">コピーした対戦ログを貼り付けてください。</label>
      <textarea id="resume" rows="4" spellcheck="false" aria-describedby="resumeerr" placeholder="#UVS ${Replay.LOG_VERSION} replay"></textarea>
      <p id="resumeerr" role="alert"></p>
      <div class="btns"><button data-start-cancel>キャンセル</button><button class="primary" id="resumebtn">読み込む</button></div>`,'uvs-start-load',{actions:true});
    const input=panel.querySelector('#resume');
    input.value=loadDraft;
    input.oninput=()=>{loadDraft=input.value;panel.querySelector('#resumeerr').textContent='';};
    panel.querySelector('#resumebtn').onclick=()=>{
      let replay;
      try{
        replay=Replay.parse(input.value);
        if(replay.decks.some(key=>!Object.hasOwn(DECKS,key)))throw Error('ログに対応するデッキが見つかりません。');
        if(replay.ctl.some(code=>!['H','S','A'].includes(code)))throw Error('ログのプレイヤー操作方式が不正です。');
        if(replay.ops.some(op=>!/^[01](?:P(?:g\d+[yi]|s\d+|[lnb])|G[yi]|[ADH](?:\d+|-)|C[R-]|K(?:\d+(?:\.\d+)*|-))$/.test(op)))throw Error('ログの操作履歴に読めない項目があります。');
      }catch(e){panel.querySelector('#resumeerr').textContent=e.message;return;}
      const mode=replay.ctl.every(c=>c!=='H')?'watch':replay.ctl.every(c=>c==='H')?'hotseat':'cpu';
      launch({mode,decks:replay.decks,first:replay.first,cpu:'solver',replay},dismiss);
    };
  };
  $('#rulesbtn').onclick=showRules;
  paint();
}
function newGame(mode,d1,d2,first,delay,cpu='solver',resume=null,undo=0,rematchCodes=null){
  closeResult();
  CONFIG.deckSize=30;
  const seed=resume?resume.seed:Math.floor(Math.random()*2147483647);
  const rng=Replay.mulberry32(seed);
  if(resume&&resume.rngFirst==='random')first='random';
  const rngFirst=(first==='random'||first==null)?'random':'fixed';
  if(rngFirst==='fixed')first=+first;
  // 座席ごとのコントローラ: H=人間, S=ソルバー, A=経験則AI
  const codes=resume?.ctl??rematchCodes??[mode==='watch'?(cpu==='solver'?'S':'A'):'H',(mode==='watch'||mode==='cpu')?(cpu==='solver'?'S':'A'):'H'];
  if(!undo||!matchStartSettings)matchStartSettings={first:rngFirst==='random'?'random':first,cpu,codes:[...codes]};
  const base=c=>c==='H'?Human:c==='S'?Solver.makeSolver({sampleFix:true,profiles:FINAL_PROFILES}):AI; // 汎用AI（係数表。雲雀だけ専用の値）＋防御側サンプリング修正
  const label=c=>c==='H'?'人間':c==='S'?'CPU(ソルバー)':'CPU(経験則AI)';
  const ai=codes.map(c=>c!=='H');
  closeOv();
  const banner=$('#banner');banner.className='';banner.replaceChildren();
  REC={ops:[],marks:[]};UI.delay=delay;
  const rstate=resume?{ops:resume.ops,i:0,live:false}:null;
  // CPUの席は再生中もCPUに同じ問いを投げて乱数を進める（再開・戻るの後もCPUが同じ手を返す）
  const ctls=codes.map((c,i)=>{let ctl=base(c);if(rstate)ctl=Replay.makeReplayer(ctl,rstate,i,()=>{G.replaying=false;G.delay=UI.delay;window.FX?.resumeBattle(G.bs);render();},c!=='H');return Replay.makeRecorder(ctl,REC,i);});
  setupGame({mode,decks:[d1,d2],ai,ctls,ctlLabels:codes.map(label),first,delay,spectate:mode==='watch',rng,
    hooks:{render:()=>{if(!G.replaying)render();},
      turnStart:async({p})=>{REC.marks.push({turn:G.turn,p,i:REC.ops.length});if(G.replaying)return;render();const mine=p===bottomIdx();await showBanner('turn',G.mode==='cpu'?(mine?'あなたのターン':'相手のターン'):`${P[p].name}のターン`,`ターン${G.turn}　${P[p].charName} Lv${P[p].charDeck[0].lv}`);},
      phase:async ph=>{if(G.replaying)return;render();const title={prep:'準備フェイズ',battle:'バトルフェイズ',end:'終了フェイズ'}[ph];if(title)await showBanner('phase',title);},gameOver:()=>{if(G.replaying)window.FX?.resumeBattle(G.bs);G.replaying=false;render();void showGameOver();autoCopy('決着');},turnEnd:()=>autoCopy(`T${G.turn}終了`),
      showResult:async()=>{if(!G.replaying)await Promise.all([window.FX?.finishBattle(),window.FX?.drain()]);}}});
  G.meta={seed,decks:[d1,d2],first:G.first,rngFirst,ctl:codes,cards:P.map(Replay.cardMap),undo};
  G.replaying=!!(rstate&&rstate.ops.length);if(G.replaying)G.delay=0;
  if(resume)log(undo?`（戻る：操作${resume.ops.length}件まで再生。戻る${undo}回目）`:`（ログから再開：操作${resume.ops.length}件を再生）`,true);
  if(mode==='hotseat')G.viewer=G.first;
  render();runGame();
}
startScreen();
