# AIサービスとモデルの比較・選定の完了確認

## 基本情報

- 対象Issue: #94
- 確認日: 2026-12-12
- 状態: 確認済み
- 確認担当: 完了確認サブエージェント
- 入力: [要求書](requirements.md)、[比較資料](comparison.md)、[再調査案](reassessment.md)、[ADR 0018](../adr/0018-evaluate-workers-ai-for-article-summaries.md)

## 確認対象

ブランチ `docs/94` の `origin/main` に対する未追跡の上記4文書を確認した。非実装タスクのため、設計書・TODOは作成していない。[開発ワークフロー](../development/development-workflow.md)とリポジトリ共通規約も確認した。

## 要求の確認

次の表は、要求ごとの資料と判定を示す。公開情報の整理の充足と、実サービスでの採用判断は区別する。

| 要求ID  | 判定 | 実際の変更・検証根拠                                                                                                                                                              |
| ------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-001 | 充足 | 比較資料「用途と評価条件」は日本語を含む記事本文の短い要約、評価項目、未決条件を示す。                                                                                            |
| REQ-002 | 充足 | 比較資料と再調査案はClaudeを含む4候補の仕様、料金、無料枠、データ利用を整理し、品質・速度・失敗率は未測定と明記する。利用量の仮定と確認日を示し、実測の条件は後続検証に記載する。 |
| REQ-003 | 充足 | 比較資料とProposedのADRは、Workers AIを暫定第一候補、Geminiを条件付きの代替候補とし、選定理由と再評価条件を示す。OpenAI・Claudeも比較候補に残し、採用は未決である。               |

## TODOの照合

非実装タスクとして専用TODOはない。上記の要求と実際の資料を照合した。

## 検証結果

- 要求書、比較資料、再調査案、ADRを照合した。低使用量・無料枠重視の条件の下、Workers AIを暫定第一候補、Geminiを条件付き代替候補とする理由と、利用量・記事長の仮定、データ利用の未決事項、再評価条件は文書間で整合する。無料枠の根拠と概算は再調査案に示され、実際の資格・割当・消費量は未確認とされている。以前確認した再調査案の合意状態の不一致は修正されている。
- 公開情報の主要条件を2026-12-12に公式資料と照合した。[Claudeのモデル仕様](https://platform.claude.com/docs/en/models/haiku-5-5/overview)・[料金と無料枠](https://platform.claude.com/docs/en/about-claude/pricing)・[保持](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)、[Workers AI料金](https://developers.cloudflare.com/workers-ai/platform/pricing/)、[Gemini料金](https://aistudio.google.com/docs/pricing)、[OpenAIモデル仕様](https://developers.openai.com/api/docs/models/gpt-6-luna)・[条件付き無料枠](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai)に照らし、比較資料と再調査案の主な仕様・料金・無料枠の記載を確認した。
- 4,000入力・500出力トークンの仮定で料金例を再計算し、月90回のWorkers AI約$0.207、Gemini約$0.221、OpenAI・Claude各$0.0585が表示の丸めの範囲で一致することを確認した。Workers AIの1日3回約627 Neuronsも公開単価からの概算として一致する。
- 実サービスへの送信、課金、記事要約の品質・応答時間・失敗率の測定は行っていない。公開仕様は要約品質や実際の利用可能枠を証明しない。

## 残る課題

採用前に、記事送信の権利と利用条件、無料枠の対象資格・実消費、使用量・予算、無料枠超過時の方針、品質・待ち時間の基準を決める必要がある。比較資料に記載した同条件の評価は、対象記事・送信先・保持条件・回数・費用上限を整理してから実施する。料金と提供条件は利用直前に再確認する。

## 判定

通過。合意された公開情報の調査と、現時点の条件に基づく暫定候補の整理について要求を満たしている。品質・応答時間・失敗率は未測定であり、候補の順位はこれらの優劣を示さない。実サービスでの適合性確認と採用決定は後続の判断事項であり、この判定は採用や公開操作の承認を意味しない。

## 関連資料

[要求書](requirements.md)、[比較資料](comparison.md)、[再調査案](reassessment.md)、[ADR 0018](../adr/0018-evaluate-workers-ai-for-article-summaries.md)。
