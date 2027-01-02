# 記事メモのDB適用と検証

本人の記事に紐付くメモを安全に更新し、別タブや遅延要求が古い本文を上書きしないことを確認するため、DB適用・型生成・試験をまとめる。機能の条件は[要求書](../feat-99/requirements.md)と[設計書](../feat-99/design.md)を正とする。

## DBの適用と型生成

メモ表は非公開の`private.article_memos`に置く。1記事1行で削除後もNULL本文と版番号を保持する。ブラウザは取得・保存・削除のRPCだけを呼び、現在の台帳・LINE紐付け・記事への認可と期待版の一致をDBで評価する。メモ専用ロールには表の所有権・RLS迂回・物理削除・所有者や記事IDの変更を許可しない。

本番とは別の隔離Supabase環境で全マイグレーションを適用する。既存の本文や記事を移す操作はない。配信前にマイグレーションを適用し、生成型と利用コードを揃える。削除済み行を物理削除すると古い版番号への安全性が失われるため、運用で消さない。

ローカルSupabaseを利用する基本のコマンドは次のとおり。`db reset`はデータを消すため、使い捨てのローカル環境だけで実行する。

```sh
pnpm supabase db reset
pnpm supabase test db
pnpm exec supabase gen types --schema public > /tmp/article-memos.types.ts
pnpm exec prettier --write /tmp/article-memos.types.ts
cp /tmp/article-memos.types.ts src/lib/database.types.ts
```

既に用意した隔離PostgreSQLからも、公式CLIの`gen types --schema public --remote=接続URL`で生成できる。接続URLは秘密を含み得るため、実際の資格情報を文書やログへ残さない。生成型は手編集せず、書式だけPrettierで整える。

## 検証の範囲

`supabase/tests/article_memos.sql`はトランザクション内の架空データで、追加・改行・長文・編集・削除・再追加・版競合・空白集合・認可を確認してロールバックする。既存のSQL試験も併せて実行する。本人A/B、管理者、台帳未登録、未認証、サーバー用ロールを区別し、表の直接操作、所有者や記事IDの変更、解除後・再紐付け後の拒否を確認する。

`supabase/tests/memo_races.sh`は同時追加・編集・削除と、保存/削除対紐付け解除の両順序を確認する。後続が実際にロック待ちになったことを確認してから先行をコミットする。空の使い捨てDBと、`/tmp`のUnixソケット・ポート55500・明示フラグを要求する。標準のSupabaseポートや外部DBでは実行しない。

```sh
ATOYOMIN_DISPOSABLE_DB=1 PGHOST=/tmp PGPORT=55500 \
  PSQL_BIN=/path/to/psql bash supabase/tests/memo_races.sh
```

`pnpm test`はRPC応答・入力・編集状態・遅延応答を確認し、`pnpm test:browser`はビルドした実Appと架空APIで操作を確認する。ブラウザ試験では、手動保存、保存中の重複防止、失敗と競合、一覧条件と入力の再開、失効時の破棄、アプリ内/履歴/ログアウトの離脱取消と続行を扱う。標準警告の実行結果はブラウザ名・版とともに[TODOの実施記録](../feat-99/todo.md#実施記録)へ残す。疑似APIの現在値と実DBの試験結果は別の根拠として記録する。

実DBに接続するブラウザ試験は、同じ空の隔離DBと`psql`を用意し、`MEMO_TEST_PSQL=/path/to/psql pnpm test:browser`で有効にする。接続先は`/tmp`のソケットとポート55500に固定し、既存利用者・記事があるDBでは拒否する。AuthとHTTP境界は架空APIのまま、メモのRPCだけを実PostgreSQLへ渡す。通常のブラウザ試験ではこの1件をスキップする。

## 未保存入力の扱い

入力は保存ボタンでだけ送信する。空白・改行だけの内容はUIとDBで拒否し、本文の前後の空白と改行は変更しない。削除は独立した確認付き操作であり、入力を空にすることで削除しない。保存中は読み取り専用とし、結果未確認の再試行は現在の本文・版を先に取得する。

未保存本文を端末へ保存しないため、再読み込み・タブ終了・離脱続行後には復元しない。ブラウザが警告を省略する場合や異常終了でも失い得る。本人再照合中の一時保持と、ログアウト・失効・文書離脱の破棄は[認証方針](../authentication.md#同じページで編集中のメモ)に従う。
