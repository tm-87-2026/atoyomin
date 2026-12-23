# AIサービスを差し替えられる設計方針の完了確認

## 基本情報

- 対象Issue: #96
- 確認日: 2026-12-23（Asia/Tokyo）
- 状態: 通過
- 確認担当: 完了確認担当サブエージェント
- 入力: [要求書](requirements.md)・[設計書](design.md)・[TODO](todo.md)

## 確認対象

`docs/96` のHEAD `9f5d107` と作業ツリーを確認した。HEADはローカル`main`より進んでおり、今回の#96変更は未コミットの`docs/architecture.md`、未追跡の[恒久方針](../architecture/generative-ai.md)と[ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)、`docs/docs-96/`の文書である。既存の未追跡`docs/audit/docs-96.jsonl`は確認対象の実装差分から除き、変更していない。

## 要求の確認

全要求について、合意済み要求と実際の文書を照合した結果を示す。

| 要求ID | 判定 | 実際の変更・検証根拠 |
| --- | --- | --- |
| REQ-001 | 充足 | [恒久方針](../architecture/generative-ai.md#機能とプロバイダーの境界)が目的別の入力・結果、関数型契約、ハンドラーからの引数注入、ユースケースとプロバイダー関数の責務を区別する。プロバイダー固有形式は各関数内に閉じる。 |
| REQ-002 | 充足 | [失敗・利用制限・ログ](../architecture/generative-ai.md#失敗利用制限ログ)が認証、制限、クォータ、タイムアウト、不正応答等を分類し、利用者向け案内と許可項目から組み立てる運用ログを分ける。 |
| REQ-003 | 充足 | [設定](../architecture/generative-ai.md#設定と初版の呼出し)がサーバー側の`AI_PROVIDER`、`AI_MODEL`、Secretと検証責務を定め、[変更手順](../architecture/generative-ai.md#サービスモデルを変更する手順)がサービス・モデルごとの変更箇所と機能検証対象を列挙する。 |
| REQ-004 | 充足 | [全体アーキテクチャ](../architecture.md#領域別の設計方針)から恒久方針へ到達できる。Supabase側配置と共通層を固定しない方針は[設計規約](../conventions/design.md)・[バックエンド方針](../architecture/backend.md)と整合し、境界の判断と理由はAcceptedの[ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)にある。 |

## TODOの照合

完了確認前の全TODOについて、完了条件、対応要求、実施記録と実差分を照合した結果を示す。

| TODO | 対応要求 | 判定と根拠 |
| --- | --- | --- |
| TODO-001 | REQ-001〜004 | 充足。恒久方針に関数型契約、注入、設定、失敗、安全なログ、変更手順があり、設計書の責務分担と一致する。 |
| TODO-002 | REQ-004 | 充足。`docs/architecture.md`に恒久方針への相対リンクが追加され、参照先の存在を独立に確認した。 |
| TODO-003 | REQ-001、REQ-003、REQ-004 | 充足。ADR 0020と恒久方針の関数型契約、選択関数、ハンドラー注入、プロバイダー知識の隔離、Supabase側配置が一致する。初版のGeminiと`fetch`はADR 0019の判断として扱う。 |
| TODO-004 | REQ-001〜004 | 充足。設計書の4代表シナリオを上記の要求別根拠で確認した。対象文書の相対リンクと秘密値検査も成功した。 |

TODO-005は本確認で扱う。TODO-006・007は確認後のコミット・PR手続きであり、通過条件に含めない。

## 検証結果

- 合意済みの要求・設計・TODO、恒久方針、ADR 0020、全体・バックエンドアーキテクチャ、設計規約を目視照合した。TODOの実施記録だけを根拠にせず、文書本文を確認した。
- Node.jsで変更対象のMarkdown文書にある相対リンクの参照先を検査し、欠落はなかった。外部URLの到達性と見出しアンカーの解決は検査していない。
- `git diff --check`は成功した。ただし未追跡文書はこのコマンドの対象外であり、別途本文を目視確認した。
- 変更対象の文書に対してAPIキー・秘密鍵の典型的な文字列パターンを`rg`で検索し、該当はなかった。任意形式の秘密値が存在しないことまで保証する検査ではない。
- 本Issueは設計文書のみを変更する。生成AIの実行、切替、失敗分類のコードテスト・実測は未実施であり、#12等の実装時に行う。

## 残る課題

なし。具体的な契約フィールド、表示文言、品質判定、および実装時のテストは#12等の担当範囲である。

## 判定

通過。REQ-001〜004とTODO-001〜004の完了条件に不足は見つからなかった。これは文書設計の確認結果であり、コミット・push・PR作成の許可ではない。

## 関連資料

- [要求書](requirements.md)・[設計書](design.md)・[TODO](todo.md)
- [恒久方針](../architecture/generative-ai.md)・[全体アーキテクチャ](../architecture.md)
- [ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)・[ADR 0019](../adr/0019-call-gemini-over-http-for-article-summaries.md)
