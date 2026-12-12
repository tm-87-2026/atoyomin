# 索引付き中間サマリ

大量の会話ログを一度に読み込まず、別セッションでも分析を再開できるよう、選択したフィードバックの連鎖を中間サマリへ保存する。中間サマリは完成所見ではなく、後続分析が再読対象を選ぶための根拠候補である。

## エピソード

1件のエピソードは、人間がCodexの成果へ指摘した時点から始める。その指摘を受けたCodexの対応と、対応に対する人間の反応を同じエピソードへ含める。承認、修正版を前提とした次工程への進行、作業中断、無関係な依頼への移行、反応なしのいずれかで終える。

エピソードはJSON Linesで1行1件とし、次のキーと入れ子構造をそのまま使う。別名や省略形を作らない。

```json
{"episode_id":"ep-0001","target_context":"タスクを知らない人が指摘を理解できる2〜4文。実現したいこと、採った手段、成果物の役割、指摘に関係する特徴を書く。","feedback_rounds":[{"human_feedback":{"summary":"指摘の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":10},"property_assessment":{"status":"classified","properties":["Completeness","Citation, traceability, or accountability"],"evidence_turns":[{"path":"docs/audit/example.jsonl","session_id":"session-id","line":10},{"path":"docs/audit/example.jsonl","session_id":"session-id","line":11}],"reason":"要求された手順の欠落と出典へ戻れない点を確認"}},"codex_action":{"type":"substance_changing_revision","summary":"指摘を受けた対応の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":11}},"human_reaction":{"type":"explicit_approval","summary":"対応への反応の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":12}}}],"source_turns":[{"path":"docs/audit/example.jsonl","session_id":"session-id","line_start":10,"line_end":12}]}
```

`source_turn` は単一発言を指し、`path`、`session_id`、正整数の `line` だけを持つ。複数のCodex発言が一つの対応を構成する場合も、対応を代表する最後の発言を `codex_action.source_turn` に置き、全範囲は `source_turns` に残す。会話全文や引用は複製しない。

Codexの対応種別は `substance_preserving_revision`、`substance_changing_revision`、`explanation` のいずれかとする。人間の反応は `explicit_approval`、`accepted_and_continued`、`partial_approval`、`revision_requested`、`clarification_requested`、`indeterminate` のいずれかとする。

## 索引

索引もJSON Linesで1行1件とし、次の構造を使う。詳細を複製しない。

```json
{"episode_id":"ep-0001","branch":"example/1","path":"docs/audit/example.jsonl","session_id":"session-id","properties":["Completeness","Citation, traceability, or accountability"],"property_schema_version":2,"target":"作業計画・進行","codex_action_types":["substance_changing_revision"],"final_reaction":"explicit_approval","summary_ref":"episodes.jsonl#ep-0001"}
```

`property_schema_version: 2` は[ADR 0018](../../../../docs/adr/0018-classify-observable-conversation-review-gaps.md)の公式11基準を表す。各 `human_feedback.property_assessment` で、期待状態と実際の応答・成果物を照合する。`properties` には該当する基準名を原文のまま重複なしで記録する。複数該当すればすべて付け、`evidence_turns` に判定に使った原文位置を1件以上残し、`reason` に判断理由を書く。索引の `properties` は各指摘の基準を出現順に重複なく並べたものとする。`target` は[ADR 0017](../../../../docs/adr/0017-ground-conversation-review-properties-and-targets.md)の9分類を維持する。

判定状態は `classified`（1件以上該当）、`none`（照合したが該当なし）、`indeterminate`（期待状態や観察結果の不足で判定不能）のいずれかとする。後二者の `properties` は空配列にし、理由と確認できた原文位置を残す。判定不能を失敗件数へ含めない。`Accuracy` は検証できる事実の正しさ、`Groundedness or faithfulness` は提供資料との整合、`Hallucination-free` は提供データを越える事実の創作をそれぞれ確認できる場合に限る。`Consistency` には同等または反復された問いの比較が必要である。`Terminology or compliance` は必須用語・表現規則、`Formatting and presentation` は指定構造・レイアウト、`Citation, traceability, or accountability` は出典へ戻る手段をそれぞれ確認する。基準の有無だけから人間側の原因や良否を決めない。

2026-12-03の既存28件は版番号と `property_assessment` を持たないADR 0017の履歴版として保存・読取を続ける。新旧の `properties` 件数を合算・直接比較しない。既存28件を今回再分類しない。

## バッチと再開

1バッチは最大100発言かつ本文40,000文字を初期値とし、境界の前後2発言を重ねる。バッチ別の詳細と索引は `<ブランチ名>-bNNN-episodes.jsonl`、`<ブランチ名>-bNNN-index.jsonl` と名付ける。`bNNN` は分析全体でのバッチ番号とし、ブランチ名の `/` はファイル名では `-` に置き換える。索引の `summary_ref` は実際の詳細ファイル名を参照する。バッチを読み終えたら、エピソードと索引をアクセス制限した作業ディレクトリへ原子的に保存し、対象ログのパス、SHA-256、完了範囲、次の開始位置をチェックポイントへ記録する。

次のバッチは新しいCodexセッションで開始できる。再開時は処理済みの原文を読み直さず、チェックポイントと索引を読み、必要な中間サマリだけを選ぶ。全中間サマリも一括では読まない。境界の重複から生じた同じエピソードは `source_turns` で統合する。全対象の完了後、検証済みの詳細・索引・チェックポイントと索引の参照先を対応するレポートの成果物ディレクトリへ保存する。レポートと中間成果物の保存が成功してから、一時作業ディレクトリを削除する。
