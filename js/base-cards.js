'use strict';
function createBaseCards(engine) {
const {yo, inn, gaugeAll, draw, log, rm, ev, mill, applyDamage, oppDiscard} = engine;
/* ---------- カード定義 ---------- */
const CARDS={};
function B(name,id,color,gy,gi,at,df,tech,icons,o={}){if(/[^RU]/.test(icons))throw new Error(`アイコンはR（連撃）とU（重撃）だけ：${name}「${icons}」`);const ic=[...new Set(icons.split(''))];CARDS[name]=Object.assign({type:'battle',name,id,color,gp:{yo:gy,in:gi},at,df,dp:1,tech,icons:ic},o);}
function S(name,id,color,gy,gi,o){CARDS[name]=Object.assign({type:'support',name,id,color,gp:{yo:gy,in:gi}},o);}
const D1=p=>{draw(p,1);};
// --- 飛鳥デッキのバトルカード ---
B('凪','B001','閃',1,0,200,400,'斬撃','R',{text:'（テキストなし）'}); // v1.8：「凪」の連撃から使用時AT+200 を削除（連撃の追加バトルは緑だけなので発動しなかった）
B('省刃','B006','閃',0,1,300,300,'斬撃','U',{text:'（テキストなし）'});
B('連刃','B009','閃',0,1,300,200,'斬撃','R',{text:'【強化】陽・陰ゲージがともに3枚以上の時、DF+300',mod:c=>yo(c.me)>=3&&inn(c.me)>=3?{df:300}:null});
B('飛塵','B011','閃',1,1,300,300,'斬撃','R',{text:'【閃乱】陽・陰ゲージがともに5枚以上の時、DF+500',mod:c=>yo(c.me)>=5&&inn(c.me)>=5?{df:500}:null});
B('リミットブレイク','B019','閃',3,3,1000,1000,'波動','',{text:'【使用条件】バトル開始時、自分の山札の上から2枚を捨て札にする。【対抗】相手のバトルカードが秘伝忍法の時DF+400。【制限】ディフェンス時、相手はそのバトルで連撃を使用できない',costMill:2,revealCost:true,onReveal:c=>{mill(c.me,2,'リミットブレイク');},mod:c=>c.oppCard&&c.oppCard.color==='秘'?{df:400}:null,flags:c=>!c.isAtk?{noOppRenzen:true}:null});
B('砂風車','B020','陽',2,0,300,400,'斬撃','R',{text:'【対抗】相手が打撃の時DF+200',mod:c=>c.oppCard&&c.oppCard.tech==='打撃'?{df:200}:null});
B('捌き連刃','B025','陽',3,0,500,400,'斬撃','R',{text:'【対抗】相手が防御の時AT+200。【陽乱】陽ゲージ5枚以上でAT+200',mod:c=>({at:(c.oppCard&&c.oppCard.tech==='防御'?200:0)+(yo(c.me)>=5?200:0)})});
B('旋空砂','B030','陽',5,0,600,400,'斬撃','RU',{only:'飛鳥',text:'飛鳥専用。【強化】このバトル中、自分の重撃1枚につきAT+200',mod:c=>({at:200*c.heavy.length})});
B('冥砂','B035','陰',0,2,400,400,'斬撃','R',{text:'【強化】陰ゲージ3枚以上でDF+200',mod:c=>inn(c.me)>=3?{df:200}:null});
B('怨砂','B040','陰',0,3,500,500,'斬撃','U',{text:'【陰乱】陰ゲージ5枚以上でDF+300',mod:c=>inn(c.me)>=5?{df:300}:null}); // v1.8：「冥砂」の連撃からAT+200 を削除（発動しなかった）
B('攻断円','B041','陰',0,3,700,300,'斬撃','U',{noHeavy:true,text:'【対抗】アタック時、両プレイヤーは重撃を使用できない。【制限】重撃には使用できない',flags:c=>c.isAtk?{noHeavyBoth:true}:null});
B('志昇陣','B045','陰',0,5,1000,200,'斬撃','R',{only:'飛鳥',text:'飛鳥専用。【対抗】相手のバトルカードが陽属性の時DF+400。【陰乱】陰ゲージ7枚以上でDF+500',mod:c=>({df:(c.oppCard&&c.oppCard.color==='陽'?400:0)+(inn(c.me)>=7?500:0)})});
B('右空','B050','飛',0,0,700,0,'斬撃','R',{only:'飛鳥',needs:['凪','飛塵'],text:'飛鳥専用・緑。【使用条件（攻撃時）】忍ゲージに「凪」「飛塵」がある。【吹飛】アタック時、相手はバトルカードのテキストと重撃を使用できない（緑を除く）。【連撃防御】ディフェンスに出した時、相手が緑なら無条件で防御成功',flags:c=>c.isAtk?{noOppText:true,noOppHeavy:true}:null});
B('二刀繚斬','B055','秘',4,4,1400,1200,'召喚','',{dp:2,only:'飛鳥',hiden:true,text:'飛鳥専用・秘伝忍法。【使用条件】陽4/陰4、さらに忍ゲージから閃・陽・陰のカードを1枚ずつ捨て札。【強化】忍ゲージの斬撃カード1枚につきAT+100/DF+100。【巻込】アタックして勝利したとき、相手は手札を1枚捨てる',mod:c=>{const n=gaugeAll(c.me).filter(x=>x.tech==='斬撃').length;return{at:100*n,df:100*n}},onWin:c=>oppDiscard(c,1)});
// --- 柳生デッキのバトルカード ---
B('散り傘','B038','陰',0,2,300,400,'打撃','RU',{text:'【強化】このバトル中、重撃で重ねた「散り傘」1枚につきAT+100',mod:c=>({at:100*c.heavy.filter(x=>x.name==='散り傘').length})});
B('狂い傘','B033','陽',5,0,600,400,'射撃','RU',{only:'柳生',text:'柳生専用。【対抗】相手のバトルカードが陰属性の時DF+400。【手札強化】アタックして勝利したとき、1ドロー',mod:c=>c.oppCard&&c.oppCard.color==='陰'?{df:400}:null,onWin:c=>{draw(c.me,1);log(`${c.me.name}：狂い傘で1ドロー`)}});
B('踊り傘','B023','陽',2,0,200,200,'射撃','RU',{text:'【手札強化】アタックして勝利したとき、1ドロー',onWin:c=>{draw(c.me,1);log(`${c.me.name}：踊り傘で1ドロー`)}});
B('残月','B043','陰',0,3,600,400,'斬撃','U',{text:'【強化】このバトル中、自分の重撃1枚につきDF+100。【陰乱】陰ゲージ5枚以上でDF+300',mod:c=>({df:100*c.heavy.length+(inn(c.me)>=5?300:0)})});
B('狭朱','B026','陽',3,0,400,300,'斬撃','RU',{text:'【対抗】ディフェンス時、相手は重撃を使用できない',flags:c=>!c.isAtk?{noOppHeavy:true}:null});
B('天刃','B004','閃',1,0,300,300,'斬撃','U',{text:'（テキストなし）'});
B('零雹','B014','閃',1,1,300,300,'波動','R',{text:'【巻込】ディフェンスして勝利したとき、相手が使用したバトルカードを捨て札にする。【閃乱】陽・陰ゲージがともに5枚以上でDF+500',mod:c=>yo(c.me)>=5&&inn(c.me)>=5?{df:500}:null,onDefWin:c=>{c.bs.oppCardToDiscard=true;log(`零雹：相手のバトルカードは捨て札になる`)}});
B('諸行の音','B053','飛',0,0,700,0,'斬撃','R',{only:'柳生',needs:['連刃','零雹'],text:'柳生専用・緑。【使用条件（攻撃時）】忍ゲージに「連刃」「零雹」がある。【吹飛】アタック時、相手はバトルカードのテキストと重撃を使用できない（緑を除く）。【連撃防御】ディフェンスに出した時、相手が緑なら無条件で防御成功',flags:c=>c.isAtk?{noOppText:true,noOppHeavy:true}:null});
B('開華','B028','陽',3,0,400,300,'斬撃','RU',{text:'【強化】このバトル中、重撃で重ねた「開華」1枚につきAT+200。【陽乱】陽ゲージ5枚以上でAT+200',mod:c=>({at:200*c.heavy.filter(x=>x.name==='開華').length+(yo(c.me)>=5?200:0)})});
B('返し雨','B048','陰',0,5,700,300,'斬撃','RU',{only:'柳生',text:'柳生専用。【強化】このバトル中、重撃で重ねた射撃カード1枚につきAT+200。【手札強化】アタックして勝利したとき、1ドロー',mod:c=>({at:200*c.heavy.filter(x=>x.tech==='射撃').length}),onWin:c=>{draw(c.me,1);log(`${c.me.name}：返し雨で1ドロー`)}});
B('くぐつダミー','B017','閃',1,1,0,500,'防御','',{dp:0,text:'【対抗】相手が斬撃または打撃の時DF+200。【対抗】相手のバトルカードのDPが2以上の時、そのDP−1',mod:c=>c.oppCard&&['斬撃','打撃'].includes(c.oppCard.tech)?{df:200}:null,dpMod:c=>(!c.isAtk&&c.oppCard&&c.oppCard.dp>=2)?-1:0});
B('薙ぎ払う足','B058','秘',4,4,1300,1300,'召喚','',{dp:2,only:'柳生',hiden:true,text:'柳生専用・秘伝忍法。【使用条件】陽4/陰4、さらに忍ゲージから閃・陽・陰のカードを1枚ずつ捨て札。【強化】手札が5枚以上の時AT+500/DF+500。【巻込】アタックして勝利したとき、相手は手札を1枚捨てる',mod:c=>c.me.hand.length>=5?{at:500,df:500}:null,onWin:c=>oppDiscard(c,1)});
// --- サポート ---
S('緑の巻物','S001','閃',1,1,{scrollMode:1,text:'【使用型】自分のダメージエリアの枚数2枚ごとに1枚ドロー。効果の適用後、すぐに陰ゲージへ',use:async c=>{const n=Math.floor(c.me.damage.length/2);draw(c.me,n);log(`${c.me.name}：緑の巻物で${n}ドロー`)},dest:'in',expire:'now'});
S('赤の巻物','S002','閃',2,2,{text:'【使用型】自分のキャラ1枚をダメージエリアへ送り、2ドロー。効果の適用後すぐに陽か陰のゲージへ（選べる）',canUse:p=>p.charDeck.length>=2,use:async c=>{await applyDamage(c.me,1,'赤の巻物');draw(c.me,2);log(`${c.me.name}：赤の巻物で2ドロー`)},dest:'choose',expire:'now'});
S('牛乳','S003','陽',3,3,{text:'【使用型】ダメージエリアにある最もレベルの高いキャラカード1枚をキャラエリアの一番上に戻す。すぐに陽ゲージへ',canUse:p=>p.damage.some(x=>x.type==='char'),use:async c=>{const cs=c.me.damage.filter(x=>x.type==='char').sort((a,b)=>b.lv-a.lv);const ch=cs[0];c.me.damage.splice(c.me.damage.indexOf(ch),1);const prevTop=c.me.charDeck[0];c.me.charDeck.unshift(ch);ev('V',c.me.idx,{direction:'down',from:{uid:prevTop?prevTop.uid:null,lv:prevTop?prevTop.lv:null},to:{uid:ch.uid,lv:ch.lv,at:ch.at,df:ch.df},moved:ch.uid},'public');ev('P',c.me.idx,{before:c.me.damage.length+1,after:c.me.damage.length,uids:[ch.uid],heal:true},'public');log(`${c.me.name}：牛乳で${ch.name}Lv${ch.lv}が戻った（ダメージ${c.me.damage.length}）`);if(ch.onTop)await ch.onTop(c.me);},dest:'yo',expire:'now'});
S('朝食のパン','S006','陽',3,3,{text:'【効力持続】このターン、自分のキャラのAT+300。ターン終了時に陽ゲージへ',use:async c=>{c.me.turnMod.at+=300;log(`${c.me.name}：朝食のパン（このターンAT+300）`)},dest:'yo',expire:'endTurn'});
S('病院の待合室にて','S008','陰',1,1,{text:'【行動制限】次の自分のターン開始時まで、両プレイヤーはバトルを行えない。次の自分のターン開始時、相手は1ドローし、このカードは陰ゲージへ',use:async c=>{engine.G.noBattle={by:c.me.idx};log(`${c.me.name}：病院の待合室にて（次の自分のターンまでバトル禁止）`)},dest:'in',expire:'nextTurnStart'});

const CHARS={
 飛鳥:[
  {id:'C001',name:'飛鳥',lv:1,at:400,df:400,text:'（テキストなし）'},
  {id:'C002',name:'飛鳥',lv:2,at:500,df:500,text:'【忍転身】このカードがキャラエリアの一番上になった時、1ドロー',onTop:p=>{draw(p,1);log(`${p.name}：忍転身で1ドロー`)}},
  {id:'C003',name:'飛鳥',lv:3,at:600,df:600,text:'【破れ1】斬撃のバトルカード使用時、そのカードにAT+200',cmod:(p,card)=>card.tech==='斬撃'?{at:200}:null},
  {id:'C032',name:'飛鳥',lv:4,at:700,df:700,text:'【破れ2】アタックして勝利したとき、捨て札のバトルカード1枚を忍ゲージへ移動できる',onAtkWin:async c=>{const lv=c.me.charDeck[0].lv;const cs=c.me.discard.filter(x=>x.type==='battle');if(!cs.length){log(`${c.me.name}：Lv${lv}の効果：捨て札にバトルカードがない`);return;}const k=await c.me.ctl.pickCards(c.me,cs,1,`Lv${lv}の効果：忍ゲージへ移すカードを選択（0枚でも可）`,true);if(!k.length){log(`${c.me.name}：Lv${lv}の効果：移さなかった`);return;}const x=k[0];c.me.discard.splice(c.me.discard.indexOf(x),1);const g=(x.color==='陽')?'yo':(x.color==='陰')?'in':await c.me.ctl.chooseGauge(c.me,x);(g==='yo'?c.me.gYo:c.me.gIn).push(x);log(`${c.me.name}：Lv${lv}の効果で「${x.name}」を${g==='yo'?'陽':'陰'}ゲージへ`)}},
  {id:'C006',name:'飛鳥',lv:5,at:800,df:800,text:'【合図】アタックして勝利したとき、1ターンに1回、使用したバトルカードに連撃を付与する',onAtkWin:async c=>{if(c.me.flags.l5)return;c.me.flags.l5=true;c.bs.grantC=true;log(`${c.me.name}：Lv5の効果で「${c.bs.atk.card.name}」に連撃を付与`)}},
 ],
 柳生:[
  {id:'C019',name:'柳生',lv:1,at:400,df:400,text:'（テキストなし）'},
  {id:'C020',name:'柳生',lv:2,at:400,df:600,text:'【忍転身】このカードがキャラエリアの一番上になった時、1ドロー',onTop:p=>{draw(p,1);log(`${p.name}：忍転身で1ドロー`)}},
  {id:'C021',name:'柳生',lv:3,at:500,df:700,text:'【破れ1】射撃・防御のバトルカード使用時AT+200/DF+200',cmod:(p,card)=>['射撃','防御'].includes(card.tech)?{at:200,df:200}:null},
  {id:'C022',name:'柳生',lv:4,at:700,df:700,text:'【破れ2】このカードがダメージエリアに移動した時、1ドロー',onDamaged:p=>{draw(p,1);log(`${p.name}：破れ2で1ドロー`)}},
  {id:'C023',name:'柳生',lv:5,at:900,df:700,text:'【合図】スタンバイに1ターン1回、手札を最大2枚捨て、同じ枚数ドローする',standby:{label:'手札を最大2枚捨てて同数ドロー（柳生Lv5）',ok:p=>p.hand.length>0,run:async p=>{const cs=await p.ctl.pickCards(p,p.hand,2,'捨てるカードを選択（最大2枚）',true);for(const x of cs){rm(p.hand,x);p.discard.push(x)}draw(p,cs.length);log(`${p.name}：Lv5の効果で${cs.length}枚捨てて${cs.length}ドロー`)}}},
 ]};
const DECKS={
 飛鳥:{char:'飛鳥',list:[['凪',3],['省刃',3],['連刃',2],['飛塵',3],['リミットブレイク',2],['砂風車',3],['捌き連刃',2],['旋空砂',3],['冥砂',2],['怨砂',2],['攻断円',2],['志昇陣',1],['右空',3],['二刀繚斬',2],['緑の巻物',2],['赤の巻物',1],['牛乳',3],['朝食のパン',1]],
   list30:[['凪',2],['省刃',2],['連刃',2],['飛塵',2],['リミットブレイク',2],['砂風車',2],['捌き連刃',2],['旋空砂',2],['冥砂',2],['怨砂',2],['攻断円',1],['志昇陣',1],['右空',2],['二刀繚斬',2],['緑の巻物',1],['赤の巻物',1],['牛乳',2]]},
 柳生:{char:'柳生',list:[['散り傘',3],['狂い傘',1],['踊り傘',2],['残月',3],['狭朱',2],['天刃',3],['連刃',3],['零雹',3],['諸行の音',2],['開華',3],['返し雨',2],['くぐつダミー',2],['リミットブレイク',3],['病院の待合室にて',1],['赤の巻物',1],['緑の巻物',3],['薙ぎ払う足',3]],
   list30:[['散り傘',2],['狂い傘',1],['踊り傘',2],['残月',2],['狭朱',2],['天刃',2],['連刃',2],['零雹',2],['諸行の音',2],['開華',2],['返し雨',2],['くぐつダミー',2],['リミットブレイク',2],['赤の巻物',1],['緑の巻物',2],['薙ぎ払う足',2]]},
};
return {CARDS, CHARS, DECKS};
}
if (typeof module !== 'undefined' && module.exports) module.exports = createBaseCards;
