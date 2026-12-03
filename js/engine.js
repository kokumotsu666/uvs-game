'use strict';
const {CONFIG, yo, inn, gaugeAll, sleep} = typeof module !== 'undefined' && module.exports ? require('./config') : window.UVS_COMMON;
let UID=0;
const loadBaseCards = typeof module !== 'undefined' && module.exports ? require('./base-cards') : createBaseCards;
const {CARDS, CHARS, DECKS} = loadBaseCards({yo, inn, gaugeAll, draw, log, rm, ev, mill, applyDamage, oppDiscard, get G(){return G}});
/* ---------- ゲーム状態 ---------- */
let G={}, P=[];
function hook(name,...a){if(G.hooks&&G.hooks[name])return G.hooks[name](...a);}
class GameOver extends Error{}
function log(s,hl){G.log.push({s,hl:!!hl});if(obsOn())flushMoves();}
/* ---------- 観測イベント（2026-11-07 v1.11、構造化ログ用） ----------
   G.hooks.event(ev) がある時だけ動く。ルール・乱数・AIの判断には一切関与しない（返り値も使わない）。ev は JSON 互換の写し。
   カードの移動は、ゾーン（手札・山札・捨て札・陽／陰ゲージ・ダメージ・キャラ・場）の差分から log() のたびに作る。原因（source）は withSrc で積んだ文脈。
   コード：G 初期化／H 初期手札／D ドロー／X 山札削り／R 山札へ戻す／N ゲージに置く／C コスト（秘伝）／M その他の移動／A 攻撃／B 防御／W 重撃／K 連撃／J 判定／P ダメージ／V キャラ変化／T ターン終了／E 決着
   source：["card",UID]／["ability","キャラID"]／["rule","名前"]。audience：public／postgame／0・1（その席だけが知ってよい） */
let OBS_SNAP=null,OBS_DREQ=[0,0];const OBS_SRC=[];
function obsOn(){return !!(G&&G.hooks&&G.hooks.event);}
function obsSrc(){return OBS_SRC.length?OBS_SRC[OBS_SRC.length-1]:null;}
async function withSrc(src,fn){if(!obsOn())return await fn();flushMoves();OBS_SRC.push(src);try{return await fn();}finally{flushMoves();OBS_SRC.pop();}}
function obsIds(a){return (a||[]).filter(c=>c&&c.uid).map(c=>c.uid);}
function obsField(p){const o=[];for(const s of p.supports)if(s.card)o.push(s.card);const bs=G.bs;if(bs)for(const side of [bs.atk,bs.def])if(side&&side.p===p){if(side.card)o.push(side.card);o.push(...side.heavy);}return o;}
function obsZones(p){return {hand:obsIds(p.hand),deck:obsIds(p.deck),discard:obsIds(p.discard),gYo:obsIds(p.gYo),gIn:obsIds(p.gIn),damage:obsIds(p.damage),charDeck:obsIds(p.charDeck),field:obsIds(obsField(p))};}
function obsState(){return P.map(p=>({player:p.idx,zones:obsZones(p),level:p.charDeck[0]?p.charDeck[0].lv:null,damage:p.damage.length}));}
function obsEmit(type,actor,source,data,audience){if(!obsOn())return;G.hooks.event(JSON.parse(JSON.stringify({type,turn:G.turn,phase:G.phase||null,actor,source:source===undefined?obsSrc():source,audience:audience==null?'postgame':audience,data})));}
function ev(type,actor,data,audience,source){if(!obsOn())return;flushMoves();obsEmit(type,actor,source,data,audience);}
function flushMoves(){if(!obsOn()||!P||!P[0])return;const now=P.map(obsZones);if(!OBS_SNAP){OBS_SNAP=now;return;}
  const where=snap=>{const m=new Map();snap.forEach((z,pi)=>{for(const [k,arr] of Object.entries(z))arr.forEach((u,i)=>m.set(u,{player:pi,zone:k,i}));});return m;};
  const A=where(OBS_SNAP),B=where(now);const groups=new Map();
  for(const [u,b] of B){const a=A.get(u);if(a&&a.player===b.player&&a.zone===b.zone)continue;const from=a?{player:a.player,zone:a.zone}:null,to={player:b.player,zone:b.zone};
    const key=JSON.stringify([from,to]);if(!groups.has(key))groups.set(key,{from,to,items:[]});groups.get(key).items.push({u,i:b.i});}
  for(const [u,a] of A)if(!B.has(u)){const key=JSON.stringify([{player:a.player,zone:a.zone},null]);if(!groups.has(key))groups.set(key,{from:{player:a.player,zone:a.zone},to:null,items:[]});groups.get(key).items.push({u,i:a.i});}
  OBS_SNAP=now;
  for(const g of groups.values()){const f=g.from&&g.from.zone,t=g.to&&g.to.zone;if((f==='charDeck'&&t==='damage')||(f==='damage'&&t==='charDeck'))continue; // キャラの移動は P／V で出す
    const uids=g.items.sort((x,y)=>x.i-y.i).map(x=>x.u);const owner=(g.to||g.from).player;const priv=f==='hand'||t==='hand'||(t==='field'&&f==='hand');const aud=priv?owner:'public';const src=obsSrc();
    let type='M',data={uids,from:g.from,to:g.to};
    if(f==='deck'&&t==='hand'){type='D';data={uids,requested:OBS_DREQ[owner]||null,hand:now[owner].hand.length};OBS_DREQ[owner]=0;}
    else if(f==='deck'&&t==='discard')type='X';
    else if(t==='deck'){type='R';const d=now[owner].deck;data.position=uids.every(u=>d.indexOf(u)>=d.length-uids.length)?'bottom':'shuffled';}
    else if(f==='hand'&&(t==='gYo'||t==='gIn'))type='N';
    else if((f==='gYo'||f==='gIn')&&t==='discard'&&src&&src[0]==='rule'&&src[1]==='hiden-cost')type='C';
    obsEmit(type,owner,src,data,type==='X'||type==='N'||type==='C'?'public':aud);}}
function obsInit(){if(!obsOn())return;OBS_SNAP=null;OBS_DREQ=[0,0];OBS_SRC.length=0;const cards={};for(const p of P)for(const z of Object.values(obsZonesRaw(p)))for(const c of z)if(c&&c.uid)cards[c.uid]={id:c.id,name:c.name,type:c.type||null,lv:c.lv!=null?c.lv:null,owner:p.idx};
  obsEmit('G',null,['rule','setup'],{first:G.first,decks:P.map(p=>p.deckKey),chars:P.map(p=>p.charName),cards,state:obsState()},'postgame');
  for(const p of P)obsEmit('H',p.idx,['rule','start-hand'],{uids:obsIds(p.hand)},p.idx);
  OBS_SNAP=P.map(obsZones);}
