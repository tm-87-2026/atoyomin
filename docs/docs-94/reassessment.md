# 低使用量と無料枠を重視した再調査案

## 位置付け

2026-12-12に公開情報を再確認した案である。[比較資料](comparison.md)と[ADR 0018](../adr/0018-evaluate-workers-ai-for-article-summaries.md)に反映した変更案の根拠であり、採用決定ではない。Claudeの追加と低使用量・無料枠重視の要求は合意済みである。実サービスの利用、課金、記事の送信、品質・速度の測定は行っていない。無料枠の継続期間は、終了日が明示されていないものを永続保証とみなさない。

## 追加条件と比較方法

使用量は多くない見込みで、無料枠を重視する。具体的な回数は未決のため、1日3回、月30日で90回、1回あたり入力4,000・出力500トークンを比較例とする。これは同じトークン数を仮定した概算で、モデルごとにトークン化は異なる。推論を含む出力が500トークンを超える場合、再試行、利用の集中、他機能との枠共有は別途影響する。今回の日本語記事要約の品質、時間、失敗率は未測定である。第三者の公開評価と用途への限界は[比較資料](comparison.md#公開評価から分かることと限界)に示す。

次の表は4候補の無料枠と課金前提を示す。個別の適格性や実際の上限はアカウント・プロジェクトの確認が必要である。

| API・モデル | 無料枠、期間と制限 | 課金とデータ利用 |
| --- | --- | --- |
| [Cloudflare Workers AI / Llama 3.3 Fast](https://developers.cloudflare.com/workers-ai/platform/pricing/) | Workers Freeでも全モデル共通で日10,000 Neurons、UTC 0時に更新。終了日は明記されていない。対象モデルは[有料必須モデル一覧](https://developers.cloudflare.com/workers-ai/platform/pricing/)に含まれない。タスク・モデル別の[レート制限](https://developers.cloudflare.com/workers-ai/platform/limits/)あり。 | 無料枠超過にはWorkers Paid（月額基本料金別）が必要。無料枠の超過時にFreeではエラー。通常の状態を持たない推論は処理後に入出力を保持せず、学習にも使わない。ただし法令等の例外と、ログ等の別条件がある（[データ利用](https://developers.cloudflare.com/workers-ai/platform/data-usage/)）。 |
| [Gemini Developer API / 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) | 標準テキスト入出力は無料。終了日は明記されていない。RPM（毎分リクエスト）、入力TPM（毎分入力トークン）、RPD（毎日リクエスト）の具体的上限は公開の公式一覧では確認できず、[AI Studio](https://aistudio.google.com/rate-limit)で対象プロジェクトの値を確認する。RPDは米国太平洋時間の深夜に更新。キー単位ではなくプロジェクト単位で制限。 | 無料枠では入力・出力が製品改善に使われ得る。Freeは有効なプロジェクトまたは無料試用が条件で、一部に本人確認が必要。[有料枠](https://ai.google.dev/gemini-api/docs/billing)は課金設定が必要で、前払いの場合は最低$5、後払いの場合は有効な課金アカウントの連携が必要。無料枠超過から自動で無料のまま利用し続けられる保証はない。 |
| [OpenAI API / GPT-6 Luna](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai) | 一般に使える無条件の無料枠は確認できない。一部組織にはデータ共有への同意を条件とする日次無料トークンがあり、本モデルは対象。Buildは同グループ合計25万、Launch/Growは100万トークン／日、UTC 0時更新。対象資格は設定画面で確認が必要。終了時は30日前に通知とされる。 | 共有枠には正の残高が必要、超過したリクエスト全体は通常課金。共有データは評価・学習に使われ得る。通常APIは既定では学習に使わない。[新規アカウントの前払い](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing)は最低$5で、日本で2026-11-13以降に購入したクレジットは180日で失効。無料クレジットの一律付与は確認できない。 |
| [Claude API / Claude Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing) | 無料枠・セルフサービス試用・新規無料クレジットはない。有料のMax、Ultra、Teamには月次APIクレジット、企業向けには営業への試用相談がある。通常APIは組織・モデル別の[レート制限](https://platform.claude.com/docs/en/api/rate-limits)を受ける。 | 原則として最低$5の前払い。API入出力は通常30日以内に削除され、法令・ポリシー等の例外がある（[保持](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)）。[既定では学習に使わない](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)が、フィードバックや明示的な同意に例外がある。 |

### Geminiの提供状況と無料枠の確認範囲

[公式モデル仕様](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)はモデルID `gemini-3.5-flash-lite` とAPI向け仕様を掲載し、[料金表](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)は標準入出力のFree Tierを掲載している。公開資料上は提供対象だが、対象プロジェクトでのアクセスや実際の割当は未確認であり、API呼び出しによる稼働確認はしていない。

具体的な無料上限について、[公式レート制限文書](https://aistudio.google.com/docs/rate-limits)はRPM・入力TPM・RPDの各制限とAI Studioの個別表示を案内するが、このモデルのFree Tier共通値を公開本文に示していない。各値を同時に満たす必要があり、いずれかを超えると制限エラーになる。対象プロジェクトの画面で3値と残量を確認するまで、1日3回の例が無料枠内とは断定できない。

[対応地域](https://aistudio.google.com/docs/available-regions)に日本は含まれるが、[利用規約](https://aistudio.google.com/docs/terms)はEEA・スイス・英国のユーザーへAPIクライアントを提供する場合、有料サービスのみを認める。アクセス元だけでなく提供先も確認する。無料サービスの入力・出力は製品改善に使われ、人手によるレビューの対象となり得るため、記事の権利と送信条件を確認する。有料枠の通常利用は改善に使わないが、保持条件は別途確認する。

Claude Haiku 5.5は[テキスト生成、100万トークンのコンテキスト、最大128,000出力トークン](https://platform.claude.com/docs/en/models/haiku-5-5/overview)に対応する。10万入力トークン以下の標準単価は入力$0.10・出力$0.50／100万トークンで、これを超える入力では単価が上がる。モデルの推奨用途や速度の宣伝は日本語要約品質・実応答時間の証明ではない。

## 費用の例と判断への影響

次の表は上記の月90回の仮定における標準料金の概算を示す。無料枠が適用されない場合のモデル推論費用であり、税、再試行、検索やインフラ料金、前払残高の失効を含まない。

| 候補 | 無料枠なしの月額例 | 無料枠を重視した評価 |
| --- | ---: | --- |
| Workers AI / Llama 3.3 Fast | 約$0.207 | 1回あたり約$0.002298、公開価格と1,000 Neurons = $0.011の換算から約209 Neurons、1日3回で約627 Neuronsと概算。ほかの利用がなければ日10,000枠内の見込みだが、実計測ではなく保証できない。24,000トークンの入力長制約に注意。 |
| Gemini / 3.5 Flash-Lite | 約$0.221 | 無料枠内なら$0。ただし実際の割当・適格性と、製品改善への利用が許容されるか未確認。 |
| OpenAI / GPT-6 Luna | $0.0585 | 条件付き共有枠の対象なら$0になり得るが、残高と対象資格、データ共有が必要。従来資料の「無料API枠なし」は無条件の枠についての記述として修正が必要。 |
| Claude / Haiku 5.5 | $0.0585 | 無条件の無料枠なし。小額でも前払いと残高の有効期限に留意する。 |

利用量が少ない場合は、単価よりも無料枠、データの使用条件、前払いと失効、日内の集中が重要になる。**現時点の暫定第一候補はWorkers AI / Llama 3.3 Fastとする。** 上記の仮定では無料枠内に収まる見込みがあり、通常の状態を持たない推論では本文を学習に使わないためである。記事が24,000トークンのコンテキストに収まり、無料枠内で運用できることを仮定している。実際の記事長と消費量、記事の製品改善への利用許容は未決であり、学習利用を避けることが確定要件という意味ではない。

長い記事への対応を優先し、製品改善への利用を許容できる場合はGeminiを代替候補とする。Geminiの実際の割当と地域条件は確認前である。OpenAIとClaudeも有料を含む比較候補に残し、OpenAIの条件付き無料枠とClaudeの有料サブスクリプション特典は対象資格を確認する。品質・速度・失敗率は未測定であり、この順位は採用決定ではない。品質、待ち時間、長文や利用条件が合わない場合は再評価する。

## 要求・ADRへの影響案

- REQ-002にはClaudeの追加と低使用量・無料枠重視の条件を反映し、合意済みである。具体的な使用量、無料枠超過時の方針とデータ利用の許容は未決である。
- REQ-003の初期候補を見直し、比較資料とProposedのADR 0018に、Claudeを含む候補、条件付き無料枠、暫定第一候補の選定理由を反映した。Accepted ADRの変更ではない。
- 判断前に、月間・日間の利用量、無料枠を超えたときの停止か課金か、記事の製品改善への利用許容、必要な記事長、品質・待ち時間の基準を確認する。課金設定、APIへのデータ送信、試用は行っていない。
