# 2026-12-03 の索引付き中間サマリ

TODO-013の通し分析で、3つの監査ログから7バッチに分けて抽出した28エピソードを保存する。完成した所見は[HTMLレポート](../../conversation-reviews/2026-12-03-codex-usage-indexed-reanalysis.html)を参照する。ここにあるファイルは、その所見を選ぶ前の中間成果である。

- `episodes.jsonl`: 統合済みの28エピソード。
- `index.jsonl`: 28エピソードの検索用索引。`summary_ref` が参照するバッチ別の `b*-episodes.jsonl` も併せて保存した。
- `intermediate-summary-review.md`: 人が読みやすい形にした中間サマリ。
- `checkpoint.json`、`batches.json`、`hashes.sha256`: 完了範囲、バッチ、入力ログの照合情報。
- `b*-index.jsonl`: 各バッチで作成した索引。`b003` は抽出件数0である。

一時作業領域にあった2026-12-03時点の成果物を、ユーザーの依頼により保存した。監査ログ全文や分析入力CSVは含めない。
