// Vol.1 の追加カード定義（飛鳥・柳生デッキに入っていないもの）。※推定 と書いたものは原文未判読
(function(){const __f=function(E){
const {CARDS,CHARS,yo,inn,gaugeAll,draw,mill,log,rm,toBottom}=E;
const B=(name,id,color,gy,gi,at,df,tech,icons,o={})=>{if(/[^RU]/.test(icons))throw new Error(`アイコンはR（連撃）とU（重撃）だけ：${name}「${icons}」`);const ic=[...new Set(icons.split('').filter(Boolean))];CARDS[name]=Object.assign({type:'battle',name,id,color,gp:{yo:gy,in:gi},at,df,dp:1,tech,icons:ic},o);};
const S=(name,id,color,gy,gi,o)=>{CARDS[name]=Object.assign({type:'support',name,id,color,gp:{yo:gy,in:gi}},o);};
const sen=c=>yo(c.me)>=5&&inn(c.me)>=5?{df:500}:null;
const oppMill=n=>c=>{mill(c.opp,n,c.card&&c.card.name?c.card.name:'効果');}; // 2026-11-07：ログに削った札の名前を出す（旧「効果で」）
const oppDiscardHand=n=>async c=>{const v=c.opp;const k=Math.min(n,v.hand.length);if(!k)return;const cs=await v.ctl.pickCards(v,v.hand,k,`巻込：手札を${k}枚捨ててください`,false);for(const x of cs){rm(v.hand,x);v.discard.push(x)}log(`${v.name}：手札を${k}枚捨てた`);};
B('烈突','B002','閃',1,0,300,300,'斬撃','',{text:'【閃乱】陽・陰ゲージがともに5枚以上でDF+500',mod:sen});
B('はじめのチョップ','B005','閃',1,0,300,300,'打撃','U',{text:'（テキストなし）'});
B('紅閃','B007','閃',0,1,400,300,'斬撃','',{text:'（テキストなし）'});
B('ドラゴンダンス','B008','閃',0,1,200,200,'打撃','RU',{text:'（テキストなし）'});
B('本能のままに','B010','閃',0,1,300,300,'打撃','',{text:'【巻込】相手がディフェンスにバトルカードを使用しなかった時、相手は自分の忍ゲージから1枚を選んで捨て札',onWin:async c=>{if(c.oppCard)return;const o=c.opp;const g=gaugeAll(o);if(!g.length)return;const k=await o.ctl.pickCards(o,g,1,'本能のままに：忍ゲージから捨て札にするカードを選択',false);const x=(k&&k[0])||g[g.length-1];const z=o.gYo.includes(x)?o.gYo:o.gIn;z.splice(z.indexOf(x),1);o.discard.push(x);log(`${o.name}：本能のままにで「${x.name}」をゲージから捨て札（陽${yo(o)}/陰${inn(o)}）`);}});
B('欺人脚','B012','閃',1,1,500,200,'打撃','R',{noHeavy:true,text:'【制限】重撃には使用できない'});
B('サマーソルト','B013','閃',1,1,400,200,'打撃','RU',{text:'【巻込】アタックして勝利したとき、相手は山札の上から1枚を捨て札',onWin:oppMill(1)});
B('雲雀つっこみ','B015','閃',1,1,300,300,'打撃','R',{text:'【対抗】相手が斬撃ならDF+200／【閃乱】陽・陰ゲージがともに5枚以上でDF+500',mod:c=>({df:(c.oppCard&&c.oppCard.tech==='斬撃'?200:0)+(yo(c.me)>=5&&inn(c.me)>=5?500:0)})});
B('クナイ投擲','B016','閃',0,0,100,100,'射撃','',{text:'【対抗】相手が防御属性のバトルカードでディフェンスした時、勝敗に関わらず1ダメージを与える',onFail:async c=>{if(c.oppCard&&c.oppCard.tech==='防御'){log('クナイ投擲：勝敗に関わらず1ダメージ');await E.applyDamage(c.opp,1,'クナイ投擲');}}});
B('鉄壁のガード','B018','閃',2,2,0,1000,'防御','',{dp:0,text:'【対抗】相手が波動または射撃ならDF+500',mod:c=>c.oppCard&&['波動','射撃'].includes(c.oppCard.tech)?{df:500}:null});
B('アックスシュート','B022','陽',2,0,400,300,'打撃','R',{text:'【対抗】相手が防御ならAT+200',mod:c=>c.oppCard&&c.oppCard.tech==='防御'?{at:200}:null});
B('ウサギ蹴り','B024','陽',2,0,400,500,'打撃','R',{text:'（テキストなし）'});
B('ドラゴンバイト','B027','陽',3,0,500,400,'打撃','R',{text:'【巻込】アタックして勝利したとき、相手は山札の上から1枚を捨て札／【陽乱】陽5枚以上AT+200',onWin:oppMill(1),mod:c=>yo(c.me)>=5?{at:200}:null});
B('飛翔燕','B031','陽',5,0,800,300,'斬撃','R',{only:'斑鳩',text:'斑鳩専用。【対抗】アタック時、相手はディフェンスに使ったバトルカードのテキストを使用できない／【陽乱】陽7枚以上AT+400',flags:c=>c.isAtk?{noOppText:true}:null,mod:c=>yo(c.me)>=7?{at:400}:null});
B('スカイハイラッシュ','B032','陽',5,0,700,500,'打撃','R',{only:'葛城',text:'葛城専用。【巻込】アタックして勝利したとき、相手は手札1枚を捨てる／【陽乱】陽5枚以上AT+200',onWin:oppDiscardHand(1),mod:c=>yo(c.me)>=5?{at:200}:null});
B('お尻からドーン','B034','陽',5,0,500,400,'打撃','RU',{only:'雲雀',text:'雲雀専用。【対抗】アタック時、相手のキャラクターの破れによるDF強化は働かない',flags:c=>c.isAtk?{noOppCharText:true}:null});
B('狭朱・改','B036','陰',0,2,600,300,'斬撃','R',{text:'（テキストなし）'});
B('ドラゴンベアード','B037','陰',0,2,400,300,'打撃','RU',{text:'【巻込】相手がディフェンスでバトルカードを出さなかった時、相手は山札の上から1枚を捨て札',onWin:c=>{if(!c.oppCard)mill(c.opp,1,'ドラゴンベアード');}});
B('ぐるぐるスピーン','B039','陰',0,2,400,400,'打撃','R',{text:'【対抗】相手がアタックに使用したバトルカードが陽属性ならDF+200',mod:c=>!c.isAtk&&c.oppCard&&c.oppCard.color==='陽'?{df:200}:null});
B('ハーフムーン','B042','陰',0,3,500,500,'打撃','U',{text:'【強化】このバトル中、重撃で重ねた「ハーフムーン」1枚につきAT+200／【陰乱】陰5枚以上DF+300',mod:c=>({at:200*c.heavy.filter(x=>x.name==='ハーフムーン').length,df:inn(c.me)>=5?300:0})});
B('もっかいウサギ蹴り','B044','陰',0,3,600,400,'打撃','U',{text:'【陰乱】陰5枚以上DF+300',mod:c=>inn(c.me)>=5?{df:300}:null});
B('磁転昇','B046','陰',0,5,1000,200,'斬撃','RU',{only:'斑鳩',noHeavy:true,text:'斑鳩専用。【対抗】相手が防御属性のバトルカードでディフェンスした時AT+300／【制限】重撃には使用できない',mod:c=>c.oppCard&&c.oppCard.tech==='防御'?{at:300}:null});
B('サマーソルトリバース','B047','陰',0,5,800,400,'打撃','RU',{only:'葛城',text:'葛城専用。【巻込】アタックして勝利したとき、相手は手札1枚を捨てる',onWin:oppDiscardHand(1)});
B('ふっとびさまーそると','B049','陰',0,5,600,500,'打撃','RU',{only:'雲雀',text:'雲雀専用。【強化】自分のダメージエリアが3枚以上ならAT+500／【陰乱】陰7枚以上DF+500',mod:c=>({at:c.me.damage.length>=3?500:0,df:inn(c.me)>=7?500:0})});
const fuki=c=>c.isAtk?{noOppText:true,noOppHeavy:true}:null;
B('神','B051','飛',0,0,700,0,'斬撃','R',{only:'斑鳩',needs:['欺人脚','紅閃'],flags:fuki,text:'斑鳩専用・緑。【使用条件（攻撃時）】忍ゲージに「欺人脚」「紅閃」がある。【吹飛】アタック時、相手はバトルカードのテキストと重撃を使用できない（緑を除く）。【連撃防御】ディフェンスに出した時、相手が緑なら無条件で防御成功'});
B('スカイハイクロウ','B052','飛',0,0,700,0,'打撃','R',{only:'葛城',needs:['ドラゴンダンス','サマーソルト'],flags:fuki,text:'葛城専用・緑。【使用条件（攻撃時）】忍ゲージに「ドラゴンダンス」「サマーソルト」がある。【吹飛】アタック時、相手はバトルカードのテキストと重撃を使用できない（緑を除く）。【連撃防御】ディフェンスに出した時、相手が緑なら無条件で防御成功'});
B('えあウサギ','B054','飛',0,0,700,0,'打撃','R',{only:'雲雀',needs:['雲雀つっこみ','はじめのチョップ'],flags:fuki,text:'雲雀専用・緑。【使用条件（攻撃時）】忍ゲージに「雲雀つっこみ」「はじめのチョップ」がある。【吹飛】アタック時、相手はバトルカードのテキストと重撃を使用できない（緑を除く）。【連撃防御】ディフェンスに出した時、相手が緑なら無条件で防御成功'});
B('ミドルキック','B003','閃',0,0,300,300,'打撃','',{text:'（テキストなし）'});
const hidenBase={dp:2,hiden:true,onWin:oppDiscardHand(1)};
B('飛燕鳳閃・壱式','B056','秘',4,4,1600,1000,'召喚','',Object.assign({only:'斑鳩',text:'斑鳩専用・秘伝忍法。【使用条件】陽4/陰4、さらに忍ゲージから閃・陽・陰のカードを1枚ずつ捨て札。【対抗】相手のバトルカードが秘伝忍法の時DF+1000。【巻込】アタックして勝利したとき、相手は手札を1枚捨てる',mod:c=>c.oppCard&&c.oppCard.color==='秘'?{df:1000}:null},hidenBase));
B('トルネードシュピンデル','B057','秘',4,4,1400,1200,'召喚','',Object.assign({only:'葛城',text:'葛城専用・秘伝忍法。【使用条件】陽4/陰4、さらに忍ゲージから閃・陽・陰のカードを1枚ずつ捨て札。【強化】忍ゲージの打撃カード1枚につきAT+100/DF+100。【巻込】アタックして勝利したとき、相手は手札を1枚捨てる',mod:c=>{const n=gaugeAll(c.me).filter(x=>x.tech==='打撃').length;return{at:100*n,df:100*n}}},hidenBase));
B('忍兎でブーン','B059','秘',4,4,1500,1100,'召喚','',Object.assign({only:'雲雀',text:'雲雀専用・秘伝忍法。【使用条件】陽4/陰4、さらに忍ゲージから閃・陽・陰のカードを1枚ずつ捨て札。【強化】手札の斬撃カード1枚を捨ててよい。捨てたらAT+500/DF+500。【巻込】アタックして勝利したとき、相手は手札を1枚捨てる',
 mod:c=>{const k='ninto'+c.me.idx;if(c.bs&&k in c.bs)return c.bs[k]?{at:500,df:500}:null;return c.me.hand.some(x=>x.tech==='斬撃')?{at:500,df:500}:null;}, // 実戦は登場時に捨てたかで決まる。読み（バトル状態なし）は手札に斬撃があれば捨てる前提
 onReveal:async c=>{const k='ninto'+c.me.idx;if(c.bs)c.bs[k]=false;const cs=c.me.hand.filter(x=>x.tech==='斬撃');if(!cs.length)return;const r=await c.me.ctl.pickCards(c.me,cs,1,'忍兎でブーン：捨てる斬撃カードを選択（任意。捨てたらAT+500/DF+500）',true);const x=r&&r[0];if(!x){log(`${c.me.name}：忍兎でブーンの強化を使わない`);return;}rm(c.me.hand,x);c.me.discard.push(x);if(c.bs)c.bs[k]=true;log(`${c.me.name}：忍兎でブーンで「${x.name}」を捨ててAT+500/DF+500`);}},hidenBase));
// サポート
S('秘薬','S004','陰',1,1,{text:'【使用型】自分の捨て札のバトルカード（緑・秘伝忍法を除く）1枚を陰ゲージへ。すぐに陰ゲージへ',canUse:p=>p.discard.some(x=>x.type==='battle'&&x.color!=='飛'&&x.color!=='秘'),use:async c=>{const cs=c.me.discard.filter(x=>x.type==='battle'&&x.color!=='飛'&&x.color!=='秘');const k=await c.me.ctl.pickCards(c.me,cs,1,'秘薬：陰ゲージへ置くカードを選択',false);const x=(k&&k[0])||cs[0];rm(c.me.discard,x);c.me.gIn.push(x);log(`${c.me.name}：秘薬で「${x.name}」を陰ゲージへ`);},dest:'in',expire:'now'});
S('インテリメガネ','S005','陰',1,1,{text:'【効力持続】このターン、両プレイヤーのバトルカードのテキストはすべて無効になる（使用条件とコストは無効にならない）。ターン終了時に陰ゲージへ',use:async c=>{E.G.noTextTurn=true;},dest:'in',expire:'endTurn'});
S('じっちゃんの太巻き','S007','閃',2,2,{text:'【効力持続】このターン、アタックして勝利するたびに1ドロー。ターン終了時に陽か陰のゲージへ（選べる）',use:async c=>{c.me.turnMod.winDraw=true;},dest:'choose',expire:'endTurn'});
S('海に行こう!','S009','陽',4,4,{text:'【使用型】両プレイヤーは自分の陽か陰ゲージ1本を選び、そこから4枚を選んで山札に戻してシャッフル（3枚以下なら全部）。すぐに陽ゲージへ',use:async c=>{for(const p of [c.me,c.opp]){if(!p.gYo.length&&!p.gIn.length)continue;
  let g;if(!p.gYo.length)g=p.gIn;else if(!p.gIn.length)g=p.gYo;else{const k=await p.ctl.pickCards(p,[...p.gYo,...p.gIn],1,'海に行こう!：山札に戻すゲージを選択（選んだカードのゲージ）',false);const x=k&&k[0];g=x&&p.gIn.includes(x)?p.gIn:p.gYo;}
  let back;if(g.length<=4)back=g.splice(0,g.length);else{const k=await p.ctl.pickCards(p,g.slice(),4,'海に行こう!：山札に戻すカードを選択（4枚）',false);back=(k&&k.length===4)?k:g.slice(g.length-4);for(const x of back)g.splice(g.indexOf(x),1);}
  const n=back.length;p.deck.push(...back);for(let i=p.deck.length-1;i>0;i--){const j=Math.floor(E.RNG()*(i+1));[p.deck[i],p.deck[j]]=[p.deck[j],p.deck[i]];}log(`${p.name}：海に行こう!でゲージから${n}枚を山札へ`);}},dest:'yo',expire:'now'});
// v1.7 正本キャラ定義。能力を直接定義し、旧版名は同じ配列への互換別名とする。
const emit=()=>{};
const draw2bottom1=why=>async p=>{draw(p,2);log(`${p.name}：${why}で2ドロー`);const cs=await p.ctl.pickCards(p,p.hand,1,'山札の下へ戻すカードを選択（1枚）',false);toBottom(p,cs.slice(0,1),why);};
const swapV17=(n,why)=>async p=>{emit('swapOpportunity',{p,lv:p.charDeck[0].lv,entry:p.charDeck[0].lv!==5});if(!p.hand.length)return;const cs=await p.ctl.pickCards(p,p.hand,n,'入れ替え：'+why+'（最大'+n+'枚）',true);const selected=cs.slice(0,n);E.toBottom(p,selected,why);const got=E.draw(p,selected.length);E.log(p.name+'：'+why+'で'+selected.length+'枚戻し'+got+'枚引いた');emit('newSwap',{p,returned:selected.length,drawn:got});};
const destroyV17=lv=>async c=>{const {me,opp}=c;emit('gaugeWinOpportunity',{p:me,lv});if(me._researchGaugeTurn===E.G.turn){emit('gaugeOnceSkip',{p:me});return;}me._researchGaugeTurn=E.G.turn;const pool=E.gaugeAll(opp);if(!pool.length){emit('gaugeEmptySkip',{p:me});return;}const chooser=lv===3?opp:me,title=lv===3?'本能のままに：研究斑鳩Lv3で捨てるゲージ':'研究斑鳩Lv5：相手ゲージを破壊';const pick=await chooser.ctl.pickCards(chooser,pool,1,title,false),x=pick[0];if(!pool.includes(x))throw Error('Invalid gauge selection');const before={gYo:opp.gYo.slice(),gIn:opp.gIn.slice()};E.rm(opp.gYo,x);E.rm(opp.gIn,x);opp.discard.push(x);E.log(me.name+'：斑鳩Lv'+lv+'が'+opp.name+'の「'+x.name+'」をゲージから捨て札（選択者'+chooser.name+'）');emit('gaugeDestroyed',{p:me,opp,card:x,before,chooser:chooser.idx,lv});};
const destroy5V17=destroyV17(5);
CHARS["飛鳥"]=[{"id":"C001","name":"飛鳥","lv":1,"at":400,"df":400,"text":"能力なし。"},
{"id":"C002","name":"飛鳥","lv":2,"at":500,"df":500,"text":"登場時、1枚引く。","onTop":p=>{draw(p,1);log(`${p.name}：登場時能力で1ドロー`)}},
{"id":"C003v6","name":"飛鳥","lv":3,"at":600,"df":600,"text":"登場時、手札を1枚捨ててよい。捨てた場合1枚引き、捨てたカードが緑のバトルカードなら代わりに2枚引く。","onTop":async p=>{if(!p.hand.length){log(`${p.name}：Lv3の効果：手札がない`);return;}const k=await p.ctl.pickCards(p,p.hand,1,'Lv3の効果：捨てるカードを選択（任意。捨てたら1枚、緑なら2枚引く）',true);const x=k[0];if(!x){log(`${p.name}：Lv3の効果：捨てなかった`);return;}rm(p.hand,x);p.discard.push(x);const n=x.type==='battle'&&x.color==='飛'?2:1;const got=draw(p,n);log(`${p.name}：Lv3の効果で「${x.name}」を捨てて${got}枚引いた`);}},
{"id":"C032v3","name":"飛鳥","lv":4,"at":700,"df":700,"text":"自分がアタックに使用するバトルカードに連撃を付与する。","grantR":true},
{"id":"C006v3","name":"飛鳥","lv":5,"at":800,"df":800,"text":"自分がアタックに使用するバトルカードに連撃を付与する。登場時、捨て札の最後にある緑のバトルカード1枚を手札に戻す。","grantR":true,"onTop":p=>{const g=p.discard.filter(x=>x.type==='battle'&&x.color==='飛');if(!g.length){log(`${p.name}：Lv5の効果：捨て札に緑がない`);return;}const x=g[g.length-1];p.discard.splice(p.discard.indexOf(x),1);p.hand.push(x);log(`${p.name}：Lv5の効果で「${x.name}」を手札に戻した`);}}];
CHARS["柳生"]=[{"id":"C019","name":"柳生","lv":1,"at":400,"df":400,"text":"能力なし。"},
{"id":"C020v2","name":"柳生","lv":2,"at":400,"df":600,"text":"登場時、2枚引き、手札1枚を選んで山札の一番下に戻す。","onTop":draw2bottom1('柳生Lv2')},
{"id":"C021","name":"柳生","lv":3,"at":500,"df":700,"text":"登場時、手札を最大1枚選んで山札の一番下に戻し、同数引く。","onTop":swapV17(1,'柳生Lv3')},
{"id":"C022v2","name":"柳生","lv":4,"at":700,"df":700,"text":"登場時、手札を最大2枚選んで山札の一番下に戻し、同数引く。","onTop":swapV17(2,'柳生Lv4')},
{"id":"C023v2","name":"柳生","lv":5,"at":900,"df":700,"text":"自分のスタンバイに1ターン1回、手札を最大1枚選んで山札の一番下に戻し、同数引く。射撃・防御のバトルカード使用時、AT+200／DF+200。","cmod":(p,c)=>['射撃','防御'].includes(c.tech)?{at:200,df:200}:null,"standby":{"label":"手札を最大1枚、山札の下と入れ替える（柳生Lv5）","ok":p=>p.hand.length>0,"run":swapV17(1,'柳生Lv5')}}];
CHARS["斑鳩"]=[{"id":"C007","name":"斑鳩","lv":1,"at":400,"df":400,"text":"能力なし。"},
{"id":"C008","name":"斑鳩","lv":2,"at":600,"df":400,"text":"登場時、1枚引く。","onTop":p=>{draw(p,1);log(`${p.name}：登場時能力で1ドロー`)}},
{"id":"C009","name":"斑鳩","lv":3,"at":800,"df":400,"text":"1ターンに1回、自分がアタック側でバトルに勝利した時、相手は自身の忍ゲージからカード1枚を選び、捨て札にする。相手の忍ゲージが空でも、この勝利でそのターンの使用済みとなる。","onAtkWin":destroyV17(3)},
{"id":"C010","name":"斑鳩","lv":4,"at":900,"df":500,"text":"自分がアタック側でバトルに勝利した時、相手が防御に使用したバトルカードを忍ゲージに置かず、捨て札にする。","onAtkWin":async c=>{c.bs.oppDefToDiscard=true;}},
{"id":"C011","name":"斑鳩","lv":5,"at":1000,"df":600,"text":"自分がアタック側でバトルに勝利した時、相手が防御に使用したバトルカードを忍ゲージに置かず、捨て札にする。加えて1ターンに1回、相手の忍ゲージから自分がカード1枚を選び、捨て札にする。相手の忍ゲージが空でも、この勝利でそのターンの使用済みとなる。","onAtkWin":async c=>{c.bs.oppDefToDiscard=true;await destroy5V17(c);}}];
CHARS["葛城"]=[{"id":"C013","name":"葛城","lv":1,"at":400,"df":400,"text":"能力なし。"},
{"id":"C014","name":"葛城","lv":2,"at":500,"df":500,"text":"登場時、1枚引く。","onTop":p=>{draw(p,1);log(`${p.name}：登場時能力で1ドロー`)}},
{"id":"C015v2","name":"葛城","lv":3,"at":600,"df":600,"text":"登場時、手札1枚を捨ててよい。捨てた場合、2枚引く。","onTop":async p=>{emit('discardDrawOpportunity',{p});if(!p.hand.length)return;const cs=await p.ctl.pickCards(p,p.hand,1,'Lv3の効果：捨てるカードを選択（任意。捨てたら2枚引く）',true);const x=cs[0];if(!x)return;if(!p.hand.includes(x))throw Error('Invalid discard');E.rm(p.hand,x);p.discard.push(x);const got=E.draw(p,2);E.log(p.name+'：葛城Lv3で「'+x.name+'」を捨て'+got+'ドロー');emit('discardDraw',{p,drawn:got,card:x});}},
{"id":"C016","name":"葛城","lv":4,"at":700,"df":700,"text":"自分がアタック側でバトルに勝利するたび、相手の山札の上から1枚を捨て札にする。","onAtkWin":async c=>{mill(c.opp,1,'葛城Lv4');}},
{"id":"C017","name":"葛城","lv":5,"at":800,"df":800,"text":"自分がアタック側でバトルに勝利するたび、相手の山札の上から2枚を捨て札にする。","onAtkWin":async c=>{mill(c.opp,2,'葛城Lv5');}}];
CHARS["雲雀"]=[{"id":"C025","name":"雲雀","lv":1,"at":400,"df":400,"text":"能力なし。"},
{"id":"C026","name":"雲雀","lv":2,"at":400,"df":600,"text":"登場時、1枚引く。","onTop":p=>{draw(p,1);log(`${p.name}：登場時能力で1ドロー`)}},
{"id":"C027","name":"雲雀","lv":3,"at":400,"df":800,"text":"登場時、手札1枚を捨ててよい。捨てた場合、1枚引く。","onTop":async p=>{emit('discardDrawOpportunity',{p});if(!p.hand.length)return;const cs=await p.ctl.pickCards(p,p.hand,1,'Lv3の効果：捨てるカードを選択（任意。捨てたら1枚引く）',true);const x=cs[0];if(!x)return;if(!p.hand.includes(x))throw Error('Invalid discard');E.rm(p.hand,x);p.discard.push(x);const got=E.draw(p,1);E.log(p.name+'：雲雀Lv3で「'+x.name+'」を捨て'+got+'ドロー');emit('discardDraw',{p,drawn:got,card:x});}},
{"id":"C028v2","name":"雲雀","lv":4,"at":500,"df":900,"text":"防御属性のバトルカードでディフェンスするたび、1枚引く。","onGuard":async(p,card)=>{const got=draw(p,1);log(`${p.name}：雲雀Lv4の効果で${got}枚引いた（「${card.name}」でディフェンス）`);}},
{"id":"C030","name":"雲雀","lv":5,"at":600,"df":1000,"text":"自分がディフェンス側でバトルに勝利するたび、自分の捨て札からカード1枚を選び、自分の山札の一番下に戻してよい。回数制限なし。","onDefWinChar":async c=>{emit('returnOpportunity',{p:c.me,available:c.me.discard.length});if(!c.me.discard.length)return;const cs=await c.me.ctl.pickCards(c.me,c.me.discard,1,'雲雀Lv5：捨て札を山札の下へ戻す（任意）',true);const x=cs[0];if(!x)return;if(!c.me.discard.includes(x))throw Error('Invalid recovery');E.rm(c.me.discard,x);c.me.deck.push(x);E.log(c.me.name+'：雲雀Lv5で「'+x.name+'」を山札の下へ');emit('returned',{p:c.me,card:x});}}];
CHARS["柳生v2"]=CHARS["柳生"];
CHARS["飛鳥v2"]=CHARS["飛鳥"];
CHARS["飛鳥v3"]=CHARS["飛鳥"];
CHARS["飛鳥v4"]=CHARS["飛鳥"];
CHARS["飛鳥v5"]=CHARS["飛鳥"];
CHARS["飛鳥v6"]=CHARS["飛鳥"];
CHARS["雲雀v2"]=CHARS["雲雀"];
CHARS["飛鳥・連撃"]=CHARS["飛鳥"];
CHARS["柳生・射撃"]=CHARS["柳生"];
CHARS["斑鳩・対抗封じ"]=CHARS["斑鳩"];
CHARS["葛城・削り"]=CHARS["葛城"];
CHARS["雲雀・反撃"]=CHARS["雲雀"];
CHARS["雲雀・LO"]=CHARS["雲雀"];

};
if(typeof module!=='undefined'&&module.exports)module.exports=__f;else window.UVS_CARDS_EXTRA=__f;})();
