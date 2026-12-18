# 記事要約でAIサービスを呼び出す方式の比較

## 目的と合意範囲

[Issue #95](https://github.com/tm-87-2026/atoyomin/issues/95)では、[親タスク #56](https://github.com/tm-87-2026/atoyomin/issues/56)で保存記事の要約を組み込む際に、各社の公式SDK（API呼び出しを補助するライブラリ）を使うか、標準の `fetch` でHTTP APIを直接呼ぶかを判断できるようにする。

2026-12-13には、サービス比較で挙がった4候補について、既存構成での両方式の違いと条件付きの推奨案を示す範囲で合意した。その後、記事要約には **Gemini 3.5 Flash-Lite を採用し、性能に懸念があれば Gemini 3.6 Flash へ移行する** 方針が決まった。[Issue #94 の決定](https://github.com/tm-87-2026/atoyomin/issues/94#issuecomment-7843458851)・[PR #101 の確認](https://github.com/tm-87-2026/atoyomin/pull/101#issuecomment-7843475444)

2026-12-18、記事要約の初版でGeminiをHTTP API経由で直接呼び出す方式について、ユーザーの承認を得た。[ADR 0019](../adr/0019-call-gemini-over-http-for-article-summaries.md)

以下は公式資料とリポジトリに基づく比較で、実サービスへの送信や動作・性能の測定は行っていない。

## 採用する呼び出し方式

**取得済みの本文を1回送り、短い要約を一括で返す初版では、Supabase Edge Functionから標準の `fetch` でGeminiのInteractions APIを呼ぶ。** 認証ヘッダー、APIリビジョン、結果の解析は自前で管理するが、必要な操作は1回のPOSTに限られる。追加パッケージなしで処理期限と送信回数を管理できる。SDKなら同じ操作で要約文を `output_text` から取り出せるため、応答を読み解くコードを減らせる。[Googleのテキスト生成例](https://ai.google.dev/gemini-api/docs/text-generation)

両モデルともこのAPIに対応している。モデルIDは関数側の設定に一か所だけ置き、初期値を `gemini-3.5-flash-lite` とする。要約品質に懸念が出たら、代表記事に同じ指示を与え、要点の取りこぼし・事実誤り、応答時間、1記事当たりの費用を比較する。移行時は `gemini-3.6-flash` に切り替える。切り替えは運用上の判断とし、個々の失敗時に別モデルへ自動再送する処理は設けない。[Interactions APIの対応モデル](https://ai.google.dev/gemini-api/docs/interactions#supported-models-agents)

生成途中から画面に表示するストリーミングや複数のAPI操作が必要になり、イベントの解析や型の維持が負担になる場合は、Geminiの公式SDKを優先して再検討する。採用条件は、対象バージョンがEdge Functionsで動作し、処理期限と再試行を制御できることとする。

## どこで誰の権限で呼ぶか

[アーキテクチャ](../architecture.md)、[Supabaseの利用方針](../development/supabase-features.md)、[設計規約](../conventions/design.md)に沿って、両方式に共通の流れを次のように提案する。

1. Reactはログイン中の利用者の認証情報と記事IDをSupabaseに送り、待機中・要約・失敗を表示する。AIサービスの認証情報は扱わない。
2. Edge Functionは認証情報から利用者を特定し、その利用者が対象記事を読めることを確認する。未認証、他人の記事、本文が取得できない場合はAIを呼ばない。URLだけから本文を取得する方法は別途検討する。
3. 外部送信が許される本文と要約指示だけをAIに渡す。APIキーやトークンは環境ごとに[関数のシークレット](https://supabase.com/docs/guides/functions/secrets)へ登録し、サーバーで読み取る。未設定なら送信しない。`VITE_` 変数には置かず、認証情報、記事本文、応答全文をログに残さない。
4. 関数内でサービス固有の応答を要約文またはアプリ共通の失敗理由に変換する。Reactに外部APIの生のエラーを返さない。

## SDKとHTTP直接呼び出しの設計方針

SDKも内部ではHTTP APIを呼ぶ。同じモデル、入力、生成設定なら、方式の判断材料はモデルの要約能力よりも、通信処理のどこをライブラリに任せ、どこをアプリで保守するかにある。Googleは一般に公式SDKを推奨している。今回の比較では、単発の要約で各方式に必要になる作業を示す。[GoogleのSDK利用方針](https://aistudio.google.com/docs/libraries)

| 観点     | 公式SDK                                                                                   | HTTP直接                                                                         |
| -------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 依存関係 | 選んだ1社のパッケージとその依存先を関数側で管理する。更新時に実行環境との互換性を確認する | AI用パッケージの追加は不要                                                       |
| 実装量   | クライアントの初期化が必要。型、認証処理、エラー変換を利用でき、通信部分は短くなる        | URL、ヘッダー、JSONの組み立て、状態コードの判定、応答の解析を自分で書く          |
| 保守     | APIの変更をSDK更新で取り込める一方、型や既定動作の変更にも追従する                        | 利用する操作だけを管理できる。仕様変更や想定外の応答をテストで検出する必要がある |
| 差し替え | 旧SDKの依存と呼び出しを入れ替える。固有の型や例外が画面まで漏れると修正が広がる           | 通信処理は共用できる。認証、送信内容、結果とエラーの読み取りは書き換える         |

どちらでも、本文を受けて要約文か失敗理由を返す関数に各社固有の処理を閉じ込めれば、React側を保ったまま差し替えられる。[Supabaseの依存管理](https://supabase.com/docs/guides/functions/dependencies)では関数ごとの `deno.json` が推奨される。npmから読み込めることだけでは、各SDKが本番の実行環境で動く保証にはならない。

SDKを使う場合は、型や例外を要約処理の内部でアプリの型に変換し、SDKのバージョンを固定する。更新時には実際のEdge Functions環境で、正常応答に加えて期限切れ時の送信回数を確認する。Interactionsでは一時障害の再試行と、生成を続けるための追加リクエストが別の仕組みなので、1回送信の方針を両方に適用する。[SDKの自動継続](https://googleapis.github.io/js-genai/release_docs/types/gaos_google-genai.AutomaticContinuationOption.html)

HTTPで直接呼ぶ場合は、利用する1操作の送信形式と応答の読み取りを一か所にまとめる。APIリビジョンを明示し、正常な要約、空の出力、途中終了、429を表す応答例でテストする。これにより、通信が成功しても要約が完成していない場合を判別できる。

## 当初の4候補の比較記録

当初はCloudflare Workers AIが暫定第一候補だった。サービス選定前の比較根拠として、次の表に各社のTypeScript向けSDKと、同じ操作をHTTPで行う場合の違いを残す。パスは各サービスのAPIに対するPOST先である。

| サービス              | 公式SDKと操作                                                                                                                                                    | HTTP直接で用意するもの                                                                                                                               | 判断に影響する点                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare Workers AI | [cloudflare](https://github.com/cloudflare/cloudflare-typescript) の [client.ai.run](https://developers.cloudflare.com/api/typescript/resources/ai/methods/run/) | [REST API](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) の `/client/v4/accounts/{account_id}/ai/run/{model}` とBearerトークン | モデル別の入力と結果を確認する。単一モデルならアカウントIDとモデル名を指定して直接呼べる                                                                                                          |
| Gemini API            | [@google/genai](https://github.com/googleapis/js-genai) の `ai.interactions.create`                                                                              | [Interactions API](https://ai.google.dev/gemini-api/docs/text-generation) の `/v1beta/interactions` と `x-goog-api-key`、`Api-Revision`              | SDKは本文を `output_text` で取得できる。直接呼ぶ場合は出力の構造を解析する。[既定で対話を保存する](https://ai.google.dev/gemini-api/docs/interactions)ため、単発要約では `store=false` を検討する |
| OpenAI API            | [openai](https://github.com/openai/openai-node) の `client.responses.create`                                                                                     | [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) の `/v1/responses` とBearerトークン                  | SDKは `output_text` で本文をまとめて取得できる。直接呼ぶ場合は `output` の先頭が本文とは限らず、種別を見て取り出す                                                                                |
| Claude API            | [@anthropic-ai/sdk](https://platform.claude.com/docs/en/api/sdks/typescript) の `client.messages.create`                                                         | [Messages API](https://platform.claude.com/docs/en/api/messages/create) の `/v1/messages` と `x-api-key`、APIバージョン指定                          | SDKはバージョンヘッダーを設定する。両方式で `content` のテキスト部分を選び、生成の停止理由を確認する                                                                                              |

## 失敗と待ち時間の扱い

費用の重複と長時間の待機を避けるため、初期案では1要求につき送信は1回とする。HTTP直接では `AbortController` で応答本文の読み取りまでに期限を設ける。SDKではタイムアウトと自動再試行を明示的に設定する。

上表のCloudflare、OpenAI、ClaudeのSDKは一部の失敗を既定で最大2回再試行するため、`maxRetries: 0` を指定する。Geminiは使用する版と操作で再試行と中断の挙動を確認し、送信回数を制御できない場合はHTTP直接を維持する。

- 入力不備や認証・権限エラーは再送せず、入力や設定を確認する。成功応答でも本文が空、生成拒否、途中終了の場合は完成した要約として扱わない。
- 429は短時間の制限と利用枠の消尽を区別する。後者は枠が回復するまで送信を止める。将来、一時的な制限や5xxに自動再試行を許すなら、サーバー側の一か所で待機指示、残り時間、回数上限を守る。
- 通信断やタイムアウトでは、先方で処理や課金が済んでいる可能性がある。画面からも自動再送せず、結果を確認できなかった旨を表示する。

## #56で決めること

1. Geminiへ送信できる記事の条件、対話の保存を無効にする設定（`store=false`）、適用されるデータ利用条件、対象記事の長さ、利用枠と費用を確認する。長文の分割が必要なら、1記事の送信回数と費用を見直す。
2. 一括応答でよいか、利用者が待てる時間と[関数の実行上限](https://supabase.com/docs/guides/functions/limits)に収まるかを確認する。ストリーミングなどが必要になった場合は、SDKを導入する利点を再評価する。
3. 処理期限、再送の可否、利用枠を使い切った際の扱いを決める。非本番環境では正常時の要約に加え、権限のない記事で送信されないこと、429や応答遅延で送信が重複しないことを確認する。