function obsZonesRaw(p){return {hand:p.hand,deck:p.deck,discard:p.discard,gYo:p.gYo,gIn:p.gIn,damage:p.damage,charDeck:p.charDeck};}
function inst(t){const o=Object.create(t);o.uid=++UID;return o;}
function rm(arr,x){const i=arr.indexOf(x);if(i>=0)arr.splice(i,1);}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(RNG()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a;}
function draw(p,n){if(obsOn())OBS_DREQ[p.idx]=(OBS_DREQ[p.idx]||0)+n;let k=0;for(let i=0;i<n;i++){if(!p.deck.length)break;p.hand.push(p.deck.shift());k++;}return k;}
function toBottom(p,cards,why){for(const x of cards){rm(p.hand,x);p.deck.push(x);}if(cards.length)log(`${p.name}：${why}で手札${cards.length}枚を山札の一番下へ`);}
function mill(p,n,why){for(let i=0;i<n;i++){if(!p.deck.length)break;p.discard.push(p.deck.shift());}log(`${p.name}：${why}で山札の上から${n}枚を捨て札`);}
function charAT(p){return p.charDeck[0].at+p.turnMod.at}
function charDF(p){return p.charDeck[0].df+p.turnMod.df}
function gpOK(p,c){return yo(p)>=c.gp.yo&&inn(p)>=c.gp.in}
function hidenOK(p){return gaugeAll(p).some(x=>x.color==='閃')&&p.gYo.some(x=>x.color==='陽')&&p.gIn.some(x=>x.color==='陰')}
function baseUsable(p,c){if(c.type!=='battle')return false;if(c.only&&c.only!==p.charName)return false;if(!gpOK(p,c))return false;if(c.needs&&!c.needs.every(n=>gaugeAll(p).some(x=>x.name===n)))return false;if(c.hiden&&!hidenOK(p))return false;return true}
function canAttack(p,c,mode){if(c.defOnly)return false;if(mode==='R'){if(c.color!=='飛')return false}else{if(c.color==='飛')return false}return baseUsable(p,c)}
function canDefend(p,c){if(c.type!=='battle')return false;if(c.color==='飛'){if(CONFIG.greenDefense==='none')return false;if(CONFIG.greenDefense==='needs')return baseUsable(p,c);return !c.only||c.only===p.charName;} return baseUsable(p,c)}
function heavyOK(p,c,isAtk,main){if(c.type!=='battle'||!(c.icons.includes('U')||(c.heavySelf&&main&&main.name===c.name))||c.noHeavy)return false; /* 2026-11-11試験：heavySelf＝同名の札が本体のときだけ重撃できる（main＝同じ側の本体の札） */if(CONFIG.heavy.colorSide&&isAtk!==undefined){if(c.color==='陰'&&isAtk)return false;if(c.color==='陽'&&!isAtk)return false;} /* 2026-11-11試験：colorSide＝陰の重撃は防御時のみ・陽は攻撃時のみ・閃はどちらも */if(c.only&&c.only!==p.charName)return false;if(!CONFIG.heavy.ignoreGP&&!gpOK(p,c))return false;return true}
// 2026-11-14 Claude：決着までのダメージを数える時の「受けたダメージ」。endRule='lv5' の時はキャラエリアの残りから数える（既定ではダメージエリアの枚数＝従来どおり）
function dTaken(p){return CONFIG.endRule==='lv5'?CONFIG.winDamage-p.charDeck.length:p.damage.length;}
function lose(p,why){G.over={loser:p.idx,why};ev('E',null,{loser:p.idx,winner:1-p.idx,reason:/^LO/.test(String(why))?'LO':'damage',why:String(why),loSeat:/^LO/.test(String(why))?p.idx:null,state:obsState()},'public',['rule','game-end']);const winner=P[1-p.idx];log(`★ ${winner.name}（${winner.charName}）の勝利！ ${p.name}（${p.charName}）は敗北（${why}）。`,true);throw new GameOver();}
function resolveLO(p){
  if(CONFIG.loRule!=='compare'){lose(p,`LO：${p.name}のドローフェイズ開始時に山札0枚（LOした側の負け）`);return;}
  const opponent=P[1-p.idx];
  const dealtByP=opponent.damage.length;
  const dealtByOpponent=p.damage.length;
  const loser=dealtByP>dealtByOpponent?opponent:p;
  lose(loser,`LO：${p.name}のドローフェイズ開始時に山札0枚（与ダメージ ${p.name}=${dealtByP}／${opponent.name}=${dealtByOpponent}。同点ならLO側敗北）`);
}
function cardVal(c){return (c.at||0)+(c.df||0)+150*((c.icons||[]).length)+(c.type==='support'?500:0)}

async function applyDamage(p,n,src){
  for(let i=0;i<n;i++){
    if(p.charDeck.length>=2){
      const d0=p.damage.length;const c=p.charDeck.shift();p.damage.push(c);
      const top=p.charDeck[0];ev('P',p.idx,{before:d0,after:p.damage.length,uids:[c.uid]},'public');ev('V',p.idx,{direction:'up',from:{uid:c.uid,lv:c.lv},to:{uid:top.uid,lv:top.lv,at:top.at,df:top.df},moved:c.uid},'public');
      log(`${p.name}：${src}で1ダメージ → ${c.name}Lv${c.lv}がダメージエリアへ。現在Lv${top.lv}（${top.at}/${top.df}）ダメージ${p.damage.length}/${CONFIG.winDamage}`);
      if(c.onDamaged)await withSrc(['ability',c.id],()=>c.onDamaged(p));
      if(top.onTop)await withSrc(['ability',top.id],()=>top.onTop(p));
    }else{
      // 最後のキャラは山札のカードへ置き換えない。5ダメージ目はここで決着する。
      const d0=p.damage.length;p.damage.push({type:'finalDamage',name:'決着ダメージ',id:'FINAL_DAMAGE'});ev('P',p.idx,{before:d0,after:p.damage.length,uids:[],final:true},'public');
      log(`${p.name}：${src}で5ダメージ目。山札は使用しない（ダメージ${p.damage.length}/${CONFIG.winDamage}）`);
      lose(p,`${CONFIG.winDamage}ダメージ`);
    }
    if(CONFIG.endRule!=='lv5'&&p.damage.length>=CONFIG.winDamage)lose(p,`${CONFIG.winDamage}ダメージ`);
  }
}
async function oppDiscard(c,n){const v=c.opp;const k=Math.min(n,v.hand.length);if(!k)return;const cs=await v.ctl.pickCards(v,v.hand,k,`巻込：手札を${k}枚捨ててください`,false);for(const x of cs){rm(v.hand,x);v.discard.push(x)}log(`${v.name}：手札を${k}枚捨てた`);}
async function toGaugeByColor(p,c,why){
  if(c.color==='陽'){p.gYo.push(c);log(`${p.name}：「${c.name}」→陽ゲージ（${yo(p)}）`);}
  else if(c.color==='陰'){p.gIn.push(c);log(`${p.name}：「${c.name}」→陰ゲージ（${inn(p)}）`);}
  else if(c.color==='閃'){const g=await p.ctl.chooseGauge(p,c);(g==='yo'?p.gYo:p.gIn).push(c);log(`${p.name}：「${c.name}」→${g==='yo'?'陽':'陰'}ゲージ（陽${yo(p)}/陰${inn(p)}）`);}
  else {p.discard.push(c);log(`${p.name}：「${c.name}」→捨て札`);}
}
async function payHiden(p,card){return withSrc(['rule','hiden-cost'],()=>payHidenCore(p,card));}
async function payHidenCore(p,card){
  const paid=[];
  for(const [col,pool,label] of [['閃',gaugeAll(p),'閃'],['陽',p.gYo,'陽'],['陰',p.gIn,'陰']]){
    const cands=pool.filter(x=>x.color===col&&!paid.includes(x));
    let x;
    if(p.ai){x=[...cands].sort((a,b)=>cardVal(a)-cardVal(b))[0];}
    else{const k=await p.ctl.pickCards(p,cands,1,`秘伝「${card.name}」のコスト：捨てる${label}属性のカードを選択`,false);x=k[0]||cands[0];}
    paid.push(x);rm(p.gYo,x);rm(p.gIn,x);p.discard.push(x);
  }
  log(`${p.name}：秘伝忍法のコストで忍ゲージから「${paid.map(x=>x.name).join('」「')}」を捨て札（陽${yo(p)}/陰${inn(p)}）`);
}
async function removeSupport(p,s){rm(p.supports,s);const c=s.card;if(s.dest==='discard'){p.discard.push(c);log(`${p.name}：「${c.name}」→捨て札`);return;}if(s.dest==='choose'){const g=await p.ctl.chooseGauge(p,c);(g==='yo'?p.gYo:p.gIn).push(c);log(`${p.name}：「${c.name}」→${g==='yo'?'陽':'陰'}ゲージ`);}else{(s.dest==='yo'?p.gYo:p.gIn).push(c);log(`${p.name}：「${c.name}」→${s.dest==='yo'?'陽':'陰'}ゲージ`);}}

