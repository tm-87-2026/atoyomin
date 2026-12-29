# SupabaseとCloudflare Pagesのセットアップ

Issue #47の最小アプリケーションを準備した時点の設定記録です。現在のアプリではログインが必要で、接続確認は管理者画面から行います。共有環境の更新には[認証・LINE紐付け・記事一覧の反映手順](line-link.md)を使ってください。

## 初期版の構成

ReactとViteでビルドした静的ファイルをCloudflare Pagesから配信します。ブラウザはSupabase Data APIへ直接接続し、`public.app_status`の接続確認用レコードだけを読み取ります。

`app_status`はRLSを有効にし、`anon`と`authenticated`へ`SELECT`だけを明示的に許可します。書込み権限は付与しません。認証、ユーザー固有のデータ、URL保存機能はこの最小構成に含めません。

## ローカルでアプリを起動する

1. 依存関係をlockfileどおりに導入します。

   ```sh
   pnpm install --frozen-lockfile
   ```

2. 環境変数のテンプレートをコピーします。

   ```sh
   cp .env.example .env.local
   ```

3. `.env.local`にSupabase Dashboardの値を設定します。

   ```dotenv
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
   ```

   Publishable keyはブラウザで使う公開前提の値です。Secret keyや`service_role` keyは設定・共有しません。

4. 開発サーバーを起動し、表示されたURLを開きます。

   ```sh
   pnpm dev
   ```

## データベースを準備する

Supabaseのスキーマ変更はDashboardで直接変更せず、`supabase/migrations/`のSQLとして管理します。

1. Supabaseへログインし、作成済みプロジェクトをリンクします。

   ```sh
   pnpm supabase login
   pnpm supabase link --project-ref <project-ref>
   ```

2. PRプレビューに必要なDB変更は、[プレビュー向けDBマイグレーションのSkill](../../.agents/skills/preview-db-migrations/SKILL.md)に従い、配信済みの版と接続先を照合して適用の要否を判断します。LINEの設定と動作確認は[反映前の確認と反映順](line-link.md#反映前の確認)に従います。利用者登録だけの場合はリンクまでで止めます。
3. 登録した管理者でログインし、管理者画面の「接続確認」で接続結果を確認します。

ローカルのSupabaseスタックを使う場合はDocker互換ランタイムを起動してから`pnpm supabase start`を実行します。マイグレーションを最初から検証するには`pnpm supabase db reset`を使います。

## Cloudflare Pagesへデプロイする

Cloudflare DashboardでPagesプロジェクトを作成する際の設定を示します。

| 項目                   | 値                    |
| ---------------------- | --------------------- |
| Git repository         | `tm-87-2026/atoyomin` |
| Production branch      | `main`                |
| Framework preset       | React (Vite)          |
| Build command          | `pnpm run build`      |
| Build output directory | `dist`                |

Cloudflare Workers & Pages GitHub Appのリポジトリアクセスは、`tm-87-2026/atoyomin`だけに限定します。

初期版ではPagesプロジェクトのProductionとPreviewに次の変数を設定しました。今回の開発用プレビューでは[開発環境の設定](line-link.md#反映前の確認)をPreviewにだけ適用します。

| 変数                            | 値                       |
| ------------------------------- | ------------------------ |
| `VITE_SUPABASE_URL`             | Supabase Project URL     |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable key |

これらはViteによりブラウザ用のビルドへ埋め込まれます。Secret keyや`service_role` keyをPagesの環境変数に設定してはいけません。

反映後、プレビューのURLを開き、ログインと管理者画面での接続確認を試します。

## LINEを接続する

テキストの受信と確認返信は[LINE Messaging APIの接続手順](line-messaging-api.md)で準備します。LINEの秘密情報はSupabaseのサーバー専用Secretsへ登録し、Pagesや`VITE_`変数へ入れません。外部環境の確認と設定は同手順の設定前確認を満たしてから行います。

## 今後の運用

`main`へのマージでマイグレーションを自動適用する場合は、`supabase/`をGitHubへコミットした後にSupabaseのGitHub integrationを有効にします。現在は、マイグレーション適用を担当者が明示的に実行します。
