# Prettierの整形チェックを正常化するための設計

## 基本情報

- 対象Issue: [#100](https://github.com/tm-87-2026/atoyomin/issues/100)
- 状態: 合意済み
- 合意日・合意対象: 2026-12-29、設計書・TODO全体
- 正とする要求書: [要求書](requirements.md)（2026-12-29、全体合意済み）

## 設計の概要

### 全体構成

リポジトリルートの `.prettierrc.json` で共有書式を定義し、`.prettierignore` で他のツールが書式を管理するファイルと外部資料を除外する。`pnpm format` と `pnpm format:check` は同じ設定で同じファイルを走査し、READMEから設定と使い方を確認できるようにする。既存の対象ファイルはロックファイル指定のPrettierで整形する。 [設定と適用範囲](#共有する書式と適用範囲)

### 主要な設計判断と採用理由

- 現行のアプリケーションで主に使われているダブルクォート、セミコロンあり、2スペースインデントを採用し、レビュー時に整形差分と内容の変更を見分けやすくする。Markdownの段落内では既存の行折り返しを維持する。 [設定値](#共有する書式と適用範囲)
- Denoの整形タスクが走査する範囲を除外し、各ツールが担当する書式を一つに定める。生成ファイルは生成元の書式を優先し、既存の手順でPrettierによる後処理を行うDB型はその手順に従う。 [除外一覧](#共有する書式と適用範囲)
- ファイル内で統一されているLFとCRLFの両方を受け入れる。Gitのチェックアウト設定が異なる環境でも同じコマンドを使え、改行の種類だけを変える一括差分を避けられる。作業ツリーでファイルごとの改行が異なる場合は、それぞれの改行を保持する。 [改行の扱い](#改行コードの前提)

### 適用条件と運用上の制約

`pnpm install --frozen-lockfile` で導入したPrettierを使う。対象ファイルの整形をまとめて行うと対象の手元の変更も整形されるため、初回整形と意図的な不整形の検証は、無関係な変更や環境設定を含まない隔離したコピーで行う。 [検証方針](#検証方針)

### 成立を確認した根拠と限界

- ロックファイルと同じPrettier 3.10.3で、現在の作業ツリーには72件の指摘があった。対象候補のDB型、DenoのTypeScript、pnpmのロックファイルが指摘に含まれていた。現作業ツリーにはLFとCRLFの両方があり、ローカルの `node_modules` にはPrettier 3.9.10が入っている。
- Prettier 3.10.3で `endOfLine: "auto"` を使ったサンプルでは、内容が整形済みのLFとCRLFがいずれもチェックを通過した。同じファイル内で改行が混在したサンプルと、CRLFで書式に誤りがあるサンプルは失敗した。
- 現行のDenoの整形タスクは12ファイルの確認に成功した。共有設定を適用した後の全体チェックと、隔離環境での依存導入・回帰確認は実装工程で行う。

### 人間の判断に関わる未決事項

なし。

## 詳細設計

### 共有する書式と適用範囲

REQ-001、REQ-002に対応する。`package.json` のスクリプトは `prettier --write .` と `prettier --check .` を使い続け、どちらもリポジトリルートで同じ設定を参照する。Prettierが対応するTypeScript、JavaScript、CSS、HTML、JSON、YAML、Markdownなどのうち、除外に該当しないファイルが対象となる。

`.prettierrc.json` で明示する値を以下に示す。ほかの値はロックファイルで導入したPrettierの既定値に従う。

| 設定            | 値           | 理由                                               |
| --------------- | ------------ | -------------------------------------------------- |
| `printWidth`    | `80`         | 現行のコードに合わせる折り返しの目安。             |
| `tabWidth`      | `2`          | 既存のコードと設定に合わせる。                     |
| `useTabs`       | `false`      | インデントをスペースに揃える。                     |
| `semi`          | `true`       | 既存のアプリケーションコードに合わせる。           |
| `singleQuote`   | `false`      | 既存のアプリケーションコードに合わせる。           |
| `trailingComma` | `"all"`      | 既存の複数行の引数・配列・オブジェクトに合わせる。 |
| `proseWrap`     | `"preserve"` | Markdownの段落内で著者が置いた改行を維持する。     |
| `endOfLine`     | `"auto"`     | LFとCRLFのチェックアウトを同じ書式で確認する。     |

`.prettierignore` には以下のルート相対パターンを記載し、管理元が分かるコメントを添える。

| パターン                                | 除外理由                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------ |
| `/pnpm-lock.yaml`                       | pnpmが生成する依存関係のロックファイル。                                 |
| `/.devcontainer/devcontainer-lock.json` | Dev Containersが生成するFeaturesのロックファイル。                       |
| `/docs/audit/`                          | 会話の監査ログと復元記録を保存する領域。                                 |
| `/.codex/audit-staging/`                | 監査ログの更新処理が中間データを保存する領域。                           |
| `/supabase/functions/line-webhook/`     | 当該ディレクトリの `deno.json` で定義されるDenoの整形タスクが確認する。  |
| `/tools/line/`                          | 同じDenoの整形タスクが `../../../tools/line` として確認する。            |
| `/references/`                          | 参照資料のサブモジュールと、その取得・更新手順をまとめた外部資料の領域。 |

CLIは `.gitignore` も参照する。`node_modules/` はPrettierの既定でも除かれ、`dist/`、`.pnpm-store/`、Supabase CLIの一時データは既存の `.gitignore` で除かれる。`src/lib/database.types.ts` はDB型生成後にPrettierを実行する手順があるため対象に含める。 [DB型の生成手順](../development/app-users.md#隔離環境で再現する)

### 改行コードの前提

REQ-001、REQ-003に対応する。LFは `\n`、CRLFは `\r\n` と表される改行で、Windows側のGit設定などによって作業ツリーとGitの保存内容で異なる場合がある。`endOfLine: "auto"` は既存の改行を維持し、混在するファイルは最初の改行に合わせる。

READMEには、LFまたはCRLFにファイル内で統一されていれば `pnpm format:check` を実行でき、混在している対象ファイルはPrettierで整えられることを記載する。このタスクの検証ではLFとCRLFを両方確認する。Gitの `core.autocrlf` は各開発環境の設定を使い、リポジトリ全体の改行変換を伴う属性設定は追加しない。

### 成果物・変更範囲

- `.prettierrc.json` と `.prettierignore` を追加する。
- `README.md` の既存の開発環境節に、コマンド、共有設定への参照、適用対象と主な除外理由、改行コードの前提を記載する。VS Codeでの保存時の整形はPrettierの対象ファイルに使う手段として案内する。
- Prettierの対象に残るファイルの既存書式を揃える。文書の記述内容、コードの動作、依存関係および他のツールが管理する書式を維持する。今回の作業記録には要求書・設計書・TODO・完了確認書を使う。

### 検証方針

次の手順でREQ-001からREQ-003を確認する。隔離したコピーは、`HEAD`の追跡内容に本Issueで追加・変更したファイルを重ねて作る。既存の作業ツリーやインデックスにある監査ログの変更を取り込まず、手元の `node_modules` や環境変数ファイルも持ち込まない。

1. 整形に使うコピーで `pnpm install --frozen-lockfile` と `pnpm exec prettier --version` を実行し、実行バージョンがロックファイルと一致することを確認する。変更前に `pnpm format:check` を実行し、指摘対象を記録する。
2. 設定導入後、`pnpm exec prettier --file-info <ファイル>` の `ignored` を確認する。除外一覧の各行につき少なくとも1件と、既存の `.gitignore` による除外の代表1件が `true` となり、`src/lib/database.types.ts` は `false` でTypeScriptと認識されることを確認する。生成物、Deno対象、外部資料の書式に変更がないことを整形前後の内容比較でも確かめる。
3. 一括整形後の成果物をクリーンなコピーに再構成し、`pnpm install --frozen-lockfile` と `pnpm format:check` が成功することを確認する。整形済みの対象ファイルに、内容を変えず余分なスペースだけを入れ、チェックがそのパスを指摘して終了コード1になることを確認する。同時に、除外先のコピーに整形すると変わる内容を置く。生成ロックファイル等は依存導入後に隔離コピーの実ファイルに書式差分のみを入れ、ディレクトリの除外には一時ファイルも使える。`pnpm format` が対象ファイルを直し、除外した内容はバイト単位で一致することを確認する。再度 `pnpm format:check` が成功することを確認し、検証用の変更を取り除く。
4. 同じ整形済みの対象ファイルをLFとCRLFの両方で確認する。改行をCRLFに揃えた状態でも `pnpm format:check` は成功し、1ファイル内で改行が混在した場合は失敗することを確認する。`pnpm format` を実行し、最初の改行に統一されて再度チェックが成功することを確認する。
5. `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` および `deno task --config supabase/functions/line-webhook/deno.json fmt` を実行する。Denoの結果は対象の境界の確認に使う。表示に関わるJSX・CSS・HTMLの書式差分を確認し、実表示に影響し得る場合は既存の `pnpm test:browser` または対象HTMLの前後比較で確認する。
6. `git diff --check` と実際の差分を確認する。改行差分は `git diff --ignore-cr-at-eol` も使って読み、JS・TSでは文字列・テンプレートリテラル・コメントの意味、Markdownでは表の列とセル、リンク、コードブロック、強制改行、リスト階層を確認する。変更した文書で書式変更の種類ごとに代表例をプレビューで照合する。設定・READMEへの意図した記述変更と、その他の整形のみの差分を確認する。

### 未決事項

なし。

## 関連資料・判断記録

- [要求書](requirements.md)
- [TODO](todo.md)
- [コーディング規約](../conventions/coding.md#書式と型)
- [依存関係管理の方針（ADR 0005）](../adr/0005-manage-javascript-dependencies-with-pnpm.md)
- [会話の監査ログの更新方針（ADR 0009）](../adr/0009-update-conversation-audit-incrementally.md)
- [Denoの設定](../../supabase/functions/line-webhook/deno.json)
