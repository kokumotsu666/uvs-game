'use strict';
/* =========================================================
   replay.js: 再現ログ（乱数の種＋全操作）の記録・再生
   - 乱数: mulberry32(seed)
   - 操作: コントローラの各判断を1トークンで記録 "<p><op><arg>"
       p  = プレイヤー番号 0/1
       op = P 準備フェイズ (g<uid>y|i=ゲージ置き, s<uid>=サポート, l=スタンバイ能力, n=やめる, b=バトルへ/終了)
            G 閃カードのゲージ選択 (y/i)
            A 攻撃札 <uid> / - (攻撃しない)
            D 防御札 <uid> / - (防御しない)
            H 重撃札 <uid> / - (パス)
            C 連撃宣言 R / -
            K カード選択 <uid>.<uid>… / - (選ばない)
   - 記録は人間・CPUの区別なく全判断を含む。再生は記録を使い切ったら
     元のコントローラ（人間／CPU）に引き継ぐ（＝ログからの再開）
   ========================================================= */
const UI_VER='演出v4.9';
(function(root){
const LOG_VERSION='v'+(typeof module !== 'undefined' && module.exports ? require('./engine').CONFIG : CONFIG).ruleVersion;

function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}

const ser={
  prepAction:r=>r.type==='gauge'?`g${r.card.uid}${r.gauge==='yo'?'y':'i'}`:r.type==='support'?`s${r.card.uid}`:r.type==='lv5'?'l':r.type==='none'?'n':'b',
  chooseGauge:v=>v==='yo'?'y':'i',
  attack:c=>c?String(c.uid):'-',
  defend:c=>c?String(c.uid):'-',
  heavy:c=>c?String(c.uid):'-',
  chain:v=>v?'R':'-',
  pickCards:cs=>cs.length?cs.map(c=>c.uid).join('.'):'-',
};
const CODE={prepAction:'P',chooseGauge:'G',attack:'A',defend:'D',heavy:'H',chain:'C',pickCards:'K'};
const METHODS=Object.keys(CODE);

// 記録用ラッパー: inner の判断をそのまま返しつつ rec.ops に積む
function makeRecorder(inner,rec,pi){
  const w=Object.create(inner);let depth=0; // 入れ子の呼び出し（prepAction 内の chooseGauge 等）は記録しない。結果は外側の判断に含まれる
  for(const m of METHODS){
    w[m]=async function(p,...a){depth++;let v;try{v=await inner[m].call(this,p,...a);}finally{depth--;}if(depth===0){rec.ops.push(`${pi}${CODE[m]}${ser[m](v)}`);if(rec.onOp)rec.onOp(m,v);}return v;};
  }
  w.name=(inner.name||'ctl')+'+rec';
  return w;
}

// 再生用ラッパー: ops を順に消費し、尽きたら inner に委譲
// consume=true（CPUの席）: 記録済みの判断でも inner に同じ問いを投げて結果は捨てる。
//   CPUは判断にゲームの乱数を使うので、こうすると再生後の乱数の進み方が元の試合と一致し、
//   再開・「戻る」の後もCPUが同じ局面で同じ手を返す。inner の答えが記録と違えば state.mismatch を数える
function makeReplayer(inner,state,pi,onLive,consume){
  const w=Object.create(inner);
  const shadow=async(m,args,tok)=>{if(!consume)return;const v=await inner[m].call(inner,...args);if(tok!=null&&ser[m](v)!==tok){state.mismatch=(state.mismatch||0)+1;}};
  const take=(m)=>{
    if(state.i>=state.ops.length){if(!state.live){state.live=true;if(onLive)onLive();}return null;}
    const t=state.ops[state.i];
    if(+t[0]!==pi||t[1]!==CODE[m])throw new Error(`ログ不整合: ${state.i}番目のトークン「${t}」は P${pi} の ${m} ではない`);
    state.i++;return t.slice(2);
  };
  const find=(cands,uid,what)=>{const c=cands.find(x=>String(x.uid)===uid);if(!c)throw new Error(`ログ不整合: ${what} に uid=${uid} の候補がない`);return c;};
  w.prepAction=async function(p,opts,ctx){const a=take('prepAction');if(a==null)return inner.prepAction.call(this,p,opts,ctx);await shadow('prepAction',[p,opts,ctx],a);
    if(a[0]==='g'){const m=a.match(/^g(\d+)([yi])$/);return{type:'gauge',card:find(ctx.gaugeable,m[1],'ゲージ置き'),gauge:m[2]==='y'?'yo':'in'};}
    if(a[0]==='s')return{type:'support',card:find(ctx.sups,a.slice(1),'サポート')};
    if(a==='l')return{type:'lv5'};if(a==='n')return{type:'none'};return{type:'go'};};
  w.chooseGauge=async function(p,card){const a=take('chooseGauge');if(a==null)return inner.chooseGauge.call(this,p,card);await shadow('chooseGauge',[p,card],a);return a==='y'?'yo':'in';};
  for(const m of ['attack','defend','heavy']){
    w[m]=async function(p,cands,...rest){const a=take(m);if(a==null)return inner[m].call(this,p,cands,...rest);await shadow(m,[p,cands,...rest],a);return a==='-'?null:find(cands,a,m);};
  }
  w.chain=async function(p,avail){const a=take('chain');if(a==null)return inner.chain.call(this,p,avail);await shadow('chain',[p,avail],a);return a==='R'?'R':null;};
  w.pickCards=async function(p,cards,n,title,allowLess){const a=take('pickCards');if(a==null)return inner.pickCards.call(this,p,cards,n,title,allowLess);await shadow('pickCards',[p,cards,n,title,allowLess],a);if(a==='-')return[];return a.split('.').map(u=>find(cards,u,title));};
  w.name=(inner.name||'ctl')+'+replay';
  return w;
}

// ログ本文の生成／解析
function cardMap(p){return [...p.charDeck,...p.hand,...p.deck,...p.discard,...p.damage,...p.gYo,...p.gIn,...p.supports.map(s=>s.card)].sort((a,b)=>a.uid-b.uid).map(c=>`${c.uid}=${c.type==='char'?c.name+'Lv'+c.lv:c.name}`).join(',');}
function header(meta,P,CONFIG){
  const cm=meta.cards||P.map(cardMap);
  return [
    `#UVS ${LOG_VERSION} replay`,
    `#ui: ${UI_VER}`,
    `#legend: token "<p><op><arg>" p=0/1(P1/P2) op: P=準備(g<uid>y|i ゲージ置き, s<uid> サポート, l スタンバイ能力, n やめる, b バトルへ/終了) G=閃のゲージ(y/i) A=攻撃uid(-=なし) D=防御uid(-=なし) H=重撃uid(-=パス) C=連撃(R/-) K=選択uid.uid(-=なし)`,
    `#rules: v1.14 飛鳥Lv4/5=捨札斬撃1枚AT+200上限1000 雲雀Lv3/4/5=本体提出直後手札3以下AT+200/400/600固定DF増加なし 葛城Lv3=登場時お互い1ドロー 海に行こう!=禁止 重撃=陽陰ゲージ条件必須 LO=ダメージ比較(同点LO側敗北) ハーフムーン=同名本体時のみ重撃・陰乱DF+300 怨砂=400/400 病院の待合室にて=禁止 緑の巻物=案1(ダメージ2枚ごと1ドロー・陰ゲージ) v2 連撃統合・緑無条件防御・秘伝ハンデス1 deckSize=${CONFIG.deckSize} tie=${CONFIG.tieWinner} noDefenseAutoHit=${CONFIG.noDefenseAutoHit} heavy.ignoreGP=${CONFIG.heavy.ignoreGP} greenDefense=${CONFIG.greenDefense} blowHeavy=${CONFIG.blowHeavy} firstTurnBattle=${CONFIG.firstTurnBattle} win=${CONFIG.winDamage}dmg|drawPhaseLO(${CONFIG.loRule==='compare'?'damageArea,tie=LOsideLose':'LOsideLose'})`,
    `seed=${meta.seed} d0=${meta.decks[0]} d1=${meta.decks[1]} first=${meta.first} c0=${meta.ctl[0]} c1=${meta.ctl[1]}`,
    ...(meta.undo?[`#undo: ${meta.undo}（テストプレイ中に「戻る」を使った回数。ops は戻した後の手順）`]:[]),
    `#rngFirst: ${meta.rngFirst||'fixed'}`,
    `cards0: ${cm[0]}`,
    `cards1: ${cm[1]}`,
  ].join('\n');
}
function build(meta,P,CONFIG,ops){return header(meta,P,CONFIG)+'\nops: '+ops.join(' ');}
function parse(text){
  const m=text.match(/^#UVS (v[\d.]+) replay/m);if(!m)throw new Error('再現ログが見つかりません（#UVS … replay の行がない）');
  if(m[1]!==LOG_VERSION)throw new Error(`版が違います（ログ ${m[1]}、このアプリ ${LOG_VERSION}）。版の違うログは読み込みません`);
  const h=text.match(/^seed=(\d+) d0=(.+?) d1=(.+?) first=([01]) c0=(\S+) c1=(\S+)$/m);if(!h)throw new Error('ヘッダ行（seed=…）が読めません');
  const o=text.match(/^ops:\s*(.*)$/m);
  return{rngFirst:(text.match(/^#rngFirst: (random|fixed)$/m)||[])[1]||'fixed',seed:+h[1],decks:[h[2],h[3]],first:+h[4],ctl:[h[5],h[6]],ops:o&&o[1].trim()?o[1].trim().split(/\s+/):[]};
}

const Replay={LOG_VERSION,mulberry32,makeRecorder,makeReplayer,build,parse,CODE,cardMap};
if(typeof module!=='undefined'&&module.exports)module.exports=Replay;else root.Replay=Replay;
})(typeof window!=='undefined'?window:globalThis);
