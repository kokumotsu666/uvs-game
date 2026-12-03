/* Guidance UI only. No engine/card/AI mutations. */
(function(){'use strict';
const T=window.UVS_TUTORIAL,PROGRESS='uvs.tutorial.progress.v1';
const Q=window.UVS_GUIDE47={};
Q.progress=()=>{try{const v=JSON.parse(localStorage.getItem(PROGRESS)||'null');return v?.version===1&&Number.isInteger(v.step)&&v.step>=1&&v.step<=18?v:null;}catch{return null;}};
Q.tutorialMenu=function(){const progress=Q.progress(),starts=[1,4,7,9,12,17];openOv('<div class="guide47-head"><h2>チュートリアル</h2><button data-guide-close aria-label="閉じる">×</button></div><p>'+ (T.completed()?'完了済みです。章を選択して再受講できます。':'章を選択して開始できます。')+'</p><div class="guide47-chapters">'+(progress?'<button class="primary" data-tutorial-step="'+progress.step+'">続きから：ステップ '+progress.step+' / 18</button>':'')+T.chapters.map((c,i)=>'<button data-tutorial-step="'+starts[i]+'">第'+(i+1)+'章　'+c+'</button>').join('')+'</div><p class="small">各章の開始時に固定の練習盤面を再構築します。通常対戦の保存データは使用しません。</p>');document.querySelectorAll('[data-tutorial-step]').forEach(b=>b.onclick=()=>{const n=Number(b.dataset.tutorialStep);closeOv();T.begin(n);});document.querySelector('[data-guide-close]').onclick=closeOv;};
const oldRules=showRules;showRules=function(){oldRules();const ov=document.querySelector('#overlay .ov');ov.classList.add('guide47-rules');const title=ov.querySelector('h2'),head=document.createElement('div');head.className='guide47-head';title.replaceWith(head);head.append(title);const close=document.createElement('button');close.textContent='閉じる';close.onclick=closeOv;close.setAttribute('aria-label','ルールを閉じる');head.append(close);const detail=ov.querySelector('.detail'),nav=document.createElement('nav');nav.className='guide47-toc';nav.setAttribute('aria-label','ルール目次');nav.innerHTML='<strong>目次</strong>';detail.before(nav);let n=0;for(const p of [...detail.children]){const b=p.querySelector(':scope > b');if(!b)continue;const id='guide47-rule-'+n++;p.id=id;p.classList.add('guide47-rule-section');const a=document.createElement('button');a.textContent=b.textContent;a.onclick=()=>{ov.scrollTop+=p.getBoundingClientRect().top-ov.getBoundingClientRect().top-head.getBoundingClientRect().height-10;p.focus({preventScroll:true});};p.tabIndex=-1;nav.append(a);}
const glossary=document.createElement('section');glossary.id='guide47-glossary';glossary.innerHTML='<h3>用語集</h3><dl>'+[
['AT / DF','攻守の合計値です。AT≧DFで攻撃成功。同値は攻撃側が優先されます。'],
['DP','攻撃が通ったときのダメージ数です。'],
['GP・コスト（陽／陰）','使用条件に必要な忍ゲージの枚数です。GPは消費されない閾値です。秘伝忍法には別にゲージを捨てる条件があります。'],
['閃・陽・陰','バトル後、陽は陽ゲージ、陰は陰ゲージ、閃はどちらかを選びます。緑・紫は捨て札です。'],
['連撃','連撃アイコンを持つ技で攻撃成功後、手札の緑カードで追加攻撃できます。追加攻撃に使えるのは緑のみです。'],
['重撃','攻撃側から交互に札を追加します。2枚目以降は重撃アイコンが必要で、＋AT／＋DFのみ有効です。両者が続けてパスすると終了します。'],
['秘伝忍法（紫）','陽4／陰4に加え、忍ゲージから閃・陽・陰を1枚ずつ捨てます。DP2、勝利時のハンデスは1枚です。'],
['LO','自分のドローフェイズ開始時に山札0枚なら判定決着です。ダメージが少ない側の勝ち、同数ならLOした側の負けです。'],
['吹飛',cardText(CARDS['右空']).split('【吹飛】')[1].split('【')[0]],
['対抗','相手の札などを条件に持つ効果です。例：砂風車「'+cardText(CARDS['砂風車']).split('【対抗】')[1]+'」。各カードの能力文に従います。'],
['キーワード・固有効果','連撃・重撃以外の条件や効果量はカード詳細の能力文を確認してください。カードごとに記載された条件を使用します。']
].map(([term,body])=>'<dt>'+term+'</dt><dd>'+body+'</dd>').join('')+'</dl>';detail.after(glossary);const link=document.createElement('button');link.textContent='用語集';link.onclick=()=>{ov.scrollTop+=glossary.getBoundingClientRect().top-ov.getBoundingClientRect().top-head.getBoundingClientRect().height-10;};nav.append(link);};
const oldRender=render;render=function(){const r=oldRender.apply(this,arguments);if(!G.tutorial&&P.length){const bar=document.querySelector('#app .nv-bar');if(bar&&!document.getElementById('btnmydeck')){const b=document.createElement('button');b.id='btnmydeck';b.textContent='デッキ';b.title='表示側プレイヤーの開始時デッキ構成（閲覧専用）';b.onclick=()=>{const p=P[bottomIdx()];if(p)showStartDecks([p.deckKey]);};bar.querySelector('#btnrule')?.after(b);}}return r;};
const oldStart=startScreen;startScreen=function(){const r=oldStart.apply(this,arguments),b=document.getElementById('uvs-tutorial');if(b){b.textContent=T.completed()?'チュートリアル ✓ 完了':'チュートリアル';b.onclick=Q.tutorialMenu;}return r;};startScreen();
})();