/* ---------- ターン進行 ---------- */
async function runGame(){
  try{
    let cur=G.first;
    while(true){await turn(cur);cur=1-cur;}
  }catch(e){if(!(e instanceof GameOver)){console.error(e);log('エラー: '+e.message,true);}}
  G.prompt=null;hook('render');hook('gameOver');
}
async function turn(pi){
  const p=P[pi],o=P[1-pi];G.turn++;G.cur=pi;p.flags={};G.bs=null;
  log(`━━ ターン${G.turn}：${p.name}（${p.charName} Lv${p.charDeck[0].lv}）━━`,true);
  G.phase='draw';if(!p.deck.length)resolveLO(p);await hook('turnStart',{turn:G.turn,p:pi}); // 表示用（ターン開始の演出）。ルール・乱数には関与しない
  if(G.noBattle&&G.noBattle.by===pi){await withSrc(['rule','hospital-end'],async()=>{G.noBattle=null;const s=p.supports.find(x=>x.expire==='nextTurnStart');if(s)await removeSupport(p,s);draw(o,1);log(`${o.name}：病院の待合室にての効果で1ドロー`);});}
  
  await withSrc(['rule','draw-phase'],()=>{const n=(G.turn===1)?CONFIG.firstTurnDraw:CONFIG.drawPerTurn;const k=draw(p,n);log(`${p.name}：${k}ドロー（手札${p.hand.length}）`);});
  G.phase='prep';await hook('phase','prep');
  await prep(pi);
  if(!(G.turn===1&&!CONFIG.firstTurnBattle)){G.phase='battle';await hook('phase','battle');await battlePhase(pi);}
  G.phase='end';await hook('phase','end');
  await withSrc(['rule','turn-end'],async()=>{for(const s of [...p.supports])if(s.expire==='endTurn')await removeSupport(p,s);});
  if(CONFIG.handLimit>0&&p.hand.length>CONFIG.handLimit)await withSrc(['rule','hand-limit'],async()=>{const k=p.hand.length-CONFIG.handLimit;let cs=await p.ctl.pickCards(p,p.hand,k,`手札上限：手札を${k}枚捨ててください`,false);cs=[...new Set(cs)].filter(x=>p.hand.includes(x));if(cs.length!==k)throw new Error('Invalid hand-limit discard');for(const x of cs){rm(p.hand,x);p.discard.push(x);}log(`${p.name}：手札上限で${cs.map(x=>'「'+x.name+'」').join('')}を捨てた（手札${p.hand.length}）`);});
  p.turnMod={at:0,df:0};G.noTextTurn=false;G.noChainTurn=false;
  log(`${p.name}：ターン終了`);ev('T',pi,{state:obsState()},'public',['rule','turn-end']);
  await hook('turnEnd',{turn:G.turn,p:pi});
}
function battleAllowed(pi){return !(G.turn===1&&!CONFIG.firstTurnBattle)&&!G.noBattle}
async function prep(pi){
  const p=P[pi];
  while(true){
    G.phase='prep';
    const gaugeable=p.hand.filter(c=>c.type==='battle'&&['閃','陽','陰'].includes(c.color));
    const sups=p.hand.filter(c=>c.type==='support'&&gpOK(p,c)&&(!c.canUse||c.canUse(p)));
    const opts=[];
    if(!p.flags.gauge&&gaugeable.length)opts.push({value:'gauge',label:'バトルカードをゲージに置く'});
    if(!p.flags.support&&sups.length)opts.push({value:'support',label:'サポートカードを使う'});
    const cur=p.charDeck[0];
    if(cur.standby&&!p.flags.lv5&&cur.standby.ok(p))opts.push({value:'lv5',label:cur.standby.label});
    opts.push({value:'go',label:battleAllowed(pi)?'バトルへ進む':'ターン終了',primary:true});
    const r=await p.ctl.prepAction(p,opts,{gaugeable,sups});
    if(r.type==='gauge'){OBS_SRC.push(['rule','prep-gauge']);rm(p.hand,r.card);(r.gauge==='yo'?p.gYo:p.gIn).push(r.card);p.flags.gauge=true;log(`${p.name}：「${r.card.name}」を${r.gauge==='yo'?'陽':'陰'}ゲージに置いた（陽${yo(p)}/陰${inn(p)}）`);if(obsOn())flushMoves();OBS_SRC.pop();}
    else if(r.type==='support'){await withSrc(['card',r.card.uid],async()=>{rm(p.hand,r.card);p.flags.support=true;log(`${p.name}：サポート「${r.card.name}」を使用`);const s={card:r.card,dest:r.card.dest,expire:r.card.expire};p.supports.push(s);await r.card.use({me:p,opp:P[1-pi]});if(s.expire==='now')await removeSupport(p,s);});}
    else if(r.type==='lv5'){p.flags.lv5=true;await withSrc(['ability',cur.id],()=>cur.standby.run(p));}
    else if(r.type==='none'){continue;}
    else break;
    hook('render');
  }
}
async function battlePhase(pi){
  if(G.noBattle){log('病院の待合室にての効果でバトルは行えない');return;}
  let mode=null,from=null;
  while(true){
    const r=await battle(pi,mode,from);
    if(r.ended)break;
    if(r.chain){mode=r.chain;from=r.card;continue;}
    break;
  }
  G.bs=null;
}
// Optional trial-only main-submission snapshot. No hooks or RNG when absent.
function captureSubmitMod(side,previous){if(!side.card||!side.p.charDeck[0].submitMod)return;
 if(previous&&previous.card===side.card&&previous.p.idx===side.p.idx&&Object.prototype.hasOwnProperty.call(previous,'submitMod')){side.submitMod=previous.submitMod;return;}
 side.submitMod=side.p.charDeck[0].submitMod(side.p,side.card);}
function charMod(p,card,oppCard,submitMod){const ch=p.charDeck[0];
 // cardBoost previews remove the hypothetical main; actual totals always carry the latched value (including null).
 const sm=submitMod===undefined&&ch.submitMod&&card?ch.submitMod(Object.assign(Object.create(p),{hand:p.hand.filter(c=>c!==card)}),card):submitMod;
 const r={at:sm?.at||0,df:sm?.df||0};const a=ch.cmod?ch.cmod(p,card):null;const b=ch.cmodVs?ch.cmodVs(p,card,oppCard):null;for(const m of [a,b])if(m){r.at+=m.at||0;r.df+=m.df||0;}return (r.at||r.df)?r:null;}
// 重撃札 cards をすべて（上限まで）足しても、who（0＝攻撃側、1＝防御側）がこのバトルに勝てないか。相手がこれ以上重撃しない最良の場合で判定する（カードの効果も computeTotals で正確に計算）
function heavyHopeless(bs,who,cards){const cnt=bs.atk.heavy.length+bs.def.heavy.length;const room=Math.max(0,CONFIG.heavy.maxCards-cnt);
  const vb=Object.assign({},bs,{atk:Object.assign({},bs.atk,{heavy:bs.atk.heavy.slice()}),def:Object.assign({},bs.def,{heavy:bs.def.heavy.slice()}),lite:true});
  (who===0?vb.atk:vb.def).heavy.push(...cards.slice(0,room));computeTotals(vb);const s=CONFIG.tieWinner==='attacker'?vb.at>=vb.df:vb.at>vb.df;return who===0?!s:s;}
