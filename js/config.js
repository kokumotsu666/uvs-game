(function(){
'use strict';
/* =========================================================
   UVS Engine (Unlimited VS 再現・汎用エンジン試作)
   閃乱カグラ版ルール + 本チャットでの決定事項
   ========================================================= */
const CONFIG = {
  ruleVersion:'1.14',      /* 2026-11-09 v1.12：葛城Lv3を「登場時、手札1枚を捨ててよい。捨てた場合、2枚引く。」に変更（旧：アタック勝利のたび両者1枚引く）。基準デッキは夜間 v113m のサイクル36。v1.11：先攻1ターン目もバトル可・LOした側の負け */
  loRule:'lose',           // LO（ドローフェイズ開始時に山札0枚）の扱い：'lose'＝LOした側の負け（v1.11）／'compare'＝ダメージエリアの枚数を比べ、同数ならLO側の負け（v1.6〜1.10）
  deckSize:40, startHand:4, drawPerTurn:2, firstTurnDraw:1, firstTurnBattle:true,
  winDamage:5, tieWinner:'attacker', noDefenseAutoHit:true,
  endRule:'damage',        // 2026-11-14 Claude：決着の数え方。'damage'＝ダメージエリアが winDamage 枚で負け（従来）／'lv5'＝最後のキャラ（Lv5）にダメージが入ったら負け（ダメージエリアの枚数は問わない。牛乳の書き換え案で山札の札がダメージエリアに入るため）
  greenDefense:'free',   // 緑の防御: 'free'=条件なしで出せ相手が緑なら無条件成功 / 'needs'=攻撃時と同じ前提条件が必要（満たせば無条件成功） / 'none'=緑は防御に出せない
  blowHeavy:true,        // 吹飛が相手の重撃も封じるか（falseならテキスト無効のみ）
  heavy:{ firstNeedsIcon:false, ignoreGP:true, maxCards:99, endMode:'bothPass' },
  handLimit:0, // 2026-11-09 試験：0＝上限なし。正の数＝ターン終了時、手番プレイヤーは手札がこの枚数になるまで捨てる（RR_CONFIG で切替）
  aiNoHopelessHeavy:false, // true＝AI（人間は対象外）は手札の重撃札をすべて足しても勝てない時は重撃しない（2026-11-07追加）。v1.11の正本AIでは該当0枚と確認済みのため既定は切る（乱数の消費が変わり過去の結果と1局単位で比べられなくなる）。確認は chk_heavywaste.js
};
const yo=p=>p.gYo.length, inn=p=>p.gIn.length, gaugeAll=p=>[...p.gYo,...p.gIn];
const sleep=ms=>ms>0?new Promise(r=>setTimeout(r,ms)):Promise.resolve();
const commonRules = {CONFIG, yo, inn, gaugeAll, sleep};
if (typeof module !== 'undefined' && module.exports) module.exports = commonRules; else window.UVS_COMMON = commonRules;
})();
