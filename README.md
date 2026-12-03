# uvs-game

閃乱カグラ版 Unlimited VS リメイク（ルール 1.14）です。`index.html` を直接開くか、このフォルダを静的配信すると遊べます。

Node の計測では、リポジトリ直下から `require('./js')` で初期化済みのエンジン、カード、固定デッキ、CPU設定、Solver、Replayを読み込めます。対局ごとに `setupGame` を呼び、`await runGame()` の後に `G.over` と `G.log` を参照します。実行例は [照合スクリプト](verify/parity.js) の `play` 関数にあります。

ファイルの対応と検証方法は [モジュール構成](docs/modules.md) にまとめています。
