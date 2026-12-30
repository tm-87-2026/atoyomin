# あとよみん（atoyomin）

あとで読みたいURLを保存し、一覧・整理・閲覧するWebアプリケーションです。

## 現在の状況

事前登録した利用者がメールのワンタイムコードでログインし、LINEとの紐付け後に保存した自分の記事を確認できます。本人と管理者が紐付けを解除できます。読了状態の管理は未実装です。

このブランチの実装は非本番での検証用です。[開発環境への反映・操作手順](docs/development/line-link.md)と[検証済みの範囲と残る課題](docs/feature-92/todo.md#実施記録)を参照してください。

## 採用技術

開発と配信には次の技術を使います。

| 用途                 | 技術                                                         |
| -------------------- | ------------------------------------------------------------ |
| フロントエンド       | React・Vite・TypeScript                                      |
| バックエンド         | Supabase（PostgreSQL・認証・必要に応じてEdge Functionsなど） |
| フロントエンドの配信 | Cloudflare Pages                                             |
| パッケージ管理       | pnpm                                                         |
| 標準開発環境         | Dev Containers                                               |

採用理由と運用方針は[設計上の意思決定](#設計上の意思決定)に記録しています。

## 開発環境

開発ツールはDev Container内で利用します。Node.jsやpnpmをホストOSへ直接インストールする必要はありません。

### 必要なもの

- Git
- Docker互換ランタイム（Docker Desktopなど）
- Visual Studio CodeとDev Containers拡張機能
- Windowsの場合はWSL2

### 起動手順

1. `git clone --recurse-submodules <リポジトリURL>` でクローンします。WindowsではWSL2内に配置します。既存のクローンでは `git submodule update --init --recursive` で参照資料を取得します。
2. Docker互換ランタイムを起動します。
3. リポジトリをVS Codeで開きます。
4. コマンドパレットから`Dev Containers: Reopen in Container`を実行します。
5. コンテナ内のターミナルで、開発ツールを確認します。

   ```sh
   node --version
   pnpm --version
   ```

[Dockerfile](.devcontainer/Dockerfile)ではNode.js 22、pnpm 10.12.4、Deno 2.5.6を指定しています。
[Dev Container設定](.devcontainer/devcontainer.json)では、Vite開発サーバー用のポート5173を転送し、ESLint・Prettier・CodexのVS Code拡張機能を導入します。Supabaseローカル検証用にDocker-in-Docker Featureを設定しており、反映にはコンテナの再構築が必要です。
[GitHub 認証](docs/development/github-authentication.md)には、DevcontainerでのGitHub への認証方法を記載しています。
[GitHub APIの設定手順](docs/development/github-api.md)には、agentにIssue・PR・Projectsの捜査権限を渡す手順を記載しています。

### アプリケーションを起動する

LINEの設定・検証は[LINE Messaging APIの接続手順](docs/development/line-messaging-api.md)を参照してください。

Supabaseを含むセットアップ手順は[SupabaseとCloudflare Pagesのセットアップ](docs/development/supabase-cloudflare-pages.md)を参照してください。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

ローカルでは `http://127.0.0.1:5173/` を開きます。設定したSupabaseへ接続するため、本番の接続先や秘密情報は使いません。ログイン操作で実際にメールが送信されます。LINEからの返信リンクは開発用プレビューを開きます。

型チェック、テスト、ビルドとLintは次のコマンドで実行します。

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

LINE連携の解除や通信障害時の表示を確認するには、別途Chromiumのブラウザテストを実行します。架空の認証・API応答を使うため、Supabaseの設定やメール受信は不要です。初回とPlaywrightの更新後は、対応するChromiumを準備してください。

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:browser
```

Linuxで共有ライブラリが不足する場合は、OSのパッケージを追加できる環境で `pnpm exec playwright install-deps chromium` を実行します。

### コード・設定・文書の書式を揃える

リポジトリ全体の対象ファイルの書式を確認するには `pnpm format:check` を実行します。対象ファイルをまとめて整形するには `pnpm format` を実行します。VS Codeで保存時にPrettierを使う場合も、対象ファイルに適用します。

両コマンドは [共有設定](.prettierrc.json) と [除外設定](.prettierignore) を読み込みます。TypeScript、JavaScript、CSS、HTML、JSON、YAML、Markdownなど、Prettierが対応するファイルが対象です。

- pnpmとDev Containersのロックファイルは、それぞれのツールが生成します。
- 会話の監査ログと復元記録、監査ログの更新処理が使う中間データは、その記録を保持するため除外します。
- `supabase/functions/line-webhook/` と `tools/line/` は、LINE WebhookのDeno整形タスクで確認します。
- `references/` は外部参照資料とその取得・更新手順を置くため除外します。
- [`.gitignore`](.gitignore) に記載したビルド出力や一時ファイルなども除外されます。`src/lib/database.types.ts` は、[生成後にPrettierで整形する手順](docs/development/app-users.md#隔離環境で再現する)があるため対象に含めます。

改行コードは、ファイル内でLFまたはCRLFに揃っていればどちらでも確認できます。`pnpm format` は既存の改行コードを維持し、混在している場合は最初の改行に合わせます。

## 開発用の利用者登録

`atoyomin-dev` で自己登録を禁止したままメール認証を試すには、[利用者の事前登録手順](docs/development/create-user.md)に従って、管理担当者が `pnpm user:create` を実行します。続いて[利用者台帳と管理権限の設定](docs/development/app-users.md)を行います。

## リポジトリ構成

```text
.devcontainer/  開発コンテナの定義
.agents/skills/ 開発作業で利用するスキル
src/            Reactアプリケーション
supabase/       マイグレーション・サーバー関数
docs/adr/      設計・技術選定の意思決定記録
references/    外部の参照資料（取得・更新手順はreferences/README.md）
AGENTS.md      リポジトリ共通の作業規約
README.md      プロジェクトの概要と開発環境の案内
```

## 設計上の意思決定

実装・レビュー時の初期方針は[アーキテクチャドキュメント](docs/architecture.md)を参照してください。

- [ADR 0001: Dev Containersを標準開発環境にする](docs/adr/0001-dev-containers-as-standard-development-environment.md)
- [ADR 0002: バックエンドサービスにSupabaseを採用する](docs/adr/0002-use-supabase-for-backend-services.md)
- [ADR 0003: フロントエンドの配信にCloudflare Pagesを採用する](docs/adr/0003-use-cloudflare-pages-for-frontend-hosting.md)
- [ADR 0004: WebフロントエンドにReact・Vite・TypeScriptを採用する](docs/adr/0004-use-react-vite-and-typescript-for-the-web-frontend.md)
- [ADR 0005: JavaScriptの依存関係をpnpmで管理する](docs/adr/0005-manage-javascript-dependencies-with-pnpm.md)

- [ADR 0013: 実装を通じてアーキテクチャを具体化する](docs/adr/0013-evolve-architecture-through-implementation.md)

- [ADR 0014: フロントエンドを機能単位で配置する](docs/adr/0014-organize-frontend-by-feature.md)

## 開発時の規約

変更前に[AGENTS.md](AGENTS.md)を確認してください。ブランチ運用、コミット、ドキュメントの管理方針を定めています。

アプリケーションの実装・レビューでは[コーディング規約](docs/conventions/coding.md)、[設計規約](docs/conventions/design.md)、画面の基準をまとめた[デザインシステム](docs/design-system.md)を参照してください。Pythonコードには[Pythonコードの記述規約](docs/conventions/python-documentation.md)を適用します。
