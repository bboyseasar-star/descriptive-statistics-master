# 依存関係台帳

実装に読み込まれる外部コンポーネントだけを記録します。npmパッケージや同梱済みの第三者コードはありません。

| 名称 | 固定版・URL | 用途 | ライセンス | 通信先 |
|---|---|---|---|---|
| MathJax | 3.2.2 / `https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js` | 数式表示 | Apache-2.0 | cdn.jsdelivr.net |
| MathLive | 0.101.0 / `https://unpkg.com/mathlive@0.101.0/dist/mathlive.min.js` | 数式入力 | MIT | unpkg.com |
| canvas-confetti | 1.9.3 / `https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js` | クリア時の紙吹雪 | ISC | cdn.jsdelivr.net |
| BIZ UDPGothic / Outfit | Google Fonts CSS | 文字表示 | SIL Open Font License 1.1 | fonts.googleapis.com, fonts.gstatic.com |

MathLiveはMathJaxとの互換性のため、`index.html`のbody末尾で読み込みます。入力開始前に読み込み失敗した場合は、ブラウザの再読み込みが必要です。各配布元のライセンスは公開前の確認で照合済みです（2026-12-11）。
