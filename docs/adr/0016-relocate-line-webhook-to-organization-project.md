# ADR 0016: LINE Webhookを組織の別プロジェクトへ再配置する

## Status

Accepted（2026-12-02）。ユーザーがADRと設計・TODO全体を承認。

## Context

個人用非本番Supabaseに接続するLINE Webhookをチームで管理できる環境へ移したい。ユーザーは開発中のatoyomin用で本番運用していない組織側候補を指定し、旧環境をそのまま残す意向を示した。既存WebhookはDBを使わない。[要求書](../env-66/requirements.md)

別プロジェクトへの関数再配置と、現プロジェクトの組織移管を比較した。後者はプロジェクト全体の管理を変更する。[Supabaseの移管手順](https://supabase.com/docs/guides/platform/project-transfer)によれば移管には元組織Owner等の条件があり、undoはなく、戻すには再移管が必要である（2026-12-02確認）。

## Decision

指定された別プロジェクトへLINE Webhookを再配置し、LINE側の接続先を切り替える。既存設定を確認し、必要な変更だけを行う。現プロジェクト自体は移管しない。

## Consequences

DBなどアプリ全体の移行を伴わず、旧環境を残して復旧先として利用できる可能性がある。一方、両環境の秘密情報の管理が残り、移行先の既存設定・連携との競合、旧接続の稼働と復旧条件の確認が必要である。手順と未確認事項は[設計書](../env-66/design.md)に記録する。
