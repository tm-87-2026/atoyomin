# 記事保存機能のTODO

## 基本情報

- 対象Issue: [#9](https://github.com/tm-87-2026/atoyomin/issues/9)
- 状態: 合意済み
- 合意日・合意対象: 2026-12-02、TODO全体（合意済み要求書・設計書を含む）
- 正とする要求書: [記事保存機能の要求](requirements.md)
- 正とする設計書: [記事保存機能の設計](design.md)

## 開始条件

- 要求書の合意済み方針と設計書・本TODO全体について、ユーザーの明示的な合意があること。
- 設計書で整理した技術調査結果を反映し、ローカルテストと非本番環境で設計方針の成立性を確認すること。
- 組織管理の開発用Supabase環境と公式アカウントの1対1トークを利用できること。環境・権限に関する確認は[LINE開発手順](../development/line-messaging-api.md)に従う。

## 作業一覧

### 完了確認前

- [x] TODO-001（REQ-001、REQ-003、REQ-004）LINEイベント解析、URL抽出、複数URL拒否と案内、対象外イベント処理を実装する。
- [x] TODO-002（REQ-002、REQ-004）記事テーブルとRLS・権限をマイグレーションで追加し、型とサーバー専用DB接続を整える。
- [x] TODO-003（REQ-002、REQ-004）安全制約付きのタイトル取得を実装し、失敗時もURL保存を成立させる。
- [x] TODO-004（REQ-002、REQ-003）イベント単位の冪等な保存、保存結果に応じた返信を実装する。
- [x] TODO-005（REQ-001〜REQ-004）単体・境界テストと静的チェックを実行し、秘密情報・個人情報のログ出力がないことを確認する。
- [x] TODO-006（REQ-001〜REQ-004）組織管理の開発環境へマイグレーションと関数を適用し、実トークとDBの動作を確認する。

### 完了確認

- [x] TODO-007（REQ-001〜REQ-004）環境適用後の証跡を含めて要求・設計・TODO・差分・検証根拠を独立して照合し、`verification.md`を更新する。

### 完了確認後

- 設計・TODO・実装・検証の確認後にコミット前のユーザー確認を得る。コミット・push・PRは別途の合意とリポジトリ規約に従う。

## 完了条件・依存関係

次の表は各作業の完了条件、確認方法、依存関係を示す。TODO-007は完了確認自体であり、TODO-006以前の作業を循環依存させない。

| TODO     | 完了条件・検証方法                                                                                                                                                                                                                    | 依存先                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| TODO-001 | 正常なURL単独・文言付きURLをURLだけ抽出し、URLなし・複数URL・対象外イベントを保存せず期待する案内または無処理にするテストが成功する。                                                                                                 | 開始条件                     |
| TODO-002 | マイグレーションが主キー・URL・保存日時・nullableタイトル・送信者所有者・イベント識別子を定義し、イベント識別子に一意制約、URLに一意制約なし、RLS有効、公開ロールに行アクセス権限なしで適用できる。生成型と実装のスキーマが一致する。 | 開始条件                     |
| TODO-003 | titleあり、titleなし、通信失敗、禁止スキーム、禁止IP、危険なリダイレクト、サイズ超過、タイムアウトをテストし、許可されたケースではタイトル任意でURL保存できる。                                                                       | TODO-001                     |
| TODO-004 | 同一イベント再処理で一行、同一URLの新規イベントで別行となる。DB失敗で完了返信がなく、保存成功で完了返信がある。Reply API失敗後の再送挙動を確認し、本文・userId・replyToken等をログへ出さない。                                        | TODO-001、TODO-002、TODO-003 |
| TODO-005 | 関数のテスト・型チェック・lint等、変更に対応する既存コマンドが成功し、ログ・生成物・設定に秘密情報や個人情報が含まれない。実行したコマンドと結果を実施記録へ記載する。                                                                | TODO-001〜TODO-004           |
| TODO-006 | 非本番プロジェクトのマイグレーション適用、未認証ロールのアクセス拒否、実トークでURL単独・文言付きURL・複数URLの応答、保存結果と重複動作を確認する。秘密やトーク内容を証跡に残さない。                                                 | TODO-005                     |
| TODO-007 | 全REQの充足判定、TODOとREQの照合、差分・検証根拠・未解決課題・通過可否を`verification.md`に記録する。                                                                                                                                 | TODO-001〜TODO-006           |

## 実施記録

- 2026-12-03 TODO-006: `atoyomin-dev`（project-ref `xdtnuexahknmonzdmcub`）へ`20261202000000_create_articles.sql`を適用し、migration履歴で反映を確認した。`line-webhook`だけを`--use-api`でデプロイし、ACTIVE・version 6・`verify_jwt=false`を確認した。読み取り専用SQLでarticlesのRLS有効、anon/authenticatedのSELECT・INSERT不可、service_roleのSELECT・INSERT可を確認した。公開Webhookへ署名なし空eventsをPOSTし401を確認した。実LINEの1対1トークでURL単独・文言付きURL・複数URLを試し、利用者から全返信が期待どおりだったとの報告を受けた。読み取り専用SQLでURL単独・文言付きURLの2行、両行のタイトル`Example Domain`を確認し、複数URLのテストは保存されていないことを確認した。LINEユーザーIDやトーク本文は照会・記録していない。
- 2026-12-02 TODO-001: `webhook.ts`で署名検証後のuser発textイベントのみを処理し、URL単独・文言付きURLからURLを抽出する。URLなし・複数URLには案内を返信し、それ以外のイベントは無処理とする。`article_test.ts`と`webhook_test.ts`で抽出・対象判定を確認した。
- 2026-12-02 TODO-002: `20261202000000_create_articles.sql`で記事テーブル、イベント識別子の一意制約、RLS有効化、公開ロール権限の取消し、Edge Function用`service_role`のselect/insertを定義した。`database.types.ts`へ同じ列の型を追加した。`article_store.ts`は`SUPABASE_SECRET_KEYS`内のdefault secret keyだけを読み、サーバー側REST APIから保存する。フロントからEdge Functionコード・資格情報への参照がないことを差分とproduction buildで確認した。
- 2026-12-02 TODO-003: `article.ts`でHTTP(S)のみを許可し、全A/AAAA回答の公開IP判定、確認済みIPへのTCP接続、元ホスト名でのTLS検証、転送先ごとの再検証、最大3回の手動リダイレクト、5秒の処理期限、512 KiBの応答上限、16 KiBのヘッダー上限を実装した。タイトル抽出失敗時はnullを保存する。ユニットテストで禁止IPv4/IPv6・混在DNS応答・転送先・chunked・サイズ・timeoutを確認した。外部公開先への実接続は行っていない。
- 2026-12-02 TODO-004: `webhookEventId`をDB一意キーにして事前確認と競合時のignore-duplicates挿入を行う。同一イベントの再処理は再保存せずReply APIを再試行する。同一Webhook本文内の重複IDは一度だけ処理する。保存済みイベントの返信失敗は、恒久HTTP 4xxでは再配信を止め、一時HTTP 5xx・ネットワーク失敗・timeoutでは502を返して再配信可能にする。新規保存後の返信失敗も502とする。返信失敗ログはHTTP statusと固定イベント名だけで、本文・LINE userId・reply token・資格情報を含めない。
- 2026-12-02 TODO-005: Deno 2.9.6で`pnpm dlx deno fmt supabase/functions/line-webhook`、`pnpm dlx deno check --config supabase/functions/line-webhook/deno.json supabase/functions/line-webhook`、`pnpm dlx deno lint supabase/functions/line-webhook`、`pnpm dlx deno test --config supabase/functions/line-webhook/deno.json supabase/functions/line-webhook tools/line`を実行し、形式・型・lintが成功、19 passed / 0 failed（関数17件、LINEツール2件）。返信テストでは保存済みイベントのHTTP 400をack、HTTP 500・network failureを502として再配信可能にすることと、いずれも再保存しないことを確認した。`pnpm exec tsc -b`、`pnpm lint`、`pnpm build`も成功した。`pnpm format:check`は既存の多数のMarkdown・設定・ソースにも書式差分を報告したため、無関係な全体整形は行っていない。差分・テスト出力を点検し、実ユーザー情報・秘密値のログ出力はない。

## 残る課題

- 実LINEの同一Webhookイベント再配信を発生させた統合試験は未実施。DBのイベントID一意制約とローカルテストで重複保存を防ぐことを確認済み。
- 非公開IP・危険なリダイレクト先への実ネットワーク接続は試していない。拒否動作は隔離された自動テストで確認済み。

## 関連資料

- [要求書](requirements.md)・[設計書](design.md)
- [開発ワークフロー](../development/development-workflow.md)・[LINE開発環境の運用手順](../development/line-messaging-api.md)
- [設計規約](../conventions/design.md)・[ADR 0013](../adr/0013-authenticate-line-webhook-in-supabase-edge-function.md)・[ADR 0016](../adr/0016-relocate-line-webhook-to-organization-project.md)
