# しゃりねこ選曲会議 Music Search Proxy

## 目的

固定15アーティストだけをiTunes Search APIへ問い合わせる、しゃりねこ選曲会議専用のCloudflare Workerです。

## ローカル検査方法

Node.jsで`npm test`と`npm run check`を実行します。

## 環境変数

`ALLOWED_ORIGIN`に許可するブラウザーOriginを完全一致で設定します。本番想定値は`https://naoto-suzuki-335.github.io`です。

## 現在の状態

このWorkerは未公開です。既存GASとは独立しており、変更も依存もしません。既存ページの接続切替は、Workerの公開と実機確認が完了した後に別途行います。
