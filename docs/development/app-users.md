# 開発用の利用者台帳と管理権限を管理する

ログインできる人のうち、誰がアプリを利用でき、誰がLINEの紐付けを管理できるかを個別に決めます。[事前登録](create-user.md)で作ったSupabase Authの利用者IDを、利用者台帳 `private.app_users` に登録します。管理者だけ同じIDを `private.app_admins` にも追加します。管理者権限で他人の記事は読めません。

## 作業前の確認

1. 運用担当者は開発用の `atoyomin-dev` に[台帳のマイグレーション](../../supabase/migrations/20261212000000_create_app_users.sql)が適用済みであることを確認します。`private` はData APIに公開しません。
2. 共同開発者3人のうち、今回対象とする1人のメールアドレスと「Authentication」→「Users」の登録を照合し、利用者IDを確認します。一意な表示名を本人と決めます。メールアドレスや実際のIDは作業記録に残しません。
3. 同じプロジェクトのSQL Editorで以下の `<利用者ID>` を確認したIDに置き換え、登録先を再確認します。表示名と管理者権限が未登録なら、それぞれ空欄と `false` が返ります。0件や想定外の結果なら変更を止めます。

   ```sql
   select u.id, p.display_name, a.user_id is not null as is_admin
   from auth.users as u
   left join private.app_users as p on p.user_id = u.id
   left join private.app_admins as a on a.user_id = u.id
   where u.id = '<利用者ID>';
   ```

## 台帳登録と権限変更

以下は操作ごとに分けて実行します。1人分のIDと表示名を置き換え、毎回返った1行と作業前の照会結果を再確認します。0件、重複、通信断のときは再実行する前に登録状態を照会し、既存行を上書きしません。

新規登録時だけ、台帳に追加します。表示名に単一引用符があるときは2つ重ねます。

```sql
insert into private.app_users (user_id, display_name)
values ('<利用者ID>', '<表示名>')
returning user_id, display_name;
```

管理者にする場合は次を実行します。3人とも管理者にする際は、ここまでの確認と操作を1人ずつ繰り返します。

```sql
insert into private.app_admins (user_id)
values ('<利用者ID>')
returning user_id;
```

管理者権限を解除する際は対象者の管理者表の行だけを削除します。台帳・ログイン・LINEの紐付けは維持されます。

```sql
delete from private.app_admins
where user_id = '<利用者ID>'
returning user_id;
```

再付与には、対象者と解除済みの状態を再確認後、管理者表への追加だけを行います。付与・解除・再付与後は本人の認証状態で `get_my_account` を呼び、表示名と `is_admin` が照会結果と一致することを確認します。台帳未登録では0件です。SQL Editorの管理権限による照会だけでは本人としての動作を確認できません。

## 隔離環境で再現する

誤って共有環境にテストデータを書き込まないように、空の一時コンテナでのみ次を実行します。DockerのローカルにSupabaseのPostgreSQLと型生成用のpostgres-metaの各イメージが必要です。外部通信を切り、ポートも公開しません。以下のパスワードは隔離テスト専用のダミー値です。

```sh
docker run --rm --pull=never --network none --name atoyomin-92-test03 -d \
  -e POSTGRES_PASSWORD=isolated-test-only \
  public.ecr.aws/supabase/postgres:17.11.0.018 -c listen_addresses=127.0.0.1
```

起動完了後にマイグレーションを順に適用し、架空の3人と台帳未登録者で[権限テスト](../../supabase/tests/app_users.sql)を実行します。エラーが出た場合は次へ進みません。

```sh
cat supabase/migrations/*.sql | docker exec -i atoyomin-92-test03 \
  psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -1 -f -
cat supabase/tests/*.sql | docker exec -i atoyomin-92-test03 \
  psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f -
```

公開スキーマの型は同じ隔離環境から生成します。成功後に整形して既存の型との差分を確認します。生成ファイルは直接編集しません。

```sh
types_file=$(mktemp)
docker run --rm --pull=never --network container:atoyomin-92-test03 \
  -e PG_META_DB_HOST=127.0.0.1 -e PG_META_DB_PASSWORD=isolated-test-only \
  -e PG_META_GENERATE_TYPES=typescript -e PG_META_GENERATE_TYPES_INCLUDED_SCHEMAS=public \
  -e PG_META_GENERATE_TYPES_DETECT_ONE_TO_ONE_RELATIONSHIPS=true \
  public.ecr.aws/supabase/postgres-meta:v0.100.0 node dist/server/server.js > "$types_file" &&
  cp "$types_file" src/lib/database.types.ts &&
  pnpm exec prettier --write src/lib/database.types.ts &&
  git diff -- src/lib/database.types.ts
```

最後に複数接続で[競合テスト](../../supabase/tests/line_races.sh)を行います。実際にロック待ちを観測してから先行操作を確定し、成立・解除・保存の結果を検査します。架空の行が残るので、やり直す際も空のコンテナから始めます。

```sh
docker exec -i atoyomin-92-test03 bash < supabase/tests/line_races.sh
```

検証終了後は `docker stop atoyomin-92-test03` でこの一時コンテナを終了します。
