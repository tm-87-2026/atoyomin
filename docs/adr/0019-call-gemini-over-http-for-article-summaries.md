# ADR 0019: 記事要約の初版でGeminiのHTTP APIを直接呼ぶ

## Status

Accepted（2026-12-18、Issue #95 の作業でユーザーが承認）

## Context

取得済みの記事本文を送り、短い要約を一括で受け取るために、Supabase Edge FunctionからGeminiを呼び出す。公式SDK（API呼び出しを補助するライブラリ）を使えば応答解析の実装を減らせる。初版で必要な生成操作は一つで、標準の通信機能でも送信回数と処理期限を管理できる。[方式の比較](../docs-95/comparison.md)

## Decision

記事要約の初版では、Supabase Edge Functionから標準の `fetch` でGeminiのHTTP APIを直接呼び出す。

## Consequences

AI用パッケージの追加は不要になる。認証ヘッダー、APIリビジョン、応答の検証とエラー処理は関数側で保守する。ストリーミングなどが必要になり、応答解析の負担が増えた時点で公式SDKの利用を再検討する。