function computeTotals(bs){
  const A=bs.atk,D=bs.def;
  const flags={};
  const ctxA={me:A.p,opp:D.p,card:A.card,isAtk:true,oppCard:D.card,heavy:A.heavy,oppHeavy:D.heavy,chainFrom:bs.chainFrom,bs};
  const ctxD=D.card?{me:D.p,opp:A.p,card:D.card,isAtk:false,oppCard:A.card,heavy:D.heavy,oppHeavy:A.heavy,chainFrom:null,bs}:null;
  if(A.card.flags&&!G.noTextTurn)Object.assign(flags,A.card.flags(ctxA)||{}); // インテリメガネ：このターンはバトルカードのテキストをすべて無効
  if(A.card.color==='飛'&&!CONFIG.blowHeavy)delete flags.noOppHeavy;
  if(A.p.charDeck[0].aflags)Object.assign(flags,A.p.charDeck[0].aflags(A.p)||{});
  if(G.noTextTurn){A.null=true;flags.noOppText=true;}
  D.null=!!G.noTextTurn||(!!flags.noOppText&&!(D.card&&D.card.color==='飛'));
  if(ctxD&&!D.null&&D.card.flags)Object.assign(flags,Object.fromEntries(Object.entries(D.card.flags(ctxD)||{}).map(([k,v])=>[k==='noOppHeavy'?'noAtkHeavy':k==='noOppRenzen'?'noAtkRenzen':k,v])));
  bs.flags=flags;
  const sum=(arr,k)=>arr.reduce((s,x)=>s+(x[k]||0),0);
  const lite=!!bs.lite; // ソルバーの読みの中では表示用の内訳を作らない（計算は同じ）
  let at=charAT(A.p)+A.card.at+sum(A.heavy,'at');let atDetail=lite?null:[`キャラ${charAT(A.p)}`,`${A.card.name}+${A.card.at}`];
  if(!lite&&A.heavy.length)atDetail.push(`重撃+${sum(A.heavy,'at')}`);
  const mA=(!A.null&&A.card.mod)?A.card.mod(ctxA):null;if(mA&&mA.at){at+=mA.at;if(!lite)atDetail.push(`効果+${mA.at}`);}
  const cA=!flags.noAtkCharText?charMod(A.p,A.card,D.card,A.submitMod):null;if(cA&&cA.at){at+=cA.at;if(!lite)atDetail.push(`破れ+${cA.at}`);}
  let df,dfDetail=null,mD=null,cD=null;
  if(D.card){
    df=charDF(D.p)+D.card.df+sum(D.heavy,'df');if(!lite)dfDetail=[`キャラ${charDF(D.p)}`,`${D.card.name}+${D.card.df}`];
    if(!lite&&D.heavy.length)dfDetail.push(`重撃+${sum(D.heavy,'df')}`);
    mD=(!D.null&&D.card.mod)?D.card.mod(ctxD):null;if(mD&&mD.df){df+=mD.df;if(!lite)dfDetail.push(`効果+${mD.df}`);}
    cD=!flags.noOppCharText?charMod(D.p,D.card,A.card,D.submitMod):null;if(cD&&cD.df){df+=cD.df;if(!lite)dfDetail.push(`破れ+${cD.df}`);}
  }else{df=charDF(D.p);if(!lite)dfDetail=[`キャラ${charDF(D.p)}`];}
  let dp=A.card.dp;const dpD=(D.card&&!D.null&&D.card.dpMod)?D.card.dpMod(ctxD):0;dp=Math.max(0,dp+dpD);
  bs.at=at;bs.df=df;bs.dp=dp;
  if(lite)return bs;
  bs.atDetail=atDetail;bs.dfDetail=dfDetail;bs.ctxA=ctxA;bs.ctxD=ctxD;
  bs.boost={atk:{at:((mA&&mA.at)||0)+((cA&&cA.at)||0)},def:{df:((mD&&mD.df)||0)+((cD&&cD.df)||0)}}; // 表示用：テキストで強化された分
  return bs;
}
async function battle(pi,mode,from){
  const p=P[pi],o=P[1-pi];
  const usable=p.hand.filter(c=>canAttack(p,c,mode));
  G.phase='battle';G.bs=null;
  if(mode&&!usable.length){log(`${p.name}：連撃の追加バトルに出せる緑カードがない`);return{ended:true};}
  if(!usable.length){log(`${p.name}：アタックに使えるカードがない`);hook('stat',{t:'noatk',p:pi,turn:G.turn,hand:p.hand.length});return{ended:true};}
  const atkCard=await p.ctl.attack(p,usable,mode);
  hook('stat',{t:'atk',p:pi,turn:G.turn,mode,options:usable.filter(c=>c.dp>0).length,hand:p.hand.length,chosen:!!atkCard});
  if(!atkCard){log(`${p.name}：バトルを行わない`);return{ended:true};}
  OBS_SRC.push(['rule','attack-submit']);rm(p.hand,atkCard);
  const bs={atk:{p,card:atkCard,heavy:[]},def:{p:o,card:null,heavy:[]},chainFrom:from,mode,stage:'def'};captureSubmitMod(bs.atk);G.bs=bs;
  log(`${p.name}：${mode?'【連撃】追加バトル ':''}アタック宣言（カードを裏向きで提出）`);if(obsOn())flushMoves();OBS_SRC.pop();
  hook('render');
  const dUsable=o.hand.filter(c=>canDefend(o,c));
  const reach=dUsable.filter(c=>c.color==='飛'||charDF(o)+c.df>=charAT(p)+atkCard.at).length;
  hook('stat',{t:'def',p:1-pi,turn:G.turn,mode,options:dUsable.length,reach,hand:o.hand.length,atkAT:charAT(p)+atkCard.at});
  const defCard=dUsable.length?await o.ctl.defend(o,dUsable,{attacker:p,mode}):null;
  if(defCard){OBS_SRC.push(['rule','defense-submit']);rm(o.hand,defCard);bs.def.card=defCard;captureSubmitMod(bs.def);if(obsOn())flushMoves();OBS_SRC.pop();}
  bs.stage='reveal';
  log(`公開：${p.name}「${atkCard.name}」(+${atkCard.at}/+${atkCard.df}) vs ${o.name}${defCard?`「${defCard.name}」(+${defCard.df}DF)`:'：ディフェンスなし'}`,true);
  ev('A',pi,{uid:atkCard.uid,mode:mode||null,chainFrom:from?from.uid:null},'public',['rule','battle']);ev('B',1-pi,{uid:defCard?defCard.uid:null,legal:dUsable.map(c=>c.uid),none:defCard?null:(dUsable.length?(o.ai?'cpu-pass':'human-pass'):'no-legal')},'public',['rule','battle']);
  if(defCard&&o.charDeck[0].onGuard&&defCard.tech==='防御'){const gch=o.charDeck[0];await withSrc(['ability',gch.id],()=>gch.onGuard(o,defCard));}
  // コスト
  for(const [pp,c] of [[p,atkCard],[o,defCard]]){
    if(!c)continue;
    if(c.hiden)await payHiden(pp,c);
    if(c.onReveal&&(c.revealCost||!G.noTextTurn))await withSrc(['card',c.uid],()=>c.onReveal({me:pp,opp:pp===p?o:p,bs}));
  }
  let success;
  if(defCard&&defCard.color==='飛'&&atkCard.color==='飛'&&!G.noTextTurn){
    computeTotals(bs);success=false;bs.stage='result';
    log(`【連撃防御】${o.name}は緑「${defCard.name}」で受けた → 相手が緑なので無条件で防御成功`,true);
  }else if(!defCard&&CONFIG.noDefenseAutoHit){
    computeTotals(bs);success=true;bs.stage='result';
    log(`ディフェンスなし → アタック成功（確定ヒット）`);
  }else{
    computeTotals(bs);
    // 重撃
    bs.stage='heavy';
    let who=0,passes=0,count=0;
    const blocked=i=>{const f=bs.flags;if(f.noHeavyBoth)return true;if(i===1&&(f.noOppHeavy))return true;if(i===0&&f.noAtkHeavy)return true;return false};
    while(passes<2&&count<CONFIG.heavy.maxCards){
      const side=who===0?bs.atk:bs.def;const pl=side.p;
      const elig=blocked(who)?[]:pl.hand.filter(c=>heavyOK(pl,c,who===0,side.card));
      let add=null;
      if(!elig.length&&!side.noHeavyLogged){side.noHeavyLogged=true;log(`${pl.name}：重撃に使えるカードなし${blocked(who)?'（効果で禁止）':''}`);}
      const hopeless=elig.length&&pl.ai&&CONFIG.aiNoHopelessHeavy&&heavyHopeless(bs,who,elig);
      if(elig.length&&!hopeless){bs.heavyTurn=who;hook('render');add=await pl.ctl.heavy(pl,elig,{at:bs.at,df:bs.df,dp:bs.dp,isAtk:who===0,main:side.card});}
      if(add){OBS_SRC.push(['rule','heavy']);rm(pl.hand,add);side.heavy.push(add);count++;passes=0;computeTotals(bs);log(`${pl.name}：重撃「${add.name}」(+${add.at}/+${add.df}) → AT${bs.at} vs DF${bs.df}`);ev('W',pl.idx,{uid:add.uid,side:who===0?'atk':'def',at:bs.at,df:bs.df},'public');OBS_SRC.pop();}
      else{passes++;if(elig.length)log(`${pl.name}：パス${hopeless?'（重撃札をすべて使っても届かない）':''}`);}
      who=1-who;
    }
    bs.heavyTurn=null;
    success=CONFIG.tieWinner==='attacker'?bs.at>=bs.df:bs.at>bs.df;
    bs.stage='result';
    log(`判定：AT${bs.at}（${bs.atDetail.join('＋')}） vs DF${bs.df}（${bs.dfDetail.join('＋')}） → ${success?'アタック成功':'アタック失敗'}`,true);
  }
  bs.success=success;hook('render');
  ev('J',pi,{at:bs.at,df:bs.df,dp:bs.dp,atDetail:bs.atDetail||null,dfDetail:bs.dfDetail||null,success:!!success,kind:(defCard&&defCard.color==='飛'&&atkCard.color==='飛'&&!G.noTextTurn)?'green-guard':(!defCard&&CONFIG.noDefenseAutoHit)?'no-defense':'compare'},'public',['rule','battle']);
  hook('stat',{t:'res',p:pi,turn:G.turn,mode,success,def:!!defCard,aHeavy:bs.atk.heavy.length,dHeavy:bs.def.heavy.length,at:bs.at,df:bs.df,dp:bs.dp});
  if(success){
    await withSrc(['card',atkCard.uid],()=>applyDamage(o,bs.dp,`「${atkCard.name}」DP${bs.dp}`));
    if(atkCard.onWin&&!bs.atk.null)await withSrc(['card',atkCard.uid],()=>atkCard.onWin(Object.assign({},bs.ctxA)));
    const ch=p.charDeck[0];if(ch.onAtkWin)await withSrc(['ability',ch.id],()=>ch.onAtkWin({me:p,opp:o,bs}));
  }else{
    if(defCard&&!bs.def.null&&defCard.onDefWin)await withSrc(['card',defCard.uid],()=>defCard.onDefWin(Object.assign({},bs.ctxD)));
    if(atkCard.onFail&&!bs.atk.null)await withSrc(['card',atkCard.uid],()=>atkCard.onFail(Object.assign({},bs.ctxA)));
    if(defCard&&o.charDeck[0].onDefWinChar){const dch=o.charDeck[0];await withSrc(['ability',dch.id],()=>dch.onDefWinChar({me:o,opp:p,bs}));}
  }
  if(success&&p.turnMod.winDraw){await withSrc(['rule','futomaki'],()=>{draw(p,1);log(`${p.name}：じっちゃんの太巻きで1ドロー`);});}
  await showResult(bs);
  // 連撃
  let chain=null;
  if(success){
    const icons=[];if(atkCard.icons.includes('R')||bs.grantC||p.charDeck[0].grantR)icons.push('R');
    const avail=icons.filter(ic=>{if(bs.flags.noAtkRenzen||G.noChainTurn)return false;return p.hand.some(c=>canAttack(p,c,ic));});
    if(bs.flags.noAtkRenzen&&icons.length)log('リミットブレイクの効果で連撃は宣言できない');
    if(G.noChainTurn&&icons.length&&!bs.flags.noAtkRenzen&&p.hand.some(c=>canAttack(p,c,'R')))log(`${p.name}：【連撃不可】${G.noChainBy||'相手の効果'}により、このターンは連撃を宣言できない`,true);
    if(avail.length)chain=await p.ctl.chain(p,avail);
    if(chain)log(`${p.name}：【連撃】を宣言（「${atkCard.name}」は捨て札）`,true);
    if(icons.length)ev('K',pi,{declared:!!chain,possible:avail.length>0,from:atkCard.uid},'public',['rule','chain']);
  }
  // カード移動
  OBS_SRC.push(['rule','battle-cleanup']);
  if(chain||bs.oppCardToDiscard){p.discard.push(atkCard);if(bs.oppCardToDiscard)log(`${p.name}：「${atkCard.name}」→捨て札（零雹）`);}
  else await toGaugeByColor(p,atkCard);
  for(const h of bs.atk.heavy){p.discard.push(h);}if(bs.atk.heavy.length)log(`${p.name}：重撃カード${bs.atk.heavy.length}枚→捨て札`);
  if(defCard){if(bs.oppDefToDiscard){o.discard.push(defCard);log(`${o.name}：「${defCard.name}」→捨て札（${p.charDeck[0].name}Lv${p.charDeck[0].lv}）`);}else await toGaugeByColor(o,defCard);}
  for(const h of bs.def.heavy){o.discard.push(h);}if(bs.def.heavy.length)log(`${o.name}：重撃カード${bs.def.heavy.length}枚→捨て札`);
  G.bs=null;if(obsOn())flushMoves();OBS_SRC.pop();
  return{success,chain,card:atkCard};
}
async function showResult(bs){
  hook('render');
  if(G.hooks&&G.hooks.showResult)await G.hooks.showResult(bs);
  else if(G.delay)await sleep(G.delay*2);
}

