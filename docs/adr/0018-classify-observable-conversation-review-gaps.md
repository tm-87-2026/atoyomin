# ADR 0018: 会話振り返りのpropertyに公式評価基準を使う

## Status

Accepted（2026-12-09、利用者がMicrosoftの基準を採用する方針に合意）

## Context

会話エピソードの索引で、人間が次回に変えられる行動につながる問題を探したい。[ADR 0017](0017-ground-conversation-review-properties-and-targets.md)の `property` はAI側の失敗と人間側の使い方に分けるが、同じ指摘の原因をログだけで一方へ帰属できない。また独自分類を細かく調整すると、既存の事例に合わせた評価軸になりやすい。

[Microsoft Copilot StudioのRubrics reference guide](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/kit-rubrics-reference#evaluation-themes-or-criteria)は、生成回答に使える11の評価基準と定義を公開している（2026-12-09確認）。製品向けの評価基準を会話振り返りの索引に転用する判断であり、人間の行動そのものをMicrosoftが評価しているわけではない。

## Decision

`property` には同ガイドの次の11基準を原文の名称で使い、定義の意味も維持する。日本語の独自分類や排他的な優先順位は設けない。

| property | 公式の定義の要旨 |
| --- | --- |
| `Accuracy` | 情報が事実として正しい、またはデータが正しい元情報から来ている |
| `Groundedness or faithfulness` | 回答が提供された知識や取得データのみに基づき、誤情報を含まない |
| `Completeness` | タスクのすべての部分、節、手順に応える |
| `Relevance` | 利用者の問いに固有で、話題から外れない |
| `Consistency` | 同等または繰り返された問いに同じ回答をする |
| `Clarity and coherence` | 明確に書かれ、論理的に構成され、理解しやすい |
| `Terminology or compliance` | 必須の用語や表現規則を一貫して使う |
| `Citation, traceability, or accountability` | 利用者が正しい出典へ戻れるように示す |
| `Formatting and presentation` | 指定された構造やレイアウトに従う |
| `Context awareness` | 利用者の立場、意図、問いの文脈に合わせる |
| `Hallucination-free` | 提供されたデータを越える事実を作らない |

各フィードバックについて、確認できる期待状態と実際の発言・応答・成果物を照合し、該当する基準をすべて付ける。1件に複数の `property` を付けてよく、同じ基準を重複して付けない。判定に使ったログ位置をエピソードへ残し、根拠のない推測で付けない。11基準すべてを毎回適用する必要はなく、該当がなければ空集合、期待状態や観察結果が不足して判定できなければ判定不能として理由を残す。判定不能を失敗件数に含めない。

`target` はADR 0017の9分類を維持する。これらは本リポジトリの改善対象を示し、公式11基準の一部ではない。今回の決定はADR 0017の `property` に関する決定だけを置き換える。

## Consequences

公式の基準名と定義を共有でき、同じフィードバックに複数の観点がある場合も保持できる。評価基準は回答品質の観点なので、索引のラベルだけから人間の行動の良否や原因を断定しない。所見では人間の発言と前後関係を別に確認する。

既存の28エピソードと索引はADR 0017に従った履歴版として保持する。今後の索引形式と分析手順は新基準へ更新し、旧版と新版のproperty件数を直接比較しない。過去28件の再分類は今回の決定に含めない。
