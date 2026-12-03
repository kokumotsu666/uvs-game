'use strict';
/* =========================================================
   Solver: バトル層の混合戦略（情報集合サンプリング + 後悔最小化）
   - 攻撃札／防御札の選択を、相手の手札をサンプリングした利得表の
     近似ナッシュ均衡（regret matching）から確率的に選ぶ
   - 重撃の出し合いは heavyPolicy（規則）で両者をロールアウト
   - それ以外（ゲージ置き・サポート・連撃宣言など）はターン層（TurnLayer）の評価
   - 2026-11-05 から経験則AI（engine.js の AI）とは独立。共通の部品は下に複製して汎用AIの一部とした
   ========================================================= */
(function(root){
const E = (typeof module!=='undefined'&&module.exports) ? require('./engine.js') : (root.UVS_ENGINE||root);
// 2026-11-14 Claude：決着までの距離に使う「受けたダメージ」（engine の dTaken。endRule='lv5' の時はキャラエリアの残りから数える。既定では damage.length と同じ）
const DT=t=>E.dTaken?E.dTaken(t):t.damage.length;
// 2026-11-05：経験則AI（engine.js の AI・heavyPolicy など）から独立。使うのはエンジンのルール処理と、AI設定（cpuProfile）の置き場だけ
const {CONFIG,cpuProfile,CPU_PROFILE_DEFAULT,yo,inn,gaugeAll,charAT,charDF,canAttack,canDefend,heavyOK,computeTotals,baseUsable}=E;

const W = {            // 評価の重み（段階3で自己対戦により調整する）
  dmg:1000,            // 1ダメージ
  lethal:6000,         // 決着
  hand:220,            // 手札1枚
  gauge:60,            // ゲージ1枚（閾値未満のときは価値が上がる）
  gaugeNeed:120,       // 手札の技の条件に足りないゲージ1枚
  deck:25,             // 山札1枚（山札が少ないと価値が上がる）
  chain:0.6,           // 連撃の見込み（ダメージ価値に掛ける）
};
const S = { samples:24, iters:120, temperature:1.0 };

function rng(){return E.RNG?E.RNG():Math.random();}
function pick(arr){return arr[Math.floor(rng()*arr.length)];}
function shuffled(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a;}

// 相手の手札を情報集合からサンプリング（相手の山札＋手札の中身は区別できない）
// ---------- デッキ非公開の推定（2026-11-06、実験用。c_hidDeck='do' の時だけ） ----------
// 相手の実際のデッキの代わりに「そのキャラの標準デッキ」（Solver.hiddenModel[デッキ名]、30枚リスト）を想定し、そこから公開済みの札（捨て札・ゲージ・ダメージ・サポート置き場・場の札）を引いた残りを、相手の山札＋手札の候補とする
// 公開済みの札が想定にない時は単に差し引かない。候補が足りない時は想定のリストから補う。札は毎回別の物として作る（同じ物の使い回しはしない）
function hidOn(o){return P_().c_hidDeck==='do'&&Solver.hiddenModel&&Solver.hiddenModel[o.deckKey];}
function hiddenPool(o,need){const L=Solver.hiddenModel[o.deckKey];const cnt=new Map(L.map(([n,k])=>[n,k]));
  const seen=[...o.discard,...o.gYo,...o.gIn,...o.damage,...(o.supports||[]).map(x=>x.card||x)];const b=E.G.bs;
  if(b&&b.stage!=='def')for(const side of [b.atk,b.def])if(side&&side.p===o){if(side.card)seen.push(side.card);seen.push(...(side.heavy||[]));} // 防御の判断中（stage='def'）は攻撃札が裏向きなので公開済みに数えない
  for(const c of seen)if(c&&cnt.has(c.name)&&cnt.get(c.name)>0)cnt.set(c.name,cnt.get(c.name)-1);
  const out=[];for(const [n,k] of cnt)for(let i=0;i<k;i++)if(E.CARDS[n])out.push(Object.create(E.CARDS[n]));
  let j=0;const names=L.map(x=>x[0]).filter(n=>E.CARDS[n]);while(out.length<need&&names.length){out.push(Object.create(E.CARDS[names[j%names.length]]));j++;}
  return out;}
function sampleHand(o,hidden){
  // hidden: 裏向きで提出済みの相手の攻撃札。防御側からは未知なので、提出前の手札として推定に含める
  if(hidOn(o)){const n=o.hand.length+(hidden?1:0);return shuffled(hiddenPool(o,o.deck.length+n)).slice(0,n);}
  const pool=hidden?o.deck.concat(o.hand,[hidden]):o.deck.concat(o.hand);
  return shuffled(pool).slice(0,o.hand.length+(hidden?1:0));
}
// 判断に使う資源評価プロファイル。ソルバーごとの上書き（実験用）を優先する
function profOf(p){return (cur&&cur.profiles&&cur.profiles[p.deckKey])||cpuProfile(p);}
let curP=null; // 判断している側のプロファイル（判断の入口で設定）
function P_(){return curP||CPU_PROFILE_DEFAULT;}
function enter(inst,p){cur=inst;curP=profOf(p);}
const {cardBoost}=E; // 札のテキストによる強化の計算（エンジンの表示と共通の処理。AIの判断ではない）

/* ---------- 汎用AIの部品（2026-11-05 に経験則AIから複製して独立。以後は汎用AIの一部として直す） ----------
   複製元：engine.js の isGuard / cardVal / counterDrawValue / threatList / coverage / heavyPolicy / AI.pickCards の残りの分岐。
   複製の時点で中身は同一（inv.js とサイクル16設定の対局でログが全件一致）。経験則AIの側は凍結し、こちらだけを開発する */
function isGuard(c){return !!c&&c.type==='battle'&&c.dp===0;}
function cardVal(c){return (c.at||0)+(c.df||0)+150*((c.icons||[]).length)+(c.type==='support'?500:0)}
// 任意ドローの価値（手札の増分−山札の残りによる減点）
function counterDrawValue(p,n){
  if(p.deck.length<=n+4)return -1000;
  const handAfter=p.hand.length-1;
  const gain=handAfter>=7?35:handAfter>=5?90:220;
  return n*(gain-(p.deck.length<=10?160:25))-110;
}
// 相手の攻撃候補（公開情報：相手の山札＋手札の中身の区別なし）と、手札で受けられる割合
function threatList(o){return (hidOn(o)?hiddenPool(o,o.deck.length+o.hand.length):o.deck.concat(o.hand)).filter(c=>c.type!=='support'&&c.dp>0&&c.color!=='秘').map(c=>({at:charAT(o)+c.at,green:c.color==='飛'}));}
function coverage(pl,hand,threats){
  if(!threats.length)return 1;
  const g=hand.filter(c=>c.type!=='support'&&c.color!=='秘');
  const hasGreen=g.some(c=>c.color==='飛');const best=g.filter(c=>c.color!=='飛').reduce((m,c)=>Math.max(m,charDF(pl)+c.df),-1e9);
  let k=0;for(const t of threats)if((t.green&&hasGreen)||best>=t.at)k++;return k/threats.length;
}
// 重撃を重ねるかの規則（負けている側だけが、足りる札を予算の範囲で出す）
function heavyPolicy(p,o,elig,ctx,committed,hp){
  if(ctx.isAtk?!(ctx.at<ctx.df):!(ctx.df<=ctx.at))return null;
  if(ctx.dp<=0)return null;
  const prof=(hp&&hp.profile)||(hp&&hp.counterDisabled?CPU_PROFILE_DEFAULT:cpuProfile(p));
  if(prof.heavy){const H=prof.heavy;
    hp=Object.assign({},hp,{minHand:ctx.isAtk?H.atkMinHand:H.defMinHand,budgetExtra:ctx.isAtk?H.atkBudgetExtra:H.defBudgetExtra});
  }
  if(prof.holdHeavyMaxDrop!=null&&ctx.isAtk&&DT(o)+ctx.dp<CONFIG.winDamage){
    const thr=threatList(o),base=coverage(p,p.hand,thr);
    elig=elig.filter(c=>base-coverage(p,p.hand.filter(x=>x!==c),thr)<=prof.holdHeavyMaxDrop);
    if(!elig.length)return null;
  }
  hp=hp||{minHand:2,budgetExtra:1};
  {const mh=ctx.isAtk?prof.hAtkMinHand:prof.hDefMinHand,be=ctx.isAtk?prof.hAtkBudget:prof.hDefBudget;
    if(mh!=null||be!=null)hp=Object.assign({},hp,mh!=null?{minHand:mh}:{},be!=null?{budgetExtra:be}:{});}
  const losing=ctx.isAtk?ctx.at<ctx.df:ctx.df<=ctx.at;
  if(!losing)return null;
  if(ctx.dp<=0)return null;
  const lethal=ctx.isAtk?(DT(o)+ctx.dp>=CONFIG.winDamage):(DT(p)+ctx.dp>=CONFIG.winDamage);
  {const m=ctx.isAtk?prof.c_heavyAtk:prof.c_heavyDef,w=(ctx.isAtk?prof.w_heavyAtk:prof.w_heavyDef)||0;
    if(m==='never')return null;
    if(m==='avoid'&&!lethal)return null;
    if(m==='do')hp=Object.assign({},hp,{budgetExtra:hp.budgetExtra+w,minHand:Math.max(0,hp.minHand-1)});}
  const budget=lethal?99:ctx.dp+hp.budgetExtra;
  const minHand=lethal?0:hp.minHand;
  if(committed>=budget||p.hand.length-1<minHand)return null;
  const key=ctx.isAtk?'at':'df';
  const gap=ctx.isAtk?ctx.df-ctx.at:ctx.at-ctx.df+100;
  const sorted=[...elig].sort((a,b)=>a[key]-b[key]);
  const enough=prof.hPick==='max'?(sorted[sorted.length-1][key]>=gap?sorted[sorted.length-1]:null):sorted.find(c=>c[key]>=gap);
  if(enough)return enough;
  const best=sorted[sorted.length-1];
  const rest=p.hand.filter(c=>c!==best&&heavyOK(p,c,ctx.isAtk,ctx.main)).sort((a,b)=>b[key]-a[key]).slice(0,budget-committed-1);
  const potential=best[key]+rest.reduce((s,c)=>s+c[key],0);
  if(potential>=gap&&p.hand.length-1-rest.length>=minHand)return best;
  return null;
}
// 札の選択で、汎用AIに専用の判断がない場合（複製元：AI.pickCards の残りの分岐）
async function pickCardsFallback(p,cards,n,title,allowLess){
  if(E.G.delay>0)await new Promise(r=>setTimeout(r,E.G.delay));else await Promise.resolve(); // アプリの演出待ち（複製元と同じ）
  if(title.startsWith('秘薬')){const c=[...cards].sort((a,b)=>cardVal(b)-cardVal(a))[0];return c?[c]:[];}
  if(title.startsWith('破れ2')){const c=[...cards].sort((a,b)=>cardVal(a)-cardVal(b))[0];return c?[c]:[];}
  if(title.startsWith('入れ替え')||title.startsWith('山札の下へ')){const bad=cards.filter(c=>!baseUsable(p,c)&&c.type==='battle'&&(c.gp.yo-yo(p)+c.gp.in-inn(p))>=3);const pick=bad.slice(0,n);if(pick.length||allowLess)return pick;return [...cards].sort((a,b)=>cardVal(a)-cardVal(b)).slice(0,n);}
  if(title.startsWith('捨てるカード')){const bad=cards.filter(c=>!baseUsable(p,c)&&c.type==='battle'&&(c.gp.yo-yo(p)+c.gp.in-inn(p))>=3);return bad.slice(0,n);}
  return [...cards].sort((a,b)=>cardVal(a)-cardVal(b)).slice(0,n);
}
// 選択の設定を読む
function CH(k){const Q=P_();return {m:Q['c_'+k],w:Q['w_'+k]||0,n:Q['n_'+k]};}
function vplayer(p,hand){const v=Object.create(p);v.hand=hand;return v;}

function dmgValue(target,dp){
  if(dp<=0)return 0;
  const lethal=DT(target)+dp>=CONFIG.winDamage;
  if(useW().noOverkill)dp=Math.min(dp,Math.max(0,CONFIG.winDamage-DT(target))); // 2026-11-11：W.noOverkill＝5点を超えるダメージは数えない
  return useW().dmg*dp+(lethal?useW().lethal:0)-lvGain(target,dp);
}
// 2026-11-11 Claude：W.lvHand＝ダメージで新しく一番上になるキャラの「登場時」能力で手札が増える分を、受けた側の得として数える（手札1枚＝W.hand）
//  1枚引く＝+1／2枚引き1枚戻す＝+1／捨ててよい・捨てたら2枚引く＝+1（手札がある時）／飛鳥Lv3＝手札に緑がある時+1／飛鳥Lv5＝捨て札に緑がある時+1。入れ替え（同数引く）は0
function handGainOnTop(t,c){const x=c.text||'';let m;
  if((m=x.match(/登場時、(\d)枚引き、手札(\d)枚を選んで山札の一番下に戻す/)))return +m[1]-(+m[2]);
  if((m=x.match(/登場時、(\d)枚引く/)))return +m[1];
  if(/捨てたカードが緑のバトルカードなら代わりに2枚引く/.test(x))return t.hand.some(h=>h.color==='飛')?1:0;
  if((m=x.match(/登場時、手札1枚を捨ててよい。捨てた場合、(\d)枚引く/)))return t.hand.length?Math.max(0,+m[1]-1):0;
  if(/登場時、捨て札の最後にある緑のバトルカード1枚を手札に戻す/.test(x))return t.discard.some(h=>h.color==='飛')?1:0;
  return 0;}
// 被弾でLvが上がる価値（受ける側のキャラの設定）。既定はすべて0
function lvGain(t,dp){const Q=profOf(t);const LH=!!useW().lvHand;if(!LH&&!(Q.hULv2||Q.hULv3||Q.hULv4||Q.hULv5))return 0;let g=0;
  for(let i=0;i<dp;i++){if(t.charDeck.length-i<2)break;const c=t.charDeck[i+1];g+=Q['hULv'+c.lv]||0;if(LH)g+=handGainOnTop(t,c);}return g*useW().hand;}
// ゲージ目標：デッキ（30枚の構成）のGP条件。デッキごとに一度だけ数える
const GP_REQ=new Map();
function gpReq(p){let r=GP_REQ.get(p.deckKey);if(r)return r;const d=E.DECKS[p.deckKey];const list=[];let my=0,mi=0;
  if(d)for(const [nm,k] of (d.list30||d.list)){const c=E.CARDS[nm];if(!c||!c.gp||c.type!=='battle')continue;for(let i=0;i<k;i++)list.push(c.gp);my=Math.max(my,c.gp.yo);mi=Math.max(mi,c.gp.in);}
  r={list,my,mi};GP_REQ.set(p.deckKey,r);return r;}
function gaugeTargetVal(p,y,i,mode){const r=gpReq(p);
  if(mode==='max')return (r.my+r.mi)?(Math.min(y,r.my)+Math.min(i,r.mi))/(r.my+r.mi):0;
  if(mode==='weighted'){if(!r.list.length)return 0;let n=0;for(const g of r.list)if(y>=g.yo&&i>=g.in)n++;return n/r.list.length;}
  return 0;}
function gaugeValue(p,card){ // この札がゲージに入る価値
  const need=p.hand.some(c=>c.gp&&((card.color!=='陰'&&c.gp.yo>yo(p))||(card.color!=='陽'&&c.gp.in>inn(p))));
  return need?useW().gaugeNeed:useW().gauge;
}
function deckValue(p){const v=useW().deck+(p.deck.length<=P_().deckLowN?P_().deckLowVal:0);return loOn()?v*(1-loNear(p)):v;} // LO評価ありの時は、LOが近いほど薄める（近い分はLO予測で数える）

/* ---------- 新LOの評価（2026-11-05、c_loEval='do' の時だけ使う） ----------
   読むのは公開情報だけ：双方の山札の枚数、双方のダメージエリアの枚数、今どちらのターンか。
   ・LOの時期：自分のドローフェイズ開始時に山札0枚でLO。通常ドローは1ターン2枚とみなす。
     各プレイヤーの次のドローフェイズ開始までの半手番数 next（今が自分のターンなら2、相手のターンなら1）。
     T = next + 2*ceil(山札/2)。T の小さい側が先にLOする（next の偶奇が違うので同時はない）。
   ・勝敗（v1.11既定 loRule='lose'）：LOした側の負け。v = LO側なら −1、相手なら +1。
   ・勝敗（loRule='compare' の時だけ。以下の e と v は旧ルール）：ダメージエリアの少ない側が勝ち。同点はLOした側の負け。
     e = (相手のダメージ − 自分のダメージ) にLOする側の補正（自分がLO側なら −0.5、相手なら +0.5）。e>0 なら自分の勝ち。
     v = clamp(e/2, −1, 1)（±0.5→±0.25、±1.5→±0.75、±2.5以上→±1。差が大きいほど確実）
   ・近さ：g = max(0, 1 − Tmin/(H+1))（H = n_loHorizon）。遠いLOほど軽く、H を超えると0。
   ・価値 = w_loEval × lethal × g × v（自分から見た値。相手から見ると符号が逆）。
   各判断では、その判断の結果の局面の価値 − 今の局面の価値 を足す。5ダメージ決着がかかる時は足さない（決着の評価が優先）。 */
// クナイ投擲など「防御属性で受けられたら勝敗に関わらずnダメージ」の、攻撃が失敗した時の確定ダメージの価値（攻撃側から見た値）。
// 実装（onFail）は攻撃失敗時だけ。インテリメガネのターンはバトルカードのテキストが無効なので0
function guardHitValue(D,atkCard,defCard){if(!defCard||defCard.tech!=='防御'||E.G.noTextTurn)return 0;const n=loFx(atkCard).guardHitDmg;return n?dmgValue(D,n):0;}
function loOn(){return P_().c_loEval==='do';}
// 今の局面でLOがどれだけ近いか（0＝評価の範囲外〜1＝直前）。既存の山札まわりの評価を薄める割合に使う
function loNear(p){const s=loSnap(p);const Q=P_();const H=Q.n_loHorizon==null?6:Q.n_loHorizon;const tm=(s.myTurn?2:1)+2*Math.ceil(Math.max(0,s.md)/2),to=(s.myTurn?1:2)+2*Math.ceil(Math.max(0,s.od)/2);return Math.max(0,1-Math.min(tm,to)/(H+1));}
// 任意ドローの手札の増分だけ（counterDrawValue から山札の残りの項を除いたもの）
function loDrawHandGain(p,n){const h=p.hand.length-1;const gain=h>=7?35:h>=5?90:220;return n*gain-110;}
function loSnap(p){const o=E.P[1-p.idx];return{md:p.deck.length,od:o.deck.length,mg:p.damage.length,og:o.damage.length,myTurn:E.G.cur===p.idx};}
function loValue(s){const Q=P_();const H=Q.n_loHorizon==null?6:Q.n_loHorizon;
  const tm=(s.myTurn?2:1)+2*Math.ceil(Math.max(0,s.md)/2),to=(s.myTurn?1:2)+2*Math.ceil(Math.max(0,s.od)/2);
  const meLO=tm<to,t=Math.min(tm,to);const g=Math.max(0,1-t/(H+1));if(!g)return 0;
  let e=(s.og-s.mg)+(meLO?-0.5:0.5);
  if(Q.w_loTrend&&E.G.turn>0)e+=Q.w_loTrend*(s.og-s.mg)*t/E.G.turn; // 打点の速度の外挿：これまでの打点差が、LOまでの手番数に比例して広がると見る（公開情報：経過ターン）
  const v=(E.CONFIG.loRule==='compare')?Math.max(-1,Math.min(1,e/2)):(meLO?-1:1); // v1.11：LOした側の負け（ダメージ差は関係しない）。'compare'の時だけ旧来のダメージ差評価
  return (Q.w_loEval||0)*useW().lethal*g*v;}
// 局面 s の自分側・相手側を入れ替える（評価の視点を変える）
function loFlip(s){return{md:s.od,od:s.md,mg:s.og,og:s.mg,myTurn:!s.myTurn};}
// カード・キャラのテキストから、山札の枚数が変わる効果を読む（カードのデータは変えない。表は単体テストで固定）
const LO_FX=new Map();
function loFx(c){if(!c)return null;const key=c.id+'|'+c.name;let f=LO_FX.get(key);if(f)return f;const t=c.text||'';let m;f={};
  if((m=t.match(/アタックして勝利したとき、相手は山札の上から(\d)枚を捨て札/)))f.winMill=+m[1];
  if((m=t.match(/相手がディフェンスでバトルカードを出さなかった時、相手は山札の上から(\d)枚を捨て札/)))f.noDefMill=+m[1];
  if((m=t.match(/アタックして勝利したとき、(\d)ドロー/)))f.winDraw=+m[1];
  if((m=t.match(/相手が防御属性のバトルカードでディフェンスした時、勝敗に関わらず(\d)ダメージ/)))f.guardHitDmg=+m[1]; // クナイ投擲（実装は攻撃失敗時の onFail）
  if((m=t.match(/アタック側でバトルに勝利するたび、相手の山札の上から(\d)枚/)))f.charWinMill=+m[1];
  if((m=t.match(/アタック側でバトルに勝利するたび、両プレイヤーがそれぞれ(\d)枚引く/)))f.charBothDraw=+m[1];
  if((m=t.match(/防御属性のバトルカードでディフェンスするたび、(\d)枚引く/)))f.guardDraw=+m[1];
  if(/ディフェンス側でバトルに勝利するたび、自分の捨て札から.*山札の一番下に戻/.test(t))f.defWinReturn=1;
  if(/^登場時/.test(t)&&!/同数引く/.test(t)&&!/てよい/.test(t)){const d=t.match(/(\d)枚引/),b=t.match(/手札(\d)枚[^。]*山札の一番下に戻/);if(d){f.topDrawN=+d[1];f.topBackN=b?+b[1]:0;f.topDraw=f.topDrawN-f.topBackN;}} // topDraw は山札が足りる時の実質の減り（表示・テスト用）。予測は loTopDraw で枚数を見て計算
  // v1.14: mandatory both-player entry draw (C015b1); old cards unchanged.
  if(c.id==='C015b1' && /^登場時、お互い(\d)枚引く/.test(t))f.topOppDrawN=+t.match(/お互い(\d)枚引く/)[1];
  LO_FX.set(key,f);return f;}
// 被弾 n 回で新しく一番上になるキャラの「登場時」の必須ドローによる山札の減り
// 被弾 n 回で新しく一番上になるキャラの「登場時」の必須ドローによる山札の減り（負なら増え）。deck＝その時点の山札枚数（既定は今の枚数）。
// ドローは山札が足りる分だけ（engine の draw と同じ）。戻す枚数はそのまま（柳生Lv2：山札0なら引けず1枚戻るので +1）
function loTopDraw(t,n,deck,hand){if(deck==null)deck=t.deck.length;if(hand==null)hand=t.hand.length;let d=deck,h=hand;for(let i=1;i<=n&&i<t.charDeck.length;i++){const f=loFx(t.charDeck[i]);if(f.topDrawN){const k=Math.min(f.topDrawN,Math.max(0,d));d-=k;h+=k;const b=Math.min(f.topBackN||0,h);d+=b;h-=b;}}return deck-d;} // 戻すのは手札にある分だけ（手札も山札も空なら戻らない）
// Mandatory opponent draw on entry, capped by that player's available deck.
function loTopOppDraw(t,n,deck){let d=deck;for(let i=1;i<=n&&i<t.charDeck.length;i++)d-=Math.min(Math.max(0,d),loFx(t.charDeck[i]).topOppDrawN||0);return deck-d;}
// n 枚引く時の実際の減り（山札が足りる分だけ）
function loDrawN(deck,n){return Math.min(n,Math.max(0,deck));}
// 1バトルの結果による LO 価値の変化（攻撃側 A から見た値）。success/dp は重撃込みの結果
function loBattleDelta(A,D,atkCard,defCard,success,dp,paid){ // paid: 重撃の先読み中。バトル開始時の山札コストと防御時のドローは解決済み
  if(success&&DT(D)+dp>=CONFIG.winDamage)return 0; // 5ダメージ決着が優先
  const s0=loSnap(A);const s={...s0};const txt=!E.G.noTextTurn; // インテリメガネのターンはバトルカードのテキストが無効（コストは残る）
  let costMilled=0;if(!paid){s.md-=loDrawN(s.md,atkCard.costMill||0);if(defCard){costMilled=loDrawN(s.od,defCard.costMill||0);s.od-=costMilled;}} // 山札が足りない時は削れる分だけ。paid（重撃の先読み中）の時はコストで捨てた札はすでに捨て札にある
  const fa=txt?loFx(atkCard):{},fA=loFx(A.charDeck[0]),fD=loFx(D.charDeck[0]);
  if(!paid&&defCard&&defCard.tech==='防御'&&fD.guardDraw)s.od-=fD.guardDraw; // 雲雀Lv4の防御ドローは防御札を出した時点で解決済み（重撃の先読み中は数えない）
  let alt=null;
  if(success){s.og+=dp;s.od-=loTopDraw(D,dp,s.od);s.md-=loTopOppDraw(D,dp,s.md);
    s.od-=Math.min(s.od,(fa.winMill||0)+(!defCard?(fa.noDefMill||0):0)+(fA.charWinMill||0));
    s.md-=loDrawN(s.md,(fa.winDraw||0)+(A.turnMod&&A.turnMod.winDraw?1:0)+(fA.charBothDraw||0));s.od-=loDrawN(s.od,fA.charBothDraw||0);
  }else{
    if(defCard&&defCard.tech==='防御'&&fa.guardHitDmg){const n=fa.guardHitDmg;if(DT(D)+n>=CONFIG.winDamage)return 0; // 5ダメージ決着が優先
      s.og+=n;s.od-=loTopDraw(D,n,s.od);s.md-=loTopOppDraw(D,n,s.md);} // クナイ投擲：防御属性で受けられて攻撃が失敗しても確定ダメージ
    if(defCard&&fD.defWinReturn&&(D.discard.length+costMilled)>0){ // 捨て札はコストで捨てた分も含む。戻すかは防御側の判断を写す：防御側がLO評価ありなら有利な方、なしなら常に戻す（pickCardsFallback の既定）
      const dOn=(profOf(D).c_loEval==='do');if(dOn)alt={...s,od:s.od+1};else s.od+=1;}
  }
  s.md=Math.max(0,s.md);s.od=Math.max(0,s.od);
  let after=loValue(s);if(alt){const va=loValue(alt);if(va<after)after=va;} // alt＝防御側が戻した場合。防御側に有利（攻撃側に不利）な方
  return after-loValue(s0);}
// 自分の局面だけが変わる効果（サポート・任意ドローなど）の LO 価値の変化
function loSelfDelta(p,dDeck,dDmg,dOppDeck){const s0=loSnap(p);const s={...s0,md:Math.max(0,s0.md+dDeck),mg:Math.max(0,s0.mg+(dDmg||0)),od:Math.max(0,s0.od+(dOppDeck||0))};return loValue(s)-loValue(s0);}

// 2026-11-11 Claude：秘伝の評価を2点直す（既定で有効。UVS_HIDENFIX=0 で従来どおり）
//  ①攻めて勝ったときの「相手が手札を1枚捨てる」は、相手の手札が残っている時だけ価値を数える
//  ②守りで秘伝を出すときは、攻めに取っておく機会の損（1ダメージの価値×hidenKeep、既定0.5）を守る側の損として数える。受けないと負ける時は数えない
const HIDENFIX=!(typeof process!=='undefined'&&process.env&&process.env.UVS_HIDENFIX==='0'); // 2026-11-11 ユーザーの決定で既定を有効に。UVS_HIDENFIX=0 で従来の評価
// 2026-11-12 Claude：UVS_AIHGP=1＝重撃にゲージ条件があるルール（CONFIG.heavy.ignoreGP=false、案A）では、手札の重撃札にも「ゲージが足りない分だけ価値を下げる」扱いを使う。
//  従来は「重撃札はGP無視で使えるので常に価値あり」（v1.12 の ignoreGP=true 向け）のまま案Aでも使っていたため、コスト5の重撃札を手札に抱え続けてゲージに置かなかった（claude_cost5_probe.js で確認）。最終確認：claude_hgpduel_*（案A実デッキで54.7%、今のルールで50.0%ちょうど）
const AIHGP=!(typeof process!=='undefined'&&process.env&&process.env.UVS_AIHGP==='0'); // 2026-11-12 ユーザーの決定でロジックを確定し、既定を有効に。UVS_AIHGP=0 で従来の評価。今のルール（ignoreGP=true）では効かない
// 1バトルをロールアウトして、攻撃側から見た利得を返す（状態は変更しない）
function evalBattle(A,D,atkCard,defCard,mode,decider=null){
  // decider: 判断している側の席。その側のプロファイルが標準以外なら、ロールアウトでは両者が各自のプロファイルで重撃を出す（PR #1 と同じ扱い）
  const dprof=decider===null?CPU_PROFILE_DEFAULT:profOf(decider===A.idx?A:D);const modelProf=dprof!==CPU_PROFILE_DEFAULT;
  // A,D は仮想プレイヤー（hand差し替え済み）。atkCard は A.hand の要素、defCard は D.hand の要素か null
  const aHand=A.hand.filter(c=>c!==atkCard), dHand=defCard?D.hand.filter(c=>c!==defCard):D.hand.slice();
  const a=vplayer(A,aHand), d=vplayer(D,dHand);
  let pay=0;
  // コスト
  { // コスト（攻撃札→防御札の順）
    const c=atkCard;if(c.hiden)pay+=-1*3*useW().gauge;if(c.costMill)pay+=-1*c.costMill*deckValue(a);if(c.costHand)pay+=-1*c.costHand*useW().hand;
    const e=defCard;if(e){if(e.hiden)pay+=1*3*useW().gauge;if(HIDENFIX&&e.hiden&&DT(D)+atkCard.dp<CONFIG.winDamage)pay+=(profOf(D).hidenKeep??0.5)*useW().dmg; /* ② */if(e.costMill)pay+=1*e.costMill*deckValue(d);if(e.costHand)pay+=1*e.costHand*useW().hand;}
  }
  let success,dp=atkCard.dp,aHeavy=[],dHeavy=[];
  if(defCard&&defCard.color==='飛'&&atkCard.color==='飛'&&!E.G.noTextTurn){success=false;}
  else if(!defCard){success=true;}
  else{
    const bs={atk:{p:a,card:atkCard,heavy:aHeavy},def:{p:d,card:defCard,heavy:dHeavy},chainFrom:null,mode,lite:true};
    // Same snapshot as real submissions; heavy rollouts retain it in side copies.
    E.captureSubmitMod?.(bs.atk,E.G.bs?.atk);E.captureSubmitMod?.(bs.def,E.G.bs?.def);
    computeTotals(bs);
    const hpBase=useHP();const hpA=Object.assign({},hpBase,{profile:modelProf?profOf(a):CPU_PROFILE_DEFAULT}),hpD=Object.assign({},hpBase,{profile:modelProf?profOf(d):CPU_PROFILE_DEFAULT});
    let who=0,passes=0,count=0;const hctx={at:0,df:0,dp:0,isAtk:true}; // heavyPolicy に渡す局面（使い回す）
    const blocked=i=>{const f=bs.flags;if(f.noHeavyBoth)return true;if(i===1&&f.noOppHeavy)return true;if(i===0&&f.noAtkHeavy)return true;return false};
    while(passes<2&&count<CONFIG.heavy.maxCards){
      const side=who===0?bs.atk:bs.def;const pl=side.p;const opp=who===0?d:a;
      const losingSide=who===0?bs.at<bs.df:bs.df<=bs.at; // heavyPolicy は負けている側しか出さないので、それ以外は候補を作らない
      const elig=(!losingSide||bs.dp<=0||blocked(who))?[]:pl.hand.filter(c=>heavyOK(pl,c,who===0,side.card));
      let add=null;if(elig.length){hctx.at=bs.at;hctx.df=bs.df;hctx.dp=bs.dp;hctx.isAtk=who===0;hctx.main=side.card;add=heavyPolicy(pl,opp,elig,hctx,side.heavy.length,who===0?hpA:hpD);}
      if(add){pl.hand=pl.hand.filter(c=>c!==add);side.heavy.push(add);count++;passes=0;computeTotals(bs);}
      else passes++;
      who=1-who;
    }
    success=CONFIG.tieWinner==='attacker'?bs.at>=bs.df:bs.at>bs.df;dp=bs.dp;
  }
  // カードの収支
  pay-=useW().hand;                                          // 攻撃札は手札から出る
  pay-=aHeavy.length*useW().hand;
  pay+=dHeavy.length*useW().hand;
  if(defCard){pay+=useW().hand;if(defCard.color!=='飛'&&defCard.color!=='秘')pay-=gaugeValue(D,defCard);}
  if(success){
    pay+=dmgValue(D,dp);
    if(atkCard.onWin){ if(atkCard.hiden)pay+=(HIDENFIX&&!d.hand.length)?0:useW().hand; /* ① */ // 1ハンデス
      else{const fx=loFx(atkCard);const isMill=!!(fx.winMill||fx.noDefMill);const w=isMill?P_().w_onWinMill:0.8; // 削り札の勝利時効果の価値（手札1枚分の倍率、既定0.8＝従来）。LO評価ありならLOが近いほど薄め、近い分はLO予測で数える
        pay+=useW().hand*w*(isMill&&loOn()?(1-loNear(A)):1);}}
    // 連撃の見込み
    const chainable=atkCard.icons.includes('R')||A.charDeck[0].grantR;
    if(chainable&&a.hand.some(c=>canAttack(a,c,'R'))){
      const defGreen=d.hand.some(c=>c.color==='飛'&&canDefend(d,c));
      pay+= defGreen? -useW().hand*0.3 : useW().chain*dmgValue(D,1);
    }else if(atkCard.color!=='飛'&&atkCard.color!=='秘'){pay+=gaugeValue(A,atkCard);}
  }else{
    if(atkCard.color!=='飛'&&atkCard.color!=='秘')pay+=gaugeValue(A,atkCard);
    if(defCard&&defCard.onDefWin)pay-=gaugeValue(A,atkCard)+useW().hand*0.3; // 零雹
    pay+=guardHitValue(D,atkCard,defCard); // クナイ投擲：防御属性で受けられて失敗しても確定ダメージ（2026-11-05、常に評価）
  }
  if(dprof.holdGuard&&decider===A.idx&&!(success&&DT(D)+dp>=CONFIG.winDamage)){
    // この攻撃（重撃込み）で、次の相手の攻撃を守れる割合がどれだけ下がるか
    const thr=threatList(D);
    pay-=dprof.holdGuard*(coverage(A,A.hand,thr)-coverage(A,aHand.filter(c=>!aHeavy.includes(c)),thr));
  }
  if(modelProf&&decider===A.idx){const P_=dprof;
    const lethal=success&&DT(D)+dp>=CONFIG.winDamage;
    if(!lethal){
      // 決着しない攻撃に防御札・重撃札を使うと、次の手番の資源が減る
      const reserve=c=>(c.icons.includes('U')||c.heavySelf)?P_.atkReserveHeavy:0;
      pay-=reserve(atkCard)+aHeavy.reduce((n,c)=>n+reserve(c),0);
      if(!success)pay-=P_.atkFailPenalty;
      if(A.hand.length-aHeavy.length-1<P_.atkLowHand)pay-=P_.atkLowHandPen;
    }else pay+=useW().lethal*P_.atkLethalMul;
  }
  if(decider===D.idx&&isGuard(defCard)){ // 選択：防御札でディフェンス
    const m=dprof.c_guardDefend,w=dprof.w_guardDefend||0;
    if(m==='cond'){if(D.charDeck[0].lv<dprof.n_guardDefend)pay+=w;} // 条件（Lv）を満たさない時は減点（既定：Lv3以下は温存）
    else if(m==='avoid')pay+=w;else if(m==='do')pay-=w;
  }
  if(decider===D.idx&&defCard&&!success){
    // カードの効果による判断（どのプロファイルでも）：防御属性でディフェンスした時のドロー（雲雀Lv4）を山札・手札の残りに応じて評価
    if(D.charDeck[0].onGuard&&defCard.tech==='防御'){const full=Math.max(-250,counterDrawValue(d,1));pay-=loOn()?(loDrawHandGain(d,1)*loNear(d)+full*(1-loNear(d))):full;} // 雲雀Lv4：LO評価ありなら、LOが近いほど山札の項をLO予測に任せる
    if(modelProf)pay-=dprof.defGuardWin; // 防御成功で次の手番の資源が残る
  }
  if(loOn())pay+=loBattleDelta(A,D,atkCard,defCard,success,dp); // 新LO：このバトルによる山札・ダメージの変化（攻撃側から見た値）
  return pay;
}

// 利得表から混合戦略（後悔最小化）
function solveMatrix(M){ // M[i][j] 行プレイヤーの利得。列プレイヤーはその負
  const n=M.length,m=M[0].length;
  const rR=new Array(n).fill(0),rC=new Array(m).fill(0),sR=new Array(n).fill(0),sC=new Array(m).fill(0);
  const strat=(r)=>{const pos=r.map(x=>Math.max(0,x));const s=pos.reduce((a,b)=>a+b,0);return s>0?pos.map(x=>x/s):r.map(()=>1/r.length);};
  for(let t=0;t<useS().iters;t++){
    const pr=strat(rR),pc=strat(rC);
    for(let i=0;i<n;i++)sR[i]+=pr[i];for(let j=0;j<m;j++)sC[j]+=pc[j];
    const uR=M.map(row=>row.reduce((a,v,j)=>a+v*pc[j],0));
    const uC=new Array(m).fill(0);for(let j=0;j<m;j++)for(let i=0;i<n;i++)uC[j]+=-M[i][j]*pr[i];
    const vR=uR.reduce((a,v,i)=>a+v*pr[i],0),vC=uC.reduce((a,v,j)=>a+v*pc[j],0);
    for(let i=0;i<n;i++)rR[i]+=uR[i]-vR;for(let j=0;j<m;j++)rC[j]+=uC[j]-vC;
  }
  const norm=a=>{const s=a.reduce((x,y)=>x+y,0);return a.map(x=>x/s);};
  return {row:norm(sR),col:norm(sC)};
}
function sampleFrom(items,probs){let r=rng();for(let i=0;i<items.length;i++){r-=probs[i];if(r<=0)return items[i];}return items[items.length-1];}

// 攻撃側の判断：行＝自分の攻撃札（＋攻撃しない）、列＝相手の防御札（名前）＋なし
function solveAttack(p,o,usable,mode){
  const decider=p.idx;
  const rows=usable.slice();const allowNone=!mode;
  const colNames=new Map();  // name -> index
  const samples=[];
  for(let s=0;s<useS().samples;s++){
    const oh=sampleHand(o);const d=vplayer(o,oh);
    const defs=oh.filter(c=>canDefend(d,c));
    const names=[...new Set(defs.map(c=>c.name))];
    for(const nm of names)if(!colNames.has(nm))colNames.set(nm,colNames.size);
    samples.push({d,defs,names});
  }
  const cols=[...colNames.keys()];cols.push('__none');
  const M=rows.map(()=>new Array(cols.length).fill(0));
  const cnt=rows.map(()=>new Array(cols.length).fill(0));
  for(const smp of samples){
    const a=vplayer(p,p.hand);
    rows.forEach((atk,i)=>{
      const vNone=evalBattle(a,smp.d,atk,null,mode,decider);
      cols.forEach((nm,j)=>{
        let v;
        if(nm==='__none')v=vNone;
        else{const dc=smp.defs.find(c=>c.name===nm);v=dc?evalBattle(a,smp.d,atk,dc,mode,decider):vNone;}
        M[i][j]+=v;cnt[i][j]++;
      });
    });
  }
  for(let i=0;i<rows.length;i++)for(let j=0;j<cols.length;j++)M[i][j]/=cnt[i][j]||1;
  if(allowNone){ // 選択：アタックを見送る
    const c=CH('attackPass');const ok=c.m!=='never'&&!(c.m==='cond'&&o.hand.length<c.n);
    if(ok){let pv=c.m==='do'?c.w:c.m==='avoid'?-c.w:0;if(loOn()&&P_().w_loPass){const L=loValue(loSnap(p));const lw=(P_().w_loEval||0)*useW().lethal;if(lw)pv+=P_().w_loPass*useW().hand*L/lw;} // 新LO：LOで勝てる見込み（−1〜1）に応じて見送りを足す
      M.push(new Array(cols.length).fill(pv));rows.push(null);}
  }
  const sol=solveMatrix(M);
  const rowValues=M.map(r=>r.reduce((x,v,j)=>x+v*sol.col[j],0));
  const value=sol.row.reduce((a,pr,i)=>a+pr*rowValues[i],0);
  return {choice:sampleFrom(rows,sol.row),probs:sol.row,rows,value,rowValues,cols};
}
// 防御側の判断：行＝自分の防御札（＋なし）、列＝相手の攻撃札（名前）
function solveDefend(p,o,usable,mode){
  const decider=p.idx;
  const rows=usable.slice();rows.push(null);
  const colNames=new Map();const samples=[];
  const bs=E.G&&E.G.bs;
  const hidden=(cur&&cur.sampleFix&&bs&&bs.stage==='def'&&bs.atk.p.idx===o.idx)?bs.atk.card:null;
  for(let s=0;s<useS().samples;s++){
    const oh=sampleHand(o,hidden);const a=vplayer(o,oh);
    const atks=oh.filter(c=>canAttack(a,c,mode)&&c.dp>0);
    const names=[...new Set(atks.map(c=>c.name))];
    for(const nm of names)if(!colNames.has(nm))colNames.set(nm,colNames.size);
    samples.push({a,atks});
  }
  const cols=[...colNames.keys()];
  if(!cols.length)return {choice:null,probs:null,rows};
  const M=rows.map(()=>new Array(cols.length).fill(0));const cnt=rows.map(()=>new Array(cols.length).fill(0));
  for(const smp of samples){
    const d=vplayer(p,p.hand);
    cols.forEach((nm,j)=>{
      const ac=smp.atks.find(c=>c.name===nm);if(!ac)return;
      rows.forEach((def,i)=>{M[i][j]+=-evalBattle(smp.a,d,ac,def,mode,decider);cnt[i][j]++;});
    });
  }
  for(let i=0;i<rows.length;i++)for(let j=0;j<cols.length;j++){if(cnt[i][j])M[i][j]/=cnt[i][j];else M[i][j]=M[rows.length-1][j]||0;}
  { // 選択：ディフェンスしない（被弾を受ける）。最後の行が「出さない」
    const c=CH('noDefense');const last=rows.length-1;const anyLethal=DT(p)+1>=CONFIG.winDamage;
    const drop=rows.length>1&&(c.m==='never'||(c.m==='cond'&&!(p.charDeck[0].lv<=c.n&&!anyLethal)));
    if(drop){rows.pop();M.pop();}
    else if(c.m==='do'&&c.w)M[last]=M[last].map(v=>v+c.w);else if(c.m==='avoid'&&c.w)M[last]=M[last].map(v=>v-c.w);
  }
  const sol=solveMatrix(M);
  const rowValues=M.map(r=>r.reduce((x,v,j)=>x+v*sol.col[j],0));
  return {choice:sampleFrom(rows,sol.row),probs:sol.row,rows,rowValues,cols};
}


// ---------- ターン層：手札の使いやすさを評価する関数 ----------
function distGP(p,c,extraYo,extraIn){return Math.max(0,c.gp.yo-(yo(p)+extraYo))+Math.max(0,c.gp.in-(inn(p)+extraIn));}
function handUtility(p,hand,extraYo,extraIn,extraNames){
  // extraYo/extraIn: これから置く札によるゲージ増分、extraNames: ゲージに加わる名前
  const W_=useW();let u=0;
  const gaugeNames=new Set(gaugeAll(p).map(x=>x.name));for(const n of extraNames)gaugeNames.add(n);
  const Q0=P_();let chainV=0;
  // v12（2026-11-06）：緑の守り札としての価値。相手の山札＋手札にある緑の枚数（デッキリストは公開情報）から、相手の緑の連撃を無条件で止められる価値を見積もる
  let gDefV=0;if(Q0.hUGreenDef){const o=E.P[1-p.idx];if(o){const og=o.deck.concat(o.hand).filter(x=>x.color==='飛'&&(!x.only||x.only===o.charName)).length;gDefV=Q0.hUGreenDef*Math.min(1,og/2);}}
  let gDefUsed=false;
  if(Q0.hUChainStart||Q0.hUChainStartDeck){const okG=x=>x.color==='飛'&&(!x.only||x.only===p.charName);chainV=hand.some(okG)?Q0.hUChainStart:p.deck.some(okG)?Q0.hUChainStartDeck:0;}
  for(const c of hand){
    const Q=P_();
    if(c.type==='support'){const d=distGP(p,c,extraYo,extraIn);u+=W_.hand*Q.hUSupport/(1+d);continue;}
    if(c.color==='飛'){const have=c.needs.filter(n=>gaugeNames.has(n)).length;u+=W_.hand*(Q.hUGreenBase+Q.hUGreenNeed*have/c.needs.length);if(gDefV&&!gDefUsed&&(!c.only||c.only===p.charName)){u+=W_.hand*gDefV;gDefUsed=true;}continue;}
    if(c.color==='秘'){const d=distGP(p,c,extraYo,extraIn);u+=W_.hand*Q.hUHiden/(1+d);continue;}
    const d=distGP(p,c,extraYo,extraIn);
    const bst=Q.effVal?cardBoost(p,c,extraYo,extraIn):null; // テキストで強化された分（これから置く札でゲージが増える分も含む）
    let v=(cardVal(c)+(bst?bst.at+bst.df:0))/600*W_.hand; // 素の価値（基準600で手札1枚分）
    const isU=c.icons.includes('U')||(c.heavySelf&&hand.filter(x=>x.name===c.name).length>=2); // 2026-11-11：heavySelf は同名がもう1枚あれば重撃札として数える
    if(isU)v+=W_.hand*Q.hUHeavy; // 重撃札はGP無視で使えるので常に価値あり
    if(c.dp===0){v*=Q.hUDp0;v+=W_.hand*Q.hUDp0Add;}
    if(Q.handHeavy&&isU)v+=W_.hand*Q.handHeavy;
    if(chainV&&c.icons.includes('R'))v+=W_.hand*chainV; // 連撃の起点を残す価値
    u+= (isU&&!((AIHGP||W_.hgp)&&!CONFIG.heavy.ignoreGP)) ? v*(Q.hUHeavyFloor+(1-Q.hUHeavyFloor)/(1+d)) : v/(1+d); // AIHGP：重撃にもゲージ条件があるなら、重撃札も届かない分だけ下げる（2026-11-12：重みの差分 W.hgp=true でも同じ。AI対戦の比較用）
  }
  if(P_().hUCover){const o=E.P[1-p.idx];if(o)u+=W_.hand*P_().hUCover*coverage(p,hand,threatList(o));}
  // 山札にある緑の前提札が揃う価値（将来の連撃）
  for(const c of p.deck)if(c.color==='飛'&&(!c.only||c.only===p.charName)){const have=c.needs.filter(n=>gaugeNames.has(n)).length;u+=W_.hand*P_().hUDeckGreen*have;}
  if(Q0.gTarget&&Q0.gTarget!=='none'&&Q0.w_gTarget)u+=W_.hand*Q0.w_gTarget*gaugeTargetVal(p,yo(p)+extraYo,inn(p)+extraIn,Q0.gTarget); // ゲージ目標
  return u;
}
function supportValue(p,o,c){ // 新LO：c_loEval='do' の時、サポートによる山札・ダメージの変化をLO予測で足す（使えない時の −1 はそのまま）
  if(!loOn())return supportValueBase(p,o,c);const n=c.name;
  const v=(n.startsWith('緑の巻物')&&profOf(p).drawDeckAware)?(scrollN(p)*useW().hand-useW().hand*P_().supGreenOff):supportValueBase(p,o,c); // 山札を意識した緑の評価は、山札の項をLO予測に任せる
  if(n.startsWith('病院の待合室')){ // バトルのない1巡で時間を稼ぐ。LOで勝てる見込みの時だけ使う（見込みの半分を守れる価値とみなす近似）。元の「ダメージ3以上・手札3以下」の条件は使わない
    const lw=(P_().w_loEval||0)*useW().lethal;const L=lw?loValue(loSnap(p))/lw:0;if(L<=0)return -1;
    return useW().dmg*P_().supHospital+lw*L*0.5-useW().hand+loSelfDelta(p,0,0,-1);}
  if(v===-1)return v;
  if(n.startsWith('緑の巻物'))return v+loSelfDelta(p,-Math.min(scrollN(p),p.deck.length),0);
  if(n.startsWith('赤の巻物')){const d0=p.deck.length,td=loTopDraw(p,1,d0);return v+loSelfDelta(p,-(td+loDrawN(d0-td,2)),1,-loTopOppDraw(p,1,o.deck.length));} // 被弾（登場時の処理）→2ドローの順（engine と同じ）
  if(n.startsWith('牛乳')){ // ダメージ−1。戻るキャラ（ダメージエリアの最高Lv）の「登場時」の必須ドローも数える
    const ch=p.damage.filter(x=>x.type==='char').sort((a,b)=>b.lv-a.lv)[0];const f=ch?loFx(ch):{};let dd=0;if(f.topDrawN){const d=p.deck.length;dd=Math.min(f.topDrawN,d)-(f.topBackN||0);}const m2=E.CARDS['牛乳']&&E.CARDS['牛乳'].milk2;return v+loSelfDelta(p,-dd-(m2?1:0),m2?0:-1,-Math.min(o.deck.length,f.topOppDrawN||0));} // 2026-11-14 Claude：牛乳の書き換え（milk2）では山札の上1枚がダメージエリアへ＝山札−1・ダメージエリアは変わらない
  if(n.startsWith('海に行こう'))return v+loSelfDelta(p,Math.min(4,Math.max(p.gYo.length,p.gIn.length)),0,Math.min(4,Math.max(o.gYo.length,o.gIn.length)));
  return v;}
// 2026-11-06：緑の巻物で引ける枚数（UVS_SCROLL=1 の時はダメージ2枚ごとに1枚）
function scrollN(p){const c=E.CARDS['緑の巻物'];return c&&c.scrollMode===1?Math.floor(p.damage.length/2):p.damage.length;}
function supportValueBase(p,o,c){
  const W_=useW();const n=c.name;
  if(profOf(p).drawDeckAware&&n.startsWith('緑の巻物'))return counterDrawValue(p,scrollN(p));
  const Q=P_();
  if(n.startsWith('緑の巻物'))return scrollN(p)*W_.hand-W_.hand*Q.supGreenOff;
  if(n.startsWith('赤の巻物'))return (p.charDeck.length>=2&&p.damage.length<=2)?2*W_.hand-dmgValue(p,1)*Q.supRedDmg:-1;
  if(n.startsWith('牛乳'))return p.damage.some(x=>x.type==='char')?dmgValue(p,1)*Q.supMilkDmg-W_.hand*Q.supMilkHand-(c.milk2&&p.deck.length?deckValue(p):0):-1; // 2026-11-14 Claude：milk2 は山札1枚の値も払う
  if(n.startsWith('朝食のパン'))return p.hand.some(x=>canAttack(p,x,null)&&x.dp>0)?W_.dmg*Q.supBread:-1;
  if(n.startsWith('秘薬')){ // 捨て札の1枚を陰ゲージへ（秘薬自身も陰ゲージへ）。使った後の手札の使いやすさの増分
    const cs=p.discard.filter(x=>x.type==='battle'&&x.color!=='飛'&&x.color!=='秘');if(!cs.length)return -1;
    const before=handUtility(p,p.hand,0,0,[]);const rest=p.hand.filter(x=>x!==c);let best=-Infinity;
    for(const x of cs){const v=Object.create(p);v.gIn=p.gIn.concat([x,c]);best=Math.max(best,handUtility(v,rest,0,0,[]));}return best-before;}
  if(n.startsWith('海に行こう')){ // 相手のゲージを最大4枚減らす価値 − 自分のゲージを4枚戻す損（海自身は陽ゲージへ）
    const oMax=Math.max(o.gYo.length,o.gIn.length);if(!oMax)return -1;const oLoss=W_.gaugeNeed*Math.min(4,oMax);
    const before=handUtility(p,p.hand,0,0,[]);const rest=p.hand.filter(x=>x!==c);
    let after=-Infinity;for(const yoSide of [true,false]){const arr=yoSide?p.gYo:p.gIn;if(!arr.length&&(yoSide?p.gIn.length:p.gYo.length))continue;const keep=[...arr].sort((a,b)=>cardVal(b)-cardVal(a)).slice(0,Math.max(0,arr.length-4));
      const v=Object.create(p);v.gYo=(yoSide?keep:p.gYo).concat([c]);v.gIn=yoSide?p.gIn:keep;after=Math.max(after,handUtility(v,rest,0,0,[]));}
    return oLoss+after-before;}
  if(n.startsWith('じっちゃんの太巻き'))return p.hand.some(x=>x!==c&&canAttack(p,x,null)&&x.dp>0)?W_.hand*0.6:-1; // このターンのアタック勝利で1ドロー
  if(n.startsWith('インテリメガネ')){ // ①ゲージ加速（使うとターン終了時に陰ゲージへ）②このターンのバトルカードのテキストを無効にした時のアタックの勝ち目の差。両方の和
    const before=handUtility(p,p.hand,0,0,[]);const rest=p.hand.filter(x=>x!==c);const accel=handUtility(p,rest,0,1,[c.name])-before;
    const usable=rest.filter(x=>canAttack(p,x,null));let battle=0;
    if(usable.length&&!E.G.noBattle){const save=E.G.noTextTurn;const vp=vplayer(p,rest);
      const a=solveAttack(vp,o,usable,null);E.G.noTextTurn=true;const b=solveAttack(vp,o,usable,null);E.G.noTextTurn=save;
      if(a&&b&&a.value!=null&&b.value!=null)battle=b.value-a.value;}
    return accel+battle;}
  if(n.startsWith('病院の待合室'))return (p.damage.length>=3&&p.hand.length<=3)?W_.dmg*Q.supHospital-W_.hand:-1;
  return 0;
}
// 入れ替え候補: 手札から外しても手札効用がほとんど落ちない札（死に札）を、落ち幅の小さい順に返す
function swapCandidates(p,hand,maxN,required){
  const W_=useW();const base=handUtility(p,hand,0,0,[]);
  const scored=hand.map(c=>({c,loss:base-handUtility(p,hand.filter(x=>x!==c),0,0,[])})).sort((a,b)=>a.loss-b.loss);
  // 閾値: 手札1枚の価値の35%未満しか貢献していない札だけを戻す（必須指名なら最小損失の1枚）
  let th=W_.hand*(cur&&cur.swapTh!=null?cur.swapTh:P_().swapTh);
  const cw=CH('swap'); // 選択：入れ替え（任意の時）
  if(!required){if(cw.m==='never')return [];if(cw.m==='do')th=W_.hand*(2+cw.w);else if(cw.m==='avoid')th=th*0.5;}
  let out=scored.filter(x=>x.loss<th).slice(0,maxN).map(x=>x.c);
  if(!out.length&&required)out=scored.slice(0,Math.min(maxN,1)).map(x=>x.c);
  return out;
}
const TurnLayer={
  async prepAction(p,opts,ctx){
    enter(this,p);const o=E.P[1-p.idx];
    const has=v=>opts.some(x=>x.value===v);
    // 1) サポート
    if(has('support')){
      let best=null,bv=0;for(const c of ctx.sups){let v=supportValue(p,o,c);
        const k=c.name.startsWith('秘薬')?'sup_hiyaku':c.name.startsWith('海に行こう')?'sup_umi':c.name.startsWith('じっちゃん')?'sup_futomaki':c.name.startsWith('インテリメガネ')?'sup_megane':c.name.startsWith('緑の巻物')?'sup_green':c.name.startsWith('牛乳')?'sup_milk':c.name.startsWith('赤の巻物')?'sup_red':c.name.startsWith('朝食のパン')?'sup_bread':c.name.startsWith('病院')?'sup_hospital':null;
        if(k){const ch=CH(k);if(ch.m==='never')continue;if(ch.m==='cond'&&ch.n!=null&&p.damage.length<ch.n)continue; // 条件付き＋n：ダメージn以上の時だけ
         if(ch.m==='avoid')v-=ch.w*useW().hand;else if(ch.m==='do')v=Math.max(v,1)+ch.w*useW().hand;} // 選択：サポートごと
        if(v>bv){bv=v;best=c;}}
      if(best)return{type:'support',card:best};
    }
    // 2) ゲージ置き：置いた後の手札の使いやすさで選ぶ
    const cg=CH('gauge');
    if(has('gauge')&&cg.m!=='never'){ // 選択：毎ターンのゲージ置き
      const base=handUtility(p,p.hand,0,0,[]);
      let best=null,bg=null,bv=cg.m==='do'?-Infinity:cg.m==='avoid'?cg.w*useW().hand:0;
      const gG=CH('guardGauge');const nGuard=p.hand.filter(isGuard).length;
      for(const c of ctx.gaugeable){
        if(isGuard(c)&&(gG.m==='never'||(gG.m==='cond'&&nGuard<gG.n)))continue; // 選択：防御札をゲージに置く
        const rest=p.hand.filter(x=>x!==c);
        const gs=c.color==='陽'?['yo']:c.color==='陰'?['in']:['yo','in'];
        for(const g of gs){
          let v=handUtility(p,rest,g==='yo'?1:0,g==='in'?1:0,[c.name])-base;   // 置いた札は手札から消えるのでその損も含む
          if(isGuard(c)){if(gG.m==='avoid')v-=gG.w*useW().hand;else if(gG.m==='do')v+=gG.w*useW().hand;}
          if(v>bv){bv=v;best=c;bg=g;}
        }
      }
      if(best)return{type:'gauge',card:best,gauge:bg};
    }
    const cs=CH('standby');
    if(has('lv5')&&cs.m!=='never'&&!(cs.m==='avoid'&&p.hand.length<cs.n)){ // 選択：Lv5のスタンバイ能力
      if(cs.m==='do')return{type:'lv5'};
      const sb=p.charDeck[0].standby;const lbl=(sb&&sb.label)||'';
      if(/入れ替え/.test(lbl)){const m=+(lbl.match(/最大(\d)枚/)||[])[1]||1;if(swapCandidates(p,p.hand,m,false).length)return{type:'lv5'};}
      else if(p.hand.length>=5&&p.hand.some(c=>c.type==='battle'&&!E.baseUsable(p,c)&&distGP(p,c,0,0)>=3))return{type:'lv5'};
    }
    return{type:'go'};
  },
  async pickCards(p,cards,n,title,allowLess){
    if(/^Lv3の効果：捨てる/.test(title)){ // 飛鳥v4: 手札効用の落ちが最小の札。緑は追加の1ドロー分だけ損失を軽く見る
      enter(this,p);const W_=useW();const base=handUtility(p,cards,0,0,[]);
      const o=E.P[1-p.idx];const greens=cards.filter(x=>x.type==='battle'&&x.color==='飛').length;
      // 手札効用はサポートと緑の価値を含まないので、別に足す（サポート＝使ったときの価値、緑＝連撃の決め手。2枚目以降は軽く）
      const extra=c=>c.type==='support'?Math.max(supportValue(p,o,c),W_.hand):(c.type==='battle'&&c.color==='飛')?(greens>=2?W_.hand*0.5:W_.hand*2):0;
      const bonus=c=>(c.type==='battle'&&c.color==='飛'&&/緑なら/.test(title))?W_.hand:0;
      const sc=cards.map(c=>({c,loss:base-handUtility(p,cards.filter(x=>x!==c),0,0,[])+extra(c)-bonus(c)})).sort((a,b)=>a.loss-b.loss);
      if(allowLess){ // 任意: 引く枚数の価値（1枚=手札価値の6割）から、捨てる札の損失と山札の消費を引いて正なら捨てる
        const best=sc[0];if(!best)return[];const nd=+((title.match(/捨てたら(\d)枚/)||[])[1]||1);const draws=bonus(best.c)>0?2:nd; /* 引く枚数はタイトルから（飛鳥・雲雀は1、葛城Lv3試験は2） */const left=p.deck.length;
        // 新LO：山札の消費はLO予測の変化で数える
        // 山札の消費：LOが近いほどLO予測で数える
        const full=draws*(W_.deck+(left-draws<=10?200:0));const deckCost=loOn()?(full*(1-loNear(p))-loSelfDelta(p,-Math.min(draws,left),0)):full;const gain=draws*W_.hand*P_().lv3DrawVal-(best.loss+bonus(best.c))-deckCost;
        const c3=CH('lv3Discard');if(c3.m==='never')return [];if(c3.m==='do')return [best.c]; // 選択：飛鳥Lv3の捨てて引く
        return gain>(c3.m==='avoid'?c3.w*W_.hand:0)?[best.c]:[];}
      return sc.slice(0,n).map(x=>x.c);}
    enter(this,p);
    if(title.startsWith('手札上限')){ /* 2026-11-09 試験：手札上限の捨て札。手札効用の落ちが最小の札を1枚ずつ貪欲に捨てる（サポートは使ったときの価値を足す） */
      const W_=useW();const o=E.P[1-p.idx];let h=cards.slice();const out=[];
      for(let t=0;t<n;t++){const base=handUtility(p,h,0,0,[]);let bc=null,bl=Infinity;for(const c of h){const l=base-handUtility(p,h.filter(x=>x!==c),0,0,[])+(c.type==='support'?Math.max(supportValue(p,o,c),W_.hand):0);if(l<bl){bl=l;bc=c;}}out.push(bc);h=h.filter(x=>x!==bc);}
      return out;}
    if(title.startsWith('秘薬')){ // 陰ゲージに置いた後の手札の使いやすさが最も高い札
      let best=null,bv=-Infinity;for(const c of cards){const v=Object.create(p);v.gIn=p.gIn.concat([c]);const u=handUtility(v,p.hand,0,0,[]);if(u>bv){bv=u;best=c;}}return best?[best]:[];}
    if(title.startsWith('海に行こう!')){ // 戻した後の手札の使いやすさが最も高くなるように、1枚ずつ貪欲に選ぶ（ゲージ選択は、そのゲージから4枚戻した結果で比べる）
      const after=(yoArr,inArr)=>{const v=Object.create(p);v.gYo=yoArr;v.gIn=inArr;return handUtility(v,p.hand,0,0,[]);};
      const greedy=(isYo,k)=>{let y=p.gYo.slice(),i=p.gIn.slice();const out=[];for(let t=0;t<k;t++){const arr=isYo?y:i;let bc=null,bu=-Infinity;for(const c of arr){const y2=isYo?y.filter(x=>x!==c):y,i2=isYo?i:i.filter(x=>x!==c);const u=after(y2,i2);if(u>bu){bu=u;bc=c;}}if(!bc)break;out.push(bc);if(isYo)y=y.filter(x=>x!==bc);else i=i.filter(x=>x!==bc);}return {out,u:after(y,i)};};
      if(n===1&&cards.length===p.gYo.length+p.gIn.length){const a=greedy(true,Math.min(4,p.gYo.length)),b=greedy(false,Math.min(4,p.gIn.length));return [a.u>=b.u?p.gYo[0]:p.gIn[0]];}
      const isYo=cards.every(c=>p.gYo.includes(c));return greedy(isYo,n).out;}
    if(title.startsWith('本能のままに')){ // ゲージから1枚捨てる：捨てた後の手札の使いやすさが最も高い札
      let best=null,bv=-Infinity;for(const c of cards){const v=Object.create(p);v.gYo=p.gYo.filter(x=>x!==c);v.gIn=p.gIn.filter(x=>x!==c);const u=handUtility(v,p.hand,0,0,[]);if(u>bv){bv=u;best=c;}}
      return best?[best]:[];}
    if(loOn()&&/捨て札を山札の下へ戻す/.test(title)&&allowLess){ // 新LO：雲雀Lv5。山札が1枚増えることがLOで有利な時だけ戻す（戻す札は素の価値が最も高い札）
      if(loSelfDelta(p,1,0)>0)return [[...cards].sort((a,b)=>cardVal(b)-cardVal(a))[0]];return [];}
    if(title.startsWith('入れ替え')||title.startsWith('山札の下へ'))return swapCandidates(p,cards,n,!allowLess);
    if(title.startsWith('捨てるカード'))return swapCandidates(p,cards,n,!allowLess);
    return pickCardsFallback(p,cards,n,title,allowLess);
  },
  async chooseGauge(p,card){
    enter(this,p);const rest=p.hand.filter(x=>x!==card);
    const a=handUtility(p,rest,1,0,[card.name]),b=handUtility(p,rest,0,1,[card.name]);
    return a>=b?'yo':'in';
  },
  async chain(p,avail){
    enter(this,p);const o=E.P[1-p.idx];
    const usable=p.hand.filter(c=>canAttack(p,c,'R')&&c.dp>0);
    if(!usable.length)return null;
    const r=solveAttack(p,o,usable,'R');
    const bs=E.G.bs;const card=bs.atk.card;
    const keep=(card.color==='飛'||card.color==='秘')?0:gaugeValue(p,card);   // 宣言しない場合の価値（ゲージへ）
    if(this.trace)this.trace.push({kind:'chain',turn:E.G.turn,p:p.idx,value:Math.round(r.value),keep});
    const cc=CH('chain');if(cc.m==='never')return null;if(cc.m==='do')return 'R'; // 選択：連撃の宣言
    return r.value>keep+(cc.m==='avoid'?cc.w*useW().hand:0)?'R':null;
  },
};

// アタックの候補。選択：防御札でアタック（条件付き＝ほかに出せる札がない時だけ）
// ---------- 重撃の先読み（案B） ----------
// 使う場面（選択：c_heavySolve）。する＝常に、条件付き＝どちらかのダメージがn以上、しない傾向＝決着がかかる時だけ
function useHeavySolve(p,o,ctx){const c=CH('heavySolve');if(!c.m||c.m==='never')return false;if(c.m==='do')return true;
  const dmgTo=ctx.isAtk?o:p;const lethal=DT(dmgTo)+ctx.dp>=CONFIG.winDamage;
  if(c.m==='avoid')return lethal;return lethal||Math.max(p.damage.length,o.damage.length)>=(c.n||0);}
// 候補（出さない＋各札）ごとに、相手の手札を推定して残りの出し合いを経験則でロールアウトし、自分から見た価値の平均で選ぶ
function solveHeavy(p,o,elig,ctx,bs,hp0){const W_=useW();const isAtk=ctx.isAtk;const meIdx=isAtk?0:1;
  const cands=[null,...elig];const val=new Array(cands.length).fill(0);const S_=useS().samples;
  const hpMe=Object.assign({},hp0||useHP(),{profile:profOf(p)}),hpOp=Object.assign({},hp0||useHP(),{profile:profOf(o)});
  const blocked=(f,i)=>{if(f.noHeavyBoth)return true;if(i===1&&f.noOppHeavy)return true;if(i===0&&f.noAtkHeavy)return true;return false};
  const hctx={at:0,df:0,dp:0,isAtk:true};
  for(let s=0;s<S_;s++){const oh=sampleHand(o);
    for(let k=0;k<cands.length;k++){
      const me=vplayer(p,p.hand.slice()),op=vplayer(o,oh.slice());const pa=isAtk?me:op,pd=isAtk?op:me;
      const vb=Object.assign({},bs,{atk:Object.assign({},bs.atk,{p:pa,heavy:bs.atk.heavy.slice()}),def:Object.assign({},bs.def,{p:pd,heavy:bs.def.heavy.slice()}),lite:true});
      let added=[0,0];let count=vb.atk.heavy.length+vb.def.heavy.length;
      const c0=cands[k];if(c0){me.hand=me.hand.filter(x=>x!==c0);(isAtk?vb.atk:vb.def).heavy.push(c0);added[meIdx]++;count++;}
      computeTotals(vb);
      let who=1-meIdx,passes=c0?0:1;
      while(passes<2&&count<CONFIG.heavy.maxCards){const side=who===0?vb.atk:vb.def;const pl=side.p;const opp=who===0?vb.def.p:vb.atk.p;
        const losing=who===0?vb.at<vb.df:vb.df<=vb.at;
        let el=(!losing||vb.dp<=0||blocked(vb.flags,who))?[]:pl.hand.filter(c=>heavyOK(pl,c,who===0,side.card));
        if(el.length&&E.CONFIG.aiNoHopelessHeavy&&E.heavyHopeless(vb,who,el))el=[]; // 読みの中も実際と同じく、届かない重撃はしない
        let add=null;if(el.length){hctx.at=vb.at;hctx.df=vb.df;hctx.dp=vb.dp;hctx.isAtk=who===0;hctx.main=side.card;add=heavyPolicy(pl,opp,el,hctx,side.heavy.length,who===meIdx?hpMe:hpOp);}
        if(add){pl.hand=pl.hand.filter(c=>c!==add);side.heavy.push(add);added[who]++;count++;passes=0;computeTotals(vb);}else passes++;
        who=1-who;}
      const success=CONFIG.tieWinner==='attacker'?vb.at>=vb.df:vb.at>vb.df;
      let v=(added[1-meIdx]-added[meIdx])*W_.hand;
      if(success){const dv=dmgValue(isAtk?o:p,vb.dp);v+=isAtk?dv:-dv;}
      else{const gv=guardHitValue(vb.def.p,vb.atk.card,vb.def.card);v+=isAtk?gv:-gv;} // クナイ投擲の失敗時の確定ダメージ
      if(loOn()){const ld=loBattleDelta(vb.atk.p,vb.def.p,vb.atk.card,vb.def.card,success,vb.dp,true);v+=isAtk?ld:-ld;}
      val[k]+=v;}}
  let bi=0;for(let k=1;k<cands.length;k++)if(val[k]>val[bi])bi=k;
  return cands[bi];}

function attackList(p,usable,mode){
  const c=CH('guardAttack');
  const cand=usable.filter(x=>x.dp>0&&!(x.tech==='防御'));
  let list=cand.length?cand:(!mode&&yo(p)+inn(p)<4?usable:[]);
  if(c.m==='never')list=list.filter(x=>!isGuard(x));
  else if(c.m==='avoid'){const ng=list.filter(x=>!isGuard(x));if(ng.length)list=ng;}
  else if(c.m==='do'&&!mode)list=[...new Set(list.concat(usable.filter(isGuard)))];
  return list;
}
// 2026-11-11 Claude：AIの版。UVS_AIV=2＝ユーザーの決定（1ダメージ＝手札1枚分、溢れたダメージは数えない、Lvが上がって手札が増える分を数える）。未指定は従来（版1）
const AIV2={dmg:220,noOverkill:true,lvHand:true};
function makeSolver(params){
  if(params&&params.turnLayer===false)throw Error('turnLayer:false（経験則AIのターン層を使う）は廃止しました');
  const inst=Object.assign({},SolverProto,TurnLayer);
  inst.W=Object.assign({},W,(typeof process!=='undefined'&&process.env&&process.env.UVS_AIV==='2')?AIV2:{},params&&params.W||{});
  inst.S=Object.assign({},S,params&&params.S||{});
  inst.hp=Object.assign({minHand:2,budgetExtra:1},params&&params.hp||{});
  inst.chainMargin=(params&&params.chainMargin)??400;
  inst.sampleFix=!(params&&params.sampleFix===false); // 既定で有効（アプリと同じ）。旧方式で測るときだけ {sampleFix:false}
  inst.profiles=(params&&params.profiles)||null; // {デッキ名: プロファイル} 実験用の上書き
  inst.trace=null;
  return inst;
}
let cur=null; // 現在判断中のソルバー（評価重みの参照用）
function useW(){return cur?cur.W:W;}
function useS(){return cur?cur.S:S;}
function useHP(){return cur?cur.hp:{minHand:2,budgetExtra:1};}
const SolverProto={
  name:'solver',
  async heavy(p,elig,ctx){enter(this,p);const bs=E.G.bs;const side=ctx.isAtk?bs.atk:bs.def;const o=E.P[1-p.idx];
    if(useHeavySolve(p,o,ctx))return solveHeavy(p,o,elig,ctx,bs,this.hp);
    return heavyPolicy(p,o,elig,ctx,side.heavy.length,Object.assign({},this.hp,{profile:profOf(p)}));},
  async attack(p,usable,mode){
    enter(this,p);
    const o=E.P[1-p.idx];
    const list=attackList(p,usable,mode);
    if(!list.length)return null;
    const r=solveAttack(p,o,list,mode);
    if(this.trace)this.trace.push({kind:'atk',turn:E.G.turn,p:p.idx,rows:r.rows.map(c=>c?c.name:'攻撃しない'),probs:r.probs.map(x=>+x.toFixed(2)),value:Math.round(r.value)});
    return r.choice;
  },
  async defend(p,usable,info){
    enter(this,p);
    const o=info.attacker;
    if(CH('guardDefend').m==='never'&&DT(p)+1<CONFIG.winDamage){const u=usable.filter(c=>!isGuard(c));usable=u;if(!usable.length)return null;} // 選択：防御札でディフェンスしない（決着がかかる時は例外）
    const r=solveDefend(p,o,usable,info.mode||null);
    if(this.trace&&r.probs)this.trace.push({kind:'def',turn:E.G.turn,p:p.idx,rows:r.rows.map(c=>c?c.name:'出さない'),probs:r.probs.map(x=>+x.toFixed(2))});
    return r.choice;
  },
};
/* 判断の評価（比較ツール用）: 局面と選択肢を受け取り、選択肢ごとの価値を返す
   kind: 'solved' = 利得表から算出（単位は評価点、1ダメージ=1000）
         'util'   = 手札効用の差分（ゲージ置き・閃の行き先・サポート）
         'heur'   = 経験則（重撃・カード選択）。推奨だけ返し価値は出さない */
async function assess(method,p,a,ctl){
  cur=ctl||Solver;curP=profOf(p);const o=E.P[1-p.idx];const nm=c=>c?c.name:'（なし）';
  if(method==='attack'){const [usable,mode]=a;const list=attackList(p,usable,mode);
    if(!list.length)return{kind:'solved',options:[{key:'-',label:'攻撃しない',v:0}]};
    const r=solveAttack(p,o,list,mode);return{kind:'solved',options:r.rows.map((c,i)=>({key:c?String(c.uid):'-',label:nm(c)+(c?'':''),v:r.rowValues[i],pr:r.probs[i]}))};}
  if(method==='defend'){const [usable,info]=a;const r=solveDefend(p,info.attacker,usable,info.mode||null);
    if(!r.probs)return{kind:'solved',options:r.rows.map(c=>({key:c?String(c.uid):'-',label:c?nm(c):'出さない',v:0}))};
    return{kind:'solved',options:r.rows.map((c,i)=>({key:c?String(c.uid):'-',label:c?nm(c):'出さない',v:r.rowValues[i],pr:r.probs[i]}))};}
  if(method==='chain'){const usable=p.hand.filter(c=>canAttack(p,c,'R')&&c.dp>0);const bs=E.G.bs;const card=bs.atk.card;const keep=(card.color==='飛'||card.color==='秘')?0:gaugeValue(p,card);
    if(!usable.length)return{kind:'solved',options:[{key:'-',label:'宣言しない',v:keep}]};
    const r=solveAttack(p,o,usable,'R');return{kind:'solved',options:[{key:'R',label:'連撃を宣言',v:r.value},{key:'-',label:'宣言しない（ゲージへ）',v:keep}]};}
  if(method==='prepAction'){const [opts,ctx]=a;const has=v=>opts.some(x=>x.value===v);const out=[{key:'b',label:'バトルへ／終了',v:0}];
    if(has('support'))for(const c of ctx.sups)out.push({key:'s'+c.uid,label:'サポート:'+c.name,v:supportValue(p,o,c)});
    if(has('gauge')){const base=handUtility(p,p.hand,0,0,[]);for(const c of ctx.gaugeable){const rest=p.hand.filter(x=>x!==c);const gs=c.color==='陽'?['yo']:c.color==='陰'?['in']:['yo','in'];for(const g of gs)out.push({key:`g${c.uid}${g==='yo'?'y':'i'}`,label:`置く:${c.name}→${g==='yo'?'陽':'陰'}`,v:handUtility(p,rest,g==='yo'?1:0,g==='in'?1:0,[c.name])-base});}}
    if(has('lv5')){const r=await TurnLayer.prepAction.call(cur,p,opts.filter(x=>x.value==='lv5'||x.value==='go'),ctx);out.push({key:'l',label:'スタンバイ能力',v:r.type==='lv5'?1:-1,heur:true});}
    return{kind:'util',options:out};}
  if(method==='chooseGauge'){const [card]=a;const rest=p.hand.filter(x=>x!==card);return{kind:'util',options:[{key:'y',label:'陽',v:handUtility(p,rest,1,0,[card.name])},{key:'i',label:'陰',v:handUtility(p,rest,0,1,[card.name])}]};}
  if(method==='heavy'){const [elig,ctx]=a;const bs=E.G.bs;const side=ctx.isAtk?bs.atk:bs.def;const c=heavyPolicy(p,o,elig,ctx,side.heavy.length,useHP());return{kind:'heur',options:[{key:c?String(c.uid):'-',label:c?nm(c):'パス',v:0,rec:true}]};}
  if(method==='pickCards'){const [cards,n,title,allowLess]=a;const r=await TurnLayer.pickCards.call(cur,p,cards,n,title,allowLess);return{kind:'heur',options:[{key:r.length?r.map(c=>c.uid).join('.'):'-',label:r.length?r.map(nm).join('+'):'（なし）',v:0,rec:true}]};}
  return{kind:'heur',options:[]};
}
const Solver=makeSolver();Solver.assess=assess;
// 2026-11-05：経験則AIの雲雀を汎用AIに任せる「橋渡し」（routeHeuristicToSolver）は、ユーザーの判断で削除。solver.js は経験則AIを一切書き換えない
Solver.makeSolver=makeSolver;Solver.evalBattle=evalBattle;
// 2026-11-07：デッキごとのゲージ条件の保存（GP_REQ）を消す。同じデッキ名で中身を差し替える時（デッキ調整のワーカー）に呼ぶ。消さないと最初のデッキの条件を使い続ける
Solver.resetDeckCache=()=>{GP_REQ.clear();};
// 単体テスト用（新LO）。withProfile で判断側のプロファイルを一時的に設定して呼ぶ
Solver.loTest={hiddenPool,guardHitValue,loNear,loValue,loSnap,loFlip,loBattleDelta,loSelfDelta,loFx,loTopDraw,loTopOppDraw,supportValue,supportValueBase,evalBattle,withProfile(prof,fn,inst){const s=curP,c=cur;curP=prof;cur=inst||null;try{return fn();}finally{curP=s;cur=c;}}};Solver.solveMatrix=solveMatrix;Solver.defaults={W,S,AIV2};

if(typeof module!=='undefined'&&module.exports)module.exports=Solver; else root.Solver=Solver;
})(typeof window!=='undefined'?window:globalThis);
