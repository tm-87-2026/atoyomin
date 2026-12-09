# あとよみん（atoyomin）

あとで読みたいURLを保存し、一覧・整理・閲覧するWebアプリケーションです。
ユーザー認証、保存URLの管理、読了状態の管理を想定し、将来的にはLINE連携も検討しています。

## 現在の状況

画面は架空データによる記事一覧のローカル検証用です。実際の保存記事は取得しません。LINEの署名検証と接続確認用の固定返信を実装しています。非本番の公開環境で署名検証と1対1トークの確認返信を検証済みです。検証結果と未実施事項は[LINE Messaging APIの接続手順](docs/development/line-messaging-api.md)を参照してください。認証、保存URL、読了状態、LINEアカウント紐付けは未実装です。

## 採用技術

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

記事一覧の検証はローカルのループバック `http://127.0.0.1:5173/` で行います。ポート転送やトンネル、公開環境への配信は行わないでください。Dev Containerの自動ポート転送が有効な場合は無効にしてから検証します。架空データだけを使い、認証・LINE紐付け・本人データの保護は未実装です。

型チェック、テスト、ビルドとLintは次のコマンドで実行します。

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm lint
```

Prettierは、VS Codeで保存すると整形されます。変更を確認するときは次を実行します。整形が必要な場合は`pnpm format`を実行します。

```sh
pnpm format:check
```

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
