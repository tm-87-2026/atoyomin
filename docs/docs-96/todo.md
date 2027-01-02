# AIサービスを差し替えられる設計方針のTODO

## 基本情報

- 対象Issue: #96
- 状態: 合意済み
- 合意日・対象: 2026-12-23（Asia/Tokyo）、設計書・TODO全体とADR 0020の判断。要求書全体は2026-12-13（Asia/Tokyo）に合意済み
- 入力: [要求書](requirements.md)・[設計書](design.md)

## 開始条件

設計書・TODO全体と[ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)の判断は合意済み。文書変更なので、[設計書の代表シナリオ](design.md#検証方針)を実作業前の確認基準とする。

## 作業一覧

### 完了確認前

- [x] TODO-001（REQ-001、REQ-002、REQ-003、REQ-004）: 生成AI連携の恒久方針を作成する。
- [x] TODO-002（REQ-004）: 全体アーキテクチャから恒久方針を参照する。
- [x] TODO-003（REQ-001、REQ-003、REQ-004）: 恒久方針とADR 0020の判断を照合する。
- [x] TODO-004（REQ-001〜REQ-004）: 代表シナリオとリンク・用語・秘密情報の扱いを照合する。

### 完了確認

- [x] TODO-005（REQ-001〜REQ-004）: 別工程で要求・設計・TODOと実差分を照合し、`verification.md`へ判定を記録する。

### 確認後の手続き

- [ ] TODO-006（REQ-004）: ユーザーのコミット了承後、文書変更をコミット・pushする。
- [ ] TODO-007（REQ-004）: 別途PR作成の了承後、PRを作成する。

## 完了条件・依存関係

作業ごとの判定基準と依存先を次に示す。

| ID | 完了条件・検証方法 | 依存先 |
| --- | --- | --- |
| TODO-001 | 関数型契約・引数による注入・設定・失敗・差替の影響が要求IDに対応し、既存のサーバー実装・規約と矛盾しない。設計書と目視照合 | 設計・TODO合意 |
| TODO-002 | `docs/architecture.md`から恒久方針へ到達できる。相対リンク確認 | TODO-001 |
| TODO-003 | 恒久方針の境界がAcceptedのADR 0020と一致する。判断と理由を照合 | TODO-001 |
| TODO-004 | 設計書の4シナリオを文書・ADRで確認し、リンクと秘密値不在を検査 | TODO-001〜003 |
| TODO-005 | 全REQ・TODO-001〜004の差分と根拠を照合し通過可否を記録 | TODO-004 |
| TODO-006 | ステージ差分と日本語のConventional Commitsメッセージが一致し、作業ブランチへpush済み | TODO-005、コミット了承 |
| TODO-007 | PR内容と対象差分が一致 | TODO-006、PR作成了承 |

## 実施記録

- TODO-001: [恒久方針](../architecture/generative-ai.md)に関数型契約・ハンドラーからの引数注入、サーバー側設定、分類済み失敗と安全なログ、サービス・モデル差替手順を記載した。設計書の責務分担と[設計規約](../conventions/design.md)を目視照合し、矛盾は見つからなかった。
- TODO-002: [全体アーキテクチャ](../architecture.md#領域別の設計方針)に恒久方針への相対リンクを追加し、参照先の存在を確認した。
- TODO-003: [ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)の関数型契約、選択関数、ハンドラーからの注入、プロバイダー固有知識の隔離、Supabase側配置と恒久方針を照合し、一致を確認した。初版のGemini・`fetch`は[ADR 0019](../adr/0019-call-gemini-over-http-for-article-summaries.md)の既決事項として区別した。
- TODO-004: [設計書の4つの代表シナリオ](design.md#検証方針)を恒久方針とADRで目視照合した。機能とプロバイダーの境界、認証失敗・制限・タイムアウト・不正応答の分類と利用者／運用者向け情報、サービス／モデル変更時の設定・実装・機能検証、既存方針との参照関係を確認した。変更文書の相対リンクは存在を検査し、実際の秘密値を記載していないことを確認した。
- TODO-005: [完了確認書](verification.md)でREQ-001〜004とTODO-001〜004の実差分・根拠を独立に照合し、通過と判定した。相対リンクと`git diff --check`も確認した。

## 残る課題

なし。TODO-006以降の手続きは未着手。

## 関連資料

- [要求書](requirements.md)・[設計書](design.md)
- [ADR 0020](../adr/0020-isolate-generative-ai-providers-behind-server-contract.md)
- [開発ワークフロー](../development/development-workflow.md)
