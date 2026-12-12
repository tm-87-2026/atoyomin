# ADR 0018: 記事要約の無料枠を重視して初期候補を検討する

## Status

Proposed（2026-12-12）。低使用量・無料枠重視に基づく暫定選定案であり、採用は未承認。

## Context

保存記事の要点を短時間で把握するため、記事要約の候補を絞る。使用量は多くない見込みで無料枠が重要だが、具体的な利用量、記事の送信と製品改善への利用の許容、日本語要約の品質や応答時間は未確定である。

[比較資料](../docs-94/comparison.md)と[再調査案](../docs-94/reassessment.md)でOpenAI GPT-6 Luna、Gemini 3.5 Flash-Lite、Workers AI Llama 3.3 Fast、Claude Haiku 5.5を比較した。2026-12-12確認の[Workers AI料金](https://developers.cloudflare.com/workers-ai/platform/pricing/)によると日10,000 Neuronsの無料枠があり、[データ利用条件](https://developers.cloudflare.com/workers-ai/platform/data-usage/)では通常の状態を持たない推論の本文を学習に使わず、処理後には保持しない。ただし例外やログ等の別条件がある。[Gemini料金](https://aistudio.google.com/docs/pricing)にも無料枠があるが、無料枠ではデータが製品改善に使われ得る。OpenAIにはデータ共有と正の残高を条件とする無料枠があり、Claudeには無条件のAPI無料枠はない。

## Decision

現時点の暫定第一候補としてWorkers AI / Llama 3.3 Fastを評価する案とする。比較例の低使用量では無料枠内に収まる見込みがあり、通常の状態を持たない推論では本文を学習に使わないためである。記事が24,000トークンのコンテキストに収まり、無料枠内で運用できると仮定する。製品改善への利用許容は未決であり、学習利用を避けることを確定要件とはしない。長い記事を優先し、製品改善への利用を許容できる場合はGemini 3.5 Flash-Liteを代替候補とし、OpenAIとClaudeも有料を含む比較候補に残す。採用前に実際の消費量、記事の送信条件、品質・応答時間と入力長の適合を確認する。

## Consequences

低使用量では無料枠内に収まる可能性があるが、日別の集中と他機能の利用に左右される。Workers AIの入力長は24,000トークンで、長文の扱いが課題となる。今回の日本語記事要約の品質・速度・失敗率は未測定であり、[公開評価の参考値](../docs-94/comparison.md#公開評価から分かることと限界)から採用適合を判断できない。無料枠超過時の方針、データ利用と保持条件、使用量、品質または提供条件が変われば再評価する。