/* ---------- コントローラ：CPU ---------- */
// 重撃の判断（純粋関数。実戦とシミュレーションで共用）
/* CPUの資源評価プロファイル（全キャラ共通の仕組み。キャラ別は係数だけ）
   既定値＝旧来の判断。雲雀・反撃の値は PR #1 の専用AIを汎用の項目だけで表したもの（固定の種1,000試合で判断が完全一致） */
const CPU_PROFILE_DEFAULT=Object.freeze({name:'標準',
  atkReserveHeavy:0,                     // 決着しない攻撃で、攻撃札・重撃に使った重撃札1枚あたりの減点
  atkFailPenalty:0,                      // 攻撃が失敗したときの追加の減点
  atkLowHand:0,atkLowHandPen:0,          // 攻撃後の手札がこの枚数未満なら減点
  atkLethalMul:0,                        // 決着時の追加加点（W.lethalの倍率）
  defGuardWin:0,                         // 防御成功で次の手番の資源が残る加点
  hUCover:0,                             // 手札効用：次の相手の攻撃を守れる割合×手札1枚分×この値
  handHeavy:0,                           // 手札効用：重撃札への上乗せ（手札1枚分の倍率）
  drawDeckAware:false,                   // 緑の巻物のドローを、手札の枚数と山札の残りで評価する（山札切れの見通し）
  holdGuard:0,                           // 条件付き温存：決着しない攻撃で、次の相手の攻撃を守れる割合が下がった分×この値を減点
  holdHeavyMaxDrop:null,                 // 条件付き温存：決着しない攻撃側の重撃で、守れる割合をこれ以上下げる札は出さない
  heavy:null,                            // 重撃の方針 {atkMinHand,atkBudgetExtra,defMinHand,defBudgetExtra}
  routeHeuristicToSolver:false,          // 経験則AIを選んでいてもソルバーで判断する
  // ---- 選択ごとの4段階（c_）＋強さ（w_）＋条件の値（n_）。'do'=する／'cond'=条件付きでする／'avoid'=積極的にしない／'never'=しない ----
  // w_ の単位：バトルの判断（防御札のディフェンス・被弾・見送り）は評価点（1ダメージ=1000）、それ以外は手札1枚分の倍率。既定値＝今までの動き
  c_guardGauge:'do',w_guardGauge:0,n_guardGauge:2,       // 防御札をゲージに置く。条件：手札に防御札がn枚以上
  c_guardDefend:'cond',w_guardDefend:1500,n_guardDefend:4, // 防御札でディフェンス。条件：自分のLvがn以上（満たさない時はwだけ減点）。しない＝決着がかかる時だけ使う
  c_guardAttack:'cond',w_guardAttack:0,                  // 防御札でアタック。条件：ほかに出せる札がない時
  c_noDefense:'do',w_noDefense:0,n_noDefense:3,          // ディフェンスしない（被弾を受ける）。条件：自分のLvがn以下で、決着しない被弾
  c_attackPass:'do',w_attackPass:0,n_attackPass:4,       // アタックを見送る。条件：相手の手札がn枚以上
  c_heavyAtk:'cond',w_heavyAtk:2,                        // 重撃（アタック側）。する＝枚数の上限を+w・残す手札-1、条件付き＝逆転できる時だけ、しない傾向＝決着する時だけ
  c_heavyDef:'cond',w_heavyDef:2,                        // 重撃（ディフェンス側）。同上
  c_chain:'cond',w_chain:0,                              // 連撃の宣言。条件＝期待値がゲージに置く価値を上回る時
  c_gauge:'cond',w_gauge:0,                              // 毎ターンのゲージ置き。する＝損でも1枚置く、条件＝手札の価値が上がる時、しない傾向＝w以上上がる時
  c_sup_hiyaku:'cond',w_sup_hiyaku:0,c_sup_umi:'cond',w_sup_umi:0,c_sup_futomaki:'cond',w_sup_futomaki:0,c_sup_megane:'cond',w_sup_megane:0, // 秘薬・海に行こう!・じっちゃんの太巻き・インテリメガネ（2026-11-04 追加。メガネは評価なし＝条件付きでは使わない）
  c_sup_green:'cond',w_sup_green:0,c_sup_milk:'cond',w_sup_milk:0,c_sup_red:'cond',w_sup_red:0,c_sup_bread:'cond',w_sup_bread:0,c_sup_hospital:'cond',w_sup_hospital:0, // サポート（緑の巻物・牛乳・赤の巻物・朝食のパン・病院の待合室にて）。する＝使えるなら使う
  c_lv3Discard:'cond',w_lv3Discard:0,                    // 飛鳥Lv3の捨てて引く（任意）。条件＝引く価値が上回る時
  c_swap:'cond',w_swap:0,                                // 入れ替え・山札の下へ（任意の時）。する＝多めに、しない傾向＝少なめに
  c_standby:'cond',w_standby:0,n_standby:6,              // Lv5のスタンバイ能力。しない傾向＝手札がn枚以上の時だけ
  c_heavySolve:'never',w_heavySolve:0,n_heavySolve:4,    // 重撃を先読みで解く（案B）。しない＝経験則（案A）だけ、する＝常にB、条件付き＝どちらかのダメージがn以上の時B、しない傾向＝決着がかかる時だけB
  hAtkMinHand:null,hDefMinHand:null,hAtkBudget:null,hDefBudget:null, // 案Aの数字：残す手札・枚数の上限の上乗せ（攻撃／防御）。null＝既定
  hPick:'min',                           // 案Aの札の選び方。min＝足りる中で最小、max＝最強の札
  // ---- 2026-11-04 追加（既定＝旧来の挙動） ----
  gTarget:'none',w_gTarget:1,            // ゲージ目標。none＝考えない、max＝デッキの最大GP（陽・陰）に近づく、weighted＝使えるようになる札の割合。w＝手札1枚分の倍率
  hUChainStart:0,hUChainStartDeck:0,     // 連撃の起点（Rアイコンの札）を手札に残す価値。手札に緑がある時／山札にだけ緑がある時（手札1枚分の倍率）
  hULv2:0,hULv3:0,hULv4:0,hULv5:0,       // そのLvになる被弾の価値（手札1枚分の倍率。正＝そのLvに上がりたい）。ダメージを受ける側のキャラの設定を使う
  // ---- 2026-11-05 追加：新LO（ドローフェイズ開始時の山札0枚→ダメージエリア枚数で比較）の評価。既定＝無効（旧来の挙動） ----
  c_loEval:'none',                       // none＝使わない、do＝各判断にLO予測の変化量を足す（山札1枚の固定価値は使わない）
  w_loEval:0.5,                          // LO予測の重み（決着1回分＝lethal の倍率）
  n_loHorizon:6,                         // 何手番先までのLOを評価するか（半手番＝片方の1ターン単位）。遠いほど重みが下がり、これを超えると0
  w_loPass:0,                            // アタック見送りの行に足す値（手札1枚分の倍率×LOの見込み。正＝LOで勝てる見込みの時ほど見送る）
  w_loTrend:0,                           // LO予測で、これまでの打点差をLOまでの手番数に比例して外挿する強さ（0＝今の打点差のまま）
  w_onWinMill:0.8,                       // 削り札（サマーソルト等）の勝利時効果の価値（手札1枚分の倍率。従来は0.8固定）。LO評価ありならLOが近いほど薄まる
  // サポートの n_sup_*：条件付きの時、自分のダメージがn以上でだけ使う（未設定＝制限なし）
  // ---- 以下はもともと埋め込み定数だった判断の係数（既定値＝旧来の値） ----
  deckLowN:6,deckLowVal:200,             // 山札がこの枚数以下なら山札1枚の価値を上乗せ
  hUSupport:0.8,                         // 手札効用：サポート（GPまでの距離で割る）
  hUGreenBase:0.3,hUGreenNeed:0.5,       // 手札効用：緑（基本＋前提札のそろい具合）
  hUHiden:1.6,                           // 手札効用：秘伝
  hUHeavy:0.5,hUHeavyFloor:0.6,          // 手札効用：重撃札の上乗せ、GP不足でも残る割合
  hUDp0:0.6,                             // 手札効用：DP0の札の割引
  hUDp0Add:1.2,                          // 手札効用：DP0の札（守り専用の札）への上乗せ（手札1枚分の倍率）。2026-11-04 探索で0→1.2
  effVal:true,                           // 手札効用：テキストによる強化（陽乱・陰乱・破れなど、今のゲージで満たす分）を札の値に含める
  hUDeckGreen:0.15,                      // 手札効用：山札の緑の前提札がゲージにそろう価値
  hUGreenDef:0.5,                        // 手札効用：相手のデッキに緑が残っている時、手札の緑（1枚目だけ）を守り札として持つ価値（手札1枚分の倍率×相手の残りの緑の多さ min(1,枚数/2)）。2026-11-06 v12
  supGreenOff:0.5,                       // 緑の巻物：ダメージ枚数×手札価値から引く分
  supRedDmg:0.9,supMilkDmg:0.9,supMilkHand:0.3,supBread:0.25,supHospital:0.5,
  swapTh:0.6,                            // 入れ替え：手札価値のこの割合未満しか貢献しない札を戻す
  lv3DrawVal:0.6});                      // 飛鳥Lv3：1枚引く価値（手札価値の倍率）
