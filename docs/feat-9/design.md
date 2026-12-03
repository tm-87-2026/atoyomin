# 記事保存機能の設計

## 基本情報

- 対象Issue: [#9](https://github.com/tm-87-2026/atoyomin/issues/9)
- 状態: 合意済み
- 合意日・合意対象: 2026-12-02、設計全体（要求書の初版方針を含む）
- 正とする要求書: [記事保存機能の要求](requirements.md)（合意済み）

## 設計の概要

### 全体構成

LINE公式アカウントから受け取った通知を既存のSupabase `line-webhook` Edge Functionで検証し、対象テキストを解析して記事情報を保存する。保存行はLINE送信者ごとに所有者を記録し、保存後にのみLINEへ結果を返信する。ブラウザのアプリ認証を介さず、DBへは関数のサーバー側権限でアクセスする。

### 主要な設計判断と採用理由

- ログインとアカウント紐付けを省き、LINE送信者IDを所有者として保存する。今回合意された開発用1対1トークの動作確認を成立させつつ、#20の認証設計と独立させる（[所有権とアクセス制御](#所有権とアクセス制御req-004)）。
- Webhookのイベント識別子で同一通知の再配信を一件に冪等化し、同じURLを新たなメッセージで送った場合は別行にする。URL単位の一意制約を設けず、利用者の再保存を許容する（[保存と重複排除](#保存と重複排除req-002req-003)）。
- 1通中のHTTP(S) URLが0件または複数件なら保存せず案内を返す。1メッセージを1記事に対応させる合意済み初版方針を維持する（[メッセージ解析と返信](#メッセージ解析と返信req-001req-003)）。
- タイトル取得は保存の必須条件にせず、失敗時もURLを保存する。任意の外部サイトへ接続する処理はサーバー側で制限を課して実装する（[タイトル取得](#タイトル取得req-002req-004)）。

### 適用条件と運用上の制約

- 対象は組織管理の開発用Supabaseプロジェクトに配置された既存Webhookと、公式アカウントの1対1トークに限る。本番公開やグループ・複数人トークは含めない。
- LINE署名検証は通知元を確認するもので、送信者のアプリ認証にはならない。所有者はLINEのuserIdであり、後日アプリユーザーと紐付ける場合は別途設計する。
- データベースへの書き込みに使う特権資格情報は関数内だけに置く。ブラウザから記事テーブルへ直接アクセスさせず、RLSを有効化し、公開ロールへ権限を与えない。
- 同期Webhook処理の範囲で保存とReply API呼び出しを行う。保存成功後に返信が失敗すると記事は残り、LINE再配信時には重複排除のため再保存・再返信されない可能性がある。実装時にLINE再配信設定とイベント再試行条件を確認し、この制約を動作確認する。

### 成立を確認した根拠と限界

- [既存Webhook](../../supabase/functions/line-webhook/webhook.ts)は未加工本文で署名を検証した後、`source.type === 'user'`かつテキストのイベントに返信する。署名検証、Reply API通信、失敗時の秘匿ログに関する既存テストがある。
- [ADR 0013](../adr/0013-authenticate-line-webhook-in-supabase-edge-function.md)は当該関数でJWT検証を無効にしLINE署名を検証する方針をAcceptedとしている。[ADR 0016](../adr/0016-relocate-line-webhook-to-organization-project.md)と[LINE運用資料](../development/line-messaging-api.md)は組織管理の開発プロジェクトへの配置と実トークの既存確認を記録している。
- 現行マイグレーションには接続確認用`app_status`のみがあり、記事テーブル・LINE送信者所有権・DB接続・タイトル取得・重複排除の実装はない。設計時点でSupabaseの対象環境を操作したり、LINEの現行再配信挙動を実測したりしていない。
- LINE公式資料では、同じイベントの再配信時も`webhookEventId`とreplyTokenは変わらず、replyTokenは一度だけ使用できる。再配信されたreplyTokenも、未使用であれば条件付きで利用できるが、イベント発生から20分経過後は使えない。再配信は2xx以外の応答を条件に行われるが、回数・間隔は非公開で到達保証もない（[Webhook受信と再配信](https://developers.line.biz/en/docs/messaging-api/receiving-messages/)、[Messaging APIリファレンス](https://developers.line.biz/en/reference/messaging-api/)）。
- Supabase Edge Functionsでは`SUPABASE_SECRET_KEYS`からサーバー専用secret keyを取得できる。DenoはDNS解決、TCP接続、既存TCP接続上のTLS開始と元ホスト名による証明書検証を提供する（[Supabase Function Secrets](https://supabase.com/docs/guides/functions/secrets)、[Deno Network API](https://docs.deno.com/api/deno/network/)）。
- API仕様とランタイムAPIから実装方式を確認した段階であり、Supabase開発環境上での権限・ネットワーク動作は未実測である。これらはローカルテストと非本番環境適用で検証する。

### 人間の判断に関わる未決事項

- なし。要求書に記録されたログイン不要・LINE送信者ごとの所有、複数URLの拒否、Webhook同一通知の冪等化、同一URLの再送保存、開発用公式アカウント限定の初版方針を設計へ反映した。

## 詳細設計

### 成果物・変更範囲

- `supabase/functions/line-webhook/`のイベント処理を記事保存の入口へ拡張し、既存の署名検証と依存注入可能なfetch境界を維持する。
- 新しいマイグレーションで記事テーブル、主キー、URL、タイトル（nullable）、保存日時、LINE送信者ID、Webhookイベント識別子を定義する。イベント識別子に一意制約を置いて同じイベントの再処理を防ぎ、URLには一意制約を置かない。
- DB型生成が既存運用で必要な場合は生成型を更新する。特権DB資格情報を使うサーバー専用クライアントを用意し、`VITE_`変数やフロントエンドバンドルへ混入させない。
- 既存関数だけを対象に組織管理の開発用プロジェクトへデプロイし、マイグレーションを非本番DBへ適用する。本番環境・Cloudflare Pages・アカウント認証方式は変更しない。

### 所有権とアクセス制御（REQ-004）

各保存行にはLINE送信者IDを所有者として記録する。この初版ではアプリのログインIDとの対応を作らない。ブラウザからテーブルを直接公開せず、RLSを有効化してanon/authenticatedに記事行を読書きするポリシーを付けない。Edge Functionはサーバー専用資格情報で必要な挿入・イベント重複確認だけを行い、受信したLINE userIdは署名検証済みイベントから取得する。

### メッセージ解析と返信（REQ-001、REQ-003）

署名検証後、既存対象と同じ1対1のuser発textイベントだけを処理する。本文中のHTTPまたはHTTPS URLを抽出し、1件なら候補として受け付ける。0件の場合はURLの送信を案内し、2件以上の場合は1件ずつ送る案内を返す。共有文の余分な文言を保存URLに含めない。

LINE通知内の複数イベントはそれぞれ独立して処理する。無効な署名は現行どおり本文解析、保存、返信の前に拒否する。入力不正・保存失敗時には固定の保存完了文を返さず、受け付け条件または保存失敗を伝える。DB挿入が成功した場合だけ保存完了返信を行う。返信API失敗は保存失敗として扱わず、ログに本文・userId・replyToken・資格情報を残さない。

### 保存と重複排除（REQ-002、REQ-003）

イベント識別子を一意キーとして保存前に重複を判定する。既に処理済みのイベントは二重挿入しない。初回イベントの保存が成功したときのみ完了返信する。同じURLでも別のLINEイベント識別子で届いた送信は別レコードとして保存する。保存日時はDB側のUTC時刻を既定値にする。処理済みイベントの再配信では記事を追加せず、届いたreplyTokenで返信を再試行する。replyTokenが既に使用済み・期限切れなら返信を完了できないため、重複イベントは保存済みとして応答し、LINE側の再配信を止める。

イベント識別子を記事行の一意キーとして使い、記事の保存と重複排除を同一行で原子的に成立させる。処理済みイベントでは保存を省いてreplyTokenで返信を再試行する。replyTokenはDBへ保存しない。

### タイトル取得（REQ-002、REQ-004）

URLのHTMLからtitleを取得できた場合に保存し、取得失敗やタイトル不在はnullとしてURL保存を継続する。外部通信はサーバー側で行い、HTTP(S)以外を拒否する。各接続先のA/AAAAレコードを解決し、loopback・private・link-local・予約済みIPを含む場合は接続を拒否する。確認した公開IPへTCP接続し、その接続上で元ホスト名によるTLS検証を行ってDNS再解決による宛先変更を防ぐ。リダイレクトは自動追従せず、各転送先を同じ手順で検証する。応答待ち時間、リダイレクト回数、本文サイズを制限する。HTML全文は保持せず、title抽出用に必要な範囲だけ読む。

### 検証方針

次の確認で要求の成立を判定する。自動テストはモック通信と架空値で行い、LINE userId、本文、replyToken、秘密値を記録しない。

- 署名なし・不正署名は保存・返信の通信を行わず拒否される。user以外、text以外、グループ・roomイベントは保存対象にならない。
- URL単独と文言付きURLはURLだけが保存される。URLなしと複数URLは保存されず、各案内が返る。
- タイトル取得成功時はタイトルを保存し、失敗時もURL・保存時刻・主キーを持つ行が作成される。
- DB保存失敗で完了通知が送られず、保存成功後のみ完了通知が送られる。Reply API失敗を含む場合に記事データと再処理の挙動を確認する。
- 同じイベントを再度処理しても一行、同じURLの新規イベントでは二行になる。
- URL取得処理はprivate/loopback/link-localの宛先、禁止スキーム、危険なリダイレクト、過大応答、遅延応答を拒否または中断する。
- マイグレーション適用後、anon・authenticatedから他人のデータを含む記事テーブルへの直接読み書きが拒否され、Edge Functionのサーバー処理だけが必要な書き込みを行える。
- 開発環境の実トークでURL単独、文言付きURL、複数URL、保存失敗案内を確認し、DBでは架空または安全な検証記事の行と重複結果を確認する。運用手順に従い、個人データやトーク内容を検証記録へ残さない。

自動テストと実トーク・DB確認は別の根拠として記録し、実トーク確認は開発環境に限る。DNS解決・リダイレクト対策の自動試験は実装方式とEdge Runtimeの制約を確認後に判定する。

### 未決事項

実装・検証を妨げる人間判断はない。技術調査で確定すべき事項を以下に示す。いずれも初版方針を変えず、実装と検証の方法を選ぶための調査である。

- Supabase Edge Functionの型付きDB接続とsecret key取得は、現行の公式手順に合わせ、ローカルテスト・非本番環境で確認する。
- DenoのDNS・TCP・TLS APIが実行環境で利用できることをローカルテストで確認する。接続先のIP分類とHTTP応答の上限処理を実装で検証する。
- URL抽出規則（句読点等の終端除去、URL中の括弧等）をテスト可能なルールとして定める。実際の共有テキスト例を用いる場合は、本文やユーザー識別情報を記録しない。

## 関連資料・判断記録

- [要求書](requirements.md)・[TODO](todo.md)
- [LINE受信・確認返信の既存実装](../../supabase/functions/line-webhook/webhook.ts)・[LINE開発環境の運用手順](../development/line-messaging-api.md)
- [LINE Webhook再配信](https://developers.line.biz/en/docs/messaging-api/receiving-messages/)・[LINE Reply API](https://developers.line.biz/en/reference/messaging-api/)・[Supabase Edge Function Secrets](https://supabase.com/docs/guides/functions/secrets)・[Deno Network API](https://docs.deno.com/api/deno/network/)
- [設計規約](../conventions/design.md)・[アーキテクチャ](../architecture.md)
- [ADR 0002: Supabase](../adr/0002-use-supabase-for-backend-services.md)・[ADR 0013: LINE署名検証](../adr/0013-authenticate-line-webhook-in-supabase-edge-function.md)・[ADR 0016: 組織管理プロジェクトへの再配置](../adr/0016-relocate-line-webhook-to-organization-project.md)
- 技術選定を記録するADRは設計・TODOへの合意後にProposed案として作成する。
