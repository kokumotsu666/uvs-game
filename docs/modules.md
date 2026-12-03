# ルール1.14のモジュール構成

ブラウザは `index.html` に記載した順に通常の外部スクリプトを同期実行します。Nodeの入口は `js/index.js` です。下表のファイル名はすべて `js/` からの相対パスです。

| PC計測側 | 分割後 | 依存関係と差 |
| --- | --- | --- |
| engine.js | config.js、base-cards.js、engine.js、rules-v114.js | configが基本設定とゲージ関数を提供し、engineが基本カード・キャラ・初期デッキを一度生成します。効果が参照する関数を生成時に渡し、対局ごとに変わるGはgetterで参照します。経験則AIはP・G・RNG・バトル計算を直接共有するのでengine内にまとめています。PC側は初期値からLO比較と重撃GP必須です。正本は最終設定を登録する段階でこの値にします。PC側は公開札からの候補生成とBANNEDのexportを持ちます。正本の禁止札定義はrules-v114のV113_BANNEDです。 |
| cards_extra.js | cards_extra.js、rules-v114.js | 追加カード・キャラを登録した後、正本が採用した能力を上書きします。PC側はハーフムーン、怨砂、飛鳥Lv4/5、雲雀Lv3〜5、葛城Lv3の最終変更を追加定義側に収録しています。 |
| decks_fixed.js、v114_state.json | decks_fixed.js、rules-v114.js | PC側は最終リストを直接登録し、基本プロファイルに状態JSONの差分を重ねます。正本は元のリスト・説明・旧試験用のUVS_V112分岐を持ち、登録後にFINAL_DECKSを適用します。FINAL_PROFILESは展開済みです。「雲雀・LO」の別名も登録します。 |
| solver.js | solver.js | makeSolverはengineのG・P・RNGをgetter経由で読みます。PC版との主な判断差は相手の推定手札、脅威評価、裏向き提出札の扱い、自分の山札に残る飛属性札の評価です。正本にあるNode用のUVS_HIDENFIX、UVS_AIHGP、UVS_AIVの試験分岐も保持しています。PC版はこれらの既定値を固定しています。 |
| replay.js | replay.js | CONFIGの取得先を実行環境に合わせます。乱数生成、操作トークン、ログヘッダ、記録・再生処理は共通です。UI_VERは画面でも参照します。 |

## 画面の読み込み順

1. `ui.js` は登録済みのデッキ・設定・Solver・Replayを使い、人間の操作、開始画面、保存・再開、対局開始を担当します。
2. `board.js` は盤面を描画し、人間のカード選択と開始画面の表示を拡張します。
3. `effects.js` はsetupGame、Replayの記録処理などを包んで演出と同期します。`ability-status.js` は盤面の能力表示を追加します。
4. `tutorial.js` はここまでの操作・描画関数を保存して練習用に切り替えます。`motion.js`、`hand-viewport.js`、`guidance.js`、`motion-status.js` は順に演出、手札表示、練習ガイド、演出状態表示を拡張します。

これらは後から既存関数を包むため、元のスクリプト境界と評価順を保っています。HTMLとCSSはindex.htmlにあります。

## 照合

- `node verify/parity.js` はGitのf2783dfから旧HTMLを読み、DOMスタブ付きVMで開始画面まで初期化します。異なる5デッキの10組、先攻2通り、種7・77・9100で旧版・分割版VM・CommonJS版のSolverに独立して判断させます。デッキ順、CPU設定、全操作、各判断終了時と終局の乱数消費数、強調表示を含む全ログ、決着を比較します。
- `node verify/browser-smoke.js` はWindowsのヘッドレスEdgeでfile://を開きます。開始画面でCPU観戦と演出なしを選び、対戦開始から勝敗ダイアログまで確認します。ブラウザ実行ファイルのパスは第1引数で指定できます。
- 計測時は旧試験用の環境変数を設定せず、対局を直列で実行します。

## 任意の公開情報パッチ

[`public-information.patch`](public-information.patch) を `git apply docs/public-information.patch` で適用できます。相手の手札候補はデッキリストから公開済みの実物を一度ずつ差し引いて復元します。防御判断中の裏向き攻撃札は枚数のみを使い、その札の提出時補正も推定に流用しません。自分の山札に残る飛属性札の評価には自分の手札も差し引きます。経験則AIの脅威評価にも同じ候補生成を使います。

適用後は `node verify/parity.js ../uvs-tune-v114-rf` でPC側を基準に照合できます。PC側からはモジュールと初期状態JSONを読みます。今回の60局は分割版VM・CommonJS版ともに60局一致しました。`git apply -R docs/public-information.patch` で分割時点の判断に戻せます。