const CPU_PROFILE_COUNTER=Object.freeze(Object.assign({},CPU_PROFILE_DEFAULT,{name:'反撃',
  atkReserveHeavy:140,atkFailPenalty:350,atkLowHand:3,atkLowHandPen:250,atkLethalMul:1,
  defGuardWin:120,hUDp0Add:0.9,handHeavy:0.4,drawDeckAware:true,c_guardDefend:'do',w_guardDefend:0, // 雲雀は防御札で受けて反撃するデッキなので温存しない（温存すると-14点）
  heavy:{atkMinHand:3,atkBudgetExtra:0,defMinHand:1,defBudgetExtra:1},
  routeHeuristicToSolver:true}));
const CPU_PROFILES={'雲雀・反撃':CPU_PROFILE_COUNTER,'雲雀・LO':CPU_PROFILE_COUNTER};
// 防御札（守り専用の札）＝DP0のバトルカード
function isGuard(c){return !!c&&c.type==='battle'&&c.dp===0;}
function cpuProfile(p){return (p&&CPU_PROFILES[p.deckKey])||CPU_PROFILE_DEFAULT;}
function isCounterDeck(p){return cpuProfile(p)===CPU_PROFILE_COUNTER;}
// Optional draw value only: mandatory card effects and draw counts stay unchanged.
function counterDrawValue(p,n){
  if(p.deck.length<=n+4)return -1000;
  const handAfter=p.hand.length-1;
  const gain=handAfter>=7?35:handAfter>=5?90:220;
  return n*(gain-(p.deck.length<=10?160:25))-110;
}
// 条件付き温存：次の相手の攻撃に対する手札の「守れる割合」。
// 相手の攻撃候補は公開情報（相手の山札＋手札の中身の区別なし）から取り、各候補のATを1枚以上の手札で受けられるかを数える
function publicPool(p, list, ownDeck=false) {
  p=P[p.idx];
  const deck=DECKS[p.deckKey];
  list=list||(CONFIG.deckSize===30&&deck.list30)||deck.list;
  const shown=new Set([...p.discard,...p.gYo,...p.gIn,...p.damage,...p.supports.map(s=>s.card)]);
  if(ownDeck)for(const c of p.hand)shown.add(c);
  if(G.bs)for(const side of [G.bs.atk,G.bs.def]){
    if(side?.p.idx===p.idx&&(ownDeck||G.bs.stage!=='def')){
      if(side.card)shown.add(side.card);
      for(const c of side.heavy)shown.add(c);
    }
  }
  const counts=new Map(list);
  for(const c of shown)if(counts.has(c.name))counts.set(c.name,counts.get(c.name)-1);
  const pool=[];
  for(const [name,n] of counts)for(let i=0;i<n;i++)pool.push(Object.create(CARDS[name]));
  return pool;
}
function threatList(o){return publicPool(o).filter(c=>c.type!=='support'&&c.dp>0&&c.color!=='秘').map(c=>({at:charAT(o)+c.at,green:c.color==='飛'}));}
function coverage(pl,hand,threats){
  if(!threats.length)return 1;
  const g=hand.filter(c=>c.type!=='support'&&c.color!=='秘');
  const hasGreen=g.some(c=>c.color==='飛');const best=g.filter(c=>c.color!=='飛').reduce((m,c)=>Math.max(m,charDF(pl)+c.df),-1e9);
  let k=0;for(const t of threats)if((t.green&&hasGreen)||best>=t.at)k++;return k/threats.length;
}
// 手札の札が今のゲージ（＋これから置く分 ey/ei）でテキストにより強化される分。アタック時AT・ディフェンス時DF。
// 相手の札や重撃しだいの強化は含めない（バトルで公開されるまで分からない）。表示と思考の両方で使う
const GHOST={name:'',color:'閃',type:'battle',icons:[],at:0,df:0};
function cardBoost(p,c,ey=0,ei=0){
  if(!c||c.type!=='battle')return null;let me=p;
  if(ey||ei){me=Object.create(p);me.gYo=p.gYo.concat(Array(ey).fill(GHOST));me.gIn=p.gIn.concat(Array(ei).fill(GHOST));}
  const opp=P[1-p.idx];let at=0,df=0;
  const ctx=isAtk=>({me,opp,card:c,isAtk,oppCard:null,heavy:[],oppHeavy:[],chainFrom:null,bs:{}});
  try{const r=c.mod?c.mod(ctx(true)):null;at+=(r&&r.at)||0;}catch(e){}
  try{const r=c.mod?c.mod(ctx(false)):null;df+=(r&&r.df)||0;}catch(e){}
  try{const m=charMod(me,c,null);if(m){at+=m.at||0;df+=m.df||0;}}catch(e){}
  return (at||df)?{at,df}:null;
}
function heavyPolicy(p,o,elig,ctx,committed,hp){
  if(ctx.isAtk?!(ctx.at<ctx.df):!(ctx.df<=ctx.at))return null; // 負けていない側は出さない（下の判定と同じ。先に見て無駄な計算を省く）
  if(ctx.dp<=0)return null;
  const prof=(hp&&hp.profile)||(hp&&hp.counterDisabled?CPU_PROFILE_DEFAULT:cpuProfile(p));
  if(prof.heavy){const H=prof.heavy;
    hp=Object.assign({},hp,{minHand:ctx.isAtk?H.atkMinHand:H.defMinHand,budgetExtra:ctx.isAtk?H.atkBudgetExtra:H.defBudgetExtra});
  }
  if(prof.holdHeavyMaxDrop!=null&&ctx.isAtk&&dTaken(o)+ctx.dp<CONFIG.winDamage){
    // 条件付き温存：決着しない攻撃では、次の相手の攻撃を守れる割合を大きく下げる重撃札は出さない
    const thr=threatList(o),base=coverage(p,p.hand,thr);
    elig=elig.filter(c=>base-coverage(p,p.hand.filter(x=>x!==c),thr)<=prof.holdHeavyMaxDrop);
    if(!elig.length)return null;
  }
  hp=hp||{minHand:2,budgetExtra:1};
  { // 重撃の数字（案A）。未設定(null)なら上の既定のまま
    const mh=ctx.isAtk?prof.hAtkMinHand:prof.hDefMinHand,be=ctx.isAtk?prof.hAtkBudget:prof.hDefBudget;
    if(mh!=null||be!=null)hp=Object.assign({},hp,mh!=null?{minHand:mh}:{},be!=null?{budgetExtra:be}:{});
  }
  const losing=ctx.isAtk?ctx.at<ctx.df:ctx.df<=ctx.at;
  if(!losing)return null;
  if(ctx.dp<=0)return null;                       // ダメージのないバトルには投資しない
  const lethal=ctx.isAtk?(dTaken(o)+ctx.dp>=CONFIG.winDamage):(dTaken(p)+ctx.dp>=CONFIG.winDamage);
  { // 選択：重撃（する／条件付き／しない傾向／しない）
    const m=ctx.isAtk?prof.c_heavyAtk:prof.c_heavyDef,w=(ctx.isAtk?prof.w_heavyAtk:prof.w_heavyDef)||0;
    if(m==='never')return null;
    if(m==='avoid'&&!lethal)return null;
    if(m==='do')hp=Object.assign({},hp,{budgetExtra:hp.budgetExtra+w,minHand:Math.max(0,hp.minHand-1)});
  }
  const budget=lethal?99:ctx.dp+hp.budgetExtra;    // このバトルに使う重撃の枚数上限
  const minHand=lethal?0:hp.minHand;              // 残しておく手札
  if(committed>=budget||p.hand.length-1<minHand)return null;
  const key=ctx.isAtk?'at':'df';
  const gap=ctx.isAtk?ctx.df-ctx.at:ctx.at-ctx.df+100;
  const sorted=[...elig].sort((a,b)=>a[key]-b[key]);
  const enough=prof.hPick==='max'?(sorted[sorted.length-1][key]>=gap?sorted[sorted.length-1]:null):sorted.find(c=>c[key]>=gap); // 足りる中で最小の札（hPick=max なら最強の札）
  if(enough)return enough;
  const best=sorted[sorted.length-1];
  const rest=p.hand.filter(c=>c!==best&&heavyOK(p,c,ctx.isAtk,ctx.main)).sort((a,b)=>b[key]-a[key]).slice(0,budget-committed-1);
  const potential=best[key]+rest.reduce((s,c)=>s+c[key],0);
  if(potential>=gap&&p.hand.length-1-rest.length>=minHand)return best;
  return null;
}
const AI={
  async prepAction(p,opts,ctx){
    await sleep(G.delay);
    const has=v=>opts.some(o=>o.value===v);
    if(has('support')){
      const o=P[1-p.idx];
      const pick=ctx.sups.find(c=>c.name.startsWith('牛乳')&&p.damage.length>=2)||ctx.sups.find(c=>c.name==='緑の巻物'&&p.damage.length>=2)||ctx.sups.find(c=>c.name==='朝食のパン'&&p.hand.some(c2=>canAttack(p,c2,null)))||ctx.sups.find(c=>c.name==='病院の待合室にて'&&p.damage.length>=3&&p.hand.length<=3)||ctx.sups.find(c=>c.name==='赤の巻物'&&p.damage.length<=1)||ctx.sups.find(c=>c.name==='緑の巻物'&&p.damage.length>=1);
      if(pick)return{type:'support',card:pick};
    }
    if(has('gauge')){
      // 方針：使える技は置かずに攻撃に使う。ゲージに置くのは今使えない札だけ
      const needs=new Set();for(const c of [...p.hand,...p.deck])if(c.needs)c.needs.forEach(n=>needs.add(n));
      const have=new Set(gaugeAll(p).map(x=>x.name));
      const usableAtk=p.hand.filter(c=>c.type==='battle'&&baseUsable(p,c)&&c.color!=='飛'&&c.dp>0);
      const dist=c=>Math.max(0,c.gp.yo-yo(p))+Math.max(0,c.gp.in-inn(p));   // 使用条件までの距離
      let pool=ctx.gaugeable.filter(c=>!(baseUsable(p,c)&&c.dp>0));
      // 例外：序盤で攻撃できる札がまったく無いときは、最も軽い札を置いてゲージを作る
      if(!pool.length&&!usableAtk.length)pool=ctx.gaugeable;
      if(!pool.length)return has('lv5')?{type:'lv5'}:{type:'go'};
      const score=c=>{
        let s=cardVal(c)-200*Math.min(dist(c),4);                // 条件から遠い札ほど置きやすい
        if(c.dp===0)s-=300;
        if(needs.has(c.name)&&!have.has(c.name)){const dup=p.hand.filter(x=>x.name===c.name).length;s-=(dup>=2||usableAtk.length>=3)?1500:300;}
        if(c.color==='秘'||c.color==='飛')s+=5000;
        return s;};
      const c=[...pool].sort((a,b)=>score(a)-score(b))[0];
      const g=c.color==='陽'?'yo':c.color==='陰'?'in':await this.chooseGauge(p,c);
      return{type:'gauge',card:c,gauge:g};
    }
    if(has('lv5')&&p.hand.length>=5&&p.hand.some(c=>!baseUsable(p,c)&&c.type==='battle'&&(c.gp.yo-yo(p)+c.gp.in-inn(p))>=3))return{type:'lv5'};
    return{type:'go'};
  },
  async chooseGauge(p,card){
    // 手札のカードが要求するゲージを優先、同じなら少ない方
    let wy=0,wi=0;for(const c of p.hand){if(c.gp){wy+=Math.max(0,c.gp.yo-yo(p));wi+=Math.max(0,c.gp.in-inn(p));}}
    if(wy!==wi)return wy>wi?'yo':'in';return yo(p)<=inn(p)?'yo':'in';
  },
  // 相手が防御に出せる見込みのDF（キャラ＋防御札＋重撃の余力）
  oppBlock(p,o){const h=o.hand.length;return charDF(o)+(h>0?400:0)+Math.min(Math.max(h-1,0),2)*300;},
  estAT(p,c){let m=0;try{const r=c.mod?c.mod({me:p,opp:P[1-p.idx],card:c,isAtk:true,oppCard:null,heavy:[],oppHeavy:[],chainFrom:null,bs:{}}):null;m=(r&&r.at)||0;}catch(e){}const cm=p.charDeck[0].cmod?p.charDeck[0].cmod(p,c):null;return charAT(p)+c.at+m+((cm&&cm.at)||0);},
  async attack(p,usable,mode){
    await sleep(G.delay);
    const o=P[1-p.idx];
    const block=this.oppBlock(p,o);
    let cand=usable.filter(c=>c.dp>0&&c.tech!=='防御');   // 防御札（DP0）では原則攻撃しない
    // 例外：序盤でゲージが育っておらず、ほかに攻撃札がない時はゲージ作りとして使う
    if(!cand.length&&!mode&&yo(p)+inn(p)<4)cand=usable.filter(c=>c.tech==='防御'||c.dp===0);
    if(!cand.length)return null;
    const hid=cand.filter(c=>c.color==='秘');
    const normal=cand.filter(c=>c.color!=='秘');
    // 秘伝：相手の手札が尽きているか、重撃込みでも届く見込みがある時だけ
    if(hid.length){const h=hid[0];const at=this.estAT(p,h);if(o.hand.length<=1||at>=block+300)return h;}
    const score=c=>this.estAT(p,c)+(c.icons.includes('R')&&p.hand.some(x=>x.color==='飛')?250:0); // 連撃(R)の起点：連撃で出せるのは緑だけなので、手札に緑がある時だけ加点（旧アイコンC/Aの加点はR統一で死んでいた）
    const list=(normal.length?normal:cand).sort((a,b)=>score(b)-score(a));
    return list[0];
  },
  async defend(p,usable,info){
    await sleep(G.delay);
    const o=info.attacker;const threat=charAT(o)+500;
    const green=usable.filter(c=>c.color==='飛');
    if(info.mode==='R'){ // 連撃：緑（+1000・吹飛）が来る。緑で受ければ無条件成功、なければ素のDFで届く札だけ
      if(green.length)return green[0];
      const need=charAT(o)+1000;
      const cands=usable.filter(c=>c.color!=='飛'&&charDF(p)+c.df>=need).sort((a,b)=>a.df-b.df);
      return cands[0]||null;
    }
    const normal=usable.filter(c=>c.color!=='飛');   // 通常バトルで緑を出しても意味がない
    if(!normal.length)return null;
    const best=[...normal].sort((a,b)=>(b.df)-(a.df))[0];
    const myDF=charDF(p)+best.df;
    const heavyDF=p.hand.filter(c=>c!==best&&heavyOK(p,c,false,best)).reduce((s,c)=>s+c.df,0);
    if(myDF>=threat-100)return best;
    if(p.hand.length>=4&&myDF+heavyDF>=threat)return best;
    if(p.damage.length>=3&&p.hand.length>=3)return best;
    return null;
  },
  async heavy(p,elig,ctx){
    await sleep(G.delay);
    const bs=G.bs;const side=ctx.isAtk?bs.atk:bs.def;
    return heavyPolicy(p,P[1-p.idx],elig,ctx,side.heavy.length,this.hp);
  },
  async chain(p,avail){
    await sleep(G.delay);
    const o=P[1-p.idx];
    const block=charDF(o)+(o.hand.length>0?400:0);
    const ok=ic=>{const cs=p.hand.filter(c=>canAttack(p,c,ic)&&c.dp>0);if(!cs.length)return false;const best=Math.max(...cs.map(c=>this.estAT(p,c)));if(o.hand.length===0)return true;return best>=charDF(o)+(this.chainMargin??400);};
    if(avail.includes('R')&&ok('R'))return 'R';
    return null;
  },
  async pickCards(p,cards,n,title,allowLess){
    await sleep(G.delay);
    if(title.startsWith('秘薬')){const c=[...cards].sort((a,b)=>cardVal(b)-cardVal(a))[0];return c?[c]:[];}
    if(title.startsWith('破れ2')){const c=[...cards].sort((a,b)=>cardVal(a)-cardVal(b))[0];return c?[c]:[];}
    if(title.startsWith('入れ替え')||title.startsWith('山札の下へ')){const bad=cards.filter(c=>!baseUsable(p,c)&&c.type==='battle'&&(c.gp.yo-yo(p)+c.gp.in-inn(p))>=3);const pick=bad.slice(0,n);if(pick.length||allowLess)return pick;return [...cards].sort((a,b)=>cardVal(a)-cardVal(b)).slice(0,n);}
    if(title.startsWith('捨てるカード')){const bad=cards.filter(c=>!baseUsable(p,c)&&c.type==='battle'&&(c.gp.yo-yo(p)+c.gp.in-inn(p))>=3);return bad.slice(0,n);}
    return [...cards].sort((a,b)=>cardVal(a)-cardVal(b)).slice(0,n);
  },
};


