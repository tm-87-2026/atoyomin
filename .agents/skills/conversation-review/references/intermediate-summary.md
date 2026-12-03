# 索引付き中間サマリ

大量の会話ログを一度に読み込まず、別セッションでも分析を再開できるよう、選択したフィードバックの連鎖を中間サマリへ保存する。中間サマリは完成所見ではなく、後続分析が再読対象を選ぶための根拠候補である。

## エピソード

1件のエピソードは、人間がCodexの成果へ指摘した時点から始める。その指摘を受けたCodexの対応と、対応に対する人間の反応を同じエピソードへ含める。承認、修正版を前提とした次工程への進行、作業中断、無関係な依頼への移行、反応なしのいずれかで終える。

エピソードはJSON Linesで1行1件とし、次のキーと入れ子構造をそのまま使う。別名や省略形を作らない。

```json
{"episode_id":"ep-0001","target_context":"タスクを知らない人が指摘を理解できる2〜4文。実現したいこと、採った手段、成果物の役割、指摘に関係する特徴を書く。","feedback_rounds":[{"human_feedback":{"summary":"指摘の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":10}},"codex_action":{"type":"substance_changing_revision","summary":"指摘を受けた対応の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":11}},"human_reaction":{"type":"explicit_approval","summary":"対応への反応の要約","source_turn":{"path":"docs/audit/example.jsonl","session_id":"session-id","line":12}}}],"source_turns":[{"path":"docs/audit/example.jsonl","session_id":"session-id","line_start":10,"line_end":12}]}
```

`source_turn` は単一発言を指し、`path`、`session_id`、正整数の `line` だけを持つ。複数のCodex発言が一つの対応を構成する場合も、対応を代表する最後の発言を `codex_action.source_turn` に置き、全範囲は `source_turns` に残す。会話全文や引用は複製しない。

Codexの対応種別は `substance_preserving_revision`、`substance_changing_revision`、`explanation` のいずれかとする。人間の反応は `explicit_approval`、`accepted_and_continued`、`partial_approval`、`revision_requested`、`clarification_requested`、`indeterminate` のいずれかとする。

## 索引

索引もJSON Linesで1行1件とし、次の構造を使う。詳細を複製しない。

```json
{"episode_id":"ep-0001","branch":"example/1","path":"docs/audit/example.jsonl","session_id":"session-id","properties":["過剰生成・過剰設計"],"target":"作業計画・進行","codex_action_types":["substance_changing_revision"],"final_reaction":"explicit_approval","summary_ref":"episodes.jsonl#ep-0001"}
```

`properties` は[ADR 0017](../../../../docs/adr/0017-ground-conversation-review-properties-and-targets.md)で定めた問題の性質を配列で持つ。複数指定は各分類を人間の指摘から独立して説明できる場合だけ許可する。`target` はADR 0017で定めた、指摘対象となった成果物または活動とする。

既知のpropertyへ一致しないが、人間の指摘後の修正と承認または継続を確認できるものは `team_emergent` とする。AI側の失敗と人間側の不足を区別できない場合は、推測でどちらかへ分類せず `indeterminate` とする。

## バッチと再開

1バッチは最大100発言かつ本文40,000文字を初期値とし、境界の前後2発言を重ねる。バッチを読み終えたら、エピソードと索引をアクセス制限した作業ディレクトリへ原子的に保存し、対象ログのパス、SHA-256、完了範囲、次の開始位置をチェックポイントへ記録する。

次のバッチは新しいCodexセッションで開始できる。再開時は処理済みの原文を読み直さず、チェックポイントと索引を読み、必要な中間サマリだけを選ぶ。全中間サマリも一括では読まない。境界の重複から生じた同じエピソードは `source_turns` で統合する。全対象の完了とレポート保存後に作業ディレクトリを削除する。
