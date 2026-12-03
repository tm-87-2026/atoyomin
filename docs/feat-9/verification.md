# 記事保存機能の独立検証

Issue #9の要求・設計・TODOと実装差分、TODO-001〜006のローカルおよび非本番環境の証跡を照合した。非本番環境での実操作結果はTODO-006の実施記録と運用者の報告を根拠とし、個人IDやトーク本文は検証記録へ転記していない。

## 判定

**開発環境の受け入れ条件はPass。** 要求されたURL保存経路、記事情報、返信、権限、署名拒否、タイトル取得をローカル検査と非本番環境で確認した。LINEによる同一イベントの再配信を発生させる実トーク試験は未実施だが、WebhookのイベントID一意制約、ローカルの重複処理テスト、PostgreSQL上の制約確認で冪等性を裏付けている。この実再配信経路だけは実測していない。

対象プロジェクトはSupabase `atoyomin-dev`、project-ref `xdtnuexahknmonzdmcub`。Issue #66の記録により非本番の開発用プロジェクトであることを確認した。対象関数は`line-webhook`、ACTIVE version 6、`verify_jwt=false`。

## 要求の照合

| 要求 | 判定 | 根拠 |
| --- | --- | --- |
| REQ-001 URL受付 | Pass | 実際の1対1トークでURL単独、文言付きURL、複数URLを試し、運用者から期待どおりの返信を確認したとの報告がある。`article_test.ts`と`webhook_test.ts`でも抽出と複数URL拒否を確認した。 |
| REQ-002 DB保存 | Pass | 非本番DBの読み取り専用照会で検証用URL `https://example.com/?feat9-check=20261203-a` と `...-b` の2行があり、いずれもtitleが`Example Domain`であることを確認した。`...-c`の行はない。マイグレーションは主キー、URL、nullable title、保存日時、送信者ID、イベントID一意制約を定義する。URLに一意制約はない。 |
| REQ-003 保存結果返信 | Pass | 実トークの返信は運用者の報告で確認した。保存後にタイトルがDBへ入ったことから、Edge Functionから外部ページを取得して記事を保存する経路も実環境で成立した。DB失敗やReply失敗の分岐はローカル自動テストで確認した。 |
| REQ-004 正当な保存とアクセス制限 | Pass | 非本番Webhookへ署名なしの空イベントをPOSTすると401。DB照会でRLS有効、anon/authenticatedのSELECT・INSERTなし、service_roleのSELECT・INSERTありを確認した。SSRF対策とログ秘匿はコードレビュー・境界テストで確認し、実環境では公開HTTPSページの取得を確認した。 |

## TODOの照合

| TODO | 判定 | 根拠 |
| --- | --- | --- |
| TODO-001 | 完了 | URL単独、文言付き、URLなし・複数URLの抽出・応答をテストし、実トークでもURL単独、文言付き、複数URLの返信を確認した。 |
| TODO-002 | 完了 | Migration `20261202000000_create_articles.sql`適用済み。RLS、各DB roleの権限を読み取り専用SQLで確認した。生成型とストアの列も一致する。 |
| TODO-003 | 完了 | IP・リダイレクト・サイズ・timeout境界をローカルでテストした。実環境でHTTPS公開先からタイトルを取得し、保存したことを確認した。 |
| TODO-004 | 完了 | 同一イベントの重複処理と別イベントの保存をローカルテストで確認した。イベントID一意制約も適用済み。実LINE再配信による統合確認は未実施で、下記の残る制約に記載する。 |
| TODO-005 | 完了 | 19件のDenoテスト、Deno check/lint/fmt、`pnpm lint`、`pnpm build`が成功した記録を確認した。 |
| TODO-006 | 完了 | 開発用SupabaseへのMigration・関数適用、role権限、署名拒否、実トーク3シナリオ、保存行とタイトルを確認した。実LINE再配信試験のみ未実施。 |
| TODO-007 | 完了 | 本書で要求・設計・実装・全証跡を独立照合した。 |

## 環境適用と実トークの証跡