/* ---------- ゲーム生成 ---------- */
function setupGame(opts){
  // opts: {decks:[key,key], ctls:[ctl,ctl], ai:[bool,bool], first:'random'|0|1, delay, deckSize, hooks, mode, spectate, rng}
  UID=0;
  if(opts.rng)RNG=opts.rng;
  if(opts.deckSize)CONFIG.deckSize=opts.deckSize;
  G={mode:opts.mode||'sim',turn:0,cur:0,log:[],prompt:null,bs:null,noBattle:null,over:null,viewer:0,delay:opts.delay||0,spectate:!!opts.spectate,hooks:opts.hooks||null};OBS_SNAP=null;OBS_SRC.length=0;OBS_DREQ=[0,0];
  P=[0,1].map(i=>{const dk=opts.decks[i];const p={idx:i,name:`P${i+1}`,deckKey:dk,charName:DECKS[dk].char,ai:!!opts.ai[i],turnMod:{at:0,df:0},flags:{},supports:[],hand:[],discard:[],damage:[],gYo:[],gIn:[]};
    p.ctl=opts.ctls[i];p.charDeck=CHARS[dk].map(c=>{const o=inst(c);o.type='char';return o;});
    const lst=(CONFIG.deckSize===30&&DECKS[dk].list30)?DECKS[dk].list30:DECKS[dk].list;
    p.deck=shuffle(lst.flatMap(([n,k])=>Array.from({length:k},()=>inst(CARDS[n]))));
    draw(p,CONFIG.startHand);return p;});
  G.first=(opts.first==='random'||opts.first==null)?Math.floor(RNG()*2):+opts.first;
  const who=opts.ctlLabels?`、操作: P1=${opts.ctlLabels[0]}／P2=${opts.ctlLabels[1]}`:'';log(`ゲーム開始（ルールv2：連撃・緑防御・秘伝1ハンデス）：P1=${opts.decks[0]}デッキ、P2=${opts.decks[1]}デッキ（山札${P[0].deck.length+CONFIG.startHand}枚）。先攻は${P[G.first].name}${who}`,true);
  obsInit();
  return {G,P};
}
let RNG=Math.random;
const engineAPI = {publicPool,captureSubmitMod,dTaken,heavyHopeless,heavyPolicy,isGuard,cardBoost,threatList,coverage,cpuProfile,CPU_PROFILE_DEFAULT,CPU_PROFILE_COUNTER,CPU_PROFILES,inst,draw,mill,toBottom,log,rm,applyDamage,CONFIG,CARDS,CHARS,DECKS,AI,setupGame,runGame,get G(){return G},get P(){return P},yo,inn,gaugeAll,charAT,charDF,gpOK,baseUsable,canAttack,canDefend,heavyOK,computeTotals,cardVal,setRng:r=>{RNG=r},get RNG(){return RNG}};
if (typeof module !== 'undefined' && module.exports) module.exports = engineAPI;
else window.UVS_ENGINE = engineAPI;
// Node用の互換（GitHub版では index.html 内の同じスコープで共有される関数を、Node の solver.js から参照できるようにする。挙動は変えない）
if(typeof globalThis!=='undefined'&&typeof module!=='undefined'&&module.exports){globalThis.isCounterDeck=isCounterDeck;globalThis.counterDrawValue=counterDrawValue;}