- Supabase migration `20261202000000`は対象開発プロジェクトに適用済み。
- `line-webhook`はACTIVE version 6で、`verify_jwt=false`。署名なしの`{"events":[]}`へのPOSTは401を返した。
- 読み取り専用SQLで`articles`のRLSが有効、anon/authenticatedのSELECT・INSERT権限がなく、service_roleにSELECT・INSERT権限があることを確認した。
- 運用者が公式アカウントとの1対1トークでURL単独、文言付きURL、複数URLを試し、期待どおりの返信を確認したと報告した。
- 読み取り専用照会で`...-a`と`...-b`の2行と両方の`Example Domain`タイトルを確認した。`...-c`は保存されていなかった。ユーザーIDとメッセージ本文は照会していない。
- タイトルが保存されたため、Edge Runtimeから公開HTTPSサイトへ接続するタイトル取得経路も実環境で動作した。

## 自動検査の記録

TODO-005の実施記録では次の検査が成功している。今回の更新時点でアプリケーションソースに追加変更はない。

- `pnpm dlx deno test --config supabase/functions/line-webhook/deno.json supabase/functions/line-webhook tools/line` — 19 passed、0 failed。関数17件、LINEツール2件。
- Deno check、lint、fmt — すべて成功。
- `pnpm exec tsc -b`、`pnpm lint`、`pnpm build` — すべて成功。
- `git diff --check` — 成功。

ローカルのReply再処理テストでは、保存済みイベントのHTTP 400を恒久失敗としてackし、HTTP 500とネットワーク失敗を一時失敗としてHTTP 502にする。いずれも再保存しない。Reply timeoutは通常経路のテストと一時失敗の例外処理で確認されている。

## 重点レビュー

### イベント重複とReply失敗

独立レビューで、保存済みイベントへのReply失敗をすべて成功扱いする欠陥を発見した。修正後は恒久HTTP 4xxをackし、一時HTTP 5xx、ネットワーク失敗、timeoutではWebhookを再試行可能にする。自動テストで恒久・一時失敗の応答と再保存されないことを確認した。

実LINEの再配信を使ったReply API失敗からの回復は未実測である。重複排除はDBの`webhook_event_id`一意制約とローカルテストで確認しており、通常の重複保存リスクを抑える実装になっている。

### SSRF防御

実装はHTTP(S)以外を拒否し、DNSのA/AAAA回答とリダイレクト先を検証し、非公開・特殊用途IPへの接続を拒否する。確認済みIPへ直接接続し、HTTPSでは元ホスト名のTLS検証を行う。転送回数、応答サイズ、処理時間を制限する。禁止アドレス、混在DNS回答、危険な転送先、サイズ、timeoutはモックでテストした。実環境では公開HTTPSサイトの取得だけを確認し、非公開宛先への実接続は行っていない。

### SQL権限とRLS

`articles`はRLS有効で、anon/authenticatedにはSELECT・INSERT権限がなく、service_roleには必要なSELECT・INSERT権限がある。これらはMigration適用後の読み取り専用SQLで確認済み。RLS policyは作らず、関数のサーバー専用資格情報による操作に限定する。

### ログと検証記録

Webhook、Reply、記事保存の失敗ログは固定イベント名とHTTP statusのみを出力し、本文、LINE user ID、reply token、資格情報をログ呼び出しへ渡さない。監査記録`docs/audit/feat-9.jsonl`も値を露出しない方法で項目名とパターンを確認し、秘密値、LINE user ID、reply tokenに該当する形式は検出されなかった。含まれるURLはGitHub originのみだった。実トークの本文や個人IDを記録・照会していない。

## 残る制約

- 実LINEの同一Webhookイベント再配信を故意に発生させた統合試験は行っていない。DB一意制約とローカルテストでは同じイベントの二重保存を防げることを確認している。
- 不正な署名のHTTP応答、グループ・room等の対象外イベントはローカルテストで検証した。非本番実環境では署名なしPOSTを確認した。
- 外部HTTPの禁止宛先は隔離されたモック境界で検証している。実環境で危険な宛先へ接続する試験は行っていない。

これらの残る制約に重大な未充足はないと判定する。開発環境で要求された通常の保存・返信、DB保存、権限、署名拒否、タイトル取得は確認済みであり、Issue #9の開発環境受け入れをPassとする。
